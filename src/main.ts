import "./style.css";
import * as THREE from "three";
import { AudioEngine } from "./audio";
import { JUNK_SLOTS, ModelKit, type PenguinParts } from "./models";
import { createScene } from "./scene";
import { createTextureLibrary } from "./textures";
import {
  PLAY_HALF_WIDTH,
  RAMP_LENGTH,
  Track,
  centerCurvature,
  trackSlope,
  trackYaw,
  worldX,
  worldY,
  type JunkItem,
} from "./track";

type GameState = "title" | "playing" | "gameover";

const START_MASS = 12;
const SMASH_MASS = 38;
const MAX_JUNK = JUNK_SLOTS.length;
const CAUGHT_GAP = 0.9;
const CAM_BACK = 15.0;
const CAM_HEIGHT = 5.0;
const TAU = Math.PI * 2;

const CATCH_LINES = [
  "The compressor hums a lullaby. You are now a shelf ornament.",
  "ZIL files you under cold storage, between the dill and the doom.",
  "Protocol, meet shelf. Shelf, meet Protocol. Behind the pickles.",
  "Too much junk on your back and too little speed in your flippers.",
  "The door clicks shut. Somewhere, a jar of pickles makes room.",
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

/* ------------------------------------------------------------------ */
/* Pooled particles: snow spray and welding sparks                      */
/* ------------------------------------------------------------------ */

class ParticleField {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly count: number;
  private cursor = 0;
  private readonly gravity: number;
  private readonly drag: number;

  constructor(
    scene: THREE.Scene,
    texture: THREE.Texture,
    count: number,
    color: number,
    size: number,
    opacity: number,
    blending: THREE.Blending,
    gravity: number,
    drag: number,
  ) {
    this.count = count;
    this.gravity = gravity;
    this.drag = drag;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);

    for (let i = 0; i < count; i++) this.positions[i * 3 + 1] = -9999;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    const material = new THREE.PointsMaterial({
      map: texture,
      color,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      blending,
      sizeAttenuation: true,
      alphaTest: 0.004,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.velocities[i3] = vx;
    this.velocities[i3 + 1] = vy;
    this.velocities[i3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
  }

  update(dt: number): void {
    const pos = this.positions;
    const vel = this.velocities;
    const life = this.life;
    const damp = Math.exp(-this.drag * dt);
    const gravityDt = this.gravity * dt;

    for (let i = 0; i < this.count; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const i3 = i * 3;
      if (life[i] <= 0) {
        pos[i3 + 1] = -9999;
        continue;
      }
      vel[i3] *= damp;
      vel[i3 + 1] = vel[i3 + 1] * damp - gravityDt;
      vel[i3 + 2] *= damp;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
    }

    const attr = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  reset(): void {
    this.life.fill(0);
    this.maxLife.fill(0);
    for (let i = 0; i < this.count; i++) this.positions[i * 3 + 1] = -9999;
    const attr = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.cursor = 0;
  }
}

/* ------------------------------------------------------------------ */
/* Pooled 3D ice chunks from smashed barricades                         */
/* ------------------------------------------------------------------ */

class DebrisPool {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly baseScale: Float32Array;
  private readonly rotX: Float32Array;
  private readonly rotY: Float32Array;
  private readonly rotZ: Float32Array;
  private readonly count: number;
  private cursor = 0;

  constructor(scene: THREE.Scene, material: THREE.Material, count: number) {
    this.count = count;
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.baseScale = new Float32Array(count);
    this.rotX = new Float32Array(count);
    this.rotY = new Float32Array(count);
    this.rotZ = new Float32Array(count);

    const geometry = new THREE.IcosahedronGeometry(0.27, 0);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      scene.add(mesh);
      this.meshes.push(mesh);
    }
  }

  burst(x: number, y: number, z: number, count: number, power: number, carrySpeed: number): void {
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.count;
      const mesh = this.meshes[i];
      mesh.visible = true;
      mesh.position.set(x + (Math.random() - 0.5) * 1.8, y + Math.random() * 1.1, z + (Math.random() - 0.5) * 0.6);
      const a = Math.random() * TAU;
      const out = (0.3 + Math.random() * 0.7) * power;
      this.vel[i * 3] = Math.cos(a) * out;
      this.vel[i * 3 + 1] = 2.4 + Math.random() * power * 0.75;
      this.vel[i * 3 + 2] = -carrySpeed * 0.55 + (Math.random() - 0.5) * power;
      this.life[i] = 0.65 + Math.random() * 0.55;
      this.baseScale[i] = 0.55 + Math.random() * 0.95;
      this.rotX[i] = (Math.random() - 0.5) * 11;
      this.rotY[i] = (Math.random() - 0.5) * 11;
      this.rotZ[i] = (Math.random() - 0.5) * 11;
      mesh.scale.setScalar(this.baseScale[i]);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const mesh = this.meshes[i];
      if (this.life[i] <= 0) {
        mesh.visible = false;
        continue;
      }
      this.vel[i * 3 + 1] -= 21 * dt;
      mesh.position.x += this.vel[i * 3] * dt;
      mesh.position.y += this.vel[i * 3 + 1] * dt;
      mesh.position.z += this.vel[i * 3 + 2] * dt;
      mesh.rotation.x += this.rotX[i] * dt;
      mesh.rotation.y += this.rotY[i] * dt;
      mesh.rotation.z += this.rotZ[i] * dt;
      const fade = Math.min(1, this.life[i] * 4);
      mesh.scale.setScalar(this.baseScale[i] * (0.45 + 0.55 * fade));
    }
  }

  reset(): void {
    this.life.fill(0);
    for (let i = 0; i < this.count; i++) this.meshes[i].visible = false;
    this.cursor = 0;
  }
}

/* ------------------------------------------------------------------ */
/* DOM references                                                       */
/* ------------------------------------------------------------------ */

const canvas = el<HTMLCanvasElement>("game");
const rig = createScene(canvas);
const textures = createTextureLibrary(rig.anisotropy);
const kit = new ModelKit(textures);
const track = new Track(rig.scene, kit);
const audio = new AudioEngine();

const penguin: PenguinParts = kit.buildPenguin();
penguin.group.scale.setScalar(1.2);
rig.scene.add(penguin.group);
const zil = kit.buildZil();
rig.scene.add(zil);
const zilLight = zil.children.find((child): child is THREE.PointLight => (child as THREE.PointLight).isPointLight === true) ?? null;

const snow = new ParticleField(rig.scene, textures.softSprite, 460, 0xf2f9ff, 0.6, 0.8, THREE.NormalBlending, 2.2, 1.05);
const sparks = new ParticleField(rig.scene, textures.sparkSprite, 180, 0xffd08a, 0.26, 1.0, THREE.AdditiveBlending, 10, 0.65);
const debris = new DebrisPool(rig.scene, kit.mats.iceWall, 30);

const hud = el<HTMLElement>("hud");
const speedEl = el<HTMLElement>("speed");
const massEl = el<HTMLElement>("mass");
const junkEl = el<HTMLElement>("junk");
const distanceEl = el<HTMLElement>("distance");
const dangerFillEl = el<HTMLElement>("dangerFill");
const smashTagEl = el<HTMLElement>("smashTag");
const toastEl = el<HTMLElement>("toast");
const titleScreen = el<HTMLElement>("titleScreen");
const gameOverScreen = el<HTMLElement>("gameOverScreen");
const gameOverText = el<HTMLElement>("gameOverText");
const finalDistanceEl = el<HTMLElement>("finalDistance");
const finalJunkEl = el<HTMLElement>("finalJunk");
const finalMassEl = el<HTMLElement>("finalMass");
const startBtn = el<HTMLButtonElement>("startBtn");
const againBtn = el<HTMLButtonElement>("againBtn");
const restartBtn = el<HTMLButtonElement>("restartBtn");
const dangerPanelNode = document.querySelector<HTMLElement>(".danger-panel");
if (!dangerPanelNode) throw new Error("Missing .danger-panel");
const dangerPanel: HTMLElement = dangerPanelNode;

/* ------------------------------------------------------------------ */
/* Game state                                                           */
/* ------------------------------------------------------------------ */

let state: GameState = "title";
let globalTime = 0;
let runTime = 0;
let gameOverAge = 0;
let runSeed = 20261228;

let playerS = 0;
let playerX = 0;
let playerVx = 0;
let speed = 0;
let mass = START_MASS;
let junkCount = 0;
let airOffset = 0;
let verticalVel = 0;
let grounded = true;
let hopCooldown = 0;
let hopQueued = false;
let tumbleSpin = 0;

let zilGap = 7.5;
let zilSpeed = 24.5;
let zilX = 2.1;

let camShake = 0;
let camX = -1.3;
let camBank = 0;
let fovCurrent = 58;
let flapPhase = 0;

let snowAccumulator = 0;
let zilSnowAccumulator = 0;

let toastTimer = 0;
let toastShown = false;

let hudTimer = 0;
let lastSpeedShown = -1;
let lastMassShown = -1;
let lastJunkShown = -1;
let lastGapShown = "";
let lastDangerShown = -1;
let lastReadyShown: boolean | null = null;
let lastHotShown: boolean | null = null;

const keys = { left: false, right: false };
const camPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const shadowFocus = new THREE.Vector3();

function proximityNow(): number {
  return clamp(1 - (zilGap - CAUGHT_GAP) / (18 - CAUGHT_GAP), 0, 1);
}

/* ------------------------------------------------------------------ */
/* HUD                                                                  */
/* ------------------------------------------------------------------ */

function resetHudCache(): void {
  lastSpeedShown = -1;
  lastMassShown = -1;
  lastJunkShown = -1;
  lastGapShown = "";
  lastDangerShown = -1;
  lastReadyShown = null;
  lastHotShown = null;
}

function refreshHud(): void {
  const kmh = Math.round(Math.max(0, speed) * 3.6);
  if (kmh !== lastSpeedShown) {
    speedEl.textContent = String(kmh);
    lastSpeedShown = kmh;
  }

  const kg = Math.round(mass);
  if (kg !== lastMassShown) {
    massEl.textContent = String(kg);
    lastMassShown = kg;
  }

  if (junkCount !== lastJunkShown) {
    junkEl.textContent = String(junkCount);
    lastJunkShown = junkCount;
  }

  const gapText = `${Math.max(0, zilGap).toFixed(1)} m`;
  if (gapText !== lastGapShown) {
    distanceEl.textContent = gapText;
    lastGapShown = gapText;
  }

  const danger = Math.round(proximityNow() * 100);
  if (danger !== lastDangerShown) {
    dangerFillEl.style.width = `${danger}%`;
    lastDangerShown = danger;
  }

  const ready = mass >= SMASH_MASS;
  if (ready !== lastReadyShown) {
    smashTagEl.textContent = ready ? "SMASH READY — RAM ICE WALLS" : `NEED ${Math.ceil(SMASH_MASS - mass)} KG MORE TO SMASH`;
    smashTagEl.classList.toggle("ready", ready);
    lastReadyShown = ready;
  }

  const hot = zilGap < 6.5 || danger >= 70;
  if (hot !== lastHotShown) {
    dangerPanel.classList.toggle("hot", hot);
    lastHotShown = hot;
  }
}

function showToast(text: string, bad: boolean): void {
  toastEl.textContent = text;
  toastEl.classList.toggle("bad", bad);
  toastEl.classList.add("show");
  toastShown = true;
  toastTimer = 1.35;
}

function hideToast(): void {
  toastEl.classList.remove("show");
  toastShown = false;
  toastTimer = 0;
}

/* ------------------------------------------------------------------ */
/* Particles helpers                                                    */
/* ------------------------------------------------------------------ */

function emitSnowBurst(x: number, y: number, z: number, count: number, power: number): void {
  for (let i = 0; i < count; i++) {
    snow.emit(
      x + (Math.random() - 0.5) * 1.2,
      y + Math.random() * 0.3,
      z + (Math.random() - 0.5) * 0.8,
      (Math.random() - 0.5) * power,
      0.4 + Math.random() * power * 0.85,
      0.5 + Math.random() * power * 0.55,
      0.3 + Math.random() * 0.45,
    );
  }
}

function emitSparks(x: number, y: number, z: number, count: number, power: number): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * TAU;
    const out = (0.35 + Math.random() * 0.65) * power;
    sparks.emit(
      x + (Math.random() - 0.5) * 0.9,
      y + (Math.random() - 0.5) * 0.9,
      z + (Math.random() - 0.5) * 0.8,
      Math.cos(angle) * out,
      1.2 + Math.random() * power * 0.7,
      -speed * 0.72 + Math.sin(angle) * out * 0.5,
      0.26 + Math.random() * 0.42,
    );
  }
}

