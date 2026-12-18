import { normaliseQuery } from '@/lib/format';
import { FACT_TYPES, type CarFactTypeKey } from '@/lib/facts';
import { routes } from '@/lib/routes';
import { sentence, type Footnote, type Sentence } from '@/lib/ask/cite';
import type { AskAnswer } from '@/lib/ask/answer';
import type { AskIntent } from '@/lib/ask/intent';
import {
  carCompareSlug, filterModels, highestRange, lakh, liveCarFacts, lowestPrice,
  type CarCorpus, type CarFactC, type CarModelC,
} from '@/lib/cars';

/* ===========================================================================
   Ask FactTrail about cars (Phase 6). Plain code over published car facts:
   "range of Tata Nexon EV", "EVs under 15 lakh", "Nexon EV vs Windsor EV".
   Every value enters an answer only with its footnote (source + check date).
   With no published model, nothing is answered here (the travel path runs).
   =========================================================================== */

const EV_WORDS = /\b(evs?|electric (cars?|suvs?|vehicles?|hatchbacks?|sedans?|mpvs?)|e-?cars?)\b/;

/** Which spec a question asks for. */
const ASKS: [RegExp, CarFactTypeKey[]][] = [
  [/\b(range|how far|km on (a|one) (full )?charge|mileage)\b/, ['range_km']],
  [/\b(battery|kwh|capacity)\b/, ['battery_kwh']],
  [/\b(charg\w*|fast charg\w*|dc|ac charger)\b/, ['charge_dc_kw', 'charge_ac_kw']],
  [/\b(power|kw|bhp|ps|torque|nm|performance)\b/, ['power_kw', 'torque_nm']],
  [/\b(price|cost|costs|how much|ex.?showroom|lakh|crore)\b/, ['price_range']],
  [/\b(safety|ncap|crash|stars?|rating)\b/, ['safety_rating']],
  [/\b(seats?|seater|boot|luggage|space|litres?)\b/, ['seats', 'boot_l']],
  [/\b(warranty|guarantee)\b/, ['warranty']],
];

