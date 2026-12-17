import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, chmodSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  decideNext, gateG10, gateG1, gateG2, gateG3, gateG4, gateG5, gateG6, gateG7, judgeGates, runCodeGates, properNouns,
} from '@/pipeline/gates';
import { computeConfidence, licenceAllowed } from '@/pipeline/confidence';
import { verifyCandidates } from '@/pipeline/verify';
import { planRequests, idempotencyKey } from '@/pipeline/jobs';
import { robotsAllows, wikidataMatches, htmlToText } from '@/pipeline/collect';
import { overlap, sameClaim, wordDiff, hashOf, timesIn, paragraphsOf, sentencesOf } from '@/pipeline/text';
import { extractJson, parseReply, JudgeReply } from '@/pipeline/schemas';
import type { DraftCopy, GateContext } from '@/pipeline/types';

/* A page that passes every code gate; each test plants one problem in it. */

const RESEARCH = `Amber Fort or Amer Fort is a fort located in Amer, Rajasthan, India. Amer is a town with an area of 4 square kilometres located 11 kilometres from Jaipur, the capital of Rajasthan. Located high on a hill, it is the principal tourist attraction in Jaipur. The town of Amer was originally built by Meenas, and later it was ruled by Raja Man Singh I.`;

function ctx(over: Partial<GateContext> = {}): GateContext {
  return {
    entity: {
      id: 1, name: 'Amer Fort', category: 'places', typeLabel: 'Fort', aliases: ['Amber Fort'],
      cityName: 'Jaipur', stateName: 'Rajasthan', countryName: 'India', neighbourhoods: ['Amer'],
      lat: 26.9855, lon: 75.8513, hasHeroImage: true,
    },
    city: { lat: 26.9124, lon: 75.7873, radiusKm: 40 },
    facts: [
      { ref: 'f1', type: 'price', key: 'entry', value: '₹100 Indian / ₹500 foreign', confidence: 'high' },
      { ref: 'f2', type: 'opening_hours', key: 'hours', value: '8:00–17:30', confidence: 'high' },
      { ref: 'f3', type: 'duration', key: 'duration', value: '150 min', confidence: 'medium' },
      { ref: 'f4', type: 'crowd', key: 'crowd', value: 'Coaches after 10:00', confidence: 'medium' },
      { ref: 'c9', type: 'history', key: 'inception_year', value: 'Dates from 1592', confidence: 'medium' },
    ],
    sources: [
      { title: 'ASI ticketed monuments', licence: 'GoI', tier: 1, publisher: 'Archaeological Survey of India' },
      { title: 'Wikidata Q456817', licence: 'CC0', tier: 4, publisher: 'Wikidata' },
    ],
    images: [{ licence: 'CC BY-SA 4.0', attribution: 'Photo: A. Person, CC BY-SA 4.0, via Wikimedia Commons' }],
    research: [{ licence: 'CC BY-SA 4.0', text: RESEARCH, url: 'https://en.wikipedia.org/wiki/Amber_Fort' }],
    openConflicts: [],
    sameTypeTexts: [{ entityId: 2, text: 'Hawa Mahal is a palace of pink sandstone with a screen wall of small windows facing the street.' }],
    ...over,
  };
}

function copy(over: Partial<DraftCopy> = {}): DraftCopy {
  return {
    answer: 'Amer Fort opens 8:00–17:30. Entry costs ₹100 for Indian visitors and ₹500 for foreign visitors, and a visit takes about 150 min. The fort dates from 1592. Coaches arrive after 10:00, so the early hours are quieter for a first walk through the courtyards.',
    blocks: [
      { heading: 'What it is', bodyMd: 'A hilltop fort whose oldest parts date from 1592, reached on foot or by road from Jaipur.', citedFactIds: ['c9'] },
      { heading: 'When to go', bodyMd: 'Gates open at 8:00 and close at 17:30. Coaches arrive after 10:00, so come early.', citedFactIds: ['f2', 'f4'] },
    ],
    faqs: [
      { question: 'How much is entry?', answer: '₹100 for Indian visitors, ₹500 for foreign visitors.', citedFactIds: ['f1'] },
      { question: 'How long does a visit take?', answer: 'Plan on 150 min.', citedFactIds: ['f3'] },
    ],
    ...over,
  };
}

