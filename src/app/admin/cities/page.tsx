import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { cityPublishCheck } from '@/lib/city-publish';
import { cityPublishInput, waveCities } from '@/lib/city-admin';
import { PageHeader, Table, Th, Td, StateBadge, Button, EmptyRow } from '@/components/admin/ui';
import { publishCity, saveCityIntro } from './actions';

export const metadata = { title: 'Target cities' };
export const dynamic = 'force-dynamic';

/**
 * Waves 0 and 1 (roadmap Phase 4): the target cities (India, then UAE,
 * Thailand, Singapore, Vietnam), filterable by country, how close each is to the
 * city-page minimum, and the two editor steps that publish a new city:
 * write or approve its intro, then publish (checked again on the server).
 */
const COUNTRY_FILTER = [
  ['india', 'India'], ['united-arab-emirates', 'UAE'], ['thailand', 'Thailand'], ['singapore', 'Singapore'], ['vietnam', 'Vietnam'],
] as const;

export default async function CitiesPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());
  const sp = await searchParams;
  const country = COUNTRY_FILTER.find(([slug]) => slug === sp.country)?.[0];
  const cities = await waveCities(country);
  const checks = new Map(await Promise.all(cities.filter((c) => c.state !== 'published').map(async (c) => {
    const input = await cityPublishInput(c.id);
    return [c.id, input ? cityPublishCheck(input) : null] as const;
  })));
  const live = cities.filter((c) => c.state === 'published').length;

  return (
    <>
      <PageHeader
        title="Target cities"
        subtitle={`${cities.length} target cities${country ? ` in ${COUNTRY_FILTER.find(([s]) => s === country)?.[1]}` : ' (wave 0: India; wave 1: UAE, Thailand, Singapore, Vietnam)'}, ${live} live. A new city goes public only with an approved intro, 8 approved places across 2 categories (each with a photo) and a city photo. The same rule holds in every country. Places discovered from Wikidata wait in the queue as drafts until you approve them.`}
      />
      <nav aria-label="Filter by country" className="mb-4 flex flex-wrap gap-1.5 text-[13px]">
        <Link href={routes.admin.cities()}
          className={`rounded-full border px-2.5 py-0.5 ${!country ? 'border-ink bg-ink text-white' : 'border-[#E3E0DA] bg-white'}`}>
          All countries
        </Link>
        {COUNTRY_FILTER.map(([slug, label]) => (
          <Link key={slug} href={`${routes.admin.cities()}?country=${slug}`}
            className={`rounded-full border px-2.5 py-0.5 ${country === slug ? 'border-ink bg-ink text-white' : 'border-[#E3E0DA] bg-white'}`}>
            {label}
          </Link>
        ))}
      </nav>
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
                  <Link href={routes.city(c.stateSlug, c.slug, c.countrySlug)} className="font-medium hover:underline">{c.name}</Link>
                  <p className="text-[12px] text-ink-soft">{c.regionName}, {c.countryName} · wave {c.wave}{c.regionState !== 'published' ? ' (region not live yet)' : ''}</p>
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
