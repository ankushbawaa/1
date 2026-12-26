import { Product, ProductCategory, StoreSettings } from '../types';

export const BOUTIQUE_LOGO_SRC = '/assets/aistudio/3BD1B6D5-6CDF-4594-BE3A-1ABF14D81730_4ba87fa7.jpg';
export const BOUTIQUE_BG_SRC = '/assets/aistudio/boutique_bg.jpg';
export const EDITORIAL_HERO_SRC = '/src/assets/images/editorial_hero_jhumka_1797998124008.jpg';
export const EDITORIAL_ATELIER_SRC = '/src/assets/images/editorial_atelier_craft_1797998123815.jpg';
export const PACKAGING_BOX_SRC = '/src/assets/images/packaging_keepsake_box_1797998624902.jpg';
export const INSTAGRAM_URL = 'https://www.instagram.com/bawaandco/';
export const LINKEDIN_URL = 'https://www.linkedin.com/company/bawa-and-co/';

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  merchantName: 'Bawa & Co.',
  heroKicker: 'Bawa & Co. · Maison Aurelle',
  heroTitle: 'Jewellery that carries a story.',
  heroSubtitle:
    'Discover handcrafted Indian jhumkas inspired by heritage, artistry and modern elegance.',
  announcementText: 'Complimentary insured Pan-India delivery on orders above ₹1,000',
  paymentLinkUrl: '',
  contactPhone: '+91 7696667410',
};

export interface CuratedCollectionItem {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  filterCategory: ProductCategory;
  searchKeyword?: string;
}

export const CURATED_COLLECTIONS: CuratedCollectionItem[] = [
  {
    id: 'col-polki',
    title: 'Polki Kundan',
    subtitle: 'Bridal heirloom domes & uncut stones',
    image: '/src/assets/images/jhumka_kundan_bridal_1797991238472.jpg',
    filterCategory: 'Bridal Kundan',
  },
  {
    id: 'col-temple',
    title: 'Antique Temple Gold',
    subtitle: 'Sculpted brass & ghungroo rims',
    image: '/src/assets/images/jhumka_antique_temple_1797991238783.jpg',
    filterCategory: 'Antique Gold',
  },
  {
    id: 'col-meenakari',
    title: 'Rose Meenakari',
    subtitle: 'Hand-painted Jaipur blush enamel',
    image: '/src/assets/images/jhumka_meenakari_rose_1797991239186.jpg',
    filterCategory: 'Meenakari',
  },
  {
    id: 'col-pearls',
    title: 'Pearl Drops',
    subtitle: 'Crescent silhouettes & seed pearl fringe',
    image: '/src/assets/images/jhumka_pearl_chandbali_1797991240683.jpg',
    filterCategory: 'Pearl Drop',
  },
  {
    id: 'col-everyday',
    title: 'Everyday Elegance',
    subtitle: 'Featherlight oxidized & festive pairs',
    image: '/src/assets/images/jhumka_oxidized_silver_1797991239733.jpg',
    filterCategory: 'Oxidized Silver',
  },
  {
    id: 'col-signature',
    title: 'Signature Collection',
    subtitle: 'House icons crafted in small batches',
    image: '/src/assets/images/jhumka_emerald_nizam_1797991239436.jpg',
    filterCategory: 'All',
  },
];

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const withCountry = digits.length === 10 ? `91${digits}` : digits || '917696667410';
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

export const CATEGORIES: ProductCategory[] = [
  'All',
  'Bridal Kundan',
  'Antique Gold',
  'Pearl Drop',
  'Meenakari',
  'Oxidized Silver',
];

export interface LookbookEntry {
  id: string;
  image: string;
  title: string;
  subtitle: string;
  productId: string;
}

export const LOOKBOOK_ENTRIES: LookbookEntry[] = [
  {
    id: 'look-maharani',
    image: '/src/assets/images/model_kundan_onear_1797998623711.jpg',
    title: 'Morning Vows',
    subtitle: 'Maharani Polki Kundan · 64mm drop',
    productId: 'maharani-kundan',
  },
  {
    id: 'look-devika',
    image: '/src/assets/images/model_temple_onear_1797998623122.jpg',
    title: 'Temple Gold Study',
    subtitle: 'Devika Lotus Jhumka · 52mm drop',
    productId: 'devika-temple-gold',
  },
  {
    id: 'look-emerald',
    image: '/src/assets/images/model_emerald_nizam_1797998643257.jpg',
    title: 'Evening Velvet',
    subtitle: 'Nizam Emerald Drop · 66mm drop',
    productId: 'nizam-emerald-drop',
  },
  {
    id: 'look-aurelle',
    image: '/src/assets/images/model_pearl_chandbali_1797998640512.jpg',
    title: 'Champagne Pearls',
    subtitle: 'Aurelle Chandbali · 60mm drop',
    productId: 'aurelle-pearl-chandbali',
  },
];