describe('pipeline gates: the clean page passes', () => {
  it('passes G1–G7 and goes to the judge', () => {
    const { results } = runCodeGates(copy(), ctx());
    const failed = results.filter((r) => !r.passed);
    expect(failed.map((r) => `${r.gate}: ${r.reasons.join('; ')}`)).toEqual([]);
    expect(decideNext(results, 0, false)).toEqual({ kind: 'judge' });
  });
});

describe('G1 grounding: planted numbers and names are caught', () => {
  it('a number that is in no fact fails', () => {
    const c = copy({ answer: copy().answer.replace('dates from 1592', 'dates from 1599') });
    const r = gateG1(c, ctx());
    expect(r.passed).toBe(false);
    expect(r.reasons.join()).toContain('"1599"');
  });
  it('an invented price fails', () => {
    const c = copy();
    c.faqs[0]!.answer = '₹100 for Indian visitors, ₹650 for foreign visitors.';
    expect(gateG1(c, ctx()).reasons.join()).toContain('"650"');
  });
  it('a time written differently is still the same time', () => {
    const c = copy();
    c.blocks[1]!.bodyMd = 'Gates open at 8 am and close at 5:30 pm. Coaches arrive after 10:00.';
    expect(gateG1(c, ctx()).passed).toBe(true);
  });
  it('a time that is not in the facts fails', () => {
    const c = copy();
    c.blocks[1]!.bodyMd = 'Gates close at 6:30 pm.';
    expect(gateG1(c, ctx()).reasons.join()).toContain('6:30 pm');
  });
  it('a proper noun no fact mentions fails', () => {
    const c = copy();
    c.blocks[0]!.bodyMd = 'The fort was built for the court of Raja Man Singh above the lake.';
    const r = gateG1(c, ctx());
    expect(r.passed).toBe(false);
    expect(r.reasons.join()).toMatch(/"Raja"|"Man"|"Singh"/);
  });
  it('finds names mid-sentence and multi-word names at a sentence start', () => {
    expect(properNouns('Visitors climb to the Sheesh Mahal. Raja Man Singh built it.')).toEqual(
      expect.arrayContaining(['Sheesh', 'Mahal', 'Raja', 'Man', 'Singh']),
    );
    expect(properNouns('Tickets are sold at the gate.')).toEqual([]);
    expect(properNouns('The Amer Road bus stops 8 km away.')).toEqual(['Amer', 'Road']);
  });
});

describe('G2 source reliability', () => {
  it('a key fact at medium confidence fails', () => {
    const c2 = ctx();
    c2.facts[1] = { ...c2.facts[1]!, confidence: 'medium' };
    const g1 = gateG1(copy(), c2);
    const r = gateG2(copy(), c2, g1.groundedBy);
    expect(r.passed).toBe(false);
    expect(r.reasons.join()).toContain('key facts must be high');
  });
  it('citing a ref that is not on the page fails', () => {
    const c = copy();
    c.blocks[0]!.citedFactIds = ['c77'];
    expect(gateG2(c, ctx(), new Set()).reasons.join()).toContain('"c77"');
  });
});

