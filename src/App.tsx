import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  ArrowRight,
  BadgeCheck,
  Heart,
  Instagram,
  Linkedin,
  Mail,
  Menu,
  MessageCircle,
  Search,
  Star,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth, db, googleProvider } from './lib/firebase';
import { updatePageSeo, updateProductSeo } from './lib/seo';
import {
  BOUTIQUE_BG_SRC,
  BOUTIQUE_LOGO_SRC,
  CATEGORIES,
  CURATED_COLLECTIONS,
  DEFAULT_STORE_SETTINGS,
  EDITORIAL_ATELIER_SRC,
  EDITORIAL_HERO_SRC,
  INSTAGRAM_URL,
  LINKEDIN_URL,
  LOOKBOOK_ENTRIES,
  PRODUCTS as STARTER_PRODUCTS,
  buildWhatsAppUrl,
} from './data/products';
import {
  CartItem,
  PolicyTab,
  Product,
  ProductCategory,
  StoreSettings,
  formatINR,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ResilientImage } from './components/ResilientImage';
import { ProductDetailModal, VariantAddPayload } from './components/ProductDetailModal';
import { ProductGridCard } from './components/ProductGridCard';
import { CartDrawer } from './components/CartDrawer';
import { TrustConversionStrip } from './components/TrustConversionStrip';
import { PaymentMethodsBanner } from './components/PaymentMethodsBanner';
import { getCartItemKey } from './lib/variants';
import { sendWelcomeEmailOnce } from './lib/emailAutomation';
import {
  FrontPageReviewsSummary,
  ReviewsSection,
} from './components/ReviewsSection';
import type { AdminDrawerTab } from './components/OrdersAdminDrawer';
import { NavDrawer, NavPageRoute } from './components/NavDrawer';
import { ScrollReveal } from './components/ScrollReveal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { AmazonHomeSections } from './components/AmazonHomeSections';

