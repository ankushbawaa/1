import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Box,
  Check,
  Crosshair,
  Eye,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { Product, formatINR, isProductTryOnEligible } from '../types';
import { ResilientImage } from './ResilientImage';

interface VirtualTryOnManagerProps {
  user: User;
  products: Product[];
  onProductsChanged: (next: Product[]) => void;
}

const TEST_PORTRAITS: {
  id: string;
  label: string;
  src: string;
  earX: number;
  earY: number;
  scaleFactor: number;
}[] = [
  {
    id: 'kundan',
    label: 'Editorial Portrait 1',
    src: '/src/assets/images/model_kundan_onear_1797998623711.jpg',
    earX: 0.44,
    earY: 0.56,
    scaleFactor: 0.28,
  },
  {
    id: 'temple',
    label: 'Editorial Portrait 2',
    src: '/src/assets/images/model_temple_onear_1797998623122.jpg',
    earX: 0.47,
    earY: 0.53,
    scaleFactor: 0.26,
  },
  {
    id: 'pearl',
    label: 'Editorial Portrait 3',
    src: '/src/assets/images/model_pearl_chandbali_1797998640512.jpg',
    earX: 0.46,
    earY: 0.52,
    scaleFactor: 0.27,
  },
];

async function uploadTransparentImage(file: File): Promise<string> {
  if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) {
    throw new Error('Upload a transparent PNG (recommended), WebP, or JPG image.');
  }
  if (file.size > 3 * 1024 * 1024) {
    throw new Error('Image must be under 3 MB.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
  const res = await fetch('/api/uploads/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  });
  const payload = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !payload.url) {
    throw new Error(payload.error || 'Asset upload failed.');
  }
  return payload.url;
}

async function uploadModel3D(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
    throw new Error('Choose a .glb or .gltf 3D jewellery file.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('3D model must be 10 MB or smaller.');
  }
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read 3D model file.'));
    reader.readAsDataURL(file);
  });
  const res = await fetch('/api/uploads/model3d', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: file.name, dataBase64: base64 }),
  });
  const payload = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !payload.url) {
    throw new Error(payload.error || '3D model upload failed.');
  }
  return payload.url;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function VirtualTryOnManager({
  user,
  products,
  onProductsChanged,
}: VirtualTryOnManagerProps) {
  const [selectedId, setSelectedId] = useState<string>(products[0]?.id || '');
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedId) || products[0] || null,
    [products, selectedId]
  );

  const [sku, setSku] = useState('');
  const [tryOnEnabled, setTryOnEnabled] = useState(false);
  const [tryOnImage, setTryOnImage] = useState('');
  const [tryOnLeftAsset, setTryOnLeftAsset] = useState('');
  const [tryOnRightAsset, setTryOnRightAsset] = useState('');
  const [tryOnModel3dUrl, setTryOnModel3dUrl] = useState('');
  const [dropLengthMm, setDropLengthMm] = useState('54');
  const [tryOnWidthMm, setTryOnWidthMm] = useState('26');
  const [tryOnAnchorX, setTryOnAnchorX] = useState(0.5);
  const [tryOnAnchorY, setTryOnAnchorY] = useState(0.14);
  const [tryOnScale, setTryOnScale] = useState(1.0);
  const [tryOnRotationDeg, setTryOnRotationDeg] = useState(0);

  const [portraitIdx, setPortraitIdx] = useState(0);
  const [testEarX, setTestEarX] = useState(TEST_PORTRAITS[0].earX);
  const [testEarY, setTestEarY] = useState(TEST_PORTRAITS[0].earY);

  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const mainFileRef = useRef<HTMLInputElement>(null);
  const leftFileRef = useRef<HTMLInputElement>(null);
  const rightFileRef = useRef<HTMLInputElement>(null);
  const model3dFileRef = useRef<HTMLInputElement>(null);
  const anchorBoxRef = useRef<HTMLDivElement>(null);
  const portraitBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedProduct) return;
    setSku(selectedProduct.sku || '');
    setTryOnEnabled(Boolean(selectedProduct.tryOnEnabled));
    setTryOnImage(selectedProduct.tryOnImage || '');
    setTryOnLeftAsset(selectedProduct.tryOnLeftAsset || '');
    setTryOnRightAsset(selectedProduct.tryOnRightAsset || '');
    setTryOnModel3dUrl(selectedProduct.tryOnModel3dUrl || '');
    setDropLengthMm(String(selectedProduct.dropLengthMm || 54));
    setTryOnWidthMm(String(selectedProduct.tryOnWidthMm ?? 26));
    setTryOnAnchorX(selectedProduct.tryOnAnchorX ?? 0.5);
    setTryOnAnchorY(selectedProduct.tryOnAnchorY ?? 0.14);
    setTryOnScale(selectedProduct.tryOnScale ?? 1.0);
    setTryOnRotationDeg(selectedProduct.tryOnRotationDeg ?? 0);
    setStatusMsg('');
    setErrorMsg('');
  }, [selectedProduct]);

  useEffect(() => {
    const p = TEST_PORTRAITS[portraitIdx];
    setTestEarX(p.earX);
    setTestEarY(p.earY);
  }, [portraitIdx]);

  const hasAnyAsset = Boolean(
    tryOnImage.trim() ||
      tryOnLeftAsset.trim() ||
      tryOnRightAsset.trim() ||
      tryOnModel3dUrl.trim()
  );

  const previewAssetUrl =
    tryOnImage.trim() || tryOnLeftAsset.trim() || tryOnRightAsset.trim() || '';

  const liveCount = useMemo(
    () => products.filter((p) => isProductTryOnEligible(p)).length,
    [products]
  );

  const handleUploadAsset = async (
    field: 'main' | 'left' | 'right' | 'model3d',
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingField(field);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const url =
        field === 'model3d'
          ? await uploadModel3D(file)
          : await uploadTransparentImage(file);
      if (field === 'main') setTryOnImage(url);
      if (field === 'left') setTryOnLeftAsset(url);
      if (field === 'right') setTryOnRightAsset(url);
      if (field === 'model3d') setTryOnModel3dUrl(url);
      setStatusMsg(
        field === 'model3d'
          ? '3D model uploaded. Click Save Try-On Configuration to publish live.'
          : 'Try-on asset uploaded. Adjust the anchor crosshair below and click Save.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleAnchorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = anchorBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    setTryOnAnchorX(Number(nx.toFixed(3)));
    setTryOnAnchorY(Number(ny.toFixed(3)));
  };

  const handlePortraitClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = portraitBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    setTestEarX(clamp((e.clientX - rect.left) / rect.width, 0.05, 0.95));
    setTestEarY(clamp((e.clientY - rect.top) / rect.height, 0.05, 0.95));
  };

  const handleSave = async () => {
    if (!selectedProduct) return;
    setErrorMsg('');
    setStatusMsg('');

    if (tryOnEnabled && !hasAnyAsset) {
      setErrorMsg(
        'Upload a transparent try-on PNG or 3D GLB/GLTF model before enabling Virtual Try-On.'
      );
      return;
    }

    const parsedDrop = clamp(Number(dropLengthMm) || selectedProduct.dropLengthMm, 5, 300);
    const parsedWidth = clamp(Number(tryOnWidthMm) || 26, 5, 120);
    const parsedAnchorX = Number(clamp(tryOnAnchorX, 0, 1).toFixed(3));
    const parsedAnchorY = Number(clamp(tryOnAnchorY, 0, 1).toFixed(3));
    const parsedScale = Number(clamp(tryOnScale, 0.3, 2.5).toFixed(2));
    const parsedRot = Number(clamp(tryOnRotationDeg, -45, 45).toFixed(1));

    const tryOnPatch: Record<string, unknown> = {
      sku: sku.trim().slice(0, 40),
      dropLengthMm: parsedDrop,
      tryOnEnabled: hasAnyAsset ? tryOnEnabled : false,
      tryOnImage: tryOnImage.trim().slice(0, 400),
      tryOnLeftAsset: tryOnLeftAsset.trim().slice(0, 400),
      tryOnRightAsset: tryOnRightAsset.trim().slice(0, 400),
      tryOnModel3dUrl: tryOnModel3dUrl.trim().slice(0, 400),
      tryOnWidthMm: parsedWidth,
      tryOnAnchorX: parsedAnchorX,
      tryOnAnchorY: parsedAnchorY,
      tryOnScale: parsedScale,
      tryOnRotationDeg: parsedRot,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    };

    setSaving(true);
    try {
      const ref = doc(db, 'products', selectedProduct.id);
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await setDoc(ref, tryOnPatch, { merge: true });
      } else {
        // Persist starter product alongside try-on configuration so rules pass cleanly
        await setDoc(ref, {
          name: selectedProduct.name,
          category: selectedProduct.category,
          price: selectedProduct.price,
          ...(selectedProduct.compareAtPrice
            ? { compareAtPrice: selectedProduct.compareAtPrice }
            : {}),
          stockQty: selectedProduct.stockQty ?? 10,
          weightGrams: selectedProduct.weightGrams,
          material: selectedProduct.material,
          tag: selectedProduct.tag || '',
          image: selectedProduct.image,
          galleryImages: selectedProduct.galleryImages || [],
          shortNote: selectedProduct.shortNote,
          description: selectedProduct.description,
          careNote: selectedProduct.careNote,
          finishes: selectedProduct.finishes,
          ...tryOnPatch,
        });
      }

      const updatedProduct: Product = {
        ...selectedProduct,
        sku: sku.trim() || undefined,
        dropLengthMm: parsedDrop,
        tryOnEnabled: hasAnyAsset ? tryOnEnabled : false,
        tryOnImage: tryOnImage.trim() || undefined,
        tryOnLeftAsset: tryOnLeftAsset.trim() || undefined,
        tryOnRightAsset: tryOnRightAsset.trim() || undefined,
        tryOnModel3dUrl: tryOnModel3dUrl.trim() || undefined,
        tryOnWidthMm: parsedWidth,
        tryOnAnchorX: parsedAnchorX,
        tryOnAnchorY: parsedAnchorY,
        tryOnScale: parsedScale,
        tryOnRotationDeg: parsedRot,
      };

      onProductsChanged(
        products.map((p) => (p.id === updatedProduct.id ? updatedProduct : p))
      );
      setStatusMsg(
        `Saved Virtual Try-On settings for ${selectedProduct.name}. Changes are now live on the storefront.`
      );
    } catch (err) {
      setErrorMsg('Could not save Virtual Try-On configuration.');
      handleFirestoreError(err, OperationType.WRITE, `products/${selectedProduct.id}`);
    } finally {
      setSaving(false);
    }
  };

  if (!selectedProduct) {
    return (
      <div className="py-12 text-center text-sm text-[#5A554E]">
        Add products in the Catalog tab to configure Virtual Try-On.
      </div>
    );
  }

  const activePortrait = TEST_PORTRAITS[portraitIdx];

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD8CF] pb-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#5C1D24] font-medium flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Virtual Try-On Product Manager
          </p>
          <h3 className="font-serif text-2xl text-[#141311] mt-1">
            BAWA &amp; CO. – Virtual Jewellery Studio
          </h3>
          <p className="text-xs text-[#5A554E] mt-1 max-w-2xl">
            Manage real isolated transparent PNG cutouts, optional left/right earring assets, and 3D GLB/GLTF models. Products without prepared assets remain strictly disabled from live try-on.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs tabular-nums">
          <div className="px-3.5 py-2 bg-[#FFFFFF] border border-[#DDD8CF]">
            <span className="text-[#5A554E] block text-[10px] uppercase tracking-[0.1em]">
              Try-On Live
            </span>
            <span className="font-serif text-lg text-[#141311]">
              {liveCount} / {products.length}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Product Selector */}
        <aside className="lg:col-span-4 space-y-2 max-h-[680px] overflow-y-auto pr-1">
          {products.map((p) => {
            const active = p.id === selectedProduct.id;
            const eligible = isProductTryOnEligible(p);
            const hasAssets = Boolean(
              p.tryOnImage || p.tryOnLeftAsset || p.tryOnRightAsset || p.tryOnModel3dUrl
            );
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={`w-full text-left p-3 border flex items-center gap-3 transition-colors ${
                  active
                    ? 'border-[#5C1D24] bg-[#FFFFFF]'
                    : 'border-[#DDD8CF] bg-[#FFFFFF]/70 hover:border-[#8A6D3B]'
                }`}
              >
                <div className="w-12 h-14 bg-[#EFEDE7] border border-[#DDD8CF] shrink-0 overflow-hidden">
                  <ResilientImage
                    src={p.tryOnImage || p.image}
                    alt={p.name}
                    fallbackLabel={p.name}
                    className={`w-full h-full ${
                      p.tryOnImage ? 'object-contain p-1 bg-[#F8F6F1]' : 'object-cover'
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-serif text-sm text-[#141311] truncate">
                    {p.name}
                  </p>
                  <p className="text-[11px] text-[#5A554E] tabular-nums truncate">
                    {p.sku || 'No SKU'} · {formatINR(p.price)}
                  </p>
                  <span
                    className={`inline-block mt-1 text-[10px] uppercase tracking-[0.08em] font-medium px-1.5 py-0.5 border ${
                      eligible
                        ? 'border-[#2B5D3A]/40 bg-[#F3FAF5] text-[#2B5D3A]'
                        : hasAssets
                          ? 'border-[#8A6D3B]/40 bg-[#FAF6ED] text-[#8A6D3B]'
                          : 'border-[#DDD8CF] bg-[#EFEDE7] text-[#5A554E]'
                    }`}
                  >
                    {eligible
                      ? p.tryOnModel3dUrl
                        ? 'Live · 3D + 2D'
                        : 'Live · 2D PNG'
                      : hasAssets
                        ? 'Disabled'
                        : 'Needs Assets'}
                  </span>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right Product Try-On Editor */}
        <div className="lg:col-span-8 bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDD8CF] pb-4">
            <div>
              <h4 className="font-serif text-xl text-[#141311]">
                {selectedProduct.name}
              </h4>
              <p className="text-xs text-[#5A554E]">
                {selectedProduct.category} · {selectedProduct.weightGrams}g
              </p>
            </div>
            <label className="inline-flex items-center gap-2.5 text-xs font-medium text-[#141311] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={tryOnEnabled && hasAnyAsset}
                disabled={!hasAnyAsset}
                onChange={(e) => setTryOnEnabled(e.target.checked)}
                className="accent-[#5C1D24] w-4 h-4 disabled:opacity-40"
              />
              Enable “TRY IT LIVE”
            </label>
          </div>

          {!hasAnyAsset && (
            <p className="text-xs text-[#8A6D3B] bg-[#FAF6ED] border border-[#8A6D3B]/35 px-3 py-2">
              Upload at least one transparent try-on PNG asset or 3D GLB/GLTF model below before enabling live try-on on this product.
            </p>
          )}

          {errorMsg && (
            <p className="text-xs text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] px-3 py-2">
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p className="text-xs text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-3 py-2 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              {statusMsg}
            </p>
          )}

          {/* SKU & Real-World Measurements */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[11px] font-medium text-[#141311] mb-1">
                SKU Code
              </label>
              <input
                type="text"
                maxLength={40}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="BC-MK-001"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311] focus:border-[#5C1D24] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#141311] mb-1">
                Drop Height (mm)
              </label>
              <input
                type="number"
                min={5}
                max={300}
                value={dropLengthMm}
                onChange={(e) => setDropLengthMm(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311] focus:border-[#5C1D24] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#141311] mb-1">
                Width (mm)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={tryOnWidthMm}
                onChange={(e) => setTryOnWidthMm(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311] focus:border-[#5C1D24] focus:outline-none"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setTryOnAnchorX(0.5);
                  setTryOnAnchorY(0.14);
                  setTryOnScale(1.0);
                  setTryOnRotationDeg(0);
                }}
                className="w-full px-3 py-2 border border-[#DDD8CF] text-xs text-[#5A554E] hover:text-[#141311] hover:bg-[#EFEDE7] inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Fit
              </button>
            </div>
          </div>

          {/* Asset Upload Slots */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#DDD8CF]">
            {/* Primary Transparent PNG */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-[#141311]">
                  Transparent Try-On PNG (Both Ears)
                </label>
                <input
                  ref={mainFileRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadAsset('main', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingField === 'main'}
                  onClick={() => mainFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#DDD8CF] text-[10px] font-medium hover:bg-[#EFEDE7] disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" />
                  {uploadingField === 'main' ? 'Uploading…' : 'Upload'}
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tryOnImage}
                  onChange={(e) => setTryOnImage(e.target.value)}
                  placeholder="/tryon/product.png or /uploads/..."
                  className="flex-1 px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-[11px] text-[#141311]"
                />
                {tryOnImage && (
                  <button
                    type="button"
                    aria-label="Clear primary try-on asset"
                    onClick={() => setTryOnImage('')}
                    className="px-2 border border-[#DDD8CF] text-[#767067] hover:text-[#8C2D2D]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Optional 3D GLB/GLTF Model */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-[#141311] inline-flex items-center gap-1">
                  <Box className="w-3 h-3 text-[#5C1D24]" />
                  3D Model (.glb / .gltf, ≤10MB)
                </label>
                <input
                  ref={model3dFileRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadAsset('model3d', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingField === 'model3d'}
                  onClick={() => model3dFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#DDD8CF] text-[10px] font-medium hover:bg-[#EFEDE7] disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" />
                  {uploadingField === 'model3d' ? 'Uploading…' : 'Upload GLB'}
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tryOnModel3dUrl}
                  onChange={(e) => setTryOnModel3dUrl(e.target.value)}
                  placeholder="Optional /uploads/model_...glb"
                  className="flex-1 px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-[11px] text-[#141311]"
                />
                {tryOnModel3dUrl && (
                  <button
                    type="button"
                    aria-label="Clear 3D model"
                    onClick={() => setTryOnModel3dUrl('')}
                    className="px-2 border border-[#DDD8CF] text-[#767067] hover:text-[#8C2D2D]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Optional Left Earring Asset */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-[#141311]">
                  Left Earring Override (Optional)
                </label>
                <input
                  ref={leftFileRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadAsset('left', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingField === 'left'}
                  onClick={() => leftFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#DDD8CF] text-[10px] font-medium hover:bg-[#EFEDE7] disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" />
                  {uploadingField === 'left' ? 'Uploading…' : 'Upload'}
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tryOnLeftAsset}
                  onChange={(e) => setTryOnLeftAsset(e.target.value)}
                  placeholder="Optional asymmetric left PNG"
                  className="flex-1 px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-[11px] text-[#141311]"
                />
                {tryOnLeftAsset && (
                  <button
                    type="button"
                    aria-label="Clear left asset"
                    onClick={() => setTryOnLeftAsset('')}
                    className="px-2 border border-[#DDD8CF] text-[#767067] hover:text-[#8C2D2D]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Optional Right Earring Asset */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-[#141311]">
                  Right Earring Override (Optional)
                </label>
                <input
                  ref={rightFileRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadAsset('right', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingField === 'right'}
                  onClick={() => rightFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#DDD8CF] text-[10px] font-medium hover:bg-[#EFEDE7] disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" />
                  {uploadingField === 'right' ? 'Uploading…' : 'Upload'}
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tryOnRightAsset}
                  onChange={(e) => setTryOnRightAsset(e.target.value)}
                  placeholder="Optional asymmetric right PNG"
                  className="flex-1 px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-[11px] text-[#141311]"
                />
                {tryOnRightAsset && (
                  <button
                    type="button"
                    aria-label="Clear right asset"
                    onClick={() => setTryOnRightAsset('')}
                    className="px-2 border border-[#DDD8CF] text-[#767067] hover:text-[#8C2D2D]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Anchor Calibration & Live Portrait Preview */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-[#DDD8CF]">
            {/* Anchor Crosshair Box */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#141311] inline-flex items-center gap-1.5">
                  <Crosshair className="w-3.5 h-3.5 text-[#5C1D24]" />
                  Ear Attachment Anchor
                </p>
                <span className="text-[10px] text-[#5A554E] tabular-nums">
                  X {tryOnAnchorX.toFixed(2)} · Y {tryOnAnchorY.toFixed(2)}
                </span>
              </div>
              <div
                ref={anchorBoxRef}
                onClick={handleAnchorClick}
                title="Click where the earring hook/post meets the earlobe"
                className="relative aspect-[3/4] w-full max-w-[260px] mx-auto border border-[#DDD8CF] cursor-crosshair overflow-hidden bg-[linear-gradient(45deg,#efede7_25%,transparent_25%),linear-gradient(-45deg,#efede7_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#efede7_75%),linear-gradient(-45deg,transparent_75%,#efede7_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0]"
              >
                {previewAssetUrl ? (
                  <img
                    src={previewAssetUrl}
                    alt="Anchor calibration preview"
                    className="w-full h-full object-contain pointer-events-none select-none"
                  />
                ) : (
                  <div className="h-full flex items-center justify-center p-4 text-center text-xs text-[#5A554E]">
                    Upload a transparent PNG to set the exact earlobe hook anchor.
                  </div>
                )}
                {/* Crosshair Marker */}
                {previewAssetUrl && (
                  <div
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                    style={{
                      left: `${tryOnAnchorX * 100}%`,
                      top: `${tryOnAnchorY * 100}%`,
                    }}
                  >
                    <div className="w-6 h-6 rounded-full border-2 border-[#5C1D24] bg-[#5C1D24]/15 flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#5C1D24]" />
                    </div>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-[#5A554E] text-center">
                Click directly on the stud/post center.
              </p>
            </div>

            {/* Test Portrait Preview */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#141311] inline-flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[#5C1D24]" />
                  Test on Model Portrait
                </p>
                <div className="flex gap-1">
                  {TEST_PORTRAITS.map((tp, idx) => (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => setPortraitIdx(idx)}
                      className={`px-2 py-0.5 text-[10px] border ${
                        idx === portraitIdx
                          ? 'border-[#5C1D24] bg-[#5C1D24] text-[#F8F6F1]'
                          : 'border-[#DDD8CF] text-[#5A554E]'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              </div>
              <div
                ref={portraitBoxRef}
                onClick={handlePortraitClick}
                title="Click on the model's earlobe to test placement"
                className="relative aspect-[3/4] w-full max-w-[260px] mx-auto border border-[#DDD8CF] bg-[#EFEDE7] overflow-hidden cursor-crosshair"
              >
                <img
                  src={activePortrait.src}
                  alt={activePortrait.label}
                  className="w-full h-full object-cover object-top pointer-events-none select-none"
                />
                {previewAssetUrl && (
                  <img
                    src={previewAssetUrl}
                    alt="Test placement overlay"
                    className="pointer-events-none absolute select-none"
                    style={{
                      left: `${testEarX * 100}%`,
                      top: `${testEarY * 100}%`,
                      height: `${activePortrait.scaleFactor * tryOnScale * 100}%`,
                      width: 'auto',
                      transformOrigin: `${tryOnAnchorX * 100}% ${tryOnAnchorY * 100}%`,
                      transform: `translate(-${tryOnAnchorX * 100}%, -${tryOnAnchorY * 100}%) rotate(${tryOnRotationDeg}deg)`,
                      filter: 'drop-shadow(0 3px 4px rgba(20,12,8,0.28))',
                    }}
                  />
                )}
              </div>
              <p className="text-[11px] text-[#5A554E] text-center">
                Tap earlobe on portrait to preview hang &amp; scale.
              </p>
            </div>
          </div>

          {/* Precision Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            <label className="block space-y-1">
              <span className="flex justify-between text-[11px] text-[#141311]">
                <span>Anchor X</span>
                <span className="tabular-nums text-[#5A554E]">{tryOnAnchorX.toFixed(2)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={tryOnAnchorX}
                onChange={(e) => setTryOnAnchorX(Number(e.target.value))}
                className="w-full accent-[#5C1D24]"
              />
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between text-[11px] text-[#141311]">
                <span>Anchor Y</span>
                <span className="tabular-nums text-[#5A554E]">{tryOnAnchorY.toFixed(2)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={tryOnAnchorY}
                onChange={(e) => setTryOnAnchorY(Number(e.target.value))}
                className="w-full accent-[#5C1D24]"
              />
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between text-[11px] text-[#141311]">
                <span>Scale</span>
                <span className="tabular-nums text-[#5A554E]">{tryOnScale.toFixed(2)}×</span>
              </span>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.02}
                value={tryOnScale}
                onChange={(e) => setTryOnScale(Number(e.target.value))}
                className="w-full accent-[#5C1D24]"
              />
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between text-[11px] text-[#141311]">
                <span>Rotation Offset</span>
                <span className="tabular-nums text-[#5A554E]">{tryOnRotationDeg}°</span>
              </span>
              <input
                type="range"
                min={-30}
                max={30}
                step={1}
                value={tryOnRotationDeg}
                onChange={(e) => setTryOnRotationDeg(Number(e.target.value))}
                className="w-full accent-[#5C1D24]"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-[#DDD8CF] flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-[#5A554E]">
              Changes update live product pages and the in-camera carousel immediately.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-6 py-2.5 bg-[#5C1D24] text-[#F8F6F1] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#49151B] transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Try-On Configuration'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
