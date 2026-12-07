type Props = {
  size?: number;
  className?: string;
};

// Served from /public so the mark loads on any host, not only Lovable's CDN.
const BRAND_MARK_SRC = "/pratikriya-mark.png";

/** Official Pratikriya brand mark (leaf + circle emblem). */
export function BrandMark({ size = 38, className }: Props) {
  return (
    <img
      src={BRAND_MARK_SRC}
      alt="Pratikriya AI logo"
      width={size}
      height={size}
      loading="eager"
      decoding="async"
      className={`object-contain ${className ?? ""}`}
      style={{ width: size, height: size }}
    />
  );
}

export default BrandMark;
