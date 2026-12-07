import { Cpu } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ProductImageProps {
  src: string;
  alt: string;
  partNumber: string;
  className?: string;
}

export function ProductImage({ src, alt, partNumber, className = '' }: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`w-full h-full bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-500 ${className}`}
      >
        <Cpu className="w-10 h-10 text-slate-400 mb-2" />
        <span className="font-mono text-xs font-semibold text-slate-600">{partNumber}</span>
        <span className="text-[11px] text-slate-400 mt-0.5">TE Connectivity</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-contain bg-white p-4 ${className}`}
    />
  );
}
