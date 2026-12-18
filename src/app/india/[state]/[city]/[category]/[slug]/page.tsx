import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAllPublishedPaths, getEntity } from '@/lib/queries';
import { EntityGuide, entityGuideMetadata } from '@/components/guide/EntityGuide';
import { isCategory } from '@/lib/routes';
import { buildTimeParams } from '@/lib/prerender';

interface Props {
  params: Promise<{ state: string; city: string; category: string; slug: string }>;
}

async function allParams() {
  const { entityRows } = await getAllPublishedPaths();
  return entityRows.filter((r) => r.countrySlug === 'india').map((r) => ({
    state: r.stateSlug,
    city: r.citySlug,
    category: r.category,
    slug: r.slug,
  }));
}

/** Built on first request, not at build — see lib/prerender.ts. */
export async function generateStaticParams() {
  return buildTimeParams(allParams);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { state, city, category, slug } = await params;
  if (!isCategory(category)) return {};
  const entity = await getEntity(state, city, category, slug);
  if (!entity) return {};
  return entityGuideMetadata(entity);
}

export const revalidate = 3600;

export default async function EntityPage({ params }: Props) {
  const { state, city, category, slug } = await params;
  if (!isCategory(category)) notFound();

  const entity = await getEntity(state, city, category, slug);
  if (!entity) notFound();
  return <EntityGuide entity={entity} />;
}
