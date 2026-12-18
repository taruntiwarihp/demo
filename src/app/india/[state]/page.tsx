import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublishedStates, getRegionStub, getStateBySlug } from '@/lib/queries';
import { RegionStubPage, regionStubMetadata } from '@/components/world/StubPages';
import { RegionGuide, regionGuideMetadata } from '@/components/guide/RegionGuide';
import { buildTimeParams } from '@/lib/prerender';

interface Props {
  params: Promise<{ state: string }>;
}

async function allParams() {
  const states = await getPublishedStates();
  return states.map((s) => ({ state: s.slug }));
}

/** Built on first request, not at build — see lib/prerender.ts. */
export async function generateStaticParams() {
  return buildTimeParams(allParams);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { state: slug } = await params;
  const state = await getStateBySlug(slug);
  if (!state) {
    // Not covered yet: the world gazetteer's place card (noindex), or a 404.
    const stub = await getRegionStub('india', slug);
    return stub ? regionStubMetadata(stub) : {};
  }
  return regionGuideMetadata(state);
}

export const revalidate = 3600;

export default async function StatePage({ params }: Props) {
  const { state: slug } = await params;
  const state = await getStateBySlug(slug);
  if (!state) {
    const stub = await getRegionStub('india', slug);
    if (!stub) notFound();
    return <RegionStubPage d={stub} />;
  }
  return <RegionGuide state={state} />;
}
