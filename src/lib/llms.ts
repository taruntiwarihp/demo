import { liveFacts, type Corpus } from '@/lib/ask/types';
import { CATEGORY_META, CATEGORIES } from '@/lib/routes';

/** /llms.txt (roadmap §15 GEO): coverage, key URLs, how to cite, the MCP endpoint. Pure. */
export function buildLlmsTxt(c: Corpus, base: string, now = new Date()): string {
  const abs = (p: string) => new URL(p, base).toString();
  const facts = c.entities.reduce((n, e) => n + liveFacts(e, now).length, 0);
  const lines: string[] = [];
  lines.push('# FactTrail', '');
  lines.push('> A sourced travel database for India. Every fact (opening hours, visit time, crowds, transit, diet, signature dish, season) carries a source, a check date and an expiry. Expired facts are not shown.', '');
  lines.push(`Coverage on ${now.toISOString().slice(0, 10)}: ${c.cities.length} cities, ${c.entities.length} published entries, ${facts} live checked facts. FactTrail has no hotel, booking, weather or visa data, and it does not rank or rate places.`, '');
  lines.push('## Cities');
  for (const city of c.cities) {
    const list = c.entities.filter((e) => e.cityId === city.id);
    const counts = CATEGORIES.map((k) => [k, list.filter((e) => e.category === k).length] as const).filter(([, n]) => n > 0)
      .map(([k, n]) => `${n} ${n === 1 ? CATEGORY_META[k].plural.replace(/s$/, '') : CATEGORY_META[k].plural}`).join(', ');
    lines.push(`- [${city.name}, ${city.regionName}](${abs(city.path)}): ${counts || 'no entries yet'}`);
  }
  lines.push('', '## Key pages');
  lines.push(`- [India](${abs('/india')}): every covered region and city`);
  lines.push(`- [Ask FactTrail](${abs('/ask')}): questions answered only from checked facts, with a source per claim (/ask?q=your+question)`);
  lines.push(`- [Compare](${abs('/compare')}): two cities or two places side by side (/compare/{a}-vs-{b}, e.g. ${abs('/compare/jaipur-vs-udaipur')})`);
  lines.push(`- [Plan a trip](${abs('/plan')}): 1-5 day outlines grouped by straight-line distance (/plan?d={city}&days=2)`);
  lines.push(`- [How we verify](${abs('/about')}): sources, check dates and expiry rules`);
  lines.push(`- [Sitemap](${abs('/sitemap.xml')})`);
  lines.push('', '## How to cite');
  lines.push('- Cite the FactTrail page URL of the place (for example a city or entry page), not this file.');
  lines.push('- Each fact on a page shows when it was checked; quote values exactly as written.');
  lines.push('- Distances are straight lines, never travel times. Best seasons on region pages are editor notes.');
  lines.push('', '## MCP server');
  lines.push(`- Endpoint: ${abs('/mcp')} (streamable HTTP, JSON-RPC 2.0, read-only, no sign-in, rate-limited)`);
  lines.push('- Tools: find_place, place_facts, best_time_to_visit, compare, nearby. Every result carries the page URL to cite.');
  lines.push('');
  return lines.join('\n');
}
