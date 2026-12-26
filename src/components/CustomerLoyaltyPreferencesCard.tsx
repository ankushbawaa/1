import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { Cake, CheckCircle2, Gift } from 'lucide-react';
import {
  computeEffectiveCouponStatus,
  formatExpiryIst,
  loadMyCoupons,
  loadMyProfilePreferences,
  saveMyProfilePreferences,
} from '../lib/loyalty';
import type { CouponRecord } from '../types';

interface CustomerLoyaltyPreferencesCardProps {
  user: User;
}

export function CustomerLoyaltyPreferencesCard({ user }: CustomerLoyaltyPreferencesCardProps) {
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phone, setPhone] = useState('');
  const [waConsent, setWaConsent] = useState(false);
  const [emailConsent, setEmailConsent] = useState(false);
  const [optedOut, setOptedOut] = useState(false);
  const [myCoupons, setMyCoupons] = useState<CouponRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([
      loadMyProfilePreferences(user.uid).catch(() => null),
      loadMyCoupons(user.uid, user.email || '').catch(() => [] as CouponRecord[]),
    ]).then(([prof, coupons]) => {
      if (!active) return;
      if (prof) {
        setDateOfBirth(prof.dateOfBirth || '');
        setPhone(prof.phone || '');
        setWaConsent(Boolean(prof.whatsappMarketingConsent));
        setEmailConsent(Boolean(prof.emailMarketingConsent));
        setOptedOut(Boolean(prof.marketingOptOut));
      }
      setMyCoupons(coupons);
    });
    return () => {
      active = false;
    };
  }, [user.uid, user.email]);

  const handleSave = async (overrideOptOut?: boolean) => {
    setSaving(true);
    setMsg('');
    try {
      const nextOptOut = overrideOptOut !== undefined ? overrideOptOut : optedOut;
      await saveMyProfilePreferences({
        uid: user.uid,
        email: user.email || '',
        fullName: user.displayName || '',
        phone,
        dateOfBirth,
        dobConsentAcknowledged: Boolean(dateOfBirth),
        whatsappMarketingConsent: nextOptOut ? false : waConsent,
        emailMarketingConsent: nextOptOut ? false : emailConsent,
        marketingOptOut: nextOptOut,
      });
      if (overrideOptOut === true) {
        setWaConsent(false);
        setEmailConsent(false);
        setOptedOut(true);
        setMsg('You have opted out of all promotional WhatsApp messages and marketing emails.');
      } else {
        setOptedOut(nextOptOut);
        setMsg('Your birthday & reward preferences have been saved.');
      }
    } catch {
      setMsg('Could not save preferences right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 mb-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.18em] text-[#8A6D3B] mb-0.5">
            Bawa &amp; Co. Family Circle
          </p>
          <h3 className="font-serif text-xl text-[#141311] flex items-center gap-2">
            <Cake className="w-4 h-4 text-[#5C1D24]" aria-hidden="true" />
            Birthday Rewards &amp; Preferences
          </h3>
        </div>
      </div>

      {myCoupons.length > 0 && (
        <div className="bg-[#FAF6EE] border border-[#E2D9CB] p-3 space-y-2">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium flex items-center gap-1.5">
            <Gift className="w-3.5 h-3.5" aria-hidden="true" />
            Your Personal Reward Codes
          </p>
          <div className="space-y-1.5 text-xs">
            {myCoupons.map((cp) => {
              const eff = computeEffectiveCouponStatus(cp);
              return (
                <div key={cp.code} className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#141311]">{cp.code}</span>
                    <span className="text-[#5A554E] ml-2">
                      {cp.value}% OFF{cp.singleProductOnly ? ' (1 piece)' : ''}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#5A554E]">
                    {eff === 'active' ? `Expires ${formatExpiryIst(cp.expiresAtIso)}` : eff}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <div>
          <label className="block text-[#141311] font-medium mb-1">
            Date of Birth <span className="text-[#767067] font-normal">(for 20% birthday gift)</span>
          </label>
          <input
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
          />
          <p className="text-[10px] text-[#5A554E] mt-1">
            Used solely to send your annual 20% birthday reward on one handcrafted piece.
          </p>
        </div>
        <div>
          <label className="block text-[#141311] font-medium mb-1">WhatsApp / Mobile</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 9876543210"
            className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-2 text-xs text-[#5A554E]">
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={waConsent && !optedOut}
            onChange={(e) => {
              setWaConsent(e.target.checked);
              if (e.target.checked) setOptedOut(false);
            }}
            className="mt-0.5 accent-[#5C1D24]"
          />
          <span>Receive promotional WhatsApp messages, 30-day gifts &amp; birthday offers.</span>
        </label>
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={emailConsent && !optedOut}
            onChange={(e) => {
              setEmailConsent(e.target.checked);
              if (e.target.checked) setOptedOut(false);
            }}
            className="mt-0.5 accent-[#5C1D24]"
          />
          <span>Receive promotional emails &amp; birthday surprises from Bawa &amp; Co.</span>
        </label>
      </div>

      {msg && (
        <p className="text-xs text-[#2B5D3A] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          {msg}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave(false)}
          className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium hover:bg-[#262420] disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save Preferences'}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave(true)}
          className="text-[11px] text-[#8C2D2D] underline underline-offset-4 hover:text-[#5C1D24]"
        >
          Opt out of all promos
        </button>
      </div>
    </div>
  );
}
