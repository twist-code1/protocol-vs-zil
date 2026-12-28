import * as THREE from "three";
import { makeZilBadgeTexture, type TextureLibrary } from "./textures";

export type JunkKind = "radiator" | "basin" | "sofa" | "kettlebell";

export interface JunkDef {
  kind: JunkKind;
  label: string;
  mass: number;
  radius: number;
}

export const JUNK_DEFS: readonly JunkDef[] = [
  { kind: "radiator", label: "CAST-IRON RADIATOR", mass: 26, radius: 0.95 },
  { kind: "basin", label: "FROZEN OLIVIER BASIN", mass: 16, radius: 0.9 },
  { kind: "sofa", label: "WORN SPRING SOFA", mass: 40, radius: 1.05 },
  { kind: "kettlebell", label: "HEAVY KETTLEBELL", mass: 20, radius: 0.82 },
];

/** Local anchor points on Protocol's back where scrap welds itself. */
export const JUNK_SLOTS: readonly (readonly [number, number, number])[] = [
  [0.82, 1.5, 0.36],
  [-0.82, 1.5, 0.36],
  [0.08, 1.92, 0.5],
  [-0.55, 1.8, 0.82],
  [0.6, 1.45, 0.95],
  [0.0, 2.08, 0.06],
  [-0.78, 1.9, 0.02],
  [0.7, 1.9, 0.0],
];

export interface PenguinParts {
  group: THREE.Group;
  flipperL: THREE.Group;
  flipperR: THREE.Group;
  scarfA: THREE.Group;
  scarfB: THREE.Group;
  junkRig: THREE.Group;
}

export interface ModelMaterials {
  chute: THREE.MeshStandardMaterial;
  snow: THREE.MeshStandardMaterial;
  iceWall: THREE.MeshStandardMaterial;
  icePillar: THREE.MeshStandardMaterial;
  ramp: THREE.MeshStandardMaterial;
  penguinBlack: THREE.MeshStandardMaterial;
  penguinWhite: THREE.MeshStandardMaterial;
  beak: THREE.MeshStandardMaterial;
  scarf: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
  eyeGlint: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  zilBody: THREE.MeshStandardMaterial;
  zilDoor: THREE.MeshStandardMaterial;
  zilGasket: THREE.MeshStandardMaterial;
  zilEye: THREE.MeshStandardMaterial;
  zilMouthGlow: THREE.MeshStandardMaterial;
  rust: THREE.MeshStandardMaterial;
  rustDark: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  enamel: THREE.MeshStandardMaterial;
  enamelRim: THREE.MeshStandardMaterial;
  salad: THREE.MeshStandardMaterial;
  pea: THREE.MeshStandardMaterial;
  carrot: THREE.MeshStandardMaterial;
  potato: THREE.MeshStandardMaterial;
  fabric: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
}

type Vec3Tuple = readonly [number, number, number];

function cast(mesh: THREE.Mesh, shadow = true, receive = true): THREE.Mesh {
  mesh.castShadow = shadow;
  mesh.receiveShadow = receive;
  return mesh;
}

/** Rounded, beveled box built from an extruded rounded rectangle. */
export function roundedBoxGeometry(width: number, height: number, depth: number, radius: number, curveSegments = 4): THREE.ExtrudeGeometry {
  const bevel = Math.max(0.012, Math.min(radius * 0.42, depth * 0.2));
  const w = Math.max(0.02, width - bevel * 2);
  const h = Math.max(0.02, height - bevel * 2);
  const r = Math.max(0.01, Math.min(radius - bevel, Math.min(w, h) * 0.49));
  const d = Math.max(0.02, depth - bevel * 2);

  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments,
    steps: 1,
  });
  geometry.translate(0, 0, -d / 2);
  return geometry;
}