function emitTrails(dt: number): void {
  // Protocol's belly spray: thick white rooster tail behind the flippers.
  const playerRate = state === "playing" ? (grounded ? 46 : 7) : state === "title" ? 12 : 0;
  snowAccumulator += dt * playerRate;
  while (snowAccumulator >= 1) {
    snowAccumulator -= 1;
    const gx = worldX(playerS, playerX);
    const gy = worldY(playerS, playerX) + airOffset * 0.25;
    snow.emit(
      gx + (Math.random() - 0.5) * 1.3,
      gy + 0.12,
      -playerS + 0.9 + Math.random() * 0.6,
      -playerVx * 0.2 + (Math.random() - 0.5) * 2.8,
      0.8 + Math.random() * 2.3,
      0.9 + Math.random() * 2.2,
      0.32 + Math.random() * 0.45,
    );
  }

  // ZIL's frost exhaust and snow-plough wake.
  const zilRate = state === "title" ? 20 : state === "playing" ? 32 : 20;
  zilSnowAccumulator += dt * zilRate;
  const zs = playerS - zilGap;
  while (zilSnowAccumulator >= 1) {
    zilSnowAccumulator -= 1;
    snow.emit(
      worldX(zs, zilX) + (Math.random() - 0.5) * 1.8,
      worldY(zs, zilX) + 0.28,
      -zs + 0.95 + Math.random() * 0.45,
      (Math.random() - 0.5) * 2.4,
      0.8 + Math.random() * 2.1,
      1.0 + Math.random() * 2.2,
      0.4 + Math.random() * 0.5,
    );
  }
}

