import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

const MEDIAPIPE_WASM_CDNS = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm',
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm',
];

const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export interface EarAnchor {
  /** Normalized x in display viewport space [0..1] (already mirrored if mirrored=true) */
  x: number;
  /** Normalized y in display viewport space [0..1] */
  y: number;
  /** Pixel x in display frame */
  px: number;
  /** Pixel y in display frame */
  py: number;
  /** Visibility / occlusion confidence [0..1]; smoothly drops as ear turns behind head */
  visibility: number;
  /** Approximate depth offset relative to face center (-1 closer, +1 farther) */
  depth: number;
}

export interface HeadPose {
  /** Horizontal turn in radians (+ = face turns toward viewer's right) */
  yaw: number;
  /** Vertical nod in radians (+ = chin down) */
  pitch: number;
  /** Side tilt in radians (+ = clockwise on screen) */
  roll: number;
  /** Face inter-ocular distance in pixels (scale reference) */
  eyeSpanPx: number;
  /** Face height (forehead to chin) in pixels */
  faceHeightPx: number;
  /** Face width (cheek-to-cheek across ear plane) in pixels */
  faceWidthPx: number;
  /** Estimated millimeter-to-pixel ratio for accurate jewellery sizing */
  pxPerMm: number;
  /** Normalized face center (display coordinates) */
  centerX: number;
  centerY: number;
  /** Detection confidence [0..1] */
  confidence: number;
}

export interface EarPoseFrame {
  detected: boolean;
  leftEar: EarAnchor;
  rightEar: EarAnchor;
  pose: HeadPose;
  /** Subtle dynamic pendulum sway angle in radians derived from head motion */
  swayRad: number;
  timestampMs: number;
}

export interface AmbientLightSample {
  /** Normalized brightness [0.45..1.25] */
  brightness: number;
  /** RGB tint multipliers close to [1, 1, 1] */
  tintR: number;
  tintG: number;
  tintB: number;
}

let activeLandmarker: FaceLandmarker | null = null;
let initPromise: Promise<FaceLandmarker> | null = null;

