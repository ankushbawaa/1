import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'footer' | 'drawer';
  onAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'footer',
  onAction,
}) => {
  const { isInstallable, isInstalled, isIOS, isSafari, isAndroid, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [promptStatus, setPromptStatus] = useState<'idle' | 'dismissed' | 'accepted'>('idle');

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  // Hide install trigger when already running inside standalone installed app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    setPromptStatus('idle');
    // For Android / Chromium where the native prompt is available, launch it directly
    if (isInstallable && !isIOS) {
      const outcome = await install();
      if (outcome === 'accepted') {
        setPromptStatus('accepted');
        onAction?.();
      } else if (outcome === 'dismissed') {
        setPromptStatus('dismissed');
      }
      return;
    }
    // For iPhone/iPad (Safari) or browsers without native prompt, open step-by-step guide
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full text-left px-4 py-2.5 flex items-start gap-3.5 text-[#141311] hover:bg-[#EFEDE7]/70 transition-colors"
        >
          <Smartphone className="w-4 h-4 mt-0.5 text-[#8A6D3B] shrink-0" />
          <div className="min-w-0">
            <span className="block text-sm font-medium leading-snug">
              Install Bawa &amp; Co. App
            </span>
            <span className="block text-xs text-[#5A554E] mt-0.5">
              {isIOS
                ? 'Add to iPhone Home Screen via Safari'
                : 'Add Maison Aurelle to your device'}
            </span>
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex items-center gap-1.5 hover:text-white transition-colors text-left"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Install Bawa &amp; Co. App</span>
        </button>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#141311]/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install Bawa & Co. App"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#F8F6F1] border border-[#DDD8CF] shadow-2xl p-6 sm:p-7 text-[#141311]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#DDD8CF] pb-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/apple-touch-icon.png"
                  alt="Bawa & Co. icon"
                  width={48}
                  height={48}
                  className="w-12 h-12 shrink-0 border border-[#8A6D3B]/40"
                />
                <div>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#8A6D3B]">
                    Maison Aurelle
                  </p>
                  <h3 className="font-serif text-xl text-[#141311] leading-tight mt-0.5">
                    Install Bawa &amp; Co. App
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close installation guide"
                className="w-9 h-9 flex items-center justify-center text-[#5A554E] hover:text-[#141311] hover:bg-[#EFEDE7] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="pt-5 space-y-4">
                <p className="text-xs text-[#5A554E] leading-relaxed">
                  Add our boutique directly to your iPhone or iPad Home Screen for a full-screen app experience — Elegance in Every Detail.
                </p>

                {!isSafari && (
                  <div className="bg-[#FFFFFF] border border-[#8A6D3B]/40 px-3.5 py-2.5 text-xs text-[#5A554E]">
                    Tip: For the smoothest installation on iPhone, open this website in <strong className="text-[#141311]">Apple Safari</strong>.
                  </div>
                )}

                <ol className="space-y-3 text-sm text-[#141311]">
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 shrink-0 bg-[#141311] text-[#F8F6F1] text-xs font-medium flex items-center justify-center mt-0.5">
                      1
                    </span>
                    <span className="leading-snug">
                      Open this website in <strong>Safari</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 shrink-0 bg-[#141311] text-[#F8F6F1] text-xs font-medium flex items-center justify-center mt-0.5">
                      2
                    </span>
                    <span className="leading-snug flex flex-wrap items-center gap-1.5">
                      Tap the <strong>Share</strong> icon
                      <Share className="w-3.5 h-3.5 text-[#8A6D3B] inline" aria-hidden="true" />
                      in the Safari toolbar.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 shrink-0 bg-[#141311] text-[#F8F6F1] text-xs font-medium flex items-center justify-center mt-0.5">
                      3
                    </span>
                    <span className="leading-snug flex flex-wrap items-center gap-1.5">
                      Scroll and select <strong>Add to Home Screen</strong>
                      <PlusSquare className="w-3.5 h-3.5 text-[#8A6D3B] inline" aria-hidden="true" />
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 shrink-0 bg-[#141311] text-[#F8F6F1] text-xs font-medium flex items-center justify-center mt-0.5">
                      4
                    </span>
                    <span className="leading-snug">
                      Tap <strong>Add</strong> in the top-right corner to place the BAWA &amp; CO. icon on your Home Screen.
                    </span>
                  </li>
                </ol>
              </div>
            ) : isInstallable ? (
              <div className="pt-5 space-y-4">
                <p className="text-xs text-[#5A554E] leading-relaxed">
                  Install <strong>BAWA &amp; CO.</strong> on your device to open our jewellery atelier directly from your home screen with faster repeat visits.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const outcome = await install();
                    if (outcome === 'accepted') {
                      setPromptStatus('accepted');
                      setGuideOpen(false);
                      onAction?.();
                    } else if (outcome === 'dismissed') {
                      setPromptStatus('dismissed');
                    }
                  }}
                  className="w-full py-3 px-4 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.14em] font-medium hover:bg-[#262420] transition-colors flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4 text-[#B39359]" aria-hidden="true" />
                  <span>Install Now</span>
                </button>
              </div>
            ) : (
              <div className="pt-5 space-y-3 text-xs text-[#5A554E] leading-relaxed">
                <p>
                  {isAndroid
                    ? 'To install BAWA & CO. on your Android phone:'
                    : 'To install BAWA & CO. as an app on your device:'}
                </p>
                <ol className="space-y-2.5 text-sm text-[#141311]">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 shrink-0 bg-[#141311] text-[#F8F6F1] text-[11px] flex items-center justify-center mt-0.5">
                      1
                    </span>
                    <span>
                      Open the browser menu (<strong>⋮</strong> in Chrome or Edge).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 shrink-0 bg-[#141311] text-[#F8F6F1] text-[11px] flex items-center justify-center mt-0.5">
                      2
                    </span>
                    <span>
                      Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 shrink-0 bg-[#141311] text-[#F8F6F1] text-[11px] flex items-center justify-center mt-0.5">
                      3
                    </span>
                    <span>Confirm to add the BAWA &amp; CO. icon to your device.</span>
                  </li>
                </ol>
              </div>
            )}

            {promptStatus === 'dismissed' && (
              <p className="mt-4 text-[11px] text-[#767067]">
                Installation was cancelled. You can install anytime from this menu.
              </p>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="mt-6 w-full py-2.5 px-4 border border-[#DDD8CF] bg-[#FFFFFF] text-xs uppercase tracking-[0.12em] font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-[60] flex items-center gap-2.5 bg-[#141311] text-[#F8F6F1] border border-[#8A6D3B] px-4 py-2.5 text-xs shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#B39359] shrink-0" aria-hidden="true" />
      <span>Offline mode — Live prices, inventory &amp; checkout need internet.</span>
    </div>
  );
};
