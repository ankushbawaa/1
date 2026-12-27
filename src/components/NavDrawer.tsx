import { useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  Camera,
  ClipboardList,
  Cloud,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Gift,
  Heart,
  Home,
  Info,
  Instagram,
  Linkedin,
  LogOut,
  Mail,
  MessageCircle,
  MessageSquare,
  PackageSearch,
  Settings,
  ShoppingBag,
  Sparkles,
  Tag,
  UserCircle2,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl, INSTAGRAM_URL, LINKEDIN_URL } from '../data/products';
import { ADMIN_EMAIL } from '../lib/firebase';
import type { AdminDrawerTab } from './OrdersAdminDrawer';
import { PWAInstallButton } from './PWAInstallButton';

export type NavPageRoute =
  | 'home'
  | 'collection'
  | 'bestsellers'
  | 'sale'
  | 'track-order'
  | 'about'
  | 'order'
  | 'policies'
  | 'feedback'
  | 'unsubscribe';

interface NavDrawerProps {
  open: boolean;
  activePage: NavPageRoute;
  user: User | null;
  bagCount: number;
  wishlistCount: number;
  contactPhone: string;
  onClose: () => void;
  onNavigatePage: (page: NavPageRoute) => void;
  onNavigateSection: (sectionId: string) => void;
  onOpenBag: () => void;
  onOpenWishlist: () => void;
  onOpenOrdersTab: (tab: AdminDrawerTab) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function NavDrawer({
  open,
  activePage,
  user,
  bagCount,
  wishlistCount,
  contactPhone,
  onClose,
  onNavigatePage,
  onNavigateSection,
  onOpenBag,
  onOpenWishlist,
  onOpenOrdersTab,
  onSignIn,
  onSignOut,
}: NavDrawerProps) {
  const isAdmin =
    Boolean(user) &&
    user?.email === ADMIN_EMAIL &&
    Boolean(user?.emailVerified);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const whatsappUrl = buildWhatsAppUrl(
    contactPhone,
    'Hello Bawa & Co., I would like assistance with your jhumka collection.'
  );

  const navItems: {
    label: string;
    desc: string;
    icon: typeof Home;
    active?: boolean;
    action: () => void;
  }[] = [
    {
      label: 'Home',
      desc: 'Maison Aurelle flagship storefront',
      icon: Home,
      active: activePage === 'home',
      action: () => {
        onClose();
        onNavigatePage('home');
      },
    },
    {
      label: 'Collections',
      desc: 'Polki Kundan, Temple Gold, Meenakari & Pearls',
      icon: Sparkles,
      active: activePage === 'collection',
      action: () => {
        onClose();
        onNavigatePage('collection');
      },
    },
    {
      label: 'Best Sellers',
      desc: 'Most-loved signature jhumkas',
      icon: Sparkles,
      active: activePage === 'bestsellers',
      action: () => {
        onClose();
        onNavigatePage('bestsellers');
      },
    },
    {
      label: 'Sale',
      desc: 'Seasonal edit & direct atelier savings',
      icon: Tag,
      active: activePage === 'sale',
      action: () => {
        onClose();
        onNavigatePage('sale');
      },
    },
    {
      label: 'Saved Wishlist',
      desc: `${wishlistCount} ${wishlistCount === 1 ? 'pair' : 'pairs'} saved`,
      icon: Heart,
      action: () => {
        onClose();
        onOpenWishlist();
      },
    },
    {
      label: 'Order & Payment',
      desc: 'Book order with Razorpay, COD, or WhatsApp',
      icon: CreditCard,
      active: activePage === 'order',
      action: () => {
        onClose();
        onNavigatePage('order');
      },
    },
    {
      label: 'Track Order',
      desc: 'Look up by Order ID or AWB number',
      icon: PackageSearch,
      active: activePage === 'track-order',
      action: () => {
        onClose();
        onNavigatePage('track-order');
      },
    },
    {
      label: 'About Us',
      desc: 'Our house, craft & studio contact',
      icon: Info,
      active: activePage === 'about',
      action: () => {
        onClose();
        onNavigatePage('about');
      },
    },
    {
      label: 'Policies & Care',
      desc: 'Shipping, returns, warranty & privacy',
      icon: FileText,
      active: activePage === 'policies',
      action: () => {
        onClose();
        onNavigatePage('policies');
      },
    },
    {
      label: 'Order History',
      desc: 'Saved receipts & account orders',
      icon: ClipboardList,
      action: () => {
        onClose();
        onOpenOrdersTab('orders');
      },
    },
    {
      label: 'Customer Reviews',
      desc: 'Read & share buyer feedback',
      icon: MessageSquare,
      action: () => {
        onClose();
        onNavigateSection('reviews');
      },
    },
    {
      label: 'Your Bag',
      desc: `${bagCount} ${bagCount === 1 ? 'item' : 'items'} selected`,
      icon: ShoppingBag,
      action: () => {
        onClose();
        onOpenBag();
      },
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141311]/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Store navigation menu"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm h-full bg-[#F8F6F1] border-l border-[#DDD8CF] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#DDD8CF]">
          <div>
            <p className="font-serif text-2xl text-[#141311] leading-none">
              Bawa &amp; Co.
            </p>
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#5A554E] mt-1.5">
              Maison Aurelle
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="w-10 h-10 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className={`w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] transition-colors ${
                  item.active ? 'bg-[#EFEDE7]' : 'hover:bg-[#EFEDE7]/70'
                }`}
              >
                <Icon className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
                <div className="min-w-0">
                  <span className="block text-sm font-medium leading-snug">
                    {item.label}
                  </span>
                  <span className="block text-xs text-[#5A554E] mt-0.5">
                    {item.desc}
                  </span>
                </div>
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-[#DDD8CF] space-y-0.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7]/70 transition-colors"
            >
              <MessageCircle className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
              <div className="min-w-0">
                <span className="block text-sm font-medium leading-snug">
                  WhatsApp Concierge
                </span>
                <span className="block text-xs text-[#5A554E] mt-0.5 tabular-nums">
                  {contactPhone}
                </span>
              </div>
            </a>

            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7]/70 transition-colors"
            >
              <Instagram className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
              <div className="min-w-0">
                <span className="block text-sm font-medium leading-snug">
                  Instagram
                </span>
                <span className="block text-xs text-[#5A554E] mt-0.5">
                  @bawaandco
                </span>
              </div>
            </a>

            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7]/70 transition-colors"
            >
              <Linkedin className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
              <div className="min-w-0">
                <span className="block text-sm font-medium leading-snug">
                  LinkedIn
                </span>
                <span className="block text-xs text-[#5A554E] mt-0.5">
                  Bawa &amp; Co.
                </span>
              </div>
            </a>

            <PWAInstallButton variant="drawer" />
          </div>

          {isAdmin && (
            <div className="pt-4 mt-4 border-t border-[#DDD8CF] space-y-1">
              <p className="px-4 text-[11px] uppercase tracking-[0.16em] text-[#8A6D3B] mb-1">
                Owner Controls
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('loyalty');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <Gift className="w-4 h-4 mt-0.5 text-[#5C1D24] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    Customer Loyalty &amp; Rewards
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    30-day retention, birthday gifts &amp; coupons
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('tryon');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <Camera className="w-4 h-4 mt-0.5 text-[#5C1D24] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    Virtual Try-On Manager
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    Transparent PNG cutouts, 3D GLB &amp; ear anchor fit
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('communications');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <Mail className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    Customer Email Centre
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    Automated emails, feedback inbox &amp; templates
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('oms');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <ClipboardList className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    Order Management &amp; Dispatch
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    Excel registers, checkboxes, AWB &amp; staff log
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('workspace');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <Cloud className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    Drive &amp; Gmail Workspace
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    Invoice cloud folder, atelier drive &amp; customer mailer
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('invoices');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    GST Invoices &amp; Tax Registers
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    Tax reports, sequential numbering &amp; GSTR-1 register
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('catalog');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <ShoppingBag className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    Edit &amp; Add Products
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    Add photos, stock, sale prices &amp; finishes
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrdersTab('settings');
                }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <Settings className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
                <div>
                  <span className="block text-sm font-medium">
                    Store, Coupons &amp; Razorpay
                  </span>
                  <span className="block text-xs text-[#5A554E]">
                    Headlines, promo codes &amp; payment link
                  </span>
                </div>
              </button>
            </div>
          )}
        </nav>

        <div className="border-t border-[#DDD8CF] bg-[#FFFFFF] px-6 py-5 space-y-3">
          {user ? (
            <>
              <div className="flex items-center gap-3">
                <UserCircle2 className="w-5 h-5 text-[#8A6D3B] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#141311] truncate">
                    {user.displayName || 'Account'}
                  </p>
                  <p className="text-[11px] text-[#5A554E] truncate">
                    {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
                className="w-full py-2.5 px-4 border border-[#DDD8CF] text-xs tracking-[0.06em] uppercase font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors flex items-center justify-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignIn();
              }}
              className="w-full py-2.5 px-4 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
