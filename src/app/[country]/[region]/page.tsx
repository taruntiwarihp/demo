import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RegionStubPage, regionStubMetadata } from '@/components/world/StubPages';
import { getRegionStub } from '@/lib/queries';
import { isReservedSlug } from '@/lib/routes';

/** /{country}/{region}: a region place card. See ../page.tsx for why dynamic. */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string; region: string }>;
}

async function load(country: string, region: string) {
  if (isReservedSlug(country)) return null;
  return getRegionStub(country, region);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, region } = await params;
  const d = await load(country, region);
  return d ? regionStubMetadata(d) : {};
}

export default async function RegionPage({ params }: Props) {
  const { country, region } = await params;
  const d = await load(country, region);
  if (!d) notFound();
  return <RegionStubPage d={d} />;
}
