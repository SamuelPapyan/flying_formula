import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { sampleTrack, type TrackLayout } from './tracks';
import {
  buildCyberMegapolisScenery,
  updateCyberPlasmaLogoLanguage,
  type AnimatedSceneryItem,
} from './cyberMegapolis';
import { buildPixelValleyScenery, updatePixelPlasmaLogoLanguage } from './pixelValley';
import { buildNeoOasisScenery, updateOasisPlasmaLogoLanguage } from './neoOasis';
import { buildPortalHubScenery, updatePortalPlasmaLogoLanguage } from './portalHub';
import { buildGrandstandCrowd } from './spectators';
import { getTrackAtmosphere, readStoredTimeOfDay, resolveTimeOfDay } from './atmosphere';
import { t } from './i18n';
import { preloadLogos } from './logos';
import {
  buildGarageHolidayDecorations,
  buildTrackHolidayDecorations,
  createChristmasWreathVisual,
  createSnowfallSystem,
  readStoredHolidayMode,
  setHolidayModeState,
  type SnowfallSystem,
} from './holiday';
import type { LanguageCode, ResolvedTimeOfDay, TimeOfDayMode, TrackConfig } from './types';

export interface LoadedModels {
  kartScene: THREE.Group;
  obstacleScene: THREE.Group;
  grandstandScene: THREE.Group;
  roadTexture: THREE.Texture;
}

export interface KartVisual {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  detachables: THREE.Object3D[];
  detachedMask: boolean[];
  shieldFlash: number;
}

export interface DebrisPiece {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  life: number;
}

export interface SparkBurst {
  points: THREE.Points;
  velocities: Float32Array;
  life: number;
  maxLife: number;
}

export interface ConfettiBurst {
  mesh: THREE.InstancedMesh;
  positions: Float32Array;
  velocities: Float32Array;
  rotations: Float32Array;
  rotSpeeds: Float32Array;
  count: number;
  life: number;
  maxLife: number;
}

interface FloatingObstacleAnim {
  root: THREE.Object3D;
  baseY: number;
  phase: number;
}

interface RingVisualPair {
  normal: THREE.Group;
  wreath: THREE.Group;
}