function makeMaterials(lib: TextureLibrary): ModelMaterials {
  const tex = lib.ice;
  const chute = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    roughnessMap: tex.roughnessMap,
    normalScale: new THREE.Vector2(0.62, 0.62),
    color: 0xcfeaff,
    roughness: 0.72,
    metalness: 0.16,
    envMapIntensity: 0.8,
  });

  const iceWall = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    roughnessMap: tex.roughnessMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    color: 0xaee7ff,
    emissive: 0x0c364c,
    emissiveIntensity: 0.55,
    roughness: 0.42,
    metalness: 0.14,
    transparent: true,
    opacity: 0.93,
  });

  const icePillar = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    roughnessMap: tex.roughnessMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: 0xa8d8ff,
    emissive: 0x0a2d4c,
    emissiveIntensity: 0.4,
    roughness: 0.48,
    metalness: 0.1,
    flatShading: true,
  });

  const ramp = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    roughnessMap: tex.roughnessMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: 0x8fdcff,
    emissive: 0x0b4f72,
    emissiveIntensity: 0.65,
    roughness: 0.3,
    metalness: 0.18,
    transparent: true,
    opacity: 0.9,
  });
  ramp.map = tex.map.clone();
  ramp.map.repeat.set(0.45, 0.45);
  ramp.map.needsUpdate = true;

  const zilBase = {
    map: lib.frost.map,
    bumpMap: lib.frost.bumpMap,
    roughnessMap: lib.frost.roughnessMap,
    bumpScale: 0.035,
  };
  const rustBase = {
    map: lib.rust.map,
    bumpMap: lib.rust.bumpMap,
    roughnessMap: lib.rust.roughnessMap,
    bumpScale: 0.06,
  };
  const fabricBase = {
    map: lib.fabric.map,
    bumpMap: lib.fabric.bumpMap,
    roughnessMap: lib.fabric.roughnessMap,
    bumpScale: 0.05,
  };
  const snowBase = {
    map: lib.snow.map,
    bumpMap: lib.snow.bumpMap,
    roughnessMap: lib.snow.roughnessMap,
    bumpScale: 0.09,
  };

  return {
    chute,
    snow: new THREE.MeshStandardMaterial({ ...snowBase, color: 0xe6f1ff, roughness: 0.96, metalness: 0.0 }),
    iceWall,
    icePillar,
    ramp,
    penguinBlack: new THREE.MeshStandardMaterial({ color: 0x1a2a44, roughness: 0.38, metalness: 0.14, bumpMap: lib.snow.bumpMap, bumpScale: 0.015 }),
    penguinWhite: new THREE.MeshStandardMaterial({ color: 0xf2f1e6, roughness: 0.52, metalness: 0.02 }),
    beak: new THREE.MeshStandardMaterial({ color: 0xff8a1c, roughness: 0.34, metalness: 0.05 }),
    scarf: new THREE.MeshStandardMaterial({ color: 0xc9232b, roughness: 0.82, metalness: 0.0 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x05070c, roughness: 0.12, metalness: 0.25 }),
    eyeGlint: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.2 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe3edf5, roughness: 0.16, metalness: 0.72 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x20262f, roughness: 0.46, metalness: 0.7 }),
    zilBody: new THREE.MeshStandardMaterial({ ...zilBase, color: 0xfff1d8, roughness: 0.78, metalness: 0.16 }),
    zilDoor: new THREE.MeshStandardMaterial({ ...zilBase, color: 0xfff8e8, roughness: 0.72, metalness: 0.18 }),
    zilGasket: new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.7, metalness: 0.2 }),
    zilEye: new THREE.MeshStandardMaterial({ color: 0x4a0500, emissive: 0xff0000, emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.0 }),
    zilMouthGlow: new THREE.MeshStandardMaterial({ color: 0x1a0000, emissive: 0xff2a12, emissiveIntensity: 1.5, roughness: 0.4 }),
    rust: new THREE.MeshStandardMaterial({ ...rustBase, color: 0xe2c4aa, roughness: 0.86, metalness: 0.4 }),
    rustDark: new THREE.MeshStandardMaterial({ ...rustBase, color: 0x8d8177, roughness: 0.82, metalness: 0.52 }),
    iron: new THREE.MeshStandardMaterial({ ...rustBase, color: 0x4d5560, roughness: 0.58, metalness: 0.72 }),
    enamel: new THREE.MeshStandardMaterial({
      map: lib.enamel.map,
      bumpMap: lib.enamel.bumpMap,
      roughnessMap: lib.enamel.roughnessMap,
      bumpScale: 0.04,
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.1,
    }),
    enamelRim: new THREE.MeshStandardMaterial({ color: 0x2e6fa8, roughness: 0.3, metalness: 0.22 }),
    salad: new THREE.MeshStandardMaterial({ color: 0xefe3b4, roughness: 0.3, metalness: 0.02 }),
    pea: new THREE.MeshStandardMaterial({ color: 0x4f9f3d, roughness: 0.42, metalness: 0.02 }),
    carrot: new THREE.MeshStandardMaterial({ color: 0xe67826, roughness: 0.46, metalness: 0.02 }),
    potato: new THREE.MeshStandardMaterial({ color: 0xe9d79e, roughness: 0.56, metalness: 0.02 }),
    fabric: new THREE.MeshStandardMaterial({ ...fabricBase, color: 0xf0dcc8, roughness: 0.96, metalness: 0.0 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4a2e1c, roughness: 0.78, metalness: 0.04 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8a744, roughness: 0.32, metalness: 0.8 }),
  };
}

