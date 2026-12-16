# FactTrail — Phase 1 design brief

**Date:** 2026-12-16.
**Status:** in progress. Work ships to staging first, and the owner reviews it there
before anything goes live.

**Parent document:** `FACTTRAIL_2.0_MASTER_PRODUCT_AND_TECHNICAL_ROADMAP.md`. Sections
§10–§12 hold the full spec; this file records the direction chosen and the order of work.

## Direction: keep the look, add what is missing

The owner asked for the direction to come from research, not from a reference site.

Today's pages already have the things the research rewards:
- full-bleed photos;
- a serif display face (Fraunces) with Geist for text;
- a calm, warm palette;
- a short answer at the top;
- "verified" dates and fact chips.

**So Phase 1 is an evolution, not a restyle from zero.** It adds the pieces that are
missing.

### What the research says

1. **Show the list and the map together, never a hidden map mode.**
   - Baymard's large-scale testing found that users often never find a map view
     offered as a separate mode
     ([Baymard](https://baymard.com/blog/accommodations-split-view)).
   - Jumping into a map mode disorients people, and Airbnb keeps the list and the map
     side by side ([ClickZ](https://clickz.com/?p=94783)).
   - On phones the usual pattern is a full map with a draggable sheet of results. The
     sheet has three resting points: a small peek, half height and full height
     ([vp0](https://vp0.com/blogs/airbnb-style-bottom-sheet-react-native)).
   - On wider screens the same sheet becomes a side panel
     ([shadcn blocks](https://www.shadcn.io/blocks/map-bottom-sheet)).
2. **Mobile-first and fast are the baseline, not extras**
   ([DesignMonks, Jan 2026](https://www.designmonks.co/blog/travel-website-design-examples)).
3. **Trust signals belong next to the point of decision**
   ([Mediaboom, Sep 2026](https://mediaboom.com/?p=22171);
   [Unicorn Platform, 2026](https://unicornplatform.com/blog/travel-website-design-in-2026/)).
   - For FactTrail that means a fact's source and checked date sit inside the fact
     chip itself, one tap away.
4. **Editorial, magazine-style layouts with bold photography read as curated and
   trustworthy** ([Mediaboom](https://mediaboom.com/?p=22171);
   [HubSpot](https://blog.hubspot.com/website/travel-website-design)).
   - Lonely Planet's 2026 relaunch moved toward dynamic maps and day-by-day
     itineraries
     ([PhocusWire](https://www.phocuswire.com/news/technology/lonely-planet-launches-travel-app-expands-digital-platform-strategy)).

## Changes, in build order

| # | Change | Why | Status |
|---|---|---|---|
| 1 | **Navigation.** Drop the "Shopping & Style V2" item, because nothing is behind it and the roadmap rule is that nothing goes in the navigation without content. Phone: a bottom bar with Home · Explore · Search · Saved | Mobile-first | done (staging) |
| 2 | **Fact chip opens its source.** Tap or hover shows the source name, its link, the checked date and how long the fact stays valid | Trust next to the decision | done (staging) |
| 3 | **Save (♡).** Saved places are kept in the browser only, with no account. A `/saved` page lists them | Return visits | done (staging) |
| 4 | **City map, split view.** Desktop: the list on the left and the map on the right, and hovering a card highlights its pin. Phone: the map with a 3-point bottom sheet. The map is MapLibre GL on OpenFreeMap tiles, loaded only on that view, with "© OpenStreetMap contributors" always visible | Research point 1 | done (staging) |
| 5 | **Report an error.** A small form on each entity page, no account needed. It creates a review item for the editor. Needs a new `error_reports` table | Free quality control and trust | done (staging; migration 0001) |
| 6 | **Sticky in-page tabs on the city page.** Overview · See · Eat · Practical. On phones they become a sideways-scrolling chip bar | Long pages | done (staging) |
| 7 | **"How we check" note on every page.** The AI-assistance line is added only when AI-written pages exist | Honesty | done (staging) |
| 8 | **`/design` style guide.** A noindex page showing every component and its states | Consistency | done (staging) |

**Unchanged:**
- colours, apart from the 2026-12-16 contrast fix;
- fonts;
- the hero style;
- URLs;
- page order and sections. No reordering without asking the owner.

## How each step is checked

- Playwright screenshots at 390, 768 and 1440 px.
- axe: 0 serious issues.
- Rendered image size greater than 0.
- No console errors.
- Every sitemap URL still returns 200 with the same canonical.
- Lighthouse mobile: performance 90 or better, accessibility 100 on the five templates.
- The map bundle must not load on pages without a map.