export class WorldRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly composer: EffectComposer;
  public readonly bloomPass: UnrealBloomPass;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunLightOffset = new THREE.Vector3(30, 52, -35);
  public readonly skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uTime: { value: number };
    uPortalMode: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunHaloColor: { value: THREE.Color };
    uSunDiscColor: { value: THREE.Color };
    uSunGlowScale: { value: number };
    uCloudColor: { value: THREE.Color };
    uCloudOpacity: { value: number };
    uStarIntensity: { value: number };
  };

  public trackGroup = new THREE.Group();
  public dynamicGroup = new THREE.Group();
  public garageGroup = new THREE.Group();
  public garageKart: THREE.Group | null = null;
  public coinMeshes: THREE.Mesh[] = [];
  public ringMeshes: THREE.Group[] = [];
  public boostMeshes: THREE.Mesh[] = [];
  public debris: DebrisPiece[] = [];
  public sparks: SparkBurst[] = [];
  public confettiBursts: ConfettiBurst[] = [];
  private confettiDummy = new THREE.Object3D();

  private floatingObstacles: FloatingObstacleAnim[] = [];
  private animatedScenery: AnimatedSceneryItem[] = [];
  private sceneryUpdaters: Array<(dt: number, elapsed: number) => void> = [];
  private models: LoadedModels | null = null;
  private skyMesh: THREE.Mesh;
  private resizeHandler: () => void;
  private currentTrackConfig: TrackConfig | null = null;
  private lastLayout: TrackLayout | null = null;
  private timeOfDayMode: TimeOfDayMode = readStoredTimeOfDay();
  private resolvedTimeOfDay: ResolvedTimeOfDay = resolveTimeOfDay(this.timeOfDayMode);
  private baseFogDensity = 0.00105;
  private holidayMode: boolean = readStoredHolidayMode();
  private ringVisualPairs: RingVisualPair[] = [];
  private holidayTrackGroup: THREE.Group | null = null;
  private holidayGarageGroup: THREE.Group | null = null;
  private holidayGarageUpdater: ((dt: number, elapsed: number) => void) | null = null;
  private snowfall: SnowfallSystem;
  private speedBoostTex: THREE.CanvasTexture;
  private flyBoostTex: THREE.CanvasTexture;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 860;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x3b1f4c, 0.0009);

    this.camera = new THREE.PerspectiveCamera(
      62,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.2,
      1800,
    );
    this.camera.position.set(0, 6, 14);

    // Post-processing pipeline (runs uniformly on all renderers)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, window.innerWidth / 2), Math.max(1, window.innerHeight / 2)),
      0.26,
      0.38,
      0.88,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Lighting rig (kept constant across scenes to avoid shader recompiles)
    this.hemiLight = new THREE.HemisphereLight(0xffb8e6, 0x262958, 1.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcf9e, 2.8);
    this.sunLight.position.set(35, 58, -45);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 180;
    const d = 32;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Dynamic atmosphere sky dome shader (adapts smoothly to dawn, day, dusk, night & track)
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x151442) },
      uMidColor: { value: new THREE.Color(0x6e2569) },
      uHorizonColor: { value: new THREE.Color(0xff7755) },
      uTime: { value: 0 },
      uPortalMode: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.2, 0.15, -0.97).normalize() },
      uSunHaloColor: { value: new THREE.Color(0xff7b42) },
      uSunDiscColor: { value: new THREE.Color(0xffebcc) },
      uSunGlowScale: { value: 1.0 },
      uCloudColor: { value: new THREE.Color(0xff6e9e) },
      uCloudOpacity: { value: 0.24 },
      uStarIntensity: { value: 0.35 },
    };
    const skyGeo = new THREE.SphereGeometry(1200, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform float uTime;
        uniform float uPortalMode;
        uniform vec3 uSunDir;
        uniform vec3 uSunHaloColor;
        uniform vec3 uSunDiscColor;
        uniform float uSunGlowScale;
        uniform vec3 uCloudColor;
        uniform float uCloudOpacity;
        uniform float uStarIntensity;
        varying vec3 vWorldDir;

        float hash31(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yzx + 19.19);
          return fract((p.x + p.y) * p.z);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.42, 0.65, h));
          col = mix(col, uTopColor, smoothstep(0.62, 0.92, h));

          // Deepen the lower abyss below the horizon on Portal Hub for crisp black/sky-blue contrast
          float lowerAbyss = smoothstep(0.48, 0.22, h) * uPortalMode;
          col = mix(col, uTopColor, lowerAbyss * 0.82);

          // Procedural twinkling starfield in the upper dome (dawn/dusk/night)
          if (uStarIntensity > 0.01 && dir.y > 0.04) {
            vec3 cell = floor(dir * 165.0);
            float rnd = hash31(cell);
            if (rnd > 0.992) {
              vec3 cellCenter = normalize(cell + 0.5);
              float d = length(dir - cellCenter) * 165.0;
              float starShape = smoothstep(0.42, 0.05, d);
              float twinkle = 0.65 + 0.35 * sin(uTime * (2.0 + fract(rnd * 73.1) * 3.5) + rnd * 60.0);
              float elevFade = smoothstep(0.05, 0.28, dir.y);
              vec3 starCol = mix(vec3(0.85, 0.93, 1.0), vec3(1.0, 0.95, 0.85), fract(rnd * 19.7));
              col += starCol * starShape * twinkle * elevFade * uStarIntensity * 1.15;
            }
          }

          // Glowing sun / moon / energy star
          vec3 sunDir = normalize(uSunDir);
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += uSunHaloColor * pow(sunDot, 14.0) * 0.72 * uSunGlowScale;
          col += uSunDiscColor * smoothstep(0.9962, 0.9992, sunDot) * 1.35 * max(0.75, uSunGlowScale);

          // Stylized cloud / aurora ribbons
          float band = sin(dir.x * 9.0 + uTime * 0.08) * cos(dir.z * 6.0 - uTime * 0.05);
          float cloudMask = smoothstep(0.48, 0.58, h) * (1.0 - smoothstep(0.64, 0.78, h));
          col += uCloudColor * max(band, 0.0) * cloudMask * uCloudOpacity;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    this.scene.add(this.trackGroup);
    this.scene.add(this.dynamicGroup);
    this.garageGroup.visible = false;
    this.scene.add(this.garageGroup);

    // Snowfall particle system (only visible when Holiday Mode is ON and outside garage)
    this.snowfall = createSnowfallSystem();
    this.snowfall.points.visible = this.holidayMode;
    this.scene.add(this.snowfall.points);

    // Procedural animated textures for Speed Boost plates and Fly Boost takeoff ramps
    this.speedBoostTex = this.createSpeedBoostTexture();
    this.flyBoostTex = this.createFlyBoostTexture();

    // Handle context loss gracefully
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.resizeHandler = () => this.onResize();
    window.addEventListener('resize', this.resizeHandler);
  }

  /**
   * Procedural high-visibility Speed Boost plate texture: dark metallic pad with
   * glowing amber-gold & electric orange forward chevrons and neon edge bars.
   * Drawn pointing UP (toward y=0) so planes rotated X(-PI/2) + Y(PI) point forward (+tangent).
   */
  private createSpeedBoostTexture(): THREE.CanvasTexture {
    const w = 256;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Dark metallic boost pad base
    const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
    baseGrad.addColorStop(0, '#1c1208');
    baseGrad.addColorStop(0.14, '#2a1a0a');
    baseGrad.addColorStop(0.5, '#3b210b');
    baseGrad.addColorStop(0.86, '#2a1a0a');
    baseGrad.addColorStop(1, '#1c1208');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle speed grid lines
    ctx.strokeStyle = 'rgba(255, 190, 60, 0.16)';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(22, y);
      ctx.lineTo(w - 22, y);
      ctx.stroke();
    }

    // Glowing side border rails
    ctx.fillStyle = '#ff8c1a';
    ctx.fillRect(4, 0, 12, h);
    ctx.fillRect(w - 16, 0, 12, h);
    ctx.fillStyle = '#fff0a6';
    ctx.fillRect(8, 0, 4, h);
    ctx.fillRect(w - 12, 0, 4, h);

    // 4 crisp repeating forward-pointing speed chevrons (tile seamlessly vertically!)
    const chevronCount = 4;
    const pitch = h / chevronCount;
    for (let i = -1; i <= chevronCount; i++) {
      const cy = i * pitch + pitch * 0.5;

      // Outer glowing orange-gold chevron
      ctx.save();
      ctx.shadowColor = '#ff7b00';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#ff9900';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, cy - 42);
      ctx.lineTo(w - 30, cy + 16);
      ctx.lineTo(w - 30, cy + 44);
      ctx.lineTo(w * 0.5, cy - 14);
      ctx.lineTo(30, cy + 44);
      ctx.lineTo(30, cy + 16);
      ctx.closePath();
      ctx.fill();

      // Inner blazing yellow-white core chevron
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ffe96b';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, cy - 34);
      ctx.lineTo(w - 42, cy + 18);
      ctx.lineTo(w - 42, cy + 32);
      ctx.lineTo(w * 0.5, cy - 20);
      ctx.lineTo(42, cy + 32);
      ctx.lineTo(42, cy + 18);
      ctx.closePath();
      ctx.fill();

      // Secondary trailing micro-chevron
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, cy + 8);
      ctx.lineTo(w - 64, cy + 42);
      ctx.lineTo(w - 64, cy + 50);
      ctx.lineTo(w * 0.5, cy + 16);
      ctx.lineTo(64, cy + 50);
      ctx.lineTo(64, cy + 42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Procedural high-visibility Fly Boost takeoff ramp texture: deep azure-cyan pad
   * with glowing electric sky-blue/white winged flight chevrons pointing UP (forward).
   */
  private createFlyBoostTexture(): THREE.CanvasTexture {
    const w = 256;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Deep sky-tech metallic base
    const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
    baseGrad.addColorStop(0, '#071b30');
    baseGrad.addColorStop(0.18, '#0c2f4f');
    baseGrad.addColorStop(0.5, '#124670');
    baseGrad.addColorStop(0.82, '#0c2f4f');
    baseGrad.addColorStop(1, '#071b30');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // Glowing takeoff energy edge strips
    ctx.fillStyle = '#00d8ff';
    ctx.fillRect(4, 0, 12, h);
    ctx.fillRect(w - 16, 0, 12, h);
    ctx.fillStyle = '#d8f9ff';
    ctx.fillRect(8, 0, 4, h);
    ctx.fillRect(w - 12, 0, 4, h);

    // Subtle vertical updraft energy streaks
    ctx.fillStyle = 'rgba(86, 240, 255, 0.16)';
    for (let x = 36; x < w - 36; x += 28) {
      ctx.fillRect(x, 0, 3, h);
    }

    // 3 repeating winged upward takeoff chevrons (seamless vertical loop)
    const count = 3;
    const pitch = h / count;
    for (let i = -1; i <= count; i++) {
      const cy = i * pitch + pitch * 0.5;
      ctx.save();
      ctx.shadowColor = '#2cf4ff';
      ctx.shadowBlur = 18;

      // Swept stylized aero-wings flanking the central flight arrow
      ctx.fillStyle = '#2cf4ff';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + side * 14, cy - 10);
        ctx.lineTo(w * 0.5 + side * 98, cy + 28);
        ctx.lineTo(w * 0.5 + side * 86, cy + 44);
        ctx.lineTo(w * 0.5 + side * 14, cy + 12);
        ctx.closePath();
        ctx.fill();

        // Second lower wing feather
        ctx.fillStyle = '#6cf7ff';
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + side * 14, cy + 20);
        ctx.lineTo(w * 0.5 + side * 78, cy + 48);
        ctx.lineTo(w * 0.5 + side * 66, cy + 60);
        ctx.lineTo(w * 0.5 + side * 14, cy + 36);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#2cf4ff';
      }

      // Central soaring takeoff arrow / chevron in bright white-cyan & gold tip
      ctx.fillStyle = '#e8fcff';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, cy - 62);
      ctx.lineTo(w * 0.5 + 38, cy - 14);
      ctx.lineTo(w * 0.5 + 16, cy - 14);
      ctx.lineTo(w * 0.5 + 16, cy + 46);
      ctx.lineTo(w * 0.5 - 16, cy + 46);
      ctx.lineTo(w * 0.5 - 16, cy - 14);
      ctx.lineTo(w * 0.5 - 38, cy - 14);
      ctx.closePath();
      ctx.fill();

      // Golden-white flight crest accent at arrowhead
      ctx.fillStyle = '#ffe566';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, cy - 54);
      ctx.lineTo(w * 0.5 + 22, cy - 22);
      ctx.lineTo(w * 0.5, cy - 30);
      ctx.lineTo(w * 0.5 - 22, cy - 22);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  onResize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
  }

  async loadAssets(onProgress: (p: number, label: string) => void): Promise<LoadedModels> {
    const gltfLoader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();

    onProgress(0.18, t().loadKarts);
    const kartGltf = await gltfLoader.loadAsync('assets/models/flying_kart.glb');

    onProgress(0.38, t().loadArenas);
    const [obsGltf, standGltf] = await Promise.all([
      gltfLoader.loadAsync('assets/models/obstacle_drone.glb'),
      gltfLoader.loadAsync('assets/models/grandstand.glb'),
    ]);

    onProgress(0.58, t().loadTextures);
    const [roadTexture] = await Promise.all([
      texLoader.loadAsync('assets/textures/track_road.jpg'),
      preloadLogos(),
    ]);
    roadTexture.colorSpace = THREE.SRGBColorSpace;
    roadTexture.wrapS = THREE.RepeatWrapping;
    roadTexture.wrapT = THREE.RepeatWrapping;
    roadTexture.anisotropy = 4;

    this.models = {
      kartScene: kartGltf.scene,
      obstacleScene: obsGltf.scene,
      grandstandScene: standGltf.scene,
      roadTexture,
    };

    this.buildGarageShowcase();
    return this.models;
  }

  hasModels(): boolean {
    return this.models !== null;
  }

  getModels(): LoadedModels {
    if (!this.models) throw new Error('Assets not loaded yet');
    return this.models;
  }

  private buildGarageShowcase(): void {
    if (!this.models) return;
    this.garageGroup.clear();

    // Shared hangar materials
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x161d34,
      metalness: 0.68,
      roughness: 0.28,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x1c2440,
      metalness: 0.62,
      roughness: 0.38,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x2c3658,
      metalness: 0.78,
      roughness: 0.25,
    });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x7ef9ff,
      emissive: 0x2cf4ff,
      emissiveIntensity: 2.3,
      roughness: 0.15,
    });
    const magentaGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff75c3,
      emissive: 0xff3ca6,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    // 1. Sleek metallic hangar deck floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(54, 34), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(-1, -0.44, -2);
    floor.receiveShadow = true;
    this.garageGroup.add(floor);

    // Subtle floor accent strips leading to the turntable
    for (const zOff of [-5.8, 4.6]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(28, 0.03, 0.14), cyanGlowMat);
      strip.position.set(-1, -0.42, zOff);
      this.garageGroup.add(strip);
    }

    // 2. Multi-tiered Holographic Turntable Pedestal (matching reference)
    const outerStep = new THREE.Mesh(
      new THREE.CylinderGeometry(4.55, 5.15, 0.22, 48),
      trimMat,
    );
    outerStep.position.set(0, -0.33, 0);
    outerStep.receiveShadow = true;
    this.garageGroup.add(outerStep);

    const midStep = new THREE.Mesh(
      new THREE.CylinderGeometry(3.85, 4.25, 0.22, 48),
      wallMat,
    );
    midStep.position.set(0, -0.14, 0);
    midStep.receiveShadow = true;
    this.garageGroup.add(midStep);

    const holoDiscMat = new THREE.MeshStandardMaterial({
      color: 0x1a3f5c,
      emissive: 0x1cc8e8,
      emissiveIntensity: 0.28,
      metalness: 0.55,
      roughness: 0.24,
    });
    const holoDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(3.38, 3.45, 0.08, 48),
      holoDiscMat,
    );
    holoDisc.position.set(0, -0.01, 0);
    holoDisc.receiveShadow = true;
    this.garageGroup.add(holoDisc);

    // Inner bright glowing cyan ring & outer thin neon ring
    const pedestalRingMat = new THREE.MeshStandardMaterial({
      color: 0x7ef9ff,
      emissive: 0x2cf4ff,
      emissiveIntensity: 1.45,
      roughness: 0.15,
    });
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.52, 0.09, 14, 64),
      pedestalRingMat,
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.02;
    this.garageGroup.add(innerRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.58, 0.045, 10, 64),
      pedestalRingMat,
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = -0.22;
    this.garageGroup.add(outerRing);

    // Subtle translucent holographic light aura rising around pedestal rim
    const curtainMat = new THREE.MeshBasicMaterial({
      color: 0x2cf4ff,
      transparent: true,
      opacity: 0.045,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const curtain = new THREE.Mesh(
      new THREE.CylinderGeometry(3.52, 3.52, 1.15, 48, 1, true),
      curtainMat,
    );
    curtain.position.set(0, 0.58, 0);
    this.garageGroup.add(curtain);

    // 3. Panoramic Beveled Hangar Window Wall behind the kart (z = -9.5)
    // Leaves a wide panoramic viewport open to the sunset sky dome!
    const winZ = -9.6;
    const winW = 19.5;
    const winH = 8.4;
    const wallCenterX = -0.8;

    // Bottom sill wall
    const sill = new THREE.Mesh(new THREE.BoxGeometry(46, 2.4, 1.6), wallMat);
    sill.position.set(wallCenterX, 0.45, winZ);
    this.garageGroup.add(sill);

    // Top lintel & hangar ceiling canopy
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(46, 5.2, 2.0), wallMat);
    lintel.position.set(wallCenterX, winH + 2.6, winZ);
    this.garageGroup.add(lintel);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(54, 24), wallMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(wallCenterX, 9.6, -1.5);
    this.garageGroup.add(ceiling);

    // Left & right side bulkhead walls flanking the panoramic window
    const leftBulk = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 2.0), wallMat);
    leftBulk.position.set(wallCenterX - winW * 0.5 - 7, 4.8, winZ);
    this.garageGroup.add(leftBulk);

    const rightBulk = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 2.0), wallMat);
    rightBulk.position.set(wallCenterX + winW * 0.5 + 7, 4.8, winZ);
    this.garageGroup.add(rightBulk);

    // Angled octagonal window corner bevels (top-left, top-right, bottom-left, bottom-right)
    const bevelGeo = new THREE.BoxGeometry(3.8, 0.9, 1.85);
    const bevelSpecs: Array<[number, number, number]> = [
      [wallCenterX - winW * 0.5 + 0.9, winH - 0.1, Math.PI / 4],
      [wallCenterX + winW * 0.5 - 0.9, winH - 0.1, -Math.PI / 4],
      [wallCenterX - winW * 0.5 + 0.9, 1.9, -Math.PI / 4],
      [wallCenterX + winW * 0.5 - 0.9, 1.9, Math.PI / 4],
    ];
    for (const [bx, by, rotZ] of bevelSpecs) {
      const bMesh = new THREE.Mesh(bevelGeo, trimMat);
      bMesh.position.set(bx, by, winZ);
      bMesh.rotation.z = rotZ;
      this.garageGroup.add(bMesh);
    }

    // Glowing cyan ceiling light bars & subtle magenta window frame accent
    for (const lx of [-6.5, 0.5, 7.5]) {
      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 12), cyanGlowMat);
      lightBar.position.set(lx, 9.45, -2.5);
      this.garageGroup.add(lightBar);
    }
    const sillTrim = new THREE.Mesh(new THREE.BoxGeometry(winW - 1.4, 0.1, 0.16), magentaGlowMat);
    sillTrim.position.set(wallCenterX, 1.68, winZ + 0.85);
    this.garageGroup.add(sillTrim);

    // 4. Exterior Sky Track Vista visible through the panoramic window
    const vistaGroup = new THREE.Group();
    const rampMat = new THREE.MeshStandardMaterial({
      color: 0x383e66,
      metalness: 0.55,
      roughness: 0.42,
    });
    // Rising sky-stair / launch ramp silhouette outside on the left-center of the window
    for (let i = 0; i < 12; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.48, 1.5), rampMat);
      step.position.set(-7.5 + i * 0.55, 1.2 + i * 0.52, -26 - i * 1.1);
      vistaGroup.add(step);
    }
    // Floating sky track bridge & glowing portal arch in the sunset clouds
    const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(11, 0.6, 3.2), rampMat);
    skyBridge.position.set(2.5, 7.6, -40);
    skyBridge.rotation.y = -0.35;
    vistaGroup.add(skyBridge);

    const vistaRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 10, 32), cyanGlowMat);
    vistaRing.position.set(3.2, 9.8, -39);
    vistaRing.rotation.y = -0.35;
    vistaGroup.add(vistaRing);

    // Distant floating sky grandstand visible on the right side of the panoramic window
    const distantStand = this.models.grandstandScene.clone(true);
    distantStand.position.set(13.5, 4.2, -35);
    distantStand.scale.setScalar(0.55);
    distantStand.rotation.y = -0.65;
    vistaGroup.add(distantStand);
    this.garageGroup.add(vistaGroup);

    // 5. Player's Hero Flying Kart centered on the holographic turntable
    const visual = this.createKartVisual(0xff2e63, 0x2cf4ff);
    visual.root.position.set(0, 0.16, 0);
    visual.root.rotation.y = -0.62;
    this.garageKart = visual.root;
    this.garageGroup.add(visual.root);

    // 6. Toggleable 3D Holiday Hangar Decorations (trees, gifts, candy canes, garlands, sparkles)
    const holidayGarage = buildGarageHolidayDecorations();
    holidayGarage.group.visible = this.holidayMode;
    this.holidayGarageGroup = holidayGarage.group;
    this.holidayGarageUpdater = holidayGarage.update;
    this.garageGroup.add(holidayGarage.group);
  }

  createKartVisual(paintHex: number, glowHex: number): KartVisual {
    const models = this.getModels();
    const root = new THREE.Group();
    const bodyTilt = new THREE.Group();
    root.add(bodyTilt);

    const clone = models.kartScene.clone(true);
    const detachables: THREE.Object3D[] = [];
    const detachNames = ['wing_left', 'wing_right', 'spoiler', 'front_wing'];

    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material instanceof THREE.MeshStandardMaterial) {
          const m = child.material.clone();
          if (m.name === 'hull_paint') {
            m.color.setHex(paintHex);
          } else if (m.name === 'glow_trim') {
            m.color.setHex(glowHex);
            m.emissive.setHex(glowHex);
            m.emissiveIntensity = 2.6;
          } else if (m.name === 'thruster_core') {
            m.emissive.setHex(0xff5522);
            m.emissiveIntensity = 3.5;
          }
          child.material = m;
        }
        if (detachNames.includes(child.name)) {
          detachables.push(child);
        }
      }
    });

    clone.rotation.y = Math.PI;
    bodyTilt.add(clone);

    const flameGeo = new THREE.ConeGeometry(0.24, 1.9, 12);
    flameGeo.rotateX(-Math.PI / 2);
    flameGeo.translate(0, 0, -0.95);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff6b35,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flameLeft = new THREE.Mesh(flameGeo, flameMat.clone());
    flameLeft.position.set(-0.38, 0.6, -1.65);
    const flameRight = new THREE.Mesh(flameGeo, flameMat.clone());
    flameRight.position.set(0.38, 0.6, -1.65);
    bodyTilt.add(flameLeft, flameRight);

    return {
      root,
      bodyTilt,
      flameLeft,
      flameRight,
      detachables,
      detachedMask: detachables.map(() => false),
      shieldFlash: 0,
    };
  }

  buildTrackScene(layout: TrackLayout): void {
    const cfg = layout.config;
    this.clearTrackScene();
    this.lastLayout = layout;
    this.applyTrackTheme(cfg);

    const models = this.getModels();
    const halfW = cfg.roadWidth * 0.5;

    const isPortal = cfg.id === 'portal';
    const roadMat = new THREE.MeshStandardMaterial({
      map: models.roadTexture,
      color: isPortal ? 0x6e85a1 : 0xffffff,
      roughness: isPortal ? 0.32 : 0.42,
      metalness: isPortal ? 0.55 : 0.35,
    });
    const underMat = new THREE.MeshStandardMaterial({
      color: isPortal ? 0x050810 : 0x161936,
      emissive: cfg.railColor,
      emissiveIntensity: 0.35,
      side: THREE.BackSide,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: cfg.railColor,
      emissive: cfg.railColor,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const launchEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xffa030,
      emissive: 0xff5e1a,
      emissiveIntensity: 1.05,
      roughness: 0.3,
    });
    const landingEdgeMat = new THREE.MeshStandardMaterial({
      color: 0x30e88c,
      emissive: 0x16c8d8,
      emissiveIntensity: 1.15,
      roughness: 0.3,
    });

    // 1. Segmented Road Ribbons (leaving true open Air Spaces between road sections!)
    for (const seg of layout.roadSegments) {
      const segLen = seg.endS - seg.startS;
      const steps = Math.max(40, Math.round(segLen / 5.5));
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const leftRailPts: THREE.Vector3[] = [];
      const rightRailPts: THREE.Vector3[] = [];

      for (let i = 0; i <= steps; i++) {
        const s = seg.startS + (i / steps) * segLen;
        const sample = sampleTrack(cfg, s);
        const pL = sample.pos.clone().addScaledVector(sample.right, -halfW);
        const pR = sample.pos.clone().addScaledVector(sample.right, halfW);

        positions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
        normals.push(sample.up.x, sample.up.y, sample.up.z, sample.up.x, sample.up.y, sample.up.z);
        uvs.push(0, s * 0.08, 1, s * 0.08);

        leftRailPts.push(pL.clone().add(new THREE.Vector3(0, 0.55, 0)));
        rightRailPts.push(pR.clone().add(new THREE.Vector3(0, 0.55, 0)));

        if (i < steps) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }

      const roadGeo = new THREE.BufferGeometry();
      roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      roadGeo.setIndex(indices);

      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.receiveShadow = true;
      this.trackGroup.add(roadMesh);

      const underMesh = new THREE.Mesh(roadGeo, underMat);
      underMesh.position.y = -0.38;
      this.trackGroup.add(underMesh);

      // Glowing neon side rails along this road segment only
      const railSteps = Math.max(32, Math.round(steps * 0.75));
      const leftCurve = new THREE.CatmullRomCurve3(leftRailPts);
      const rightCurve = new THREE.CatmullRomCurve3(rightRailPts);
      this.trackGroup.add(new THREE.Mesh(new THREE.TubeGeometry(leftCurve, railSteps, 0.28, 6, false), railMat));
      this.trackGroup.add(new THREE.Mesh(new THREE.TubeGeometry(rightCurve, railSteps, 0.28, 6, false), railMat));

      // Glowing launch-edge threshold strip at the trailing end of the road
      const endSample = sampleTrack(cfg, seg.endS - 0.6);
      const endStrip = new THREE.Mesh(new THREE.BoxGeometry(cfg.roadWidth + 0.6, 0.42, 1.6), launchEdgeMat);
      endStrip.position.copy(endSample.pos).add(new THREE.Vector3(0, 0.14, 0));
      endStrip.lookAt(endStrip.position.clone().add(endSample.tangent));
      this.trackGroup.add(endStrip);

      // Glowing landing apron strip at the leading start of the road
      const startSample = sampleTrack(cfg, seg.startS + 0.8);
      const startStrip = new THREE.Mesh(new THREE.BoxGeometry(cfg.roadWidth + 0.6, 0.42, 1.8), landingEdgeMat);
      startStrip.position.copy(startSample.pos).add(new THREE.Vector3(0, 0.14, 0));
      startStrip.lookAt(startStrip.position.clone().add(startSample.tangent));
      this.trackGroup.add(startStrip);
    }

    // 2. Speeding plates (road sections only) with animated Speed Boost chevron texture
    const boostGeo = new THREE.PlaneGeometry(1, 1);
    boostGeo.rotateX(-Math.PI / 2);
    boostGeo.rotateY(Math.PI); // Canvas UP maps to +Z (+tangent, forward along road)
    const boostMat = new THREE.MeshStandardMaterial({
      map: this.speedBoostTex,
      emissiveMap: this.speedBoostTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.45,
      roughness: 0.24,
      metalness: 0.28,
    });
    for (const b of layout.boosts) {
      const sample = sampleTrack(cfg, b.s);
      const mesh = new THREE.Mesh(boostGeo, boostMat);
      mesh.scale.set(b.width, 1, b.length);
      mesh.position.copy(sample.pos).addScaledVector(sample.right, b.lateral);
      mesh.position.y += 0.14;
      mesh.lookAt(mesh.position.clone().add(sample.tangent));
      this.trackGroup.add(mesh);
      this.boostMeshes.push(mesh);
    }

    // 3. Three Fly Boost Launch Ramps at the trailing edge of every road section
    //    Oriented cleanly UPWARD toward the air zone (rotateX(-0.24) pitches +Z front lip UP!)
    const rampDeckGeo = new THREE.BoxGeometry(1, 0.36, 1);
    const rampTopGeo = new THREE.PlaneGeometry(1, 1);
    rampTopGeo.rotateX(-Math.PI / 2);
    rampTopGeo.rotateY(Math.PI); // Canvas UP maps to +Z (+tangent, up the ramp toward the air zone)
    const rampTrimGeo = new THREE.BoxGeometry(0.16, 0.54, 1.02);
    const rampSupportGeo = new THREE.BoxGeometry(0.92, 1, 0.34);

    const rampBodyMat = new THREE.MeshStandardMaterial({
      color: 0x0b2540,
      emissive: 0x0d5c8a,
      emissiveIntensity: 0.45,
      roughness: 0.34,
      metalness: 0.68,
    });
    const rampFlyMat = new THREE.MeshStandardMaterial({
      map: this.flyBoostTex,
      emissiveMap: this.flyBoostTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.45,
      roughness: 0.22,
      metalness: 0.25,
    });
    const rampTrimMat = new THREE.MeshStandardMaterial({
      color: 0x56f0ff,
      emissive: 0x00d8ff,
      emissiveIntensity: 1.4,
      roughness: 0.22,
    });
    for (const r of layout.ramps) {
      const sample = sampleTrack(cfg, r.s);
      const rampGroup = new THREE.Group();

      const deck = new THREE.Mesh(rampDeckGeo, rampBodyMat);
      deck.scale.set(r.width, 1, r.length);
      rampGroup.add(deck);

      // Textured Fly Boost top takeoff surface
      const topSurface = new THREE.Mesh(rampTopGeo, rampFlyMat);
      topSurface.scale.set(r.width * 0.96, 1, r.length * 0.98);
      topSurface.position.set(0, 0.2, 0);
      rampGroup.add(topSurface);

      const leftTrim = new THREE.Mesh(rampTrimGeo, rampTrimMat);
      leftTrim.scale.set(1, 1, r.length);
      leftTrim.position.set(-r.width * 0.5, 0.1, 0);
      rampGroup.add(leftTrim);

      const rightTrim = new THREE.Mesh(rampTrimGeo, rampTrimMat);
      rightTrim.scale.set(1, 1, r.length);
      rightTrim.position.set(r.width * 0.5, 0.1, 0);
      rampGroup.add(rightTrim);

      // Front takeoff support strut anchoring the elevated lip to the road
      const frontSupport = new THREE.Mesh(rampSupportGeo, rampBodyMat);
      frontSupport.scale.set(r.width, r.height * 0.85, 1);
      frontSupport.position.set(0, -r.height * 0.44, r.length * 0.44);
      frontSupport.rotation.x = 0.24; // stay vertical in world space
      rampGroup.add(frontSupport);

      rampGroup.position.copy(sample.pos).addScaledVector(sample.right, r.lateral);
      rampGroup.position.y += r.height * 0.48;
      rampGroup.lookAt(rampGroup.position.clone().add(sample.tangent));
      rampGroup.rotateX(-0.24); // negative X rotation pitches local +Z (front lip) UPWARD!
      this.trackGroup.add(rampGroup);
    }

    // 4. Huge glowing aerial flying rings — strictly in Air Zones!
    const outerRingGeo = new THREE.TorusGeometry(6.4, 0.44, 14, 42);
    const innerRingGeo = new THREE.TorusGeometry(5.65, 0.18, 10, 36);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: cfg.accentColor,
      emissive: cfg.accentColor,
      emissiveIntensity: 2.8,
      roughness: 0.15,
    });
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: isPortal ? 0xffffff : 0xffd147,
      emissive: isPortal ? 0xb8f2ff : 0xffb732,
      emissiveIntensity: isPortal ? 2.1 : 2.6,
      roughness: 0.15,
    });
    for (const ring of layout.rings) {
      const sample = sampleTrack(cfg, ring.s);
      const g = new THREE.Group();

      const normalVisual = new THREE.Group();
      normalVisual.add(new THREE.Mesh(outerRingGeo, outerRingMat));
      normalVisual.add(new THREE.Mesh(innerRingGeo, innerRingMat));
      normalVisual.visible = !this.holidayMode;

      const wreathVisual = createChristmasWreathVisual();
      wreathVisual.visible = this.holidayMode;

      g.add(normalVisual, wreathVisual);
      this.ringVisualPairs.push({ normal: normalVisual, wreath: wreathVisual });

      g.position.copy(sample.pos).addScaledVector(sample.right, ring.lateral);
      g.position.y += ring.altitude;
      g.lookAt(g.position.clone().add(sample.tangent));
      this.trackGroup.add(g);
      this.ringMeshes.push(g);
    }

    // 5. Obstacles: Standing road barriers vs Floating sky mines/drones
    const standBaseGeo = new THREE.CylinderGeometry(1.75, 2.05, 0.55, 8);
    const standBaseMat = new THREE.MeshStandardMaterial({
      color: 0x1c203d,
      metalness: 0.72,
      roughness: 0.3,
    });
    const standStripeGeo = new THREE.CylinderGeometry(1.82, 1.82, 0.16, 8);
    const standStripeMat = new THREE.MeshStandardMaterial({
      color: 0xff3b5c,
      emissive: 0xff3b5c,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    });
    const floatHaloGeo = new THREE.TorusGeometry(2.15, 0.14, 10, 28);
    const floatHaloMat = new THREE.MeshStandardMaterial({
      color: 0xff5522,
      emissive: 0xff3ca6,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    });

    for (const obs of layout.obstacles) {
      const sample = sampleTrack(cfg, obs.s);
      const holder = new THREE.Group();
      holder.position.copy(sample.pos).addScaledVector(sample.right, obs.lateral);
      holder.position.y += obs.altitude;
      holder.lookAt(holder.position.clone().add(sample.tangent));

      const m = models.obstacleScene.clone(true);
      if (obs.kind === 'standing') {
        // Planted firmly on the road with a neon hazard pedestal
        const base = new THREE.Mesh(standBaseGeo, standBaseMat);
        base.position.y = 0.28;
        base.receiveShadow = true;
        base.castShadow = true;
        const stripe = new THREE.Mesh(standStripeGeo, standStripeMat);
        stripe.position.y = 0.42;
        m.position.y = 0.48;
        holder.add(base, stripe, m);
      } else {
        // Floating aerial hazard with glowing plasma ring
        const halo = new THREE.Mesh(floatHaloGeo, floatHaloMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.9;
        holder.add(m, halo);
        this.floatingObstacles.push({
          root: holder,
          baseY: holder.position.y,
          phase: obs.id * 1.17,
        });
      }
      this.trackGroup.add(holder);
    }

    // 6. Collectible coins
    const coinGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.24, 18);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xffd147,
      emissive: 0xff9f1a,
      emissiveIntensity: 1.5,
      metalness: 0.85,
      roughness: 0.18,
    });
    for (const c of layout.coins) {
      const sample = sampleTrack(cfg, c.s);
      const mesh = new THREE.Mesh(coinGeo, coinMat);
      mesh.position.copy(sample.pos).addScaledVector(sample.right, c.lateral);
      mesh.position.y += c.altitude;
      this.trackGroup.add(mesh);
      this.coinMeshes.push(mesh);
    }

    // 7. Start / Finish Holographic Arch at s = 0 (crossed every lap!)
    const finSample = sampleTrack(cfg, 0);
    const finishGroup = new THREE.Group();
    finishGroup.position.copy(finSample.pos);
    finishGroup.lookAt(finSample.pos.clone().add(finSample.tangent));
    const hasCustomArena =
      cfg.id === 'cyber' || cfg.id === 'pixel' || cfg.id === 'oasis' || cfg.id === 'portal';
    const pillarGeo = new THREE.BoxGeometry(1.4, hasCustomArena ? 15.2 : 16, 1.4);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: cfg.id === 'portal' ? 0x070b14 : hasCustomArena ? 0x162044 : 0xffffff,
      emissive:
        cfg.id === 'pixel'
          ? 0x42ff9e
          : cfg.id === 'oasis'
            ? 0x58ffd6
            : cfg.id === 'portal'
              ? 0x38bdf8
              : 0x2cf4ff,
      emissiveIntensity: hasCustomArena ? 0.72 : 2.0,
    });
    const pLeft = new THREE.Mesh(pillarGeo, pillarMat);
    pLeft.position.set(-halfW - 0.8, hasCustomArena ? 7.6 : 8, 0);
    const pRight = new THREE.Mesh(pillarGeo, pillarMat);
    pRight.position.set(halfW + 0.8, hasCustomArena ? 7.6 : 8, 0);
    const bannerGeo = new THREE.BoxGeometry(cfg.roadWidth + 3.2, hasCustomArena ? 1.1 : 2.6, 1.2);
    const bannerMat = new THREE.MeshStandardMaterial({
      color: cfg.id === 'portal' ? 0xffffff : 0xffd147,
      emissive:
        cfg.id === 'pixel'
          ? 0xff75c3
          : cfg.id === 'oasis'
            ? 0xffb84d
            : cfg.id === 'portal'
              ? 0x38bdf8
              : 0xff3ca6,
      emissiveIntensity: hasCustomArena ? 0.8 : 2.4,
    });
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, hasCustomArena ? 13.8 : 15.2, 0);

    // Glowing start/finish stripe across the road surface
    const lineGeo = new THREE.PlaneGeometry(cfg.roadWidth - 0.4, 2.6);
    lineGeo.rotateX(-Math.PI / 2);
    const lineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: cfg.id === 'portal' ? 0x38bdf8 : 0xffd147,
      emissiveIntensity: hasCustomArena ? 0.78 : 1.8,
      roughness: 0.25,
    });
    const startLine = new THREE.Mesh(lineGeo, lineMat);
    startLine.position.set(0, 0.12, 0);

    finishGroup.add(pLeft, pRight, banner, startLine);
    this.trackGroup.add(finishGroup);

    // 8. Track-specific Environment Scenery
    if (cfg.id === 'cyber') {
      const cyberRes = buildCyberMegapolisScenery(layout, this.trackGroup);
      this.animatedScenery.push(...cyberRes.animated);
      this.sceneryUpdaters.push(cyberRes.update);
    } else if (cfg.id === 'pixel') {
      const pixelRes = buildPixelValleyScenery(layout, this.trackGroup);
      this.animatedScenery.push(...pixelRes.animated);
      this.sceneryUpdaters.push(pixelRes.update);
    } else if (cfg.id === 'oasis') {
      const oasisRes = buildNeoOasisScenery(layout, this.trackGroup);
      this.animatedScenery.push(...oasisRes.animated);
      this.sceneryUpdaters.push(oasisRes.update);
    } else if (cfg.id === 'portal') {
      const portalRes = buildPortalHubScenery(layout, this.trackGroup);
      this.animatedScenery.push(...portalRes.animated);
      this.sceneryUpdaters.push(portalRes.update);
    }

    if (hasCustomArena) {
      const crowdRes = buildGrandstandCrowd(layout, this.trackGroup);
      this.sceneryUpdaters.push(crowdRes.update);
    }

    if (!hasCustomArena) {
      // Floating Sky Grandstands & Themed Islands flanking the closed loop
      const islandRockMat = new THREE.MeshStandardMaterial({
        color: 0x2a2444,
        roughness: 0.85,
        metalness: 0.15,
      });
      const islandTopMat = new THREE.MeshStandardMaterial({
        color: cfg.islandColor,
        roughness: 0.65,
        metalness: 0.2,
      });
      const towerMat = new THREE.MeshStandardMaterial({
        color: 0x1a1e3f,
        emissive: cfg.railColor,
        emissiveIntensity: 0.65,
        roughness: 0.35,
        metalness: 0.7,
      });

      const sceneryCount = 26;
      for (let i = 0; i < sceneryCount; i++) {
        const s = (i / sceneryCount) * cfg.length + 35;
        const sample = sampleTrack(cfg, s);
        const side = i % 2 === 0 ? 1 : -1;
        const dist = halfW + 28 + (i % 3) * 16;

        if (i % 4 === 0) {
          const stand = models.grandstandScene.clone(true);
          stand.position.copy(sample.pos).addScaledVector(sample.right, side * (halfW + 21));
          stand.position.y += 4 + (i % 2) * 5;
          stand.lookAt(sample.pos.clone().add(new THREE.Vector3(0, 4, 0)));
          this.trackGroup.add(stand);
        } else {
          const isl = new THREE.Group();
          const rad = 11 + (i % 4) * 4;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, rad * 1.45, 7), islandRockMat);
          cone.rotation.x = Math.PI;
          cone.position.y = -rad * 0.72;
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.05, rad * 0.92, 2.4, 7), islandTopMat);
          cap.position.y = 1.2;
          isl.add(cone, cap);

          if (cfg.id === 'portal') {
            for (let b = 0; b < 3; b++) {
              const h = 8 + ((i + b) % 4) * 5;
              const tower = new THREE.Mesh(new THREE.BoxGeometry(3.5, h, 3.5), towerMat);
              tower.position.set((b - 1) * 4.5, 2.2 + h * 0.5, (b % 2) * 3 - 1.5);
              isl.add(tower);
            }
          } else {
            for (let b = 0; b < 3; b++) {
              const h = 5 + ((i + b) % 3) * 2.5;
              const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(h * 0.45, 0), towerMat);
              crystal.position.set((b - 1) * 4.5, 2.8 + h * 0.3, (b % 2) * 3 - 1.5);
              isl.add(crystal);
            }
          }

          isl.position.copy(sample.pos).addScaledVector(sample.right, side * dist);
          isl.position.y += ((i % 3) - 1) * 8 - 4;
          this.trackGroup.add(isl);
        }
      }
    }

    // 9. Holiday Track Decorations (built when Holiday Mode is ON; lazily built on live toggle)
    if (this.holidayMode) {
      this.holidayTrackGroup = buildTrackHolidayDecorations(layout);
      this.trackGroup.add(this.holidayTrackGroup);
    }
  }

  resetCoinsVisual(): void {
    for (const c of this.coinMeshes) {
      c.visible = true;
    }
  }

  setBaseFogDensity(density: number): void {
    this.baseFogDensity = density;
    if (this.currentTrackConfig) {
      const preset = getTrackAtmosphere(this.currentTrackConfig.id, this.resolvedTimeOfDay);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.density = this.baseFogDensity * preset.fogDensityScale;
      }
    } else if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = density;
    }
  }

  setTimeOfDay(mode: TimeOfDayMode): void {
    this.timeOfDayMode = mode;
    this.resolvedTimeOfDay = resolveTimeOfDay(mode);
    if (this.currentTrackConfig) {
      this.applyTrackTheme(this.currentTrackConfig);
    }
  }

  getResolvedTimeOfDay(): ResolvedTimeOfDay {
    return this.resolvedTimeOfDay;
  }

  /**
   * Toggles Holiday Mode live across active track decorations, wreath rings,
   * snowfall particles, garage hangar decor, and track plasma screen logos.
   */
  setHolidayMode(enabled: boolean, lang: LanguageCode): void {
    this.holidayMode = enabled;
    setHolidayModeState(enabled);

    for (const pair of this.ringVisualPairs) {
      pair.normal.visible = !enabled;
      pair.wreath.visible = enabled;
    }

    if (enabled && !this.holidayTrackGroup && this.lastLayout) {
      this.holidayTrackGroup = buildTrackHolidayDecorations(this.lastLayout);
      this.trackGroup.add(this.holidayTrackGroup);
    }
    if (this.holidayTrackGroup) {
      this.holidayTrackGroup.visible = enabled;
    }

    if (this.holidayGarageGroup) {
      this.holidayGarageGroup.visible = enabled;
    }

    this.snowfall.points.visible = enabled && !this.garageGroup.visible;
    this.refreshPlasmaLanguage(lang);
  }

  /**
   * When in 'default' (real-time UTC) mode, checks if the UTC hour bucket
   * has transitioned and re-applies atmosphere colors/lighting if needed.
   */
  syncRealTimeAtmosphere(): boolean {
    if (this.timeOfDayMode !== 'default') return false;
    const next = resolveTimeOfDay('default');
    if (next === this.resolvedTimeOfDay) return false;
    this.resolvedTimeOfDay = next;
    if (this.currentTrackConfig) {
      this.applyTrackTheme(this.currentTrackConfig);
    }
    return true;
  }

  refreshPlasmaLanguage(lang: LanguageCode): void {
    updateCyberPlasmaLogoLanguage(lang);
    updatePixelPlasmaLogoLanguage(lang);
    updateOasisPlasmaLogoLanguage(lang);
    updatePortalPlasmaLogoLanguage(lang);
  }

  applyTrackTheme(cfg: TrackConfig): void {
    this.currentTrackConfig = cfg;
    this.resolvedTimeOfDay = resolveTimeOfDay(this.timeOfDayMode);
    const preset = getTrackAtmosphere(cfg.id, this.resolvedTimeOfDay);
    const isPortal = cfg.id === 'portal';

    this.skyUniforms.uTopColor.value.setHex(preset.skyTop);
    this.skyUniforms.uMidColor.value.setHex(preset.skyMid);
    this.skyUniforms.uHorizonColor.value.setHex(preset.skyHorizon);
    this.skyUniforms.uPortalMode.value = isPortal ? 1.0 : 0.0;
    this.skyUniforms.uSunDir.value.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]).normalize();
    this.skyUniforms.uSunHaloColor.value.setHex(preset.sunHaloColor);
    this.skyUniforms.uSunDiscColor.value.setHex(preset.sunDiscColor);
    this.skyUniforms.uSunGlowScale.value = preset.sunGlowScale;
    this.skyUniforms.uCloudColor.value.setHex(preset.cloudColor);
    this.skyUniforms.uCloudOpacity.value = preset.cloudOpacity;
    this.skyUniforms.uStarIntensity.value = preset.starIntensity;

    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.sunLight.color.setHex(preset.sunColor);
    this.sunLight.intensity = preset.sunIntensity;
    this.sunLightOffset
      .set(preset.sunDir[0], Math.max(0.58, preset.sunDir[1]), preset.sunDir[2])
      .normalize()
      .multiplyScalar(76);
    this.sunLight.position.copy(this.sunLightOffset);

    this.bloomPass.strength = preset.bloomStrength;
    this.renderer.toneMappingExposure = preset.exposure;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(preset.fogColor);
      this.scene.fog.density = this.baseFogDensity * preset.fogDensityScale;
    }
  }

  spawnSparks(pos: THREE.Vector3, colorHex: number, count = 22): void {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y + 0.8;
      positions[i * 3 + 2] = pos.z;
      velocities[i * 3] = (Math.random() - 0.5) * 16;
      velocities[i * 3 + 1] = 3 + Math.random() * 10;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: colorHex,
      size: 0.45,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.dynamicGroup.add(points);
    this.sparks.push({ points, velocities, life: 0.65, maxLife: 0.65 });
  }

  spawnDetachedPart(part: THREE.Object3D): void {
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    part.getWorldPosition(worldPos);
    part.getWorldQuaternion(worldQuat);

    const copy = part.clone(true);
    copy.position.copy(worldPos);
    copy.quaternion.copy(worldQuat);
    copy.visible = true;
    this.dynamicGroup.add(copy);

    this.debris.push({
      mesh: copy,
      vel: new THREE.Vector3((Math.random() - 0.5) * 12, 6 + Math.random() * 6, (Math.random() - 0.5) * 8),
      angVel: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
      life: 2.2,
    });
  }

  spawnVictoryConfetti(centerPos: THREE.Vector3, rightVec: THREE.Vector3, halfW = 10.5): void {
    const count = 90;
    const geo = new THREE.PlaneGeometry(0.42, 0.22);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;

    const palette = [0xffd147, 0xff3ca6, 0x2cf4ff, 0x22e58a, 0xff7b2e, 0xffffff, 0xb34dff];
    const col = new THREE.Color();
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const rotations = new Float32Array(count * 3);
    const rotSpeeds = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lateralOffset = side * (halfW * 0.72 + (Math.random() - 0.5) * 2.4);
      const px = centerPos.x + rightVec.x * lateralOffset + (Math.random() - 0.5) * 4.0;
      const py = centerPos.y + 0.8 + Math.random() * 1.4;
      const pz = centerPos.z + rightVec.z * lateralOffset + (Math.random() - 0.5) * 4.0;

      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;

      // Shoot inward & high into the air from both left and right sides of the track
      const inward = -side * (4.5 + Math.random() * 8.5);
      velocities[i * 3] = rightVec.x * inward + (Math.random() - 0.5) * 5.0;
      velocities[i * 3 + 1] = 10.0 + Math.random() * 10.5;
      velocities[i * 3 + 2] = rightVec.z * inward + (Math.random() - 0.5) * 5.0;

      rotations[i * 3] = Math.random() * Math.PI * 2;
      rotations[i * 3 + 1] = Math.random() * Math.PI * 2;
      rotations[i * 3 + 2] = Math.random() * Math.PI * 2;

      rotSpeeds[i * 3] = (Math.random() - 0.5) * 11;
      rotSpeeds[i * 3 + 1] = (Math.random() - 0.5) * 11;
      rotSpeeds[i * 3 + 2] = (Math.random() - 0.5) * 11;

      col.setHex(palette[i % palette.length]);
      mesh.setColorAt(i, col);

      this.confettiDummy.position.set(px, py, pz);
      this.confettiDummy.rotation.set(rotations[i * 3], rotations[i * 3 + 1], rotations[i * 3 + 2]);
      this.confettiDummy.scale.setScalar(0.8 + Math.random() * 0.65);
      this.confettiDummy.updateMatrix();
      mesh.setMatrixAt(i, this.confettiDummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.dynamicGroup.add(mesh);

    this.confettiBursts.push({
      mesh,
      positions,
      velocities,
      rotations,
      rotSpeeds,
      count,
      life: 4.5,
      maxLife: 4.5,
    });
  }

  updateEffects(dt: number, elapsed: number): void {
    this.skyUniforms.uTime.value = elapsed;
    this.skyMesh.position.copy(this.camera.position);

    // Animate forward-scrolling glow chevrons on Speed Boost plates and Fly Boost ramps
    this.speedBoostTex.offset.y = (this.speedBoostTex.offset.y - dt * 1.15 + 1) % 1;
    this.flyBoostTex.offset.y = (this.flyBoostTex.offset.y - dt * 1.25 + 1) % 1;

    // Spin coins, pulse aerial rings, and bob floating air obstacles
    for (let i = 0; i < this.coinMeshes.length; i++) {
      const c = this.coinMeshes[i];
      if (c.visible) {
        c.rotation.y += dt * 3.2;
      }
    }
    for (let i = 0; i < this.ringVisualPairs.length; i++) {
      const pair = this.ringVisualPairs[i];
      if (this.holidayMode) {
        pair.wreath.rotation.z = Math.sin(elapsed * 1.4 + i) * 0.08;
      } else {
        pair.normal.rotation.z += dt * 0.9;
      }
    }

    // Snowfall around player/camera on tracks, and festive sparkles in garage
    const showSnow = this.holidayMode && !this.garageGroup.visible;
    this.snowfall.points.visible = showSnow;
    if (showSnow) {
      this.snowfall.update(dt, elapsed, this.camera.position);
    } else if (this.holidayMode && this.garageGroup.visible && this.holidayGarageUpdater) {
      this.holidayGarageUpdater(dt, elapsed);
    }
    for (let i = 0; i < this.floatingObstacles.length; i++) {
      const f = this.floatingObstacles[i];
      f.root.position.y = f.baseY + Math.sin(elapsed * 2.4 + f.phase) * 0.65;
      f.root.rotation.y += dt * 0.85;
    }
    for (let i = 0; i < this.animatedScenery.length; i++) {
      const a = this.animatedScenery[i];
      a.obj.rotation.y += dt * a.rotSpeedY;
      if (a.rotSpeedX !== 0) a.obj.rotation.x += dt * a.rotSpeedX;
      if (a.bobAmp !== 0) {
        a.obj.position.y = a.baseY + Math.sin(elapsed * 1.8 + a.phase) * a.bobAmp;
      }
    }
    for (let i = 0; i < this.sceneryUpdaters.length; i++) {
      this.sceneryUpdaters[i](dt, elapsed);
    }

    // Update tumbling detached kart debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.vel.y -= 20 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.angVel.x * dt;
      d.mesh.rotation.y += d.angVel.y * dt;
      d.mesh.rotation.z += d.angVel.z * dt;
      if (d.life <= 0) {
        this.dynamicGroup.remove(d.mesh);
        this.debris.splice(i, 1);
      }
    }

    // Update spark bursts
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      const attr = s.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let j = 0; j < arr.length; j += 3) {
        s.velocities[j + 1] -= 18 * dt;
        arr[j] += s.velocities[j] * dt;
        arr[j + 1] += s.velocities[j + 1] * dt;
        arr[j + 2] += s.velocities[j + 2] * dt;
      }
      attr.needsUpdate = true;
      const mat = s.points.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, s.life / s.maxLife);
      if (s.life <= 0) {
        this.dynamicGroup.remove(s.points);
        s.points.geometry.dispose();
        mat.dispose();
        this.sparks.splice(i, 1);
      }
    }

    // Update 3D celebratory confetti bursts
    for (let i = this.confettiBursts.length - 1; i >= 0; i--) {
      const cb = this.confettiBursts[i];
      cb.life -= dt;
      const drag = Math.exp(-dt * 1.45);
      for (let j = 0; j < cb.count; j++) {
        const idx = j * 3;
        cb.velocities[idx] *= drag;
        cb.velocities[idx + 1] = cb.velocities[idx + 1] * drag - 5.2 * dt;
        cb.velocities[idx + 2] *= drag;

        cb.positions[idx] += (cb.velocities[idx] + Math.sin(elapsed * 5 + j) * 0.65) * dt;
        cb.positions[idx + 1] += cb.velocities[idx + 1] * dt;
        cb.positions[idx + 2] += (cb.velocities[idx + 2] + Math.cos(elapsed * 4.5 + j) * 0.65) * dt;

        cb.rotations[idx] += cb.rotSpeeds[idx] * dt;
        cb.rotations[idx + 1] += cb.rotSpeeds[idx + 1] * dt;
        cb.rotations[idx + 2] += cb.rotSpeeds[idx + 2] * dt;

        this.confettiDummy.position.set(cb.positions[idx], cb.positions[idx + 1], cb.positions[idx + 2]);
        this.confettiDummy.rotation.set(cb.rotations[idx], cb.rotations[idx + 1], cb.rotations[idx + 2]);
        this.confettiDummy.scale.setScalar(1);
        this.confettiDummy.updateMatrix();
        cb.mesh.setMatrixAt(j, this.confettiDummy.matrix);
      }
      cb.mesh.instanceMatrix.needsUpdate = true;
      const mat = cb.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, Math.min(1, cb.life / 1.1));

      if (cb.life <= 0) {
        this.dynamicGroup.remove(cb.mesh);
        cb.mesh.geometry.dispose();
        mat.dispose();
        this.confettiBursts.splice(i, 1);
      }
    }
  }

  clearTrackScene(): void {
    this.trackGroup.clear();
    this.dynamicGroup.clear();
    this.coinMeshes = [];
    this.ringMeshes = [];
    this.ringVisualPairs = [];
    this.holidayTrackGroup = null;
    this.boostMeshes = [];
    this.floatingObstacles = [];
    this.animatedScenery = [];
    this.sceneryUpdaters = [];
    this.debris = [];
    this.sparks = [];
    this.confettiBursts = [];
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    window.removeEventListener('resize', this.resizeHandler);
  }
}
