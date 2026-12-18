import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CityStubPage, cityStubMetadata } from '@/components/world/StubPages';
import { CityGuide, cityGuideMetadata } from '@/components/guide/CityGuide';
import { getCity, getCityPreview, getCityStub, getPreviewCoords } from '@/lib/queries';
import { isReservedSlug } from '@/lib/routes';

/**
 * /{country}/{region}/{city}: a published city outside India renders its
 * guide (Phase 4 wave 1); a draft city is only ever a place card, whatever
 * drafts it holds. See ../../page.tsx for why dynamic.
 */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string; region: string; city: string }>;
}

async function load(country: string, region: string, city: string) {
  if (isReservedSlug(country)) return null;
  const guide = await getCity(region, city, country);
  if (guide) return { kind: 'guide', guide } as const;
  const stub = await getCityStub(country, region, city);
  return stub ? ({ kind: 'stub', stub } as const) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, region, city } = await params;
  const d = await load(country, region, city);
  if (!d) return {};
  return d.kind === 'guide' ? cityGuideMetadata(d.guide) : cityStubMetadata(d.stub);
}

export default async function CityPlacePage({ params }: Props) {
  const { country, region, city } = await params;
  const d = await load(country, region, city);
  if (!d) notFound();
  if (d.kind === 'guide') return <CityGuide city={d.guide} />;
  const places = await getCityPreview(d.stub.city.id);
  const coords = await getPreviewCoords(places.map((p) => p.id));
  return <CityStubPage d={d.stub} places={places} coords={coords} />;
}
