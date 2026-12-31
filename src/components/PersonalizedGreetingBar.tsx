import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, LocateFixed, MapPin, RefreshCw, X } from 'lucide-react';

export interface PatronPreference {
  city: string;
  regionKey: string;
  language: string;
  mood: string;
}

interface RegionProfile {
  key: string;
  label: string;
  language: string;
  salutations: string[];
  morningLines: string[];
  afternoonLines: string[];
  eveningLines: string[];
  nightLines: string[];
}

export const REGION_PROFILES: RegionProfile[] = [
  {
    key: 'punjab',
    label: 'Punjab (Hoshiarpur / Chandigarh / Ludhiana)',
    language: 'Punjabi',
    salutations: ['Sat Sri Akal', 'Jee Aayan Nu'],
    morningLines: [
      'Bawa & Co., Hoshiarpur vich tuhada dil ton swagat hai. Hathan naal bane, 100% mahila karigaran de jhumke dekho.',
      'Ajj da din khushiyan bharya hove — apni pasand mutabik customize hon wale khaas jhumke chuno.',
    ],
    afternoonLines: [
      'Hoshiarpur ton pyar naal — halka, araamdayak te hathan naal banaya jhumka joda tuhadi udeek kar riha hai.',
      'Aaram naal apna samay lao te Bawa & Co. di nawi collection dekho.',
    ],
    eveningLines: [
      'Kise khaas mehfil lai ya rozana de shringar lai, apni poshak naal mel khanda joda chuno.',
      'Har joda limited edition hai — sade karigar parivar wallon bareeki naal banaya gaya.',
    ],
    nightLines: [
      'Shanti naal apni pasand de jhumke wishlist vich sambh lao.',
      'Tuhadi muskaan te shaandar shringar lai — Hoshiarpur ton seedhe tuhade ghar tak.',
    ],
  },
  {
    key: 'hindi',
    label: 'Delhi / UP / Rajasthan / MP / Bihar / Haryana',
    language: 'Hindi / Hinglish',
    salutations: ['Namaste', 'Ram Ram', 'Pranaam'],
    morningLines: [
      'Aapka din shandar ho! Dekhiye 100% women artisans ke haath se bane customizable jhumke.',
      'Subah ki khushboo ke saath apni ethnic wardrobe ke liye ek khaas jhumka pair chuniye.',
    ],
    afternoonLines: [
      'Lunch break mein thoda relax kijiye — saath mein hamari nayi handmade collection explore kijiye.',
      'Kaam ke beech ek chhota break banta hai — apni vibe ke mutaabik custom pair dhoondhiye.',
    ],
    eveningLines: [
      'Shaam khubsurat ho! Kisi bhi outfit ko royal touch dene ke liye handmade jhumke ready hain.',
      'Aaj ka mood celebratory hai — lightweight polki, pearl aur meenakari drops dekhiye.',
    ],
    nightLines: [
      'Aaraam se shaant shaam mein apni wishlist bana lijiye — har piece limited edition hai.',
      'Shubh raatri — kal ke look ke liye personalized handcrafted jhumke pehle hi save kijiye.',
    ],
  },
  {
    key: 'gujarat',
    label: 'Gujarat (Ahmedabad / Surat / Vadodara / Rajkot)',
    language: 'Gujarati / Hinglish',
    salutations: ['Kem Cho', 'Jay Shree Krishna', 'Namaste'],
    morningLines: [
      'Savar saras thay! Tamari pasand pramane customize thayela 100% women-crafted jhumkas juo.',
      'Aaje kai khas pehrevanu che? Explore fresh hand-finished jhumkas from our Gujarat workshops.',
    ],
    afternoonLines: [
      'Lunch pachi thodo relax time — Bawa & Co. na handmade jhumka designs scroll karo.',
      'Maja ma? Light-weight & customizable ethnic pairs tamara mood pramane ready che.',
    ],
    eveningLines: [
      'Saanj ni chamak mate ek royal handmade pair — tamara dress sathe perfect match thase.',
      'Garba ho ke family dinner, hand-set kundan ane pearls tame badha ma chamaksho.',
    ],
    nightLines: [
      'Shanti thi aaje tamari wishlist bharo — harek piece prem thi mahila karigaro e banavyo che.',
      'Shubh raatri — tamara special moments mate ek unique pair pasand kari lo.',
    ],
  },
  {
    key: 'maharashtra',
    label: 'Maharashtra (Mumbai / Pune / Nagpur)',
    language: 'Marathi / Hinglish',
    salutations: ['Namaskar', 'Kasa aahat', 'Swagat aahe'],
    morningLines: [
      'Shubh sakal! 100% mahila karigiranni hatane banavlele customizable jhumke paha.',
      'Aaj tumchya sadi kiwa kurta sathi ek sundar limited-edition jhumka pair shodha.',
    ],
    afternoonLines: [
      'Lunch break madhe thoda break ghya — Bawa & Co. che halke aani royal jhumke bagha.',
      'Kaamaachya ghai madhe thoda shant vel — tumchya mood pramane handmade design nivda.',
    ],
    eveningLines: [
      'Sandhyakali ek khas look hava aahe ka? Pearl ani meenakari drops tumchyasathi tayar aahet.',
      'Tumcha aandar festive aahe — hand-crafted elegance je tumchyawar khup chhan disel.',
    ],
    nightLines: [
      'Shubh ratri! Navin utsavasathi tumche avadte handmade jhumke wishlist madhe save kara.',
      'Shaant velat tumchya aglya occasion sathi perfect pair nivdun theva.',
    ],
  },
  {
    key: 'bengal',
    label: 'West Bengal (Kolkata / Siliguri)',
    language: 'Bengali / Hinglish',
    salutations: ['Nomoshkar', 'Kemon achen', 'Shubho'],
    morningLines: [
      'Shubho shokal! 100% mohila shilpider haate toiri customizable jhumka dekhun.',
      'Aajker shaj-er jonyo ekta ananya handmade jhumka jora khuje nin.',
    ],
    afternoonLines: [
      'Dupurer lunch-er por ektu bishram — shathe Bawa & Co.-r haater kaaj scroll korun.',
      'Halka ar comfortable ethnic jhumka — apnar proyojon moton custom-made.',
    ],
    eveningLines: [
      'Shondhyar aloy shajun — hand-wired pearl ar kundan drops apnar jonyo toiri.',
      'Ekta bisesh muhurter jonyo royal Bengal-friendly silk saree pairings dekhe nin.',
    ],
    nightLines: [
      'Shubho ratri! Agami utsaber jonyo pochhonder jhumka wishlist-e rekhe din.',
      'Bhalo ghum hok — nijer mood moton artisan elegance khuje nin.',
    ],
  },
  {
    key: 'tamil',
    label: 'Tamil Nadu (Chennai / Coimbatore / Madurai)',
    language: 'Tamil / English',
    salutations: ['Vanakkam', 'Eppadi irukkeenga', 'Nalvaravu'],
    morningLines: [
      'Kaalai vanakkam! Explore customizable handmade jhumkas crafted 100% by women artisans.',
      'Pairing with a Kanjeevaram today? Hand-finished antique temple drops are waiting for you.',
    ],
    afternoonLines: [
      'Take a calm lunch break — browse lightweight, women-crafted heirloom pairs curated for your mood.',
      'Enjoy a quiet afternoon scroll through our limited-edition temple & pearl jhumkas.',
    ],
    eveningLines: [
      'Maalai vanakkam! Discover statement domes balanced comfortably for festive evenings.',
      'Add a timeless handmade touch to tonight’s gathering with custom finishing.',
    ],
    nightLines: [
      'Iravu vanakkam! Save your favourite handcrafted pieces for upcoming celebrations.',
      'Peaceful evening browsing — every piece supports 100% women-led Karigari.',
    ],
  },
  {
    key: 'south_telugu_kannada',
    label: 'Telangana / AP / Karnataka (Hyderabad / Bengaluru)',
    language: 'Telugu / Kannada / English',
    salutations: ['Namaskaram', 'Namaskara', 'Hello'],
    morningLines: [
      'Good morning! Discover personalized handmade jhumkas crafted 100% by skilled women artisans.',
      'Start the day with effortless ethnic elegance — custom-balanced to match your favourite saree.',
    ],
    afternoonLines: [
      'Enjoying lunch? Take a relaxing break and explore our lightweight everyday & festive drops.',
      'A mid-day smile for you — customize colours, beads, and finishes directly with our concierge.',
    ],
    eveningLines: [
      'Good evening! Step out in confidence with limited-edition handcrafted kundan & pearl bells.',
      'Tailored for expressive women who cherish pure heritage over factory sameness.',
    ],
    nightLines: [
      'Unwind peacefully and bookmark your favourite handcrafted pairs for the next celebration.',
      'Good night — handcrafted heirloom beauty, 100% powered by women hands.',
    ],
  },
  {
    key: 'kerala',
    label: 'Kerala (Kochi / Trivandrum)',
    language: 'Malayalam / English',
    salutations: ['Namaskaram', 'Sughamano', 'Welcome'],
    morningLines: [
      'Suprabhatham! Handcrafted, customizable jhumkas created 100% by women artisans await you.',
      'Pairing with Kasavu or silk? Discover timeless gold & pearl drops shaped by hand.',
    ],
    afternoonLines: [
      'Relax over lunch and browse delicate, comfortable heirloom silhouettes made for real moments.',
      'A gentle afternoon scroll — discover pieces crafted with patience and dignity.',
    ],
    eveningLines: [
      'Good evening! Elevate your festive look with custom-matched antique jhumkas.',
      'Every piece carries a personal story — ask our AI stylist for outfit pairing ideas.',
    ],
    nightLines: [
      'Shubharathri! Save your favourite handmade drops for upcoming family occasions.',
      'Rest easy knowing every order supports 100% women-sector craft livelihoods.',
    ],
  },
  {
    key: 'global',
    label: 'Other / Pan-India / English',
    language: 'English / Hinglish',
    salutations: ['Namaste', 'Hello', 'Warm welcome'],
    morningLines: [
      'Start your morning with timeless elegance — explore personalized handmade jhumkas crafted 100% by women artisans.',
      'Every celebration deserves an heirloom made just for your mood and outfit.',
    ],
    afternoonLines: [
      'Lunch break scroll? Take a peaceful moment to discover our customizable, lightweight jhumkas.',
      'Hope your afternoon feels bright — ask our AI concierge for effortless styling suggestions.',
    ],
    eveningLines: [
      'Good evening! Find a hand-finished limited-edition pair that makes your outfit shine.',
      'Tradition meets personal expression — handcrafted exclusively in small batches by women.',
    ],
    nightLines: [
      'Unwind with artisanal beauty — save your favourite jhumkas for your next special moment.',
      'Good night — handmade jhumkas created with care, 100% powered by women.',
    ],
  },
];

