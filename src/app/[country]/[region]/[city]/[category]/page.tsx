import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CategoryGuide, categoryGuideMetadata } from '@/components/guide/CategoryGuide';
import { getCity } from '@/lib/queries';
import { isCategory, isReservedSlug } from '@/lib/routes';

/**
 * /{country}/{region}/{city}/{category} outside India (Phase 4 wave 1).
 * Published cities only (rule 1): a draft city has no listing, so it 404s.
 * Dynamic like the rest of the [country] tree.
 */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string; region: string; city: string; category: string }>;
}

async function load(country: string, region: string, city: string) {
  if (isReservedSlug(country)) return null;
  return getCity(region, city, country);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, region, city: citySlug, category } = await params;
  if (!isCategory(category)) return {};
  const city = await load(country, region, citySlug);
  return city ? categoryGuideMetadata(city, category) : {};
}

export default async function ForeignCategoryPage({ params }: Props) {
  const { country, region, city: citySlug, category } = await params;
  if (!isCategory(category)) notFound();
  const city = await load(country, region, citySlug);
  if (!city) notFound();
  return <CategoryGuide city={city} category={category} />;
}
