import { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface CollapsibleSectionProps {
  id?: string;
  eyebrow?: string;
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  variant?: 'chalk' | 'alabaster' | 'noir';
  children: ReactNode;
  className?: string;
  keepMounted?: boolean;
}

export function CollapsibleSection({
  id,
  eyebrow,
  title,
  summary,
  open,
  onToggle,
  variant = 'chalk',
  children,
  className = '',
  keepMounted = false,
}: CollapsibleSectionProps) {
  const isNoir = variant === 'noir';
  const bgClass = isNoir
    ? 'bg-[#141311] text-[#F8F6F1] border-b border-white/10'
    : variant === 'alabaster'
      ? 'bg-[#F8F6F1] text-[#141311] border-b border-[#DDD8CF]'
      : 'bg-[#FFFFFF] text-[#141311] border-b border-[#DDD8CF]';

  const eyebrowClass = isNoir ? 'text-[#C8B99E]' : 'text-[#8A6D3B]';
  const titleClass = isNoir ? 'text-[#F8F6F1]' : 'text-[#141311]';
  const summaryClass = isNoir ? 'text-[#B9B1A3]' : 'text-[#5A554E]';
  const iconWrapClass = isNoir
    ? 'border-white/25 text-[#F8F6F1] hover:bg-white/10'
    : 'border-[#DDD8CF] text-[#141311] bg-[#F8F6F1] hover:border-[#8A6D3B]';

  return (
    <section id={id} className={`scroll-mt-16 ${bgClass} ${className}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="w-full py-5 sm:py-6 flex items-center justify-between gap-4 text-left group transition-colors"
        >
          <div className="min-w-0 space-y-0.5">
            {eyebrow && (
              <p className={`text-[10px] sm:text-[11px] uppercase tracking-[0.18em] ${eyebrowClass}`}>
                {eyebrow}
              </p>
            )}
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 className={`font-serif text-xl sm:text-2xl lg:text-[28px] leading-tight ${titleClass}`}>
                {title}
              </h2>
              {summary && (
                <span className={`text-xs ${summaryClass} truncate max-w-md`}>
                  {summary}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className={`hidden sm:inline text-[10px] uppercase tracking-[0.12em] ${summaryClass}`}>
              {open ? 'Collapse' : 'Expand'}
            </span>
            <span
              className={`w-9 h-9 border flex items-center justify-center transition-colors ${iconWrapClass}`}
              aria-hidden="true"
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-300 ${open ? 'rotate-180' : ''}`}
              />
            </span>
          </div>
        </button>
      </div>

      {keepMounted ? (
        <div className={open ? 'pb-10 lg:pb-14' : 'hidden'}>{children}</div>
      ) : (
        open && <div className="pb-10 lg:pb-14">{children}</div>
      )}
    </section>
  );
}
