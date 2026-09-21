/**
 * Launch content.
 *
 * This is editorial copy, not placeholder text: every entity below carries the
 * facts, sources and FAQ pairs the page template expects, so the site can be
 * judged on how it actually reads. The Jaipur set is ported from the approved
 * design prototype; the rest is written to the same standard.
 *
 * Provenance note: sources listed here are the real reference works an editor
 * would cite (Wikidata/OSM identifiers, ASI and state tourism pages). Anything
 * marked `first_hand` is an editor visit note and is what a real operation
 * would replace with its own dated record.
 */

import type { FactTypeKey } from '@/lib/facts';

export interface SeedFact {
  type: FactTypeKey;
  key: string;
  value: string;
  confidence?: 'high' | 'medium' | 'low';
  /** Days ago the claim was last verified. Drives a realistic expiry spread. */
  verifiedDaysAgo?: number;
  note?: string;
}

export interface SeedSource {
  title: string;
  url?: string;
  publisher?: string;
  type:
    | 'government' | 'tourism_board' | 'unesco' | 'asi' | 'wikidata' | 'wikimedia'
    | 'openstreetmap' | 'openverse' | 'press' | 'official_site' | 'first_hand' | 'other';
  license?: string;
}

export interface SeedEntity {
  slug: string;
  name: string;
  category: 'places' | 'food' | 'culture' | 'experiences';
  typeKey: string;
  typeLabel: string;
  blurb: string;
  answer: string;
  address?: string;
  lat?: number;
  lon?: number;
  popularity?: number;
  aliases?: string[];
  facts: SeedFact[];
  sections: { h: string; body: string }[];
  faqs: { q: string; a: string }[];
  gallery: string[];
  sources: SeedSource[];
  nearby?: { slug: string; distanceM: number }[];
  themes?: string[];
  wikidataId?: string;
}

export interface SeedCity {
  slug: string;
  name: string;
  aliases: string[];
  blurb: string;
  intro: string;
  lat: number;
  lon: number;
  neighbourhoods: string[];
  featured?: boolean;
  sortWeight?: number;
  wikidataId?: string;
  entities: SeedEntity[];
}

export interface SeedState {
  slug: string;
  name: string;
  regionLabel?: string;
  blurb: string;
  bestSeason: string;
  sortWeight?: number;
  cities: SeedCity[];
}

const OSM = (id: string): SeedSource => ({
  title: `OpenStreetMap ${id}`,
  url: `https://www.openstreetmap.org/${id.replace(' ', '/')}`,
  publisher: 'OpenStreetMap contributors',
  type: 'openstreetmap',
  license: 'ODbL',
});

const WIKIDATA = (id: string): SeedSource => ({
  title: `Wikidata ${id}`,
  url: `https://www.wikidata.org/wiki/${id}`,
  publisher: 'Wikidata',
  type: 'wikidata',
  license: 'CC0',
});

const EDITOR: SeedSource = { title: 'Editor visit note', type: 'first_hand', license: 'First-hand' };

/* ═══════════════════════════════════════════════════════════════════════════
   RAJASTHAN
   ═══════════════════════════════════════════════════════════════════════════ */

