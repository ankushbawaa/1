import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, MailX } from 'lucide-react';

interface UnsubscribePageProps {
  onBackToShop: () => void;
}

export function UnsubscribePage({ onBackToShop }: UnsubscribePageProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'done' | 'error'>('loading');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    const qs = qIdx >= 0 ? hash.slice(qIdx + 1) : window.location.search.slice(1);
    const params = new URLSearchParams(qs);
    const em = (params.get('email') || '').trim();
    const tk = (params.get('token') || '').trim();
    setEmail(em);
    setToken(tk);

    if (!em || !tk) {
      setStatus('error');
      setMessage('This unsubscribe link is incomplete. You can also manage preferences inside My Account → Order History.');
      return;
    }

    fetch(
      `/api/loyalty/unsubscribe?email=${encodeURIComponent(em)}&token=${encodeURIComponent(tk)}`
    )
      .then(async (r) => {
        const data = (await r.json()) as { valid?: boolean; error?: string };
        if (r.ok && data.valid) {
          setStatus('ready');
        } else {
          setStatus('error');
          setMessage(data.error || 'This unsubscribe link is invalid or has expired.');
        }
      })
      .catch(() => {
        setStatus('error');
        setMessage('Could not verify your unsubscribe link right now. Please try again later.');
      });
  }, []);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/loyalty/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, token }),
      });
      const data = (await res.json()) as {
        unsubscribed?: boolean;
        message?: string;
        error?: string;
      };
      if (res.ok && data.unsubscribed) {
        setStatus('done');
        setMessage(
          data.message || 'You have been unsubscribed from Bawa & Co. promotional emails.'
        );
      } else {
        setStatus('error');
        setMessage(data.error || 'Could not process your request.');
      }
    } catch {
      setStatus('error');
      setMessage('Network error while unsubscribing. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="min-h-[calc(100vh-8rem)] bg-[#F8F6F1] px-6 py-16 flex items-center justify-center">
      <div className="max-w-md w-full bg-[#FFFFFF] border border-[#DDD8CF] p-8 text-center space-y-5">
        <p className="text-[10px] uppercase tracking-[0.22em] text-[#8A6D3B]">
          Bawa &amp; Co. · Maison Aurelle
        </p>

        {status === 'loading' && (
          <p className="text-sm text-[#5A554E] py-6">Verifying your preference link…</p>
        )}

        {status === 'ready' && (
          <>
            <MailX className="w-8 h-8 text-[#5C1D24] mx-auto" aria-hidden="true" />
            <h1 className="font-serif text-2xl text-[#141311]">Unsubscribe from Rewards</h1>
            <p className="text-xs text-[#5A554E] leading-relaxed">
              Would you like to stop receiving promotional offers, 30-day loyalty gifts, and birthday emails at{' '}
              <span className="font-medium text-[#141311]">{email}</span>?
              <br />
              You will still receive essential order receipts and shipping updates.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirm()}
              className="w-full py-3 bg-[#5C1D24] text-[#F8F2E7] text-xs uppercase tracking-[0.12em] font-medium hover:bg-[#49161C] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Updating…' : 'Confirm Unsubscribe'}
            </button>
          </>
        )}

        {status === 'done' && (
          <>
            <CheckCircle2 className="w-8 h-8 text-[#2B5D3A] mx-auto" aria-hidden="true" />
            <h1 className="font-serif text-2xl text-[#141311]">Preferences Updated</h1>
            <p className="text-xs text-[#5A554E] leading-relaxed">{message}</p>
          </>
        )}

        {status === 'error' && (
          <>
            <MailX className="w-8 h-8 text-[#8C2D2D] mx-auto" aria-hidden="true" />
            <h1 className="font-serif text-2xl text-[#141311]">Link Unavailable</h1>
            <p className="text-xs text-[#5A554E] leading-relaxed">{message}</p>
          </>
        )}

        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.08em] text-[#5A554E] hover:text-[#141311] pt-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Return to Bawa &amp; Co.
        </button>
      </div>
    </section>
  );
}