async function resolveVisionFileset() {
  let lastErr: unknown;
  for (const url of MEDIAPIPE_WASM_CDNS) {
    try {
      return await FilesetResolver.forVisionTasks(url);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Unable to load vision runtime.');
}

/**
 * Lazily initializes MediaPipe Face Landmarker with GPU -> CPU fallback.
 * All inference runs strictly on-device in browser memory.
 */
export async function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (activeLandmarker) return activeLandmarker;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const vision = await resolveVisionFileset();
    const createWithDelegate = (delegate: 'GPU' | 'CPU') =>
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_MODEL_URL,
          delegate,
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: true,
      });

    try {
      activeLandmarker = await createWithDelegate('GPU');
      return activeLandmarker;
    } catch {
      activeLandmarker = await createWithDelegate('CPU');
      return activeLandmarker;
    }
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export function disposeFaceLandmarker(): void {
  if (activeLandmarker) {
    try {
      activeLandmarker.close();
    } catch {
      // Ignore close error on teardown
    }
    activeLandmarker = null;
  }
  initPromise = null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Extracts yaw, pitch, roll from MediaPipe's 4x4 column-major transformation matrix.
 * Falls back to geometric landmark angles if matrix is unavailable.
 */
function extractEulerFromMatrix(
  matrixData: number[] | Float32Array | undefined,
  lm: NormalizedLandmark[],
  mirrored: boolean
): { yaw: number; pitch: number; roll: number } {
  if (matrixData && matrixData.length >= 16) {
    // Column-major rotation block
    const r00 = matrixData[0];
    const r10 = matrixData[1];
    const r20 = matrixData[2];
    const r21 = matrixData[6];
    const r22 = matrixData[10];

    const sy = Math.sqrt(r00 * r00 + r10 * r10);
    const singular = sy < 1e-6;
    let rawPitch: number;
    let rawYaw: number;
    let rawRoll: number;

    if (!singular) {
      rawPitch = Math.atan2(r21, r22);
      rawYaw = Math.atan2(-r20, sy);
      rawRoll = Math.atan2(r10, r00);
    } else {
      rawPitch = Math.atan2(-matrixData[9], matrixData[5]);
      rawYaw = Math.atan2(-r20, sy);
      rawRoll = 0;
    }

    // Map into screen display space (front camera is typically horizontally mirrored)
    return {
      yaw: clamp(mirrored ? -rawYaw : rawYaw, -1.25, 1.25),
      pitch: clamp(-rawPitch, -0.85, 0.85),
      roll: clamp(mirrored ? -rawRoll : rawRoll, -0.9, 0.9),
    };
  }

  // Fallback geometric angles from eyes & nose tip
  const lEye = lm[33];
  const rEye = lm[263];
  const nose = lm[1];
  const forehead = lm[10];
  const chin = lm[152];

  const lx = mirrored ? 1 - lEye.x : lEye.x;
  const rx = mirrored ? 1 - rEye.x : rEye.x;
  const dx = rx - lx;
  const dy = rEye.y - lEye.y;
  const roll = clamp(Math.atan2(dy, dx), -0.9, 0.9);

  const eyeMidX = (lx + rx) * 0.5;
  const noseX = mirrored ? 1 - nose.x : nose.x;
  const eyeSpan = Math.max(0.05, Math.hypot(dx, dy));
  const yaw = clamp(((noseX - eyeMidX) / eyeSpan) * 1.65, -1.1, 1.1);

  const faceMidY = (forehead.y + chin.y) * 0.5;
  const faceH = Math.max(0.1, chin.y - forehead.y);
  const pitch = clamp(((nose.y - faceMidY) / faceH) * 1.2, -0.75, 0.75);

  return { yaw, pitch, roll };
}

/**
 * Projects a raw normalized landmark into display pixel coordinates
 * matching a CSS `object-cover` video element filling `(viewW, viewH)`.
 */
function projectLandmarkToCover(
  p: NormalizedLandmark,
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number,
  mirrored: boolean
): { px: number; py: number; nx: number; ny: number } {
  const srcAspect = videoW / Math.max(1, videoH);
  const dstAspect = viewW / Math.max(1, viewH);

  let scaleX = 1;
  let scaleY = 1;
  let offsetX = 0;
  let offsetY = 0;

  if (srcAspect > dstAspect) {
    // Video is wider than viewport -> crop left/right
    const visibleW = videoH * dstAspect;
    scaleX = viewW / visibleW;
    scaleY = viewH / videoH;
    offsetX = ((videoW - visibleW) * 0.5) * scaleX;
  } else {
    // Video is taller than viewport -> crop top/bottom
    const visibleH = videoW / dstAspect;
    scaleX = viewW / videoW;
    scaleY = viewH / visibleH;
    offsetY = ((videoH - visibleH) * 0.5) * scaleY;
  }

  const rawX = mirrored ? 1 - p.x : p.x;
  const px = rawX * videoW * scaleX - offsetX;
  const py = p.y * videoH * scaleY - offsetY;

  return {
    px,
    py,
    nx: px / Math.max(1, viewW),
    ny: py / Math.max(1, viewH),
  };
}

/**
 * Computes calibrated left and right earlobe attachment anchors from MediaPipe
 * Face Landmarker output.
 *
 * MediaPipe's outer cheek/tragus boundary landmarks (234 & 454) sit forward
 * of the actual earlobe plane, so we blend cheek-ear junction (132/361),
 * upper ear-temple (127/356), and jaw corner (172/397) and offset slightly
 * outward and downward along the head's local coordinate axes so earrings
 * hang cleanly from the earlobe rather than floating on the cheek.
 */
export function computeEarPose(
  result: FaceLandmarkerResult | null,
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number,
  mirrored: boolean,
  timestampMs: number
): EarPoseFrame | null {
  const lm = result?.faceLandmarks?.[0];
  if (!lm || lm.length < 460 || videoW <= 0 || videoH <= 0) {
    return null;
  }

  const mat = result.facialTransformationMatrixes?.[0]?.data;
  const { yaw, pitch, roll } = extractEulerFromMatrix(mat, lm, mirrored);

  const proj = (idx: number) =>
    projectLandmarkToCover(lm[idx], videoW, videoH, viewW, viewH, mirrored);

  // Key anatomical reference points
  const lEye = proj(33);
  const rEye = proj(263);
  const forehead = proj(10);
  const chin = proj(152);
  const nose = proj(1);

  // Subject's anatomical right side (viewer's left in non-mirrored view) = 234/132/172/127
  // Subject's anatomical left side (viewer's right in non-mirrored view) = 454/361/397/356
  const sideA = {
    tragus: proj(234),
    cheekLow: proj(132),
    jaw: proj(172),
    temple: proj(127),
    z: lm[234].z,
  };
  const sideB = {
    tragus: proj(454),
    cheekLow: proj(361),
    jaw: proj(397),
    temple: proj(356),
    z: lm[454].z,
  };

  // Screen-left ear vs screen-right ear (after mirror transform)
  const screenLeftSide = sideA.tragus.px <= sideB.tragus.px ? sideA : sideB;
  const screenRightSide = sideA.tragus.px <= sideB.tragus.px ? sideB : sideA;

  const eyeSpanPx = Math.max(24, Math.hypot(rEye.px - lEye.px, rEye.py - lEye.py));
  const faceHeightPx = Math.max(60, Math.hypot(chin.px - forehead.px, chin.py - forehead.py));
  const faceWidthPx = Math.max(
    40,
    Math.hypot(
      screenRightSide.tragus.px - screenLeftSide.tragus.px,
      screenRightSide.tragus.py - screenLeftSide.tragus.py
    )
  );

  // Average adult female outer-eye-corner span is ~92mm; cross-check with face width (~136mm)
  const pxPerMmFromEyes = eyeSpanPx / 92;
  const pxPerMmFromFaceH = faceHeightPx / 182;
  const pxPerMm = clamp(pxPerMmFromEyes * 0.6 + pxPerMmFromFaceH * 0.4, 0.4, 18);

  // Head local unit vectors (rightward & downward on screen)
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const rightUx = cosR;
  const rightUy = sinR;
  const downUx = -sinR;
  const downUy = cosR;

  // Calibrated earlobe anchor computation
  const buildAnchor = (
    side: typeof sideA,
    screenSign: -1 | 1,
    yawTowardsThisSide: number
  ): EarAnchor => {
    // Weighted blend between tragus contour and lower cheek-ear junction
    const baseX = side.tragus.px * 0.42 + side.cheekLow.px * 0.44 + side.jaw.px * 0.14;
    const baseY = side.tragus.py * 0.28 + side.cheekLow.py * 0.56 + side.jaw.py * 0.16;

    // Subtle ear projection away from cheek contour.
    // As head turns away from an ear, the lobe wraps behind the jaw margin.
    const outwardFactor = clamp(0.055 + Math.max(0, yawTowardsThisSide) * 0.04, 0.02, 0.1);
    const downwardFactor = clamp(0.032 - pitch * 0.02, 0.012, 0.06);

    const earPx =
      baseX +
      rightUx * screenSign * faceWidthPx * outwardFactor +
      downUx * faceHeightPx * downwardFactor;
    const earPy =
      baseY +
      rightUy * screenSign * faceWidthPx * outwardFactor +
      downUy * faceHeightPx * downwardFactor;

    // Visibility smoothly fades out when the head turns > ~32–52 degrees away from this ear
    const occlusionAngle = -yawTowardsThisSide; // positive means ear is rotating behind head
    const visibility = 1 - smoothstep(0.42, 0.86, occlusionAngle);

    return {
      px: earPx,
      py: earPy,
      x: earPx / Math.max(1, viewW),
      y: earPy / Math.max(1, viewH),
      visibility: clamp(visibility, 0, 1),
      depth: clamp((side.z - lm[1].z) * 4, -1, 1),
    };
  };

  // Positive yaw = nose turning toward viewer's right:
  // -> viewer's left ear becomes MORE visible; viewer's right ear turns AWAY (occluded).
  const leftEar = buildAnchor(screenLeftSide, -1, yaw);
  const rightEar = buildAnchor(screenRightSide, 1, -yaw);

  return {
    detected: true,
    leftEar,
    rightEar,
    pose: {
      yaw,
      pitch,
      roll,
      eyeSpanPx,
      faceHeightPx,
      faceWidthPx,
      pxPerMm,
      centerX: nose.nx,
      centerY: nose.ny,
      confidence: 1,
    },
    swayRad: 0,
    timestampMs,
  };
}

/**
 * Exponentially damped pose smoother + gentle pendulum sway physics
 * so earrings track naturally without jitter or robotic rigidity.
 */
export class EarPoseSmoother {
  private current: EarPoseFrame | null = null;
  private swayAngle = 0;
  private swayVelocity = 0;
  private prevCenterX = 0.5;
  private lastTimestamp = 0;

  reset(): void {
    this.current = null;
    this.swayAngle = 0;
    this.swayVelocity = 0;
    this.lastTimestamp = 0;
  }

  update(target: EarPoseFrame | null, nowMs: number): EarPoseFrame | null {
    const dt =
      this.lastTimestamp > 0
        ? clamp((nowMs - this.lastTimestamp) / 1000, 0.001, 0.08)
        : 1 / 60;
    this.lastTimestamp = nowMs;

    if (!target) {
      // Decay pendulum when face briefly leaves frame
      this.swayVelocity *= Math.exp(-6 * dt);
      this.swayAngle *= Math.exp(-6 * dt);
      return null;
    }

    if (!this.current) {
      this.prevCenterX = target.pose.centerX;
      this.current = {
        ...target,
        leftEar: { ...target.leftEar },
        rightEar: { ...target.rightEar },
        pose: { ...target.pose },
        swayRad: 0,
      };
      return this.current;
    }

    // Lateral velocity drives natural earring swing (opposite to head direction)
    const velX = (target.pose.centerX - this.prevCenterX) / dt;
    this.prevCenterX = target.pose.centerX;
    const drive = clamp(-velX * 0.24, -0.35, 0.35);

    // Damped harmonic oscillator for gravity-like earring sway
    const stiffness = 24;
    const damping = 6.2;
    const accel = (drive - this.swayAngle) * stiffness - this.swayVelocity * damping;
    this.swayVelocity += accel * dt;
    this.swayAngle = clamp(this.swayAngle + this.swayVelocity * dt, -0.22, 0.22);

    // Responsive exponential smoothing (faster for position, softer for visibility/rotation)
    const posAlpha = 1 - Math.exp(-18 * dt);
    const rotAlpha = 1 - Math.exp(-13 * dt);
    const visAlpha = 1 - Math.exp(-11 * dt);
    const scaleAlpha = 1 - Math.exp(-10 * dt);

    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

    const lerpEar = (curr: EarAnchor, next: EarAnchor): EarAnchor => ({
      px: lerp(curr.px, next.px, posAlpha),
      py: lerp(curr.py, next.py, posAlpha),
      x: lerp(curr.x, next.x, posAlpha),
      y: lerp(curr.y, next.y, posAlpha),
      visibility: lerp(curr.visibility, next.visibility, visAlpha),
      depth: lerp(curr.depth, next.depth, rotAlpha),
    });

    this.current = {
      detected: true,
      leftEar: lerpEar(this.current.leftEar, target.leftEar),
      rightEar: lerpEar(this.current.rightEar, target.rightEar),
      pose: {
        yaw: lerp(this.current.pose.yaw, target.pose.yaw, rotAlpha),
        pitch: lerp(this.current.pose.pitch, target.pose.pitch, rotAlpha),
        roll: lerp(this.current.pose.roll, target.pose.roll, rotAlpha),
        eyeSpanPx: lerp(this.current.pose.eyeSpanPx, target.pose.eyeSpanPx, scaleAlpha),
        faceHeightPx: lerp(this.current.pose.faceHeightPx, target.pose.faceHeightPx, scaleAlpha),
        faceWidthPx: lerp(this.current.pose.faceWidthPx, target.pose.faceWidthPx, scaleAlpha),
        pxPerMm: lerp(this.current.pose.pxPerMm, target.pose.pxPerMm, scaleAlpha),
        centerX: lerp(this.current.pose.centerX, target.pose.centerX, posAlpha),
        centerY: lerp(this.current.pose.centerY, target.pose.centerY, posAlpha),
        confidence: lerp(this.current.pose.confidence, target.pose.confidence, visAlpha),
      },
      swayRad: this.swayAngle,
      timestampMs: nowMs,
    };

    return this.current;
  }
}

/**
 * Lightweight ambient lighting sampler that reads a tiny 16x12 region from the
 * live video frame (never stored or transmitted) so earrings harmonize naturally
 * with warm indoor or cool daylight environments.
 */
export function sampleAmbientLight(
  video: HTMLVideoElement,
  scratchCanvas: HTMLCanvasElement
): AmbientLightSample {
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.readyState < 2) {
    return { brightness: 1, tintR: 1, tintG: 1, tintB: 1 };
  }
  const w = 16;
  const h = 12;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  try {
    ctx.drawImage(video, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    const count = w * h;
    for (let i = 0; i < data.length; i += 4) {
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
    }
    const rAvg = rSum / count / 255;
    const gAvg = gSum / count / 255;
    const bAvg = bSum / count / 255;
    const luma = 0.299 * rAvg + 0.587 * gAvg + 0.114 * bAvg;
    const maxC = Math.max(0.01, (rAvg + gAvg + bAvg) / 3);

    // Restrained tint influence so jewellery preserves its true metallic color
    return {
      brightness: clamp(0.76 + luma * 0.42, 0.72, 1.15),
      tintR: clamp(0.86 + (rAvg / maxC) * 0.14, 0.9, 1.12),
      tintG: clamp(0.86 + (gAvg / maxC) * 0.14, 0.9, 1.1),
      tintB: clamp(0.86 + (bAvg / maxC) * 0.14, 0.9, 1.1),
    };
  } catch {
    return { brightness: 1, tintR: 1, tintG: 1, tintB: 1 };
  }
}