export const PRODUCTS: Product[] = [
  {
    id: 'maharani-kundan',
    name: 'Maharani Polki Kundan Jhumka',
    category: 'Bridal Kundan',
    price: 3450,
    stockQty: 8,
    weightGrams: 32,
    dropLengthMm: 64,
    material: 'Gold-plated brass, uncut polki kundan, freshwater pearls',
    tag: 'Signature',
    image: '/src/assets/images/jhumka_kundan_bridal_1797991238472.jpg',
    galleryImages: [
      '/src/assets/images/model_kundan_onear_1797998623711.jpg',
      PACKAGING_BOX_SRC,
    ],
    shortNote: 'Hand-set polki stones with three-tier pearl tassels',
    description:
      'Designed for wedding celebrations and grand soirées, each dome is hand-carved with floral filigree and edged with individually wired freshwater pearl drops that catch light with every turn.',
    careNote: 'Store flat in the provided suede pouch away from perfume and moisture.',
    finishes: [
      { label: 'Antique Gold', swatchHex: '#B68F40' },
      { label: 'Warm Matte Gold', swatchHex: '#9C7A3C' },
    ],
    sku: 'BC-MK-001',
    tryOnEnabled: true,
    tryOnImage: '/tryon/maharani-kundan.png',
    tryOnWidthMm: 24,
    tryOnAnchorX: 0.493,
    tryOnAnchorY: 0.145,
    tryOnScale: 1.0,
    tryOnRotationDeg: 0,
  },
  {
    id: 'devika-temple-gold',
    name: 'Devika Lotus Temple Jhumka',
    category: 'Antique Gold',
    price: 2650,
    compareAtPrice: 3200,
    stockQty: 12,
    weightGrams: 26,
    dropLengthMm: 52,
    material: 'Antique matte gold finish over brass, ruby cabochon',
    tag: 'Best Seller',
    image: '/src/assets/images/jhumka_antique_temple_1797991238783.jpg',
    galleryImages: [
      '/src/assets/images/model_temple_onear_1797998623122.jpg',
      PACKAGING_BOX_SRC,
    ],
    shortNote: 'Sculpted lotus motif with deep ruby stud and ghungroo rim',
    description:
      'Inspired by classic temple goldsmithing, the Devika pair pairs a rich sculpted lotus bell with soft-spoken brass ghungroos and a bezel-set ruby glass cabochon stud.',
    careNote: 'Wipe gently with a dry microfiber cloth after wearing.',
    finishes: [
      { label: 'Deep Antique Gold', swatchHex: '#9F742C' },
      { label: 'Burnished Rose Gold', swatchHex: '#B78472' },
    ],
    sku: 'BC-DT-002',
    tryOnEnabled: true,
    tryOnImage: '/tryon/devika-temple-gold.png',
    tryOnWidthMm: 30,
    tryOnAnchorX: 0.494,
    tryOnAnchorY: 0.175,
    tryOnScale: 0.96,
    tryOnRotationDeg: 0,
  },
  {
    id: 'aurelle-pearl-chandbali',
    name: 'Aurelle Pearl Chandbali Jhumka',
    category: 'Pearl Drop',
    price: 2890,
    stockQty: 6,
    weightGrams: 22,
    dropLengthMm: 60,
    material: 'Champagne gold tone, zircon pavé, seed pearl cluster',
    image: '/src/assets/images/jhumka_pearl_chandbali_1797991240683.jpg',
    galleryImages: [
      '/src/assets/images/model_pearl_chandbali_1797998640512.jpg',
      PACKAGING_BOX_SRC,
    ],
    shortNote: 'Crescent moon arch crowned above dense ivory pearl clusters',
    description:
      'Graceful and surprisingly featherlight for extended wear, this crescent chandbali suspends a micro-pavé dome finished with hand-bunched champagne seed pearls.',
    careNote: 'Avoid direct water contact to preserve pearl luster.',
    finishes: [
      { label: 'Champagne Gold', swatchHex: '#C8AE74' },
      { label: 'Ivory Rhodium', swatchHex: '#D1CCC4' },
    ],
    sku: 'BC-AP-003',
    tryOnEnabled: true,
    tryOnImage: '/tryon/aurelle-pearl-chandbali.png',
    tryOnWidthMm: 25,
    tryOnAnchorX: 0.497,
    tryOnAnchorY: 0.095,
    tryOnScale: 1.0,
    tryOnRotationDeg: 0,
  },
  {
    id: 'jaipur-rose-meenakari',
    name: 'Jaipur Rose Meenakari Jhumka',
    category: 'Meenakari',
    price: 2250,
    compareAtPrice: 2850,
    stockQty: 3,
    weightGrams: 19,
    dropLengthMm: 48,
    material: 'Hand-enameled blush meenakari, antique brass, pearl fringe',
    tag: 'Limited Run',
    image: '/src/assets/images/jhumka_meenakari_rose_1797991239186.jpg',
    galleryImages: [
      '/src/assets/images/model_meenakari_rose_1797998661420.jpg',
      PACKAGING_BOX_SRC,
    ],
    shortNote: 'Hand-painted blush floral enamel echoing Maison Aurelle',
    description:
      'Painted in delicate blush rose, sage leaf, and ivory enamel by Jaipur artisans, these everyday-to-festive jhumkas balance heirloom warmth with effortless comfort.',
    careNote: 'Keep wrapped separately to protect the hand-fired enamel surface.',
    finishes: [
      { label: 'Blush Rose Enamel', swatchHex: '#DCA5A7' },
      { label: 'Ivory Gold Enamel', swatchHex: '#DFD2BE' },
    ],
    sku: 'BC-JR-004',
    tryOnEnabled: true,
    tryOnImage: '/tryon/jaipur-rose-meenakari.png',
    tryOnWidthMm: 24,
    tryOnAnchorX: 0.496,
    tryOnAnchorY: 0.15,
    tryOnScale: 0.92,
    tryOnRotationDeg: 0,
  },
  {
    id: 'kolhapur-oxidized-silver',
    name: 'Kolhapur Heritage Silver Jhumka',
    category: 'Oxidized Silver',
    price: 1650,
    compareAtPrice: 2100,
    stockQty: 14,
    weightGrams: 18,
    dropLengthMm: 46,
    material: 'Oxidized sterling-finish alloy, garnet accent bead',
    image: '/src/assets/images/jhumka_oxidized_silver_1797991239733.jpg',
    galleryImages: [
      '/src/assets/images/model_oxidized_silver_1797998662773.jpg',
      PACKAGING_BOX_SRC,
    ],
    shortNote: 'Scalloped dome carving with hammered silver bead chime',
    description:
      'Finished with a soft heirloom patina, these versatile oxidized jhumkas pair effortlessly with handloom cottons, linen sarees, and evening Indo-western silhouettes.',
    careNote: 'Store inside an airtight zip bag to preserve the dark patina.',
    finishes: [
      { label: 'Vintage Oxidized', swatchHex: '#6E6B68' },
      { label: 'Bright Antique Silver', swatchHex: '#A6A3A0' },
    ],
    sku: 'BC-KO-005',
    tryOnEnabled: true,
    tryOnImage: '/tryon/kolhapur-oxidized-silver.png',
    tryOnWidthMm: 29,
    tryOnAnchorX: 0.492,
    tryOnAnchorY: 0.195,
    tryOnScale: 0.92,
    tryOnRotationDeg: 0,
  },
  {
    id: 'nizam-emerald-drop',
    name: 'Nizam Emerald Drop Jhumka',
    category: 'Bridal Kundan',
    price: 3850,
    stockQty: 5,
    weightGrams: 30,
    dropLengthMm: 66,
    material: 'Antique gold plating, faceted emerald glass, onyx & pearls',
    image: '/src/assets/images/jhumka_emerald_nizam_1797991239436.jpg',
    galleryImages: [
      '/src/assets/images/model_emerald_nizam_1797998643257.jpg',
      PACKAGING_BOX_SRC,
    ],
    shortNote: 'Deep emerald teardrop stud over carved gold dome & bead fringe',
    description:
      'A royal Hyderabadi silhouette anchored by faceted emerald teardrop studs and layered with alternating ivory pearls and glossy green onyx beads.',
    careNote: 'Clean metal edges with a soft dry brush; avoid harsh chemicals.',
    finishes: [
      { label: 'Emerald & Gold', swatchHex: '#1F6A4A' },
      { label: 'Ruby & Gold', swatchHex: '#8E2938' },
    ],
    sku: 'BC-NE-006',
    tryOnEnabled: true,
    tryOnImage: '/tryon/nizam-emerald-drop.png',
    tryOnWidthMm: 30,
    tryOnAnchorX: 0.501,
    tryOnAnchorY: 0.175,
    tryOnScale: 1.0,
    tryOnRotationDeg: 0,
  },
];