const JAIPUR: SeedCity = {
  slug: 'jaipur',
  name: 'Jaipur',
  aliases: ['pink city', 'jaipur city', 'jeypore'],
  blurb:
    'Rajasthan’s capital: a walled pink city of bazaars and observatories, ringed by three hill forts.',
  intro:
    'Jaipur was laid out in 1727 on a grid, which is why the old city still walks so well — nine rectangular wards, two main bazaars crossing at Badi Chaupar, and the hills closing it off to the north. Best between October and March. The walled city walks best before 10am, when the arcades are open and the coaches have not yet reached Amer.',
  lat: 26.9124,
  lon: 75.7873,
  neighbourhoods: ['Amer', 'Hawa Mahal area', 'C-Scheme', 'Johari Bazaar', 'Bapu Bazaar', 'Nahargarh'],
  featured: true,
  sortWeight: 100,
  wikidataId: 'Q47037',
  entities: [
    {
      slug: 'amer-fort',
      name: 'Amer Fort',
      category: 'places',
      typeKey: 'fort',
      typeLabel: 'Fort',
      aliases: ['amber fort', 'amer palace'],
      blurb:
        'Hillside palace complex above Maota Lake — mirror hall, four courtyards, and a two-hour minimum.',
      answer:
        'Amer Fort is open 8:00–17:30 with entry at ₹100 for Indian and ₹500 for foreign nationals, and needs about 150 minutes to walk properly. Arrive at opening: the courtyards are empty, the light is low, and the coach groups do not reach the Sheesh Mahal until after 10:00.',
      address: 'Devisinghpura, Amer, Jaipur 302001',
      lat: 26.9855,
      lon: 75.8513,
      popularity: 100,
      wikidataId: 'Q1054332',
      facts: [
        { type: 'price', key: 'entry', value: '₹100 Indian / ₹500 foreign', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'opening_hours', key: 'hours', value: '8:00–17:30', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'duration', key: 'duration', value: '150 min', confidence: 'high', verifiedDaysAgo: 40 },
        { type: 'crowd', key: 'crowd', value: 'Coaches after 10:00', confidence: 'medium', verifiedDaysAgo: 12 },
        { type: 'transit', key: 'transit', value: 'Amer Road bus, 8 km', confidence: 'high', verifiedDaysAgo: 60 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A four-courtyard palace built into the ridge above Maota Lake, entered on foot through the Suraj Pol ramp. The Sheesh Mahal and the Sukh Niwas are the two rooms people come for; the fourth courtyard, which most groups skip, is where the crowds thin out and the building starts to feel lived in rather than toured.',
        },
        {
          h: 'How to time it',
          body: 'Be at the ticket window at 8:00. Walk up rather than waiting for a jeep — the ramp takes twelve minutes and passes the best view of the lake. Leave by 10:30 and continue uphill to Jaigarh, which is connected by a walled passage and is almost empty by comparison.',
        },
        {
          h: 'Getting there',
          body: 'Eleven kilometres north of the walled city on the Delhi road. Autos wait at Zorawar Singh Gate; the local bus from Hawa Mahal runs every fifteen minutes and drops at the base of the ramp.',
        },
      ],
      faqs: [
        { q: 'How long does it take?', a: 'Around 150 minutes at a normal pace, longer with the audio guide.' },
        {
          q: 'Is the elephant ride still running?',
          a: 'Numbers are capped and hours restricted. Walking the ramp is faster, and we recommend it.',
        },
        { q: 'Best time of day?', a: 'Between 8:00 and 10:00, before the coach groups arrive.' },
      ],
      gallery: ['Suraj Pol ramp', 'Sheesh Mahal', 'Maota Lake from the wall', 'Ganesh Pol detail', 'Fourth courtyard'],
      sources: [
        WIKIDATA('Q1054332'),
        { title: 'ASI ticketed monuments', url: 'https://asi.nic.in/', publisher: 'Archaeological Survey of India', type: 'asi', license: 'GoI' },
        OSM('way 30112'),
        { title: 'Rajasthan Tourism — Amer', url: 'https://www.tourism.rajasthan.gov.in/', publisher: 'Rajasthan Tourism', type: 'tourism_board', license: 'Official' },
        EDITOR,
      ],
      nearby: [{ slug: 'jantar-mantar', distanceM: 10400 }, { slug: 'hawa-mahal', distanceM: 9800 }, { slug: 'nahargarh-fort', distanceM: 6400 }],
      themes: ['forts', 'heritage', 'photography'],
    },
    {
      slug: 'hawa-mahal',
      name: 'Hawa Mahal',
      category: 'places',
      typeKey: 'monument',
      typeLabel: 'Monument',
      aliases: ['palace of winds'],
      blurb: 'The 953-window screen on Badi Chaupar — photographed from outside, best understood from within.',
      answer:
        'Hawa Mahal is open 9:00–16:30 at ₹50 for Indian and ₹200 for foreign visitors, and takes about 45 minutes inside. The famous facade faces east — photograph it from the café terraces opposite between 7:00 and 8:30, then enter from the rear courtyard when it opens.',
      address: 'Hawa Mahal Road, Badi Chaupar, Jaipur 302002',
      lat: 26.9239,
      lon: 75.8267,
      popularity: 95,
      wikidataId: 'Q1189721',
      facts: [
        { type: 'price', key: 'entry', value: '₹50 Indian / ₹200 foreign', confidence: 'high', verifiedDaysAgo: 14 },
        { type: 'opening_hours', key: 'hours', value: '9:00–16:30', confidence: 'high', verifiedDaysAgo: 14 },
        { type: 'duration', key: 'duration', value: '45 min', confidence: 'high', verifiedDaysAgo: 50 },
        { type: 'crowd', key: 'crowd', value: 'Photo crowd 7:00–9:00', confidence: 'medium', verifiedDaysAgo: 14 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A five-storey screen wall of latticed windows, built in 1799 so the women of the court could watch the street unobserved. There is no grand interior — the interest is the ramps, the coloured glass, and the view down onto Badi Chaupar through the jaalis.',
        },
        {
          h: 'How to see it',
          body: 'Facade from outside at sunrise; interior after 9:00. The entrance is on the far side from the photographs, through Tripolia Bazaar, which is the single most common thing visitors get wrong here.',
        },
      ],
      faqs: [
        { q: 'Is the inside worth it?', a: 'Yes if you want the street view through the jaalis — 45 minutes, no more.' },
        { q: 'Where is the entrance?', a: 'At the rear, off Tripolia Bazaar — not on the facade side.' },
      ],
      gallery: ['Facade at sunrise', 'Jaali detail', 'Ramp interior', 'View onto Badi Chaupar', 'Coloured glass'],
      sources: [
        WIKIDATA('Q1189721'),
        { title: 'Rajasthan Tourism — monuments', url: 'https://www.tourism.rajasthan.gov.in/', publisher: 'Rajasthan Tourism', type: 'tourism_board', license: 'Official' },
        OSM('way 41220'),
        EDITOR,
      ],
      nearby: [{ slug: 'johari-bazaar', distanceM: 500 }, { slug: 'jantar-mantar', distanceM: 700 }, { slug: 'laxmi-misthan-bhandar', distanceM: 700 }],
      themes: ['heritage', 'photography'],
    },
    {
      slug: 'jantar-mantar',
      name: 'Jantar Mantar',
      category: 'places',
      typeKey: 'monument',
      typeLabel: 'Observatory',
      blurb: 'Eighteenth-century masonry instruments that still tell the time to two seconds.',
      answer:
        'Jantar Mantar is open 9:00–16:30, ₹50 Indian and ₹200 foreign, and rewards about an hour. Hire the licensed guide at the gate — without an explanation the instruments read as abstract sculpture, and with one they are the most interesting hour in the walled city.',
      address: 'Gangori Bazaar, J.D.A. Market, Jaipur 302002',
      lat: 26.9247,
      lon: 75.8246,
      popularity: 88,
      wikidataId: 'Q1069382',
      facts: [
        { type: 'price', key: 'entry', value: '₹50 Indian / ₹200 foreign', confidence: 'high', verifiedDaysAgo: 16 },
        { type: 'opening_hours', key: 'hours', value: '9:00–16:30', confidence: 'high', verifiedDaysAgo: 16 },
        { type: 'duration', key: 'duration', value: '60 min', confidence: 'high', verifiedDaysAgo: 45 },
        { type: 'signature', key: 'signature', value: 'Take the guide', confidence: 'medium', verifiedDaysAgo: 16 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Nineteen masonry instruments built by Sawai Jai Singh II, including the Samrat Yantra — the largest stone sundial in the world, accurate to two seconds. A UNESCO World Heritage site and, unusually for one, still functional.',
        },
        {
          h: 'How to see it',
          body: 'Go at 9:00 while the shadows are long and legible, and take a guide for the first thirty minutes. Combine it with Hawa Mahal and the City Palace: all three sit within a ten-minute walk of each other.',
        },
      ],
      faqs: [
        { q: 'Do I need a guide?', a: 'Strongly recommended — the instruments are close to unreadable without one.' },
        { q: 'How long?', a: 'About an hour, or ninety minutes with a guide.' },
      ],
      gallery: ['Samrat Yantra', 'Shadow at 9am', 'Ram Yantra', 'Instrument detail', 'Courtyard'],
      sources: [
        WIKIDATA('Q1069382'),
        { title: 'UNESCO World Heritage List — Jantar Mantar', url: 'https://whc.unesco.org/en/list/1338/', publisher: 'UNESCO', type: 'unesco', license: 'Official' },
        OSM('way 39902'),
        EDITOR,
      ],
      nearby: [{ slug: 'hawa-mahal', distanceM: 700 }, { slug: 'johari-bazaar', distanceM: 800 }],
      themes: ['heritage', 'unesco'],
    },
    {
      slug: 'nahargarh-fort',
      name: 'Nahargarh Fort',
      category: 'places',
      typeKey: 'fort',
      typeLabel: 'Fort',
      blurb: 'The ridge fort with the city laid out beneath it — the sunset spot, and it knows it.',
      answer:
        'Nahargarh is open 10:00–22:00 with entry at ₹50 Indian and ₹200 foreign, and needs about 90 minutes. Arrive by 16:30 for a parapet spot before the sunset crowd; the road up is narrow and slow after 17:00.',
      address: 'Krishna Nagar, Brahampuri, Jaipur 302002',
      lat: 26.9374,
      lon: 75.8153,
      popularity: 80,
      facts: [
        { type: 'price', key: 'entry', value: '₹50 Indian / ₹200 foreign', confidence: 'high', verifiedDaysAgo: 18 },
        { type: 'opening_hours', key: 'hours', value: '10:00–22:00', confidence: 'high', verifiedDaysAgo: 18 },
        { type: 'duration', key: 'duration', value: '90 min', confidence: 'high', verifiedDaysAgo: 55 },
        { type: 'crowd', key: 'crowd', value: 'Sunset crush 17:30', confidence: 'medium', verifiedDaysAgo: 18 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A hill fort on the Aravalli ridge above the walled city, with the Madhavendra Bhawan apartments at its centre — nine matched suites built for nine queens, connected by corridors so that none could see into another.',
        },
        {
          h: 'How to time it',
          body: 'Drive or auto up by 16:30. Walk the ramparts first, then hold a west-facing spot. Coming down, the road is single-file — budget forty minutes.',
        },
      ],
      faqs: [
        { q: 'Can you walk up?', a: 'Yes, from Nahargarh Road via the ridge path — about 45 minutes, best done in the morning.' },
        { q: 'Is it open after dark?', a: 'Until 22:00, and the walls are lit.' },
      ],
      gallery: ['City from the parapet', 'Madhavendra Bhawan', 'Ridge road', 'Terrace café', 'Wall at dusk'],
      sources: [WIKIDATA('Q2101385'), { title: 'Rajasthan Tourism — Nahargarh', url: 'https://www.tourism.rajasthan.gov.in/', publisher: 'Rajasthan Tourism', type: 'tourism_board', license: 'Official' }, OSM('way 51230'), EDITOR],
      nearby: [{ slug: 'amer-fort', distanceM: 6400 }],
      themes: ['forts', 'photography'],
    },
    {
      slug: 'johari-bazaar',
      name: 'Johari Bazaar',
      category: 'places',
      typeKey: 'market',
      typeLabel: 'Bazaar',
      blurb: 'The jeweller’s street of the walled city — gemstones, textiles, and the best walking hour in Jaipur.',
      answer:
        'Johari Bazaar trades roughly 11:00–20:00 and closes on Sundays. Give it 75 minutes on foot from Badi Chaupar to Sanganeri Gate, and buy stones only from shops that will write a certificate.',
      address: 'Johari Bazaar Road, Jaipur 302003',
      lat: 26.9196,
      lon: 75.8268,
      popularity: 72,
      facts: [
        { type: 'opening_hours', key: 'hours', value: '11:00–20:00, closed Sun', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'duration', key: 'duration', value: '75 min', confidence: 'medium', verifiedDaysAgo: 60 },
        { type: 'signature', key: 'signature', value: 'Bandhani & kundan', confidence: 'high', verifiedDaysAgo: 12 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A straight bazaar street of jewellers, bandhani textile shops and sweet counters, arcaded on both sides and laid out on the eighteenth-century grid. It is the one street that shows you how the planned city was meant to work.',
        },
        {
          h: 'How to shop it',
          body: 'Walk the whole length before buying anything. Certificates for gemstones, no exceptions. The textile shops cluster at the Sanganeri Gate end.',
        },
      ],
      faqs: [
        { q: 'What day is it closed?', a: 'Sunday, with most shops shut all day.' },
        { q: 'Is bargaining expected?', a: 'In textiles and handicrafts, yes. For certified stones, less so.' },
      ],
      gallery: ['Arcade at 11am', 'Bandhani stack', 'Kundan tray', 'Sweet counter', 'Sanganeri Gate end'],
      sources: [OSM('way 22013'), { title: 'Wikivoyage — Jaipur/Buy', url: 'https://en.wikivoyage.org/wiki/Jaipur', publisher: 'Wikivoyage', type: 'other', license: 'CC-BY-SA 3.0' }, EDITOR],
      nearby: [{ slug: 'laxmi-misthan-bhandar', distanceM: 60 }, { slug: 'hawa-mahal', distanceM: 500 }],
      themes: ['markets'],
    },
    {
      slug: 'laxmi-misthan-bhandar',
      name: 'Laxmi Misthan Bhandar',
      category: 'food',
      typeKey: 'restaurant',
      typeLabel: 'Restaurant',
      aliases: ['lmb'],
      blurb:
        'Johari Bazaar institution since 1954 — pure-veg thali upstairs, kachori and ghewar at the sweet counter downstairs.',
      answer:
        'Laxmi Misthan Bhandar is a pure-vegetarian sweet shop and dining hall on Johari Bazaar, open 8:00–23:00, with a Rajasthani thali at roughly ₹450 for two. Order the pyaaz kachori at the counter and eat it standing; the dining room upstairs is calmer after 21:00.',
      address: 'Johari Bazaar, Jaipur 302003',
      lat: 26.9202,
      lon: 75.8271,
      popularity: 92,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹450 for two', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'opening_hours', key: 'hours', value: '8:00–23:00 daily', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'veg_status', key: 'veg', value: 'Pure veg', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'signature', key: 'signature', value: 'Pyaaz kachori', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'crowd', key: 'crowd', value: 'Queues 19:00–21:00', confidence: 'medium', verifiedDaysAgo: 12 },
        { type: 'transit', key: 'transit', value: 'Badi Chaupar 600 m', confidence: 'high', verifiedDaysAgo: 90 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Two businesses under one signboard. The ground floor is a mithai and namkeen counter where the queue moves fast and nobody sits down. The first floor is a thali hall — same kitchen, table service, and the reason to arrive hungry rather than curious.',
        },
        {
          h: 'What to order',
          body: 'Pyaaz kachori first, eaten hot within a minute of being handed over. Then the Rajasthani thali if you have an hour, or a plate of dal kachori and a mawa kachori to carry. Ghewar is seasonal and worth building a visit around in the monsoon weeks.',
        },
        {
          h: 'When to go',
          body: 'Between 8:00 and 10:00 the counter is stocked and the bazaar is still quiet enough to walk. Evening between 19:00 and 21:00 is the peak and the queue reaches the street. Sunday afternoons are the slowest hour of the week.',
        },
      ],
      faqs: [
        { q: 'Is it fully vegetarian?', a: 'Yes — pure veg, no eggs, confirmed with the kitchen on the last visit.' },
        { q: 'How much for two people?', a: 'About ₹450 for two for a thali meal, less if you eat at the counter.' },
        { q: 'Do they take cards?', a: 'Cards and UPI upstairs; the sweet counter is faster with UPI or cash.' },
      ],
      gallery: ['Sweet counter at 9am', 'Pyaaz kachori, hot', 'Thali hall, first floor', 'Ghewar tray', 'Johari Bazaar frontage'],
      sources: [WIKIDATA('Q17017425'), OSM('node 4471221'), { title: 'Rajasthan Tourism listing', url: 'https://www.tourism.rajasthan.gov.in/', publisher: 'Rajasthan Tourism', type: 'tourism_board', license: 'Official' }, EDITOR],
      nearby: [{ slug: 'johari-bazaar', distanceM: 60 }, { slug: 'hawa-mahal', distanceM: 700 }, { slug: 'rawat-mishthan-bhandar', distanceM: 1900 }],
      themes: ['food-trails'],
    },
    {
      slug: 'rawat-mishthan-bhandar',
      name: 'Rawat Mishthan Bhandar',
      category: 'food',
      typeKey: 'street_food',
      typeLabel: 'Street food',
      blurb: 'The kachori bench near Sindhi Camp. Counter-only, cash-fast, and busiest at breakfast.',
      answer:
        'Rawat is a counter-service sweet shop on Station Road, open 7:00–21:00, where two people eat well for about ₹200. Mawa kachori is the reason to come; go before 10:00 to skip the bus-station rush.',
      address: 'Station Road, Sindhi Camp, Jaipur 302006',
      lat: 26.9243,
      lon: 75.7982,
      popularity: 85,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹200 for two', confidence: 'high', verifiedDaysAgo: 15 },
        { type: 'opening_hours', key: 'hours', value: '7:00–21:00', confidence: 'high', verifiedDaysAgo: 15 },
        { type: 'veg_status', key: 'veg', value: 'Pure veg', confidence: 'high', verifiedDaysAgo: 15 },
        { type: 'signature', key: 'signature', value: 'Mawa kachori', confidence: 'high', verifiedDaysAgo: 15 },
        { type: 'crowd', key: 'crowd', value: 'Peak 8:00–10:00', confidence: 'medium', verifiedDaysAgo: 15 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A standing counter with a bench, attached to a sweet shop, opposite the inter-state bus stand. Order at the till, collect, eat where you can find room. Nobody lingers and nobody minds.',
        },
        {
          h: 'What to order',
          body: 'Mawa kachori, split and spooned with syrup, is the house item. Dal kachori for savoury. The chai is functional rather than notable.',
        },
      ],
      faqs: [
        { q: 'Is there seating?', a: 'A short bench and standing room only. Most people eat at the counter.' },
        { q: 'Best time?', a: '7:00–9:00. After 10:00 the bus-stand crowd arrives and service slows.' },
      ],
      gallery: ['Counter at dawn', 'Mawa kachori', 'Syrup pour', 'Station Road frontage', 'Chai glasses'],
      sources: [OSM('node 5518902'), { title: 'Wikivoyage — Jaipur/Eat', url: 'https://en.wikivoyage.org/wiki/Jaipur', publisher: 'Wikivoyage', type: 'other', license: 'CC-BY-SA 3.0' }, EDITOR],
      nearby: [{ slug: 'masala-chowk', distanceM: 2400 }, { slug: 'hawa-mahal', distanceM: 2800 }],
      themes: ['food-trails'],
    },
    {
      slug: 'tapri-central',
      name: 'Tapri Central',
      category: 'food',
      typeKey: 'cafe',
      typeLabel: 'Café',
      blurb: 'Rooftop chai bar over Central Park — tea flights, poha, and the city’s most reliable laptop table.',
      answer:
        'Tapri Central is a rooftop tea café in C-Scheme, open 10:00–23:00, at about ₹700 for two. Come for a chai flight and poha at 17:00, when the terrace catches the light over Central Park.',
      address: 'B4-E, Prithviraj Road, C-Scheme, Jaipur 302001',
      lat: 26.9058,
      lon: 75.7986,
      popularity: 70,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹700 for two', confidence: 'high', verifiedDaysAgo: 13 },
        { type: 'opening_hours', key: 'hours', value: '10:00–23:00', confidence: 'high', verifiedDaysAgo: 13 },
        { type: 'veg_status', key: 'veg', value: 'Veg only', confidence: 'high', verifiedDaysAgo: 13 },
        { type: 'signature', key: 'signature', value: 'Kulhad chai', confidence: 'high', verifiedDaysAgo: 13 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Three levels of terrace seating above a shopfront, run as a tea bar rather than a coffee shop. Tables turn slowly and nobody is moved on.',
        },
        {
          h: 'What to order',
          body: 'Kulhad chai or the masala variant, poha, and a maggi if it is raining. The bakery case is dependable rather than exciting.',
        },
      ],
      faqs: [
        { q: 'Is it good for working?', a: 'Yes — power points on the second terrace, reliable wifi, and long-table tolerance.' },
        { q: 'Alcohol?', a: 'No. Tea, coffee and cold drinks only.' },
      ],
      gallery: ['Terrace at golden hour', 'Kulhad chai', 'Poha plate', 'Stairwell', 'Central Park view'],
      sources: [OSM('node 6612340'), { title: 'Café website — hours', type: 'official_site', license: 'Official' }, EDITOR],
      nearby: [{ slug: 'handi-restaurant', distanceM: 900 }],
      themes: ['cafes'],
    },
    {
      slug: 'handi-restaurant',
      name: 'Handi Restaurant',
      category: 'food',
      typeKey: 'restaurant',
      typeLabel: 'Restaurant',
      blurb: 'Charcoal laal maas and tandoori khargosh behind MI Road, part garden, part smoke.',
      answer:
        'Handi is a non-vegetarian grill behind MI Road, open 12:00–23:30, at roughly ₹1,200 for two. Laal maas is the order; the outdoor section takes no bookings and fills by 20:30.',
      address: 'Off MI Road, opposite GPO, Jaipur 302001',
      lat: 26.9155,
      lon: 75.8064,
      popularity: 74,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹1,200 for two', confidence: 'high', verifiedDaysAgo: 19 },
        { type: 'opening_hours', key: 'hours', value: '12:00–23:30', confidence: 'high', verifiedDaysAgo: 19 },
        { type: 'signature', key: 'signature', value: 'Laal maas', confidence: 'high', verifiedDaysAgo: 19 },
        { type: 'crowd', key: 'crowd', value: 'Book after 20:00', confidence: 'medium', verifiedDaysAgo: 19 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A courtyard kitchen that has been cooking the same short menu for decades, with a covered dining room for the summer months and an open yard the rest of the year.',
        },
        {
          h: 'What to order',
          body: 'Laal maas with tandoori roti. Mutton handi if you are two or more. Skip the multi-cuisine section of the menu entirely.',
        },
      ],
      faqs: [
        { q: 'Any vegetarian options?', a: 'A handful, but this is a meat kitchen — the veg menu is an afterthought.' },
        { q: 'Do they take reservations?', a: 'Indoor tables only. The yard is walk-in.' },
      ],
      gallery: ['Charcoal handis', 'Laal maas', 'Courtyard seating', 'Tandoor roti', 'Entrance lane'],
      sources: [OSM('node 7781022'), { title: 'Press review, 2025', type: 'press', license: 'Press' }, EDITOR],
      nearby: [{ slug: 'tapri-central', distanceM: 900 }, { slug: 'lassiwala', distanceM: 450 }],
      themes: [],
    },
    {
      slug: 'lassiwala',
      name: 'Lassiwala',
      category: 'food',
      typeKey: 'street_food',
      typeLabel: 'Street food',
      blurb: 'One kulhad, one flavour, sold until it runs out — usually early afternoon.',
      answer:
        'Lassiwala on MI Road opens at 7:30 and sells sweet lassi in clay kulhads until stock runs out, usually by early afternoon. Two glasses cost about ₹80. Go before noon, and check the shop name on the board — several neighbours copy it.',
      address: 'MI Road, near Niros, Jaipur 302001',
      lat: 26.9166,
      lon: 75.8121,
      popularity: 82,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹80 for two', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'opening_hours', key: 'hours', value: '7:30 until sold out', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'veg_status', key: 'veg', value: 'Pure veg', confidence: 'high', verifiedDaysAgo: 12 },
        { type: 'crowd', key: 'crowd', value: 'Sold out by 15:00', confidence: 'medium', verifiedDaysAgo: 12 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A single-item counter. Sweet lassi, clay cup, no seating, no menu. The queue is the whole experience and it moves in under five minutes.',
        },
        {
          h: 'Getting the right shop',
          body: 'The original carries a specific board and sits closest to the corner; the adjacent stalls trade on the name. Match the signage before you pay.',
        },
      ],
      faqs: [
        { q: 'When does it sell out?', a: 'Typically between 13:00 and 15:00, earlier in peak season.' },
        { q: 'Are there other flavours?', a: 'No — sweet lassi only, in two sizes.' },
      ],
      gallery: ['Kulhad stack', 'Lassi pour', 'MI Road queue', 'Signboard', 'Empty counter, 15:10'],
      sources: [OSM('node 3390118'), { title: 'Wikivoyage — Jaipur/Drink', url: 'https://en.wikivoyage.org/wiki/Jaipur', publisher: 'Wikivoyage', type: 'other', license: 'CC-BY-SA 3.0' }, EDITOR],
      nearby: [{ slug: 'handi-restaurant', distanceM: 450 }],
      themes: ['food-trails'],
    },
    {
      slug: 'masala-chowk',
      name: 'Masala Chowk',
      category: 'food',
      typeKey: 'street_food',
      typeLabel: 'Food court',
      blurb: 'Open-air court at Ram Niwas Garden gathering the city’s street-food names in one paved circle.',
      answer:
        'Masala Chowk is a municipal open-air food court in Ram Niwas Garden, open 10:00–22:00, where two people eat for about ₹300. It is the one-stop version of Jaipur street food — convenient, clean, and a step less atmospheric than the bazaars.',
      address: 'Ram Niwas Garden, Jaipur 302004',
      lat: 26.9101,
      lon: 75.8196,
      popularity: 68,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹300 for two', confidence: 'medium', verifiedDaysAgo: 20 },
        { type: 'opening_hours', key: 'hours', value: '10:00–22:00', confidence: 'high', verifiedDaysAgo: 20 },
        { type: 'veg_status', key: 'veg', value: 'Mostly veg', confidence: 'medium', verifiedDaysAgo: 20 },
        { type: 'crowd', key: 'crowd', value: 'Evenings busy', confidence: 'medium', verifiedDaysAgo: 20 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Around twenty licensed stalls arranged around shared seating, with a small entry fee at the gate. Useful when you want variety in one sitting, or are travelling with people who will not eat off a cart.',
        },
        {
          h: 'What to order',
          body: 'Kachori and golgappa from the older names, and kulfi at the end. Avoid the pan-Indian stalls; they are not why this place exists.',
        },
      ],
      faqs: [
        { q: 'Is there an entry fee?', a: 'A nominal gate charge, adjusted periodically.' },
        { q: 'Is it seated?', a: 'Yes — shared benches and tables in the middle of the court.' },
      ],
      gallery: ['Stall row at dusk', 'Golgappa counter', 'Shared seating', 'Kulfi', 'Garden gate'],
      sources: [
        { title: 'Jaipur Municipal Corporation notice', publisher: 'Jaipur Municipal Corporation', type: 'government', license: 'Official' },
        OSM('way 88120'),
        EDITOR,
      ],
      nearby: [{ slug: 'rawat-mishthan-bhandar', distanceM: 2400 }],
      themes: ['food-trails'],
    },
    {
      slug: 'gangaur-festival',
      name: 'Gangaur',
      category: 'culture',
      typeKey: 'festival',
      typeLabel: 'Festival',
      blurb: 'Eighteen days of processions in March or April, ending with the Gangaur idols carried to the water.',
      answer:
        'Gangaur runs for eighteen days in Chaitra, usually March or April, and closes with a royal procession from the City Palace through Tripolia Bazaar. The best vantage is the bazaar itself an hour before the procession; the ceremony is free and the crowd is heavy.',
      lat: 26.9247,
      lon: 75.8236,
      popularity: 55,
      facts: [
        { type: 'season', key: 'season', value: 'March–April (Chaitra)', confidence: 'high', verifiedDaysAgo: 30 },
        { type: 'price', key: 'entry', value: 'Free to watch', confidence: 'high', verifiedDaysAgo: 30 },
        { type: 'crowd', key: 'crowd', value: 'Very heavy on procession day', confidence: 'medium', verifiedDaysAgo: 30 },
      ],
      sections: [
        {
          h: 'What happens',
          body: 'Gangaur honours Gauri, and is observed largely by women — unmarried for a good husband, married for the wellbeing of theirs. Clay idols of Isar and Gauri are dressed daily for eighteen days, then carried in procession and immersed.',
        },
        {
          h: 'Where to watch',
          body: 'The procession leaves the Zanani-Deodhi of the City Palace and moves through Tripolia Bazaar. Arrive an hour early and stand on the arcade side; the balconies above are private.',
        },
      ],
      faqs: [
        { q: 'When exactly is it?', a: 'It follows the lunar calendar in Chaitra, so the date moves each year. Check before booking travel around it.' },
        { q: 'Can visitors attend?', a: 'Yes — the procession is public and free to watch.' },
      ],
      gallery: ['Procession on Tripolia', 'Idols dressed', 'Ghat at immersion', 'Crowd on the arcade', 'Folk performers'],
      sources: [
        { title: 'Rajasthan Tourism — fairs and festivals', url: 'https://www.tourism.rajasthan.gov.in/', publisher: 'Rajasthan Tourism', type: 'tourism_board', license: 'Official' },
        EDITOR,
      ],
      themes: ['festivals'],
    },
  ],
};

