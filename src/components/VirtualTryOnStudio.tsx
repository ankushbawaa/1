import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Heart,
  Info,
  RefreshCw,
  Share2,
  ShoppingBag,
  Sparkles,
  SwitchCamera,
  X,
} from 'lucide-react';
import {
  EarPoseSmoother,
  computeEarPose,
  disposeFaceLandmarker,
  getFaceLandmarker,
  sampleAmbientLight,
  type AmbientLightSample,
  type EarPoseFrame,
} from '../lib/faceLandmarker';
import { TryOn3DRenderer } from '../lib/tryOn3DRenderer';
import {
  Product,
  formatINR,
  getProductTryOnAsset,
  isProductTryOnEligible,
} from '../types';

interface VirtualTryOnStudioProps {
  open: boolean;
  initialProduct: Product | null;
  products: Product[];
  wishlistedIds: string[];
  onClose: () => void;
  onToggleWishlist: (productId: string) => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onViewDetails: (product: Product) => void;
}

type StudioPhase = 'initializing' | 'live' | 'error';

function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dstW: number,
  dstH: number,
  mirrored: boolean
) {
  const srcW = video.videoWidth || 1;
  const srcH = video.videoHeight || 1;
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > dstAspect) {
    sw = srcH * dstAspect;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = srcW / dstAspect;
    sy = (srcH - sh) * 0.5;
  }

  ctx.save();
  if (mirrored) {
    ctx.translate(dstW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dstW, dstH);
  ctx.restore();
}

