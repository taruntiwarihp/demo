import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAllPublishedPaths, getCity, getCityStub } from '@/lib/queries';
import { CityStubPage, cityStubMetadata } from '@/components/world/StubPages';
import { CityGuide, cityGuideMetadata } from '@/components/guide/CityGuide';
import { buildTimeParams } from '@/lib/prerender';

interface Props {
  params: Promise<{ state: string; city: string }>;
}

async function allParams() {
  const { cityRows } = await getAllPublishedPaths();
  return cityRows.filter((c) => c.countrySlug === 'india').map((c) => ({ state: c.stateSlug, city: c.citySlug }));
}

/** Built on first request, not at build — see lib/prerender.ts. */
export async function generateStaticParams() {
  return buildTimeParams(allParams);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { state, city: citySlug } = await params;
  const city = await getCity(state, citySlug);
  if (!city) {
    // Not covered yet: the world gazetteer's place card (noindex), or a 404.
    const stub = await getCityStub('india', state, citySlug);
    return stub ? cityStubMetadata(stub) : {};
  }
  return cityGuideMetadata(city);
}

export const revalidate = 3600;

export default async function CityPage({ params }: Props) {
  const { state, city: citySlug } = await params;
  const city = await getCity(state, citySlug);
  if (!city) {
    const stub = await getCityStub('india', state, citySlug);
    if (!stub) notFound();
    return <CityStubPage d={stub} />;
  }
  return <CityGuide city={city} />;
}