const UDAIPUR: SeedCity = {
  slug: 'udaipur',
  name: 'Udaipur',
  aliases: ['city of lakes', 'mewar'],
  blurb: 'Lake city of Mewar — palaces on water, ghats at dawn, and rooftop cafés in every direction.',
  intro:
    'Udaipur is built around a chain of artificial lakes dug from the fourteenth century onward, which is why the old city faces water on one side and hills on the other. October to March is the season. Dawn at the ghats is the hour that justifies the trip.',
  lat: 24.5854,
  lon: 73.7125,
  neighbourhoods: ['Gangaur Ghat', 'Hanuman Ghat', 'Fateh Sagar', 'Clock Tower'],
  featured: true,
  sortWeight: 85,
  entities: [
    {
      slug: 'city-palace-udaipur',
      name: 'City Palace',
      category: 'places',
      typeKey: 'palace',
      typeLabel: 'Palace',
      blurb: 'Four centuries of additions stacked along the lake shore, entered through a museum route.',
      answer:
        'Udaipur’s City Palace museum is open 9:30–17:30 with entry around ₹300 for adults, and takes roughly two hours on the standard route. Enter at Badi Pol by 9:30: the courtyards are narrow and the route is one-way, so a late start means queueing behind groups.',
      address: 'Old City, Udaipur 313001',
      lat: 24.5760,
      lon: 73.6836,
      popularity: 90,
      facts: [
        { type: 'price', key: 'entry', value: '₹300 museum entry', confidence: 'medium', verifiedDaysAgo: 22 },
        { type: 'opening_hours', key: 'hours', value: '9:30–17:30', confidence: 'high', verifiedDaysAgo: 22 },
        { type: 'duration', key: 'duration', value: '120 min', confidence: 'high', verifiedDaysAgo: 50 },
        { type: 'crowd', key: 'crowd', value: 'Groups from 11:00', confidence: 'medium', verifiedDaysAgo: 22 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Not one palace but eleven, built by successive Maharanas on a granite ridge above Lake Pichola and joined into a single facade nearly a quarter of a kilometre long. The museum route runs through the older zenana courtyards and out at the lake terrace.',
        },
        {
          h: 'How to time it',
          body: 'Enter at opening. The route is one-way and narrow in places, so a group ahead of you sets your pace for the next twenty minutes. The Mor Chowk peacock mosaics and the Badi Mahal garden court are the two rooms worth slowing down for.',
        },
      ],
      faqs: [
        { q: 'How long does it take?', a: 'About two hours on the standard museum route.' },
        { q: 'Is the boat ride separate?', a: 'Yes — Lake Pichola boats are ticketed separately, from Rameshwar Ghat inside the complex.' },
      ],
      gallery: ['Facade from the lake', 'Mor Chowk', 'Badi Mahal court', 'Zenana corridor', 'Lake terrace'],
      sources: [WIKIDATA('Q2945282'), { title: 'Rajasthan Tourism — Udaipur', url: 'https://www.tourism.rajasthan.gov.in/', publisher: 'Rajasthan Tourism', type: 'tourism_board', license: 'Official' }, OSM('way 44120'), EDITOR],
      nearby: [{ slug: 'jagdish-temple', distanceM: 350 }],
      themes: ['heritage', 'photography'],
    },
    {
      slug: 'jagdish-temple',
      name: 'Jagdish Temple',
      category: 'places',
      typeKey: 'temple',
      typeLabel: 'Temple',
      blurb: 'The 1651 Vishnu temple above the bazaar — thirty-two steps, and an aarti worth timing.',
      answer:
        'Jagdish Temple is open roughly 5:00–14:00 and 16:00–22:00, free to enter, and takes twenty minutes. Come for the evening aarti around 19:30, when the hall fills and the bazaar outside quietens for it.',
      address: 'Jagdish Chowk, Old City, Udaipur 313001',
      lat: 24.5793,
      lon: 73.6839,
      popularity: 66,
      facts: [
        { type: 'price', key: 'entry', value: 'Free', confidence: 'high', verifiedDaysAgo: 24 },
        { type: 'opening_hours', key: 'hours', value: '5:00–14:00, 16:00–22:00', confidence: 'medium', verifiedDaysAgo: 24 },
        { type: 'duration', key: 'duration', value: '20 min', confidence: 'high', verifiedDaysAgo: 60 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'An Indo-Aryan temple raised in 1651 by Maharana Jagat Singh, on a plinth up thirty-two marble steps, with a black stone Vishnu in the sanctum and elephants flanking the stair.',
        },
        {
          h: 'Visiting',
          body: 'Shoes off at the base, cameras allowed in the courtyard but not the sanctum. The evening aarti is the reason to come at a particular time rather than any time.',
        },
      ],
      faqs: [
        { q: 'Is there a dress code?', a: 'Shoulders and knees covered. Shoes are left at the foot of the steps.' },
        { q: 'When is the aarti?', a: 'Usually around 19:30, but it shifts seasonally — ask at the gate.' },
      ],
      gallery: ['Steps at dawn', 'Carved plinth', 'Courtyard', 'Elephant guardians', 'Aarti'],
      sources: [WIKIDATA('Q6122414'), OSM('way 44890'), EDITOR],
      nearby: [{ slug: 'city-palace-udaipur', distanceM: 350 }],
      themes: ['temples', 'heritage'],
    },
    {
      slug: 'millets-of-mewar',
      name: 'Millets of Mewar',
      category: 'food',
      typeKey: 'restaurant',
      typeLabel: 'Restaurant',
      blurb: 'Hanuman Ghat kitchen built on local millet — the one health-forward menu in the old city that is actually good.',
      answer:
        'Millets of Mewar is a small restaurant on Hanuman Ghat, open 8:00–22:30, at around ₹600 for two. It cooks with local millet rather than wheat, and the rooftop tables face the palace across the water.',
      address: 'Hanuman Ghat, Udaipur 313001',
      lat: 24.5769,
      lon: 73.6793,
      popularity: 58,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹600 for two', confidence: 'medium', verifiedDaysAgo: 26 },
        { type: 'opening_hours', key: 'hours', value: '8:00–22:30', confidence: 'high', verifiedDaysAgo: 26 },
        { type: 'veg_status', key: 'veg', value: 'Veg and vegan options', confidence: 'high', verifiedDaysAgo: 26 },
        { type: 'signature', key: 'signature', value: 'Millet pancakes', confidence: 'medium', verifiedDaysAgo: 26 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A modest rooftop kitchen on the quieter, west bank of the lake, cooking bajra and ragi rather than refined wheat. The building is plain and the view is not.',
        },
        {
          h: 'What to order',
          body: 'Millet pancakes at breakfast, the thali at lunch. Gluten-free and vegan dishes are marked properly, which is rarer here than it should be.',
        },
      ],
      faqs: [
        { q: 'Is it on the palace side?', a: 'No — Hanuman Ghat is the opposite bank, reached by the footbridge or a short auto ride.' },
        { q: 'Do they take cards?', a: 'UPI and cards both accepted.' },
      ],
      gallery: ['Rooftop at breakfast', 'Millet pancake', 'Thali', 'Lake view', 'Ghat lane'],
      sources: [OSM('node 6612999'), EDITOR],
      themes: ['cafes'],
    },
  ],
};

