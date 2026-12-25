import React, { useEffect, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { ArrowLeft, Camera, CheckCircle2, Loader2, Star, Upload } from 'lucide-react';
import { db } from '../lib/firebase';
import { BOUTIQUE_LOGO_SRC } from '../data/products';

interface FeedbackPageProps {
  onBack: () => void;
}

function readFeedbackParams(): { orderNumber: string; customerName: string } {
  if (typeof window === 'undefined') return { orderNumber: '', customerName: '' };
  const hash = window.location.hash || '';
  const qIdx = hash.indexOf('?');
  const rawQuery = qIdx >= 0 ? hash.slice(qIdx + 1) : window.location.search.replace(/^\?/, '');
  const sp = new URLSearchParams(rawQuery);
  return {
    orderNumber: (sp.get('order') || '').trim().toUpperCase().slice(0, 24),
    customerName: (sp.get('name') || '').trim().slice(0, 80),
  };
}

function StarPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 border-b border-[#E6DFD3]">
      <span className="text-[12px] tracking-[0.06em] uppercase text-[#5A554E] font-medium">
        {label}
      </span>
      <div className="flex items-center gap-1.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            className="p-1 transition-transform hover:scale-110 cursor-pointer"
            aria-label={`${star} out of 5 stars`}
          >
            <Star
              className={`w-6 h-6 ${
                star <= value
                  ? 'fill-[#8A6D3B] text-[#8A6D3B]'
                  : 'text-[#CFCBC4] hover:text-[#8A6D3B]/60'
              }`}
            />
          </button>
        ))}
        <span className="ml-2 text-xs text-[#7A6B5D] w-7 text-right">{value}/5</span>
      </div>
    </div>
  );
}

