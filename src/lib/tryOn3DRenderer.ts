import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Product } from '../types';
import type { AmbientLightSample, EarPoseFrame } from './faceLandmarker';

// Pre-allocated math objects reused every animation frame (zero GC churn)
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2', { powerPreference: 'low-power' }) ||
      probeCanvas.getContext('webgl', { powerPreference: 'low-power' });
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /swiftshader|llvmpipe|software|subzero/i.test(rendererStr);
  } catch {
    return true;
  }
}

interface NormalizedModelEntry {
  template: THREE.Group;
  heightUnits: number;
}

/**
 * Transparent WebGL Three.js overlay for rendering actual admin-uploaded
 * 3D GLB/GLTF jewellery models anchored cleanly to live ear landmarks.
 *
 * Only activated when a product explicitly provides `tryOnModel3dUrl`.
 * Never fabricates placeholder geometry in place of the real product.
 */
export class TryOn3DRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private loader = new GLTFLoader();
  private modelCache = new Map<string, NormalizedModelEntry>();
  private loadingUrls = new Map<string, Promise<NormalizedModelEntry>>();

  private activeUrl = '';
  private leftPivot: THREE.Group;
  private rightPivot: THREE.Group;
  private leftModel: THREE.Object3D | null = null;
  private rightModel: THREE.Object3D | null = null;
  private disposed = false;
  private ready = false;
  private width = 1;
  private height = 1;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1000, 1000);
    this.camera.position.set(0, 0, 500);

    // Balanced luxury jewellery lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x3b2c20, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.1);
    this.keyLight.position.set(160, 240, 320);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xd9e6ff, 0.9);
    this.rimLight.position.set(-220, 100, -180);
    this.scene.add(this.rimLight);

    this.leftPivot = new THREE.Group();
    this.rightPivot = new THREE.Group();
    this.leftPivot.visible = false;
    this.rightPivot.visible = false;
    this.scene.add(this.leftPivot);
    this.scene.add(this.rightPivot);

    this.initRenderer();
  }

  private initRenderer(): void {
    try {
      const isSoftware = detectSoftwareGl();
      const renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftware,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftware ? 1 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setClearColor(0x000000, 0);

      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.pointerEvents = 'none';

      this.container.appendChild(renderer.domElement);
      this.renderer = renderer;

      // Physically grounded environment map for gold, pearl, and gemstone specular sparkle
      this.pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      this.envTarget = this.pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envTarget.texture;
      roomEnv.dispose();

      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  public isReady(): boolean {
    return this.ready && !this.disposed;
  }

  public getCanvas(): HTMLCanvasElement | null {
    return this.renderer?.domElement ?? null;
  }

  public hasModelLoaded(url: string | undefined): boolean {
    if (!url) return false;
    return Boolean(this.activeUrl === url && this.leftModel && this.rightModel);
  }

  public resize(width: number, height: number): void {
    if (!this.renderer || width <= 0 || height <= 0) return;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;

    this.renderer.setSize(width, height, false);
    this.camera.left = -width * 0.5;
    this.camera.right = width * 0.5;
    this.camera.top = height * 0.5;
    this.camera.bottom = -height * 0.5;
    this.camera.updateProjectionMatrix();
  }

  private async fetchAndNormalize(url: string): Promise<NormalizedModelEntry> {
    const cached = this.modelCache.get(url);
    if (cached) return cached;

    const pending = this.loadingUrls.get(url);
    if (pending) return pending;

    const promise = new Promise<NormalizedModelEntry>((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          const root = gltf.scene;
          // Normalize so model height = 1 unit and top-center hook sits at (0, 0, 0)
          _box.setFromObject(root);
          _box.getSize(_size);
          _box.getCenter(_center);
          const maxDim = Math.max(_size.y, 0.0001);
          const scale = 1 / maxDim;

          root.scale.setScalar(scale);
          root.position.set(
            -_center.x * scale,
            -_box.max.y * scale,
            -_center.z * scale
          );

          const group = new THREE.Group();
          group.add(root);

          // Enable transparency control on materials for smooth ear-occlusion fades
          group.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              mesh.castShadow = false;
              mesh.receiveShadow = false;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const mat of mats) {
                if (mat instanceof THREE.MeshStandardMaterial) {
                  mat.envMapIntensity = 1.25;
                }
              }
            }
          });

          const entry: NormalizedModelEntry = { template: group, heightUnits: 1 };
          this.modelCache.set(url, entry);
          this.loadingUrls.delete(url);
          resolve(entry);
        },
        undefined,
        (err) => {
          this.loadingUrls.delete(url);
          reject(err instanceof Error ? err : new Error('Failed to load 3D model.'));
        }
      );
    });

    this.loadingUrls.set(url, promise);
    return promise;
  }

  public async loadProductModel(url: string | undefined): Promise<boolean> {
    if (!url || !this.ready || this.disposed) {
      this.clearActiveModel();
      return false;
    }
    if (this.activeUrl === url && this.leftModel && this.rightModel) {
      return true;
    }

    try {
      const entry = await this.fetchAndNormalize(url);
      if (this.disposed) return false;
      this.clearActiveModel();

      this.activeUrl = url;
      this.leftModel = entry.template.clone(true);
      this.rightModel = entry.template.clone(true);
      // Mirror X subtly on right ear clone so asymmetric earrings face outward naturally
      this.rightModel.scale.x *= -1;

      this.leftPivot.add(this.leftModel);
      this.rightPivot.add(this.rightModel);
      return true;
    } catch {
      this.clearActiveModel();
      return false;
    }
  }

  public clearActiveModel(): void {
    this.activeUrl = '';
    if (this.leftModel) {
      this.leftPivot.remove(this.leftModel);
      this.leftModel = null;
    }
    if (this.rightModel) {
      this.rightPivot.remove(this.rightModel);
      this.rightModel = null;
    }
    this.leftPivot.visible = false;
    this.rightPivot.visible = false;
    if (this.renderer) {
      this.renderer.clear();
    }
  }

  private setOpacity(root: THREE.Object3D | null, alpha: number): void {
    if (!root) return;
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ('opacity' in m && 'transparent' in m) {
            const mat = m as THREE.MeshStandardMaterial;
            mat.transparent = alpha < 0.99;
            mat.opacity = alpha;
          }
        }
      }
    });
  }

  public renderPose(
    frame: EarPoseFrame | null,
    product: Product,
    ambient: AmbientLightSample,
    width: number,
    height: number
  ): void {
    if (!this.renderer || !this.ready || this.disposed) return;
    this.resize(width, height);

    if (!frame || !frame.detected || !this.leftModel || !this.rightModel) {
      this.leftPivot.visible = false;
      this.rightPivot.visible = false;
      this.renderer.clear();
      return;
    }

    // Harmonize key light gently with room lighting
    this.keyLight.intensity = 1.9 * ambient.brightness;
    this.keyLight.color.setRGB(
      Math.min(1, ambient.tintR * 1.02),
      Math.min(1, ambient.tintG * 0.97),
      Math.min(1, ambient.tintB * 0.9)
    );

    const dropMm = Math.max(18, Math.min(140, product.dropLengthMm || 54));
    const userScale = Math.max(0.3, Math.min(2.5, product.tryOnScale ?? 1));
    const userRotRad = ((product.tryOnRotationDeg ?? 0) * Math.PI) / 180;
    const heightPx = dropMm * frame.pose.pxPerMm * userScale;

    const placeEar = (
      pivot: THREE.Group,
      model: THREE.Object3D,
      anchorX: number,
      anchorY: number,
      visibility: number,
      sideSign: -1 | 1
    ) => {
      if (visibility < 0.06) {
        pivot.visible = false;
        return;
      }
      pivot.visible = true;
      // Convert screen pixel coords (origin top-left) to ortho camera coords (origin center)
      pivot.position.set(
        anchorX - width * 0.5,
        height * 0.5 - anchorY,
        0
      );
      // Gravity keeps hanging jhumkas mostly vertical, blending head tilt + sway
      _euler.set(
        frame.pose.pitch * 0.28,
        frame.pose.yaw * 0.85,
        -frame.pose.roll * 0.22 + frame.swayRad + userRotRad * sideSign,
        'YXZ'
      );
      _quat.setFromEuler(_euler);
      pivot.quaternion.copy(_quat);
      pivot.scale.setScalar(heightPx);
      this.setOpacity(model, visibility);
    };

    placeEar(
      this.leftPivot,
      this.leftModel,
      frame.leftEar.px,
      frame.leftEar.py,
      frame.leftEar.visibility,
      -1
    );
    placeEar(
      this.rightPivot,
      this.rightModel,
      frame.rightEar.px,
      frame.rightEar.py,
      frame.rightEar.visibility,
      1
    );

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearActiveModel();

    this.modelCache.forEach((entry) => {
      entry.template.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
    });
    this.modelCache.clear();

    if (this.envTarget) {
      this.envTarget.dispose();
      this.envTarget = null;
    }
    if (this.pmrem) {
      this.pmrem.dispose();
      this.pmrem = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement.parentElement === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
      this.renderer = null;
    }
  }
}