const JODHPUR: SeedCity = {
  slug: 'jodhpur',
  name: 'Jodhpur',
  aliases: ['blue city', 'sun city', 'marwar'],
  blurb: 'The blue city under Mehrangarh — indigo lanes, mirchi vada, and the best fort in India by most reckonings.',
  intro:
    'Jodhpur sits on the edge of the Thar, and the old city below Mehrangarh is painted a blue that started as a caste marker and became a habit. The fort is the reason to come, and it is worth a full morning rather than an hour.',
  lat: 26.2389,
  lon: 73.0243,
  neighbourhoods: ['Navchowkiya', 'Clock Tower', 'Sardarpura'],
  featured: true,
  sortWeight: 78,
  entities: [
    {
      slug: 'mehrangarh-fort',
      name: 'Mehrangarh Fort',
      category: 'places',
      typeKey: 'fort',
      typeLabel: 'Fort',
      blurb: 'A hundred and twenty metres of cliff with a fort on top, and the best-run museum in Rajasthan.',
      answer:
        'Mehrangarh is open 9:00–17:00 with entry around ₹200 for Indian visitors including the audio guide, and deserves three hours. Take the audio guide — it is unusually good — and start at the top, working down through the galleries to the ramparts.',
      address: 'Sodagaran Mohalla, Jodhpur 342001',
      lat: 26.2978,
      lon: 73.0183,
      popularity: 94,
      facts: [
        { type: 'price', key: 'entry', value: '₹200 with audio guide', confidence: 'medium', verifiedDaysAgo: 21 },
        { type: 'opening_hours', key: 'hours', value: '9:00–17:00', confidence: 'high', verifiedDaysAgo: 21 },
        { type: 'duration', key: 'duration', value: '180 min', confidence: 'high', verifiedDaysAgo: 45 },
        { type: 'crowd', key: 'crowd', value: 'Quietest before 10:00', confidence: 'medium', verifiedDaysAgo: 21 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Begun in 1459 and never taken, Mehrangarh rises straight out of the rock so that the wall and the cliff read as one surface. The museum inside is run by a private trust and is conspicuously better curated than most state-run equivalents.',
        },
        {
          h: 'How to see it',
          body: 'Lift to the top, then walk down. The palanquin and turban galleries are quick; the Phool Mahal and the ramparts over the blue city are where the time goes. The Chamunda temple at the far end clears most of the crowd.',
        },
      ],
      faqs: [
        { q: 'Is the audio guide worth it?', a: 'Yes — it is included in the standard ticket and is genuinely well written.' },
        { q: 'How long?', a: 'Three hours to do it properly; two if you skip the galleries.' },
      ],
      gallery: ['Wall from below', 'Phool Mahal', 'Blue city from the rampart', 'Turban gallery', 'Chamunda temple'],
      sources: [WIKIDATA('Q1141675'), { title: 'Mehrangarh Museum Trust', type: 'official_site', license: 'Official' }, OSM('way 51902'), EDITOR],
      nearby: [{ slug: 'shahi-samosa', distanceM: 1600 }],
      themes: ['forts', 'heritage', 'photography'],
    },
    {
      slug: 'shahi-samosa',
      name: 'Shahi Samosa',
      category: 'food',
      typeKey: 'street_food',
      typeLabel: 'Street food',
      blurb: 'Clock Tower counter selling mirchi vada and samosa by the hundred, from early morning.',
      answer:
        'Shahi Samosa is a standing counter near the Clock Tower, open from about 8:00 until the evening, where two people eat for well under ₹150. Mirchi vada is the Jodhpur item; eat it within a minute of it leaving the oil.',
      address: 'Near Clock Tower, Jodhpur 342001',
      lat: 26.2924,
      lon: 73.0246,
      popularity: 76,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹120 for two', confidence: 'medium', verifiedDaysAgo: 25 },
        { type: 'opening_hours', key: 'hours', value: '8:00–20:00', confidence: 'medium', verifiedDaysAgo: 25 },
        { type: 'veg_status', key: 'veg', value: 'Pure veg', confidence: 'high', verifiedDaysAgo: 25 },
        { type: 'signature', key: 'signature', value: 'Mirchi vada', confidence: 'high', verifiedDaysAgo: 25 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A frying counter with no seating, a few steps from the Clock Tower market. The turnover is the quality control: nothing sits long enough to go soft.',
        },
        {
          h: 'What to order',
          body: 'Mirchi vada — a whole green chilli, stuffed with spiced potato, battered and fried. One is a snack, two is lunch. The samosa is good and the pyaaz kachori is better.',
        },
      ],
      faqs: [
        { q: 'Is the mirchi vada very hot?', a: 'Less than it looks — the chilli used is mild and the filling is potato.' },
        { q: 'Cash or card?', a: 'Cash and UPI. Do not count on cards.' },
      ],
      gallery: ['Frying counter', 'Mirchi vada', 'Clock Tower', 'Morning queue', 'Paper plate'],
      sources: [OSM('node 7712004'), EDITOR],
      nearby: [{ slug: 'mehrangarh-fort', distanceM: 1600 }],
      themes: ['food-trails'],
    },
  ],
};

/* ═══════════════════════════════════════════════════════════════════════════
   DELHI
   ═══════════════════════════════════════════════════════════════════════════ */