/* ------------------------------------------------------------------ */
/* Run lifecycle                                                        */
/* ------------------------------------------------------------------ */

function resetWorld(seed: number): void {
  playerS = 0;
  playerX = 0;
  playerVx = 0;
  speed = 0;
  mass = START_MASS;
  junkCount = 0;
  airOffset = 0;
  verticalVel = 0;
  grounded = true;
  hopCooldown = 0;
  hopQueued = false;
  tumbleSpin = 0;

  zilGap = 7.5;
  zilSpeed = 24.5;
  zilX = 2.1;

  runTime = 0;
  gameOverAge = 0;
  camShake = 0;
  camBank = 0;
  camX = -1.3;
  fovCurrent = 58;
  flapPhase = 0;
  snowAccumulator = 0;
  zilSnowAccumulator = 0;

  track.reset(0, seed);
  snow.reset();
  sparks.reset();
  debris.reset();
  hideToast();
  resetHudCache();
}

function startRun(): void {
  audio.ensure();
  runSeed = (Math.imul(runSeed, 1664525) + 1013904223) >>> 0;

  state = "playing";
  titleScreen.classList.add("hidden");
  gameOverScreen.classList.add("hidden");
  hud.classList.remove("hidden");

  resetWorld(runSeed);
  speed = 28.2;
  zilGap = 9.5;
  zilSpeed = 24.5;
  zilX = 2.0;

  keys.left = false;
  keys.right = false;
  updateCamera(0, true);
  refreshHud();
}

