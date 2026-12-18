import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EntityGuide, entityGuideMetadata } from '@/components/guide/EntityGuide';
import { getEntity } from '@/lib/queries';
import { isCategory, isReservedSlug } from '@/lib/routes';

/**
 * /{country}/{region}/{city}/{category}/{slug} outside India (Phase 4 wave 1).
 * getEntity reads published rows only (rule 1): a draft, an entry in review
 * or an approved entry still waiting for its city is a 404 here.
 */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string; region: string; city: string; category: string; slug: string }>;
}

async function load(p: { country: string; region: string; city: string; category: string; slug: string }) {
  if (isReservedSlug(p.country) || !isCategory(p.category)) return null;
  return getEntity(p.region, p.city, p.category, p.slug, p.country);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const entity = await load(await params);
  return entity ? entityGuideMetadata(entity) : {};
}

export default async function ForeignEntityPage({ params }: Props) {
  const entity = await load(await params);
  if (!entity) notFound();
  return <EntityGuide entity={entity} />;
}