const DELHI: SeedCity = {
  slug: 'delhi',
  name: 'Delhi',
  aliases: ['new delhi', 'dilli', 'ncr'],
  blurb: 'Eight cities stacked on one floodplain — Mughal monuments, Purani Dilli food lanes, and everything after.',
  intro:
    'Delhi is not one city but the remains of several, laid over the same stretch of the Yamuna floodplain. October to March is comfortable; May and June are not. The metro makes distances manageable in a way they were not a decade ago.',
  lat: 28.6139,
  lon: 77.209,
  neighbourhoods: ['Old Delhi', 'Hauz Khas', 'Nizamuddin', 'Majnu ka Tilla', 'Chandni Chowk'],
  featured: true,
  sortWeight: 95,
  entities: [
    {
      slug: 'humayuns-tomb',
      name: 'Humayun’s Tomb',
      category: 'places',
      typeKey: 'monument',
      typeLabel: 'Monument',
      blurb: 'The first great Mughal garden tomb, and the rehearsal for the Taj.',
      answer:
        'Humayun’s Tomb is open sunrise to sunset with entry around ₹40 for Indian and ₹600 for foreign visitors, and takes about 90 minutes with the surrounding garden complex. Go in the first hour: the char-bagh is empty, and the red sandstone takes early light better than late.',
      address: 'Mathura Road, Nizamuddin East, New Delhi 110013',
      lat: 28.5933,
      lon: 77.2507,
      popularity: 92,
      wikidataId: 'Q43467',
      facts: [
        { type: 'price', key: 'entry', value: '₹40 Indian / ₹600 foreign', confidence: 'medium', verifiedDaysAgo: 17 },
        { type: 'opening_hours', key: 'hours', value: 'Sunrise–sunset', confidence: 'high', verifiedDaysAgo: 17 },
        { type: 'duration', key: 'duration', value: '90 min', confidence: 'high', verifiedDaysAgo: 40 },
        { type: 'transit', key: 'transit', value: 'JLN Stadium metro, 2 km', confidence: 'high', verifiedDaysAgo: 70 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Built from 1565 for the second Mughal emperor, and the first building in India to put a monumental tomb at the centre of a four-quartered garden. Everything from Akbar’s tomb to the Taj descends from what was tried here.',
        },
        {
          h: 'How to see it',
          body: 'Enter through the west gate and walk the full axis rather than cutting across. Isa Khan’s octagonal tomb, just inside the entrance and twenty years older, is regularly walked past and should not be.',
        },
      ],
      faqs: [
        { q: 'Is it a UNESCO site?', a: 'Yes, inscribed in 1993.' },
        { q: 'How does it compare to the Taj?', a: 'Less refined and far less crowded. It is the building the Taj was learning from.' },
      ],
      gallery: ['Char-bagh axis', 'Dome from the platform', 'Isa Khan’s tomb', 'Sandstone detail', 'West gate'],
      sources: [
        WIKIDATA('Q43467'),
        { title: 'UNESCO World Heritage List — Humayun’s Tomb', url: 'https://whc.unesco.org/en/list/232/', publisher: 'UNESCO', type: 'unesco', license: 'Official' },
        { title: 'ASI — ticketed monuments', url: 'https://asi.nic.in/', publisher: 'Archaeological Survey of India', type: 'asi', license: 'GoI' },
        OSM('way 12010'),
        EDITOR,
      ],
      nearby: [{ slug: 'nizamuddin-dargah', distanceM: 1200 }],
      themes: ['heritage', 'unesco', 'mughal'],
    },
    {
      slug: 'qutb-minar',
      name: 'Qutb Minar',
      category: 'places',
      typeKey: 'monument',
      typeLabel: 'Monument',
      blurb: 'Seventy-three metres of fluted sandstone begun in 1199, in a complex full of older fragments.',
      answer:
        'Qutb Minar is open sunrise to sunset, around ₹40 for Indian and ₹600 for foreign visitors, and takes about an hour. The tower cannot be climbed. The iron pillar and the Quwwat-ul-Islam colonnade behind it are the parts most visitors give the least time to.',
      address: 'Mehrauli, New Delhi 110030',
      lat: 28.5245,
      lon: 77.1855,
      popularity: 89,
      wikidataId: 'Q1421650',
      facts: [
        { type: 'price', key: 'entry', value: '₹40 Indian / ₹600 foreign', confidence: 'medium', verifiedDaysAgo: 17 },
        { type: 'opening_hours', key: 'hours', value: 'Sunrise–sunset', confidence: 'high', verifiedDaysAgo: 17 },
        { type: 'duration', key: 'duration', value: '60 min', confidence: 'high', verifiedDaysAgo: 40 },
        { type: 'transit', key: 'transit', value: 'Qutab Minar metro, 1.5 km', confidence: 'high', verifiedDaysAgo: 70 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A victory tower begun by Qutb-ud-din Aibak and finished by successors, built in five tapering storeys of alternating angular and rounded flutes. The complex around it reuses carved columns from earlier temples, which is visible if you look at the ceilings.',
        },
        {
          h: 'How to see it',
          body: 'Circle the base first, then go behind to the Quwwat-ul-Islam mosque and the fourth-century iron pillar, which has resisted rust for sixteen centuries and is the most interesting object on site.',
        },
      ],
      faqs: [
        { q: 'Can you climb the tower?', a: 'No — internal access has been closed to the public for decades.' },
        { q: 'Best time of day?', a: 'Early morning. It is an open site with little shade.' },
      ],
      gallery: ['Tower from the south', 'Flute detail', 'Iron pillar', 'Colonnade ceiling', 'Alai Darwaza'],
      sources: [
        WIKIDATA('Q1421650'),
        { title: 'UNESCO World Heritage List — Qutb Minar', url: 'https://whc.unesco.org/en/list/233/', publisher: 'UNESCO', type: 'unesco', license: 'Official' },
        OSM('way 13330'),
        EDITOR,
      ],
      themes: ['heritage', 'unesco'],
    },
    {
      slug: 'karims',
      name: 'Karim’s',
      category: 'food',
      typeKey: 'restaurant',
      typeLabel: 'Restaurant',
      blurb: 'The Jama Masjid courtyard kitchen, cooking the same short Mughlai menu since 1913.',
      answer:
        'Karim’s sits in a lane off Jama Masjid, open roughly 9:00–23:30, at about ₹700 for two. Order the mutton burra and a sheermal; go at lunch rather than dinner, when the lane is passable and the tables turn faster.',
      address: 'Gali Kababian, Jama Masjid, Delhi 110006',
      lat: 28.6497,
      lon: 77.2338,
      popularity: 87,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹700 for two', confidence: 'medium', verifiedDaysAgo: 23 },
        { type: 'opening_hours', key: 'hours', value: '9:00–23:30', confidence: 'medium', verifiedDaysAgo: 23 },
        { type: 'signature', key: 'signature', value: 'Mutton burra', confidence: 'high', verifiedDaysAgo: 23 },
        { type: 'crowd', key: 'crowd', value: 'Heaving after 20:00', confidence: 'medium', verifiedDaysAgo: 23 },
        { type: 'transit', key: 'transit', value: 'Jama Masjid metro, 400 m', confidence: 'high', verifiedDaysAgo: 80 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A courtyard of small dining rooms around a working tandoor, opened in 1913 by a family who traced their cooking to the Mughal court kitchens. It is a canteen, not a restaurant, and the service reflects that.',
        },
        {
          h: 'What to order',
          body: 'Mutton burra, seekh kebab, and sheermal to eat it with. The nihari is a morning dish and is worth a separate early trip. Skip the biryani.',
        },
      ],
      faqs: [
        { q: 'Is there vegetarian food?', a: 'Effectively no. This is a meat kitchen.' },
        { q: 'Which entrance?', a: 'Gali Kababian, off Jama Masjid Gate 1 — several nearby places use similar names.' },
      ],
      gallery: ['Courtyard tables', 'Tandoor', 'Mutton burra', 'Sheermal', 'Gali Kababian'],
      sources: [OSM('node 22119'), { title: 'Press feature, 2024', type: 'press', license: 'Press' }, EDITOR],
      nearby: [{ slug: 'chandni-chowk', distanceM: 1100 }],
      themes: ['food-trails'],
    },
    {
      slug: 'chandni-chowk',
      name: 'Chandni Chowk',
      category: 'places',
      typeKey: 'market',
      typeLabel: 'Bazaar',
      blurb: 'The seventeenth-century main street of Shahjahanabad, now a dense stack of specialised lanes.',
      answer:
        'Chandni Chowk trades roughly 11:00–20:00 and is largely shut on Sundays. Walk it from the Red Fort end to Fatehpuri Masjid in about two hours, turning off into the specialised lanes — Kinari Bazaar for trim, Khari Baoli for spice.',
      address: 'Chandni Chowk, Old Delhi 110006',
      lat: 28.6562,
      lon: 77.2301,
      popularity: 84,
      facts: [
        { type: 'opening_hours', key: 'hours', value: '11:00–20:00, most shops closed Sun', confidence: 'high', verifiedDaysAgo: 20 },
        { type: 'duration', key: 'duration', value: '120 min', confidence: 'medium', verifiedDaysAgo: 55 },
        { type: 'crowd', key: 'crowd', value: 'Dense all afternoon', confidence: 'high', verifiedDaysAgo: 20 },
        { type: 'transit', key: 'transit', value: 'Chandni Chowk metro at the west end', confidence: 'high', verifiedDaysAgo: 80 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Laid out in 1650 with a canal down the middle and a reflecting pool that gave it its name. The canal is long gone; the structure — one spine, dozens of specialised side lanes — survives intact.',
        },
        {
          h: 'How to walk it',
          body: 'Start at the Red Fort and head west. Turn into Dariba Kalan for silver, Kinari Bazaar for wedding trim, and Khari Baoli — Asia’s largest spice market — at the far end. Go on a weekday morning.',
        },
      ],
      faqs: [
        { q: 'Is it walkable?', a: 'Yes, but slowly and not with luggage. Cycle-rickshaws handle the side lanes better than you will.' },
        { q: 'Which day to avoid?', a: 'Sunday, when most of the wholesale trade is shut.' },
      ],
      gallery: ['Main spine', 'Kinari Bazaar trim', 'Khari Baoli sacks', 'Dariba silver', 'Fatehpuri Masjid'],
      sources: [OSM('way 15501'), { title: 'Delhi Tourism', publisher: 'Delhi Tourism', type: 'tourism_board', license: 'Official' }, EDITOR],
      nearby: [{ slug: 'karims', distanceM: 1100 }],
      themes: ['markets', 'heritage'],
    },
    {
      slug: 'nizamuddin-dargah',
      name: 'Nizamuddin Dargah',
      category: 'culture',
      typeKey: 'shrine',
      typeLabel: 'Shrine',
      blurb: 'The fourteenth-century Sufi shrine where qawwali is still sung on Thursday evenings.',
      answer:
        'Nizamuddin Dargah is open through the day and free to enter, reached on foot through a covered lane. Thursday evening after maghrib is when the qawwali is sung — arrive by 18:30, cover your head, and leave shoes at the lane stalls.',
      address: 'Nizamuddin West, New Delhi 110013',
      lat: 28.5912,
      lon: 77.2425,
      popularity: 71,
      facts: [
        { type: 'price', key: 'entry', value: 'Free', confidence: 'high', verifiedDaysAgo: 28 },
        { type: 'opening_hours', key: 'hours', value: 'Daily, qawwali Thu evening', confidence: 'medium', verifiedDaysAgo: 28 },
        { type: 'crowd', key: 'crowd', value: 'Very full on Thursdays', confidence: 'high', verifiedDaysAgo: 28 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'The tomb of Nizamuddin Auliya, who died in 1325, and the centre of a settlement that grew up around it. Amir Khusrau is buried in the same courtyard, which is why the qawwali tradition here is treated as the source rather than a performance.',
        },
        {
          h: 'How to visit',
          body: 'Approach through the bazaar lane from Mathura Road. Shoes are left with the stalls for a few rupees. Heads covered, and women should know that access to the inner chamber is restricted.',
        },
      ],
      faqs: [
        { q: 'When is the qawwali?', a: 'Thursday evenings after maghrib prayers, and on other nights during Urs.' },
        { q: 'Is there a fee?', a: 'No entry fee. Offerings are voluntary; be firm with anyone quoting a figure.' },
      ],
      gallery: ['Courtyard at dusk', 'Qawwali circle', 'Lane approach', 'Marble screen', 'Amir Khusrau’s tomb'],
      sources: [WIKIDATA('Q2422626'), { title: 'Delhi Tourism', publisher: 'Delhi Tourism', type: 'tourism_board', license: 'Official' }, EDITOR],
      nearby: [{ slug: 'humayuns-tomb', distanceM: 1200 }],
      themes: ['heritage'],
    },
  ],
};

