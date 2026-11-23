'use client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export type CitationRef = { chunkId: string; sourceLabel: string; materialId: string };

/** Renders markdown and turns [Source · Label] citations into clickable chips. */
export function TutorMarkdown({ text, citations, onCite }: { text: string; citations: CitationRef[]; onCite: (c: CitationRef) => void }) {
  const byLabel = new Map(citations.map((c) => [c.sourceLabel, c]));
  // turn "[Midterm 2024 · Q3]" into a link we can intercept
  const linked = text.replace(/\[([^\]\n]{3,80})\](?!\()/g, (m, label: string) =>
    byLabel.has(label) ? `[${label}](#cite:${encodeURIComponent(label)})` : m,
  );
  return (
    <div className="prose-sm max-w-none text-sm leading-relaxed [&_code]:rounded [&_code]:bg-black/5 [&_code]:px-1 [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-navy [&_pre]:p-3 [&_pre]:text-white [&_pre_code]:bg-transparent [&_ul]:list-disc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            if (href?.startsWith('#cite:')) {
              const c = byLabel.get(decodeURIComponent(href.slice(6)));
              return (
                <button type="button" onClick={() => c && onCite(c)} className="mx-0.5 inline-flex items-center rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand hover:bg-brand/20">
                  {children}
                </button>
              );
            }
            return <a href={href} target="_blank" rel="noreferrer" className="text-brand underline">{children}</a>;
          },
        }}
      >
        {linked}
      </ReactMarkdown>
    </div>
  );
}
