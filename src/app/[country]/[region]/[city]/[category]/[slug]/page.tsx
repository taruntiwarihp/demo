import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EntityGuide, entityGuideMetadata } from '@/components/guide/EntityGuide';
import { getEntity, getEntityPreview, getPreviewCoords } from '@/lib/queries';
import { EntityPreviewPage, entityPreviewMetadata } from '@/components/world/StubPages';
import { isCategory, isReservedSlug } from '@/lib/routes';

/**
 * /{country}/{region}/{city}/{category}/{slug} outside India (Phase 4 wave 1).
 * getEntity reads published rows only (rule 1). A place still being checked
 * gets a noindex preview instead (owner 2026-12-18): name, type, its own
 * photo, map and outside links, never a fact. Anything else is a 404.
 */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ country: string; region: string; city: string; category: string; slug: string }>;
}

async function load(p: { country: string; region: string; city: string; category: string; slug: string }) {
  if (isReservedSlug(p.country) || !isCategory(p.category)) return null;
  const entity = await getEntity(p.region, p.city, p.category, p.slug, p.country);
  if (entity) return { kind: 'guide', entity } as const;
  const preview = await getEntityPreview(p.country, p.region, p.city, p.category, p.slug);
  return preview ? ({ kind: 'preview', preview } as const) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load(await params);
  if (!d) return {};
  return d.kind === 'guide' ? entityGuideMetadata(d.entity) : entityPreviewMetadata(d.preview);
}

export default async function ForeignEntityPage({ params }: Props) {
  const d = await load(await params);
  if (!d) notFound();
  if (d.kind === 'guide') return <EntityGuide entity={d.entity} />;
  const coords = await getPreviewCoords(d.preview.others.map((p) => p.id));
  return <EntityPreviewPage e={d.preview} coords={coords} />;
}