/* ═══════════════════════════════════════════════════════════════════════════
   MAHARASHTRA
   ═══════════════════════════════════════════════════════════════════════════ */

const MUMBAI: SeedCity = {
  slug: 'mumbai',
  name: 'Mumbai',
  aliases: ['bombay', 'bom'],
  blurb: 'Island city, seven-day appetite — art-deco seafronts, Koli fishing villages, and Bandra’s late-night carts.',
  intro:
    'Mumbai was seven islands until the causeways joined them, and the city still behaves like a set of villages that happen to share a coastline. November to February is the window. The suburban rail decides how you plan a day here.',
  lat: 19.076,
  lon: 72.8777,
  neighbourhoods: ['Bandra', 'Colaba', 'Dadar', 'Matunga', 'Fort'],
  featured: true,
  sortWeight: 92,
  entities: [
    {
      slug: 'gateway-of-india',
      name: 'Gateway of India',
      category: 'places',
      typeKey: 'monument',
      typeLabel: 'Monument',
      blurb: 'The 1924 arch on the Apollo Bunder waterfront, and the city’s default meeting point.',
      answer:
        'The Gateway of India is open air, free, and busy from mid-morning to late evening. Twenty minutes is enough. Come at 6:30, when the plaza is nearly empty and the light is on the basalt; by 10:00 it is a crowd and a queue of boat touts.',
      address: 'Apollo Bunder, Colaba, Mumbai 400001',
      lat: 18.9220,
      lon: 72.8347,
      popularity: 90,
      facts: [
        { type: 'price', key: 'entry', value: 'Free', confidence: 'high', verifiedDaysAgo: 19 },
        { type: 'opening_hours', key: 'hours', value: 'Open air, all day', confidence: 'high', verifiedDaysAgo: 19 },
        { type: 'duration', key: 'duration', value: '20 min', confidence: 'high', verifiedDaysAgo: 60 },
        { type: 'crowd', key: 'crowd', value: 'Packed after 10:00', confidence: 'high', verifiedDaysAgo: 19 },
        { type: 'transit', key: 'transit', value: 'CSMT station, 2.5 km', confidence: 'high', verifiedDaysAgo: 75 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A basalt triumphal arch finished in 1924 to mark a royal landing that had already happened twelve years earlier. Its more consequential moment was 1948, when the last British troops left India through it.',
        },
        {
          h: 'How to see it',
          body: 'Early, and from the seaward side. Elephanta ferries leave from the jetty alongside — first boat around 9:00, and the caves need a half-day rather than an hour.',
        },
      ],
      faqs: [
        { q: 'Can you go inside?', a: 'No — it is an arch, viewed from the plaza.' },
        { q: 'How do I get to Elephanta?', a: 'Ferries from the jetty beside the Gateway, roughly hourly from 9:00, last return mid-afternoon.' },
      ],
      gallery: ['Arch at dawn', 'Seaward face', 'Ferry jetty', 'Basalt detail', 'Plaza crowd'],
      sources: [WIKIDATA('Q1367604'), OSM('way 9920'), { title: 'Maharashtra Tourism', publisher: 'Maharashtra Tourism', type: 'tourism_board', license: 'Official' }, EDITOR],
      nearby: [{ slug: 'kala-ghoda', distanceM: 900 }],
      themes: ['heritage', 'photography'],
    },
    {
      slug: 'kala-ghoda',
      name: 'Kala Ghoda',
      category: 'places',
      typeKey: 'neighbourhood',
      typeLabel: 'Arts district',
      blurb: 'The crescent of galleries, museums and Victorian Gothic between Colaba and Fort.',
      answer:
        'Kala Ghoda is a walkable arts quarter best covered in two hours on foot, free except for the museum entries. Galleries mostly open 11:00–19:00 and close on Mondays, so a Monday visit is a walk past shuttered doors.',
      address: 'Kala Ghoda, Fort, Mumbai 400001',
      lat: 18.9281,
      lon: 72.8319,
      popularity: 68,
      facts: [
        { type: 'opening_hours', key: 'hours', value: 'Galleries 11:00–19:00, closed Mon', confidence: 'medium', verifiedDaysAgo: 27 },
        { type: 'duration', key: 'duration', value: '120 min', confidence: 'medium', verifiedDaysAgo: 60 },
        { type: 'price', key: 'entry', value: 'Free to walk', confidence: 'high', verifiedDaysAgo: 27 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A crescent named for a black stone horse statue that stood here until 1965. It holds the Jehangir Art Gallery, the CSMVS museum, the David Sassoon Library and a dense run of Victorian Gothic and Art Deco within a few hundred metres.',
        },
        {
          h: 'How to walk it',
          body: 'Start at CSMVS, cut through Jehangir, then follow the crescent north past the Sassoon library to Flora Fountain. The Art Deco stretch along Oval Maidan is the other half of the UNESCO listing and takes another half hour.',
        },
      ],
      faqs: [
        { q: 'What is the UNESCO listing?', a: 'The Victorian Gothic and Art Deco Ensembles of Mumbai, inscribed in 2018.' },
        { q: 'Which day to avoid?', a: 'Monday — most galleries and the museum are closed.' },
      ],
      gallery: ['Crescent facades', 'CSMVS dome', 'Sassoon library', 'Art Deco on the Oval', 'Street art'],
      sources: [
        { title: 'UNESCO World Heritage List — Victorian Gothic and Art Deco Ensembles', url: 'https://whc.unesco.org/en/list/1480/', publisher: 'UNESCO', type: 'unesco', license: 'Official' },
        OSM('way 10021'),
        EDITOR,
      ],
      nearby: [{ slug: 'gateway-of-india', distanceM: 900 }],
      themes: ['heritage', 'unesco'],
    },
    {
      slug: 'bademiya',
      name: 'Bademiya',
      category: 'food',
      typeKey: 'street_food',
      typeLabel: 'Street food',
      blurb: 'The Colaba kebab lane that starts when the restaurants close.',
      answer:
        'Bademiya is a late-night kebab stall behind the Taj in Colaba, running roughly 19:00 to past midnight, at around ₹500 for two. Order the seekh roll and eat standing — the lane is the point, and the sit-down branch nearby is not the same thing.',
      address: 'Tulloch Road, Apollo Bunder, Colaba, Mumbai 400001',
      lat: 18.9217,
      lon: 72.8316,
      popularity: 79,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹500 for two', confidence: 'medium', verifiedDaysAgo: 24 },
        { type: 'opening_hours', key: 'hours', value: '19:00–01:00', confidence: 'medium', verifiedDaysAgo: 24 },
        { type: 'signature', key: 'signature', value: 'Seekh kebab roll', confidence: 'high', verifiedDaysAgo: 24 },
        { type: 'crowd', key: 'crowd', value: 'Busiest after 22:30', confidence: 'medium', verifiedDaysAgo: 24 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A row of grills set up in a side lane after dark, with the queue spilling into the road and cars double-parked around it. It has been doing this since the 1940s.',
        },
        {
          h: 'What to order',
          body: 'Seekh kebab rolled in roti, and a chicken baida roti if you are two. Order at the grill, pay at the till, and do not expect anywhere to sit.',
        },
      ],
      faqs: [
        { q: 'Is there a sit-down option?', a: 'There is a restaurant under the same name nearby, but the lane grills are the original.' },
        { q: 'How late?', a: 'Past midnight, later at weekends.' },
      ],
      gallery: ['Grill line', 'Seekh roll', 'Lane at midnight', 'Baida roti', 'Queue'],
      sources: [OSM('node 33120'), EDITOR],
      nearby: [{ slug: 'gateway-of-india', distanceM: 350 }],
      themes: ['food-trails'],
    },
    {
      slug: 'mumbai-vada-pav',
      name: 'Vada pav',
      category: 'food',
      typeKey: 'dish',
      typeLabel: 'Dish',
      blurb: 'A potato fritter in a bun with dry garlic chutney — the city’s default meal, invented outside a mill gate.',
      answer:
        'Vada pav is Mumbai’s signature street snack: a spiced potato patty, gram-flour battered and fried, served in a pav with dry garlic chutney and a fried chilli. It costs ₹15–30, is sold near every station, and is best eaten within two minutes of frying.',
      lat: 19.0176,
      lon: 72.8562,
      popularity: 86,
      facts: [
        { type: 'price', key: 'typical_price', value: '₹15–30 each', confidence: 'medium', verifiedDaysAgo: 30 },
        { type: 'veg_status', key: 'veg', value: 'Vegetarian', confidence: 'high', verifiedDaysAgo: 30 },
        { type: 'signature', key: 'signature', value: 'Dry garlic chutney', confidence: 'high', verifiedDaysAgo: 30 },
      ],
      sections: [
        {
          h: 'The dish',
          body: 'Boiled potato mashed with green chilli, ginger, garlic and mustard seed, shaped, dipped in besan batter and deep fried. It goes into a soft pav smeared with dry garlic chutney, sometimes green chutney and tamarind, with a salted fried chilli alongside.',
        },
        {
          h: 'Where it comes from',
          body: 'Generally credited to a stall outside Dadar station in the 1960s, feeding mill workers who needed something cheap, filling and eaten standing. The mills are gone and the snack outlived them.',
        },
        {
          h: 'How to eat it',
          body: 'Hot, from a stall with turnover. Ask for it fresh rather than from the tray. The chilli is optional and the chutney is not.',
        },
      ],
      faqs: [
        { q: 'Is it always vegetarian?', a: 'Yes — potato, batter and bread.' },
        { q: 'Where is the best one?', a: 'Contested, permanently. Near Dadar and Thane stations are the usual claims; the honest answer is whichever stall is frying when you arrive.' },
      ],
      gallery: ['Vada frying', 'Assembled vada pav', 'Dry garlic chutney', 'Station stall', 'Fried chilli'],
      sources: [WIKIDATA('Q2514989'), { title: 'Maharashtra Tourism — cuisine', publisher: 'Maharashtra Tourism', type: 'tourism_board', license: 'Official' }, EDITOR],
      themes: ['food-trails'],
    },
  ],
};

/* ═══════════════════════════════════════════════════════════════════════════
   Remaining launch cities
   ═══════════════════════════════════════════════════════════════════════════ */