export const MOOD_OPTIONS = [
  'Happy',
  'Festive',
  'Relaxed',
  'Celebrating',
  'Curious',
  'Tired',
] as const;

const MOOD_NOTES: Record<string, string> = {
  Happy: 'Fresh pearl & meenakari pairings curated for bright days.',
  Festive: 'Polki kundan and temple gold chosen for celebrations.',
  Relaxed: 'Lightweight everyday silhouettes for effortless comfort.',
  Celebrating: 'Heirloom limited-edition pairs made to mark milestones.',
  Curious: 'Ask our stylist to match any saree, suit, or occasion.',
  Tired: 'Unwind at your own pace — every piece is crafted with care.',
};

const STORAGE_KEY = 'bawa_patron_prefs_v1';
const MANUAL_LOCATION_KEY = 'bawa_patron_prefs_manual_v1';
const LAST_SEED_KEY = 'bawa_greeting_seed_v1';

export function detectTimeSlot(): 'morning' | 'afternoon' | 'evening' | 'night' {
  const nowIstHour = Number(
    new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date())
  );
  if (nowIstHour >= 5 && nowIstHour < 12) return 'morning';
  if (nowIstHour >= 12 && nowIstHour < 17) return 'afternoon';
  if (nowIstHour >= 17 && nowIstHour < 21) return 'evening';
  return 'night';
}