export function carsMatched(c: CarCorpus, q: string): CarModelC[] {
  const n = ` ${normaliseQuery(q)} `;
  const hits: { m: CarModelC; at: number }[] = [];
  for (const m of c.models) {
    const names = [`${m.brandName} ${m.name}`, m.name, ...m.aliases].map((x) => normaliseQuery(x)).filter((x) => x.length >= 2);
    const at = Math.min(...names.map((x) => n.indexOf(` ${x} `)).filter((i) => i >= 0), Infinity);
    if (at !== Infinity) hits.push({ m, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.m).filter((m, i, a) => a.indexOf(m) === i);
}

function intentFor(q: string): AskIntent {
  return {
    kind: 'cars', q: normaliseQuery(q), cityIds: [], entityIds: [], regionSlugs: [], category: null, typeKeys: [],
    months: [], filters: {}, factType: null, near: false, days: null, unsupported: null, rest: '', fromContext: false,
  };
}

/** Is this a question about cars FactTrail could answer from its car facts? */
export function isCarQuestion(c: CarCorpus, q: string): boolean {
  if (!c.models.length) return false;
  const n = normaliseQuery(q);
  return carsMatched(c, q).length > 0 || EV_WORDS.test(n);
}

function citer() {
  const notes: Footnote[] = [];
  const by = new Map<number, number>();
  return {
    notes,
    ref(m: CarModelC, f: CarFactC) {
      const have = by.get(f.id);
      if (have) return { ref: have };
      const n = notes.length + 1;
      by.set(f.id, n);
      notes.push({
        n, factId: f.id, label: FACT_TYPES[f.type]?.label ?? f.type, value: f.value,
        subject: `${m.brandName} ${m.name}`, href: m.path, verifiedAt: f.verifiedAt.toISOString(),
        sources: f.sources.slice(0, 3),
      });
      return { ref: n };
    },
  };
}

function line(cite: ReturnType<typeof citer>, m: CarModelC, f: CarFactC): Sentence {
  const label = FACT_TYPES[f.type]?.label ?? f.type;
  const q = f.qualifier && f.type !== 'price_range' ? ` (${f.qualifier})` : '';
  const v = f.variantName ? `, ${f.variantName}` : '';
  return sentence(`${label}${v}: ${f.value}${q}.`, cite.ref(m, f));
}

/** "under 15 lakh" -> 15; "above 400 km" -> 400. */
function numberBefore(n: string, unit: RegExp): number | null {
  const m = n.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${unit.source})`));
  return m ? Number(m[1]) : null;
}

export function answerCarQuestion(c: CarCorpus, question: string, now = new Date()): AskAnswer | null {
  if (!isCarQuestion(c, question)) return null;
  const n = normaliseQuery(question);
  const cite = citer();
  const lead: Sentence[] = [];
  const items: AskAnswer['items'] = [];
  const links: { label: string; href: string }[] = [];
  const named = carsMatched(c, question);
  const asked = ASKS.filter(([re]) => re.test(n)).flatMap(([, t]) => t);

  if (named.length >= 2 && /\b(vs|versus|compare|or|against|difference)\b/.test(n)) {
    const two = named.slice(0, 4);
    lead.push(sentence(`${two.map((m) => `${m.brandName} ${m.name}`).join(' and ')}: checked specs side by side.`));
    for (const m of two) {
      const fs = liveCarFacts(m, now).filter((f) => (asked.length ? asked : ['range_km', 'battery_kwh', 'price_range'] as CarFactTypeKey[]).includes(f.type)).slice(0, 4);
      items.push({ title: `${m.brandName} ${m.name}`, href: m.path, sub: m.bodyType ? `Electric ${m.bodyType}` : 'Electric car', lines: fs.length ? fs.map((f) => line(cite, m, f)) : [sentence('No checked value for that yet.')] });
    }
    links.push({ label: 'Full comparison', href: routes.carCompare(two.map((m) => m.key)) });
  } else if (named.length >= 1) {
    const m = named[0]!;
    const live = liveCarFacts(m, now);
    const fs = (asked.length ? live.filter((f) => asked.includes(f.type)) : live.filter((f) => ['range_km', 'battery_kwh', 'charge_dc_kw', 'price_range', 'safety_rating'].includes(f.type))).slice(0, 8);
    if (fs.length) {
      lead.push(sentence(`${m.brandName} ${m.name}, from the manufacturer's published specifications:`));
      items.push({ title: `${m.brandName} ${m.name}`, href: m.path, sub: m.bodyType ? `Electric ${m.bodyType}` : 'Electric car', lines: fs.map((f) => line(cite, m, f)) });
    } else {
      lead.push(sentence(`FactTrail has no checked ${asked.length ? asked.map((t) => FACT_TYPES[t].label.toLowerCase()).join(' or ') : 'specs'} for the ${m.brandName} ${m.name} yet.`));
    }
    links.push({ label: `${m.brandName} ${m.name}: all specs`, href: m.path });
  } else {
    // A list: "EVs under 15 lakh", "electric SUVs with 400 km range".
    // Numbers from the raw question: the normaliser turns "14.5" into "14 5".
    const raw = question.toLowerCase().replace(/(\d),(\d)/g, '$1$2');
    const priceMax = numberBefore(raw, /lakh|lac|l\b/);
    const rangeMin = /\b(range|km)\b/.test(n) ? numberBefore(raw, /km/) : null;
    const list = filterModels(c, { priceMaxLakh: priceMax ?? undefined, rangeMinKm: rangeMin ?? undefined }, now)
      .sort((a, b) => (lowestPrice(a, now) ?? Infinity) - (lowestPrice(b, now) ?? Infinity) || (highestRange(b, now) ?? 0) - (highestRange(a, now) ?? 0))
      .slice(0, 8);
    const what = [priceMax != null ? `under ${lakh(priceMax * 1e5)} ex-showroom` : '', rangeMin != null ? `with a claimed range of ${rangeMin} km or more` : ''].filter(Boolean).join(' and ');
    if (!list.length) {
      lead.push(sentence(`No published electric car ${what || 'matches that'} has checked figures on FactTrail yet.`));
    } else {
      lead.push(sentence(`${list.length} electric car${list.length > 1 ? 's' : ''}${what ? ` ${what}` : ''} with checked figures on FactTrail:`));
      for (const m of list) {
        const fs = liveCarFacts(m, now).filter((f) => (priceMax != null && f.type === 'price_range') || (rangeMin != null && f.type === 'range_km')
          || (priceMax == null && rangeMin == null && (f.type === 'range_km' || f.type === 'price_range'))).slice(0, 3);
        items.push({ title: `${m.brandName} ${m.name}`, href: m.path, sub: m.bodyType ? `Electric ${m.bodyType}` : 'Electric car', lines: fs.map((f) => line(cite, m, f)) });
      }
      if (list.length >= 2) links.push({ label: 'Compare these', href: routes.carCompare(list.slice(0, 4).map((m) => m.key)) });
    }
    links.push({ label: 'All electric cars', href: routes.cars() });
  }

  // Grounding: every footnote is a live, published fact; every ref sits next to its value.
  const all = [...lead, ...items.flatMap((i) => i.lines)];
  const byId = new Map(c.models.flatMap((m) => liveCarFacts(m, now).map((f) => [f.id, f] as const)));
  const grounded = cite.notes.every((f) => f.factId != null && byId.has(f.factId))
    && all.every((s) => s.segs.every((seg, i) => typeof seg === 'string' || (cite.notes[seg.ref - 1] && s.segs.slice(0, i).some((x) => typeof x === 'string' && x.includes(cite.notes[seg.ref - 1]!.value)))));
  const base = {
    question, intent: intentFor(question), after: [] as Sentence[], cardIds: [] as number[], pins: [] as AskAnswer['pins'],
    followUps: [] as string[],
  };
  if (!grounded) {
    return { ...base, lead: [sentence('FactTrail could not build a sourced answer to that.')], items: [], footnotes: [], links: [{ label: 'Electric cars', href: routes.cars() }], factIds: [], coverage: true, grounded: false };
  }
  return {
    ...base, lead, items, footnotes: cite.notes, links: links.slice(0, 6), factIds: cite.notes.map((f) => f.factId!),
    coverage: cite.notes.length === 0, grounded: true,
  };
}

export { carCompareSlug };