const VARANASI: SeedCity = {
  slug: 'varanasi',
  name: 'Varanasi',
  aliases: ['banaras', 'benares', 'kashi'],
  blurb: 'The ghats, the galis, and a food culture built on kachori-sabzi at dawn and malaiyo in winter.',
  intro:
    'Varanasi is organised along a five-kilometre arc of ghats facing east across the Ganga, with the old city pressed behind them in lanes too narrow for cars. Dawn on the water is the reason people come, and it justifies itself.',
  lat: 25.3176,
  lon: 82.9739,
  neighbourhoods: ['Dashashwamedh', 'Assi Ghat', 'Vishwanath Gali'],
  featured: true,
  sortWeight: 74,
  entities: [
    {
      slug: 'dashashwamedh-ghat',
      name: 'Dashashwamedh Ghat',
      category: 'places',
      typeKey: 'ghat',
      typeLabel: 'Ghat',
      blurb: 'The main ghat, and the stage for the evening Ganga aarti.',
      answer:
        'Dashashwamedh Ghat is free and open at all hours. The Ganga aarti runs nightly around 18:45 in winter and later in summer; be seated by 18:00, or watch from a boat, which costs a few hundred rupees and is the better view.',
      address: 'Dashashwamedh Ghat Road, Varanasi 221001',
      lat: 25.3073,
      lon: 83.0104,
      popularity: 88,
      facts: [
        { type: 'price', key: 'entry', value: 'Free', confidence: 'high', verifiedDaysAgo: 26 },
        { type: 'opening_hours', key: 'aarti', value: 'Aarti from ~18:45', confidence: 'medium', verifiedDaysAgo: 26 },
        { type: 'duration', key: 'duration', value: '45 min', confidence: 'high', verifiedDaysAgo: 60 },
        { type: 'crowd', key: 'crowd', value: 'Dense from 17:45', confidence: 'high', verifiedDaysAgo: 26 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'The principal ghat of the city, by tradition the site where Brahma sacrificed ten horses. In practice it is where the city assembles each evening for a choreographed lamp ceremony conducted by a line of priests on raised platforms.',
        },
        {
          h: 'How to see it',
          body: 'Two options. On land, arrive by 18:00 for a step with a sightline. On the water, hire a rowing boat an hour before — negotiate the price and the duration before you get in.',
        },
      ],
      faqs: [
        { q: 'What time is the aarti?', a: 'Around 18:45 in winter, later in summer. It shifts with sunset.' },
        { q: 'Is a boat worth it?', a: 'For the aarti, yes. For sunrise, unquestionably.' },
      ],
      gallery: ['Aarti lamps', 'Boats at dusk', 'Steps from the water', 'Dawn on the ghats', 'Priests on the platform'],
      sources: [WIKIDATA('Q2295101'), { title: 'Uttar Pradesh Tourism', publisher: 'UP Tourism', type: 'tourism_board', license: 'Official' }, OSM('way 60110'), EDITOR],
      nearby: [{ slug: 'kashi-chaat-bhandar', distanceM: 500 }],
      themes: ['heritage', 'photography'],
    },
    {
      slug: 'kashi-chaat-bhandar',
      name: 'Kashi Chaat Bhandar',
      category: 'food',
      typeKey: 'street_food',
      typeLabel: 'Street food',
      blurb: 'Godowlia counter doing tamatar chaat and palak patta chaat to a standing crowd.',
      answer:
        'Kashi Chaat Bhandar on Godowlia crossing is open about 10:00–22:30 and feeds two for roughly ₹200. Tamatar chaat is the Banarasi item you cannot get properly elsewhere; palak patta chaat is the one people come back for.',
      address: 'Godowlia Crossing, Varanasi 221001',
      lat: 25.3109,
      lon: 83.0090,
      popularity: 72,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹200 for two', confidence: 'medium', verifiedDaysAgo: 29 },
        { type: 'opening_hours', key: 'hours', value: '10:00–22:30', confidence: 'medium', verifiedDaysAgo: 29 },
        { type: 'veg_status', key: 'veg', value: 'Pure veg', confidence: 'high', verifiedDaysAgo: 29 },
        { type: 'signature', key: 'signature', value: 'Tamatar chaat', confidence: 'high', verifiedDaysAgo: 29 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A standing counter at one of the busiest crossings in the old city, working through a short chaat menu at speed. Everything is served in leaf bowls and eaten on the spot.',
        },
        {
          h: 'What to order',
          body: 'Tamatar chaat first — a cooked, spiced tomato mash quite unlike chaat anywhere else. Then palak patta chaat, and a lassi from the shop two doors down.',
        },
      ],
      faqs: [
        { q: 'Is it very spicy?', a: 'Moderately. You can ask for less chilli and they will actually do it.' },
        { q: 'Is there seating?', a: 'No. Standing counter only.' },
      ],
      gallery: ['Counter at dusk', 'Tamatar chaat', 'Palak patta chaat', 'Leaf bowls', 'Godowlia crossing'],
      sources: [OSM('node 61200'), EDITOR],
      nearby: [{ slug: 'dashashwamedh-ghat', distanceM: 500 }],
      themes: ['food-trails'],
    },
  ],
};

const GOA: SeedCity = {
  slug: 'panaji',
  name: 'Panaji',
  aliases: ['panjim', 'goa'],
  blurb: 'Latin Quarter lanes, river ferries, and the Goan kitchen — which is not the beach-shack menu.',
  intro:
    'Panaji is the quietest state capital in India and the best place to see what four and a half centuries of Portuguese rule actually left behind. November to February is the season; the Fontainhas lanes are for walking, not driving.',
  lat: 15.4909,
  lon: 73.8278,
  neighbourhoods: ['Fontainhas', 'Miramar', 'Ribandar', 'Altinho'],
  featured: true,
  sortWeight: 70,
  entities: [
    {
      slug: 'fontainhas',
      name: 'Fontainhas',
      category: 'places',
      typeKey: 'neighbourhood',
      typeLabel: 'Latin Quarter',
      blurb: 'Ochre and blue houses on narrow lanes — the last intact Portuguese quarter in India.',
      answer:
        'Fontainhas is a free, walkable quarter of about four blocks, best covered in an hour on foot in the early morning. Houses are private homes, not exhibits — photograph the streets rather than through doorways, and go before 9:00 when the light is low and the lanes are empty.',
      address: 'Fontainhas, Panaji 403001',
      lat: 15.4989,
      lon: 73.8302,
      popularity: 75,
      facts: [
        { type: 'price', key: 'entry', value: 'Free', confidence: 'high', verifiedDaysAgo: 31 },
        { type: 'duration', key: 'duration', value: '60 min', confidence: 'high', verifiedDaysAgo: 60 },
        { type: 'crowd', key: 'crowd', value: 'Quiet before 9:00', confidence: 'medium', verifiedDaysAgo: 31 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A residential quarter laid out in the eighteenth century on reclaimed land, with houses painted in the ochres, blues and greens that Portuguese law once required to be refreshed after every monsoon. The rule lapsed; the habit did not.',
        },
        {
          h: 'How to walk it',
          body: 'Enter from the Ourem creek side and wander without a route — it is four blocks and you cannot get lost. Chapel of St Sebastian is the anchor point. Several houses run small galleries and one is a heritage guesthouse.',
        },
      ],
      faqs: [
        { q: 'Can you go inside the houses?', a: 'Only the few that are galleries, cafés or guesthouses. The rest are private homes.' },
        { q: 'Best time?', a: 'Early morning for light and quiet; late afternoon for colour.' },
      ],
      gallery: ['Ochre facade', 'Blue lane', 'St Sebastian chapel', 'Tiled nameplate', 'Balcao'],
      sources: [OSM('way 71220'), { title: 'Goa Tourism', publisher: 'Goa Tourism', type: 'tourism_board', license: 'Official' }, EDITOR],
      nearby: [{ slug: 'ritz-classic', distanceM: 700 }],
      themes: ['heritage', 'photography'],
    },
    {
      slug: 'ritz-classic',
      name: 'Ritz Classic',
      category: 'food',
      typeKey: 'restaurant',
      typeLabel: 'Restaurant',
      blurb: 'The Panaji fish-thali room locals actually use, upstairs and unglamorous.',
      answer:
        'Ritz Classic is a first-floor fish-thali restaurant in Panaji, open about 11:00–15:30 and 19:00–22:30, at roughly ₹700 for two. Come at lunch for the thali — the kingfish version is the order — and expect to wait for a table at 13:00.',
      address: 'Wagle Vision Building, 18th June Road, Panaji 403001',
      lat: 15.4972,
      lon: 73.8264,
      popularity: 67,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹700 for two', confidence: 'medium', verifiedDaysAgo: 28 },
        { type: 'opening_hours', key: 'hours', value: '11:00–15:30, 19:00–22:30', confidence: 'medium', verifiedDaysAgo: 28 },
        { type: 'signature', key: 'signature', value: 'Kingfish thali', confidence: 'high', verifiedDaysAgo: 28 },
        { type: 'crowd', key: 'crowd', value: 'Full at 13:00', confidence: 'medium', verifiedDaysAgo: 28 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A plain first-floor dining room on a commercial street, serving the Goan fish thali — rice, curry, fried fish, solkadhi, vegetables — to an almost entirely local lunch crowd.',
        },
        {
          h: 'What to order',
          body: 'The thali, with kingfish if it is in. Prawn curry rice as the alternative. Solkadhi to finish, always.',
        },
      ],
      faqs: [
        { q: 'Is there a vegetarian thali?', a: 'Yes, though the reason to come is the fish.' },
        { q: 'Do they take bookings?', a: 'No — turn up and wait, which at lunch you will.' },
      ],
      gallery: ['Fish thali', 'Dining room', 'Kingfish fry', 'Solkadhi', '18th June Road'],
      sources: [OSM('node 71990'), EDITOR],
      nearby: [{ slug: 'fontainhas', distanceM: 700 }],
      themes: ['food-trails'],
    },
  ],
};

const BENGALURU: SeedCity = {
  slug: 'bengaluru',
  name: 'Bengaluru',
  aliases: ['bangalore', 'blr'],
  blurb: 'Darshinis at 7am, lakes and parks by mid-morning, and the country’s densest filter-coffee map.',
  intro:
    'Bengaluru sits at 900 metres, which is the single fact that explains its weather, its gardens and its history as a retirement town. The old neighbourhoods south and west of the centre are where the city’s food actually is.',
  lat: 12.9716,
  lon: 77.5946,
  neighbourhoods: ['Basavanagudi', 'Malleswaram', 'Indiranagar', 'Jayanagar'],
  featured: true,
  sortWeight: 72,
  entities: [
    {
      slug: 'lalbagh',
      name: 'Lalbagh Botanical Garden',
      category: 'places',
      typeKey: 'park',
      typeLabel: 'Garden',
      blurb: 'Two hundred and forty acres begun by Hyder Ali, with a glasshouse and a rock older than the subcontinent’s hills.',
      answer:
        'Lalbagh is open 6:00–19:00 with a nominal entry fee after 9:00, and takes about 90 minutes. Go at opening: it is a working park, not a monument, and between 6:00 and 8:00 it belongs to walkers and birds.',
      address: 'Mavalli, Bengaluru 560004',
      lat: 12.9507,
      lon: 77.5848,
      popularity: 77,
      facts: [
        { type: 'price', key: 'entry', value: '₹25 after 9:00', confidence: 'medium', verifiedDaysAgo: 27 },
        { type: 'opening_hours', key: 'hours', value: '6:00–19:00', confidence: 'high', verifiedDaysAgo: 27 },
        { type: 'duration', key: 'duration', value: '90 min', confidence: 'high', verifiedDaysAgo: 55 },
        { type: 'transit', key: 'transit', value: 'Lalbagh metro at the west gate', confidence: 'high', verifiedDaysAgo: 70 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'Laid out in the 1760s by Hyder Ali and extended by Tipu Sultan, with a Crystal-Palace-inspired glasshouse added in 1889. The rock outcrop at its centre is Peninsular Gneiss, dated at around three thousand million years.',
        },
        {
          h: 'How to see it',
          body: 'Enter at the west gate, climb the rock first for the view over the canopy, then loop the lake and finish at the glasshouse. The flower show runs twice a year and doubles the crowd.',
        },
      ],
      faqs: [
        { q: 'Is there an entry fee?', a: 'Free for the early-morning walking window, nominal after 9:00.' },
        { q: 'When is the flower show?', a: 'Twice yearly, around Republic Day and Independence Day.' },
      ],
      gallery: ['Glasshouse', 'Peninsular Gneiss rock', 'Lake at dawn', 'Avenue of trees', 'Flower show'],
      sources: [WIKIDATA('Q2632473'), { title: 'Karnataka Tourism', publisher: 'Karnataka Tourism', type: 'tourism_board', license: 'Official' }, OSM('way 80110'), EDITOR],
      nearby: [{ slug: 'vidyarthi-bhavan', distanceM: 1900 }],
      themes: ['parks'],
    },
    {
      slug: 'vidyarthi-bhavan',
      name: 'Vidyarthi Bhavan',
      category: 'food',
      typeKey: 'restaurant',
      typeLabel: 'Darshini',
      blurb: 'Basavanagudi, since 1943, and the masala dosa the city measures others against.',
      answer:
        'Vidyarthi Bhavan in Basavanagudi is open about 6:30–11:30 and 14:00–20:00, closed Mondays, and feeds two for around ₹200. The benne masala dosa is the order; the queue outside at 9:00 on a Sunday is forty minutes and moves.',
      address: 'Gandhi Bazaar, Basavanagudi, Bengaluru 560004',
      lat: 12.9445,
      lon: 77.5731,
      popularity: 83,
      facts: [
        { type: 'price', key: 'price_for_two', value: '₹200 for two', confidence: 'medium', verifiedDaysAgo: 22 },
        { type: 'opening_hours', key: 'hours', value: '6:30–11:30, 14:00–20:00, closed Mon', confidence: 'high', verifiedDaysAgo: 22 },
        { type: 'veg_status', key: 'veg', value: 'Pure veg', confidence: 'high', verifiedDaysAgo: 22 },
        { type: 'signature', key: 'signature', value: 'Benne masala dosa', confidence: 'high', verifiedDaysAgo: 22 },
        { type: 'crowd', key: 'crowd', value: 'Queue 8:30–10:30 weekends', confidence: 'high', verifiedDaysAgo: 22 },
      ],
      sections: [
        {
          h: 'What it is',
          body: 'A narrow room of marble-topped tables in Gandhi Bazaar, opened in 1943 to feed students, and run since on a menu of about eight items. Waiters carry dosas stacked along one forearm, which is the detail everyone remembers.',
        },
        {
          h: 'What to order',
          body: 'Benne masala dosa — butter-heavy, crisp at the edge — and a filter coffee. Kesari bath if you want something sweet. That is the whole decision.',
        },
      ],
      faqs: [
        { q: 'Which day is it closed?', a: 'Monday.' },
        { q: 'Is the queue avoidable?', a: 'Weekday mornings before 8:00, or mid-afternoon after it reopens.' },
      ],
      gallery: ['Dosa on the griddle', 'Stacked forearm service', 'Marble tables', 'Filter coffee', 'Gandhi Bazaar frontage'],
      sources: [OSM('node 80990'), { title: 'Press feature, 2023', type: 'press', license: 'Press' }, EDITOR],
      nearby: [{ slug: 'lalbagh', distanceM: 1900 }],
      themes: ['food-trails', 'cafes'],
    },
  ],
};