describe('G3 consistency: a conflicting source holds the page', () => {
  it('verify turns two disagreeing sources into a conflict and holds the claims', () => {
    const doc = 'Entry fee: ₹200 for Indian citizens. The fort opens at 8:00 and closes at 17:30.';
    const out = verifyCandidates({
      entityId: 1,
      entity: { lat: 26.9855, lon: 75.8513 },
      city: { lat: 26.9124, lon: 75.7873, radiusKm: 40 },
      candidates: [
        { id: 40, type: 'price', key: 'entry', value: '₹200 Indian', quote: 'Entry fee: ₹200 for Indian citizens.', tier: 2,
          publisher: 'tourism.rajasthan.gov.in', sourceTitle: 'Rajasthan Tourism', docText: doc },
        { id: 41, type: 'opening_hours', key: 'hours', value: '8 am to 5:30 pm', quote: 'The fort opens at 8:00 and closes at 17:30.', tier: 2,
          publisher: 'tourism.rajasthan.gov.in', sourceTitle: 'Rajasthan Tourism', docText: doc },
      ],
      liveFacts: [{ id: 1, key: 'entry', value: '₹100 Indian / ₹500 foreign' }, { id: 2, key: 'hours', value: '8:00–17:30' }],
    });
    expect(out.conflicts.map((c) => c.key)).toEqual(['entry']);
    expect(out.candidates.find((c) => c.id === 40)!.status).toBe('held');
    // The same hours written another way agree, and a tier 2 source makes them high.
    const hours = out.candidates.find((c) => c.id === 41)!;
    expect(hours.status).toBe('verified');
    expect(hours.confidence).toBe('high');
  });
  it('an open conflict fails G3 and goes to a person, not to a rewrite', () => {
    const c = ctx({ openConflicts: [{ key: 'entry' }] });
    const { results } = runCodeGates(copy(), c);
    expect(results.find((r) => r.gate === 'G3')!.passed).toBe(false);
    expect(decideNext(results, 0, false)).toMatchObject({ kind: 'queue', status: 'gate_failed' });
  });
  it('a contradiction the judge finds fails G3', () => {
    const r = gateG3(ctx(), { usefulness: 5, editorial: 5, notes: [],
      contradictions: [{ text: 'opens at 9:00', factRef: 'f2', why: 'the fact says 8:00' }] });
    expect(r.passed).toBe(false);
  });
});

describe('G4 licensing: copied CC BY-SA text and bad licences are caught', () => {
  it('a sentence copied from Wikipedia fails', () => {
    const c = copy();
    c.blocks[0]!.bodyMd = 'Located high on a hill, it is the principal tourist attraction in Jaipur. It dates from 1592.';
    const r = gateG4(c, ctx());
    expect(r.passed).toBe(false);
    expect(r.reasons.join()).toContain('wikipedia.org');
  });
  it('own wording passes', () => {
    expect(gateG4(copy(), ctx()).passed).toBe(true);
  });
  it('a source with a non-free licence fails', () => {
    const c = ctx();
    c.sources.push({ title: 'Some travel blog', licence: 'All rights reserved', tier: 6, publisher: 'blog' });
    expect(gateG4(copy(), c).reasons.join()).toContain('All rights reserved');
  });
  it('an image without attribution fails', () => {
    expect(gateG4(copy(), ctx({ images: [{ licence: 'CC BY 4.0', attribution: '' }] })).passed).toBe(false);
  });
  it('licence allow-list', () => {
    expect(licenceAllowed('CC0')).toBe(true);
    expect(licenceAllowed('CC-BY-SA 3.0')).toBe(true);
    expect(licenceAllowed('ODbL')).toBe(true);
    expect(licenceAllowed('CC BY-NC 4.0')).toBe(false);
    expect(licenceAllowed(null)).toBe(false);
  });
  it('overlap measures copied wording', () => {
    expect(overlap(RESEARCH, RESEARCH).share).toBe(1);
    expect(overlap('A quiet courtyard fort above the town, open early.', RESEARCH).share).toBe(0);
  });
});

describe('G5 uniqueness and G6 completeness', () => {
  it('a near-copy of another page of the same type fails G5', () => {
    const c = ctx({ sameTypeTexts: [{ entityId: 9, text: copy().answer + ' ' + copy().blocks.map((b) => b.bodyMd).join(' ') }] });
    expect(gateG5(copy(), c).passed).toBe(false);
  });
  it('coordinates outside the city fail G6', () => {
    const c = ctx();
    c.entity.lat = 53.96; c.entity.lon = 54.24; // the seed's wrong Wikidata item: a village in Russia
    const r = gateG6(copy(), c);
    expect(r.passed).toBe(false);
    expect(r.reasons.join()).toContain('km from the city centre');
  });
  it('too few facts, one source and no hero fail G6', () => {
    const r = gateG6(copy(), ctx({ facts: ctx().facts.slice(0, 2), sources: [ctx().sources[1]!], entity: { ...ctx().entity, hasHeroImage: false } }));
    expect(r.reasons.length).toBeGreaterThanOrEqual(4);
  });
  it('verify rejects coordinates outside the city', () => {
    const out = verifyCandidates({
      entityId: 1, entity: { lat: 26.9855, lon: 75.8513 }, city: { lat: 26.9124, lon: 75.7873, radiusKm: 40 },
      candidates: [{ id: 1, type: 'coordinates', key: 'coordinates', value: '53.96528,54.24000', quote: 'Coordinates: 53.96528,54.24000.',
        tier: 4, publisher: 'Wikidata', sourceTitle: 'Wikidata', docText: '' }],
      liveFacts: [],
    });
    expect(out.candidates[0]!.status).toBe('rejected');
  });
});