const VirtualTryOnStudio = lazy(() =>
  import('./components/VirtualTryOnStudio').then((m) => ({ default: m.VirtualTryOnStudio }))
);
const OrderBookingSection = lazy(() =>
  import('./components/OrderBookingSection').then((m) => ({ default: m.OrderBookingSection }))
);
const BestSellersPage = lazy(() =>
  import('./components/BestSellersPage').then((m) => ({ default: m.BestSellersPage }))
);
const SalePage = lazy(() =>
  import('./components/SalePage').then((m) => ({ default: m.SalePage }))
);
const TrackOrderPage = lazy(() =>
  import('./components/TrackOrderPage').then((m) => ({ default: m.TrackOrderPage }))
);
const AboutUsPage = lazy(() =>
  import('./components/AboutUsPage').then((m) => ({ default: m.AboutUsPage }))
);
const PoliciesPage = lazy(() =>
  import('./components/PoliciesPage').then((m) => ({ default: m.PoliciesPage }))
);
const FeedbackPage = lazy(() =>
  import('./components/FeedbackPage').then((m) => ({ default: m.FeedbackPage }))
);
const UnsubscribePage = lazy(() =>
  import('./components/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage }))
);
const OrdersAdminDrawer = lazy(() =>
  import('./components/OrdersAdminDrawer').then((m) => ({ default: m.OrdersAdminDrawer }))
);

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'weight-asc' | 'sale-first';

const CART_STORAGE_KEY = 'bawa_cart_v1';
const WISHLIST_STORAGE_KEY = 'bawa_wishlist_v1';
const RECENT_STORAGE_KEY = 'bawa_recent_v1';
const VALID_POLICY_TABS: PolicyTab[] = ['shipping', 'returns', 'care', 'faqs', 'privacy', 'terms'];

function loadStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function resolvePageFromHash(hash: string): NavPageRoute {
  const clean = hash.replace(/^#/, '').toLowerCase();
  if (clean.startsWith('policies')) return 'policies';
  if (clean.startsWith('feedback')) return 'feedback';
  if (clean.startsWith('unsubscribe')) return 'unsubscribe';
  if (clean.startsWith('product/')) return 'home';
  switch (clean) {
    case 'bestsellers':
      return 'bestsellers';
    case 'sale':
      return 'sale';
    case 'track-order':
      return 'track-order';
    case 'about':
      return 'about';
    case 'order':
      return 'order';
    default:
      return 'home';
  }
}

function resolvePolicyTabFromHash(hash: string): PolicyTab {
  const clean = hash.replace(/^#/, '').toLowerCase();
  if (clean.startsWith('policies/')) {
    const tab = clean.slice('policies/'.length) as PolicyTab;
    if (VALID_POLICY_TABS.includes(tab)) return tab;
  }
  return 'shipping';
}

function resolveProductIdFromHash(hash: string): string | null {
  const clean = hash.replace(/^#/, '');
  if (clean.toLowerCase().startsWith('product/')) {
    const rawId = clean.slice('product/'.length).split('?')[0] || '';
    return decodeURIComponent(rawId).trim() || null;
  }
  return null;
}

function resolveReviewDeepLinkFromHash(hash: string): {
  reviewOrder?: string;
  reviewName?: string;
} | null {
  const clean = hash.replace(/^#/, '');
  const qIdx = clean.indexOf('?');
  if (qIdx === -1) return null;
  try {
    const params = new URLSearchParams(clean.slice(qIdx + 1));
    const reviewOrder = params.get('reviewOrder')?.trim().toUpperCase() || '';
    const reviewName = params.get('name')?.trim() || '';
    if (!reviewOrder && !reviewName) return null;
    return {
      reviewOrder: reviewOrder || undefined,
      reviewName: reviewName || undefined,
    };
  } catch {
    return null;
  }
}

function Storefront() {
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);

  const [products, setProducts] = useState<Product[]>(STARTER_PRODUCTS);
  const [hasCloudProducts, setHasCloudProducts] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<ProductCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [reviewDeepLink, setReviewDeepLink] = useState<{
    reviewOrder?: string;
    reviewName?: string;
  } | null>(null);
  const [tryOnProduct, setTryOnProduct] = useState<Product | null>(null);
  const [activeFinishes, setActiveFinishes] = useState<Record<string, string>>(() =>
    Object.fromEntries(STARTER_PRODUCTS.map((p) => [p.id, p.finishes[0].label]))
  );

  const [cartItems, setCartItems] = useState<CartItem[]>(() =>
    loadStoredJson<CartItem[]>(CART_STORAGE_KEY, [])
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    loadStoredJson<string[]>(WISHLIST_STORAGE_KEY, [])
  );
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() =>
    loadStoredJson<string[]>(RECENT_STORAGE_KEY, [])
  );
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [ordersTab, setOrdersTab] = useState<AdminDrawerTab>('orders');
  const [toastMsg, setToastMsg] = useState('');

  const [quickBookProductId, setQuickBookProductId] = useState<string | null>(null);
  const [quickBookFinish, setQuickBookFinish] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<NavPageRoute>(() =>
    typeof window !== 'undefined' ? resolvePageFromHash(window.location.hash) : 'home'
  );
  const [policyTab, setPolicyTab] = useState<PolicyTab>(() =>
    typeof window !== 'undefined' ? resolvePolicyTabFromHash(window.location.hash) : 'shipping'
  );
  const [scrollProgress, setScrollProgress] = useState(0);
  const [reviewsSummary, setReviewsSummary] = useState<FrontPageReviewsSummary>({
    totalCount: 0,
    averageRating: 0,
    verifiedCount: 0,
    highlights: [],
    allReviews: [],
    loading: true,
  });
  const [showAllReviews, setShowAllReviews] = useState(false);

  // Footer newsletter state (with explicit consent)
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterConsent, setNewsletterConsent] = useState(false);
  const [newsletterStatus, setNewsletterStatus] = useState<'idle' | 'saving' | 'ok' | 'err'>('idle');
  const [newsletterMsg, setNewsletterMsg] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [wishlistIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentlyViewedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [recentlyViewedIds]);

  useEffect(() => {
    if (selectedProduct) {
      setRecentlyViewedIds((prev) =>
        [selectedProduct.id, ...prev.filter((id) => id !== selectedProduct.id)].slice(0, 8)
      );
      updateProductSeo(selectedProduct);
      return;
    }
    const pageMeta: Record<NavPageRoute, { title: string; description: string; path: string; breadcrumb?: string }> = {
      home: {
        title: 'Bawa & Co. — Maison Aurelle | Handcrafted Indian Jhumkas',
        description:
          'Discover handcrafted Indian jhumkas inspired by heritage, artistry and modern elegance. Polki kundan, antique temple gold, rose meenakari & pearl drops.',
        path: '',
      },
      bestsellers: {
        title: 'Signature Best Sellers | Bawa & Co. — Maison Aurelle',
        description:
          'Explore signature handcrafted Indian jhumkas loved for weddings, festivities, and heirloom gifting.',
        path: '#bestsellers',
        breadcrumb: 'Best Sellers',
      },
      sale: {
        title: 'The Sale & Value Edit | Bawa & Co. — Maison Aurelle',
        description:
          'Limited-run finishes and direct atelier savings on handcrafted Indian jhumkas.',
        path: '#sale',
        breadcrumb: 'Sale Edit',
      },
      about: {
        title: 'Our Mission, Heritage & Values | Bawa & Co. — Maison Aurelle',
        description:
          'Discover the heritage of Bawa & Co. — Maison Aurelle: late-1990s family craft roots, Hoshiarpur HQ, Gujarat artisan workshops, our mission, vision, and leadership.',
        path: '#about',
        breadcrumb: 'About Us',
      },
      'track-order': {
        title: 'Track Your Order | Bawa & Co. — Maison Aurelle',
        description: 'Follow your Bawa & Co. order status by Order ID or courier AWB number.',
        path: '#track-order',
        breadcrumb: 'Track Order',
      },
      order: {
        title: 'Checkout & Order Booking | Bawa & Co. — Maison Aurelle',
        description: 'Complete your Bawa & Co. jhumka order with Razorpay or Cash on Delivery.',
        path: '#order',
        breadcrumb: 'Checkout',
      },
      policies: {
        title: 'Client Care, FAQs & Policies | Bawa & Co. — Maison Aurelle',
        description: 'Shipping, returns, jewellery care, FAQs, privacy policy, and terms for Bawa & Co.',
        path: `#policies/${policyTab}`,
        breadcrumb: 'Policies & FAQs',
      },
      feedback: {
        title: 'Share Your Experience | Bawa & Co. — Maison Aurelle',
        description: 'Share post-delivery feedback with Bawa & Co.',
        path: '#feedback',
        breadcrumb: 'Feedback',
      },
      unsubscribe: {
        title: 'Communication Preferences | Bawa & Co. — Maison Aurelle',
        description: 'Manage your promotional communication preferences with Bawa & Co.',
        path: '#unsubscribe',
        breadcrumb: 'Preferences',
      },
    };
    const meta = pageMeta[activePage];
    updatePageSeo({
      title: meta.title,
      description: meta.description,
      path: meta.path,
      breadcrumbName: meta.breadcrumb,
    });
  }, [activePage, policyTab, selectedProduct]);

  useEffect(() => {
    const syncFromHash = () => {
      const h = window.location.hash;
      const productId = resolveProductIdFromHash(h);
      const deepLink = resolveReviewDeepLinkFromHash(h);
      if (productId) {
        const match = products.find((p) => p.id === productId);
        if (match) {
          setSelectedProduct(match);
          setReviewDeepLink(deepLink);
        }
      } else {
        setReviewDeepLink(null);
      }
      if (h.toLowerCase().startsWith('#policies')) {
        setPolicyTab(resolvePolicyTabFromHash(h));
      }
      setActivePage(resolvePageFromHash(h));
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, [products]);

  useEffect(() => {
    let rafId = 0;
    const updateProgress = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const docHeight =
          document.documentElement.scrollHeight - window.innerHeight;
        const pct = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
        setScrollProgress(pct);
      });
    };
    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', updateProgress);
      window.removeEventListener('resize', updateProgress);
    };
  }, [activePage]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser?.uid && currentUser?.email) {
        void sendWelcomeEmailOnce({
          uid: currentUser.uid,
          email: currentUser.email,
          displayName: currentUser.displayName,
        });
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const checkRazorpay = async () => {
      try {
        const res = await fetch('/api/payments/razorpay/config', {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) return;
        const data = (await res.json()) as { configured?: boolean };
        if (!cancelled) setRazorpayConfigured(Boolean(data.configured));
      } catch {
        // Backend endpoint unreachable
      }
    };
    void checkRazorpay();
    return () => {
      cancelled = true;
    };
  }, [ordersOpen, activePage]);

  useEffect(() => {
    let cancelled = false;
    const loadSettings = async () => {
      try {
        const snap = await getDoc(doc(db, 'storeSettings', 'public'));
        if (!cancelled && snap.exists()) {
          const data = snap.data() as Partial<StoreSettings>;
          setStoreSettings({
            merchantName: data.merchantName || DEFAULT_STORE_SETTINGS.merchantName,
            heroKicker: data.heroKicker ?? DEFAULT_STORE_SETTINGS.heroKicker,
            heroTitle: data.heroTitle || DEFAULT_STORE_SETTINGS.heroTitle,
            heroSubtitle: data.heroSubtitle ?? DEFAULT_STORE_SETTINGS.heroSubtitle,
            announcementText:
              data.announcementText !== undefined && data.announcementText !== ''
                ? data.announcementText
                : DEFAULT_STORE_SETTINGS.announcementText,
            paymentLinkUrl: data.paymentLinkUrl || '',
            contactPhone: data.contactPhone || DEFAULT_STORE_SETTINGS.contactPhone,
            enabledPaymentMethods: Array.isArray(data.enabledPaymentMethods)
              ? data.enabledPaymentMethods
              : [],
          });
        }
      } catch (err) {
        console.error('Could not load store settings:', err);
      }
    };
    void loadSettings();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadProducts = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'products'), limit(60)));
        if (cancelled || snap.empty) return;
        const cloudProducts: Product[] = snap.docs.map((d) => {
          const data = d.data() as Omit<Product, 'id'>;
          return {
            id: d.id,
            name: data.name,
            category: data.category,
            price: data.price,
            compareAtPrice:
              typeof data.compareAtPrice === 'number' && data.compareAtPrice > data.price
                ? data.compareAtPrice
                : undefined,
            stockQty: typeof data.stockQty === 'number' ? data.stockQty : undefined,
            hsnCode: typeof data.hsnCode === 'string' && data.hsnCode ? data.hsnCode : undefined,
            gstRate: typeof data.gstRate === 'number' ? data.gstRate : undefined,
            weightGrams: data.weightGrams,
            dropLengthMm: data.dropLengthMm,
            material: data.material,
            tag: data.tag || undefined,
            image: data.image,
            galleryImages: Array.isArray(data.galleryImages)
              ? data.galleryImages
              : undefined,
            imageMeta: Array.isArray(data.imageMeta) ? data.imageMeta : undefined,
            imageAlt: typeof data.imageAlt === 'string' && data.imageAlt ? data.imageAlt : undefined,
            shortNote: data.shortNote,
            description: data.description,
            careNote: data.careNote,
            finishes: data.finishes,
            baseMetal: typeof data.baseMetal === 'string' && data.baseMetal ? data.baseMetal : undefined,
            finishType: typeof data.finishType === 'string' && data.finishType ? data.finishType : undefined,
            stoneType: typeof data.stoneType === 'string' && data.stoneType ? data.stoneType : undefined,
            color: typeof data.color === 'string' && data.color ? data.color : undefined,
            widthMm: typeof data.widthMm === 'number' && data.widthMm > 0 ? data.widthMm : undefined,
            closureType: typeof data.closureType === 'string' && data.closureType ? data.closureType : undefined,
            countryOfOrigin:
              typeof data.countryOfOrigin === 'string' && data.countryOfOrigin
                ? data.countryOfOrigin
                : undefined,
            designInspiration:
              typeof data.designInspiration === 'string' && data.designInspiration
                ? data.designInspiration
                : undefined,
            stylingNotes:
              typeof data.stylingNotes === 'string' && data.stylingNotes
                ? data.stylingNotes
                : undefined,
            occasions: typeof data.occasions === 'string' && data.occasions ? data.occasions : undefined,
            featured: typeof data.featured === 'boolean' ? data.featured : undefined,
            seoTitle: typeof data.seoTitle === 'string' && data.seoTitle ? data.seoTitle : undefined,
            seoDescription:
              typeof data.seoDescription === 'string' && data.seoDescription
                ? data.seoDescription
                : undefined,
            sku: typeof data.sku === 'string' && data.sku ? data.sku : undefined,
            tryOnEnabled:
              typeof data.tryOnEnabled === 'boolean' ? data.tryOnEnabled : undefined,
            tryOnImage:
              typeof data.tryOnImage === 'string' && data.tryOnImage
                ? data.tryOnImage
                : undefined,
            tryOnLeftAsset:
              typeof data.tryOnLeftAsset === 'string' && data.tryOnLeftAsset
                ? data.tryOnLeftAsset
                : undefined,
            tryOnRightAsset:
              typeof data.tryOnRightAsset === 'string' && data.tryOnRightAsset
                ? data.tryOnRightAsset
                : undefined,
            tryOnModel3dUrl:
              typeof data.tryOnModel3dUrl === 'string' && data.tryOnModel3dUrl
                ? data.tryOnModel3dUrl
                : undefined,
            tryOnWidthMm:
              typeof data.tryOnWidthMm === 'number' ? data.tryOnWidthMm : undefined,
            tryOnAnchorX:
              typeof data.tryOnAnchorX === 'number' ? data.tryOnAnchorX : undefined,
            tryOnAnchorY:
              typeof data.tryOnAnchorY === 'number' ? data.tryOnAnchorY : undefined,
            tryOnScale:
              typeof data.tryOnScale === 'number' ? data.tryOnScale : undefined,
            tryOnRotationDeg:
              typeof data.tryOnRotationDeg === 'number'
                ? data.tryOnRotationDeg
                : undefined,
            variantOptions: Array.isArray(data.variantOptions)
              ? data.variantOptions
              : undefined,
            variants: Array.isArray(data.variants) ? data.variants : undefined,
            packageContents:
              typeof data.packageContents === 'string' && data.packageContents
                ? data.packageContents
                : undefined,
            sizeGuideNote:
              typeof data.sizeGuideNote === 'string' && data.sizeGuideNote
                ? data.sizeGuideNote
                : undefined,
          };
        });
        setProducts(cloudProducts);
        setHasCloudProducts(true);
        setActiveFinishes((prev) => {
          const next = { ...prev };
          cloudProducts.forEach((p) => {
            if (!next[p.id] && p.finishes[0]) next[p.id] = p.finishes[0].label;
          });
          return next;
        });
      } catch (err) {
        console.error('Could not load catalog products:', err);
      }
    };
    void loadProducts();
    return () => {
      cancelled = true;
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((curr) => (curr === msg ? '' : curr)), 2600);
  };

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const errMsg = err instanceof Error ? err.message : String(err);
      let msg = 'Sign-in could not be completed. You can continue shopping with Guest Checkout.';
      if (code === 'auth/unauthorized-domain') {
        msg = `Domain "${window.location.hostname}" is not authorized in Firebase Authentication. Please add "${window.location.hostname}" under Firebase Console → Authentication → Settings → Authorized domains. You can also place orders via Guest Checkout without signing in.`;
      } else if (code === 'auth/popup-blocked') {
        msg = 'The Google sign-in window was blocked by your browser. Please allow popups for this site, or proceed directly with Guest Checkout without signing in.';
      } else if (code === 'auth/popup-closed-by-user') {
        // User voluntarily closed popup
        return;
      } else if (code === 'auth/network-request-failed') {
        msg = 'Network connection issue during sign-in. Please check your connection or continue via Guest Checkout.';
      } else if (code === 'auth/operation-not-allowed') {
        msg = 'Google Sign-In is not enabled yet in Firebase Authentication settings. You can complete your purchase using Guest Checkout.';
      } else if (code.includes('access-denied') || errMsg.includes('403') || errMsg.includes('access_denied')) {
        msg = 'Google Sign-In was restricted. All Bawa & Co. features including cart, checkout, and order tracking are fully available via Guest Checkout without signing in.';
      }
      setAuthError(msg);
      showToast(msg);
      console.error('Google Sign-In failed:', code || err, err);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      showToast('Signed out');
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  };

  const toggleWishlist = (productId: string) => {
    setWishlistIds((prev) => {
      const exists = prev.includes(productId);
      showToast(exists ? 'Removed from saved wishlist' : 'Saved to wishlist');
      return exists ? prev.filter((id) => id !== productId) : [productId, ...prev];
    });
  };

  const wishlistedProducts = useMemo(
    () => products.filter((p) => wishlistIds.includes(p.id)),
    [products, wishlistIds]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchesCat = selectedCategory === 'All' || p.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.material.toLowerCase().includes(q) ||
        p.shortNote.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    switch (sortBy) {
      case 'price-asc':
        sorted.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        sorted.sort((a, b) => b.price - a.price);
        break;
      case 'weight-asc':
        sorted.sort((a, b) => a.weightGrams - b.weightGrams);
        break;
      case 'sale-first':
        sorted.sort((a, b) => {
          const sa = a.compareAtPrice && a.compareAtPrice > a.price ? 1 : 0;
          const sb = b.compareAtPrice && b.compareAtPrice > b.price ? 1 : 0;
          return sb - sa;
        });
        break;
      default:
        break;
    }
    return sorted;
  }, [selectedCategory, products, searchQuery, sortBy]);

  const featuredSaleHighlight = useMemo(() => {
    return (
      products.find((p) => Boolean(p.compareAtPrice && p.compareAtPrice > p.price)) ||
      products.find((p) => (p.tag || '').toLowerCase().includes('sale')) ||
      products.find((p) => (p.tag || '').toLowerCase().includes('limited')) ||
      products[3] ||
      products[0]
    );
  }, [products]);

  const bagCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newsletterEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean) || clean.length > 120) {
      setNewsletterStatus('err');
      setNewsletterMsg('Enter a valid email address.');
      return;
    }
    if (!newsletterConsent) {
      setNewsletterStatus('err');
      setNewsletterMsg('Please tick the box to confirm promotional email consent.');
      return;
    }
    const subId = `sub_${clean.replace(/[^a-z0-9]/g, '_').slice(0, 100)}`;
    setNewsletterStatus('saving');
    setNewsletterMsg('');
    try {
      await setDoc(doc(db, 'newsletterSubscribers', subId), {
        email: clean,
        consent: true,
        consentAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });
      setNewsletterStatus('ok');
      setNewsletterEmail('');
      setNewsletterConsent(false);
      setNewsletterMsg('Thank you for joining Bawa & Co. private previews.');
    } catch {
      setNewsletterStatus('err');
      setNewsletterMsg('Could not subscribe right now. Please try again.');
    }
  };

  const handleAddToBag = (
    product: Product,
    finish: string,
    quantity: number,
    variantInfo?: VariantAddPayload
  ) => {
    const unitPrice =
      typeof variantInfo?.unitPrice === 'number' && variantInfo.unitPrice > 0
        ? variantInfo.unitPrice
        : product.price;
    const itemImage = variantInfo?.image || product.image;
    const stockCap =
      typeof variantInfo?.stockQty === 'number'
        ? Math.max(1, Math.min(10, variantInfo.stockQty))
        : typeof product.stockQty === 'number'
          ? Math.max(1, Math.min(10, product.stockQty))
          : 10;
    const newItem: CartItem = {
      productId: product.id,
      productName: product.name,
      finish,
      unitPrice,
      quantity: Math.min(stockCap, quantity),
      image: itemImage,
      ...(variantInfo?.variantId ? { variantId: variantInfo.variantId } : {}),
      ...(variantInfo?.variantSku ? { variantSku: variantInfo.variantSku } : {}),
      ...(variantInfo?.variantLabel ? { variantLabel: variantInfo.variantLabel } : {}),
      ...(variantInfo?.selectedAttributes
        ? { selectedAttributes: variantInfo.selectedAttributes }
        : {}),
      ...(typeof variantInfo?.stockQty === 'number'
        ? { stockQty: variantInfo.stockQty }
        : {}),
    };
    const newKey = getCartItemKey(newItem);

    setCartItems((prev) => {
      const idx = prev.findIndex((i) => getCartItemKey(i) === newKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          unitPrice,
          image: itemImage,
          stockQty: variantInfo?.stockQty ?? next[idx].stockQty,
          quantity: Math.min(stockCap, next[idx].quantity + quantity),
        };
        return next;
      }
      return [...prev, newItem];
    });
    showToast(`Added ${product.name} to bag`);
  };

  const navigateToPage = (page: NavPageRoute) => {
    setActivePage(page);
    const nextHash = page === 'home' ? '#home' : page === 'policies' ? `#policies/${policyTab}` : `#${page}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPolicyTab = (tab: PolicyTab) => {
    setPolicyTab(tab);
    setActivePage('policies');
    const nextHash = `#policies/${tab}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openOrderPage = () => navigateToPage('order');

  const handleSelectFinish = (productId: string, finishLabel: string) => {
    setActiveFinishes((prev) => ({
      ...prev,
      [productId]: finishLabel,
    }));
  };

  const handleBookNow = (
    product: Product,
    finish: string,
    quantity: number,
    variantInfo?: VariantAddPayload
  ) => {
    handleAddToBag(product, finish, quantity, variantInfo);
    setQuickBookProductId(product.id);
    setQuickBookFinish(finish);
    setSelectedProduct(null);
    openOrderPage();
  };

  const handleUpdateQty = (itemKey: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (getCartItemKey(item) !== itemKey) return item;
          const product = products.find((p) => p.id === item.productId);
          const matchedVariant =
            item.variantId && Array.isArray(product?.variants)
              ? product?.variants.find((v) => v.id === item.variantId)
              : undefined;
          const rawStock = matchedVariant
            ? matchedVariant.stockQty
            : typeof item.stockQty === 'number'
              ? item.stockQty
              : product?.stockQty;
          const maxAllowed =
            typeof rawStock === 'number' ? Math.max(1, Math.min(10, rawStock)) : 10;
          return { ...item, quantity: Math.min(maxAllowed, item.quantity + delta) };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (itemKey: string) => {
    setCartItems((prev) => prev.filter((item) => getCartItemKey(item) !== itemKey));
  };

  const handleSaveForLater = (item: CartItem) => {
    setWishlistIds((prev) =>
      prev.includes(item.productId) ? prev : [item.productId, ...prev]
    );
    handleRemoveItem(getCartItemKey(item));
    showToast(`Saved ${item.productName} to wishlist`);
  };

  const focusCollectionSearch = () => {
    navigateToSection('collection');
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 350);
  };

  const navigateToSection = (id: string) => {
    if (id === 'book-order' || id === 'order') {
      navigateToPage('order');
      return;
    }
    if (
      id === 'bestsellers' ||
      id === 'sale' ||
      id === 'track-order' ||
      id === 'about'
    ) {
      navigateToPage(id);
      return;
    }
    if (activePage !== 'home') {
      setActivePage('home');
      window.history.pushState(null, '', id === 'top' ? '#home' : `#${id}`);
      window.setTimeout(() => {
        if (id === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          const el = document.getElementById(id);
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 60);
      return;
    }
    if (id === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const openOrdersPanel = (tab: AdminDrawerTab) => {
    setOrdersTab(tab);
    setOrdersOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F6F1] text-[#141311]">
      {storeSettings.announcementText && (
        <div className="bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.04em] text-center px-4 py-2">
          {storeSettings.announcementText}
        </div>
      )}

      {/* Two-Tier Amazon-Inspired Luxury Header */}
      <header className="sticky top-0 z-40 bg-[#F8F6F1] border-b border-[#DDD8CF]">
        {/* Tier 1: Logo, Search, User/Wishlist/Bag/Menu */}
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-8 lg:px-12 flex items-center justify-between gap-4 sm:gap-6">
          <button
            type="button"
            onClick={() => navigateToPage('home')}
            className="flex flex-col items-start shrink-0 leading-none"
          >
            <span className="font-serif text-[21px] sm:text-[23px] tracking-[0.05em] text-[#141311] whitespace-nowrap">
              Bawa &amp; Co.
            </span>
            <span className="text-[9px] uppercase tracking-[0.22em] text-[#8A6D3B] mt-0.5 hidden sm:block">
              Maison Aurelle
            </span>
          </button>

          {/* Prominent Central Search Bar */}
          <div className="flex-1 max-w-xl mx-2 sm:mx-6">
            <div className="relative flex items-center">
              <Search className="absolute left-3.5 w-4 h-4 text-[#767067]" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activePage !== 'home') navigateToPage('home');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    navigateToSection('collection');
                  }
                }}
                placeholder="Search jhumkas, polki kundan, temple collection, meenakari..."
                aria-label="Search Bawa & Co. jhumka catalogue"
                className="w-full h-10 pl-10 pr-24 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] placeholder:text-[#767067] focus:border-[#8A6D3B] focus:outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => navigateToSection('collection')}
                className="absolute right-1 px-3 h-8 bg-[#141311] text-[#F8F6F1] text-[10px] uppercase tracking-[0.1em] font-medium hover:bg-[#8A6D3B] transition-colors"
              >
                Search
              </button>
            </div>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              aria-label="Track orders"
              onClick={() => navigateToPage('track-order')}
              className="hidden md:flex items-center gap-1 px-3 h-10 border border-[#DDD8CF] bg-[#FFFFFF] text-xs text-[#141311] hover:bg-[#EFEDE7] transition-colors whitespace-nowrap"
            >
              Track Orders
            </button>
            <button
              type="button"
              aria-label="Account and orders"
              onClick={() => openOrdersPanel('orders')}
              className="w-10 h-10 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:bg-[#EFEDE7] transition-colors shrink-0"
              title="Account & Sign-In"
            >
              <UserIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={`Saved wishlist (${wishlistIds.length})`}
              onClick={() => setWishlistOpen(true)}
              className="relative w-10 h-10 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:bg-[#EFEDE7] transition-colors shrink-0"
            >
              <Heart
                className={`w-4 h-4 ${wishlistIds.length > 0 ? 'fill-[#5C1D24] text-[#5C1D24]' : ''}`}
              />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-[#5C1D24] text-[#F8F6F1] text-[10px] leading-4 text-center tabular-nums">
                  {wishlistIds.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="min-h-[40px] px-3.5 sm:px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.05em] font-medium hover:bg-[#262420] transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              Bag ({bagCount})
            </button>
            <button
              type="button"
              aria-label="Open store navigation menu"
              onClick={() => setMenuOpen(true)}
              className="w-10 h-10 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:bg-[#EFEDE7] transition-colors shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tier 2: Horizontally Scrollable Categories Bar */}
        <div className="border-t border-[#DDD8CF] bg-[#FFFFFF] px-4 sm:px-8 lg:px-12">
          <div
            className="max-w-7xl mx-auto flex items-center gap-6 overflow-x-auto py-2.5 scrollbar-none"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {[
              { label: 'All Jewellery', cat: 'All' },
              { label: 'Jhumkas', cat: 'Jhumkas' },
              { label: 'Temple Collection', cat: 'Temple Collection' },
              { label: 'Polki Kundan', cat: 'Polki Kundan' },
              { label: 'Meenakari', cat: 'Meenakari' },
              { label: 'Pearl Collection', cat: 'Pearl Collection' },
              { label: 'New Arrivals', cat: 'All', search: 'New' },
              { label: 'Bestsellers', cat: 'All', search: 'Bestseller' },
              { label: 'Festive Edit', cat: 'Jhumkas' },
              { label: 'Offers & Sale', cat: 'All', search: 'Sale' },
            ].map((item) => {
              const active = selectedCategory === item.cat && (!item.search || searchQuery.includes(item.search));
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(item.cat as any);
                    if (item.search) setSearchQuery(item.search);
                    else setSearchQuery('');
                    navigateToPage('home');
                    const el = document.getElementById('collection');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`text-xs uppercase tracking-[0.08em] whitespace-nowrap shrink-0 transition-colors py-1 ${
                    active ? 'text-[#8A6D3B] font-medium border-b border-[#8A6D3B]' : 'text-[#3F3B36] hover:text-[#141311]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigateToSection('reviews')}
              className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.08em] whitespace-nowrap shrink-0 transition-colors py-1 text-[#8A6D3B] font-medium hover:text-[#141311]"
            >
              <Star className="w-3.5 h-3.5 fill-[#D4AF37] text-[#D4AF37]" aria-hidden="true" />
              <span>
                Reviews
                {reviewsSummary.totalCount > 0
                  ? ` · ${reviewsSummary.averageRating.toFixed(1)}`
                  : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Scroll Progress Indicator */}
        <div aria-hidden="true" className="h-px w-full overflow-hidden">
          <div
            className="h-full bg-[#8A6D3B] origin-left transition-transform duration-150 ease-out"
            style={{ transform: `scaleX(${scrollProgress})` }}
          />
        </div>
      </header>

      <main id="top" className="flex-1">
        <Suspense
          fallback={
            <div className="min-h-[50vh] flex items-center justify-center text-xs tracking-[0.12em] uppercase text-[#5A554E]">
              Loading Maison Aurelle…
            </div>
          }
        >
        {activePage === 'order' ? (
          <OrderBookingSection
            user={user}
            products={products}
            cartItems={cartItems}
            storeSettings={storeSettings}
            razorpayConfigured={razorpayConfigured}
            quickBookProductId={quickBookProductId}
            quickBookFinish={quickBookFinish}
            onSignIn={() => void handleSignIn()}
            onClearBag={() => setCartItems([])}
            onOpenMyOrders={() => navigateToPage('track-order')}
            onBackToShop={() => navigateToPage('home')}
          />
        ) : activePage === 'bestsellers' ? (
          <BestSellersPage
            products={products}
            activeFinishes={activeFinishes}
            wishlistIds={wishlistIds}
            onToggleWishlist={toggleWishlist}
            onSelectFinish={handleSelectFinish}
            onOpenDetail={setSelectedProduct}
            onAddToBag={handleAddToBag}
            onBookNow={handleBookNow}
            onTryLive={(p) => setTryOnProduct(p)}
            onNavigateHome={() => navigateToSection('collection')}
            onNavigateSale={() => navigateToPage('sale')}
          />
        ) : activePage === 'sale' ? (
          <SalePage
            products={products}
            activeFinishes={activeFinishes}
            wishlistIds={wishlistIds}
            onToggleWishlist={toggleWishlist}
            onSelectFinish={handleSelectFinish}
            onOpenDetail={setSelectedProduct}
            onAddToBag={handleAddToBag}
            onBookNow={handleBookNow}
            onTryLive={(p) => setTryOnProduct(p)}
            onNavigateBestSellers={() => navigateToPage('bestsellers')}
            onNavigateOrder={() => navigateToPage('order')}
          />
        ) : activePage === 'track-order' ? (
          <TrackOrderPage
            user={user}
            onSignIn={() => void handleSignIn()}
            onNavigateOrder={() => navigateToPage('order')}
          />
        ) : activePage === 'about' ? (
          <AboutUsPage
            storeSettings={storeSettings}
            onNavigateBestSellers={() => navigateToPage('bestsellers')}
            onNavigateOrder={() => navigateToPage('order')}
          />
        ) : activePage === 'policies' ? (
          <PoliciesPage
            activeTab={policyTab}
            storeSettings={storeSettings}
            onSelectTab={openPolicyTab}
            onBackHome={() => navigateToPage('home')}
          />
        ) : activePage === 'feedback' ? (
          <FeedbackPage onBack={() => navigateToPage('home')} />
        ) : activePage === 'unsubscribe' ? (
          <UnsubscribePage onBackToShop={() => navigateToPage('home')} />
        ) : (
          <>
            <AmazonHomeSections
              products={products}
              activeFinishes={activeFinishes}
              wishlistIds={wishlistIds}
              recentlyViewedIds={recentlyViewedIds}
              onToggleWishlist={toggleWishlist}
              onSelectFinish={handleSelectFinish}
              onOpenDetail={setSelectedProduct}
              onAddToBag={handleAddToBag}
              onBookNow={handleBookNow}
              onTryLive={(p) => setTryOnProduct(p)}
              onSelectCategory={(cat, search) => {
                setSelectedCategory(cat as any);
                if (search) setSearchQuery(search);
                else setSearchQuery('');
              }}
              onNavigatePage={(p: string) => navigateToPage(p as NavPageRoute)}
            />

            {/* Front-Page Customer Reviews & Ratings Showcase */}
            <section
              id="reviews"
              className="scroll-mt-16 bg-[#FFFFFF] border-b border-[#DDD8CF] px-6 sm:px-8 lg:px-12 py-12 lg:py-16"
            >
              <div className="max-w-7xl mx-auto">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#DDD8CF]">
                  <div className="space-y-2 max-w-2xl">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
                      {reviewsSummary.isSampleShowcase
                        ? 'our customers - our pride'
                        : 'Verified Voices'}
                    </p>
                    <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-tight">
                      Customer Reviews &amp; Ratings
                    </h2>
                    <p className="text-sm text-[#5A554E] leading-relaxed">
                      {reviewsSummary.isSampleShowcase
                        ? 'Every timeless piece we craft is inspired by the grace, confidence, and beauty of the extraordinary women who wear it—making our customers our greatest pride.'
                        : 'Honest feedback from collectors wearing handcrafted Bawa & Co. jhumkas across India.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 shrink-0">
                    {reviewsSummary.totalCount > 0 && !reviewsSummary.isSampleShowcase && (
                      <div className="flex items-center gap-3 pr-4 sm:border-r border-[#DDD8CF]">
                        <span className="font-serif text-4xl text-[#141311] leading-none tabular-nums">
                          {reviewsSummary.averageRating.toFixed(1)}
                        </span>
                        <div>
                          <div className="flex items-center gap-0.5" aria-hidden="true">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-3.5 h-3.5 ${
                                  n <= Math.round(reviewsSummary.averageRating)
                                    ? 'fill-[#D4AF37] text-[#D4AF37]'
                                    : 'text-[#DDD8CF]'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-[11px] text-[#5A554E] mt-1 tabular-nums">
                            {reviewsSummary.totalCount}{' '}
                            {reviewsSummary.totalCount === 1 ? 'review' : 'reviews'}
                            {reviewsSummary.verifiedCount > 0
                              ? ` · ${reviewsSummary.verifiedCount} verified`
                              : ''}
                          </p>
                        </div>
                      </div>
                    )}

                    {(reviewsSummary.allReviews.length > 3 || showAllReviews) && (
                      <button
                        type="button"
                        onClick={() => setShowAllReviews((prev) => !prev)}
                        className="min-h-[44px] px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#8A6D3B] transition-colors whitespace-nowrap"
                      >
                        {showAllReviews ? 'Show Less Reviews' : 'Read All Reviews'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigateToSection('write-review')}
                      className="min-h-[44px] px-5 py-2.5 border border-[#141311] text-[#141311] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#F8F6F1] transition-colors whitespace-nowrap"
                    >
                      Write a Review
                    </button>
                  </div>
                </div>

                {(() => {
                  const visibleFrontReviews =
                    showAllReviews && reviewsSummary.allReviews.length > 0
                      ? reviewsSummary.allReviews
                      : reviewsSummary.highlights;

                  return visibleFrontReviews.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8">
                      {visibleFrontReviews.map((item) => (
                        <article
                          key={`home-rev-${item.id}`}
                          className="bg-[#F8F6F1] border border-[#DDD8CF] p-6 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div
                                className="flex items-center gap-0.5"
                                aria-label={`${item.rating} out of 5 stars`}
                              >
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <Star
                                    key={n}
                                    className={`w-3.5 h-3.5 ${
                                      n <= Math.round(item.rating)
                                        ? 'fill-[#D4AF37] text-[#D4AF37]'
                                        : 'text-[#DDD8CF]'
                                    }`}
                                  />
                                ))}
                              </div>
                              {item.verifiedBuyer ? (
                                <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.08em] text-[#2B5D3A] font-medium">
                                  <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  Verified
                                </span>
                              ) : item.isSamplePreview ? (
                                <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#D4AF37] bg-[#FDF8EC] text-[#8A6D3B] font-medium">
                                  user stories
                                </span>
                              ) : null}
                            </div>
                            {item.title && (
                              <h3 className="font-serif text-lg text-[#141311] leading-snug">
                                {item.title}
                              </h3>
                            )}
                            <p
                              className={`text-xs sm:text-sm text-[#5A554E] leading-relaxed ${
                                showAllReviews ? '' : 'line-clamp-4'
                              }`}
                            >
                              “{item.comment}”
                            </p>
                          </div>
                          <div className="pt-3 border-t border-[#DDD8CF] text-[11px] text-[#5A554E] flex items-center justify-between gap-2">
                            <span className="font-medium text-[#141311] truncate">
                              {item.authorName}
                              {item.city ? ` · ${item.city}` : ''}
                            </span>
                            <span className="truncate max-w-[140px]">{item.productName}</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm text-[#5A554E]">
                      <p>
                        {reviewsSummary.loading
                          ? 'Loading customer reviews…'
                          : 'Every rating and Verified Buyer badge here comes strictly from real Bawa & Co. orders. Share your experience after delivery.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => navigateToSection('write-review')}
                        className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.08em] font-medium text-[#141311] border-b border-[#8A6D3B] pb-0.5 hover:text-[#8A6D3B] transition-colors shrink-0 self-start sm:self-auto"
                      >
                        Verify order &amp; post first review
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })()}
              </div>
            </section>

            {/* 3. Asymmetric Editorial Diptych Spotlight */}
            <section className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-20 lg:py-28">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
                <ScrollReveal direction="left" className="lg:col-span-7">
                  <button
                    type="button"
                    onClick={() => navigateToPage('bestsellers')}
                    className="group block w-full text-left"
                  >
                    <div className="aspect-[16/10] bg-[#141311] overflow-hidden mb-5">
                      <ResilientImage
                        src={EDITORIAL_ATELIER_SRC}
                        alt="Bawa & Co. atelier workbench with gold jhumka domes, loose seed pearls, and uncut polki stones"
                        fallbackLabel="Best Sellers"
                        className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                    <p className="text-xs tracking-[0.12em] text-[#8A6D3B] mb-1.5">
                      Curated Chapter One
                    </p>
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-tight">
                          Signature Best Sellers
                        </h2>
                        <p className="text-sm text-[#5A554E] mt-2 max-w-md leading-relaxed">
                          Sculpted silhouettes requested season after season for weddings and heirloom gifting.
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs tracking-[0.06em] font-medium text-[#141311] border-b border-[#141311] pb-1 group-hover:text-[#8A6D3B] group-hover:border-[#8A6D3B] transition-colors whitespace-nowrap shrink-0">
                        View All
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                </ScrollReveal>

                {featuredSaleHighlight && (
                  <ScrollReveal
                    direction="right"
                    delayMs={100}
                    className="lg:col-span-5 lg:pt-12"
                  >
                    <button
                      type="button"
                      onClick={() => navigateToPage('sale')}
                      className="group block w-full text-left"
                    >
                      <div className="aspect-[4/5] bg-[#EFEDE7] overflow-hidden mb-5">
                        <ResilientImage
                          src={featuredSaleHighlight.image}
                          alt={featuredSaleHighlight.name}
                          fallbackLabel="Seasonal Value Edit"
                          className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                        />
                      </div>
                      <p className="text-xs tracking-[0.12em] text-[#8A6D3B] mb-1.5">
                        Curated Chapter Two
                      </p>
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <h2 className="font-serif text-3xl text-[#141311] leading-tight">
                            The Sale &amp; Value Edit
                          </h2>
                          <p className="text-sm text-[#5A554E] mt-2 leading-relaxed">
                            Limited-run finishes and direct atelier value pairs.
                          </p>
                        </div>
                        <ArrowRight
                          className="w-4 h-4 text-[#141311] group-hover:text-[#8A6D3B] group-hover:translate-x-1 transition-all shrink-0 mb-1"
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  </ScrollReveal>
                )}
              </div>
            </section>

            {/* 4. Full Collection Catalogue Plates */}
            <section
              id="collection"
              className="scroll-mt-16 py-20 lg:py-24 px-6 sm:px-8 lg:px-12 border-t border-[#DDD8CF] bg-[#FFFFFF]"
            >
              <div className="max-w-7xl mx-auto">
                <div className="flex flex-col gap-6 pb-8 mb-12 border-b border-[#DDD8CF]">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                    <ScrollReveal direction="left">
                      <div>
                        <p className="text-xs tracking-[0.12em] text-[#8A6D3B] mb-2">
                          The Collection
                        </p>
                        <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[#141311] leading-tight">
                          Handcrafted Jhumkas
                        </h2>
                      </div>
                    </ScrollReveal>

                    <ScrollReveal direction="right" delayMs={80}>
                      <div
                        role="tablist"
                        aria-label="Filter jhumkas by style"
                        className="flex flex-wrap gap-x-6 gap-y-2"
                      >
                        {CATEGORIES.map((category) => {
                          const active = selectedCategory === category;
                          return (
                            <button
                              key={category}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setSelectedCategory(category)}
                              className={`pb-1.5 text-xs tracking-[0.05em] border-b transition-colors whitespace-nowrap shrink-0 ${
                                active
                                  ? 'text-[#141311] font-medium border-[#8A6D3B]'
                                  : 'text-[#5A554E] border-transparent hover:text-[#141311]'
                              }`}
                            >
                              {category}
                            </button>
                          );
                        })}
                      </div>
                    </ScrollReveal>
                  </div>

                  {/* Minimal Hairline Search & Sort */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                    <div className="relative max-w-xs w-full">
                      <Search
                        className="w-3.5 h-3.5 text-[#767067] absolute left-0 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by stone, metal, or style…"
                        aria-label="Search jhumkas"
                        className="w-full pl-6 pr-2 py-1.5 bg-transparent border-b border-[#DDD8CF] text-xs text-[#141311] placeholder:text-[#767067] focus:border-[#141311] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-3 text-xs text-[#5A554E]">
                      <span className="tabular-nums whitespace-nowrap">
                        {filteredProducts.length}{' '}
                        {filteredProducts.length === 1 ? 'design' : 'designs'}
                      </span>
                      <select
                        aria-label="Sort collection"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortOption)}
                        className="py-1.5 pl-2 pr-6 bg-transparent border-b border-[#DDD8CF] text-xs text-[#141311] focus:border-[#141311] focus:outline-none"
                      >
                        <option value="featured">Sort: Featured</option>
                        <option value="price-asc">Price: Low to High</option>
                        <option value="price-desc">Price: High to Low</option>
                        <option value="weight-asc">Weight: Light to Heavy</option>
                        <option value="sale-first">On Sale First</option>
                      </select>
                    </div>
                  </div>
                </div>

                {filteredProducts.length === 0 ? (
                  <div className="py-16 text-center space-y-3">
                    <p className="font-serif text-2xl text-[#141311]">
                      No designs match “{searchQuery}”
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('All');
                      }}
                      className="text-xs tracking-[0.06em] underline underline-offset-4 text-[#141311] hover:text-[#8A6D3B]"
                    >
                      Clear search &amp; filters
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-14">
                    {filteredProducts.map((product, idx) => {
                      const chosenFinish =
                        activeFinishes[product.id] ||
                        product.finishes[0]?.label ||
                        'Classic Gold';
                      const col = idx % 3;
                      const direction = col === 0 ? 'left' : col === 2 ? 'right' : 'up';

                      return (
                        <ScrollReveal
                          key={product.id}
                          direction={direction}
                          delayMs={col * 75}
                          className="h-full"
                        >
                          <ProductGridCard
                            product={product}
                            chosenFinish={chosenFinish}
                            wishlisted={wishlistIds.includes(product.id)}
                            onToggleWishlist={toggleWishlist}
                            onSelectFinish={handleSelectFinish}
                            onOpenDetail={setSelectedProduct}
                            onAddToBag={handleAddToBag}
                            onBookNow={handleBookNow}
                            onTryLive={(p) => setTryOnProduct(p)}
                          />
                        </ScrollReveal>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* 4a. Full Interactive Customer Reviews Section */}
            <ReviewsSection
              user={user}
              products={products}
              onSignIn={() => void handleSignIn()}
              onSummaryChange={setReviewsSummary}
            />

            {/* 4b. Editorial Worn Lookbook Band */}
            <section className="py-20 lg:py-24 px-6 sm:px-8 lg:px-12 border-t border-[#DDD8CF] bg-[#F8F6F1]">
              <div className="max-w-7xl mx-auto">
                <ScrollReveal direction="left" className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
                  <div>
                    <p className="text-xs tracking-[0.12em] text-[#8A6D3B] mb-2">
                      On-Ear Scale Lookbook
                    </p>
                    <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-tight">
                      Worn in Natural Light
                    </h2>
                  </div>
                  <p className="text-xs text-[#5A554E] max-w-xs leading-relaxed">
                    Select any portrait to inspect weight, drop length, finish options, and keepsake packaging.
                  </p>
                </ScrollReveal>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-7">
                  {LOOKBOOK_ENTRIES.map((look, idx) => {
                    const linkedProduct = products.find((p) => p.id === look.productId);
                    return (
                      <ScrollReveal
                        key={look.id}
                        direction="up"
                        delayMs={idx * 70}
                        className={idx % 2 === 1 ? 'lg:mt-8' : ''}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (linkedProduct) setSelectedProduct(linkedProduct);
                          }}
                          className="group block w-full text-left"
                        >
                          <div className="aspect-[3/4] bg-[#EFEDE7] overflow-hidden mb-3">
                            <ResilientImage
                              src={look.image}
                              alt={look.subtitle}
                              fallbackLabel={look.title}
                              className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                            />
                          </div>
                          <p className="font-serif text-lg text-[#141311] leading-snug group-hover:text-[#8A6D3B] transition-colors">
                            {look.title}
                          </p>
                          <p className="text-[11px] text-[#5A554E] mt-0.5">
                            {look.subtitle}
                          </p>
                        </button>
                      </ScrollReveal>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 5. Noir Obsidian Maison Atelier Band */}
            <section
              id="heritage"
              className="scroll-mt-16 py-20 lg:py-28 px-6 sm:px-8 lg:px-12 bg-[#141311] text-[#F8F6F1]"
            >
              <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
                <ScrollReveal direction="left" className="lg:col-span-6">
                  <div className="aspect-[4/3] overflow-hidden border border-white/10">
                    <ResilientImage
                      src={BOUTIQUE_BG_SRC}
                      alt="Bawa & Co. Maison Aurelle salon interior"
                      fallbackLabel="Maison Aurelle Salon"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </ScrollReveal>

                <ScrollReveal
                  direction="right"
                  delayMs={100}
                  className="lg:col-span-6 space-y-6 lg:pl-6"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-full overflow-hidden border border-[#8A6D3B]/60 bg-[#F8F6F1] shrink-0">
                      <ResilientImage
                        src={BOUTIQUE_LOGO_SRC}
                        alt="Bawa & Co. emblem"
                        fallbackLabel="B&C"
                        className="w-full h-full object-cover scale-[1.06]"
                      />
                    </div>
                    <div>
                      <p className="font-serif text-xl tracking-[0.04em] text-[#F8F6F1] leading-none">
                        Bawa &amp; Co.
                      </p>
                      <p className="text-[11px] tracking-[0.12em] text-[#C8B99E] mt-1.5">
                        Maison Aurelle · Hoshiarpur &amp; Gujarat
                      </p>
                    </div>
                  </div>

                  <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl leading-[1.12] tracking-[-0.01em]">
                    Not just jewellery — handcrafted for moments.
                  </h2>
                  <p className="text-sm sm:text-[15px] text-[#D7D2C8] leading-[1.75] max-w-lg">
                    Rooted in a family tradition of pure hand-crafted Karigari from the late 1990s, every limited-edition Bawa &amp; Co. jhumka is balanced by hand in Gujarat and dispatched from Hoshiarpur to pair effortlessly with your ethnic wardrobe.
                  </p>

                  <div className="pt-2 flex flex-wrap items-center gap-6 text-xs tracking-[0.05em]">
                    <button
                      type="button"
                      onClick={() => navigateToPage('about')}
                      className="inline-flex items-center gap-2 text-[#F8F6F1] border-b border-[#8A6D3B] pb-1 hover:text-[#C8B99E] transition-colors"
                    >
                      Explore Mission, Vision &amp; Heritage
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <a
                      href={`tel:${storeSettings.contactPhone.replace(/\s+/g, '')}`}
                      className="text-[#D7D2C8] hover:text-white transition-colors tabular-nums"
                    >
                      {storeSettings.contactPhone}
                    </a>
                    <a
                      href={INSTAGRAM_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#D7D2C8] hover:text-white transition-colors"
                    >
                      <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
                      @bawaandco
                    </a>
                    <a
                      href={LINKEDIN_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#D7D2C8] hover:text-white transition-colors"
                    >
                      <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
                      LinkedIn
                    </a>
                  </div>
                </ScrollReveal>
              </div>
            </section>
          </>
        )}
        </Suspense>
      </main>

      {/* Structured Luxury Maison Footer */}
      <TrustConversionStrip onOpenPolicy={openPolicyTab} />
      <PaymentMethodsBanner enabledMethods={storeSettings.enabledPaymentMethods} />

      <footer
        id="footer-contact"
        className="scroll-mt-16 bg-[#141311] text-[#C8C3B8] border-t border-white/10 px-6 sm:px-8 lg:px-12 py-14"
      >
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-white/10">
          <div className="space-y-4 lg:col-span-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full overflow-hidden border border-[#8A6D3B]/60 bg-[#F8F6F1] shrink-0">
                <img
                  src={BOUTIQUE_LOGO_SRC}
                  alt="Bawa & Co."
                  className="w-full h-full object-cover scale-[1.06]"
                />
              </div>
              <div>
                <p className="font-serif text-xl tracking-[0.04em] text-[#F8F6F1] leading-none">
                  Bawa &amp; Co.
                </p>
                <p className="text-[11px] tracking-[0.1em] text-[#A89E8E] mt-1">
                  Maison Aurelle
                </p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[#A89E8E] max-w-xs">
              Handcrafted Indian jhumkas in polki kundan, temple gold, meenakari, and pearl drops.
            </p>
            <form onSubmit={(e) => void handleNewsletterSubmit(e)} className="pt-2 max-w-xs space-y-2.5">
              <label htmlFor="footer-newsletter" className="block text-[11px] tracking-[0.1em] text-[#F8F6F1]">
                Private Previews &amp; Restocks
              </label>
              <div className="flex border-b border-white/30 focus-within:border-[#C8B99E]">
                <input
                  id="footer-newsletter"
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Your email address"
                  className="flex-1 py-2 bg-transparent text-xs text-[#F8F6F1] placeholder:text-[#8E897E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={newsletterStatus === 'saving'}
                  className="pl-3 text-xs tracking-[0.08em] text-[#C8B99E] hover:text-white transition-colors disabled:opacity-60"
                >
                  {newsletterStatus === 'saving' ? '…' : 'Join'}
                </button>
              </div>
              <label className="flex items-start gap-2 text-[11px] text-[#A89E8E] leading-snug cursor-pointer">
                <input
                  type="checkbox"
                  checked={newsletterConsent}
                  onChange={(e) => setNewsletterConsent(e.target.checked)}
                  className="mt-0.5 accent-[#8A6D3B]"
                />
                <span>
                  I agree to receive occasional Bawa &amp; Co. collection previews and restock updates. Unsubscribe anytime.
                </span>
              </label>
              {newsletterMsg && (
                <p
                  className={`text-[11px] ${
                    newsletterStatus === 'ok' ? 'text-[#C8B99E]' : 'text-[#E3A0A0]'
                  }`}
                >
                  {newsletterMsg}
                </p>
              )}
            </form>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] tracking-[0.12em] text-[#F8F6F1] font-medium">
              Collections
            </p>
            <div className="flex flex-col items-start gap-2 text-xs">
              <button
                type="button"
                onClick={() => navigateToPage('home')}
                className="hover:text-white transition-colors"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => navigateToPage('bestsellers')}
                className="hover:text-white transition-colors"
              >
                Best Sellers
              </button>
              <button
                type="button"
                onClick={() => navigateToPage('sale')}
                className="hover:text-white transition-colors"
              >
                Sale Edit
              </button>
              <button
                type="button"
                onClick={() => navigateToPage('about')}
                className="hover:text-white transition-colors"
              >
                About Us
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('reviews')}
                className="hover:text-white transition-colors"
              >
                Customer Reviews
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] tracking-[0.12em] text-[#F8F6F1] font-medium">
              Client Care
            </p>
            <div className="flex flex-col items-start gap-2 text-xs">
              <button
                type="button"
                onClick={openOrderPage}
                className="hover:text-white transition-colors"
              >
                Book an Order
              </button>
              <button
                type="button"
                onClick={() => navigateToPage('track-order')}
                className="hover:text-white transition-colors"
              >
                Track Order (ID / AWB)
              </button>
              <button
                type="button"
                onClick={() => openPolicyTab('shipping')}
                className="hover:text-white transition-colors"
              >
                Shipping &amp; Delivery
              </button>
              <button
                type="button"
                onClick={() => openPolicyTab('returns')}
                className="hover:text-white transition-colors"
              >
                Returns &amp; Exchanges
              </button>
              <button
                type="button"
                onClick={() => openPolicyTab('care')}
                className="hover:text-white transition-colors"
              >
                Care &amp; Warranty
              </button>
              <button
                type="button"
                onClick={() => openPolicyTab('faqs')}
                className="hover:text-white transition-colors"
              >
                FAQs
              </button>
              <button
                type="button"
                onClick={() => openPolicyTab('privacy')}
                className="hover:text-white transition-colors"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => openPolicyTab('terms')}
                className="hover:text-white transition-colors"
              >
                Terms &amp; Conditions
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] tracking-[0.12em] text-[#F8F6F1] font-medium">
              Connect
            </p>
            <div className="flex flex-col items-start gap-2 text-xs">
              <a
                href={`tel:${storeSettings.contactPhone.replace(/\s+/g, '')}`}
                className="hover:text-white transition-colors tabular-nums"
              >
                {storeSettings.contactPhone}
              </a>
              <a
                href="mailto:care@bawa.co"
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                care@bawa.co
              </a>
              <a
                href={buildWhatsAppUrl(
                  storeSettings.contactPhone,
                  'Hello Bawa & Co., I would like assistance with an order.'
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                WhatsApp Concierge
              </a>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
                Instagram · @bawaandco
              </a>
              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
                LinkedIn · Bawa &amp; Co.
              </a>
              <PWAInstallButton variant="footer" />
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-[#8E897E]">
          <span>© 2026 Bawa &amp; Co. All rights reserved.</span>
          <span>Free insured delivery over ₹1,000 · Server-verified Razorpay checkout</span>
        </div>
      </footer>

      {/* Subtle Floating WhatsApp Concierge */}
      <a
        href={buildWhatsAppUrl(
          storeSettings.contactPhone,
          'Hello Bawa & Co., I have a question about your jhumka collection.'
        )}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Message Bawa & Co. on WhatsApp"
        className="fixed bottom-5 right-5 z-40 w-12 h-12 bg-[#141311] text-[#F8F6F1] border border-[#8A6D3B]/60 flex items-center justify-center hover:bg-[#262420] transition-colors"
      >
        <MessageCircle className="w-5 h-5" aria-hidden="true" />
      </a>

      {authError && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#141311]/60 backdrop-blur-xs"
        >
          <div className="bg-[#FFFFFF] border border-[#DDD8CF] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#8C2D2D] font-medium">
                  Authentication Notice
                </p>
                <h3 className="font-serif text-lg text-[#141311] mt-0.5">
                  Sign-In Assistance
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthError('')}
                className="w-8 h-8 flex items-center justify-center text-[#767067] hover:text-[#141311]"
                aria-label="Dismiss message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#5A554E] leading-relaxed">
              {authError}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  openOrderPage();
                }}
                className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium tracking-[0.04em] hover:bg-[#262420]"
              >
                Continue to Guest Checkout
              </button>
              <button
                type="button"
                onClick={() => setAuthError('')}
                className="px-4 py-2 border border-[#DDD8CF] text-xs font-medium text-[#141311] hover:bg-[#EFEDE7]"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.04em] font-medium border border-[#8A6D3B]/40"
        >
          {toastMsg}
        </div>
      )}

      <ErrorBoundary
        fallback={(reset) => (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 backdrop-blur-[2px] p-4">
            <div className="max-w-md w-full bg-[#FFFFFF] border border-[#DDD8CF] p-8 text-center space-y-4 shadow-2xl">
              <p className="text-[10px] uppercase tracking-[0.2em] text-[#8A6D3B]">
                Bawa &amp; Co. · Maison Aurelle
              </p>
              <h3 className="font-serif text-2xl text-[#141311]">Could not load piece details</h3>
              <p className="text-xs text-[#5A554E] leading-relaxed">
                We encountered a temporary issue rendering this product. Please return to explore our other handcrafted jhumka collections.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedProduct(null);
                  if (window.location.hash.toLowerCase().startsWith('#product/')) {
                    window.history.replaceState(null, '', '#home');
                  }
                  reset();
                }}
                className="px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.1em] font-medium hover:bg-[#8A6D3B] transition-colors cursor-pointer"
              >
                Return to Collection
              </button>
            </div>
          </div>
        )}
      >
        <ProductDetailModal
          product={selectedProduct}
          allProducts={products}
          recentlyViewedIds={recentlyViewedIds}
          contactPhone={storeSettings.contactPhone}
          enabledPaymentMethods={storeSettings.enabledPaymentMethods || []}
          user={user}
          onSignIn={() => void handleSignIn()}
          initialReviewOrder={reviewDeepLink?.reviewOrder}
          initialReviewName={reviewDeepLink?.reviewName}
          wishlisted={selectedProduct ? wishlistIds.includes(selectedProduct.id) : false}
          onToggleWishlist={toggleWishlist}
          onSelectProduct={(next) => {
            setReviewDeepLink(null);
            setSelectedProduct(next);
            window.history.replaceState(null, '', `#product/${encodeURIComponent(next.id)}`);
          }}
          onOpenPolicy={(tab) => {
            setReviewDeepLink(null);
            setSelectedProduct(null);
            openPolicyTab(tab);
          }}
          onClose={() => {
            setReviewDeepLink(null);
            setSelectedProduct(null);
            if (window.location.hash.toLowerCase().startsWith('#product/')) {
              window.history.replaceState(null, '', '#home');
            }
          }}
          onAddToBag={handleAddToBag}
          onBookNow={handleBookNow}
          onTryLive={(p) => setTryOnProduct(p)}
        />
      </ErrorBoundary>

      {tryOnProduct && (
        <Suspense fallback={null}>
          <VirtualTryOnStudio
            open={Boolean(tryOnProduct)}
            initialProduct={tryOnProduct}
            products={products}
            wishlistedIds={wishlistIds}
            onClose={() => setTryOnProduct(null)}
            onToggleWishlist={toggleWishlist}
            onAddToBag={handleAddToBag}
            onViewDetails={(p) => setSelectedProduct(p)}
          />
        </Suspense>
      )}

      {/* Saved Wishlist Slide-Over Drawer */}
      {wishlistOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#141311]/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Saved Wishlist"
          onClick={() => setWishlistOpen(false)}
        >
          <div
            className="w-full max-w-md h-full bg-[#F8F6F1] border-l border-[#DDD8CF] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-5 border-b border-[#DDD8CF]">
              <h2 className="font-serif text-2xl text-[#141311]">
                Saved Wishlist ({wishlistedProducts.length})
              </h2>
              <button
                type="button"
                aria-label="Close wishlist"
                onClick={() => setWishlistOpen(false)}
                className="w-9 h-9 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {wishlistedProducts.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <Heart className="w-6 h-6 mx-auto text-[#C8B99E]" />
                  <p className="font-serif text-xl text-[#141311]">No saved pieces yet</p>
                  <p className="text-xs text-[#5A554E]">
                    Tap the heart icon on any jhumka to save it here for later.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#DDD8CF]">
                  {wishlistedProducts.map((p) => {
                    const finish = activeFinishes[p.id] || p.finishes[0]?.label || 'Classic Gold';
                    return (
                      <div key={p.id} className="py-4 first:pt-0 flex gap-3.5 items-center">
                        <button
                          type="button"
                          onClick={() => {
                            setWishlistOpen(false);
                            setSelectedProduct(p);
                          }}
                          className="w-16 h-20 bg-[#EFEDE7] overflow-hidden shrink-0 border border-[#DDD8CF]"
                        >
                          <ResilientImage
                            src={p.image}
                            alt={p.name}
                            fallbackLabel={p.name}
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="font-serif text-base text-[#141311] truncate">
                            {p.name}
                          </p>
                          <p className="text-xs text-[#5A554E] tabular-nums">
                            {formatINR(p.price)}
                          </p>
                          <div className="flex items-center gap-3 mt-2">
                            <button
                              type="button"
                              onClick={() => {
                                handleAddToBag(p, finish, 1);
                                setWishlistOpen(false);
                                setBagOpen(true);
                              }}
                              className="text-xs font-medium text-[#141311] underline underline-offset-4 hover:text-[#8A6D3B]"
                            >
                              Move to Bag
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleWishlist(p.id)}
                              className="text-xs text-[#767067] hover:text-[#8C2D2D]"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <CartDrawer
        open={bagOpen}
        items={cartItems}
        products={products}
        enabledPaymentMethods={storeSettings.enabledPaymentMethods || []}
        onClose={() => setBagOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onSaveForLater={handleSaveForLater}
        onProceedToBooking={openOrderPage}
      />

      <NavDrawer
        open={menuOpen}
        activePage={activePage}
        user={user}
        bagCount={bagCount}
        wishlistCount={wishlistIds.length}
        contactPhone={storeSettings.contactPhone}
        onClose={() => setMenuOpen(false)}
        onNavigatePage={navigateToPage}
        onNavigateSection={navigateToSection}
        onOpenBag={() => setBagOpen(true)}
        onOpenWishlist={() => setWishlistOpen(true)}
        onOpenOrdersTab={openOrdersPanel}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      {ordersOpen && (
        <Suspense fallback={null}>
          <OrdersAdminDrawer
            open={ordersOpen}
            initialTab={ordersTab}
            user={user}
            storeSettings={storeSettings}
            razorpayConfigured={razorpayConfigured}
            products={products}
            hasCloudProducts={hasCloudProducts}
            onClose={() => setOrdersOpen(false)}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onSettingsUpdated={(updated) => setStoreSettings(updated)}
            onProductsChanged={(next) => {
              setProducts(next);
              setHasCloudProducts(next.length > 0);
            }}
            onPreviewProduct={(p) => {
              setOrdersOpen(false);
              setSelectedProduct(p);
            }}
          />
        </Suspense>
      )}

      {/* Mobile Sticky Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#FFFFFF] border-t border-[#DDD8CF] px-4 flex items-center justify-around shadow-xl"
      >
        <button
          type="button"
          onClick={() => navigateToPage('home')}
          className={`flex flex-col items-center gap-0.5 text-[10px] uppercase tracking-wider ${
            activePage === 'home' ? 'text-[#8A6D3B] font-medium' : 'text-[#5A554E]'
          }`}
        >
          <span className="font-serif text-sm">Home</span>
        </button>
        <button
          type="button"
          onClick={() => {
            navigateToPage('home');
            const el = document.getElementById('collection');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
          className="flex flex-col items-center gap-0.5 text-[10px] uppercase tracking-wider text-[#5A554E]"
        >
          <span className="font-serif text-sm">Shop</span>
        </button>
        <button
          type="button"
          onClick={() => setWishlistOpen(true)}
          className="relative flex flex-col items-center gap-0.5 text-[10px] uppercase tracking-wider text-[#5A554E]"
        >
          <Heart
            className={`w-4 h-4 ${wishlistIds.length > 0 ? 'fill-[#5C1D24] text-[#5C1D24]' : ''}`}
          />
          <span>Wishlist</span>
          {wishlistIds.length > 0 && (
            <span className="absolute -top-1 right-2 w-4 h-4 bg-[#5C1D24] text-[#F8F6F1] text-[9px] leading-4 text-center rounded-full">
              {wishlistIds.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setBagOpen(true)}
          className="relative flex flex-col items-center gap-0.5 text-[10px] uppercase tracking-wider text-[#5A554E]"
        >
          <span className="font-serif text-sm">Bag</span>
          <span className="absolute -top-1 right-1 px-1 bg-[#141311] text-[#F8F6F1] text-[9px] leading-4 text-center tabular-nums">
            {bagCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => openOrdersPanel('orders')}
          className="flex flex-col items-center gap-0.5 text-[10px] uppercase tracking-wider text-[#5A554E]"
        >
          <UserIcon className="w-4 h-4" />
          <span>Account</span>
        </button>
      </nav>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Storefront />
    </ErrorBoundary>
  );
}