export class ModelKit {
  readonly mats: ModelMaterials;
  private readonly glowTexture: THREE.Texture;

  constructor(lib: TextureLibrary) {
    this.mats = makeMaterials(lib);
    this.glowTexture = lib.softSprite;
  }

  buildPenguin(): PenguinParts {
    const m = this.mats;
    const group = new THREE.Group();
    group.name = "Protocol";

    const sphere = new THREE.SphereGeometry(1, 20, 14);

    const body = cast(new THREE.Mesh(sphere, m.penguinBlack));
    body.scale.set(0.94, 0.95, 1.4);
    body.position.set(0, 0.88, 0.08);
    group.add(body);

    const belly = cast(new THREE.Mesh(sphere, m.penguinWhite), false, true);
    belly.scale.set(0.78, 0.72, 1.22);
    belly.position.set(0, 0.7, -0.06);
    group.add(belly);

    const tail = cast(new THREE.Mesh(sphere, m.penguinBlack));
    tail.scale.set(0.42, 0.18, 0.5);
    tail.position.set(0, 0.52, 1.34);
    tail.rotation.x = -0.35;
    group.add(tail);

    const head = cast(new THREE.Mesh(sphere, m.penguinBlack));
    head.scale.set(0.54, 0.52, 0.54);
    head.position.set(0, 1.62, -0.68);
    group.add(head);

    const cheekGeo = new THREE.SphereGeometry(1, 14, 10);
    for (const side of [-1, 1]) {
      const cheek = cast(new THREE.Mesh(cheekGeo, m.penguinWhite), false, true);
      cheek.scale.set(0.3, 0.35, 0.2);
      cheek.position.set(side * 0.2, 1.58, -1.02);
      group.add(cheek);

      const eye = cast(new THREE.Mesh(cheekGeo, m.eye), false, false);
      eye.scale.set(0.085, 0.1, 0.055);
      eye.position.set(side * 0.2, 1.77, -1.142);
      group.add(eye);

      const glint = new THREE.Mesh(cheekGeo, m.eyeGlint);
      glint.scale.setScalar(0.024);
      glint.position.set(side * 0.2 + 0.028, 1.81, -1.19);
      group.add(glint);
    }

    const beakGeo = new THREE.ConeGeometry(0.2, 0.54, 10, 1);
    const beak = cast(new THREE.Mesh(beakGeo, m.beak));
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, 1.54, -1.34);
    beak.scale.set(1, 1, 0.72);
    group.add(beak);

