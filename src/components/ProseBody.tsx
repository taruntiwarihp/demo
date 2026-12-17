import { paragraphsOf } from '@/pipeline/text';

/**
 * A copy block's body: short paragraphs (blank line between) and "- " lists.
 * A body with no line breaks renders as one paragraph, exactly as before.
 */
export function ProseBody({ body, className = '' }: { body: string; className?: string }) {
  const parts = paragraphsOf(body);
  return (
    <div className={`wg-prose ${className}`}>
      {parts.map((p, i) =>
        p.kind === 'list' ? (
          <ul key={i} className={`${i ? 'mt-4' : ''} list-disc space-y-1.5 pl-5`}>
            {p.lines.map((l, j) => <li key={j}>{l}</li>)}
          </ul>
        ) : (
          <p key={i} className={i ? 'mt-4' : undefined}>{p.lines[0]}</p>
        ),
      )}
    </div>
  );
}