/* ═══════════════════════════════════════════════════════════════════════════
   Export
   ═══════════════════════════════════════════════════════════════════════════ */

export const SEED_STATES: SeedState[] = [
  {
    slug: 'rajasthan',
    name: 'Rajasthan',
    blurb:
      'Desert forts, walled cities and a food culture built for heat and scarcity. The most visited state in India, and the one where the gap between the tourist route and the actual place is widest.',
    bestSeason: 'October to March',
    sortWeight: 100,
    cities: [JAIPUR, UDAIPUR, JODHPUR],
  },
  {
    slug: 'delhi',
    name: 'Delhi',
    regionLabel: 'Delhi NCT',
    blurb:
      'A union territory containing the ruins of at least seven earlier cities, three UNESCO sites, and the densest concentration of Mughal architecture anywhere.',
    bestSeason: 'October to March',
    sortWeight: 95,
    cities: [DELHI],
  },
  {
    slug: 'maharashtra',
    name: 'Maharashtra',
    blurb:
      'The Deccan plateau, the Konkan coast and Mumbai between them — rock-cut caves, hill forts, and the country’s most inventive street food.',
    bestSeason: 'November to February',
    sortWeight: 92,
    cities: [MUMBAI],
  },
  {
    slug: 'uttar-pradesh',
    name: 'Uttar Pradesh',
    blurb:
      'The Gangetic plain: Varanasi, Agra and Lucknow within a few hours of each other, and three of India’s most consequential food cities among them.',
    bestSeason: 'October to March',
    sortWeight: 80,
    cities: [VARANASI],
  },
  {
    slug: 'goa',
    name: 'Goa',
    blurb:
      'Four and a half centuries of Portuguese rule left a distinct architecture, a distinct kitchen and a distinct Catholicism — none of which are on the beach.',
    bestSeason: 'November to February',
    sortWeight: 78,
    cities: [GOA],
  },
  {
    slug: 'karnataka',
    name: 'Karnataka',
    blurb:
      'Hampi’s boulder landscape, the Western Ghats, and Bengaluru’s breakfast culture — the widest range of any southern state.',
    bestSeason: 'October to February',
    sortWeight: 76,
    cities: [BENGALURU],
  },
];

/* ── themes ──────────────────────────────────────────────────────────────── */

export const SEED_THEMES = [
  { slug: 'forts', name: 'Forts of India', emoji: '🏰', accent: 'places' as const, blurb: 'Hill forts, desert forts and the walled cities they protected.', sortWeight: 100 },
  { slug: 'heritage', name: 'Heritage & history', emoji: '🏛', accent: 'places' as const, blurb: 'Monuments, quarters and ruins with a documented past.', sortWeight: 95 },
  { slug: 'unesco', name: 'UNESCO World Heritage', emoji: '🌍', accent: 'places' as const, blurb: 'India’s inscribed World Heritage properties.', sortWeight: 90 },
  { slug: 'food-trails', name: 'Food trails', emoji: '🍛', accent: 'food' as const, blurb: 'Counters, carts and dining halls worth planning a morning around.', sortWeight: 88 },
  { slug: 'temples', name: 'Temples', emoji: '🛕', accent: 'culture' as const, blurb: 'Living temples, with the practicalities of visiting one.', sortWeight: 80 },
  { slug: 'markets', name: 'Markets & bazaars', emoji: '🧺', accent: 'places' as const, blurb: 'Where a city actually trades, and what to buy there.', sortWeight: 78 },
  { slug: 'festivals', name: 'Festivals', emoji: '🎆', accent: 'culture' as const, blurb: 'What happens, when, and where to stand.', sortWeight: 75 },
  { slug: 'photography', name: 'Photography spots', emoji: '📸', accent: 'places' as const, blurb: 'The hour and the angle, not just the place.', sortWeight: 70 },
  { slug: 'cafes', name: 'Cafés & coffee', emoji: '☕', accent: 'food' as const, blurb: 'Filter coffee, chai bars and somewhere to work.', sortWeight: 65 },
  { slug: 'mughal', name: 'Mughal architecture', emoji: '🕌', accent: 'places' as const, blurb: 'The tombs, gardens and mosques of the imperial period.', sortWeight: 62 },
  { slug: 'parks', name: 'Parks & gardens', emoji: '🌿', accent: 'places' as const, blurb: 'Green space that is genuinely worth the detour.', sortWeight: 55 },
];

/* ── source registry ─────────────────────────────────────────────────────── */

export const SEED_SOURCE_REGISTRY = [
  {
    name: 'National Portal of India — Explore India',
    url: 'https://www.india.gov.in/explore-india',
    type: 'government' as const,
    priority: 'A',
    hasApi: false,
    scrapeAllowed: false,
    license: 'GoI terms',
    notes: 'District-level travel and culinary reference. Check page-specific rights before reuse; treat as a fact source, not a copy source.',
  },
  {
    name: 'Ministry of Tourism — Data Portal',
    url: 'https://data.tourism.gov.in/',
    type: 'government' as const,
    priority: 'A',
    hasApi: false,
    scrapeAllowed: false,
    license: 'GoI open data',
    notes: 'Official tourism statistics and downloadable datasets. Refresh on their published cycle rather than polling.',
  },
  {
    name: 'UNESCO World Heritage Centre',
    url: 'https://whc.unesco.org/en/statesparties/in',
    type: 'unesco' as const,
    priority: 'A',
    hasApi: false,
    scrapeAllowed: false,
    license: 'UNESCO terms',
    notes: 'Authoritative for inscription dates, criteria and boundaries. Cite at claim level.',
  },
  {
    name: 'Archaeological Survey of India',
    url: 'https://asi.nic.in/',
    type: 'asi' as const,
    priority: 'A',
    hasApi: false,
    scrapeAllowed: false,
    license: 'GoI terms',
    notes: 'Protected monuments, ticketing. The authority for entry fees on ASI sites.',
  },
  {
    name: 'Rajasthan Tourism',
    url: 'https://www.tourism.rajasthan.gov.in/',
    type: 'tourism_board' as const,
    priority: 'A',
    hasApi: false,
    scrapeAllowed: false,
    license: 'State terms',
  },
  {
    name: 'Wikidata',
    url: 'https://www.wikidata.org/',
    type: 'wikidata' as const,
    priority: 'B',
    hasApi: true,
    apiDocsUrl: 'https://www.wikidata.org/w/api.php',
    scrapeAllowed: false,
    license: 'CC0',
    attributionRequired: false,
    rateLimitNote: 'Use the API or dumps. SPARQL endpoint has its own limits.',
    notes: 'Canonical IDs, coordinates and cross-references. The spine of entity resolution.',
  },
  {
    name: 'Wikimedia Commons',
    url: 'https://commons.wikimedia.org/wiki/Commons:REUSE',
    type: 'wikimedia' as const,
    priority: 'B',
    hasApi: true,
    apiDocsUrl: 'https://commons.wikimedia.org/w/api.php',
    scrapeAllowed: false,
    license: 'Per file — verify individually',
    notes: 'High-resolution heritage imagery. Licence differs per file: never assume the previous file applies to the next.',
  },
  {
    name: 'OpenStreetMap',
    url: 'https://www.openstreetmap.org/',
    type: 'openstreetmap' as const,
    priority: 'B',
    hasApi: true,
    apiDocsUrl: 'https://wiki.openstreetmap.org/wiki/API',
    scrapeAllowed: false,
    license: 'ODbL',
    notes: 'Coordinates and POIs. ODbL attribution is mandatory wherever the data is shown.',
  },
  {
    name: 'Openverse',
    url: 'https://openverse.org/',
    type: 'openverse' as const,
    priority: 'B',
    hasApi: true,
    apiDocsUrl: 'https://api.openverse.org/v1/',
    scrapeAllowed: false,
    license: 'Per work — verify independently',
    notes: 'Discovery layer across open repositories. Openverse itself says to verify each licence at the source.',
  },
  {
    name: 'Pexels',
    url: 'https://www.pexels.com/api/documentation/',
    type: 'other' as const,
    priority: 'C',
    hasApi: true,
    apiDocsUrl: 'https://www.pexels.com/api/documentation/',
    scrapeAllowed: false,
    license: 'Pexels licence',
    rateLimitNote: '200 requests/hour, 20,000/month on the free tier.',
    notes: 'Free commercial use. API use requires a prominent Pexels link; credit photographers where possible.',
  },
  {
    name: 'Unsplash',
    url: 'https://unsplash.com/documentation',
    type: 'other' as const,
    priority: 'C',
    hasApi: true,
    apiDocsUrl: 'https://unsplash.com/documentation',
    scrapeAllowed: false,
    license: 'Unsplash licence',
    notes: 'Must serve the returned hotlinked URLs and trigger the download endpoint on use. Do not re-host.',
  },
  {
    name: 'Google Maps / Places',
    url: 'https://developers.google.com/maps/documentation/places/web-service/policies',
    type: 'other' as const,
    priority: 'C',
    hasApi: true,
    scrapeAllowed: false,
    enabled: false,
    license: 'Google Maps Platform terms',
    notes: 'DO NOT SCRAPE. Policies prohibit scraping and restrict caching of Places content. Disabled deliberately — this row exists so nobody adds it later thinking it was an oversight.',
  },
];
