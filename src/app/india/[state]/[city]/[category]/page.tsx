import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAllPublishedPaths, getCity } from '@/lib/queries';
import { CategoryGuide, categoryGuideMetadata } from '@/components/guide/CategoryGuide';
import { isCategory } from '@/lib/routes';
import { buildTimeParams } from '@/lib/prerender';

interface Props {
  params: Promise<{ state: string; city: string; category: string }>;
}

async function allParams() {
  const { entityRows } = await getAllPublishedPaths();
  // Only categories that actually have entries — a pre-rendered empty
  // category page is a crawlable dead end.
  const seen = new Set<string>();
  const out: { state: string; city: string; category: string }[] = [];
  for (const r of entityRows) {
    if (r.countrySlug !== 'india') continue;
    const key = `${r.stateSlug}/${r.citySlug}/${r.category}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ state: r.stateSlug, city: r.citySlug, category: r.category });
  }
  return out;
}

/** Built on first request, not at build — see lib/prerender.ts. */
export async function generateStaticParams() {
  return buildTimeParams(allParams);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { state, city: citySlug, category } = await params;
  if (!isCategory(category)) return {};
  const city = await getCity(state, citySlug);
  if (!city) return {};
  return categoryGuideMetadata(city, category);
}

export const revalidate = 3600;

export default async function CategoryPage({ params }: Props) {
  const { state, city: citySlug, category } = await params;
  if (!isCategory(category)) notFound();

  const city = await getCity(state, citySlug);
  if (!city) notFound();
  return <CategoryGuide city={city} category={category} />;
}