export function inferRegionKeyFromCity(city: string): string {
  const c = city.toLowerCase();
  if (/hoshiarpur|chandigarh|ludhiana|amritsar|jalandhar|patiala|mohali|punjab|bathinda|pathankot|phagwara|kapurthala|firozpur|moga|sangrur|barnala|gurdaspur|rupnagar|ropar/.test(c)) {
    return 'punjab';
  }
  if (/ahmedabad|surat|vadodara|rajkot|gandhinagar|gujarat|baroda|bhavnagar|jamnagar|junagadh|anand|nadiad|bharuch|navsari/.test(c)) {
    return 'gujarat';
  }
  if (/mumbai|pune|nagpur|thane|nashik|maharashtra|kolhapur|aurangabad|chhatrapati sambhajinagar|solapur|navi mumbai|satara|sangli/.test(c)) {
    return 'maharashtra';
  }
  if (/kolkata|siliguri|howrah|durgapur|west bengal|bengal|asansol|kharagpur|darjeeling/.test(c)) {
    return 'bengal';
  }
  if (/chennai|coimbatore|madurai|trichy|tiruchirappalli|salem|tamil nadu|tamil|erode|vellore|tirunelveli/.test(c)) {
    return 'tamil';
  }
  if (/hyderabad|bengaluru|bangalore|mysuru|mysore|visakhapatnam|vijayawada|telangana|karnataka|andhra pradesh|andhra|mangaluru|mangalore|warangal|hubballi|hubli/.test(c)) {
    return 'south_telugu_kannada';
  }
  if (/kochi|trivandrum|thiruvananthapuram|kozhikode|thrissur|kerala|kollam|kannur|alappuzha|ernakulam/.test(c)) {
    return 'kerala';
  }
  if (/delhi|noida|gurgaon|gurugram|jaipur|lucknow|kanpur|indore|bhopal|patna|agra|varanasi|dehradun|shimla|faridabad|ghaziabad|udaipur|jodhpur|kota|ajmer|prayagraj|allahabad|meerut|gwalior|jabalpur|ranchi|raipur|uttar pradesh|madhya pradesh|himachal pradesh|himachal|uttarakhand|jharkhand|chhattisgarh|rajasthan|bihar|haryana/.test(c)) {
    return 'hindi';
  }
  return 'global';
}

