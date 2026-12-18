import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CountryStubPage, countryStubMetadata } from '@/components/world/StubPages';
import { getCountryPreview, getCountryStub, getPreviewCoords } from '@/lib/queries';
import { isReservedSlug } from '@/lib/routes';

/**
 * /{country} for every country FactTrail does not cover yet (roadmap §11.3).
 * India keeps its own page at /india: a static segment always wins over this
 * dynamic one, and "india" is a reserved slug here as well.
 *
 * Rendered per request, never cached to disk: there are 250 countries, 3,900
 * regions and 34,000 cities behind these three routes, and caching each page
 * a crawler touches would fill the shared VM's disk with noindex pages.
 */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string }>;
}

async function load(slug: string) {
  if (isReservedSlug(slug)) return null;
  return getCountryStub(slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).country);
  return d ? countryStubMetadata(d) : {};
}

export default async function CountryPage({ params }: Props) {
  const d = await load((await params).country);
  if (!d) notFound();
  const preview = await getCountryPreview(d.country.slug);
  const coords = await getPreviewCoords(preview.flatMap((c) => c.places.map((p) => p.id)));
  return <CountryStubPage d={d} preview={preview} coords={coords} />;
}
