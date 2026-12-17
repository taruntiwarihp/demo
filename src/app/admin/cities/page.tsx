import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { cityPublishCheck } from '@/lib/city-publish';
import { cityPublishInput, waveCities } from '@/lib/city-admin';
import { PageHeader, Table, Th, Td, StateBadge, Button, EmptyRow } from '@/components/admin/ui';
import { publishCity, saveCityIntro } from './actions';

export const metadata = { title: 'Wave 0 cities' };
export const dynamic = 'force-dynamic';

/**
 * Wave 0 (roadmap Phase 4): the India target cities, how close each is to the
 * city-page minimum, and the two editor steps that publish a new city:
 * write or approve its intro, then publish (checked again on the server).
 */
export default async function CitiesPage() {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());
  const cities = await waveCities();
  const checks = new Map(await Promise.all(cities.filter((c) => c.state !== 'published').map(async (c) => {
    const input = await cityPublishInput(c.id);
    return [c.id, input ? cityPublishCheck(input) : null] as const;
  })));
  const live = cities.filter((c) => c.state === 'published').length;

  return (
    <>
      <PageHeader
        title="Wave 0 cities"
        subtitle={`${cities.length} India target cities, ${live} live. A new city goes public only with an approved intro, 8 approved places across 2 categories (each with a photo) and a city photo. Places discovered from Wikidata wait in the queue as drafts until you approve them.`}
      />
      <Table>
        <thead>
          <tr>
            <Th>City</Th>
            <Th>Page</Th>
            <Th>Places (draft · in review · approved · live)</Th>
            <Th>With photo</Th>
            <Th>What is missing</Th>
          </tr>
        </thead>
        <tbody>
          {cities.length === 0 ? (
            <EmptyRow colSpan={5}>No target cities found in the database.</EmptyRow>
          ) : cities.map((c) => {
            const check = checks.get(c.id);
            const n = (k: string) => c.counts[k] ?? 0;
            return (
              <tr key={c.id} className="align-top">
                <Td>
                  <Link href={routes.city(c.stateSlug, c.slug)} className="font-medium hover:underline">{c.name}</Link>
                  <p className="text-[12px] text-ink-soft">{c.regionName}{c.regionState !== 'published' ? ' (region not live yet)' : ''}</p>
                </Td>
                <Td><StateBadge state={c.state} /></Td>
                <Td className="tabular-nums text-[13px]">
                  {n('research') + n('draft')} · {n('ai_draft') + n('editor_review')} · {n('approved')} · {n('published')}
                </Td>
                <Td className="tabular-nums text-[13px]">{c.withHero}{c.hero ? ' · city photo ✓' : ' · no city photo'}</Td>
                <Td className="max-w-[52ch] text-[13px]">
                  {c.state === 'published' ? (
                    <span className="text-ink-soft">Live. New places publish when you approve them.</span>
                  ) : (
                    <>
                      {check?.ok ? (
                        <span className="font-medium text-verified">Ready to publish</span>
                      ) : (
                        <ul className="list-disc pl-4 text-ink-soft">
                          {check?.reasons.map((r) => <li key={r}>{r}</li>)}
                        </ul>
                      )}
                      <details className="mt-2">
                        <summary className="cursor-pointer text-link">Intro{c.intro ? ' (saved)' : ''}</summary>
                        <form action={saveCityIntro.bind(null, c.id)} className="mt-2 space-y-2">
                          <label className="block text-[12px] text-ink-soft" htmlFor={`intro-${c.id}`}>
                            40–160 words, short paragraphs (a blank line between them), only checked facts.
                          </label>
                          <textarea id={`intro-${c.id}`} name="intro" defaultValue={c.intro ?? ''} rows={6}
                            className="w-full rounded-lg border border-[#E3E0DA] p-2 text-[13px]" />
                          <Button type="submit">Save intro</Button>
                        </form>
                      </details>
                      <form action={publishCity.bind(null, c.id)} className="mt-2">
                        <Button variant="primary" type="submit" disabled={!check?.ok}>Publish city</Button>
                      </form>
                    </>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </>
  );
}