export function loadPatronPreferences(): PatronPreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PatronPreference>;
      if (parsed.regionKey) {
        return {
          city: String(parsed.city || 'Hoshiarpur'),
          regionKey: String(parsed.regionKey),
          language: String(parsed.language || 'Punjabi'),
          mood: String(parsed.mood || 'Happy'),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    city: 'Hoshiarpur',
    regionKey: 'punjab',
    language: 'Punjabi',
    mood: 'Happy',
  };
}

interface PersonalizedGreetingBarProps {
  userName?: string | null;
  isSignedIn: boolean;
  prefs: PatronPreference;
  onUpdatePrefs: (next: PatronPreference) => void;
  onOpenAi: () => void;
}

const QUICK_CITIES = [
  'Hoshiarpur',
  'Amritsar',
  'Chandigarh',
  'Delhi',
  'Jaipur',
  'Mumbai',
  'Ahmedabad',
  'Kolkata',
  'Bengaluru',
  'Chennai',
];

export function PersonalizedGreetingBar({
  userName,
  isSignedIn,
  prefs,
  onUpdatePrefs,
  onOpenAi,
}: PersonalizedGreetingBarProps) {
  const [seed, setSeed] = useState<number>(() => {
    try {
      const prev = Number(window.localStorage.getItem(LAST_SEED_KEY) || '0');
      const next = prev + 1;
      window.localStorage.setItem(LAST_SEED_KEY, String(next));
      return next;
    } catch {
      return Date.now();
    }
  });
  const [editing, setEditing] = useState(false);
  const [cityDraft, setCityDraft] = useState(prefs.city);
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [dynamicGreeting, setDynamicGreeting] = useState<{
    salutation: string;
    line: string;
    forKey: string;
  } | null>(null);
  const [loadingDynamic, setLoadingDynamic] = useState(false);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [locationHint, setLocationHint] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const autoDetectRanRef = useRef(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const detectFromDevice = useCallback(
    async (manualTrigger: boolean) => {
      if (typeof window === 'undefined' || !('geolocation' in navigator)) {
        if (manualTrigger) {
          setLocationHint('Location detection is unavailable on this browser.');
        }
        return;
      }

      setDetectingLocation(true);
      if (manualTrigger) setLocationHint('');

      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: manualTrigger ? 0 : 600000,
          });
        });

        const { latitude, longitude } = position.coords;
        const res = await fetch(
          `/api/location/reverse?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(
            longitude
          )}`
        );
        if (!res.ok) {
          if (manualTrigger) {
            setLocationHint('Could not identify your city. You can choose it below.');
          }
          return;
        }
        const data = (await res.json()) as {
          city?: string;
          state?: string;
          country?: string;
        };
        const detectedCity = String(data.city || '').trim();
        if (!detectedCity) return;

        const matchInput = `${detectedCity} ${data.state || ''}`.trim();
        const nextRegionKey = inferRegionKeyFromCity(matchInput);
        const matched = REGION_PROFILES.find((r) => r.key === nextRegionKey) || REGION_PROFILES[0];
        const next: PatronPreference = {
          ...prefsRef.current,
          city: detectedCity,
          regionKey: matched.key,
          language: matched.language,
        };

        setCityDraft(detectedCity);
        onUpdatePrefs(next);
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          if (manualTrigger) {
            window.localStorage.removeItem(MANUAL_LOCATION_KEY);
          }
        } catch {
          // ignore storage errors
        }
        setSeed((s) => s + 1);
        setRefreshTick((t) => t + 1);
        if (manualTrigger) {
          setLocationHint(`Detected ${detectedCity}${data.state ? `, ${data.state}` : ''}`);
        }
      } catch {
        if (manualTrigger) {
          setLocationHint('Location permission was declined. Keeping your current city.');
        }
      } finally {
        setDetectingLocation(false);
      }
    },
    [onUpdatePrefs]
  );

  // Automatically detect the customer's city from their device once on first visit
  // (skipped if they have previously chosen/pinned a city manually).
  useEffect(() => {
    if (autoDetectRanRef.current) return;
    autoDetectRanRef.current = true;
    let hasManualChoice = false;
    try {
      hasManualChoice = Boolean(window.localStorage.getItem(MANUAL_LOCATION_KEY));
    } catch {
      // ignore storage errors
    }
    if (!hasManualChoice) {
      void detectFromDevice(false);
    }
  }, [detectFromDevice]);

  // Trigger a fresh unique greeting every time a user logs in via Google
  useEffect(() => {
    if (isSignedIn) {
      setDismissedBanner(false);
      setSeed((prev) => {
        const next = prev + 1;
        try {
          window.localStorage.setItem(LAST_SEED_KEY, String(next));
        } catch {
          // ignore
        }
        return next;
      });
      setRefreshTick((t) => t + 1);
    }
  }, [isSignedIn, userName]);

  const region = useMemo(
    () => REGION_PROFILES.find((r) => r.key === prefs.regionKey) || REGION_PROFILES[0],
    [prefs.regionKey]
  );

  const fallbackGreeting = useMemo(() => {
    const slot = detectTimeSlot();
    const lines =
      slot === 'morning'
        ? region.morningLines
        : slot === 'afternoon'
          ? region.afternoonLines
          : slot === 'evening'
            ? region.eveningLines
            : region.nightLines;
    const salutation = region.salutations[Math.abs(seed) % region.salutations.length];
    const baseLine = lines[Math.abs(seed * 3 + 1) % lines.length];
    const citySuffix =
      prefs.city && !baseLine.toLowerCase().includes(prefs.city.toLowerCase())
        ? `${prefs.city} ton — ${baseLine.charAt(0).toLowerCase()}${baseLine.slice(1)}`
        : baseLine;
    return {
      salutation,
      line:
        region.key === 'punjab'
          ? citySuffix
          : prefs.city && !baseLine.toLowerCase().includes(prefs.city.toLowerCase())
            ? `${baseLine} (Curated for ${prefs.city}.)`
            : baseLine,
    };
  }, [region, seed, prefs.city]);

  const requestKey = `${prefs.city}|${region.key}|${prefs.mood}|${userName || ''}|${refreshTick}`;

  // Fetch a live, unique greeting whenever city, language region, mood, login, or refresh changes
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const loadDynamic = async () => {
      setLoadingDynamic(true);
      try {
        const res = await fetch('/api/ai/greeting', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            userName: userName || '',
            city: prefs.city,
            language: region.language,
            mood: prefs.mood,
            timeSlot: detectTimeSlot(),
            previousLine: dynamicGreeting?.line || fallbackGreeting.line,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { salutation?: string; line?: string };
        if (!cancelled && data.salutation && data.line) {
          setDynamicGreeting({
            salutation: data.salutation,
            line: data.line,
            forKey: requestKey,
          });
        }
      } catch {
        // Silent fallback keeps the city-aware greeting visible immediately
      } finally {
        if (!cancelled) setLoadingDynamic(false);
      }
    };

    void loadDynamic();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const firstName = (userName || '').trim().split(/\s+/)[0];
  const activeSalutation =
    dynamicGreeting?.forKey === requestKey
      ? dynamicGreeting.salutation
      : fallbackGreeting.salutation;
  const activeLine =
    dynamicGreeting?.forKey === requestKey ? dynamicGreeting.line : fallbackGreeting.line;
  const displaySalutation = firstName ? `${activeSalutation}, ${firstName}` : activeSalutation;

  const applyCity = (rawCity: string) => {
    const cleanCity = rawCity.trim() || 'India';
    const nextRegionKey = inferRegionKeyFromCity(cleanCity);
    const matched = REGION_PROFILES.find((r) => r.key === nextRegionKey) || REGION_PROFILES[0];
    const next: PatronPreference = {
      ...prefs,
      city: cleanCity,
      regionKey: matched.key,
      language: matched.language,
    };
    setCityDraft(cleanCity);
    onUpdatePrefs(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.localStorage.setItem(MANUAL_LOCATION_KEY, '1');
    } catch {
      // ignore
    }
    setLocationHint('');
    setSeed((s) => s + 1);
    setRefreshTick((t) => t + 1);
  };

  const handleSaveLocation = () => {
    applyCity(cityDraft);
    setEditing(false);
  };

  const handleSelectRegion = (regionKey: string) => {
    const matched = REGION_PROFILES.find((r) => r.key === regionKey) || REGION_PROFILES[0];
    const next: PatronPreference = {
      ...prefs,
      regionKey: matched.key,
      language: matched.language,
    };
    onUpdatePrefs(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.localStorage.setItem(MANUAL_LOCATION_KEY, '1');
    } catch {
      // ignore
    }
    setSeed((s) => s + 1);
    setRefreshTick((t) => t + 1);
  };

  const handleSelectMood = (mood: string) => {
    const next: PatronPreference = { ...prefs, mood };
    onUpdatePrefs(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setSeed((s) => s + 1);
    setRefreshTick((t) => t + 1);
  };

  if (dismissedBanner) {
    return null;
  }

  return (
    <section
      aria-label="Welcome greeting"
      className="bg-[#FAF6EE] border-b border-[#DDD8CF]/80 px-6 sm:px-8 lg:px-12 py-2.5"
    >
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            className={`min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 transition-opacity duration-300 ${
              loadingDynamic ? 'opacity-70' : 'opacity-100'
            }`}
          >
            <p className="font-serif text-[15px] text-[#141311] shrink-0">
              {displaySalutation}
            </p>
            <p className="text-xs text-[#5A554E] leading-relaxed">{activeLine}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCityDraft(prefs.city);
                setEditing((v) => !v);
              }}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] text-[#5A554E] hover:text-[#141311] transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3 h-3 text-[#8A6D3B]" aria-hidden="true" />
              <span>{prefs.city}</span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${editing ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setSeed((s) => s + 1);
                setRefreshTick((t) => t + 1);
              }}
              disabled={loadingDynamic}
              title="Generate fresh greeting"
              aria-label="Generate fresh greeting"
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center text-[#767067] hover:text-[#141311] transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${loadingDynamic ? 'animate-spin text-[#8A6D3B]' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={onOpenAi}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] text-[#8A6D3B] font-medium hover:text-[#141311] transition-colors whitespace-nowrap"
            >
              <img
                src="/src/assets/images/aurelia_mascot_1798367228702.jpg"
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-5 h-5 rounded-full object-cover object-top border border-[#C8A86B]/80 shrink-0"
              />
              Aurelia
            </button>

            <button
              type="button"
              onClick={() => setDismissedBanner(true)}
              aria-label="Dismiss greeting"
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center text-[#767067] hover:text-[#141311] transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {editing && (
          <div className="mt-3 pt-3 border-t border-[#DDD8CF] space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4 space-y-1">
                <label className="block text-[10px] uppercase tracking-[0.12em] text-[#767067]">
                  Your City / Location
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={cityDraft}
                    onChange={(e) => setCityDraft(e.target.value.slice(0, 48))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveLocation();
                    }}
                    placeholder="e.g., Amritsar, Jaipur, Mumbai, Chennai..."
                    className="flex-1 min-w-0 h-9 px-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveLocation}
                    className="h-9 px-3 bg-[#141311] text-[#F8F6F1] text-[10px] uppercase tracking-[0.08em] font-medium hover:bg-[#8A6D3B] transition-colors whitespace-nowrap"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => void detectFromDevice(true)}
                    disabled={detectingLocation}
                    title="Auto-detect my city from device"
                    aria-label="Auto-detect my city from device"
                    className="h-9 px-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-[#5A554E] hover:border-[#8A6D3B] hover:text-[#141311] disabled:opacity-50 transition-colors inline-flex items-center justify-center shrink-0"
                  >
                    <LocateFixed
                      className={`w-3.5 h-3.5 ${detectingLocation ? 'animate-pulse text-[#8A6D3B]' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                {locationHint && (
                  <p className="text-[10.5px] text-[#767067] pt-0.5">{locationHint}</p>
                )}
              </div>

              <div className="md:col-span-4 space-y-1">
                <label className="block text-[10px] uppercase tracking-[0.12em] text-[#767067]">
                  Language Region
                </label>
                <select
                  value={prefs.regionKey}
                  onChange={(e) => handleSelectRegion(e.target.value)}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                >
                  {REGION_PROFILES.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.language} — {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4 space-y-1">
                <span className="block text-[10px] uppercase tracking-[0.12em] text-[#767067]">
                  Your Mood Right Now
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_OPTIONS.map((mood) => {
                    const active = prefs.mood === mood;
                    return (
                      <button
                        key={mood}
                        type="button"
                        onClick={() => handleSelectMood(mood)}
                        className={`px-2.5 h-7 text-[11px] border transition-colors ${
                          active
                            ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                            : 'bg-[#FFFFFF] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B]'
                        }`}
                      >
                        {mood}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Quick City Selector */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] uppercase tracking-[0.12em] text-[#767067] mr-1">
                Quick switch:
              </span>
              {QUICK_CITIES.map((cityName) => {
                const active = prefs.city.toLowerCase() === cityName.toLowerCase();
                return (
                  <button
                    key={cityName}
                    type="button"
                    onClick={() => applyCity(cityName)}
                    className={`px-2.5 h-6 text-[10.5px] border transition-colors ${
                      active
                        ? 'bg-[#8A6D3B] text-[#F8F6F1] border-[#8A6D3B]'
                        : 'bg-[#FFFFFF] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B]'
                    }`}
                  >
                    {cityName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
