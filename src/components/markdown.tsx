import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/utils";

const PROSE =
  "prose prose-sm max-w-none text-inherit prose-p:my-1.5 prose-p:leading-relaxed prose-headings:font-display prose-headings:font-semibold prose-strong:text-inherit prose-ul:my-1.5 prose-ol:my-1.5 prose-li:my-0.5 prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:text-inherit";

/**
 * Markdown used for every AI answer: GitHub-flavoured markdown plus LaTeX maths
 * ($inline$ and $$display$$) rendered with KaTeX. Links open in a new tab.
 *
 * `breaks` keeps single line breaks (for chat replies and short feedback, which the
 * model writes line by line). `prose` wraps the output in compact typography styles,
 * for places that don't already style their markdown.
 */
export function Markdown({
  children,
  breaks = false,
  prose = false,
  className,
}: {
  children: string;
  breaks?: boolean;
  prose?: boolean;
  className?: string;
}) {
  const md = (
    <ReactMarkdown
      remarkPlugins={[
        remarkGfm,
        [remarkMath, { singleDollarTextMath: true }],
        ...(breaks ? [remarkBreaks] : []),
      ]}
      rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore" }]]}
      components={{
        a: ({ node: _node, ...props }) => (
          <a {...props} target="_blank" rel="noopener noreferrer" />
        ),
      }}
    >
      {children}
    </ReactMarkdown>
  );
  if (!prose && !className) return md;
  return <div className={cn(prose && PROSE, className)}>{md}</div>;
}
