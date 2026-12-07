import { useEffect, useRef } from "react";
import brandMark from "@/assets/pratikriya-mark.png.asset.json";

type Props = {
  size?: number;
  className?: string;
};

// The asset URL is served by Lovable's CDN; anywhere else it 404s, so fall back
// to the copy of the mark that ships in /public.
const FALLBACK_SRC = "/icon-192.png";

function applyFallback(img: HTMLImageElement | null) {
  if (img && !img.src.endsWith(FALLBACK_SRC)) img.src = FALLBACK_SRC;
}

/** Official Pratikriya brand mark (leaf + circle emblem). */
export function BrandMark({ size = 38, className }: Props) {
  const ref = useRef<HTMLImageElement | null>(null);

  // The image may already have failed during SSR, before React attached onError.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0) applyFallback(img);
  }, []);

  return (
    <img
      ref={ref}
      src={brandMark.url}
      alt="Pratikriya AI logo"
      width={size}
      height={size}
      loading="eager"
      decoding="async"
      className={`object-contain ${className ?? ""}`}
      style={{ width: size, height: size }}
      onError={(e) => applyFallback(e.currentTarget)}
    />
  );
}

export default BrandMark;
