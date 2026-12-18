import type { Metadata, Viewport } from 'next';
import { Fraunces, Geist } from 'next/font/google';
import '@/styles/globals.css';
import { ClientErrorReporter } from '@/components/ClientErrorReporter';
import { env } from '@/lib/env';

/**
 * Both faces are downloaded at build time and served from our own origin by
 * next/font — no request to fonts.gstatic.com at runtime, which is worth about
 * 200ms of LCP on a cold 4G connection.
 */
// Fraunces is variable: declaring `axes` means the weight axis stays variable
// too, so the whole 100-900 range ships in one file rather than three static
// cuts. `opsz` is the axis that actually matters here — it is what stops a
// 58px display heading looking like enlarged body text.
const fraunces = Fraunces({
  subsets: ['latin'],
  axes: ['SOFT', 'WONK', 'opsz'],
  variable: '--font-fraunces',
  display: 'swap',
  preload: true,
});

const geist = Geist({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-geist',
  display: 'swap',
  preload: true,
});

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
  title: {
    default: 'FactTrail — India travel, sourced and dated',
    template: '%s · FactTrail',
  },
  description:
    'Places, food and culture across India. Every price, timing and detail carries a source and an expiry date.',
  applicationName: 'FactTrail',
  authors: [{ name: 'FactTrail' }],
  openGraph: {
    type: 'website',
    siteName: 'FactTrail',
    locale: 'en_IN',
  },
  twitter: { card: 'summary_large_image' },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
  icons: {
    // SVG first for modern browsers, PNG as the fallback. Both files must
    // actually exist in public/ — referencing an icon that does not is a 404
    // on every single page request, including every crawl.
    icon: [
      // New filenames (-v2) because Cloudflare keeps a fixed filename for
      // 24 h. Regenerate with `node scripts/gen-icons.mjs`.
      { url: '/favicon-v2.svg', type: 'image/svg+xml' },
      { url: '/favicon-v2.png', type: 'image/png', sizes: '32x32' },
    ],
    apple: '/apple-icon-v2.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#fffaf2',
  width: 'device-width',
  initialScale: 1,
  // Never lock zoom on a content site — it is an accessibility failure and
  // WCAG 2.2 AA is a stated target.
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${fraunces.variable} ${geist.variable}`}>
      {/* data-accent is set per page by the accent provider; brand is the
          default so the chrome has a colour before any page decides. */}
      <body data-accent="brand">
        {children}
        <ClientErrorReporter />
      </body>
    </html>
  );
}
