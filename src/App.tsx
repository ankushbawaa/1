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
  ChevronsDownUp,
  ChevronsUpDown,
  Heart,
  Instagram,
  Linkedin,
  Mail,
  Menu,
  MessageCircle,
  Moon,
  Search,
  Star,
  Sun,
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
import { LuxuryHomePage } from './components/LuxuryHomePage';
import { CollectionPage } from './components/CollectionPage';
import {
  PatronPreference,
  PersonalizedGreetingBar,
  loadPatronPreferences,
} from './components/PersonalizedGreetingBar';
import { AIConciergeWidget } from './components/AIConciergeWidget';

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

function resolveCollectionSlugFromHash(hash: string): string {
  const clean = hash.replace(/^#/, '').toLowerCase();
  if (clean.startsWith('collection/')) {
    return clean.slice('collection/'.length).split('?')[0] || 'all';
  }
  if (clean === 'collection' || clean === 'collections') {
    return 'all';
  }
  return 'all';
}

function resolvePageFromHash(hash: string): NavPageRoute {
  const clean = hash.replace(/^#/, '').toLowerCase();
  if (clean.startsWith('collection/') || clean === 'collections') return 'collection';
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
  const [buyNowItem, setBuyNowItem] = useState<CartItem | null>(null);
  const [buyNowFromBag, setBuyNowFromBag] = useState(false);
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

  // Day / Night theme mode
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      return window.localStorage.getItem('bawa_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('bawa_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Personalized greeting & AI Concierge state
  const [patronPrefs, setPatronPrefs] = useState<PatronPreference>(() =>
    loadPatronPreferences()
  );
  const [aiOpen, setAiOpen] = useState(false);

  // Dedicated collection route slug & quiet header search overlay
  const [collectionSlug, setCollectionSlug] = useState<string>(() =>
    typeof window !== 'undefined' ? resolveCollectionSlugFromHash(window.location.hash) : 'all'
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [writeReviewOpen, setWriteReviewOpen] = useState(false);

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
      collection: {
        title: 'Signature Collections | Bawa & Co. — Maison Aurelle',
        description:
          'Browse handcrafted Indian jhumka collections: Polki Kundan, Antique Temple Gold, Rose Meenakari, Pearl Drops, and Oxidized Silver.',
        path: `#collection/${collectionSlug}`,
        breadcrumb: 'Collections',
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
      if (h.toLowerCase().startsWith('#collection/') || h.toLowerCase() === '#collections') {
        setCollectionSlug(resolveCollectionSlugFromHash(h));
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

  const buildCartItem = (
    product: Product,
    finish: string,
    quantity: number,
    variantInfo?: VariantAddPayload
  ): { item: CartItem; stockCap: number } => {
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
    const item: CartItem = {
      productId: product.id,
      productName: product.name,
      finish,
      unitPrice,
      quantity: Math.max(1, Math.min(stockCap, quantity)),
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
    return { item, stockCap };
  };

  const handleAddToBag = (
    product: Product,
    finish: string,
    quantity: number,
    variantInfo?: VariantAddPayload
  ) => {
    const { item: newItem, stockCap } = buildCartItem(product, finish, quantity, variantInfo);
    const newKey = getCartItemKey(newItem);

    setCartItems((prev) => {
      const idx = prev.findIndex((i) => getCartItemKey(i) === newKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          unitPrice: newItem.unitPrice,
          image: newItem.image,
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
    const nextHash =
      page === 'home'
        ? '#home'
        : page === 'policies'
          ? `#policies/${policyTab}`
          : page === 'collection'
            ? `#collection/${encodeURIComponent(collectionSlug || 'all')}`
            : `#${page}`;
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
    const { item } = buildCartItem(product, finish, quantity, variantInfo);
    // Express Buy Now keeps existing Bag items completely untouched
    setBuyNowItem(item);
    setBuyNowFromBag(false);
    setQuickBookProductId(product.id);
    setQuickBookFinish(finish);
    setSelectedProduct(null);
    openOrderPage();
  };

  const handleBuySingleFromBag = (item: CartItem) => {
    setBuyNowItem({ ...item });
    setBuyNowFromBag(true);
    setQuickBookProductId(item.productId);
    setQuickBookFinish(item.finish);
    setBagOpen(false);
    openOrderPage();
  };

  const handleUpdateBuyNowQty = (delta: number) => {
    setBuyNowItem((prev) => {
      if (!prev) return null;
      const product = products.find((p) => p.id === prev.productId);
      const matchedVariant =
        prev.variantId && Array.isArray(product?.variants)
          ? product?.variants.find((v) => v.id === prev.variantId)
          : undefined;
      const rawStock = matchedVariant
        ? matchedVariant.stockQty
        : typeof prev.stockQty === 'number'
          ? prev.stockQty
          : product?.stockQty;
      const maxAllowed =
        typeof rawStock === 'number' ? Math.max(1, Math.min(10, rawStock)) : 10;
      return {
        ...prev,
        quantity: Math.max(1, Math.min(maxAllowed, prev.quantity + delta)),
      };
    });
  };

  const handleIncludeBagWithBuyNow = () => {
    if (buyNowItem) {
      const targetKey = getCartItemKey(buyNowItem);
      const product = products.find((p) => p.id === buyNowItem.productId);
      const matchedVariant =
        buyNowItem.variantId && Array.isArray(product?.variants)
          ? product?.variants.find((v) => v.id === buyNowItem.variantId)
          : undefined;
      const rawStock = matchedVariant
        ? matchedVariant.stockQty
        : typeof buyNowItem.stockQty === 'number'
          ? buyNowItem.stockQty
          : product?.stockQty;
      const maxAllowed =
        typeof rawStock === 'number' ? Math.max(1, Math.min(10, rawStock)) : 10;

      setCartItems((prev) => {
        const idx = prev.findIndex((i) => getCartItemKey(i) === targetKey);
        if (idx >= 0) {
          if (buyNowFromBag) {
            const next = [...prev];
            next[idx] = { ...next[idx], quantity: Math.min(maxAllowed, buyNowItem.quantity) };
            return next;
          }
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            quantity: Math.min(maxAllowed, next[idx].quantity + buyNowItem.quantity),
          };
          return next;
        }
        return [buyNowItem, ...prev];
      });
    }
    setBuyNowItem(null);
    setBuyNowFromBag(false);
    showToast('Bag items added to checkout');
  };

  const handleClearBuyNow = (purchased?: boolean) => {
    if (purchased && buyNowFromBag && buyNowItem) {
      const purchasedKey = getCartItemKey(buyNowItem);
      setCartItems((prev) => prev.filter((i) => getCartItemKey(i) !== purchasedKey));
    }
    setBuyNowItem(null);
    setBuyNowFromBag(false);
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

  const openCollectionPage = (slug: string) => {
    const clean = slug.trim().toLowerCase() || 'all';
    setCollectionSlug(clean);
    setActivePage('collection');
    setSearchOpen(false);
    window.history.pushState(null, '', `#collection/${encodeURIComponent(clean)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToSection = (id: string) => {
    if (id === 'book-order' || id === 'order') {
      navigateToPage('order');
      return;
    }
    if (id === 'collection' || id === 'collections') {
      openCollectionPage('all');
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
          if (id === 'write-review') setWriteReviewOpen(true);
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
    if (id === 'write-review') {
      setWriteReviewOpen(true);
    }
    window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 30);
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

      {/* Classic Two-Tier Bawa & Co. Luxury Header */}
      <header className="sticky top-0 z-40 bg-[#F8F6F1]/95 backdrop-blur-sm border-b border-[#DDD8CF]">
        {/* Row 1: Brand Wordmark · Search Bar · Actions */}
        <div className="max-w-7xl mx-auto min-h-[70px] sm:min-h-[76px] px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 lg:gap-6">
          {/* Brand Wordmark + Maison Aurelle */}
          <button
            type="button"
            onClick={() => navigateToPage('home')}
            className="text-left leading-none shrink-0 group"
          >
            <span className="block font-serif text-[23px] sm:text-[26px] tracking-[0.02em] text-[#141311] whitespace-nowrap">
              Bawa &amp; Co.
            </span>
            <span className="block text-[9px] sm:text-[9.5px] uppercase tracking-[0.22em] text-[#8A6D3B] mt-1 whitespace-nowrap">
              Maison Aurelle
            </span>
          </button>

          {/* Desktop Central Search Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openCollectionPage('all');
            }}
            className="hidden md:flex flex-1 max-w-xl items-center bg-[#FFFFFF] border border-[#DDD8CF] focus-within:border-[#8A6D3B] transition-colors h-11 pl-3.5 pr-1"
          >
            <Search className="w-4 h-4 text-[#767067] shrink-0 mr-2.5" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search jhumkas, polki kundan, temple collection, meenakari..."
              aria-label="Search Bawa & Co. collections"
              className="flex-1 min-w-0 bg-transparent text-xs sm:text-[13px] text-[#141311] placeholder:text-[#767067] focus:outline-none"
            />
            <button
              type="submit"
              className="h-9 px-4 sm:px-5 bg-[#141311] text-[#F8F6F1] text-[10px] sm:text-[11px] uppercase tracking-[0.12em] font-medium hover:bg-[#8A6D3B] transition-colors whitespace-nowrap shrink-0"
            >
              Search
            </button>
          </form>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              aria-label="Search collections"
              onClick={() => {
                setSearchOpen((prev) => !prev);
              }}
              className="md:hidden w-9 h-9 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors shrink-0"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigateToPage('track-order')}
              className="hidden lg:inline-flex items-center justify-center h-10 px-4 border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] text-xs tracking-[0.03em] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors whitespace-nowrap shrink-0"
            >
              Track Orders
            </button>

            <button
              type="button"
              aria-label={theme === 'dark' ? 'Switch to day mode' : 'Switch to night mode'}
              title={theme === 'dark' ? 'Day Mode' : 'Night Mode'}
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#C8A86B]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              aria-label="Account and orders"
              onClick={() => openOrdersPanel('orders')}
              className="hidden sm:flex w-10 h-10 items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors shrink-0"
            >
              <UserIcon className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label={`Saved wishlist (${wishlistIds.length})`}
              onClick={() => setWishlistOpen(true)}
              className="relative w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors shrink-0"
            >
              <Heart
                className={`w-4 h-4 ${wishlistIds.length > 0 ? 'fill-[#5C1D24] text-[#5C1D24]' : ''}`}
                aria-hidden="true"
              />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-[#5C1D24] text-[#F8F6F1] text-[9px] leading-4 text-center tabular-nums">
                  {wishlistIds.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="h-9 sm:h-10 px-3.5 sm:px-5 bg-[#141311] text-[#F8F6F1] text-xs font-medium tracking-[0.04em] hover:bg-[#8A6D3B] transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              Bag ({bagCount})
            </button>

            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMenuOpen(true)}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors shrink-0"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mobile Toggleable Search Row */}
        {searchOpen && (
          <div className="md:hidden border-t border-[#DDD8CF] bg-[#FFFFFF] px-4 py-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                openCollectionPage('all');
              }}
              className="flex items-center gap-2 border border-[#DDD8CF] pl-3 pr-1 h-10 bg-[#F8F6F1]"
            >
              <Search className="w-4 h-4 text-[#767067] shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search jhumkas, polki kundan..."
                aria-label="Search Bawa & Co. collections"
                className="flex-1 min-w-0 bg-transparent text-xs text-[#141311] placeholder:text-[#767067] focus:outline-none"
              />
              <button
                type="submit"
                className="h-8 px-3 bg-[#141311] text-[#F8F6F1] text-[10px] uppercase tracking-[0.12em] font-medium"
              >
                Search
              </button>
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="p-1 text-[#767067] hover:text-[#141311]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        )}

        {/* Row 2: Classic Category Sub-Navigation Strip */}
        <nav
          aria-label="Jewellery categories"
          className="border-t border-[#DDD8CF] bg-[#FFFFFF] overflow-x-auto scrollbar-none"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          <div className="w-max min-w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center gap-4 lg:gap-5 xl:gap-6 h-11">
            {[
              {
                label: 'ALL JEWELLERY',
                active: activePage === 'collection' && collectionSlug === 'all',
                onClick: () => openCollectionPage('all'),
              },
              {
                label: 'JHUMKAS',
                active: activePage === 'collection' && collectionSlug === 'jhumkas',
                onClick: () => openCollectionPage('jhumkas'),
              },
              {
                label: 'TEMPLE COLLECTION',
                active: activePage === 'collection' && collectionSlug === 'temple-gold',
                onClick: () => openCollectionPage('temple-gold'),
              },
              {
                label: 'POLKI KUNDAN',
                active: activePage === 'collection' && collectionSlug === 'polki-kundan',
                onClick: () => openCollectionPage('polki-kundan'),
              },
              {
                label: 'MEENAKARI',
                active: activePage === 'collection' && collectionSlug === 'meenakari',
                onClick: () => openCollectionPage('meenakari'),
              },
              {
                label: 'PEARL COLLECTION',
                active: activePage === 'collection' && collectionSlug === 'pearl-drops',
                onClick: () => openCollectionPage('pearl-drops'),
              },
              {
                label: 'NEW ARRIVALS',
                active: activePage === 'collection' && collectionSlug === 'new-arrivals',
                onClick: () => openCollectionPage('new-arrivals'),
              },
              {
                label: 'BESTSELLERS',
                active: activePage === 'bestsellers',
                onClick: () => navigateToPage('bestsellers'),
              },
              {
                label: 'FESTIVE EDIT',
                active: activePage === 'collection' && collectionSlug === 'festive-edit',
                onClick: () => openCollectionPage('festive-edit'),
              },
              {
                label: 'OFFERS & SALE',
                active: activePage === 'sale',
                onClick: () => navigateToPage('sale'),
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className={`h-full inline-flex items-center text-[10.5px] lg:text-[11px] uppercase tracking-[0.09em] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  item.active
                    ? 'text-[#8A6D3B] border-[#8A6D3B] font-medium'
                    : 'text-[#141311] border-transparent hover:text-[#8A6D3B]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => navigateToSection('reviews')}
              className="h-full inline-flex items-center gap-1.5 text-[10.5px] lg:text-[11px] uppercase tracking-[0.09em] text-[#8A6D3B] hover:text-[#141311] whitespace-nowrap shrink-0 border-b-2 border-transparent transition-colors font-medium"
            >
              <Star className="w-3 h-3 fill-[#C8A86B] text-[#C8A86B]" aria-hidden="true" />
              REVIEWS
            </button>
          </div>
        </nav>

        {/* Hairline Scroll Progress */}
        <div aria-hidden="true" className="h-px w-full overflow-hidden">
          <div
            className="h-full bg-[#8A6D3B] origin-left transition-transform duration-150 ease-out"
            style={{ transform: `scaleX(${scrollProgress})` }}
          />
        </div>
      </header>

      {/* Always-accessible Personalized Greeting Notification Bar */}
      <PersonalizedGreetingBar
        userName={user?.displayName}
        isSignedIn={Boolean(user)}
        prefs={patronPrefs}
        onUpdatePrefs={setPatronPrefs}
        onOpenAi={() => setAiOpen(true)}
      />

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
            buyNowItem={buyNowItem}
            storeSettings={storeSettings}
            razorpayConfigured={razorpayConfigured}
            quickBookProductId={quickBookProductId}
            quickBookFinish={quickBookFinish}
            onSignIn={() => void handleSignIn()}
            onClearBag={() => setCartItems([])}
            onUpdateBuyNowQty={handleUpdateBuyNowQty}
            onClearBuyNow={handleClearBuyNow}
            onIncludeBagWithBuyNow={handleIncludeBagWithBuyNow}
            onSwitchToBag={() => handleClearBuyNow(false)}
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
        ) : activePage === 'collection' ? (
          <CollectionPage
            slug={collectionSlug}
            products={products}
            activeFinishes={activeFinishes}
            wishlistIds={wishlistIds}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelectCollection={openCollectionPage}
            onToggleWishlist={toggleWishlist}
            onSelectFinish={handleSelectFinish}
            onOpenDetail={setSelectedProduct}
            onAddToBag={handleAddToBag}
            onBookNow={handleBookNow}
            onTryLive={(p) => setTryOnProduct(p)}
            onNavigateHome={() => navigateToPage('home')}
            onNavigateBestSellers={() => navigateToPage('bestsellers')}
            onNavigateSale={() => navigateToPage('sale')}
          />
        ) : (
          <>
            <LuxuryHomePage
              products={products}
              activeFinishes={activeFinishes}
              wishlistIds={wishlistIds}
              heroKicker={storeSettings.heroKicker}
              heroTitle={storeSettings.heroTitle}
              heroSubtitle={storeSettings.heroSubtitle}
              reviewsSummary={reviewsSummary}
              showAllReviews={showAllReviews}
              onToggleAllReviews={() => setShowAllReviews((prev) => !prev)}
              onOpenWriteReview={() => {
                setWriteReviewOpen(true);
                window.setTimeout(() => {
                  document.getElementById('write-review')?.scrollIntoView({ behavior: 'smooth' });
                }, 40);
              }}
              onOpenCollection={openCollectionPage}
              onOpenDetail={setSelectedProduct}
              onToggleWishlist={toggleWishlist}
              onSelectFinish={handleSelectFinish}
              onAddToBag={handleAddToBag}
              onBookNow={handleBookNow}
              onTryLive={(p) => setTryOnProduct(p)}
              onNavigateBestSellers={() => navigateToPage('bestsellers')}
              onNavigateSale={() => navigateToPage('sale')}
              onNavigateAbout={() => navigateToPage('about')}
            />

            {/* Feedback submission form — kept mounted so live Firestore reviews always populate Patron Stories */}
            <div
              id="write-review"
              className={
                writeReviewOpen
                  ? 'scroll-mt-20 bg-[#F8F6F1] border-t border-[#DDD8CF]/75 py-12 lg:py-16'
                  : 'hidden'
              }
            >
              <div className="max-w-3xl mx-auto px-6 sm:px-8 flex justify-end mb-2">
                <button
                  type="button"
                  onClick={() => setWriteReviewOpen(false)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#5A554E] hover:text-[#141311] transition-colors"
                >
                  Close form
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <ReviewsSection
                user={user}
                products={products}
                onSignIn={() => void handleSignIn()}
                onSummaryChange={setReviewsSummary}
              />
            </div>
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

      {/* Corner Aurelia Personal Jewellery Assistant */}
      <AIConciergeWidget
        open={aiOpen}
        onToggle={setAiOpen}
        products={products}
        prefs={patronPrefs}
        userName={user?.displayName}
        onOpenCollection={openCollectionPage}
        onOpenProduct={(p) => setSelectedProduct(p)}
        onNavigatePage={(page) => {
          if (
            page === 'bestsellers' ||
            page === 'sale' ||
            page === 'track-order' ||
            page === 'about' ||
            page === 'order' ||
            page === 'home'
          ) {
            navigateToPage(page);
          }
        }}
      />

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
        onBuyThisOnly={handleBuySingleFromBag}
        onProceedToBooking={() => {
          setBuyNowItem(null);
          setBuyNowFromBag(false);
          openOrderPage();
        }}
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
          onClick={() => openCollectionPage('all')}
          className={`flex flex-col items-center gap-0.5 text-[10px] uppercase tracking-wider ${
            activePage === 'collection' ? 'text-[#8A6D3B] font-medium' : 'text-[#5A554E]'
          }`}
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