export function VirtualTryOnStudio({
  open,
  initialProduct,
  products,
  wishlistedIds,
  onClose,
  onToggleWishlist,
  onAddToBag,
  onViewDetails,
}: VirtualTryOnStudioProps) {
  const eligibleProducts = useMemo(
    () => products.filter((p) => isProductTryOnEligible(p)),
    [products]
  );

  const [activeProductId, setActiveProductId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [retryTick, setRetryTick] = useState(0);
  const [phase, setPhase] = useState<StudioPhase>('initializing');
  const [statusLabel, setStatusLabel] = useState('Preparing camera & AI tracking…');
  const [errorMessage, setErrorMessage] = useState('');
  const [trackingLocked, setTrackingLocked] = useState(false);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [using3D, setUsing3D] = useState(false);
  const [modelLoading, setModelLoading] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvas2dRef = useRef<HTMLCanvasElement>(null);
  const webglContainerRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const renderer3dRef = useRef<TryOn3DRenderer | null>(null);
  const smootherRef = useRef<EarPoseSmoother>(new EarPoseSmoother());
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const scratchLightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ambientRef = useRef<AmbientLightSample>({
    brightness: 1,
    tintR: 1,
    tintG: 1,
    tintB: 1,
  });
  const activeProductRef = useRef<Product | null>(null);
  const mirroredRef = useRef(true);
  const lastVideoTimeRef = useRef(-1);
  const frameCounterRef = useRef(0);
  const trackingLockedRef = useRef(false);
  const use3dActiveRef = useRef(false);
  const capturedUrlRef = useRef<string | null>(null);

  const activeProduct = useMemo(() => {
    if (eligibleProducts.length === 0) return null;
    return (
      eligibleProducts.find((p) => p.id === activeProductId) ||
      (initialProduct && isProductTryOnEligible(initialProduct) ? initialProduct : null) ||
      eligibleProducts[0]
    );
  }, [eligibleProducts, activeProductId, initialProduct]);

  useEffect(() => {
    activeProductRef.current = activeProduct;
  }, [activeProduct]);

  useEffect(() => {
    capturedUrlRef.current = capturedUrl;
  }, [capturedUrl]);

  useEffect(() => {
    mirroredRef.current = facingMode === 'user';
  }, [facingMode]);

  useEffect(() => {
    if (open && initialProduct) {
      setActiveProductId(initialProduct.id);
      setCapturedUrl(null);
      setAddedFeedback(false);
    }
  }, [open, initialProduct]);

  // Helper to lazily load & cache transparent PNG try-on images
  const loadTryOnImage = useCallback((url: string): HTMLImageElement | null => {
    if (!url) return null;
    const existing = imageCacheRef.current.get(url);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = url;
    imageCacheRef.current.set(url, img);
    return null;
  }, []);

  // Preload active product 2D assets and optional 3D GLB/GLTF model
  useEffect(() => {
    if (!open || !activeProduct) return;
    const leftAsset = getProductTryOnAsset(activeProduct, 'left');
    const rightAsset = getProductTryOnAsset(activeProduct, 'right');
    if (leftAsset) loadTryOnImage(leftAsset.url);
    if (rightAsset) loadTryOnImage(rightAsset.url);

    let cancelled = false;
    const modelUrl = activeProduct.tryOnModel3dUrl?.trim();
    if (modelUrl && renderer3dRef.current?.isReady()) {
      setModelLoading(true);
      void renderer3dRef.current.loadProductModel(modelUrl).then((ok) => {
        if (cancelled) return;
        setModelLoading(false);
        setUsing3D(ok);
        use3dActiveRef.current = ok;
      });
    } else {
      renderer3dRef.current?.clearActiveModel();
      setModelLoading(false);
      setUsing3D(false);
      use3dActiveRef.current = false;
    }

    return () => {
      cancelled = true;
    };
  }, [open, activeProduct, loadTryOnImage]);

  const stopCameraStream = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    smootherRef.current.reset();
    lastVideoTimeRef.current = -1;
  }, []);

  const draw2DEarrings = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      frame: EarPoseFrame | null,
      product: Product,
      width: number,
      height: number,
      ambient: AmbientLightSample
    ) => {
      ctx.clearRect(0, 0, width, height);
      if (!frame || !frame.detected) return;

      const leftAsset = getProductTryOnAsset(product, 'left');
      const rightAsset = getProductTryOnAsset(product, 'right');

      const dropMm = Math.max(18, Math.min(140, product.dropLengthMm || 54));
      const userScale = Math.max(0.3, Math.min(2.5, product.tryOnScale ?? 1));
      const userRotRad = ((product.tryOnRotationDeg ?? 0) * Math.PI) / 180;
      const anchorXNorm = Math.max(0, Math.min(1, product.tryOnAnchorX ?? 0.5));
      const anchorYNorm = Math.max(0, Math.min(1, product.tryOnAnchorY ?? 0.14));

      const targetHeightPx = dropMm * frame.pose.pxPerMm * userScale;

      const drawOne = (
        asset: { url: string; mirrored: boolean } | null,
        ear: EarPoseFrame['leftEar'],
        sideSign: -1 | 1
      ) => {
        if (!asset || ear.visibility < 0.05) return;
        const img = loadTryOnImage(asset.url);
        if (!img) return;

        const naturalRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
        // Estimate drawn dimensions so the visible hanging drop matches product.dropLengthMm
        const effectiveSpan = Math.max(0.45, 1 - anchorYNorm * 0.72);
        const drawH = targetHeightPx / effectiveSpan;
        const drawW = drawH * naturalRatio;

        // Perspective-aware horizontal foreshortening from head yaw
        const foreshorten = Math.max(0.38, Math.cos(frame.pose.yaw * 0.88));
        // Subtle depth scale (closer ear slightly larger)
        const depthScale = 1 - ear.depth * 0.035;

        const finalW = drawW * depthScale;
        const finalH = drawH * depthScale;

        // Anchor point inside the PNG image (adjusted for horizontal mirror)
        const ax = (asset.mirrored ? 1 - anchorXNorm : anchorXNorm) * finalW;
        const ay = anchorYNorm * finalH;

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, ear.visibility));

        // 1. Subtle earlobe contact shadow behind the hook
        ctx.save();
        ctx.translate(ear.px, ear.py);
        const shadowRadius = Math.max(6, Math.min(18, finalW * 0.24));
        const shadowGrad = ctx.createRadialGradient(
          sideSign * 1.5,
          2.5,
          0.5,
          sideSign * 1.5,
          2.5,
          shadowRadius
        );
        shadowGrad.addColorStop(0, 'rgba(30, 18, 12, 0.34)');
        shadowGrad.addColorStop(1, 'rgba(30, 18, 12, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.ellipse(sideSign * 1.5, 3, shadowRadius, shadowRadius * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 2. Render exact isolated product PNG anchored cleanly to earlobe
        ctx.translate(ear.px, ear.py);
        // Hanging earrings respond to gravity + partial head tilt + live pendulum sway
        const swingAngle =
          frame.pose.roll * 0.24 + frame.swayRad + userRotRad * sideSign;
        ctx.rotate(swingAngle);
        ctx.scale(
          (asset.mirrored ? -1 : 1) * foreshorten,
          1
        );

        // Mild room-lighting adaptation while keeping metal & gemstone hues true
        const bPct = Math.round(ambient.brightness * 100);
        if (Math.abs(bPct - 100) > 3) {
          ctx.filter = `brightness(${bPct}%) contrast(103%)`;
        }

        const drawOriginX = asset.mirrored ? -(finalW - ax) : -ax;
        ctx.drawImage(img, drawOriginX, -ay, finalW, finalH);
        ctx.restore();
      };

      drawOne(leftAsset, frame.leftEar, -1);
      drawOne(rightAsset, frame.rightEar, 1);
    },
    [loadTryOnImage]
  );

  // Start camera, MediaPipe Face Landmarker, and real-time tracking loop
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    scratchLightCanvasRef.current = document.createElement('canvas');

    // Mount Three.js WebGL overlay inside dedicated isolated container
    if (webglContainerRef.current && !renderer3dRef.current) {
      renderer3dRef.current = new TryOn3DRenderer(webglContainerRef.current);
    }

    const startStudio = async () => {
      setPhase('initializing');
      setErrorMessage('');
      setTrackingLocked(false);
      trackingLockedRef.current = false;
      setStatusLabel('Requesting camera access…');

      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setPhase('error');
          setErrorMessage(
            'Live camera access requires a modern browser over HTTPS (Safari on iPhone, Chrome on Android, or desktop Chrome/Edge/Safari).'
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        await video.play();

        setStatusLabel('Initializing AI ear tracking…');
        const landmarker = await getFaceLandmarker();
        if (cancelled) return;

        setPhase('live');
        setStatusLabel('Position your face inside the frame');

        const tick = (nowMs: number) => {
          if (cancelled) return;
          rafRef.current = requestAnimationFrame(tick);

          const v = videoRef.current;
          const stage = stageRef.current;
          const c2d = canvas2dRef.current;
          const product = activeProductRef.current;

          if (!v || !stage || !c2d || !product || v.readyState < 2 || v.videoWidth === 0) {
            return;
          }

          // Skip rendering work while viewing a captured snapshot
          if (capturedUrlRef.current) return;

          const rect = stage.getBoundingClientRect();
          const viewW = Math.max(1, Math.round(rect.width));
          const viewH = Math.max(1, Math.round(rect.height));
          const dpr = Math.min(window.devicePixelRatio || 1, 2);

          if (c2d.width !== Math.round(viewW * dpr) || c2d.height !== Math.round(viewH * dpr)) {
            c2d.width = Math.round(viewW * dpr);
            c2d.height = Math.round(viewH * dpr);
          }

          // Sample room lighting every ~12 frames
          frameCounterRef.current += 1;
          if (frameCounterRef.current % 12 === 1 && scratchLightCanvasRef.current) {
            ambientRef.current = sampleAmbientLight(v, scratchLightCanvasRef.current);
          }

          let rawFrame: EarPoseFrame | null = null;
          if (v.currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = v.currentTime;
            try {
              const result = landmarker.detectForVideo(v, nowMs);
              rawFrame = computeEarPose(
                result,
                v.videoWidth,
                v.videoHeight,
                viewW,
                viewH,
                mirroredRef.current,
                nowMs
              );
            } catch {
              rawFrame = null;
            }
          }

          const smoothed = rawFrame
            ? smootherRef.current.update(rawFrame, nowMs)
            : smootherRef.current.update(null, nowMs);

          const isLocked = Boolean(smoothed?.detected);
          if (isLocked !== trackingLockedRef.current) {
            trackingLockedRef.current = isLocked;
            setTrackingLocked(isLocked);
            setStatusLabel(
              isLocked ? 'Ears detected · Live preview' : 'Position your face inside the frame'
            );
          }

          const ctx = c2d.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (use3dActiveRef.current && renderer3dRef.current?.hasModelLoaded(product.tryOnModel3dUrl)) {
              ctx.clearRect(0, 0, viewW, viewH);
              renderer3dRef.current.renderPose(
                smoothed,
                product,
                ambientRef.current,
                viewW,
                viewH
              );
            } else {
              renderer3dRef.current?.renderPose(null, product, ambientRef.current, viewW, viewH);
              draw2DEarrings(ctx, smoothed, product, viewW, viewH, ambientRef.current);
            }
            ctx.restore();
          }
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMessage(
            'Camera permission was denied. Enable camera access for bawa.co in your browser or iPhone Settings, then tap Retry.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMessage(
            'No camera was detected on this device. Open this product on your smartphone to try earrings live.'
          );
        } else if (name === 'NotReadableError') {
          setErrorMessage(
            'Your camera is currently being used by another app. Close other camera apps and tap Retry.'
          );
        } else {
          setErrorMessage(
            'Could not start the live camera studio right now. Ensure you are on HTTPS and have an active internet connection for AI tracking.'
          );
        }
        setPhase('error');
      }
    };

    void startStudio();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [open, facingMode, retryTick, draw2DEarrings, stopCameraStream]);

  // Cleanly dispose WebGL & MediaPipe resources when modal fully closes
  useEffect(() => {
    if (open) return;
    stopCameraStream();
    if (renderer3dRef.current) {
      renderer3dRef.current.dispose();
      renderer3dRef.current = null;
    }
    disposeFaceLandmarker();
    setCapturedUrl(null);
    setUsing3D(false);
    use3dActiveRef.current = false;
  }, [open, stopCameraStream]);

  // Escape key closes studio
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (capturedUrl) setCapturedUrl(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, capturedUrl, onClose]);

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    const c2d = canvas2dRef.current;
    const stage = stageRef.current;
    const product = activeProduct;
    if (!video || !c2d || !stage || !product || video.readyState < 2) return;

    const rect = stage.getBoundingClientRect();
    const outW = Math.max(720, Math.round(rect.width * 2));
    const outH = Math.max(960, Math.round(rect.height * 2));

    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    // 1. Draw live video cropped identically to preview
    drawVideoCover(ctx, video, outW, outH, mirroredRef.current);

    // 2. Composite live earring overlay (either 3D WebGL or 2D transparent PNG)
    const webglCanvas = renderer3dRef.current?.getCanvas();
    if (use3dActiveRef.current && webglCanvas) {
      ctx.drawImage(webglCanvas, 0, 0, outW, outH);
    } else {
      ctx.drawImage(c2d, 0, 0, outW, outH);
    }

    // 3. Subtle luxury brand watermark
    const grad = ctx.createLinearGradient(0, outH - 130, 0, outH);
    grad.addColorStop(0, 'rgba(20, 19, 17, 0)');
    grad.addColorStop(1, 'rgba(20, 19, 17, 0.58)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, outH - 130, outW, 130);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8F6F1';
    ctx.font = `500 ${Math.round(outW * 0.032)}px Georgia, serif`;
    ctx.fillText('BAWA & CO. · MAISON AURELLE', outW * 0.5, outH - 58);

    ctx.fillStyle = '#DFD2BE';
    ctx.font = `400 ${Math.round(outW * 0.02)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(`${product.name} · Virtual Jewellery Studio`, outW * 0.5, outH - 30);

    setCapturedUrl(out.toDataURL('image/png'));
  };

  const handleDownloadSnapshot = () => {
    if (!capturedUrl || !activeProduct) return;
    const a = document.createElement('a');
    const safeName = activeProduct.id.replace(/[^a-z0-9-]/gi, '');
    a.href = capturedUrl;
    a.download = `bawa-tryon-${safeName || 'jhumka'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShareSnapshot = async () => {
    if (!capturedUrl || !activeProduct) return;
    try {
      const res = await fetch(capturedUrl);
      const blob = await res.blob();
      const file = new File([blob], `bawa-tryon-${activeProduct.id}.png`, {
        type: 'image/png',
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${activeProduct.name} · Bawa & Co.`,
          text: `Trying on ${activeProduct.name} at Bawa & Co. – Virtual Jewellery Studio.`,
          files: [file],
        });
        return;
      }
    } catch {
      // Fall back to direct download if share cancelled or unsupported
    }
    handleDownloadSnapshot();
  };

  const handleAddActiveToBag = () => {
    if (!activeProduct) return;
    const defaultFinish = activeProduct.finishes[0]?.label || 'Classic Gold';
    onAddToBag(activeProduct, defaultFinish, 1);
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1800);
  };

  if (!open) return null;

  const isWishlisted = activeProduct ? wishlistedIds.includes(activeProduct.id) : false;

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#141311] text-[#F8F6F1] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Bawa & Co. Virtual Jewellery Studio"
    >
      {/* Top Studio Bar (solid surface — no backdrop-blur over WebGL) */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-4 sm:px-6 h-14 bg-[#141311] border-b border-[#8A6D3B]/35 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-[#C8AE74] shrink-0" aria-hidden="true" />
            <p className="font-serif text-[15px] sm:text-base tracking-[0.04em] text-[#F8F6F1] truncate">
              BAWA &amp; CO.
            </p>
            <span className="hidden sm:inline text-[#8A6D3B]">·</span>
            <p className="hidden sm:inline text-[11px] uppercase tracking-[0.14em] text-[#C8AE74] truncate">
              Virtual Jewellery Studio
            </p>
          </div>
          <p className="text-[10px] tracking-[0.08em] text-[#C8B99E] truncate">
            See It. Feel It. Love It.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {phase === 'live' && !capturedUrl && (
            <button
              type="button"
              onClick={() =>
                setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))
              }
              aria-label="Switch camera"
              title="Switch front/rear camera"
              className="h-9 px-3 flex items-center gap-1.5 border border-[#DDD8CF]/30 text-xs text-[#F8F6F1] hover:border-[#C8AE74] transition-colors"
            >
              <SwitchCamera className="w-4 h-4" />
              <span className="hidden sm:inline">Flip</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Virtual Try-On Studio"
            className="w-9 h-9 flex items-center justify-center border border-[#DDD8CF]/30 text-[#F8F6F1] hover:border-[#C8AE74] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Camera & Overlay Viewport */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 bg-[#0D0C0B] overflow-hidden select-none"
      >
        {/* Layer 1: Live Camera Stream */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`absolute inset-0 w-full h-full object-cover ${
            facingMode === 'user' ? '-scale-x-100' : ''
          }`}
        />

        {/* Layer 2: 2D Perspective-Aware Transparent PNG Overlay */}
        <canvas
          ref={canvas2dRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Layer 3: Optional Three.js WebGL 3D GLB/GLTF Overlay */}
        <div
          ref={webglContainerRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Quiet Oval Face Guide (only when live & searching for face) */}
        {phase === 'live' && !trackingLocked && !capturedUrl && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-[54vw] max-w-[260px] h-[68vw] max-h-[340px] rounded-[50%] border border-dashed border-[#DFD2BE]/65" />
          </div>
        )}

        {/* Crisp Static Status Indicator (no pulsating dots) */}
        {!capturedUrl && phase !== 'error' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3.5 py-1.5 bg-[#141311]/90 border border-[#C8AE74]/40 text-[11px] tracking-[0.04em] text-[#F8F6F1] whitespace-nowrap">
            {modelLoading
              ? 'Loading 3D jewellery finish…'
              : using3D && trackingLocked
                ? 'Ears detected · 3D Live'
                : statusLabel}
          </div>
        )}

        {/* Privacy Notice Corner Tag */}
        {phase === 'live' && !capturedUrl && (
          <p className="hidden sm:block absolute bottom-3 left-4 z-10 px-2.5 py-1 bg-[#141311]/85 text-[10px] text-[#D7D2C8] tracking-[0.03em]">
            Processed locally on your device · Nothing recorded or uploaded
          </p>
        )}

        {/* Initializing Overlay */}
        {phase === 'initializing' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#141311] px-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full border-2 border-[#5C1D24] border-t-[#C8AE74] animate-spin" />
            <div>
              <p className="font-serif text-2xl text-[#F8F6F1]">
                Opening Virtual Studio
              </p>
              <p className="text-xs text-[#C8B99E] mt-1.5 max-w-xs mx-auto">
                {statusLabel}
              </p>
            </div>
          </div>
        )}

        {/* Graceful Camera Error / Fallback */}
        {phase === 'error' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#141311] px-6">
            <div className="max-w-md w-full border border-[#8A6D3B]/45 bg-[#1B1917] p-6 text-center space-y-4">
              <Camera className="w-8 h-8 mx-auto text-[#C8AE74]" aria-hidden="true" />
              <h3 className="font-serif text-2xl text-[#F8F6F1]">
                Camera Access Needed
              </h3>
              <p className="text-xs text-[#D7D2C8] leading-relaxed">
                {errorMessage}
              </p>
              <div className="text-[11px] text-[#C8B99E] border-t border-white/10 pt-3 text-left space-y-1">
                <p>• iPhone Safari: Settings → Safari → Camera → Allow</p>
                <p>• Android Chrome: Tap lock icon in address bar → Camera → Allow</p>
                <p>• Works directly on your phone — no app download required.</p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setRetryTick((t) => t + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#5C1D24] text-[#F8F6F1] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#70242D]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Camera
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 border border-[#DDD8CF]/35 text-xs uppercase tracking-[0.08em] text-[#F8F6F1] hover:border-[#C8AE74]"
                >
                  Back to Product
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Captured Snapshot Preview */}
        {capturedUrl && (
          <div className="absolute inset-0 z-30 flex flex-col bg-[#141311]">
            <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5">
              <img
                src={capturedUrl}
                alt={`Your try-on photo wearing ${activeProduct?.name || 'Bawa & Co. jhumka'}`}
                className="max-w-full max-h-full object-contain border border-[#8A6D3B]/45"
              />
            </div>
            <div className="px-4 py-3.5 bg-[#F8F6F1] text-[#141311] border-t border-[#DDD8CF] flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setCapturedUrl(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[#141311] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#EFEDE7]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleDownloadSnapshot}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#262420]"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => void handleShareSnapshot()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#5C1D24] text-[#F8F6F1] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#70242D]"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Luxury Control Dock */}
      {activeProduct && !capturedUrl && (
        <footer className="relative z-20 bg-[#F8F6F1] text-[#141311] border-t border-[#DDD8CF] shrink-0">
          {/* Active Product Row & Shopping Actions */}
          <div className="px-4 sm:px-6 pt-3 pb-2.5 flex items-center justify-between gap-3 border-b border-[#DDD8CF]/80">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="font-serif text-base sm:text-lg text-[#141311] truncate leading-tight">
                  {activeProduct.name}
                </p>
              </div>
              <p className="text-[11px] text-[#5A554E] tabular-nums truncate mt-0.5">
                {formatINR(activeProduct.price)}
                <span className="mx-1.5">·</span>
                {activeProduct.dropLengthMm}mm drop
                {activeProduct.sku ? (
                  <>
                    <span className="mx-1.5 hidden sm:inline">·</span>
                    <span className="hidden sm:inline">{activeProduct.sku}</span>
                  </>
                ) : null}
              </p>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {phase === 'live' && (
                <button
                  type="button"
                  onClick={handleCapturePhoto}
                  aria-label="Capture try-on photo"
                  title="Capture Photo"
                  className="w-10 h-10 rounded-full border-2 border-[#5C1D24] bg-[#FFFFFF] flex items-center justify-center hover:bg-[#EFEDE7] transition-colors"
                >
                  <span className="w-7 h-7 rounded-full bg-[#5C1D24] flex items-center justify-center">
                    <Camera className="w-3.5 h-3.5 text-[#F8F6F1]" />
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleWishlist(activeProduct.id)}
                aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                className="w-9 h-9 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] hover:border-[#8A6D3B] transition-colors"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isWishlisted ? 'fill-[#5C1D24] text-[#5C1D24]' : 'text-[#141311]'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewDetails(activeProduct);
                }}
                aria-label="View product details"
                title="View Details"
                className="hidden sm:flex w-9 h-9 items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] hover:border-[#8A6D3B] transition-colors"
              >
                <Info className="w-4 h-4 text-[#141311]" />
              </button>

              <button
                type="button"
                onClick={handleAddActiveToBag}
                className="h-9 px-3.5 bg-[#5C1D24] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium inline-flex items-center gap-1.5 hover:bg-[#49151B] transition-colors whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                {addedFeedback ? 'Added' : 'Add to Bag'}
              </button>
            </div>
          </div>

          {/* Live Design Switcher Carousel */}
          <div className="px-4 sm:px-6 py-2.5 flex items-center gap-2.5 overflow-x-auto">
            {eligibleProducts.map((item) => {
              const selected = item.id === activeProduct.id;
              const thumbSrc =
                item.tryOnImage || item.tryOnLeftAsset || item.image;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveProductId(item.id);
                    setAddedFeedback(false);
                  }}
                  className={`shrink-0 flex items-center gap-2 pr-3 pl-1 py-1 border text-left transition-colors ${
                    selected
                      ? 'border-[#5C1D24] bg-[#FFFFFF]'
                      : 'border-[#DDD8CF] bg-[#EFEDE7]/60 hover:border-[#8A6D3B]'
                  }`}
                >
                  <img
                    src={thumbSrc}
                    alt={item.name}
                    className="w-8 h-9 object-contain bg-[#F8F6F1] shrink-0"
                  />
                  <div className="max-w-[116px]">
                    <p className="text-[11px] font-medium text-[#141311] truncate leading-tight">
                      {item.name.replace(/ Jhumka$/i, '')}
                    </p>
                    <p className="text-[10px] text-[#5A554E] tabular-nums">
                      {formatINR(item.price)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </footer>
      )}
    </div>
  );
}
