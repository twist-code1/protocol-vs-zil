import * as THREE from "three";

export interface PBRSet {
  map: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface TextureLibrary {
  ice: PBRSet;
  frost: PBRSet;
  rust: PBRSet;
  enamel: PBRSet;
  fabric: PBRSet;
  snow: PBRSet;
  softSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
}

type Ctx2D = CanvasRenderingContext2D;

function makeCanvas(width: number, height = width): { canvas: HTMLCanvasElement; ctx: Ctx2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is not available");
  return { canvas, ctx };
}

function makeTexture(canvas: HTMLCanvasElement, color: boolean, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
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

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(edge0: number, edge1: number, v: number): number {
  const t = clamp01((v - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Convert a grayscale height field into a tiling tangent-space normal map. */
function normalMapFromHeight(height: Float32Array, size: number, strength: number, anisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  const data = image.data;

  for (let y = 0; y < size; y++) {
    const yUp = (y - 1 + size) % size;
    const yDown = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xLeft = (x - 1 + size) % size;
      const xRight = (x + 1) % size;

      const dx = (height[y * size + xRight] - height[y * size + xLeft]) * strength;
      const dy = (height[yDown * size + x] - height[yUp * size + x]) * strength;

      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(image, 0, 0);
  return makeTexture(canvas, false, anisotropy);
}

function grayscaleTexture(values: Float32Array, size: number, anisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = Math.round(clamp01(values[i]) * 255);
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v;
    image.data[i * 4 + 2] = v;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return makeTexture(canvas, false, anisotropy);
}

/* ------------------------------------------------------------------ */
/* Scratched chute ice: clawed grooves, belly skid marks, slush glints */
/* ------------------------------------------------------------------ */

function makeIce(anisotropy: number): PBRSet {
  const size = 512;
  const rng = makeRng(1337);
  const { canvas: colorCanvas, ctx: colorCtx } = makeCanvas(size);
  const colorImage = colorCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const grooveCount = 9;
  const grooveX: number[] = [];
  const groovePhase: number[] = [];
  const grooveWidth: number[] = [];
  const grooveForce: number[] = [];
  for (let k = 0; k < grooveCount; k++) {
    grooveX.push(rng() * size);
    groovePhase.push(rng() * Math.PI * 2);
    grooveWidth.push(k < 3 ? 5 + rng() * 4 : 1.4 + rng() * 2.2);
    grooveForce.push(k < 3 ? 0.85 + rng() * 0.35 : 0.35 + rng() * 0.35);
  }

  const seedNoise = new Float32Array(size * size);
  for (let i = 0; i < seedNoise.length; i++) seedNoise[i] = rng();

  for (let y = 0; y < size; y++) {
    const py = y / size;
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = seedNoise[idx];
      const wave = Math.sin(x * 0.033 + Math.sin(py * Math.PI * 4) * 1.7) * 9 + Math.sin(y * 0.05 + x * 0.021) * 6;
      const large = Math.sin((x * 0.012) + Math.cos(y * 0.014) * 1.3) * 11;

      let groove = 0;
      for (let k = 0; k < grooveCount; k++) {
        const gx = grooveX[k] + Math.sin(py * Math.PI * 2 * (1 + (k % 3)) + groovePhase[k]) * (9 + k * 1.5);
        let d = Math.abs(x - gx);
        d = Math.min(d, size - d);
        const w = grooveWidth[k];
        groove += Math.exp(-(d * d) / (2 * w * w)) * grooveForce[k];
      }
      groove = Math.min(1, groove);

      // fine feather scratches, mostly lengthwise
      const scratch = smooth(0.966, 0.998, seedNoise[((x * 7 + 113) % size) * size + ((y + Math.floor(x * 0.04)) % size)]) * 0.55;

      let h = 0.54 + (wave + large) * 0.012 + (n - 0.5) * 0.075 - groove * 0.4 - scratch * 0.14;
      heights[idx] = clamp01(h);

      const iceR = 137 + large * 1.1;
      const iceG = 192 + large * 0.9;
      const iceB = 228 + large * 0.45;
      let r = iceR + (n - 0.5) * 22 - groove * 34 - scratch * 14;
      let g = iceG + (n - 0.5) * 20 - groove * 30 - scratch * 10;
      let b = iceB + (n - 0.5) * 16 - groove * 18 - scratch * 4;

      const glint = smooth(0.9, 1, groove) * 34 + scratch * 48;
      r += glint;
      g += glint;
      b += glint;

      const ci = idx * 4;
      colorImage.data[ci] = Math.max(0, Math.min(255, r));
      colorImage.data[ci + 1] = Math.max(0, Math.min(255, g));
      colorImage.data[ci + 2] = Math.max(0, Math.min(255, b));
      colorImage.data[ci + 3] = 255;

      rough[idx] = clamp01(0.2 + n * 0.11 + groove * 0.23 + scratch * 0.24 - glint * 0.001);
    }
  }

  colorCtx.putImageData(colorImage, 0, 0);

  // add long sparkling skate sweeps on top of the base ice
  colorCtx.lineCap = "round";
  for (let i = 0; i < 26; i++) {
    const x0 = rng() * size;
    colorCtx.beginPath();
    colorCtx.moveTo(x0, -10);
    colorCtx.bezierCurveTo(x0 + (rng() - 0.5) * 36, size * 0.33, x0 + (rng() - 0.5) * 42, size * 0.66, x0 + (rng() - 0.5) * 26, size + 10);
    colorCtx.strokeStyle = i % 3 === 0 ? "rgba(255,255,255,0.22)" : "rgba(215,244,255,0.1)";
    colorCtx.lineWidth = i % 3 === 0 ? 1.7 : 3.2;
    colorCtx.stroke();
  }
  // slushy patches and trapped air bubbles
  for (let i = 0; i < 90; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 1 + rng() * 3.4;
    colorCtx.beginPath();
    colorCtx.arc(x, y, rad, 0, Math.PI * 2);
    colorCtx.fillStyle = rng() > 0.45 ? "rgba(240,252,255,0.38)" : "rgba(58,120,164,0.28)";
    colorCtx.fill();
  }

  const map = makeTexture(colorCanvas, true, anisotropy);
  const normalMap = normalMapFromHeight(heights, size, 7.5, anisotropy);
  const roughnessMap = grayscaleTexture(rough, size, anisotropy);
  return { map, normalMap, roughnessMap };
}

/* ------------------------------------------------------------------ */
/* Frosted cream enamel for the ZIL refrigerator                        */
/* ------------------------------------------------------------------ */

function makeFrost(anisotropy: number): PBRSet {
  const size = 256;
  const rng = makeRng(4242);
  const { canvas, ctx } = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const noise = new Float32Array(size * size);
  for (let i = 0; i < noise.length; i++) noise[i] = rng();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = noise[idx];
      const grain = noise[((x * 13 + 31) % size) * size + ((y * 7 + 17) % size)];
      const frost = smooth(0.55, 0.92, 0.55 * Math.sin(x * 0.055 + y * 0.012) * 0.5 + 0.5 * n + 0.22 * Math.sin(y * 0.09));
      const streak = smooth(0.72, 1, 0.5 + 0.5 * Math.sin(x * 0.42 + Math.sin(y * 0.025) * 4)) * (0.35 + n * 0.4);

      let r = 236 - frost * 34 - streak * 16 + (n - 0.5) * 8;
      let g = 231 - frost * 17 - streak * 8 + (n - 0.5) * 8;
      let b = 214 + frost * 19 + streak * 12 + (n - 0.5) * 8;

      // tiny rust freckles from decades in the garage
      if (grain > 0.992) {
        r = 152;
        g = 94;
        b = 56;
      }

      const i = idx * 4;
      image.data[i] = Math.max(0, Math.min(255, r));
      image.data[i + 1] = Math.max(0, Math.min(255, g));
      image.data[i + 2] = Math.max(0, Math.min(255, b));
      image.data[i + 3] = 255;

      heights[idx] = clamp01(0.45 + frost * 0.3 + streak * 0.18 + (grain > 0.992 ? 0.18 : 0) + (n - 0.5) * 0.05);
      rough[idx] = clamp01(0.22 + frost * 0.28 + streak * 0.25 + (grain > 0.992 ? 0.5 : 0));
    }
  }

  ctx.putImageData(image, 0, 0);
  return {
    map: makeTexture(canvas, true, anisotropy),
    bumpMap: grayscaleTexture(heights, size, anisotropy),
    roughnessMap: grayscaleTexture(rough, size, anisotropy),
  };
}

/* ------------------------------------------------------------------ */
/* Rusty, pitted Soviet iron                                            */
/* ------------------------------------------------------------------ */

function makeRust(anisotropy: number): PBRSet {
  const size = 256;
  const rng = makeRng(987);
  const { canvas, ctx } = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const noise = new Float32Array(size * size);
  for (let i = 0; i < noise.length; i++) noise[i] = rng();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = noise[idx];
      const n2 = noise[((x * 5 + 9) % size) * size + ((y * 3 + 5) % size)];
      const patch = 0.5 + 0.26 * Math.sin(x * 0.047 + Math.sin(y * 0.031) * 2.1) + 0.2 * Math.sin(y * 0.071 + x * 0.013);
      const t = clamp01(patch * 0.75 + n * 0.38 - 0.08);
      const steel = smooth(0.58, 0.8, 0.5 + 0.5 * Math.sin(x * 0.03 - y * 0.041 + n2 * 1.8)) * smooth(0.8, 1, n2);

      let r = mix(61, 184, t);
      let g = mix(41, 96, t);
      let b = mix(32, 46, t);
      r = mix(r, 112, steel * 0.7);
      g = mix(g, 108, steel * 0.7);
      b = mix(b, 104, steel * 0.7);

      const i = idx * 4;
      image.data[i] = Math.max(0, Math.min(255, r + (n2 - 0.5) * 26));
      image.data[i + 1] = Math.max(0, Math.min(255, g + (n2 - 0.5) * 20));
      image.data[i + 2] = Math.max(0, Math.min(255, b + (n2 - 0.5) * 16));
      image.data[i + 3] = 255;

      heights[idx] = clamp01(0.42 + t * 0.22 + (n - 0.5) * 0.34 - steel * 0.14);
      rough[idx] = clamp01(0.52 + t * 0.26 + n * 0.14 - steel * 0.28);
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.lineCap = "round";
  for (let i = 0; i < 22; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 80, y + (rng() - 0.5) * 80);
    ctx.strokeStyle = "rgba(228,220,205,0.2)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  return {
    map: makeTexture(canvas, true, anisotropy),
    bumpMap: grayscaleTexture(heights, size, anisotropy),
    roughnessMap: grayscaleTexture(rough, size, anisotropy),
  };
}

/* ------------------------------------------------------------------ */
/* Chipped blue-white enamel for the basin                              */
/* ------------------------------------------------------------------ */

function makeEnamel(anisotropy: number): PBRSet {
  const size = 256;
  const rng = makeRng(2025);
  const { canvas, ctx } = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const noise = new Float32Array(size * size);
  for (let i = 0; i < noise.length; i++) noise[i] = rng();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = noise[idx];
      const n2 = noise[((x * 11 + 3) % size) * size + ((y * 17 + 7) % size)];
      const cloud = 0.5 + 0.5 * Math.sin(x * 0.028 + n * 1.4) * Math.cos(y * 0.034);
      const chipField = 0.5 + 0.34 * Math.sin(x * 0.061 + y * 0.017) + 0.22 * Math.sin(y * 0.083 - x * 0.022) + (n2 - 0.5) * 0.2;
      const chip = smooth(0.9, 1.02, chipField);

      let r = mix(188, 232, cloud) + (n - 0.5) * 10;
      let g = mix(215, 238, cloud) + (n - 0.5) * 10;
      let b = mix(220, 236, cloud) + (n - 0.5) * 8;
      r = mix(r, 56, chip);
      g = mix(g, 46, chip);
      b = mix(b, 40, chip);

      const i = idx * 4;
      image.data[i] = Math.max(0, Math.min(255, r));
      image.data[i + 1] = Math.max(0, Math.min(255, g));
      image.data[i + 2] = Math.max(0, Math.min(255, b));
      image.data[i + 3] = 255;

      heights[idx] = clamp01(0.58 - chip * 0.42 + (n - 0.5) * 0.1);
      rough[idx] = clamp01(0.12 + chip * 0.66 + cloud * 0.08);
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.strokeStyle = "rgba(54, 68, 78, 0.32)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    let x = rng() * size;
    let y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 26;
      y += (rng() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  return {
    map: makeTexture(canvas, true, anisotropy),
    bumpMap: grayscaleTexture(heights, size, anisotropy),
    roughnessMap: grayscaleTexture(rough, size, anisotropy),
  };
}

/* ------------------------------------------------------------------ */
/* Worn plaid upholstery for the spring sofa                            */
/* ------------------------------------------------------------------ */

function makeFabric(anisotropy: number): PBRSet {
  const size = 256;
  const rng = makeRng(777);
  const { canvas, ctx } = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const noise = new Float32Array(size * size);
  for (let i = 0; i < noise.length; i++) noise[i] = rng();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = noise[idx];
      const weave = ((x >> 1) + (y >> 1)) % 2 === 0 ? 1.05 : 0.9;
      const mx = x % 64;
      const my = y % 64;

      // cream plaid bands and thin, dark tattersall lines
      const bandX = mx < 13 ? 1 : 0;
      const bandY = my < 13 ? 1 : 0;
      const lineX = mx > 27 && mx < 31 ? 1 : 0;
      const lineY = my > 27 && my < 31 ? 1 : 0;

      let r = 112;
      let g = 76;
      let b = 52;
      if (bandX || bandY) {
        r = 166;
        g = 124;
        b = 78;
      }
      if (bandX && bandY) {
        r = 198;
        g = 158;
        b = 104;
      }
      if (lineX || lineY) {
        r = 46;
        g = 42;
        b = 34;
      }
      // a second, muted green stripe
      if (mx > 44 && mx < 50) {
        r = mix(r, 82, 0.6);
        g = mix(g, 104, 0.6);
        b = mix(b, 78, 0.6);
      }
      if (my > 44 && my < 50) {
        r = mix(r, 82, 0.6);
        g = mix(g, 104, 0.6);
        b = mix(b, 78, 0.6);
      }

      const wear = 0.5 + 0.5 * Math.sin(x * 0.043 + Math.cos(y * 0.021) * 2) * Math.sin(y * 0.037);
      const thread = 0.86 + 0.18 * n + (weave - 0.97) * 0.6;

      const i = idx * 4;
      image.data[i] = Math.max(0, Math.min(255, (r + wear * 22) * thread));
      image.data[i + 1] = Math.max(0, Math.min(255, (g + wear * 18) * thread));
      image.data[i + 2] = Math.max(0, Math.min(255, (b + wear * 12) * thread));
      image.data[i + 3] = 255;

      heights[idx] = clamp01(0.48 + (weave - 0.97) * 0.55 + (n - 0.5) * 0.12);
      rough[idx] = clamp01(0.76 + n * 0.16 - wear * 0.08);
    }
  }
  ctx.putImageData(image, 0, 0);

  // frayed, darker scuffs
  ctx.lineCap = "round";
  for (let i = 0; i < 18; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 46, y + (rng() - 0.5) * 30);
    ctx.strokeStyle = "rgba(38,26,20,0.36)";
    ctx.lineWidth = 1 + rng() * 2;
    ctx.stroke();
  }

