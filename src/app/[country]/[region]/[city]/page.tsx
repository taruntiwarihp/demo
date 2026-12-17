import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CityStubPage, cityStubMetadata } from '@/components/world/StubPages';
import { getCityStub } from '@/lib/queries';
import { isReservedSlug } from '@/lib/routes';

/** /{country}/{region}/{city}: a city place card. See ../../page.tsx for why dynamic. */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string; region: string; city: string }>;
}

async function load(country: string, region: string, city: string) {
  if (isReservedSlug(country)) return null;
  return getCityStub(country, region, city);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, region, city } = await params;
  const d = await load(country, region, city);
  return d ? cityStubMetadata(d) : {};
}

export default async function CityPlacePage({ params }: Props) {
  const { country, region, city } = await params;
  const d = await load(country, region, city);
  if (!d) notFound();
  return <CityStubPage d={d} />;
}
