import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Loader2 } from "lucide-react";
import type { ProgressPreview } from "@/lib/ai-stream";

/**
 * Live view of a structured AI result while it is being written: a headline,
 * counts of what is finished so far, and the text being written right now.
 * Before anything has arrived it shows `waiting`.
 */
export function AiProgress({
  preview,
  waiting,
  className = "",
}: {
  preview: ProgressPreview | null;
  waiting: string;
  className?: string;
}) {
  const counts = preview?.counts.filter((c) => c.done > 0 || c.target) ?? [];
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className={`rounded-2xl border border-border/60 bg-card/70 p-5 shadow-sm backdrop-blur-xl ${className}`}
    >
      <div className="flex items-center gap-2 text-sm font-medium text-primary">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        <span>{preview?.headline || waiting}</span>
      </div>
      {counts.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {counts.map((c) => (
            <li
              key={c.label}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2.5 py-1 text-xs text-muted-foreground"
            >
              {c.target && c.done >= c.target ? (
                <Check className="h-3 w-3 text-primary" aria-hidden="true" />
              ) : null}
              <span className="font-semibold tabular-nums text-foreground">
                {c.target ? `${Math.min(c.done, c.target)} of ${c.target}` : c.done}
              </span>{" "}
              {c.label}
            </li>
          ))}
        </ul>
      )}
      {preview?.text && (
        <div className="prose prose-sm mt-3 max-w-none text-foreground prose-p:leading-relaxed">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{preview.text}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}
