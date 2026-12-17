/**
 * How gazetteer values read on a place card. Pure functions: every value comes
 * from a GeoNames column; nothing here adds a fact, it only names a code
 * ("th" -> "Thai") or formats a number.
 */

const CONTINENTS: Record<string, string> = {
  AF: 'Africa', AN: 'Antarctica', AS: 'Asia', EU: 'Europe',
  NA: 'North America', OC: 'Oceania', SA: 'South America',
};

/** Display order on /world: Asia first (India and the next four countries). */
export const CONTINENT_ORDER = ['AS', 'EU', 'AF', 'NA', 'SA', 'OC', 'AN'];

export function continentName(code: string | null | undefined): string {
  return (code && CONTINENTS[code]) || 'Other';
}

/** International grouping (5,104,476), not lakh/crore: these are world figures. */
const intFmt = new Intl.NumberFormat('en-GB');

export function formatCount(n: number | null | undefined): string {
  return n == null ? '' : intFmt.format(n);
}

const languageNamer = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' });
  } catch {
    return null;
  }
})();

/** "th,en" -> ["Thai", "English"]. Unknown codes are dropped, not guessed. */
export function languageNames(codes: string | null | undefined, max = 4): string[] {
  if (!codes) return [];
  const out: string[] = [];
  for (const raw of codes.split(',')) {
    const code = raw.trim();
    if (!code) continue;
    let name: string | undefined;
    try {
      name = languageNamer?.of(code.split('-')[0]!);
    } catch {
      name = undefined;
    }
    if (name && name !== code && !out.includes(name)) out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/** "Asia/Bangkok" -> "UTC+07:00", for the moment of rendering (DST-aware). */
export function utcOffset(timeZone: string | null | undefined, at = new Date()): string {
  if (!timeZone) return '';
  try {
    const part = new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    return part === 'GMT' ? 'UTC+00:00' : (part ?? '').replace('GMT', 'UTC');
  } catch {
    return '';
  }
}

/** GeoNames feature codes we print; others say nothing rather than guess. */
export function featureLabel(code: string | null | undefined, countryName: string, regionName: string): string | null {
  switch (code) {
    case 'PPLC':
      return `Capital of ${countryName}`;
    case 'PPLA':
      return `Seat of the ${regionName} region`;
    default:
      return null;
  }
}

export function geonamesUrl(id: number | null | undefined): string | null {
  return id ? `https://www.geonames.org/${id}` : null;
}

export function formatKm(metres: number): string {
  return `${intFmt.format(Math.round(metres / 1000))} km`;
}
