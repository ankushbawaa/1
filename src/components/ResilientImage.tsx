import { useState } from 'react';
import { Gem } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-[#EFEDE7] text-[#5A554E] p-6 text-center ${className}`}
      >
        <Gem className="w-7 h-7 mb-2 stroke-[1.25] text-[#8A6D3B]" aria-hidden="true" />
        <span className="font-serif text-lg tracking-wide text-[#141311]">
          {fallbackLabel || 'Bawa & Co.'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
