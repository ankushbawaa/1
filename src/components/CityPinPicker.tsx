import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import {
  findBuiltinByPin,
  IndiaLocation,
  searchBuiltinLocations,
} from '../data/indiaLocations';
import { BLUEPRINT_LIMITS } from '../types';

interface CityPinPickerProps {
  city: string;
  postalCode: string;
  onCityChange: (nextCity: string) => void;
  onPostalCodeChange: (nextPin: string) => void;
}

export function CityPinPicker({
  city,
  postalCode,
  onCityChange,
  onPostalCodeChange,
}: CityPinPickerProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<IndiaLocation[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [selectedState, setSelectedState] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [pinMatches, setPinMatches] = useState<IndiaLocation[]>([]);
  const [lookingUpPin, setLookingUpPin] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const skipNextPinLookup = useRef(false);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const builtinResults = useMemo(() => searchBuiltinLocations(city, 20), [city]);

  useEffect(() => {
    const trimmed = city.trim();
    if (!dropdownOpen || trimmed.length < 3 || !/^[a-zA-Z\s]+$/.test(trimmed)) {
      setRemoteResults([]);
      setSearchingRemote(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        setSearchingRemote(true);
        try {
          const res = await fetch(
            `/api/postal/city?q=${encodeURIComponent(trimmed)}`,
            { signal: controller.signal }
          );
          if (!res.ok) return;
          const data = (await res.json()) as { results?: IndiaLocation[] };
          if (Array.isArray(data.results)) {
            setRemoteResults(
              data.results.map((r) => ({ ...r, source: 'indiapost' as const }))
            );
          }
        } catch {
          // Offline / timeout falls back silently to built-in directory
        } finally {
          setSearchingRemote(false);
        }
      })();
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [city, dropdownOpen]);

  const combinedResults = useMemo(() => {
    const seen = new Set<string>();
    const merged: IndiaLocation[] = [];
    for (const item of [...builtinResults, ...remoteResults]) {
      const key = `${item.city.toLowerCase()}-${item.pinCode}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= 25) break;
    }
    return merged;
  }, [builtinResults, remoteResults]);

  useEffect(() => {
    if (skipNextPinLookup.current) {
      skipNextPinLookup.current = false;
      return;
    }
    const cleanPin = postalCode.replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setPinMatches([]);
      return;
    }

    const exactBuiltin = findBuiltinByPin(cleanPin).filter(
      (loc) => loc.pinCode === cleanPin
    );
    if (exactBuiltin.length > 0) {
      setPinMatches(exactBuiltin);
      if (!city.trim()) {
        onCityChange(exactBuiltin[0].city);
        setSelectedState(exactBuiltin[0].state);
      }
      return;
    }

    const controller = new AbortController();
    void (async () => {
      setLookingUpPin(true);
      try {
        const res = await fetch(
          `/api/postal/pincode?pin=${encodeURIComponent(cleanPin)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { results?: IndiaLocation[] };
        const found = Array.isArray(data.results) ? data.results : [];
        setPinMatches(found);
        if (found.length > 0 && !city.trim()) {
          onCityChange(found[0].city);
          setSelectedState(found[0].state);
        }
      } catch {
        // Offline / unreachable: keep manual entry available
      } finally {
        setLookingUpPin(false);
      }
    })();

    return () => controller.abort();
  }, [postalCode]);

  const handleSelectLocation = (loc: IndiaLocation) => {
    skipNextPinLookup.current = true;
    onCityChange(loc.city);
    onPostalCodeChange(loc.pinCode);
    setSelectedState(loc.state);
    setPinMatches([]);
    setDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const handleCityKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || combinedResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < combinedResults.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : combinedResults.length - 1
      );
    } else if (e.key === 'Enter' && highlightedIndex >= 0) {
      e.preventDefault();
      handleSelectLocation(combinedResults[highlightedIndex]);
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="relative">
          <label
            htmlFor="booking-city"
            className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-1.5"
          >
            City (search to auto-fill PIN)
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 text-[#8A6D3B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              id="booking-city"
              type="text"
              role="combobox"
              aria-expanded={dropdownOpen}
              aria-controls="india-city-listbox"
              aria-autocomplete="list"
              autoComplete="off"
              required
              minLength={BLUEPRINT_LIMITS.city.min}
              maxLength={BLUEPRINT_LIMITS.city.max}
              value={city}
              onFocus={() => setDropdownOpen(true)}
              onKeyDown={handleCityKeyDown}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^a-zA-Z\s-]/g, '');
                onCityChange(cleaned);
                setSelectedState('');
                setDropdownOpen(true);
                setHighlightedIndex(-1);
              }}
              placeholder="Search city (e.g. Amritsar, Jaipur)"
              className="w-full pl-9 pr-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
            />
          </div>

          {dropdownOpen && (
            <div
              id="india-city-listbox"
              role="listbox"
              aria-label="Indian cities and PIN codes"
              className="absolute z-30 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-[#FFFFFF] border border-[#8A6D3B]/60 shadow-lg divide-y divide-[#DDD8CF]"
            >
              {combinedResults.length > 0 ? (
                combinedResults.map((loc, idx) => {
                  const active = idx === highlightedIndex;
                  return (
                    <button
                      key={`${loc.city}-${loc.pinCode}-${loc.officeName || idx}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectLocation(loc);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                        active ? 'bg-[#EFEDE7]' : 'hover:bg-[#EFEDE7]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block text-sm font-medium text-[#141311] truncate">
                          {loc.city}
                        </span>
                        <span className="block text-[11px] text-[#5A554E] truncate">
                          {loc.officeName && loc.officeName !== loc.city
                            ? `${loc.officeName} · ${loc.state}`
                            : loc.state}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-[#8A6D3B] tabular-nums shrink-0">
                        {loc.pinCode}
                      </span>
                    </button>
                  );
                })
              ) : (
                <p className="px-3.5 py-3 text-xs text-[#5A554E]">
                  {searchingRemote
                    ? 'Searching India Post directory…'
                    : 'No matching city found. Try another spelling or enter your 6-digit PIN code.'}
                </p>
              )}
              {searchingRemote && combinedResults.length > 0 && (
                <p className="px-3.5 py-2 text-[11px] text-[#5A554E] bg-[#F8F6F1]">
                  Checking India Post for more towns…
                </p>
              )}
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="booking-postal"
            className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-1.5"
          >
            PIN Code (6 digits)
          </label>
          <input
            id="booking-postal"
            type="text"
            inputMode="numeric"
            required
            minLength={6}
            maxLength={6}
            pattern="[1-9][0-9]{5}"
            title="Enter a valid 6-digit Indian PIN code"
            value={postalCode}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              onPostalCodeChange(digits);
            }}
            placeholder="143001"
            className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
          />
        </div>
      </div>

      {selectedState && (
        <p className="text-xs text-[#5A554E] flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" aria-hidden="true" />
          Selected: <span className="text-[#141311] font-medium">{city}</span>,{' '}
          {selectedState} — <span className="tabular-nums">{postalCode}</span>
        </p>
      )}

      {!selectedState && lookingUpPin && (
        <p className="text-xs text-[#5A554E]">Looking up city for PIN {postalCode}…</p>
      )}

      {!selectedState && pinMatches.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-[#5A554E]">
          <span>Matches for {postalCode}:</span>
          {pinMatches.slice(0, 4).map((m) => (
            <button
              key={`${m.city}-${m.pinCode}`}
              type="button"
              onClick={() => handleSelectLocation(m)}
              className="underline underline-offset-4 text-[#141311] hover:text-[#8A6D3B] transition-colors"
            >
              {m.city}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
