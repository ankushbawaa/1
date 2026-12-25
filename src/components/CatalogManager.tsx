import { useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { PRODUCTS as STARTER_PRODUCTS } from '../data/products';
import {
  BLUEPRINT_LIMITS,
  Product,
  ProductCategory,
  ProductFinish,
  formatINR,
} from '../types';
import { ResilientImage } from './ResilientImage';

function isAllowedImageUrl(url: string): boolean {
  return (
    url.startsWith('https://') ||
    url.startsWith('/src/assets/') ||
    url.startsWith('/assets/') ||
    url.startsWith('/uploads/')
  );
}

async function uploadImageFile(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP image.');
  }
  if (file.size > 3 * 1024 * 1024) {
    throw new Error('Image must be under 3 MB.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
  const res = await fetch('/api/uploads/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  });
  const payload = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !payload.url) {
    throw new Error(payload.error || 'Image upload failed.');
  }
  return payload.url;
}

const PRODUCT_CATEGORIES: Exclude<ProductCategory, 'All'>[] = [
  'Bridal Kundan',
  'Antique Gold',
  'Pearl Drop',
  'Meenakari',
  'Oxidized Silver',
];

const PRESET_IMAGES = STARTER_PRODUCTS.map((p) => ({
  label: p.name,
  src: p.image,
}));

interface CatalogManagerProps {
  user: User;
  products: Product[];
  hasCloudProducts: boolean;
  onProductsChanged: (next: Product[]) => void;
}

function slugifyId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'jhumka'}-${suffix}`;
}

export function CatalogManager({
  user,
  products,
  hasCloudProducts,
  onProductsChanged,
}: CatalogManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<Exclude<ProductCategory, 'All'>>('Bridal Kundan');
  const [price, setPrice] = useState('2450');
  const [compareAtPrice, setCompareAtPrice] = useState('');
  const [stockQty, setStockQty] = useState('10');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRate, setGstRate] = useState('');
  const [weightGrams, setWeightGrams] = useState('24');
  const [dropLengthMm, setDropLengthMm] = useState('54');
  const [material, setMaterial] = useState('');
  const [tag, setTag] = useState('');
  const [image, setImage] = useState(PRESET_IMAGES[0].src);
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [galleryUrlDraft, setGalleryUrlDraft] = useState('');
  const [uploadingMain, setUploadingMain] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const mainFileRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);
  const [shortNote, setShortNote] = useState('');
  const [description, setDescription] = useState('');
  const [careNote, setCareNote] = useState('Store flat in the provided suede pouch away from moisture.');
  const [finishLabel, setFinishLabel] = useState('Antique Gold');
  const [finishHex, setFinishHex] = useState('#8A6D3B');
  const [secondFinishLabel, setSecondFinishLabel] = useState('');
  const [secondFinishHex, setSecondFinishHex] = useState('#9C7A3C');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Bridal Kundan');
    setPrice('2450');
    setCompareAtPrice('');
    setStockQty('10');
    setHsnCode('');
    setGstRate('');
    setWeightGrams('24');
    setDropLengthMm('54');
    setMaterial('');
    setTag('');
    setImage(PRESET_IMAGES[0].src);
    setGalleryImages([]);
    setGalleryUrlDraft('');
    setShortNote('');
    setDescription('');
    setCareNote('Store flat in the provided suede pouch away from moisture.');
    setFinishLabel('Antique Gold');
    setFinishHex('#8A6D3B');
    setSecondFinishLabel('');
    setSecondFinishHex('#9C7A3C');
    setErrorMsg('');
  };

  const openAddForm = () => {
    resetForm();
    setSuccessMsg('');
    setShowForm(true);
  };

  const openEditForm = (product: Product) => {
    setEditingId(product.id);
    setName(product.name);
    setCategory(product.category);
    setPrice(String(product.price));
    setCompareAtPrice(
      product.compareAtPrice && product.compareAtPrice > 0
        ? String(product.compareAtPrice)
        : ''
    );
    setStockQty(String(product.stockQty ?? 10));
    setHsnCode(product.hsnCode || '');
    setGstRate(typeof product.gstRate === 'number' ? String(product.gstRate) : '');
    setWeightGrams(String(product.weightGrams));
    setDropLengthMm(String(product.dropLengthMm));
    setMaterial(product.material);
    setTag(product.tag || '');
    setImage(product.image);
    setGalleryImages(product.galleryImages ? [...product.galleryImages] : []);
    setGalleryUrlDraft('');
    setShortNote(product.shortNote);
    setDescription(product.description);
    setCareNote(product.careNote);
    setFinishLabel(product.finishes[0]?.label || 'Antique Gold');
    setFinishHex(product.finishes[0]?.swatchHex || '#8A6D3B');
    setSecondFinishLabel(product.finishes[1]?.label || '');
    setSecondFinishHex(product.finishes[1]?.swatchHex || '#9C7A3C');
    setErrorMsg('');
    setSuccessMsg('');
    setShowForm(true);
  };

  const handleMainImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingMain(true);
    setErrorMsg('');
    try {
      const url = await uploadImageFile(file);
      setImage(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploadingMain(false);
      if (mainFileRef.current) mainFileRef.current.value = '';
    }
  };

  const handleGalleryImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (galleryImages.length >= 6) {
      setErrorMsg('You can attach up to 6 gallery images per product.');
      return;
    }
    setUploadingGallery(true);
    setErrorMsg('');
    try {
      const url = await uploadImageFile(file);
      setGalleryImages((prev) => [...prev, url].slice(0, 6));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not upload gallery photo.');
    } finally {
      setUploadingGallery(false);
      if (galleryFileRef.current) galleryFileRef.current.value = '';
    }
  };

  const handleAddGalleryUrl = () => {
    const clean = galleryUrlDraft.trim();
    if (!clean) return;
    if (!isAllowedImageUrl(clean)) {
      setErrorMsg('Gallery URL must start with https://, /uploads/, /assets/, or /src/assets/.');
      return;
    }
    if (galleryImages.length >= 6) {
      setErrorMsg('Maximum 6 extra gallery photos allowed.');
      return;
    }
    setGalleryImages((prev) => [...prev, clean]);
    setGalleryUrlDraft('');
    setErrorMsg('');
  };

  const handleImportStarter = async () => {
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      for (const p of STARTER_PRODUCTS) {
        const docPayload: Record<string, unknown> = {
          name: p.name,
          category: p.category,
          price: p.price,
          weightGrams: p.weightGrams,
          dropLengthMm: p.dropLengthMm,
          material: p.material,
          tag: p.tag || '',
          image: p.image,
          galleryImages: p.galleryImages || [],
          shortNote: p.shortNote,
          description: p.description,
          careNote: p.careNote,
          finishes: p.finishes,
          stockQty: p.stockQty ?? 10,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        };
        if (typeof p.compareAtPrice === 'number' && p.compareAtPrice > 0) {
          docPayload.compareAtPrice = p.compareAtPrice;
        }
        if (p.sku) docPayload.sku = p.sku;
        if (typeof p.tryOnEnabled === 'boolean') docPayload.tryOnEnabled = p.tryOnEnabled;
        if (p.tryOnImage) docPayload.tryOnImage = p.tryOnImage;
        if (p.tryOnLeftAsset) docPayload.tryOnLeftAsset = p.tryOnLeftAsset;
        if (p.tryOnRightAsset) docPayload.tryOnRightAsset = p.tryOnRightAsset;
        if (p.tryOnModel3dUrl) docPayload.tryOnModel3dUrl = p.tryOnModel3dUrl;
        if (typeof p.tryOnWidthMm === 'number') docPayload.tryOnWidthMm = p.tryOnWidthMm;
        if (typeof p.tryOnAnchorX === 'number') docPayload.tryOnAnchorX = p.tryOnAnchorX;
        if (typeof p.tryOnAnchorY === 'number') docPayload.tryOnAnchorY = p.tryOnAnchorY;
        if (typeof p.tryOnScale === 'number') docPayload.tryOnScale = p.tryOnScale;
        if (typeof p.tryOnRotationDeg === 'number') {
          docPayload.tryOnRotationDeg = p.tryOnRotationDeg;
        }
        await setDoc(doc(db, 'products', p.id), docPayload);
      }
      onProductsChanged([...STARTER_PRODUCTS]);
      setSuccessMsg('Starter 6 jhumkas imported — you can now edit or remove any pair.');
    } catch (err) {
      setErrorMsg('Could not import starter catalog.');
      handleFirestoreError(err, OperationType.WRITE, 'products');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanName = name.trim();
    const cleanMaterial = material.trim();
    const cleanTag = tag.trim();
    const cleanImage = image.trim();
    const cleanShort = shortNote.trim();
    const cleanDesc = description.trim();
    const cleanCare = careNote.trim();
    const parsedPrice = Number(price);
    const parsedCompare = compareAtPrice.trim() ? Number(compareAtPrice) : 0;
    const parsedStock = stockQty.trim() === '' ? 10 : Math.floor(Number(stockQty));
    const parsedWeight = Number(weightGrams);
    const parsedDrop = Number(dropLengthMm);

    if (
      cleanName.length < BLUEPRINT_LIMITS.productName.min ||
      cleanName.length > BLUEPRINT_LIMITS.productName.max
    ) {
      setErrorMsg('Product name must be between 2 and 100 characters.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 250000) {
      setErrorMsg('Enter a valid price in INR (1 to 250,000).');
      return;
    }
    if (
      compareAtPrice.trim() &&
      (!Number.isFinite(parsedCompare) || parsedCompare < 0 || parsedCompare > 500000)
    ) {
      setErrorMsg('Compare-at MRP must be between 0 and 500,000.');
      return;
    }
    if (!Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 1000) {
      setErrorMsg('Stock quantity must be an integer between 0 and 1,000.');
      return;
    }
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || parsedWeight > 500) {
      setErrorMsg('Enter a valid weight in grams.');
      return;
    }
    if (!Number.isFinite(parsedDrop) || parsedDrop <= 0 || parsedDrop > 300) {
      setErrorMsg('Enter a valid drop length in mm.');
      return;
    }
    if (
      cleanMaterial.length < BLUEPRINT_LIMITS.productMaterial.min ||
      cleanMaterial.length > BLUEPRINT_LIMITS.productMaterial.max
    ) {
      setErrorMsg('Material details must be between 2 and 160 characters.');
      return;
    }
    if (!isAllowedImageUrl(cleanImage)) {
      setErrorMsg('Upload a photo, choose a studio image, or paste an https:// URL.');
      return;
    }
    if (
      cleanShort.length < BLUEPRINT_LIMITS.productShortNote.min ||
      cleanShort.length > BLUEPRINT_LIMITS.productShortNote.max
    ) {
      setErrorMsg('Short summary must be between 2 and 140 characters.');
      return;
    }
    if (
      cleanDesc.length < BLUEPRINT_LIMITS.productDescription.min ||
      cleanDesc.length > BLUEPRINT_LIMITS.productDescription.max
    ) {
      setErrorMsg('Description must be between 5 and 600 characters.');
      return;
    }

    const finishes: ProductFinish[] = [
      {
        label: finishLabel.trim() || 'Antique Gold',
        swatchHex: BLUEPRINT_LIMITS.swatchHexRegex.test(finishHex) ? finishHex : '#8A6D3B',
      },
    ];
    if (secondFinishLabel.trim()) {
      finishes.push({
        label: secondFinishLabel.trim().slice(0, 50),
        swatchHex: BLUEPRINT_LIMITS.swatchHexRegex.test(secondFinishHex)
          ? secondFinishHex
          : '#9C7A3C',
      });
    }

    const cleanHsn = hsnCode.trim().slice(0, 16);
    const parsedGstRate =
      gstRate.trim() !== '' && Number.isFinite(Number(gstRate))
        ? Math.max(0, Math.min(28, Number(gstRate)))
        : undefined;

    const cleanGallery = galleryImages.filter((u) => isAllowedImageUrl(u)).slice(0, 6);
    const targetId = editingId || slugifyId(cleanName);
    setSaving(true);
    try {
      const firestorePayload: Record<string, unknown> = {
        name: cleanName,
        category,
        price: parsedPrice,
        compareAtPrice: parsedCompare > parsedPrice ? parsedCompare : 0,
        stockQty: parsedStock,
        hsnCode: cleanHsn,
        ...(parsedGstRate !== undefined ? { gstRate: parsedGstRate } : {}),
        weightGrams: parsedWeight,
        dropLengthMm: parsedDrop,
        material: cleanMaterial,
        tag: cleanTag.slice(0, BLUEPRINT_LIMITS.productTagMax),
        image: cleanImage,
        galleryImages: cleanGallery,
        shortNote: cleanShort,
        description: cleanDesc,
        careNote: cleanCare.slice(0, BLUEPRINT_LIMITS.productCareNoteMax),
        finishes,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'products', targetId), firestorePayload, { merge: true });

      const prevProduct = products.find((p) => p.id === targetId);
      const savedProduct: Product = {
        id: targetId,
        name: cleanName,
        category,
        price: parsedPrice,
        compareAtPrice: parsedCompare > parsedPrice ? parsedCompare : undefined,
        stockQty: parsedStock,
        hsnCode: cleanHsn || undefined,
        gstRate: parsedGstRate,
        weightGrams: parsedWeight,
        dropLengthMm: parsedDrop,
        material: cleanMaterial,
        tag: cleanTag || undefined,
        image: cleanImage,
        galleryImages: cleanGallery.length > 0 ? cleanGallery : undefined,
        shortNote: cleanShort,
        description: cleanDesc,
        careNote: cleanCare,
        finishes,
        sku: prevProduct?.sku,
        tryOnEnabled: prevProduct?.tryOnEnabled,
        tryOnImage: prevProduct?.tryOnImage,
        tryOnLeftAsset: prevProduct?.tryOnLeftAsset,
        tryOnRightAsset: prevProduct?.tryOnRightAsset,
        tryOnModel3dUrl: prevProduct?.tryOnModel3dUrl,
        tryOnWidthMm: prevProduct?.tryOnWidthMm,
        tryOnAnchorX: prevProduct?.tryOnAnchorX,
        tryOnAnchorY: prevProduct?.tryOnAnchorY,
        tryOnScale: prevProduct?.tryOnScale,
        tryOnRotationDeg: prevProduct?.tryOnRotationDeg,
      };

      const exists = products.some((p) => p.id === targetId);
      const nextList = exists
        ? products.map((p) => (p.id === targetId ? savedProduct : p))
        : [savedProduct, ...products];
      onProductsChanged(nextList);

      setShowForm(false);
      resetForm();
      setSuccessMsg(exists ? 'Product updated live on your storefront.' : 'New jhumka added live to your storefront.');
    } catch (err) {
      setErrorMsg('Could not save product right now.');
      handleFirestoreError(err, OperationType.WRITE, `products/${targetId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: Product) => {
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteDoc(doc(db, 'products', product.id));
      onProductsChanged(products.filter((p) => p.id !== product.id));
      setSuccessMsg(`Removed "${product.name}".`);
    } catch (err) {
      setErrorMsg('Could not delete product.');
      handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl text-[#141311]">
            Manage Jhumkas &amp; Materials
          </h3>
          <p className="text-xs text-[#5A554E]">
            Add new designs, update prices/materials, or paste any image link. Changes appear live for all buyers.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New Jhumka
          </button>
        )}
      </div>

      {!hasCloudProducts && !showForm && (
        <div className="bg-[#EFEDE7]/70 border border-[#DDD8CF] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#141311] leading-relaxed">
            Your storefront is showing the 6 built-in starter jhumkas. Click import once to save them to your database so you can freely edit or delete any pair.
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleImportStarter()}
            className="px-4 py-2 border border-[#141311] bg-[#FFFFFF] text-xs font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            Import Starter Catalog
          </button>
        </div>
      )}

      {errorMsg && (
        <p className="text-xs text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] px-3 py-2">
          {errorMsg}
        </p>
      )}
      {successMsg && (
        <p className="text-xs text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-3 py-2">
          {successMsg}
        </p>
      )}

      {showForm ? (
        <form onSubmit={handleSave} className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#DDD8CF] pb-3">
            <h4 className="font-serif text-lg text-[#141311]">
              {editingId ? 'Edit Jhumka' : 'New Jhumka Listing'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              aria-label="Cancel product form"
              className="w-8 h-8 flex items-center justify-center text-[#5A554E] hover:text-[#141311]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Product Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rajwadi Pearl Jhumka"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as Exclude<ProductCategory, 'All'>)
                }
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Selling Price (₹)
              </label>
              <input
                type="number"
                required
                min={1}
                max={250000}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Compare-at MRP (₹)
              </label>
              <input
                type="number"
                min={0}
                max={500000}
                value={compareAtPrice}
                onChange={(e) => setCompareAtPrice(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Stock Quantity
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder="10"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Weight (g)
              </label>
              <input
                type="number"
                required
                min={1}
                max={500}
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Drop (mm)
              </label>
              <input
                type="number"
                required
                min={1}
                max={300}
                value={dropLengthMm}
                onChange={(e) => setDropLengthMm(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                HSN Code (optional)
              </label>
              <input
                type="text"
                maxLength={16}
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
                placeholder="Uses store default"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                GST Rate % (optional)
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={28}
                value={gstRate}
                onChange={(e) => setGstRate(e.target.value)}
                placeholder="Uses store default"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Material / Craftsmanship
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="Gold-plated brass, kundan stones, freshwater pearls"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Highlight Label (optional)
              </label>
              <input
                type="text"
                maxLength={32}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="New Arrival, Limited Run..."
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-[#141311]">
                  Primary Product Photo
                </label>
                <input
                  ref={mainFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleMainImageUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={uploadingMain}
                  onClick={() => mainFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#DDD8CF] bg-[#FFFFFF] text-[11px] font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-60"
                >
                  <Upload className="w-3 h-3" aria-hidden="true" />
                  {uploadingMain ? 'Uploading…' : 'Upload Photo'}
                </button>
              </div>
              <input
                type="text"
                required
                maxLength={400}
                value={image}
                onChange={(e) => setImage(e.target.value)}
                placeholder="https://example.com/my-jhumka.jpg or /uploads/..."
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none mb-2"
              />
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {PRESET_IMAGES.map((preset) => (
                  <button
                    key={preset.src}
                    type="button"
                    title={preset.label}
                    onClick={() => setImage(preset.src)}
                    className={`w-10 h-10 shrink-0 border overflow-hidden ${
                      image === preset.src ? 'border-[#141311]' : 'border-[#DDD8CF]'
                    }`}
                  >
                    <img
                      src={preset.src}
                      alt={preset.label}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#DDD8CF]/70">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-medium text-[#141311]">
                  Extra Gallery Photos (optional, up to 6 — e.g. on-ear &amp; box)
                </label>
                <input
                  ref={galleryFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleGalleryImageUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={uploadingGallery || galleryImages.length >= 6}
                  onClick={() => galleryFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#DDD8CF] bg-[#FFFFFF] text-[11px] font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" aria-hidden="true" />
                  {uploadingGallery ? 'Uploading…' : 'Add Photo'}
                </button>
              </div>
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  maxLength={400}
                  value={galleryUrlDraft}
                  onChange={(e) => setGalleryUrlDraft(e.target.value)}
                  placeholder="Or paste https:// gallery image URL"
                  className="flex-1 px-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddGalleryUrl}
                  className="px-3 py-1.5 border border-[#DDD8CF] bg-[#FFFFFF] text-xs text-[#141311] hover:bg-[#EFEDE7]"
                >
                  Add
                </button>
              </div>
              {galleryImages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {galleryImages.map((src, idx) => (
                    <div
                      key={`${src}-${idx}`}
                      className="relative w-12 h-14 border border-[#DDD8CF] bg-[#EFEDE7] overflow-hidden"
                    >
                      <img src={src} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        aria-label={`Remove gallery image ${idx + 1}`}
                        onClick={() =>
                          setGalleryImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute top-0.5 right-0.5 w-4 h-4 bg-[#141311]/80 text-[#F8F6F1] flex items-center justify-center"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141311] mb-1">
              Short Card Line
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={shortNote}
              onChange={(e) => setShortNote(e.target.value)}
              placeholder="Hand-carved floral dome with pearl clusters"
              className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141311] mb-1">
              Full Description
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the design inspiration, comfort, and festive pairing…"
              className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141311] mb-1">
              Care Instructions
            </label>
            <input
              type="text"
              maxLength={220}
              value={careNote}
              onChange={(e) => setCareNote(e.target.value)}
              className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Primary Finish
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={finishLabel}
                  onChange={(e) => setFinishLabel(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <input
                type="color"
                aria-label="Primary finish color"
                value={finishHex}
                onChange={(e) => setFinishHex(e.target.value)}
                className="w-9 h-[34px] p-0.5 bg-[#F8F6F1] border border-[#DDD8CF] cursor-pointer"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Second Finish (optional)
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={secondFinishLabel}
                  onChange={(e) => setSecondFinishLabel(e.target.value)}
                  placeholder="Rose Gold"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <input
                type="color"
                aria-label="Second finish color"
                value={secondFinishHex}
                onChange={(e) => setSecondFinishHex(e.target.value)}
                className="w-9 h-[34px] p-0.5 bg-[#F8F6F1] border border-[#DDD8CF] cursor-pointer"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Publish Jhumka'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2.5 border border-[#DDD8CF] text-xs text-[#141311] hover:bg-[#EFEDE7] transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="divide-y divide-[#DDD8CF]">
          {products.map((product) => (
            <div
              key={product.id}
              className="py-3.5 first:pt-0 flex items-center gap-3.5"
            >
              <div className="w-14 h-14 shrink-0 bg-[#EFEDE7] overflow-hidden border border-[#DDD8CF]">
                <ResilientImage
                  src={product.image}
                  alt={product.name}
                  fallbackLabel={product.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-serif text-base text-[#141311] leading-snug truncate">
                  {product.name}
                </p>
                <p className="text-xs text-[#5A554E] truncate tabular-nums">
                  {product.category} · {formatINR(product.price)}
                  {product.compareAtPrice && product.compareAtPrice > product.price
                    ? ` (MRP ${formatINR(product.compareAtPrice)})`
                    : ''}{' '}
                  · {product.stockQty ?? 10} in stock
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Edit ${product.name}`}
                  onClick={() => openEditForm(product)}
                  className="p-2 text-[#5A554E] hover:text-[#141311] hover:bg-[#EFEDE7] transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${product.name}`}
                  disabled={saving}
                  onClick={() => void handleDelete(product)}
                  className="p-2 text-[#767067] hover:text-[#8C2D2D] hover:bg-[#FDF5F5] transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
