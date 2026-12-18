import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RegionStubPage, regionStubMetadata } from '@/components/world/StubPages';
import { RegionGuide, regionGuideMetadata } from '@/components/guide/RegionGuide';
import { getRegionStub, getStateBySlug } from '@/lib/queries';
import { isReservedSlug } from '@/lib/routes';

/**
 * /{country}/{region}: a published region outside India renders its guide
 * (Phase 4 wave 1); any other region is a place card. See ../page.tsx for why
 * dynamic.
 */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string; region: string }>;
}

async function load(country: string, region: string) {
  if (isReservedSlug(country)) return null;
  const guide = await getStateBySlug(region, country);
  if (guide) return { kind: 'guide', guide } as const;
  const stub = await getRegionStub(country, region);
  return stub ? ({ kind: 'stub', stub } as const) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, region } = await params;
  const d = await load(country, region);
  if (!d) return {};
  return d.kind === 'guide' ? regionGuideMetadata(d.guide) : regionStubMetadata(d.stub);
}

export default async function RegionPage({ params }: Props) {
  const { country, region } = await params;
  const d = await load(country, region);
  if (!d) notFound();
  return d.kind === 'guide' ? <RegionGuide state={d.guide} /> : <RegionStubPage d={d.stub} />;
}
