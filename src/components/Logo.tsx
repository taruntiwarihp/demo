/**
 * The FactTrail logo (owner 2026-12-18): a warm orange tile with a short trail
 * of dots that ends in a check — a route whose facts have been checked.
 *
 * Inline SVG, so it costs no request and stays sharp at any size. The same
 * mark is rasterised into the favicons by scripts/gen-icons.mjs; change both
 * together.
 */

const ORANGE = '#FF8A1F';
const INK = '#1A1410';

export function LogoMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden
      focusable="false"
      className={`block flex-none ${className}`}
    >
      <rect width="32" height="32" rx="8" fill={ORANGE} />
      <circle cx="6.6" cy="25.4" r="1.5" fill={INK} opacity=".45" />
      <circle cx="10.2" cy="22.6" r="1.8" fill={INK} opacity=".7" />
      <path
        d="M13 17.6l3.9 3.9 8.6-10.2"
        fill="none"
        stroke={INK}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Mark plus wordmark. `tone="dark"` is for use on a dark or photo background.
 * The wordmark is two-tone: "Fact" in ink, "Trail" in the deep brand orange
 * (≥ 4.5:1 on the canvas), so it reads as one word with two ideas.
 */
export function Logo({
  size = 28,
  tone = 'light',
  className = '',
}: {
  size?: number;
  tone?: 'light' | 'dark';
  className?: string;
}) {
  const fact = tone === 'dark' ? 'text-canvas' : 'text-ink';
  const trail = tone === 'dark' ? 'text-[#FFB066]' : 'text-brand-deep';
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} />
      <span
        className="font-display font-bold leading-none tracking-[-0.025em]"
        style={{ fontSize: Math.round(size * 0.78) }}
      >
        <span className={fact}>Fact</span>
        <span className={trail}>Trail</span>
      </span>
    </span>
  );
}