    // Red scarf: a thick folded ring and two swinging tails.
    const scarfRing = cast(new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.135, 8, 22), m.scarf));
    scarfRing.rotation.x = Math.PI / 2;
    scarfRing.scale.set(1, 1, 0.92);
    scarfRing.position.set(0, 1.33, -0.5);
    group.add(scarfRing);

    const knot = cast(new THREE.Mesh(roundedBoxGeometry(0.46, 0.18, 0.2, 0.08, 3), m.scarf));
    knot.position.set(0, 1.83, 0.34);
    knot.rotation.x = -0.22;
    group.add(knot);

    const tailGeo = roundedBoxGeometry(0.25, 1.0, 0.1, 0.08, 3);
    tailGeo.translate(0, -0.5, 0);
    const scarfA = new THREE.Group();
    scarfA.position.set(-0.26, 1.85, 0.36);
    scarfA.rotation.set(-1.55, 0.08, 0.2);
    scarfA.add(cast(new THREE.Mesh(tailGeo, m.scarf)));
    group.add(scarfA);

    const scarfB = new THREE.Group();
    scarfB.position.set(0.2, 1.87, 0.42);
    scarfB.rotation.set(-1.68, -0.08, -0.16);
    scarfB.add(cast(new THREE.Mesh(tailGeo, m.scarf)));
    group.add(scarfB);

    const flipperGeo = new THREE.SphereGeometry(1, 14, 10);
    const flipperL = new THREE.Group();
    flipperL.position.set(-0.82, 1.08, -0.24);
    const flapL = cast(new THREE.Mesh(flipperGeo, m.penguinBlack));
    flapL.scale.set(0.16, 0.4, 0.62);
    flapL.position.set(-0.2, -0.38, 0.02);
    flapL.rotation.x = -0.25;
    flipperL.add(flapL);
    group.add(flipperL);

    const flipperR = new THREE.Group();
    flipperR.position.set(0.82, 1.08, -0.24);
    const flapR = cast(new THREE.Mesh(flipperGeo, m.penguinBlack));
    flapR.scale.set(0.16, 0.4, 0.62);
    flapR.position.set(0.2, -0.38, 0.02);
    flapR.rotation.x = -0.25;
    flipperR.add(flapR);
    group.add(flipperR);

    const footGeo = new THREE.SphereGeometry(1, 12, 8);
    for (const side of [-1, 1]) {
      const foot = cast(new THREE.Mesh(footGeo, m.beak));
      foot.scale.set(0.28, 0.12, 0.52);
      foot.position.set(side * 0.38, 0.17, -0.55);
      foot.rotation.y = side * 0.16;
      group.add(foot);
    }

    const junkRig = new THREE.Group();
    junkRig.name = "ScrapPile";
    group.add(junkRig);

    return { group, flipperL, flipperR, scarfA, scarfB, junkRig };
  }

  buildZil(): THREE.Group {
    const m = this.mats;
    const group = new THREE.Group();
    group.name = "ZIL";

    const sled = cast(new THREE.Mesh(roundedBoxGeometry(2.5, 0.32, 2.0, 0.14), m.darkMetal));
    sled.position.set(0, 0.22, 0.02);
    group.add(sled);

    for (const side of [-1, 1]) {
      const skid = cast(new THREE.Mesh(roundedBoxGeometry(0.3, 0.16, 2.3, 0.08), m.chrome));
      skid.position.set(side * 0.82, 0.08, 0.02);
      group.add(skid);
    }

    const body = cast(new THREE.Mesh(roundedBoxGeometry(2.32, 2.68, 1.7, 0.42, 6), m.zilBody));
    body.position.set(0, 1.66, 0);
    group.add(body);

    // Front door and freezer panel face +Z so ZIL can stare down the camera.
    const topGasket = cast(new THREE.Mesh(roundedBoxGeometry(2.04, 1.48, 0.06, 0.12), m.zilGasket));
    topGasket.position.set(0, 2.22, 0.835);
    group.add(topGasket);

    const topDoor = cast(new THREE.Mesh(roundedBoxGeometry(1.94, 1.38, 0.14, 0.14), m.zilDoor));
    topDoor.position.set(0, 2.22, 0.87);
    group.add(topDoor);

    const lowerGasket = cast(new THREE.Mesh(roundedBoxGeometry(2.04, 0.94, 0.06, 0.12), m.zilGasket));
    lowerGasket.position.set(0, 1.0, 0.835);
    group.add(lowerGasket);

    const lowerDoor = cast(new THREE.Mesh(roundedBoxGeometry(1.94, 0.84, 0.14, 0.14), m.zilDoor));
    lowerDoor.position.set(0, 1.0, 0.87);
    group.add(lowerDoor);

    // Chrome handle with stand-offs.
    const handle = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.1, 12), m.chrome));
    handle.position.set(0.72, 2.3, 1.06);
    group.add(handle);
    for (const y of [1.86, 2.74]) {
      const standoff = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.2, 10), m.chrome));
      standoff.rotation.x = Math.PI / 2;
      standoff.position.set(0.72, y, 0.985);
      group.add(standoff);
    }

    const lowerHandle = cast(new THREE.Mesh(roundedBoxGeometry(0.72, 0.075, 0.1, 0.03), m.chrome));
    lowerHandle.position.set(-0.2, 1.22, 0.975);
    group.add(lowerHandle);

    // LED eyes, angry steel brows. Additive halos keep the glow deep red.
    const eyeGeo = new THREE.SphereGeometry(1, 14, 10);
    const haloMat = new THREE.MeshBasicMaterial({
      map: this.glowTexture,
      color: 0xff160b,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const haloGeo = new THREE.PlaneGeometry(0.78, 1.06);
    for (const side of [-1, 1]) {
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.set(side * 0.38, 2.57, 0.99);
      group.add(halo);

      const eye = new THREE.Mesh(eyeGeo, m.zilEye);
      eye.scale.set(0.125, 0.185, 0.06);
      eye.position.set(side * 0.38, 2.57, 0.965);
      group.add(eye);

      const brow = cast(new THREE.Mesh(roundedBoxGeometry(0.5, 0.1, 0.11, 0.045), m.darkMetal));
      brow.position.set(side * 0.36, 2.83, 0.975);
      brow.rotation.z = side * 0.29;
      group.add(brow);
    }

    const badgeMat = new THREE.MeshBasicMaterial({
      map: makeZilBadgeTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: true,
    });
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.35), badgeMat);
    badge.position.set(0, 2.18, 0.949);
    group.add(badge);

    // Red-lit compressor grille under the badge.
    const mouthRecess = cast(new THREE.Mesh(roundedBoxGeometry(0.92, 0.36, 0.07, 0.09), m.zilGasket));
    mouthRecess.position.set(0, 1.75, 0.925);
    group.add(mouthRecess);

    const mouthGlow = new THREE.Mesh(roundedBoxGeometry(0.76, 0.24, 0.04, 0.05), m.zilMouthGlow);
    mouthGlow.position.set(0, 1.75, 0.955);
    group.add(mouthGlow);

    for (let i = 0; i < 4; i++) {
      const slat = cast(new THREE.Mesh(roundedBoxGeometry(0.86, 0.052, 0.08, 0.022), m.darkMetal));
      slat.position.set(0, 1.64 + i * 0.074, 0.985);
      group.add(slat);
    }

    // Frost vents on both flanks.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const vent = cast(new THREE.Mesh(roundedBoxGeometry(0.06, 0.075, 0.74, 0.025), m.darkMetal));
        vent.position.set(side * 1.155, 1.02 + i * 0.125, 0.02);
        group.add(vent);
      }
    }

    const topRail = cast(new THREE.Mesh(roundedBoxGeometry(1.55, 0.08, 0.1, 0.035), m.chrome));
    topRail.position.set(0, 3.0, 0.35);
    group.add(topRail);

    const light = new THREE.PointLight(0xff3a1c, 3.0, 8, 2);
    light.position.set(0, 2.0, 1.95);
    light.castShadow = false;
    group.add(light);

    return group;
  }

  buildJunk(kind: JunkKind): THREE.Group {
    switch (kind) {
      case "radiator":
        return this.buildRadiator();
      case "basin":
        return this.buildBasin();
      case "sofa":
        return this.buildSofa();
      case "kettlebell":
        return this.buildKettlebell();
    }
  }

  private buildRadiator(): THREE.Group {
    const m = this.mats;
    const group = new THREE.Group();

    const core = cast(new THREE.Mesh(roundedBoxGeometry(1.14, 0.82, 0.3, 0.1), m.rustDark));
    core.position.set(0, 0.72, 0);
    group.add(core);

    const finGeo = roundedBoxGeometry(0.155, 1.0, 0.48, 0.075, 3);
    for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const fin = cast(new THREE.Mesh(finGeo, m.rust));
      fin.position.set(x, 0.72, 0);
      group.add(fin);
    }

    const pipeGeo = new THREE.CylinderGeometry(0.085, 0.085, 1.36, 10);
    const topPipe = cast(new THREE.Mesh(pipeGeo, m.rustDark));
    topPipe.rotation.z = Math.PI / 2;
    topPipe.position.set(0, 1.27, 0.02);
    group.add(topPipe);

    const bottomPipe = cast(new THREE.Mesh(pipeGeo, m.rustDark));
    bottomPipe.rotation.z = Math.PI / 2;
    bottomPipe.position.set(0, 0.2, 0.02);
    group.add(bottomPipe);

    const legGeo = roundedBoxGeometry(0.18, 0.26, 0.32, 0.05);
    for (const x of [-0.38, 0.38]) {
      const leg = cast(new THREE.Mesh(legGeo, m.iron));
      leg.position.set(x, 0.1, 0);
      group.add(leg);
    }

    const valve = cast(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.045, 7, 14), m.gold));
    valve.position.set(-0.72, 0.95, 0.08);
    valve.rotation.y = Math.PI / 2;
    group.add(valve);

    return group;
  }

  private buildBasin(): THREE.Group {
    const m = this.mats;
    const group = new THREE.Group();

    const points: THREE.Vector2[] = [
      new THREE.Vector2(0.02, 0.0),
      new THREE.Vector2(0.32, 0.0),
      new THREE.Vector2(0.58, 0.06),
      new THREE.Vector2(0.72, 0.26),
      new THREE.Vector2(0.72, 0.42),
      new THREE.Vector2(0.65, 0.46),
      new THREE.Vector2(0.59, 0.39),
      new THREE.Vector2(0.54, 0.17),
      new THREE.Vector2(0.3, 0.09),
      new THREE.Vector2(0.02, 0.09),
    ];
    const bowl = cast(new THREE.Mesh(new THREE.LatheGeometry(points, 20), m.enamel));
    group.add(bowl);

    const rim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.05, 8, 24), m.enamelRim));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.455;
    group.add(rim);

    for (const side of [-1, 1]) {
      const ear = cast(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 6, 12, Math.PI), m.enamelRim));
      ear.position.set(side * 0.74, 0.36, 0);
      ear.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      group.add(ear);
    }

    // Frozen Olivier salad: mayo block, peas, carrots and potatoes set in ice.
    const salad = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.54, 0.2, 18), m.salad));
    salad.position.y = 0.355;
    group.add(salad);

    const frostCap = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.06, 18), m.iceWall));
    frostCap.position.y = 0.47;
    group.add(frostCap);

    const peas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 8, 6), m.pea, 14);
    const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.105, 0.075, 0.105), m.potato, 9);
    const carrots = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.07, 0.09), m.carrot, 8);
    const dummy = new THREE.Object3D();
    let seed = Math.floor(Math.random() * 1000) + 7;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 0.43;
      dummy.position.set(Math.cos(a) * r, 0.515 + rnd() * 0.035, Math.sin(a) * r);
      dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      dummy.scale.setScalar(0.85 + rnd() * 0.4);
      dummy.updateMatrix();
      peas.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 0.12 + Math.sqrt(rnd()) * 0.32;
      dummy.position.set(Math.cos(a) * r, 0.525 + rnd() * 0.02, Math.sin(a) * r);
      dummy.rotation.set(rnd() * 0.8, rnd() * 3, rnd() * 0.8);
      dummy.scale.setScalar(0.85 + rnd() * 0.45);
      dummy.updateMatrix();
      cubes.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < 8; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 0.14 + Math.sqrt(rnd()) * 0.3;
      dummy.position.set(Math.cos(a) * r, 0.535 + rnd() * 0.015, Math.sin(a) * r);
      dummy.rotation.set(rnd() * 0.8, rnd() * 3, rnd() * 0.8);
      dummy.scale.setScalar(0.85 + rnd() * 0.4);
      dummy.updateMatrix();
      carrots.setMatrixAt(i, dummy.matrix);
    }
    peas.castShadow = true;
    cubes.castShadow = true;
    carrots.castShadow = true;
    group.add(peas, cubes, carrots);

    group.scale.setScalar(0.92);
    return group;
  }

  private buildSofa(): THREE.Group {
    const m = this.mats;
    const group = new THREE.Group();

    const base = cast(new THREE.Mesh(roundedBoxGeometry(2.0, 0.46, 0.86, 0.14, 5), m.fabric));
    base.position.set(0, 0.42, 0);
    group.add(base);

    const cushionGeo = roundedBoxGeometry(0.84, 0.25, 0.68, 0.11, 5);
    for (const x of [-0.44, 0.44]) {
      const seat = cast(new THREE.Mesh(cushionGeo, m.fabric));
      seat.position.set(x, 0.77, -0.03);
      seat.rotation.x = -0.04;
      group.add(seat);
    }

    const backGeo = roundedBoxGeometry(0.84, 0.8, 0.28, 0.12, 5);
    for (const x of [-0.44, 0.44]) {
      const back = cast(new THREE.Mesh(backGeo, m.fabric));
      back.position.set(x, 1.17, 0.29);
      back.rotation.x = 0.14;
      group.add(back);
    }

    const armGeo = roundedBoxGeometry(0.3, 0.68, 0.9, 0.12, 5);
    for (const x of [-1.02, 1.02]) {
      const arm = cast(new THREE.Mesh(armGeo, m.fabric));
      arm.position.set(x, 0.73, 0);
      group.add(arm);
    }

    const footGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.2, 8);
    for (const x of [-0.82, 0.82]) {
      for (const z of [-0.3, 0.3]) {
        const foot = cast(new THREE.Mesh(footGeo, m.wood));
        foot.position.set(x, 0.1, z);
        group.add(foot);
      }
    }

    // Broken springs poking out of the front lip.
    const springGeo = new THREE.TorusGeometry(0.145, 0.036, 6, 14);
    for (const x of [0.34, 0.52]) {
      const spring = cast(new THREE.Mesh(springGeo, m.gold));
      spring.position.set(x, 0.36, 0.46);
      spring.rotation.x = Math.PI / 2;
      spring.rotation.z = x * 2;
      group.add(spring);
    }

    return group;
  }

  private buildKettlebell(): THREE.Group {
    const m = this.mats;
    const group = new THREE.Group();

    const body = cast(new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), m.iron));
    body.scale.set(1, 1.03, 0.96);
    body.position.y = 0.58;
    group.add(body);

    const foot = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.16, 14), m.rustDark));
    foot.position.y = 0.14;
    group.add(foot);

    const band = cast(new THREE.Mesh(new THREE.TorusGeometry(0.452, 0.038, 6, 20), m.rust));
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.56;
    group.add(band);

    const handle = cast(new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.09, 8, 18, Math.PI), m.iron));
    handle.position.y = 0.98;
    group.add(handle);

    return group;
  }

  buildBarricade(): THREE.Group {
    const m = this.mats;
    const group = new THREE.Group();
    const blockGeo = roundedBoxGeometry(0.98, 0.74, 0.46, 0.13, 3);

    const layout: Vec3Tuple[] = [
      [-1.0, 0.38, 0],
      [0, 0.38, 0.03],
      [1.0, 0.38, -0.03],
      [-0.5, 1.07, 0],
      [0.5, 1.07, 0.02],
      [0, 1.75, 0],
    ];
    for (let i = 0; i < layout.length; i++) {
      const [x, y, z] = layout[i];
      const block = cast(new THREE.Mesh(blockGeo, m.iceWall));
      block.position.set(x, y, z);
      block.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.025;
      group.add(block);
    }

    const shardGeo = new THREE.ConeGeometry(0.2, 0.75, 5);
    for (const side of [-1, 1]) {
      const shard = cast(new THREE.Mesh(shardGeo, m.iceWall));
      shard.position.set(side * 1.24, 0.95, 0.02);
      shard.rotation.z = side * 0.65;
      group.add(shard);
    }
    return group;
  }

  buildRamp(): THREE.Group {
    const shape = new THREE.Shape();
    shape.moveTo(-2.1, 0);
    shape.lineTo(2.1, 0);
    shape.lineTo(2.1, 1.35);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: 3.7, bevelEnabled: false, steps: 1 });
    geo.rotateY(Math.PI / 2);
    geo.translate(-1.85, 0.01, 0);
    geo.computeVertexNormals();

    const group = new THREE.Group();
    const wedge = cast(new THREE.Mesh(geo, this.mats.ramp));
    group.add(wedge);

    for (const side of [-1, 1]) {
      const railShape = new THREE.Shape();
      railShape.moveTo(-2.1, 0);
      railShape.lineTo(2.1, 0);
      railShape.lineTo(2.1, 1.5);
      railShape.closePath();
      const railGeo = new THREE.ExtrudeGeometry(railShape, { depth: 0.18, bevelEnabled: false, steps: 1 });
      railGeo.rotateY(Math.PI / 2);
      railGeo.translate(-0.09, 0.02, 0);
      const rail = cast(new THREE.Mesh(railGeo, this.mats.iceWall));
      rail.position.x = side * 1.86;
      group.add(rail);
    }
    return group;
  }

  buildIcePillar(seed: number): THREE.Group {
    const group = new THREE.Group();
    let s = seed * 9301 + 49297;
    const rnd = (): number => {
      s = (s * 233280 + 49297) % 233280;
      return s / 233280;
    };
    const count = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < count; i++) {
      const height = 3.0 + rnd() * 4.2;
      const radius = 0.55 + rnd() * 0.45;
      const geo = new THREE.CylinderGeometry(radius * 0.2, radius, height, 6, 1);
      const pillar = cast(new THREE.Mesh(geo, this.mats.icePillar));
      pillar.position.set((rnd() - 0.5) * 1.7, height * 0.45, (rnd() - 0.5) * 1.5);
      pillar.rotation.z = (rnd() - 0.5) * 0.26;
      pillar.rotation.x = (rnd() - 0.5) * 0.2;
      group.add(pillar);
    }
    return group;
  }

  buildDecoMound(): THREE.Group {
    const group = new THREE.Group();
    const geo = new THREE.SphereGeometry(1, 12, 8);
    const moundA = cast(new THREE.Mesh(geo, this.mats.snow));
    moundA.scale.set(2.9, 0.95, 5.4);
    moundA.position.set(0, -0.38, 0);
    group.add(moundA);
    const moundB = cast(new THREE.Mesh(geo, this.mats.snow));
    moundB.scale.set(1.8, 0.7, 2.8);
    moundB.position.set(0.9, -0.26, 3.2);
    group.add(moundB);
    return group;
  }
}