describe('G7 technical fixes, G8/G9 and what happens next', () => {
  it('sets headings in sentence case and adds the question mark', () => {
    const c = copy();
    c.blocks[1]!.heading = 'When To Visit';
    c.faqs[0]!.question = 'How much is entry';
    const { fixed, result } = gateG7(c, ctx());
    expect(fixed.blocks[1]!.heading).toBe('When to visit');
    expect(fixed.faqs[0]!.question).toBe('How much is entry?');
    expect(result.passed).toBe(true);
  });
  it('a grounding failure is rewritten at most twice, then queued', () => {
    const fail = [{ gate: 'G1' as const, passed: false, critical: true, score: null, reasons: ['number "9" is not in any fact'] }];
    expect(decideNext(fail, 0, false).kind).toBe('rewrite');
    expect(decideNext(fail, 1, false).kind).toBe('rewrite');
    expect(decideNext(fail, 2, false)).toMatchObject({ kind: 'queue', status: 'gate_failed' });
  });
  it('a low judge score is rewritten; a good one goes to review', () => {
    const low = judgeGates({ usefulness: 3, editorial: 4, contradictions: [], notes: ['answer omits the price'] });
    expect(decideNext(low, 0, true).kind).toBe('rewrite');
    const good = judgeGates({ usefulness: 4, editorial: 5, contradictions: [], notes: [] });
    expect(decideNext(good, 0, true)).toMatchObject({ kind: 'queue', status: 'editor_review' });
  });
});

describe('verify: claims must be in their source', () => {
  const base = { entityId: 1, entity: { lat: null, lon: null }, city: { lat: null, lon: null, radiusKm: 40 }, liveFacts: [] };
  it('a quote that is not in the document is rejected', () => {
    const out = verifyCandidates({ ...base, candidates: [{ id: 1, type: 'history', key: 'built_year', value: 'Built in 1592',
      quote: 'The fort was built in 1592 by Raja Man Singh.', tier: 6, publisher: 'Wikipedia', sourceTitle: 'W', docText: RESEARCH }] });
    expect(out.candidates[0]!.reasons).toContain('quote not found in the source text');
  });
  it('a value with a number the quote lacks is rejected', () => {
    const out = verifyCandidates({ ...base, candidates: [{ id: 1, type: 'location', key: 'distance', value: '12 km from Jaipur',
      quote: 'located 11 kilometres from Jaipur', tier: 6, publisher: 'Wikipedia', sourceTitle: 'W', docText: RESEARCH }] });
    expect(out.candidates[0]!.status).toBe('rejected');
  });
  it('a research-only source alone is low confidence', () => {
    const out = verifyCandidates({ ...base, candidates: [{ id: 1, type: 'location', key: 'distance', value: '11 km from Jaipur',
      quote: 'located 11 kilometres from Jaipur', tier: 6, publisher: 'Wikipedia', sourceTitle: 'W', docText: RESEARCH }] });
    expect(out.candidates[0]).toMatchObject({ status: 'verified', confidence: 'low' });
  });
});

describe('confidence (roadmap §9.2)', () => {
  it('tier 1–2 is high; two independent tier ≤ 4 is high; one tier 3–4 is medium; else low', () => {
    expect(computeConfidence([{ tier: 1, publisher: 'ASI' }]).confidence).toBe('high');
    expect(computeConfidence([{ tier: 4, publisher: 'Wikidata' }, { tier: 4, publisher: 'OSM' }]).confidence).toBe('high');
    expect(computeConfidence([{ tier: 4, publisher: 'Wikidata' }, { tier: 4, publisher: 'wikidata' }]).confidence).toBe('medium');
    expect(computeConfidence([{ tier: 4, publisher: 'Wikidata' }]).confidence).toBe('medium');
    expect(computeConfidence([{ tier: 5, publisher: 'Press' }, { tier: 6, publisher: 'Wikipedia' }]).confidence).toBe('low');
  });
});

