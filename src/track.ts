import * as THREE from "three";
import { JUNK_DEFS, type JunkDef, type JunkKind, type ModelKit } from "./models";

export const TRACK_HALF_WIDTH = 11.5;
export const PLAY_HALF_WIDTH = 6.2;
export const RAMP_LENGTH = 4.2;

const SEGMENT_LENGTH = 20;
const SEGMENT_COUNT = 17;
const SEG_ROWS = 6;
const SEG_COLS = 10;
const DECO_COUNT = 14;
const JUNK_WINDOW = 205;
const BARRICADE_WINDOW = 215;
const RAMP_WINDOW = 225;

/* ------------------------------------------------------------------ */
/* Analytic chute: endless winding centerline, downhill profile         */
/* ------------------------------------------------------------------ */

export function lateralProfile(x: number): number {
  const ax = Math.abs(x);
  const shoulder = Math.max(0, ax - 6.4);
  return 0.014 * x * x + 0.075 * shoulder * shoulder;
}

export function centerX(s: number): number {
  return 15 * Math.sin(s * 0.021) + 6.5 * Math.sin(s * 0.009 + 1.2) + 2 * Math.sin(s * 0.043 + 0.5);
}

export function centerSlope(s: number): number {
  return 0.315 * Math.cos(s * 0.021) + 0.0585 * Math.cos(s * 0.009 + 1.2) + 0.086 * Math.cos(s * 0.043 + 0.5);
}

/** Second derivative of the chute centerline, used for outward drift in turns. */
export function centerCurvature(s: number): number {
  return -0.006615 * Math.sin(s * 0.021) - 0.0005265 * Math.sin(s * 0.009 + 1.2) - 0.003698 * Math.sin(s * 0.043 + 0.5);
}

export function trackHeight(s: number): number {
  return -s * 0.052 + 1.3 * Math.sin(s * 0.026) + 0.45 * Math.sin(s * 0.061 + 0.7);
}

export function trackSlope(s: number): number {
  return -0.052 + 0.0338 * Math.cos(s * 0.026) + 0.02745 * Math.cos(s * 0.061 + 0.7);
}

export function trackYaw(s: number): number {
  return -Math.atan(centerSlope(s));
}

export function worldX(s: number, lateral: number): number {
  return centerX(s) + lateral;
}

export function worldY(s: number, lateral: number): number {
  return trackHeight(s) + lateralProfile(lateral);
}

export function worldZ(s: number): number {
  return -s;
}

/* ------------------------------------------------------------------ */
/* Pooled gameplay objects                                              */
/* ------------------------------------------------------------------ */

export interface JunkItem {
  def: JunkDef;
  group: THREE.Group;
  s: number;
  offsetX: number;
  baseYaw: number;
  spin: number;
  scale: number;
  phase: number;
  active: boolean;
  attached: boolean;
}

export interface Barricade {
  group: THREE.Group;
  s: number;
  offsetX: number;
  active: boolean;
}

export interface Ramp {
  group: THREE.Group;
  s: number;
  offsetX: number;
  active: boolean;
  used: boolean;
}

interface DecoSlot {
  pillar: THREE.Group;
  mound: THREE.Group;
  s: number;
  isPillar: boolean;
}