  return {
    map: makeTexture(canvas, true, anisotropy),
    bumpMap: grayscaleTexture(heights, size, anisotropy),
    roughnessMap: grayscaleTexture(rough, size, anisotropy),
  };
}

/* ------------------------------------------------------------------ */
/* Soft wind-packed snow for banks, spray and slopes                    */
/* ------------------------------------------------------------------ */

function makeSnow(anisotropy: number): PBRSet {
  const size = 256;
  const rng = makeRng(8181);
  const { canvas, ctx } = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const noise = new Float32Array(size * size);
  for (let i = 0; i < noise.length; i++) noise[i] = rng();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = noise[idx];
      const drift = Math.sin(x * 0.036 + Math.sin(y * 0.021) * 2.2) * 0.5 + 0.5;
      const h = 0.5 + drift * 0.18 + (n - 0.5) * 0.18;
      heights[idx] = clamp01(h);
      const shade = 222 + drift * 16 + (n - 0.5) * 10;
      const i = idx * 4;
      image.data[i] = Math.min(255, shade - 6);
      image.data[i + 1] = Math.min(255, shade + 2);
      image.data[i + 2] = Math.min(255, shade + 12);
      image.data[i + 3] = 255;
      rough[idx] = clamp01(0.5 + n * 0.28);
    }
  }
  ctx.putImageData(image, 0, 0);
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rng() * 0.45})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
  }
  return {
    map: makeTexture(canvas, true, anisotropy),
    bumpMap: grayscaleTexture(heights, size, anisotropy),
    roughnessMap: grayscaleTexture(rough, size, anisotropy),
  };
}