describe('jobs: idempotency keys and the per-run cap', () => {
  it('the same target, stage and input give the same key', () => {
    expect(idempotencyKey('entity', 1, 'collect', hashOf({ cycle: 'c1' })))
      .toBe(idempotencyKey('entity', 1, 'collect', hashOf({ cycle: 'c1' })));
    expect(hashOf({ a: 1, b: 2 })).toBe(hashOf({ b: 2, a: 1 }));
    expect(hashOf({ cycle: 'c1' })).not.toBe(hashOf({ cycle: 'c2' }));
  });
  it('the cap stops the plan and says so', () => {
    const jobs = [1, 2, 3, 4, 5].map((id) => ({ id, stage: 'extract' as const }));
    const p = planRequests(jobs, { maxCalls: 2, callsUsed: 0, pending: 0 }, 2);
    expect(p.requests.map((r) => r.jobs.length)).toEqual([2, 2]);
    expect(p.capped).toBe(true);
    const spent = planRequests(jobs, { maxCalls: 6, callsUsed: 5, pending: 1 }, 2);
    expect(spent.requests).toEqual([]);
    expect(spent.capped).toBe(true);
    const fits = planRequests(jobs.slice(0, 2), { maxCalls: 6, callsUsed: 0, pending: 0 }, 2);
    expect(fits).toMatchObject({ capped: false });
    expect(fits.requests).toHaveLength(1);
  });
  it('rewrites and first drafts never share a request', () => {
    const p = planRequests([{ id: 1, stage: 'write' as const }, { id: 2, stage: 'rewrite' as const }], { maxCalls: 9, callsUsed: 0, pending: 0 }, 2);
    expect(p.requests).toHaveLength(2);
    expect(p.requests.every((r) => r.purpose === 'write')).toBe(true);
  });
});

describe('reply parsing', () => {
  it('closes a missing final brace (seen in the first real judge reply), and the schema still checks it', () => {
    const text = '{"entities":[{"entity_id":18,"usefulness":4,"editorial":4,"contradictions":[],"notes":["a","b"]}]';
    const r = parseReply(JudgeReply, text);
    expect(r.entities[0]!.entity_id).toBe(18);
  });
  it('still refuses a reply cut off inside a string or mid-value', () => {
    expect(() => extractJson('{"entities":[{"notes":["cut off her')).toThrow(/unterminated/);
    expect(() => extractJson('{"entities":[{"usefulness":')).toThrow(/unterminated/);
    expect(() => extractJson('no json here')).toThrow(/no JSON/);
  });
  it('reads fenced and embedded JSON', () => {
    expect(extractJson('Here:\n```json\n{"a":[1,{"b":"}"}]}\n```')).toEqual({ a: [1, { b: '}' }] });
    expect(extractJson('text {"a":1} more')).toEqual({ a: 1 });
  });
});

describe('collector helpers', () => {
  it('reads robots.txt', () => {
    const robots = 'User-agent: *\nDisallow: /en/list/\nAllow: /en/list/open\n\nUser-agent: BadBot\nDisallow: /';
    expect(robotsAllows(robots, '/en/list/232/')).toBe(false);
    expect(robotsAllows(robots, '/en/list/open/1')).toBe(true);
    expect(robotsAllows(robots, '/about')).toBe(true);
    expect(robotsAllows('', '/x')).toBe(true);
    // UNESCO's real rules: wildcards must not turn into "disallow everything".
    const unesco = 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: * # all\ndisallow: *&search*\nDisallow: */list/*=*\ndisallow: *mode=rss* # feeds';
    expect(robotsAllows(unesco, '/en/list/232/')).toBe(true);
    expect(robotsAllows(unesco, '/en/list/?a=1')).toBe(false);
    expect(robotsAllows(unesco, '/en/news/?mode=rss')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf$', '/a/b.pdf')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf$', '/a/b.pdf.html')).toBe(true);
  });
  it('rejects a Wikidata id that points somewhere else', () => {
    const amer = { name: 'Amer Fort', aliases: ['Amber Fort'], lat: 26.9855, lon: 75.8513 };
    expect(wikidataMatches({ label: 'Shelkanovo', coord: { lat: 53.965, lon: 54.24 } }, amer).ok).toBe(false);
    expect(wikidataMatches({ label: 'Amber Fort', coord: { lat: 26.9859, lon: 75.8507 } }, amer).ok).toBe(true);
    expect(wikidataMatches({ label: 'Amber Fort', coord: null }, { ...amer, lat: null, lon: null }).ok).toBe(true);
  });
  it('strips HTML to text', () => {
    expect(htmlToText('<p>Open <b>8&nbsp;am</b></p><script>x()</script>')).toBe('Open 8 am');
  });
  it('text helpers', () => {
    expect(sameClaim('8:00–17:30', '8 am to 5:30 pm')).toBe(true);
    expect(sameClaim('₹100 Indian', '₹200 Indian')).toBe(false);
    expect(timesIn('5:30 pm')).toEqual([17 * 60 + 30]);
    expect(wordDiff('a b c', 'a x c').map((p) => p.op)).toEqual(['same', 'del', 'add', 'same']);
  });
});