interface ChuteSegment {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  uvs: Float32Array;
  sStart: number;
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Track {
  readonly junk: JunkItem[] = [];
  readonly barricades: Barricade[] = [];
  readonly ramps: Ramp[] = [];

  private readonly scene: THREE.Scene;
  private readonly kit: ModelKit;
  private readonly segments: ChuteSegment[] = [];
  private readonly decos: DecoSlot[] = [];

  private rng: () => number = makeRng(1);
  private junkCursor = 0;
  private nextDecoCursor = 0;
  private nextBarricadeCursor = 0;
  private nextRampCursor = 0;

  constructor(scene: THREE.Scene, kit: ModelKit) {
    this.scene = scene;
    this.kit = kit;

    for (let i = 0; i < SEGMENT_COUNT; i++) this.segments.push(this.createSegment());

    for (let i = 0; i < DECO_COUNT; i++) {
      const pillar = kit.buildIcePillar(i * 7 + 3);
      const mound = kit.buildDecoMound();
      pillar.visible = false;
      mound.visible = false;
      scene.add(pillar, mound);
      this.decos.push({ pillar, mound, s: 0, isPillar: true });
    }

    const poolCounts: Record<JunkKind, number> = { radiator: 6, basin: 6, sofa: 5, kettlebell: 6 };
    for (const def of JUNK_DEFS) {
      const count = poolCounts[def.kind];
      for (let i = 0; i < count; i++) {
        const group = kit.buildJunk(def.kind);
        group.visible = false;
        scene.add(group);
        this.junk.push({
          def,
          group,
          s: -100,
          offsetX: 0,
          baseYaw: 0,
          spin: 0,
          scale: 1,
          phase: 0,
          active: false,
          attached: false,
        });
      }
    }

    for (let i = 0; i < 10; i++) {
      const group = kit.buildBarricade();
      group.visible = false;
      scene.add(group);
      this.barricades.push({ group, s: -100, offsetX: 0, active: false });
    }

    for (let i = 0; i < 5; i++) {
      const group = kit.buildRamp();
      group.visible = false;
      scene.add(group);
      this.ramps.push({ group, s: -100, offsetX: 0, active: false, used: false });
    }
  }

  /** Rebuild every pool for a fresh run. Detaches all welded junk from the penguin. */
  reset(playerS: number, seed: number): void {
    this.rng = makeRng(seed);

    const base = Math.floor((playerS - 40) / SEGMENT_LENGTH) * SEGMENT_LENGTH;
    for (let i = 0; i < this.segments.length; i++) this.rebuildSegment(this.segments[i], base + i * SEGMENT_LENGTH);

    for (const item of this.junk) {
      if (item.attached && item.group.parent) item.group.parent.remove(item.group);
      if (item.group.parent !== this.scene) this.scene.add(item.group);
      item.group.visible = false;
      item.active = false;
      item.attached = false;
    }
    for (const b of this.barricades) {
      b.active = false;
      b.group.visible = false;
    }
    for (const r of this.ramps) {
      r.active = false;
      r.used = false;
      r.group.visible = false;
    }

    this.nextDecoCursor = playerS + 24;
    this.junkCursor = playerS + 34;
    this.nextBarricadeCursor = playerS + 72;
    this.nextRampCursor = playerS + 86;

    for (let i = 0; i < this.decos.length; i++) {
      this.placeDeco(this.decos[i], this.nextDecoCursor);
      this.nextDecoCursor += 9 + this.rng() * 7.5;
    }

    this.update(playerS, 0);
  }

  /** Advance pooled spawns and visuals. Recycles objects that fall behind. */
  update(playerS: number, time: number): void {
    // Chute segments
    const base = Math.floor((playerS - 40) / SEGMENT_LENGTH) * SEGMENT_LENGTH;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const target = base + i * SEGMENT_LENGTH;
      if (seg.sStart !== target) this.rebuildSegment(seg, target);
    }

    // Scenery on the chute shoulders
    for (let i = 0; i < this.decos.length; i++) {
      const deco = this.decos[i];
      if (deco.s < playerS - 44) {
        const s = Math.max(this.nextDecoCursor, playerS + 140);
        this.placeDeco(deco, s);
        this.nextDecoCursor = s + 9 + this.rng() * 7.5;
      }
    }

    // Junk magnets
    for (let i = 0; i < this.junk.length; i++) {
      const item = this.junk[i];
      if (!item.active) continue;
      if (item.s < playerS - 9) {
        item.active = false;
        item.group.visible = false;
        continue;
      }
      const bob = 0.14 + Math.sin(time * 2.3 + item.phase) * 0.075;
      const yawWobble = Math.sin(time * 1.15 + item.phase) * 0.32;
      item.group.position.set(worldX(item.s, item.offsetX), worldY(item.s, item.offsetX) + bob, -item.s);
      item.group.rotation.set(0, trackYaw(item.s) + item.baseYaw + yawWobble, 0, "YXZ");
    }
    while (this.junkCursor < playerS + JUNK_WINDOW) {
      const item = this.findFreeJunk();
      if (!item) break;
      this.spawnJunk(item, this.junkCursor);
      this.junkCursor += 6.6 + this.rng() * 5.6;
    }

    // Fragile ice barricades
    for (let i = 0; i < this.barricades.length; i++) {
      const b = this.barricades[i];
      if (b.active && b.s < playerS - 13) {
        b.active = false;
        b.group.visible = false;
      }
    }
    while (this.nextBarricadeCursor < playerS + BARRICADE_WINDOW) {
      if (!this.spawnBarricadeBatch(this.nextBarricadeCursor)) break;
      this.nextBarricadeCursor += 54 + this.rng() * 36;
    }

    // Ice ramps
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (r.active && r.s < playerS - 14) {
        r.active = false;
        r.group.visible = false;
      }
    }
    while (this.nextRampCursor < playerS + RAMP_WINDOW) {
      const r = this.findFreeRamp();
      if (!r) break;
      const s = Math.max(this.nextRampCursor, playerS + 70);
      r.s = s;
      r.offsetX = (this.rng() * 2 - 1) * 3.5;
      r.active = true;
      r.used = false;
      r.group.visible = true;
      r.group.position.set(worldX(s, r.offsetX), worldY(s, r.offsetX) + 0.01, -s);
      r.group.rotation.set(trackSlope(s), trackYaw(s), 0, "YXZ");
      this.nextRampCursor = s + 76 + this.rng() * 46;
    }
  }

  /* ------------------------- internals ------------------------- */

  private createSegment(): ChuteSegment {
    const vertexCount = (SEG_COLS + 1) * (SEG_ROWS + 1);
    const positions = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const normals = new Float32Array(vertexCount * 3);
    const indices = new Uint16Array(SEG_COLS * SEG_ROWS * 6);

    let ptr = 0;
    for (let r = 0; r < SEG_ROWS; r++) {
      for (let c = 0; c < SEG_COLS; c++) {
        const a = r * (SEG_COLS + 1) + c;
        const b = a + 1;
        const d = a + (SEG_COLS + 1);
        const e = d + 1;
        indices[ptr++] = a;
        indices[ptr++] = b;
        indices[ptr++] = d;
        indices[ptr++] = b;
        indices[ptr++] = e;
        indices[ptr++] = d;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    const mesh = new THREE.Mesh(geometry, this.kit.mats.chute);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    const seg: ChuteSegment = { mesh, geometry, positions, uvs, sStart: Number.NaN };
    return seg;
  }

  private rebuildSegment(seg: ChuteSegment, sStart: number): void {
    const positions = seg.positions;
    const uvs = seg.uvs;
    let p = 0;
    let u = 0;

    for (let r = 0; r <= SEG_ROWS; r++) {
      const s = sStart + (r / SEG_ROWS) * SEGMENT_LENGTH;
      const cx = centerX(s);
      const cy = trackHeight(s);
      const z = -s;
      for (let c = 0; c <= SEG_COLS; c++) {
        const t = c / SEG_COLS;
        const x = -TRACK_HALF_WIDTH + 2 * TRACK_HALF_WIDTH * t;
        positions[p++] = cx + x;
        positions[p++] = cy + lateralProfile(x);
        positions[p++] = z;
        uvs[u++] = t * 1.9;
        uvs[u++] = s / 13.5;
      }
    }

    seg.sStart = sStart;
    const posAttr = seg.geometry.getAttribute("position") as THREE.BufferAttribute;
    const uvAttr = seg.geometry.getAttribute("uv") as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    seg.geometry.computeVertexNormals();
    seg.geometry.computeBoundingSphere();
  }

  private placeDeco(deco: DecoSlot, s: number): void {
    const side = this.rng() > 0.5 ? 1 : -1;
    const offset = side * (9.55 + this.rng() * 0.9);
    const isPillar = this.rng() < 0.62;
    const yaw = trackYaw(s) + (this.rng() - 0.5) * 0.7;
    const x = this.worldXAt(s, offset);
    const y = worldY(s, offset);

    deco.s = s;
    deco.isPillar = isPillar;
    deco.pillar.visible = isPillar;
    deco.mound.visible = !isPillar;

    if (isPillar) {
      deco.pillar.position.set(x, y - 0.22, -s);
      deco.pillar.rotation.set(0, yaw, 0);
    } else {
      deco.mound.position.set(x, y - 0.12, -s);
      deco.mound.rotation.set(0, yaw, 0);
    }
  }

  private worldXAt(s: number, lateral: number): number {
    return centerX(s) + lateral;
  }

  private findFreeJunk(): JunkItem | null {
    // Start at a rotating offset so all four junk kinds appear evenly.
    const start = Math.floor(this.rng() * this.junk.length);
    for (let n = 0; n < this.junk.length; n++) {
      const item = this.junk[(start + n) % this.junk.length];
      if (!item.active && !item.attached) return item;
    }
    return null;
  }

  private spawnJunk(item: JunkItem, s: number): void {
    item.s = s;
    item.offsetX = (this.rng() * 2 - 1) * 4.75;
    item.scale = 0.8 + this.rng() * 0.2;
    item.baseYaw = (this.rng() - 0.5) * 0.8;
    item.spin = (this.rng() - 0.5) * 0.5;
    item.phase = this.rng() * Math.PI * 2;
    item.active = true;
    item.attached = false;
    item.group.visible = true;
    item.group.scale.setScalar(item.scale);
    item.group.position.set(worldX(s, item.offsetX), worldY(s, item.offsetX) + 0.14, -s);
    item.group.rotation.set(0, trackYaw(s) + item.baseYaw, 0, "YXZ");
  }

  private findFreeBarricade(): Barricade | null {
    for (let i = 0; i < this.barricades.length; i++) {
      if (!this.barricades[i].active) return this.barricades[i];
    }
    return null;
  }

  private spawnBarricadeBatch(s: number): boolean {
    const rng = this.rng;
    const double = rng() < 0.48;
    const first = this.findFreeBarricade();
    if (!first) return false;

    if (double) {
      let second: Barricade | null = null;
      for (let i = 0; i < this.barricades.length; i++) {
        const b = this.barricades[i];
        if (b !== first && !b.active) {
          second = b;
          break;
        }
      }
      if (!second) return false;
      this.placeBarricade(first, s, -3.35);
      this.placeBarricade(second, s, 3.35);
      return true;
    }

    const lanes = [-3.7, -1.9, 0, 1.9, 3.7];
    const lane = lanes[Math.floor(rng() * lanes.length)];
    this.placeBarricade(first, s, lane);
    return true;
  }

  private placeBarricade(b: Barricade, s: number, offsetX: number): void {
    b.s = s;
    b.offsetX = offsetX;
    b.active = true;
    b.group.visible = true;
    b.group.position.set(worldX(s, offsetX), worldY(s, offsetX), -s);
    b.group.rotation.set(trackSlope(s) * 0.5, trackYaw(s), 0, "YXZ");
  }

  private findFreeRamp(): Ramp | null {
    for (let i = 0; i < this.ramps.length; i++) {
      if (!this.ramps[i].active) return this.ramps[i];
    }
    return null;
  }
}
