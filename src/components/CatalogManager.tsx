import { useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { PRODUCTS as STARTER_PRODUCTS } from '../data/products';
import {
  BLUEPRINT_LIMITS,
  IMAGE_TYPE_LABELS,
  PRODUCT_IMAGE_TYPES,
  Product,
  ProductCategory,
  ProductFinish,
  ProductImageMeta,
  ProductImageType,
  ProductVariant,
  ProductVariantOptionGroup,
  computeProductCompleteness,
  formatINR,
  getProductGalleryMeta,
} from '../types';
import { ResilientImage } from './ResilientImage';
import { VariantOptionsEditor } from './VariantOptionsEditor';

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
  onPreviewProduct?: (product: Product) => void;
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
  onPreviewProduct,
}: CatalogManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<Exclude<ProductCategory, 'All'>>('Bridal Kundan');
  const [price, setPrice] = useState('2450');
  const [compareAtPrice, setCompareAtPrice] = useState('');
  const [stockQty, setStockQty] = useState('10');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRate, setGstRate] = useState('');
  const [weightGrams, setWeightGrams] = useState('24');
  const [dropLengthMm, setDropLengthMm] = useState('54');
  const [widthMm, setWidthMm] = useState('');
  const [material, setMaterial] = useState('');
  const [baseMetal, setBaseMetal] = useState('');
  const [finishType, setFinishType] = useState('');
  const [stoneType, setStoneType] = useState('');
  const [color, setColor] = useState('');
  const [closureType, setClosureType] = useState('');
  const [countryOfOrigin, setCountryOfOrigin] = useState('');
  const [tag, setTag] = useState('');
  const [featured, setFeatured] = useState(false);
  const [image, setImage] = useState(PRESET_IMAGES[0].src);
  const [imageAlt, setImageAlt] = useState('');
  const [galleryItems, setGalleryItems] = useState<ProductImageMeta[]>([]);
  const [galleryUrlDraft, setGalleryUrlDraft] = useState('');
  const [galleryTypeDraft, setGalleryTypeDraft] = useState<ProductImageType>('closeup');
  const [pendingSlotType, setPendingSlotType] = useState<ProductImageType>('closeup');
  const [uploadingMain, setUploadingMain] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const mainFileRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);

  const [shortNote, setShortNote] = useState('');
  const [description, setDescription] = useState('');
  const [designInspiration, setDesignInspiration] = useState('');
  const [stylingNotes, setStylingNotes] = useState('');
  const [occasions, setOccasions] = useState('');
  const [careNote, setCareNote] = useState(
    'Store flat in the provided suede pouch away from moisture.'
  );
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [finishLabel, setFinishLabel] = useState('Antique Gold');
  const [finishHex, setFinishHex] = useState('#8A6D3B');
  const [secondFinishLabel, setSecondFinishLabel] = useState('');
  const [secondFinishHex, setSecondFinishHex] = useState('#9C7A3C');
  const [variantOptions, setVariantOptions] = useState<ProductVariantOptionGroup[]>([]);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [packageContents, setPackageContents] = useState('');
  const [sizeGuideNote, setSizeGuideNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setSku('');
    setCategory('Bridal Kundan');
    setPrice('2450');
    setCompareAtPrice('');
    setStockQty('10');
    setHsnCode('');
    setGstRate('');
    setWeightGrams('24');
    setDropLengthMm('54');
    setWidthMm('');
    setMaterial('');
    setBaseMetal('');
    setFinishType('');
    setStoneType('');
    setColor('');
    setClosureType('');
    setCountryOfOrigin('');
    setTag('');
    setFeatured(false);
    setImage(PRESET_IMAGES[0].src);
    setImageAlt('');
    setGalleryItems([]);
    setGalleryUrlDraft('');
    setGalleryTypeDraft('closeup');
    setShortNote('');
    setDescription('');
    setDesignInspiration('');
    setStylingNotes('');
    setOccasions('');
    setCareNote('Store flat in the provided suede pouch away from moisture.');
    setSeoTitle('');
    setSeoDescription('');
    setFinishLabel('Antique Gold');
    setFinishHex('#8A6D3B');
    setSecondFinishLabel('');
    setSecondFinishHex('#9C7A3C');
    setVariantOptions([]);
    setVariants([]);
    setPackageContents('');
    setSizeGuideNote('');
    setErrorMsg('');
  };

  const openAddForm = () => {
    resetForm();
    setSuccessMsg('');
    setShowForm(true);
  };

  const openEditForm = (product: Product) => {
    const meta = getProductGalleryMeta(product).slice(1);
    setEditingId(product.id);
    setName(product.name);
    setSku(product.sku || '');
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
    setWidthMm(typeof product.widthMm === 'number' && product.widthMm > 0 ? String(product.widthMm) : '');
    setMaterial(product.material);
    setBaseMetal(product.baseMetal || '');
    setFinishType(product.finishType || '');
    setStoneType(product.stoneType || '');
    setColor(product.color || '');
    setClosureType(product.closureType || '');
    setCountryOfOrigin(product.countryOfOrigin || '');
    setTag(product.tag || '');
    setFeatured(Boolean(product.featured));
    setImage(product.image);
    setImageAlt(product.imageAlt || '');
    setGalleryItems(meta);
    setGalleryUrlDraft('');
    setGalleryTypeDraft('closeup');
    setShortNote(product.shortNote);
    setDescription(product.description);
    setDesignInspiration(product.designInspiration || '');
    setStylingNotes(product.stylingNotes || '');
    setOccasions(product.occasions || '');
    setCareNote(product.careNote);
    setSeoTitle(product.seoTitle || '');
    setSeoDescription(product.seoDescription || '');
    setFinishLabel(product.finishes[0]?.label || 'Antique Gold');
    setFinishHex(product.finishes[0]?.swatchHex || '#8A6D3B');
    setSecondFinishLabel(product.finishes[1]?.label || '');
    setSecondFinishHex(product.finishes[1]?.swatchHex || '#9C7A3C');
    setVariantOptions(Array.isArray(product.variantOptions) ? product.variantOptions : []);
    setVariants(Array.isArray(product.variants) ? product.variants : []);
    setPackageContents(product.packageContents || '');
    setSizeGuideNote(product.sizeGuideNote || '');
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

  const handleGalleryImageUpload = async (
    file: File | undefined,
    typeOverride?: ProductImageType
  ) => {
    if (!file) return;
    if (galleryItems.length >= 6) {
      setErrorMsg('You can attach up to 6 extra gallery images per product.');
      return;
    }
    setUploadingGallery(true);
    setErrorMsg('');
    try {
      const url = await uploadImageFile(file);
      const assignedType = typeOverride || pendingSlotType;
      setGalleryItems((prev) => [...prev, { url, type: assignedType }].slice(0, 6));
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
    if (galleryItems.length >= 6) {
      setErrorMsg('Maximum 6 extra gallery photos allowed.');
      return;
    }
    setGalleryItems((prev) => [...prev, { url: clean, type: galleryTypeDraft }]);
    setGalleryUrlDraft('');
    setErrorMsg('');
  };

  const triggerSlotUpload = (type: ProductImageType) => {
    setPendingSlotType(type);
    galleryFileRef.current?.click();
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
          imageMeta: getProductGalleryMeta(p),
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
      setSuccessMsg('Starter 6 jhumkas imported — you can now edit details, specs, and photos.');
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
    const parsedWidth = widthMm.trim() ? Number(widthMm) : 0;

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

    const cleanGalleryItems = galleryItems
      .filter((item) => isAllowedImageUrl(item.url))
      .slice(0, 6);
    const cleanGalleryUrls = cleanGalleryItems.map((item) => item.url);
    const combinedImageMeta: ProductImageMeta[] = [
      { url: cleanImage, type: 'main', ...(imageAlt.trim() ? { alt: imageAlt.trim().slice(0, 160) } : {}) },
      ...cleanGalleryItems,
    ];

    const cleanVariantOptions: ProductVariantOptionGroup[] = variantOptions
      .filter((g) => g.id && g.name.trim() && g.values.length > 0)
      .slice(0, 4)
      .map((g) => ({
        id: g.id,
        name: g.name.trim().slice(0, 40),
        type: g.type,
        values: g.values.slice(0, 12).map((v) => ({
          value: v.value.trim().slice(0, 40),
          label: v.label.trim().slice(0, 40),
          ...(v.swatchHex && BLUEPRINT_LIMITS.swatchHexRegex.test(v.swatchHex)
            ? { swatchHex: v.swatchHex }
            : {}),
          ...(v.measurement?.trim() ? { measurement: v.measurement.trim().slice(0, 32) } : {}),
          ...(v.imageUrl && isAllowedImageUrl(v.imageUrl) ? { imageUrl: v.imageUrl } : {}),
        })),
      }));

    const cleanVariants: ProductVariant[] =
      cleanVariantOptions.length > 0
        ? variants.slice(0, 30).map((v) => ({
            id: v.id.slice(0, 48),
            sku: (v.sku || '').trim().slice(0, 32),
            attributes: v.attributes,
            ...(typeof v.price === 'number' && v.price > 0 ? { price: v.price } : {}),
            ...(typeof v.compareAtPrice === 'number' && v.compareAtPrice > 0
              ? { compareAtPrice: v.compareAtPrice }
              : {}),
            stockQty: Math.max(0, Math.floor(Number(v.stockQty) || 0)),
            available: v.available !== false,
            ...(v.imageUrl && isAllowedImageUrl(v.imageUrl) ? { imageUrl: v.imageUrl } : {}),
            ...(typeof v.weightGrams === 'number' && v.weightGrams > 0
              ? { weightGrams: v.weightGrams }
              : {}),
            ...(typeof v.dropLengthMm === 'number' && v.dropLengthMm > 0
              ? { dropLengthMm: v.dropLengthMm }
              : {}),
          }))
        : [];

    const cleanPackageContents = packageContents.trim().slice(0, 260);
    const cleanSizeGuideNote = sizeGuideNote.trim().slice(0, 260);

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
        widthMm: Number.isFinite(parsedWidth) && parsedWidth > 0 ? parsedWidth : 0,
        material: cleanMaterial,
        baseMetal: baseMetal.trim().slice(0, 80),
        finishType: finishType.trim().slice(0, 80),
        stoneType: stoneType.trim().slice(0, 100),
        color: color.trim().slice(0, 60),
        closureType: closureType.trim().slice(0, 80),
        countryOfOrigin: countryOfOrigin.trim().slice(0, 60),
        tag: cleanTag.slice(0, BLUEPRINT_LIMITS.productTagMax),
        featured,
        sku: sku.trim().slice(0, 40),
        image: cleanImage,
        imageAlt: imageAlt.trim().slice(0, 160),
        galleryImages: cleanGalleryUrls,
        imageMeta: combinedImageMeta,
        shortNote: cleanShort,
        description: cleanDesc,
        designInspiration: designInspiration.trim().slice(0, 400),
        stylingNotes: stylingNotes.trim().slice(0, 400),
        occasions: occasions.trim().slice(0, 180),
        careNote: cleanCare.slice(0, BLUEPRINT_LIMITS.productCareNoteMax),
        seoTitle: seoTitle.trim().slice(0, 120),
        seoDescription: seoDescription.trim().slice(0, 240),
        packageContents: cleanPackageContents,
        sizeGuideNote: cleanSizeGuideNote,
        variantOptions: cleanVariantOptions,
        variants: cleanVariants,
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
        widthMm: parsedWidth > 0 ? parsedWidth : undefined,
        material: cleanMaterial,
        baseMetal: baseMetal.trim() || undefined,
        finishType: finishType.trim() || undefined,
        stoneType: stoneType.trim() || undefined,
        color: color.trim() || undefined,
        closureType: closureType.trim() || undefined,
        countryOfOrigin: countryOfOrigin.trim() || undefined,
        tag: cleanTag || undefined,
        featured,
        sku: sku.trim() || prevProduct?.sku,
        image: cleanImage,
        imageAlt: imageAlt.trim() || undefined,
        galleryImages: cleanGalleryUrls.length > 0 ? cleanGalleryUrls : undefined,
        imageMeta: combinedImageMeta,
        shortNote: cleanShort,
        description: cleanDesc,
        designInspiration: designInspiration.trim() || undefined,
        stylingNotes: stylingNotes.trim() || undefined,
        occasions: occasions.trim() || undefined,
        careNote: cleanCare,
        seoTitle: seoTitle.trim() || undefined,
        seoDescription: seoDescription.trim() || undefined,
        finishes,
        variantOptions: cleanVariantOptions.length > 0 ? cleanVariantOptions : undefined,
        variants: cleanVariants.length > 0 ? cleanVariants : undefined,
        packageContents: cleanPackageContents || undefined,
        sizeGuideNote: cleanSizeGuideNote || undefined,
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
      setSuccessMsg(
        exists
          ? 'Product updated live on your storefront.'
          : 'New jhumka added live to your storefront.'
      );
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

  const attachedTypes = new Set<ProductImageType>([
    'main',
    ...galleryItems.map((g) => g.type),
  ]);
  const missingPhotoSlots = PRODUCT_IMAGE_TYPES.filter((t) => !attachedTypes.has(t));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl text-[#141311]">
            Manage Products, Photos &amp; Completeness
          </h3>
          <p className="text-xs text-[#5A554E]">
            Upload labeled angles, complete specs, SEO metadata, and preview listings before publishing.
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
            Your storefront is showing the 6 built-in starter jhumkas. Click import once to save them to your database so you can freely edit specs, upload back/side/close-up photos, or add SEO fields.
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
        <form
          onSubmit={handleSave}
          className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 sm:p-5 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#DDD8CF] pb-3">
            <h4 className="font-serif text-lg text-[#141311]">
              {editingId ? 'Edit Jhumka Listing' : 'New Jhumka Listing'}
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

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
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
                SKU Code
              </label>
              <input
                type="text"
                maxLength={40}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="BC-MK-001"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                MRP (optional ₹)
              </label>
              <input
                type="number"
                min={0}
                max={500000}
                value={compareAtPrice}
                onChange={(e) => setCompareAtPrice(e.target.value)}
                placeholder="Only if genuine"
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
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[#141311]">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="accent-[#8A6D3B]"
              />
              Mark as Featured / Signature piece
            </label>
            <div className="flex items-center gap-2">
              <span className="text-[#5A554E]">Tag:</span>
              <input
                type="text"
                maxLength={32}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Best Seller, Limited Run…"
                className="px-2.5 py-1 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
          </div>

          {/* Photography & Image View Type Tagging */}
          <div className="pt-4 border-t border-[#DDD8CF] space-y-3">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium">
              Photography &amp; Angle Labels
            </p>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-[#141311]">
                  Primary Photo (Studio Front)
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
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#DDD8CF] bg-[#FFFFFF] text-[11px] font-medium text-[#141311] hover:bg-[#EFEDE7] disabled:opacity-60"
                >
                  <Upload className="w-3 h-3" aria-hidden="true" />
                  {uploadingMain ? 'Uploading…' : 'Upload Main'}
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

            {/* Extra Gallery with Type Assignment */}
            <input
              ref={galleryFileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleGalleryImageUpload(e.target.files?.[0])}
            />
            {missingPhotoSlots.length > 0 && (
              <div className="bg-[#F8F6F1] border border-dashed border-[#DDD8CF] p-3 space-y-2">
                <p className="text-[11px] text-[#5A554E]">
                  Recommended shots not yet uploaded — click any slot to upload real photography:
                </p>
                <div className="flex flex-wrap gap-2">
                  {missingPhotoSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      disabled={uploadingGallery || galleryItems.length >= 6}
                      onClick={() => triggerSlotUpload(slot)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#DDD8CF] bg-[#FFFFFF] text-[11px] text-[#141311] hover:border-[#8A6D3B] disabled:opacity-45"
                    >
                      <Upload className="w-3 h-3 text-[#8A6D3B]" aria-hidden="true" />
                      {IMAGE_TYPE_LABELS[slot]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={400}
                value={galleryUrlDraft}
                onChange={(e) => setGalleryUrlDraft(e.target.value)}
                placeholder="Or paste https:// image URL"
                className="flex-1 px-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
              <select
                aria-label="Gallery image type"
                value={galleryTypeDraft}
                onChange={(e) => setGalleryTypeDraft(e.target.value as ProductImageType)}
                className="px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              >
                {PRODUCT_IMAGE_TYPES.filter((t) => t !== 'main').map((t) => (
                  <option key={t} value={t}>
                    {IMAGE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddGalleryUrl}
                className="px-3 py-1.5 border border-[#DDD8CF] bg-[#FFFFFF] text-xs text-[#141311] hover:bg-[#EFEDE7]"
              >
                Add
              </button>
            </div>

            {galleryItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {galleryItems.map((item, idx) => (
                  <div
                    key={`${item.url}-${idx}`}
                    className="flex items-center gap-2.5 p-2 border border-[#DDD8CF] bg-[#F8F6F1]"
                  >
                    <img
                      src={item.url}
                      alt={IMAGE_TYPE_LABELS[item.type]}
                      className="w-10 h-12 object-cover border border-[#DDD8CF] shrink-0"
                    />
                    <select
                      aria-label={`Assign angle for gallery photo ${idx + 1}`}
                      value={item.type}
                      onChange={(e) => {
                        const nextType = e.target.value as ProductImageType;
                        setGalleryItems((prev) =>
                          prev.map((g, i) => (i === idx ? { ...g, type: nextType } : g))
                        );
                      }}
                      className="flex-1 min-w-0 px-2 py-1 bg-[#FFFFFF] border border-[#DDD8CF] text-[11px] text-[#141311]"
                    >
                      {PRODUCT_IMAGE_TYPES.filter((t) => t !== 'main').map((t) => (
                        <option key={t} value={t}>
                          {IMAGE_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`Remove gallery image ${idx + 1}`}
                      onClick={() =>
                        setGalleryItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1 text-[#767067] hover:text-[#8C2D2D]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Structured Specifications */}
          <div className="pt-4 border-t border-[#DDD8CF] space-y-3">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium">
              Verified Specifications (leave blank if unverified)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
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
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Drop Length (mm)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={300}
                  value={dropLengthMm}
                  onChange={(e) => setDropLengthMm(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Width (mm)
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={widthMm}
                  onChange={(e) => setWidthMm(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Base Metal
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={baseMetal}
                  onChange={(e) => setBaseMetal(e.target.value)}
                  placeholder="Brass / Alloy"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Finish / Plating
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={finishType}
                  onChange={(e) => setFinishType(e.target.value)}
                  placeholder="Antique gold matte"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Stone Type
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={stoneType}
                  onChange={(e) => setStoneType(e.target.value)}
                  placeholder="Polki kundan, pearls"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Colour Tone
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="Antique Gold / Blush"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Closure / Backing
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={closureType}
                  onChange={(e) => setClosureType(e.target.value)}
                  placeholder="Push-back post"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Country of Origin
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={countryOfOrigin}
                  onChange={(e) => setCountryOfOrigin(e.target.value)}
                  placeholder="India"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Material Summary
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  placeholder="Gold-plated brass, kundan stones"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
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
          </div>

          {/* Copy & Storytelling */}
          <div className="pt-4 border-t border-[#DDD8CF] space-y-3">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium">
              Copy &amp; Storytelling
            </p>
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
                placeholder="Describe craftsmanship, comfort, and silhouette…"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Design Inspiration (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={designInspiration}
                  onChange={(e) => setDesignInspiration(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Styling Suggestions (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={stylingNotes}
                  onChange={(e) => setStylingNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Occasion Suitability (optional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={occasions}
                  onChange={(e) => setOccasions(e.target.value)}
                  placeholder="Weddings, Sangeet, Festive Wear"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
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
            </div>
          </div>

          {/* Finishes */}
          <div className="pt-4 border-t border-[#DDD8CF] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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

          {/* SEO & Accessibility Metadata */}
          <div className="pt-4 border-t border-[#DDD8CF] space-y-3">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium">
              SEO &amp; Image Alt Text
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  SEO Title (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  placeholder="Maharani Polki Kundan Jhumka | Bawa & Co."
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1">
                  Primary Image Alt Text
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={imageAlt}
                  onChange={(e) => setImageAlt(e.target.value)}
                  placeholder="Antique gold polki kundan bridal jhumka"
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                SEO Meta Description (optional)
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Concise search snippet (under 160 chars recommended)…"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
              />
            </div>
          </div>

          {/* Package Contents & Size Guide Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#DDD8CF] pt-5">
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Package Contents (optional)
              </label>
              <input
                type="text"
                maxLength={260}
                value={packageContents}
                onChange={(e) => setPackageContents(e.target.value)}
                placeholder="e.g., 1 pair of jhumkas, suede storage pouch, care card"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141311] mb-1">
                Size Guide Fit Note (optional)
              </label>
              <input
                type="text"
                maxLength={260}
                value={sizeGuideNote}
                onChange={(e) => setSizeGuideNote(e.target.value)}
                placeholder="e.g., Lightweight hollow bell suitable for 6+ hour wear"
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
          </div>

          {/* Flexible Product Variants Editor */}
          <VariantOptionsEditor
            optionGroups={variantOptions}
            variants={variants}
            baseSku={sku || 'BC'}
            basePrice={Number(price) || 0}
            availableImages={Array.from(
              new Set([image, ...galleryItems.map((g) => g.url)].filter(Boolean))
            )}
            onChangeGroups={setVariantOptions}
            onChangeVariants={setVariants}
          />

          <div className="flex flex-wrap items-center gap-3 pt-2">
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
          {products.map((product) => {
            const comp = computeProductCompleteness(product);
            const badges: { label: string; ok: boolean }[] = [
              { label: 'Images', ok: comp.images },
              { label: 'Copy', ok: comp.description },
              { label: 'Specs', ok: comp.specs },
              { label: 'Pricing', ok: comp.pricing },
              { label: 'SEO', ok: comp.seo },
            ];
            return (
              <div
                key={product.id}
                className="py-4 first:pt-0 space-y-2.5"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-16 shrink-0 bg-[#EFEDE7] overflow-hidden border border-[#DDD8CF]">
                    <ResilientImage
                      src={product.image}
                      alt={product.name}
                      loading="lazy"
                      decoding="async"
                      fallbackLabel={product.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-serif text-base text-[#141311] leading-snug truncate">
                      {product.name}
                      {product.featured && (
                        <span className="ml-2 text-[10px] font-sans uppercase tracking-[0.1em] text-[#8A6D3B]">
                          Featured
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#5A554E] truncate tabular-nums">
                      {product.sku ? `${product.sku} · ` : ''}
                      {product.category} · {formatINR(product.price)}
                      {product.compareAtPrice && product.compareAtPrice > product.price
                        ? ` (MRP ${formatINR(product.compareAtPrice)})`
                        : ''}{' '}
                      · {product.stockQty ?? 10} in stock
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
                      <span
                        className={`text-[10px] font-medium tabular-nums ${
                          comp.percent === 100 ? 'text-[#2B5D3A]' : 'text-[#8A6D3B]'
                        }`}
                      >
                        {comp.percent}% complete
                      </span>
                      {badges.map((b) => (
                        <span
                          key={b.label}
                          className={`inline-flex items-center gap-1 text-[10px] ${
                            b.ok ? 'text-[#2B5D3A]' : 'text-[#767067]'
                          }`}
                        >
                          {b.ok ? (
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="w-3 h-3 text-[#8A6D3B]" aria-hidden="true" />
                          )}
                          {b.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onPreviewProduct && (
                      <button
                        type="button"
                        aria-label={`Preview ${product.name}`}
                        title="Preview storefront page"
                        onClick={() => onPreviewProduct(product)}
                        className="p-2 text-[#5A554E] hover:text-[#141311] hover:bg-[#EFEDE7] transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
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
                {comp.missingItems.length > 0 && (
                  <p className="text-[11px] text-[#5A554E] pl-[70px] leading-snug">
                    Missing: {comp.missingItems.join(' · ')}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