/* ── the host CLI wrapper, with a stub instead of the real CLI ───────────── */

describe('scripts/pipeline-call.sh (stub CLI, no model calls)', () => {
  const repo = fileURLToPath(new URL('../..', import.meta.url));
  let dir: string;
  const stub = (body: string) => {
    const p = join(dir, 'claude-stub.sh');
    writeFileSync(p, `#!/bin/bash\ncat > /dev/null\n${body}\n`);
    chmodSync(p, 0o755);
    return p;
  };
  const request = (id: string) => writeFileSync(join(dir, 'work', 'req', `${id}.json`), JSON.stringify({
    id, purpose: 'extract', model: 'sonnet', prompt_version: 'extract-v1+test', run_id: 1, item_ids: [1],
    system: 'system', input: '{"entities":[]}',
  }));
  const run = (claude: string, max: number, env: Record<string, string> = {}) => spawnSync(
    'bash', [join(repo, 'scripts', 'pipeline-call.sh'), join(dir, 'work'), String(max)],
    { encoding: 'utf8', env: { ...process.env, CLAUDE_BIN: claude, PIPELINE_SKIP_USAGE: '1',
      PIPELINE_CLI_LOG: join(dir, 'cli.jsonl'), PIPELINE_KILL_FILE: join(dir, 'STOP'), ...env } },
  );
  const OK = `echo '{"type":"result","is_error":false,"result":"{\\"entities\\":[]}","usage":{"input_tokens":3,"output_tokens":2}}'`;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ft-pipeline-'));
    mkdirSync(join(dir, 'work', 'req'), { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('stops at the call cap and logs every call', () => {
    ['a', 'b', 'c'].forEach(request);
    const r = run(stub(OK), 2);
    expect(r.status).toBe(3);
    expect(r.stdout.trim().split('\n').pop()).toBe('2');
    expect(readdirSync(join(dir, 'work', 'res')).sort()).toEqual(['a.json', 'b.json']);
    const log = readFileSync(join(dir, 'cli.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({ id: 'a', purpose: 'extract', item_ids: [1], exit_status: 0 });
    expect(typeof log[0].duration_ms).toBe('number');
    expect(log[0].output_bytes).toBeGreaterThan(0);
    expect(JSON.parse(readFileSync(join(dir, 'work', 'res', 'a.json'), 'utf8')).result).toBe('{"entities":[]}');
  });
  it('the kill switch stops before any call', () => {
    request('a');
    writeFileSync(join(dir, 'STOP'), '');
    const r = run(stub(OK), 5);
    expect(r.status).toBe(4);
    expect(existsSync(join(dir, 'work', 'res', 'a.json'))).toBe(false);
  });
  it('a plan-limit reply stops the run', () => {
    ['a', 'b'].forEach(request);
    const r = run(stub(`echo '{"type":"result","is_error":true,"result":"Claude AI usage limit reached"}'; exit 1`), 5);
    expect(r.status).toBe(5);
    expect(readdirSync(join(dir, 'work', 'res'))).toEqual(['a.json']);
  });
  it('the usage guard fails closed when it cannot read the allowance', () => {
    request('a');
    const r = run(stub(OK), 5, { PIPELINE_SKIP_USAGE: '0', CLAUDE_CREDENTIALS: join(dir, 'missing.json') });
    expect(r.status).toBe(5);
    expect(r.stdout.trim()).toBe('0');
  });
  it('is valid bash', () => {
    expect(() => execFileSync('bash', ['-n', join(repo, 'scripts', 'pipeline-call.sh')])).not.toThrow();
    expect(() => execFileSync('bash', ['-n', join(repo, 'scripts', 'pipeline-night.sh')])).not.toThrow();
  });
});

describe('G10 readability: short paragraphs, easy to listen to (owner rule 2026-12-17)', () => {
  const sentence = (n: number) => Array.from({ length: n }, (_, i) => (i ? `word${i}` : "Word")).join(' ') + '.';
  it('the clean page passes', () => {
    expect(gateG10(copy())).toMatchObject({ gate: 'G10', passed: true, critical: true });
  });
  it('splits paragraphs on blank lines and reads "- " lines as one list', () => {
    expect(paragraphsOf('One.\n\nTwo.\n- a\n')).toEqual([
      { kind: 'p', lines: ['One.'] }, { kind: 'p', lines: ['Two. - a'] },
    ]);
    expect(paragraphsOf('Intro.\n\n- Gates open at 8:00\n- Close at 17:30')).toEqual([
      { kind: 'p', lines: ['Intro.'] }, { kind: 'list', lines: ['Gates open at 8:00', 'Close at 17:30'] },
    ]);
  });
  it('splits sentences but not after St. or inside a.m. times', () => {
    expect(sentencesOf('Visit St. Mary\'s first. It opens at 8 a.m. daily. Go early!')).toEqual([
      "Visit St. Mary's first.", 'It opens at 8 a.m. daily.', 'Go early!',
    ]);
  });
  it('a wall of text fails and asks for a split', () => {
    const wall = Array.from({ length: 5 }, () => sentence(12)).join(' ');
    const r = gateG10(copy({ blocks: [{ heading: 'What it is', bodyMd: wall, citedFactIds: [] }, copy().blocks[1]!] }));
    expect(r.passed).toBe(false);
    expect(r.reasons.join(' ')).toMatch(/60-word paragraph.*split it/);
  });
  it('four short sentences in one paragraph fail; the same text in two paragraphs passes', () => {
    const four = [sentence(6), sentence(6), sentence(6), sentence(6)];
    expect(gateG10(copy({ blocks: [{ heading: 'A', bodyMd: four.join(' '), citedFactIds: [] }] })).passed).toBe(false);
    expect(gateG10(copy({ blocks: [{ heading: 'A', bodyMd: `${four[0]} ${four[1]}\n\n${four[2]} ${four[3]}`, citedFactIds: [] }] })).passed).toBe(true);
  });
  it('a long sentence, a long list item and a long FAQ answer each fail', () => {
    expect(gateG10(copy({ answer: sentence(30) })).reasons[0]).toMatch(/30-word sentence/);
    const list = 'Before you go:\n\n- ' + sentence(22) + '\n- Carry water';
    expect(gateG10(copy({ blocks: [{ heading: 'A', bodyMd: list, citedFactIds: [] }] })).reasons[0]).toMatch(/22-word list item/);
    const faqs = [{ question: 'Q?', answer: `${sentence(20)} ${sentence(20)} ${sentence(10)}`, citedFactIds: [] }];
    expect(gateG10(copy({ faqs })).reasons[0]).toMatch(/answer is 50 words/);
  });
  it('a G10 failure sends the page back for a rewrite before any judge call', () => {
    const wall = Array.from({ length: 5 }, () => sentence(12)).join(' ');
    const { results } = runCodeGates(copy({ blocks: [{ heading: 'What it is', bodyMd: wall, citedFactIds: [] }, copy().blocks[1]!] }), ctx());
    const g10 = results.find((r) => r.gate === 'G10')!;
    expect(g10.passed).toBe(false);
    expect(decideNext([g10], 0, false).kind).toBe('rewrite');
    expect(decideNext([g10], 2, false)).toMatchObject({ kind: 'queue', status: 'gate_failed' });
  });
});