function triggerGameOver(): void {
  if (state !== "playing") return;
  state = "gameover";
  gameOverAge = 0;
  tumbleSpin = 0;
  hopQueued = false;
  keys.left = false;
  keys.right = false;
  camShake = 0.9;
  if (zilGap < 0.35) zilGap = 0.35;

  finalDistanceEl.textContent = `${Math.round(playerS)} m`;
  finalJunkEl.textContent = `${junkCount} / ${MAX_JUNK}`;
  finalMassEl.textContent = `${Math.round(mass)} kg`;
  gameOverText.textContent = CATCH_LINES[Math.floor(Math.random() * CATCH_LINES.length)];
  gameOverScreen.classList.remove("hidden");
  hideToast();

  audio.caught();
  audio.quiet();
}

/* ------------------------------------------------------------------ */
/* Gameplay step                                                        */
/* ------------------------------------------------------------------ */

function attachJunk(item: JunkItem): void {
  item.active = false;
  item.attached = true;

  if (item.group.parent) item.group.parent.remove(item.group);
  penguin.junkRig.add(item.group);

  const slot = JUNK_SLOTS[junkCount];
  item.group.position.set(slot[0], slot[1] - 0.18, slot[2]);
  item.group.rotation.set((Math.random() - 0.5) * 0.34, (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.42, "YXZ");
  const visualScale = item.scale * (item.def.kind === "sofa" ? 0.82 : 0.88);
  item.group.scale.setScalar(visualScale);

  junkCount += 1;
  mass += item.def.mass;
  speed *= 0.94;
  camShake = Math.max(camShake, 0.32 + item.def.mass * 0.004);

  const gx = worldX(playerS, playerX);
  const gy = worldY(playerS, playerX) + airOffset + 1.55;
  emitSparks(gx, gy, -playerS, 13 + Math.round(item.def.mass * 0.25), 5.2 + item.def.mass * 0.05);
  audio.clang(1 + item.def.mass / 70);
  showToast(`${item.def.label}  +${item.def.mass} kg`, false);
}

function stepPlaying(dt: number): void {
  runTime += dt;
  const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const massRatio = clamp(mass / 220, 0, 1);

  // Lateral carving with real inertia: heavier piles accelerate less and slide more.
  const steerPower = 25.5 / (1 + mass / 300);
  const airSteer = grounded ? 1 : 0.42;
  playerVx += steer * steerPower * airSteer * dt;
  playerVx += -centerCurvature(playerS) * speed * speed * 0.0022 * (1 + massRatio * 0.5) * (grounded ? 1 : 0.2) * dt;

  const damping = grounded ? (steer !== 0 ? 1.05 + massRatio * 0.3 : 2.3 + massRatio * 0.4) : 0.35;
  playerVx *= Math.exp(-damping * dt);
  const maxVx = 10.6 - massRatio * 0.9;
  if (playerVx > maxVx) playerVx = maxVx;
  else if (playerVx < -maxVx) playerVx = -maxVx;

  // Speed: heavy junk lowers the natural cruise speed.
  const cruise = 28.8 - mass * 0.016;
  if (speed < cruise) speed += 2.95 * (1 - massRatio * 0.3) * dt;
  else speed -= ((speed - cruise) * 0.3 + 0.18) * dt;
  if (speed < 2) speed = 2;

  playerX += playerVx * dt;
  if (playerX > PLAY_HALF_WIDTH) {
    playerX = PLAY_HALF_WIDTH;
    if (playerVx > 0) {
      playerVx = -playerVx * 0.34;
      speed *= 0.955;
      camShake = Math.max(camShake, 0.3);
    }
  } else if (playerX < -PLAY_HALF_WIDTH) {
    playerX = -PLAY_HALF_WIDTH;
    if (playerVx < 0) {
      playerVx = -playerVx * 0.34;
      speed *= 0.955;
      camShake = Math.max(camShake, 0.3);
    }
  }

  playerS += speed * dt;

  // Space hop
  hopCooldown -= dt;
  if (hopQueued) {
    hopQueued = false;
    if (grounded && hopCooldown <= 0) {
      verticalVel = 8.6;
      grounded = false;
      hopCooldown = 0.35;
      camShake = Math.max(camShake, 0.12);
      audio.hop();
      emitSnowBurst(worldX(playerS, playerX), worldY(playerS, playerX) + 0.15, -playerS + 0.4, 10, 2.6);
    }
  }

  // Ice ramps launch the penguin off the crest
  for (let i = 0; i < track.ramps.length; i++) {
    const ramp = track.ramps[i];
    if (!ramp.active || ramp.used || !grounded) continue;
    const ds = ramp.s - playerS;
    if (ds <= 0.6 && ds > -RAMP_LENGTH && Math.abs(playerX - ramp.offsetX) < 2.3) {
      ramp.used = true;
      grounded = false;
      verticalVel = 10.8 + clamp((cruise - speed) * 0.15, 0, 2.2);
      hopCooldown = 0.3;
      camShake = Math.max(camShake, 0.18);
      audio.hop();
      emitSnowBurst(worldX(playerS, playerX), worldY(playerS, playerX) + 0.2, -playerS, 12, 3.2);
    }
  }

  // Ballistic air time
  if (!grounded) {
    verticalVel -= 25 * dt;
    airOffset += verticalVel * dt;
    if (airOffset <= 0) {
      airOffset = 0;
      const impact = -verticalVel;
      verticalVel = 0;
      grounded = true;
      camShake = Math.max(camShake, Math.min(0.34, 0.08 + impact * 0.012));
      audio.land();
      emitSnowBurst(worldX(playerS, playerX), worldY(playerS, playerX) + 0.1, -playerS + 0.4, 14, 2.8);
    }
  }

  // Junk welding collisions
  for (let i = 0; i < track.junk.length; i++) {
    const item = track.junk[i];
    if (!item.active) continue;
    const ds = item.s - playerS;
    if (ds > 1.1 || ds < -1.6) continue;
    if (Math.abs(item.offsetX - playerX) > 1.0 + item.def.radius * item.scale * 0.65) continue;
    if (junkCount >= MAX_JUNK) continue;
    attachJunk(item);
  }

  // Fragile ice barricades
  for (let i = 0; i < track.barricades.length; i++) {
    const b = track.barricades[i];
    if (!b.active) continue;
    const ds = b.s - playerS;
    if (ds > 1.1 || ds < -1.6) continue;
    if (Math.abs(b.offsetX - playerX) > 1.86) continue;

    b.active = false;
    b.group.visible = false;
    const bx = worldX(b.s, b.offsetX);
    const by = worldY(b.s, b.offsetX);
    const bz = -b.s;

    if (mass >= SMASH_MASS) {
      speed *= 0.985;
      camShake = Math.max(camShake, 0.4);
      audio.smash();
      debris.burst(bx, by + 0.9, bz, 11, 6.2, speed);
      emitSnowBurst(bx, by + 0.7, bz, 18, 5.5);
      emitSparks(bx, by + 1.2, bz, 6, 4.0);
      showToast("ICE WALL SMASHED", false);
    } else {
      speed *= 0.6;
      const shove = playerX >= b.offsetX ? 1 : -1;
      playerVx = shove * 5.6;
      playerX = clamp(playerX + shove * 0.35, -PLAY_HALF_WIDTH, PLAY_HALF_WIDTH);
      camShake = Math.max(camShake, 0.68);
      audio.crash();
      debris.burst(bx, by + 0.9, bz, 6, 4.4, speed * 0.5);
      emitSnowBurst(bx, by + 0.6, bz, 16, 4.2);
      showToast("TOO LIGHT! ICE WALL CRUSHED YOUR SPEED", true);
    }
  }

  // ZIL chase: a rubber-band fridge that punishes every lost metre per second.
  const catchUp = Math.max(0, 25.5 - speed) * 0.5;
  const rubberBand = Math.min(7, Math.max(0, zilGap - 9.8)) * 2.5;
  const targetZilSpeed = clamp(25.7 + rubberBand + catchUp, 8, 40);
  zilSpeed += (targetZilSpeed - zilSpeed) * (1 - Math.exp(-2.4 * dt));
  zilGap += (speed - zilSpeed) * dt;
  if (zilGap > 28) zilGap = 28;

  // Hold a flank lane in camera space so ZIL stays in frame, then slide onto Protocol's line as it closes.
  const prox = proximityNow();
  const closing = clamp((prox - 0.5) / 0.38, 0, 1);
  const laneBias = 2.0 * (1 - closing);
  const targetZilX = clamp(camX + laneBias + (playerX - camX) * closing, -PLAY_HALF_WIDTH + 0.9, PLAY_HALF_WIDTH - 0.9);
  zilX += (targetZilX - zilX) * (1 - Math.exp(-4.0 * dt));

  if (zilGap <= CAUGHT_GAP) triggerGameOver();
}

function updateGameOverState(dt: number): void {
  gameOverAge += dt;
  const drag = Math.exp(-3.4 * dt);
  speed *= drag;
  playerVx *= drag;
  playerS += Math.max(0, speed) * dt;
  playerX = clamp(playerX + playerVx * dt, -PLAY_HALF_WIDTH, PLAY_HALF_WIDTH);

  const k = 1 - Math.exp(-5.5 * dt);
  zilGap += (0.45 - zilGap) * k;
  zilX += (playerX - zilX) * (1 - Math.exp(-5.0 * dt));
  airOffset += (0.28 - airOffset) * k;
  tumbleSpin += dt * 7.5;
}

/* ------------------------------------------------------------------ */
/* Visual updates                                                       */
/* ------------------------------------------------------------------ */

function animatePenguin(dt: number, steer: number): void {
  const airborne = state === "playing" && !grounded;
  const title = state === "title";
  const freq = title
    ? 2.8
    : 2.8 + Math.min(1, speed / 28) * 3.8 + Math.abs(playerVx) * 1.5 + (steer !== 0 ? 3.2 : 0) + (airborne ? 8 : 0) + junkCount * 0.25;

  flapPhase += dt * freq;
  const flap = Math.sin(flapPhase) * 0.24 + Math.sin(flapPhase * 2.07 + 0.4) * 0.07;
  const splay = (title ? 0 : Math.abs(playerVx) * 0.02) + (airborne ? 0.3 : 0) + (steer !== 0 ? 0.07 : 0);

  penguin.flipperR.rotation.z = 0.48 + flap + splay + steer * 0.11;
  penguin.flipperL.rotation.z = -0.48 - flap - splay + steer * 0.11;
  penguin.flipperR.rotation.x = -0.18 + Math.sin(flapPhase * 0.5) * 0.08;
  penguin.flipperL.rotation.x = -0.18 + Math.sin(flapPhase * 0.5 + 0.5) * 0.08;

  const wind = title ? 0 : Math.min(1, speed / 28);
  penguin.scarfA.rotation.x = -1.48 - wind * 0.25 + Math.sin(globalTime * 8.3) * 0.16 * (0.5 + wind);
  penguin.scarfA.rotation.z = 0.16 + Math.sin(globalTime * 6.1 + 0.8) * 0.18 + playerVx * 0.018;
  penguin.scarfB.rotation.x = -1.62 - wind * 0.25 + Math.sin(globalTime * 9.1 + 1.2) * 0.19 * (0.5 + wind);
  penguin.scarfB.rotation.z = -0.16 + Math.sin(globalTime * 7.3 + 2.2) * 0.2 + playerVx * 0.022;
}

function updatePlayerPose(dt: number): void {
  const gx = worldX(playerS, playerX);
  const gy = worldY(playerS, playerX);

  if (state === "title") {
    penguin.group.position.set(gx, gy + 0.03 + Math.sin(globalTime * 2.0) * 0.025, -playerS);
    // Three-quarter hero pose on the title screen so the beak and belly patch read clearly.
    penguin.group.rotation.set(0, trackYaw(playerS) + 1.3 + Math.sin(globalTime * 0.7) * 0.07, Math.sin(globalTime * 1.1) * 0.015, "YXZ");
    animatePenguin(dt, 0);
    return;
  }

  const steer = state === "playing" ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;
  const massRatio = clamp(mass / 220, 0, 1);
  let bank = -playerVx * 0.05 - steer * 0.055;
  let pitch = trackSlope(playerS) * 0.8;
  let y = gy + airOffset + 0.02;
  const heading = -Math.atan2(playerVx, Math.max(speed, 8)) * 0.85;

  if (state === "playing") {
    if (grounded) y += Math.sin(globalTime * 10) * 0.018;
    else pitch = clamp(verticalVel * 0.022, -0.22, 0.3);
    bank += Math.sin(globalTime * (3.1 + junkCount * 0.55) + mass * 0.013) * (0.012 + junkCount * 0.0085) * (1 + massRatio * 0.4);
    penguin.group.position.set(gx, y, -playerS);
    penguin.group.rotation.set(pitch, trackYaw(playerS) + heading, bank, "YXZ");
    animatePenguin(dt, steer);
  } else {
    penguin.group.position.set(gx, y + Math.abs(Math.sin(tumbleSpin * 0.7)) * 0.28, -playerS);
    penguin.group.rotation.set(
      -0.25 + Math.sin(globalTime * 7) * 0.08,
      trackYaw(playerS) + heading + Math.sin(globalTime * 5.5) * 0.25,
      Math.sin(tumbleSpin) * 1.05 + Math.sin(tumbleSpin * 2.3) * 0.2,
      "YXZ",
    );
    animatePenguin(dt, 0);
  }
}

function updateZilVisual(): void {
  const caught = state === "gameover";
  const zs = playerS - zilGap;
  const bounce = caught
    ? Math.abs(Math.sin(globalTime * 12)) * 0.35
    : Math.abs(Math.sin(globalTime * 5.1)) * 0.22 + Math.sin(globalTime * 2.2) * 0.04;
  zil.position.set(worldX(zs, zilX), worldY(zs, zilX) + 0.12 + bounce, -zs);
  const yaw =
    trackYaw(zs) +
    Math.sin(globalTime * 2.4) * 0.07 +
    (state === "playing" ? (playerX - zilX) * -0.025 : 0) +
    (caught ? Math.sin(globalTime * 16) * 0.04 : 0);
  zil.rotation.set(
    trackSlope(zs) * 0.7 + (caught ? -0.22 : Math.sin(globalTime * 4.3) * 0.04),
    yaw,
    caught ? Math.sin(globalTime * 11) * 0.1 : Math.sin(globalTime * 3.1) * 0.07,
    "YXZ",
  );
}

function updateCamera(dt: number, snap: boolean): void {
  const title = state === "title";
  const camS = playerS - CAM_BACK;
  const k = snap ? 1 : 1 - Math.exp(-4.2 * dt);

  const lateralCamTarget = playerX * 0.5 + (title ? -1.3 : 0);
  camX += (lateralCamTarget - camX) * k;

  const targetS = playerS + 6.8;
  const targetLateral = playerX * 0.55 + (title ? -2.1 : 0);

  const sx = Math.sin(globalTime * 57.3) * camShake * 0.34;
  const sy = Math.sin(globalTime * 71.1 + 1.1) * camShake * 0.3;
  const sz = Math.cos(globalTime * 49.7) * camShake * 0.2;
  const camGround = worldY(camS, clamp(camX, -8.5, 8.5));

  camPos.set(worldX(camS, camX) + sx, camGround + CAM_HEIGHT + sy, -camS + sz);
  camTarget.set(worldX(targetS, targetLateral) + sx * 0.25, worldY(targetS, targetLateral) + 1.3 + airOffset * 0.3 + sy * 0.25, -targetS);
  rig.camera.position.copy(camPos);
  rig.camera.lookAt(camTarget);

  const bankTarget = title ? 0 : clamp(-playerVx * 0.03, -0.16, 0.16);
  camBank += (bankTarget - camBank) * k;
  rig.camera.rotateZ(camBank * 0.55 + Math.sin(globalTime * 63.1) * camShake * 0.025);

  const fovTarget = title ? 57 : 59 + clamp((speed - 22) / 20, 0, 1) * 15 + (grounded ? 0 : 2.5);
  fovCurrent += (fovTarget - fovCurrent) * (snap ? 1 : 1 - Math.exp(-3.2 * dt));
  rig.camera.fov = fovCurrent;
  rig.camera.updateProjectionMatrix();
}

function updateScene(dt: number): void {
  if (state === "title") {
    playerS = 0;
    playerX = 0;
    playerVx = 0;
    speed = 0;
    airOffset = 0;
    grounded = true;
    zilGap = 7.5;
    zilX = 2.1;
    zilSpeed = 24.5;
  }

  updatePlayerPose(dt);
  updateZilVisual();
  emitTrails(dt);
  track.update(playerS, globalTime);

  snow.update(dt);
  sparks.update(dt);
  debris.update(dt);

  camShake *= Math.exp(-5.5 * dt);
  if (camShake < 0.002) camShake = 0;

  updateCamera(dt, false);

  shadowFocus.set(worldX(playerS, playerX), worldY(playerS, playerX) + 1.0, -playerS + 1.5);
  rig.trackShadow(shadowFocus);
  rig.updateSky(globalTime);

  const prox = state === "playing" ? proximityNow() : state === "gameover" ? 1 : 0.55;
  if (zilLight) zilLight.intensity = 2.1 + prox * 3.0 + Math.sin(globalTime * 13.0) * 0.35;
  kit.mats.zilEye.emissiveIntensity = 1.15 + Math.sin(globalTime * 8.5) * 0.14 + prox * 0.45;

  if (state === "playing") audio.update(speed, playerVx, prox);

  if (state !== "title") {
    hudTimer -= dt;
    if (hudTimer <= 0) {
      refreshHud();
      hudTimer = 0.065;
    }
  }

  if (toastShown) {
    toastTimer -= dt;
    if (toastTimer <= 0) hideToast();
  }

  rig.render();
}

/* ------------------------------------------------------------------ */
/* Input                                                                */
/* ------------------------------------------------------------------ */

window.addEventListener("keydown", (event) => {
  const code = event.code;

  if (code === "ArrowLeft" || code === "KeyA") {
    keys.left = true;
    event.preventDefault();
    return;
  }
  if (code === "ArrowRight" || code === "KeyD") {
    keys.right = true;
    event.preventDefault();
    return;
  }
  if (code === "Space") {
    event.preventDefault();
    if (event.repeat) return;
    if (state === "title") {
      startRun();
    } else if (state === "gameover") {
      if (gameOverAge > 0.35) startRun();
    } else {
      hopQueued = true;
    }
    return;
  }
  if (code === "Enter") {
    if (!event.repeat && (state === "title" || (state === "gameover" && gameOverAge > 0.35))) {
      startRun();
    }
    return;
  }
  if (code === "KeyR") {
    if (!event.repeat && state !== "title") {
      event.preventDefault();
      startRun();
    }
  }
});

window.addEventListener("keyup", (event) => {
  if (event.code === "ArrowLeft" || event.code === "KeyA") keys.left = false;
  if (event.code === "ArrowRight" || event.code === "KeyD") keys.right = false;
});

window.addEventListener("blur", () => {
  keys.left = false;
  keys.right = false;
});

startBtn.addEventListener("click", () => {
  startRun();
  startBtn.blur();
});

againBtn.addEventListener("click", () => {
  startRun();
  againBtn.blur();
});

restartBtn.addEventListener("click", () => {
  startRun();
  restartBtn.blur();
});

/* ------------------------------------------------------------------ */
/* Boot and main loop                                                   */
/* ------------------------------------------------------------------ */

resetWorld(runSeed);
updateCamera(0, true);

let lastTime = performance.now();

function frame(now: number): void {
  requestAnimationFrame(frame);
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt < 0) dt = 0;
  if (dt > 0.033) dt = 0.033;

  globalTime += dt;

  if (state === "playing") stepPlaying(dt);
  if (state === "gameover") updateGameOverState(dt);

  updateScene(dt);
}

requestAnimationFrame(frame);
