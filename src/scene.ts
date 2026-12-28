import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export interface SceneRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  anisotropy: number;
  resize(): void;
  trackShadow(focus: THREE.Vector3): void;
  updateSky(time: number): void;
  render(): void;
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uTop;
  uniform vec3 uHorizonCool;
  uniform vec3 uHorizonWarm;
  uniform vec3 uAuroraCool;
  uniform vec3 uAuroraViolet;

  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    float az = atan(d.x, -d.z);

    // Twilight gradient: deep polar blue up top, a thin warm band on the horizon.
    float sunSide = smoothstep(-0.9, 0.95, cos(az + 0.42));
    float horizonMix = 1.0 - smoothstep(-0.015, 0.2, y);
    vec3 horizon = mix(uHorizonCool, uHorizonWarm, sunSide * 0.8);
    vec3 col = mix(uTop, horizon, horizonMix);
    col = mix(col, horizon * 0.28, smoothstep(0.0, -0.2, y));
    col += uHorizonWarm * sunSide * exp(-pow(max(y, 0.0) * 7.5, 2.0)) * 0.18;

    vec3 sunDir = normalize(vec3(-0.36, 0.075, -0.93));
    float sunDot = max(dot(d, sunDir), 0.0);
    col += vec3(1.0, 0.4, 0.15) * (pow(sunDot, 28.0) * 0.28 + pow(sunDot, 240.0) * 0.6);

    // Stars scattered across the high polar sky.
    vec2 sph = vec2(atan(d.z, d.x) * 2.7, asin(clamp(d.y, -1.0, 1.0)) * 4.2);
    vec2 cell = floor(sph * 12.0);
    vec2 f = fract(sph * 12.0) - 0.5;
    float h = hash21(cell);
    vec2 jitter = (vec2(hash21(cell + 1.7), hash21(cell + 8.3)) - 0.5) * 0.56;
    float star = smoothstep(0.22, 0.02, length(f - jitter)) * step(0.965, h);
    float twinkle = 0.55 + 0.45 * sin(uTime * 2.1 + h * 41.0);
    col += vec3(0.72, 0.86, 1.0) * star * twinkle * smoothstep(0.08, 0.4, y) * 1.15;

    // Main aurora curtain, a rippling green-blue ribbon.
    float bandCenter = 0.17 + 0.05 * sin(az * 2.4 + uTime * 0.13) + 0.028 * sin(az * 6.3 - uTime * 0.19 + 1.7);
    float dy = y - bandCenter;
    float curtain = exp(-dy * dy * 88.0);
    float rays = 0.5 + 0.5 * sin(az * 54.0 + sin(az * 4.2 + uTime * 0.27) * 2.8 + y * 16.0);
    float rays2 = 0.4 + 0.6 * sin(az * 15.0 - uTime * 0.17 + 2.0) * sin(az * 9.0 + uTime * 0.11 + 0.6);
    float ribbon = curtain * (0.22 + 0.78 * pow(rays, 1.9) * clamp(rays2 + 0.35, 0.0, 1.0));
    vec3 auroraCol = mix(uAuroraCool, vec3(0.1, 0.38, 1.0), smoothstep(0.12, 0.34, y));
    col += auroraCol * ribbon * 1.25 * smoothstep(0.0, 0.08, y);

    // Higher violet fringe.
    float topCenter = 0.3 + 0.04 * sin(az * 3.1 - uTime * 0.11 + 2.4);
    float dy2 = y - topCenter;
    float fringe = exp(-dy2 * dy2 * 130.0);
    float fringeRays = 0.5 + 0.5 * sin(az * 38.0 + sin(az * 3.0 + uTime * 0.2) * 2.0 + 0.8);
    col += uAuroraViolet * fringe * (0.2 + 0.8 * pow(fringeRays, 1.6)) * 0.62;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createScene(canvas: HTMLCanvasElement): SceneRig {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
    alpha: false,
    stencil: false,
  });
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x132640, 0.0082);

  const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 950);
  camera.position.set(0, 5, 12);

  // Exactly three lights: one shadow-casting key, one hemisphere, one red ZIL lamp.
  const hemiLight = new THREE.HemisphereLight(0x7db6ff, 0x1b2538, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffc58e, 2.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -24;
  sunLight.shadow.camera.right = 24;
  sunLight.shadow.camera.top = 24;
  sunLight.shadow.camera.bottom = -24;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 72;
  sunLight.shadow.camera.updateProjectionMatrix();
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.035;
  sunLight.shadow.radius = 2;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const skyGeometry = new THREE.SphereGeometry(520, 32, 20);
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: new THREE.Color(0x030714) },
      uHorizonCool: { value: new THREE.Color(0x1b3a63) },
      uHorizonWarm: { value: new THREE.Color(0xff8a4f) },
      uAuroraCool: { value: new THREE.Color(0x2dffb0) },
      uAuroraViolet: { value: new THREE.Color(0x7a4dff) },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  scene.add(sky);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Bloom runs at half resolution: soft glow, low fill-rate cost.
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.38, 1.04);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const sunOffset = new THREE.Vector3(-13.5, 19, 11.5);

  const applySize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 1.25);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.setSize(Math.max(1, Math.floor(w * pr * 0.5)), Math.max(1, Math.floor(h * pr * 0.5)));
  };
  applySize();
  window.addEventListener("resize", applySize);

  return {
    renderer,
    scene,
    camera,
    composer,
    bloomPass,
    sunLight,
    hemiLight,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    resize: applySize,
    trackShadow(focus: THREE.Vector3): void {
      sunLight.target.position.copy(focus);
      sunLight.position.copy(focus).add(sunOffset);
      sunLight.target.updateMatrixWorld();
    },
    updateSky(time: number): void {
      sky.position.copy(camera.position);
      skyMaterial.uniforms.uTime.value = time;
    },
    render(): void {
      composer.render();
    },
  };
}