export function FeedbackPage({ onBack }: FeedbackPageProps) {
  const [customerName, setCustomerName] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [overallRating, setOverallRating] = useState(5);
  const [productQualityRating, setProductQualityRating] = useState(5);
  const [packagingRating, setPackagingRating] = useState(5);
  const [deliveryRating, setDeliveryRating] = useState(5);
  const [lovedMost, setLovedMost] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [publishConsent, setPublishConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = readFeedbackParams();
    if (params.orderNumber) setOrderNumber(params.orderNumber);
    if (params.customerName) setCustomerName(params.customerName);
  }, []);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Please select a photo smaller than 3 MB.');
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/uploads/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, prefix: 'feedback' }),
      });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) {
        throw new Error(body.error || 'Photo upload failed.');
      }
      setPhotoUrl(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = customerName.trim();
    const cleanOrder = orderNumber.trim().toUpperCase();
    if (cleanName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^BC-[0-9]{6}$/.test(cleanOrder)) {
      setError('Please enter a valid Bawa & Co. Order ID (format: BC-123456).');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        orderNumber: cleanOrder,
        customerName: cleanName.slice(0, 80),
        overallRating,
        productQualityRating,
        packagingRating,
        deliveryRating,
        lovedMost: lovedMost.trim().slice(0, 1000),
        suggestions: suggestions.trim().slice(0, 1000),
        publishConsent,
        moderationStatus: 'pending', // Never auto-published without explicit admin review
        createdAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
      };
      if (photoUrl) {
        payload.photoUrl = photoUrl.slice(0, 400);
      }

      await addDoc(collection(db, 'customerFeedback'), payload);

      // Non-blocking notification to boutique team via Google Space
      void fetch('/api/space/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'new_order',
          orderNumber: cleanOrder,
          customerName: cleanName,
          totalAmount: 0,
          itemsSummary: `Customer Feedback Received (${overallRating}/5★)${publishConsent ? ' · Consent given' : ' · Private'}`,
        }),
      }).catch(() => {});

      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not submit feedback right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F2E7] text-[#1D1917] px-4 py-10 sm:py-16">
      <div className="max-w-2xl mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-[#5C1D24] hover:text-[#1D1917] mb-8 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Boutique
        </button>

        <div className="bg-white border border-[#CFCBC4] shadow-sm">
          <div className="h-1.5 bg-[#5C1D24]" />

          <div className="px-6 sm:px-10 pt-9 pb-6 text-center bg-[#FAF6EE] border-b border-[#E2D9CB]">
            <img
              src={BOUTIQUE_LOGO_SRC}
              alt="BAWA & CO."
              className="w-16 h-16 mx-auto mb-4 border border-[#CFCBC4] object-cover bg-[#F8F2E7]"
            />
            <p className="font-serif text-xl tracking-[0.24em] uppercase text-[#1D1917]">
              Bawa &amp; Co.
            </p>
            <p className="text-[10px] tracking-[0.3em] uppercase text-[#5C1D24] mt-1">
              Maison Aurelle
            </p>
            <p className="font-serif italic text-xs text-[#8A6D3B] mt-1">
              Elegance in Every Detail
            </p>
          </div>

          {submitted ? (
            <div className="px-6 sm:px-12 py-14 text-center">
              <CheckCircle2 className="w-12 h-12 text-[#5C1D24] mx-auto mb-5" />
              <h1 className="font-serif text-3xl text-[#5C1D24] mb-3">
                Thank You for Sharing Your Experience
              </h1>
              <div className="w-12 h-px bg-[#8A6D3B] mx-auto mb-5" />
              <p className="font-serif text-[15px] leading-relaxed text-[#4A413B] max-w-md mx-auto">
                Your kind feedback for order <strong className="text-[#1D1917]">{orderNumber}</strong> has been
                received by our atelier team. Every word helps us keep crafting timeless moments.
              </p>
              <p className="text-xs text-[#7A6B5D] mt-4">
                If you gave permission to feature your review, our team will review and publish it thoughtfully.
              </p>
              <button
                type="button"
                onClick={onBack}
                className="mt-8 bg-[#5C1D24] text-[#F8F2E7] px-8 py-3 text-[11px] tracking-[0.18em] uppercase hover:bg-[#46141A] transition-colors cursor-pointer"
              >
                Return to Bawa &amp; Co.
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="px-6 sm:px-10 py-8 space-y-6">
              <div className="text-center mb-2">
                <p className="text-[10px] uppercase tracking-[0.24em] text-[#8A6D3B]">
                  Client Reflections
                </p>
                <h1 className="font-serif text-3xl text-[#5C1D24] mt-1">
                  Share Your Experience
                </h1>
                <p className="text-sm text-[#5A554E] mt-2">
                  We would be honoured to hear how you enjoyed your handcrafted jewellery, packaging, and delivery.
                </p>
              </div>

              {error && (
                <div className="p-3.5 border border-[#8E3B3B] bg-[#FDF2F2] text-xs text-[#5C1D24]">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-[11px] uppercase tracking-[0.14em] text-[#5A554E] mb-1.5">
                    Customer Name *
                  </span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full border border-[#CFCBC4] bg-[#FBF8F3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#5C1D24]"
                  />
                </label>

                <label className="block">
                  <span className="block text-[11px] uppercase tracking-[0.14em] text-[#5A554E] mb-1.5">
                    Order ID *
                  </span>
                  <input
                    type="text"
                    required
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                    placeholder="BC-123456"
                    className="w-full border border-[#CFCBC4] bg-[#FBF8F3] px-3.5 py-2.5 text-sm font-mono uppercase focus:outline-none focus:border-[#5C1D24]"
                  />
                </label>
              </div>

              <div className="bg-[#FBF8F3] border border-[#E2D9CB] border-l-2 border-l-[#5C1D24] px-5 py-3">
                <StarPicker
                  label="Overall Experience"
                  value={overallRating}
                  onChange={setOverallRating}
                />
                <StarPicker
                  label="Product Quality"
                  value={productQualityRating}
                  onChange={setProductQualityRating}
                />
                <StarPicker
                  label="Packaging Presentation"
                  value={packagingRating}
                  onChange={setPackagingRating}
                />
                <div className="[&>div]:border-b-0">
                  <StarPicker
                    label="Delivery Experience"
                    value={deliveryRating}
                    onChange={setDeliveryRating}
                  />
                </div>
              </div>

              <label className="block">
                <span className="block text-[11px] uppercase tracking-[0.14em] text-[#5A554E] mb-1.5">
                  What Did You Love Most?
                </span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={lovedMost}
                  onChange={(e) => setLovedMost(e.target.value)}
                  placeholder="Tell us about the finish, craftsmanship, comfort, or unboxing moment..."
                  className="w-full border border-[#CFCBC4] bg-[#FBF8F3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#5C1D24]"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] uppercase tracking-[0.14em] text-[#5A554E] mb-1.5">
                  Suggestions for Improvement
                </span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={suggestions}
                  onChange={(e) => setSuggestions(e.target.value)}
                  placeholder="Any detail that would make your next experience even more special?"
                  className="w-full border border-[#CFCBC4] bg-[#FBF8F3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#5C1D24]"
                />
              </label>

              <div className="border border-dashed border-[#CFCBC4] bg-[#FAF6EE] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Camera className="w-4 h-4 text-[#8A6D3B]" />
                    <span className="text-xs text-[#4A413B]">
                      Optional Photo (JPG, PNG, WebP · max 3 MB)
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#5C1D24] text-[#5C1D24] text-[11px] uppercase tracking-[0.12em] cursor-pointer hover:bg-[#5C1D24] hover:text-white transition-colors">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {photoUrl ? 'Replace Photo' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                {photoUrl && (
                  <div className="mt-3 flex items-center gap-3">
                    <img
                      src={photoUrl}
                      alt="Uploaded feedback preview"
                      className="w-20 h-20 object-cover border border-[#CFCBC4]"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      className="text-xs text-[#8E3B3B] underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-3 cursor-pointer p-3.5 bg-[#FBF8F3] border border-[#E2D9CB]">
                <input
                  type="checkbox"
                  checked={publishConsent}
                  onChange={(e) => setPublishConsent(e.target.checked)}
                  className="mt-0.5 accent-[#5C1D24]"
                />
                <span className="text-xs leading-relaxed text-[#4A413B]">
                  I give permission for Bawa &amp; Co. – Maison Aurelle to feature my feedback (name, rating, comment, and photo if attached) on the boutique website after review by the team.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || uploading}
                className="w-full bg-[#5C1D24] text-[#F8F2E7] py-3.5 text-xs tracking-[0.2em] uppercase hover:bg-[#46141A] transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Submit Feedback
              </button>
            </form>
          )}
          <div className="h-1 bg-[#8A6D3B]" />
        </div>
      </div>
    </div>
  );
}
