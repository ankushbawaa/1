import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Loader2, Send, X } from 'lucide-react';
import { Product } from '../types';
import { categoryToSlug } from './CollectionPage';
import { PatronPreference, REGION_PROFILES, detectTimeSlot } from './PersonalizedGreetingBar';

export const AURELIA_AVATAR_SRC = '/src/assets/images/aurelia_mascot_1798367228702.jpg';

const REGIONAL_SALUTATIONS: Record<string, string> = {
  punjab: 'Sat Sri Akal',
  hindi: 'Namaste',
  gujarat: 'Kem Cho',
  maharashtra: 'Namaskar',
  bengal: 'Nomoshkar',
  tamil: 'Vanakkam',
  south_telugu_kannada: 'Namaskaram',
  kerala: 'Namaskaram',
  global: 'Hello',
};

function buildAureliaWelcomeFallback(prefs: PatronPreference, userName?: string | null): string {
  const salutation = REGIONAL_SALUTATIONS[prefs.regionKey] || 'Hello';
  const firstName = (userName || '').trim().split(/\s+/)[0];
  const greetingPrefix = firstName ? `${salutation}, ${firstName}! ❤️` : `${salutation}! ❤️`;
  const city = (prefs.city || '').trim();
  const isDefaultHoshiarpur = !city || city.toLowerCase() === 'hoshiarpur';

  if (prefs.regionKey === 'punjab' && isDefaultHoshiarpur && !firstName) {
    return "Sat Sri Akal! ❤️ I'm Aurelia, your personal jewellery companion at Bawa & Co. Whether you're looking for something elegant, festive or uniquely yours, I'm here to help you find your perfect sparkle.";
  }

  const cityPhrase = city
    ? prefs.regionKey === 'punjab'
      ? ` — sending warm sparkle to ${city}`
      : ` for your look in ${city}`
    : '';

  return `${greetingPrefix} I'm Aurelia, your personal jewellery companion at Bawa & Co. Whether you're looking for something elegant, festive or uniquely yours${cityPhrase}, I'm here to help you find your perfect sparkle.`;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

interface SuggestedLink {
  key: string;
  label: string;
  type: 'product' | 'collection' | 'page';
  product?: Product;
  slug?: string;
  page?: string;
}

interface AIConciergeWidgetProps {
  open: boolean;
  onToggle: (next: boolean) => void;
  products: Product[];
  prefs: PatronPreference;
  userName?: string | null;
  onOpenCollection?: (slug: string) => void;
  onOpenProduct?: (product: Product) => void;
  onNavigatePage?: (page: string) => void;
}

function deriveSuggestedLinks(text: string, products: Product[]): SuggestedLink[] {
  const lower = text.toLowerCase();
  const links: SuggestedLink[] = [];
  const seen = new Set<string>();

  for (const p of products) {
    if (links.length >= 2) break;
    const nameLower = p.name.toLowerCase();
    const firstTwo = nameLower.split(/\s+/).slice(0, 2).join(' ');
    if (nameLower.length > 4 && (lower.includes(nameLower) || (firstTwo.length > 6 && lower.includes(firstTwo)))) {
      if (!seen.has(`p-${p.id}`)) {
        seen.add(`p-${p.id}`);
        links.push({
          key: `p-${p.id}`,
          label: `View ${p.name}`,
          type: 'product',
          product: p,
        });
      }
    }
  }

  const collectionTriggers: Array<{ match: RegExp; slug: string; label: string }> = [
    { match: /polki|kundan|bridal/i, slug: 'polki-kundan', label: 'Polki Kundan' },
    { match: /temple|antique gold/i, slug: 'temple-gold', label: 'Temple Gold' },
    { match: /meenakari|enamel|rose/i, slug: 'meenakari', label: 'Rose Meenakari' },
    { match: /pearl|chandbali/i, slug: 'pearl-drops', label: 'Pearl Drops' },
    { match: /oxidized|silver|daily/i, slug: 'oxidized-silver', label: 'Oxidized Silver' },
    { match: /festive|wedding|sangeet|shagun/i, slug: 'festive-edit', label: 'Festive Edit' },
  ];

  for (const t of collectionTriggers) {
    if (links.length >= 3) break;
    if (t.match.test(lower) && !seen.has(`c-${t.slug}`)) {
      seen.add(`c-${t.slug}`);
      links.push({
        key: `c-${t.slug}`,
        label: t.label,
        type: 'collection',
        slug: t.slug,
      });
    }
  }

  if (links.length < 3 && /track|order|awb|dispatch|shipping|delivery/i.test(lower)) {
    links.push({
      key: 'page-track',
      label: 'Track Order',
      type: 'page',
      page: 'track-order',
    });
  } else if (links.length < 3 && /bestseller|best seller|most loved|popular/i.test(lower)) {
    links.push({
      key: 'page-bestsellers',
      label: 'Best Sellers',
      type: 'page',
      page: 'bestsellers',
    });
  } else if (links.length < 3 && /sale|offer|discount|gift under/i.test(lower)) {
    links.push({
      key: 'page-sale',
      label: 'Offers & Sale',
      type: 'page',
      page: 'sale',
    });
  }

  return links;
}

export function AIConciergeWidget({
  open,
  onToggle,
  products,
  prefs,
  userName,
  onOpenCollection,
  onOpenProduct,
  onNavigatePage,
}: AIConciergeWidgetProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [dynamicWelcomeMap, setDynamicWelcomeMap] = useState<Record<string, string>>({});
  const fetchedKeysRef = useRef<Set<string>>(new Set());
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const welcomeKey = `${prefs.city}|${prefs.regionKey}|${prefs.mood}|${userName || ''}`;
  const fallbackWelcome = useMemo(
    () => buildAureliaWelcomeFallback(prefs, userName),
    [prefs, userName]
  );
  const activeWelcome = dynamicWelcomeMap[welcomeKey] || fallbackWelcome;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggle(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onToggle]);

  // Dynamically generate Aurelia's opening welcome tailored to the customer's city & language
  useEffect(() => {
    if (!open) return;
    if (fetchedKeysRef.current.has(welcomeKey)) return;
    fetchedKeysRef.current.add(welcomeKey);

    let cancelled = false;
    const controller = new AbortController();
    const matchedRegion =
      REGION_PROFILES.find((r) => r.key === prefs.regionKey) || REGION_PROFILES[0];

    const fetchWelcome = async () => {
      try {
        const res = await fetch('/api/ai/greeting', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            purpose: 'aurelia_welcome',
            userName: userName || '',
            city: prefs.city,
            language: matchedRegion.language,
            mood: prefs.mood,
            timeSlot: detectTimeSlot(),
          }),
        });
        if (!res.ok) {
          fetchedKeysRef.current.delete(welcomeKey);
          return;
        }
        const data = (await res.json()) as { salutation?: string; line?: string };
        const sal = String(data.salutation || '').trim().replace(/[!?.]+$/, '');
        const line = String(data.line || '').trim();
        if (!cancelled && sal && line) {
          setDynamicWelcomeMap((prev) => ({
            ...prev,
            [welcomeKey]: `${sal}! ❤️ ${line}`,
          }));
        }
      } catch {
        fetchedKeysRef.current.delete(welcomeKey);
      }
    };

    void fetchWelcome();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, welcomeKey, prefs.city, prefs.regionKey, prefs.mood, userName]);

  const catalogSummary = useMemo(
    () =>
      products.slice(0, 18).map((p) => ({
        name: p.name,
        category: p.category,
        slug: categoryToSlug(p.category),
        price: p.price,
        weightGrams: p.weightGrams,
        material: p.material,
        finishes: (p.finishes || []).map((f) => f.label).slice(0, 4),
      })),
    [products]
  );

  const sendMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || loading) return;
    setErrorMsg('');
    setInput('');

    const nextHistory: ChatMessage[] = [...messages, { role: 'user', text: clean }];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await fetch('/api/ai/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(-8),
          context: {
            userName: userName || '',
            city: prefs.city,
            language: prefs.language,
            mood: prefs.mood,
            catalog: catalogSummary,
          },
        }),
      });

      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        setErrorMsg(
          data.error ||
            'Aurelia is taking a brief pause right now. Please try again in a moment.'
        );
        return;
      }

      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply! }]);
    } catch {
      setErrorMsg('Could not reach Aurelia right now. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleLinkClick = (link: SuggestedLink) => {
    if (link.type === 'product' && link.product && onOpenProduct) {
      onOpenProduct(link.product);
      return;
    }
    if (link.type === 'collection' && link.slug && onOpenCollection) {
      onOpenCollection(link.slug);
      return;
    }
    if (link.type === 'page' && link.page && onNavigatePage) {
      onNavigatePage(link.page);
    }
  };

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="Aurelia — Your Personal Jewellery Assistant"
          className="fixed bottom-[148px] right-3 sm:right-5 z-50 w-[min(392px,calc(100vw-1.5rem))] h-[min(560px,calc(100vh-10.5rem))] bg-[#FFFFFF] border border-[#C8A86B]/70 shadow-[0_20px_60px_rgba(20,19,17,0.28)] flex flex-col overflow-hidden"
        >
          {/* Aurelia Signature Header */}
          <div className="relative bg-[#5C1D24] text-[#F8F6F1] px-5 pt-4 pb-4 border-b border-[#C8A86B]/50 shrink-0 overflow-hidden">
            {/* Soft champagne radial sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-12 w-44 h-44 rounded-full bg-[#C8A86B]/18 blur-2xl"
            />
            <div className="relative flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0 aurelia-float">
                  <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#C8A86B] bg-[#F4EFE6] shadow-lg">
                    <img
                      src={AURELIA_AVATAR_SRC}
                      alt="Aurelia, personal jewellery stylist at Bawa & Co."
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top scale-[1.06]"
                    />
                  </div>
                  {/* Subtle golden jhumka glints */}
                  <span
                    aria-hidden="true"
                    className="aurelia-twinkle absolute top-1 -right-0.5 w-2 h-2 rounded-full bg-[#F5DE9E]"
                  />
                  <span
                    aria-hidden="true"
                    className="aurelia-twinkle-delayed absolute bottom-2 -left-1 w-1.5 h-1.5 rounded-full bg-[#E8C87A]"
                  />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h2 className="font-serif text-xl tracking-[0.14em] text-[#F8F6F1] leading-none">
                    AURELIA
                  </h2>
                  <p className="font-serif italic text-xs text-[#F1DEC0] leading-snug">
                    Your Personal Jewellery Assistant
                  </p>
                  <p className="text-[10.5px] text-[#E6D4B8]/90 tracking-[0.03em] pt-0.5">
                    Always here, just for you ♡
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggle(false)}
                aria-label="Close Aurelia"
                className="self-start w-8 h-8 flex items-center justify-center text-[#F1DEC0] hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Conversation Canvas */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#F8F6F1]">
            {/* Welcome Card featuring Aurelia's exact introduction */}
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-full overflow-hidden border border-[#C8A86B]/80 bg-[#F4EFE6] shrink-0 mt-0.5">
                <img
                  src={AURELIA_AVATAR_SRC}
                  alt="Aurelia"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top scale-[1.08]"
                />
              </div>
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] px-3.5 py-3 text-[12.5px] text-[#141311] leading-[1.65] shadow-[0_2px_8px_rgba(20,19,17,0.03)]">
                {activeWelcome}
              </div>
            </div>

            {/* Elegant Quick-Action Suggestions */}
            {messages.length === 0 && (
              <div className="pl-10 space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenCollection) {
                      onOpenCollection('all');
                      onToggle(false);
                    } else {
                      void sendMessage('Show me your signature jewellery collections.');
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors text-left"
                >
                  <span>Explore Collections</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void sendMessage(
                      'Help me find my perfect handmade jhumka based on comfort, occasion, and style.'
                    )
                  }
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors text-left"
                >
                  <span>Find My Perfect Jhumka</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void sendMessage(
                      'Give me personalised styling suggestions for sarees, suits, and festive outfits.'
                    )
                  }
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors text-left"
                >
                  <span>Styling Suggestions</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => inputRef.current?.focus()}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F4EFE6] border border-[#C8A86B]/60 text-xs font-medium text-[#141311] hover:border-[#8A6D3B] transition-colors text-left"
                >
                  <span>Ask Aurelia</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Chat Stream */}
            {messages.map((msg, idx) => {
              if (msg.role === 'user') {
                return (
                  <div key={`ai-msg-${idx}`} className="flex justify-end">
                    <div className="max-w-[82%] px-3.5 py-2.5 bg-[#5C1D24] text-[#F8F6F1] text-[12.5px] leading-relaxed whitespace-pre-wrap">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              const links = deriveSuggestedLinks(msg.text, products);
              return (
                <div key={`ai-msg-${idx}`} className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-full overflow-hidden border border-[#C8A86B]/80 bg-[#F4EFE6] shrink-0 mt-0.5">
                    <img
                      src={AURELIA_AVATAR_SRC}
                      alt="Aurelia"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top scale-[1.08]"
                    />
                  </div>
                  <div className="max-w-[84%] space-y-2">
                    <div className="px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-[12.5px] text-[#141311] leading-[1.65] whitespace-pre-wrap">
                      {msg.text}
                    </div>
                    {links.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {links.map((link) => (
                          <button
                            key={link.key}
                            type="button"
                            onClick={() => handleLinkClick(link)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FFFFFF] border border-[#C8A86B]/70 text-[11px] text-[#8A6D3B] hover:border-[#8A6D3B] hover:text-[#141311] transition-colors"
                          >
                            {link.label}
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full overflow-hidden border border-[#C8A86B]/80 bg-[#F4EFE6] shrink-0 aurelia-float">
                  <img
                    src={AURELIA_AVATAR_SRC}
                    alt="Aurelia"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top scale-[1.08]"
                  />
                </div>
                <div className="px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#5A554E] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8A6D3B]" aria-hidden="true" />
                  Aurelia is curating your pick…
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 bg-[#FDF2F2] border border-[#E8BDBD] text-[11px] text-[#8C2D2D] leading-snug">
                {errorMsg}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 bg-[#FFFFFF] border-t border-[#DDD8CF] flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, 400))}
              placeholder="Ask Aurelia about outfits, gifting, or designs…"
              aria-label="Message Aurelia"
              className="flex-1 min-w-0 h-10 px-3 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] placeholder:text-[#767067] focus:border-[#8A6D3B] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message to Aurelia"
              className="h-10 px-3.5 bg-[#141311] text-[#F8F6F1] hover:bg-[#8A6D3B] disabled:opacity-45 transition-colors inline-flex items-center justify-center shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Corner Aurelia Avatar Launcher stacked cleanly above WhatsApp button */}
      <button
        type="button"
        onClick={() => onToggle(!open)}
        aria-label={open ? 'Close Aurelia' : 'Chat with Aurelia'}
        title="Aurelia — Always here, just for you ♡"
        className={`group fixed bottom-20 right-4 sm:right-5 z-40 w-14 h-14 rounded-full border-2 border-[#C8A86B] overflow-hidden bg-[#F4EFE6] transition-transform duration-300 hover:scale-105 ${
          open ? 'shadow-xl' : 'aurelia-float aurelia-glow'
        }`}
      >
        {open ? (
          <span className="w-full h-full flex items-center justify-center bg-[#5C1D24] text-[#F8F6F1]">
            <X className="w-5 h-5" aria-hidden="true" />
          </span>
        ) : (
          <img
            src={AURELIA_AVATAR_SRC}
            alt="Chat with Aurelia"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top scale-[1.08] transition-transform duration-500 group-hover:scale-[1.14]"
          />
        )}
      </button>
    </>
  );
}