function makeRadialSprite(inner: string, mid: string, outer: string): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.35, mid);
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTextureLibrary(anisotropy: number): TextureLibrary {
  const aniso = Math.min(8, Math.max(1, anisotropy));
  return {
    ice: makeIce(aniso),
    frost: makeFrost(aniso),
    rust: makeRust(aniso),
    enamel: makeEnamel(aniso),
    fabric: makeFabric(aniso),
    snow: makeSnow(aniso),
    softSprite: makeRadialSprite("rgba(255,255,255,1)", "rgba(240,250,255,0.62)", "rgba(220,240,255,0)"),
    sparkSprite: makeRadialSprite("rgba(255,255,235,1)", "rgba(255,190,80,0.8)", "rgba(255,90,10,0)"),
  };
}

/** Small canvas label for the ZIL door badge. */
export function makeZilBadgeTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 96);
  ctx.clearRect(0, 0, 256, 96);
  const chrome = ctx.createLinearGradient(0, 10, 0, 86);
  chrome.addColorStop(0, "#fff8dd");
  chrome.addColorStop(0.45, "#c9a45d");
  chrome.addColorStop(0.52, "#6f5528");
  chrome.addColorStop(0.6, "#f3dc9d");
  chrome.addColorStop(1, "#8b6a33");
  ctx.fillStyle = chrome;
  ctx.font = "900 74px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 4;
  ctx.fillText("ЗИЛ", 128, 51);
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(70,45,15,0.85)";
  ctx.strokeText("ЗИЛ", 128, 51);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
