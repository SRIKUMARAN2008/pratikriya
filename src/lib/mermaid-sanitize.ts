/**
 * Repairs the most common ways AI-written Mermaid flowcharts fail to parse.
 *
 * Models routinely put characters that Mermaid treats as syntax inside node labels,
 * e.g. `E[(2x-1)(x+3) = 0]` (the `[(` opens a cylinder shape) or `B{Is x > 0?}`.
 * Quoting a label makes Mermaid take it literally, so for flowcharts/graphs we wrap
 * every unquoted `[...]`, `{...}` and `(...)` label in double quotes.
 *
 * Only used as a fallback after the original code fails to render, so diagrams that
 * already work are never touched.
 */

/** Characters inside a label that make Mermaid misparse it. */
const NEEDS_QUOTES = /[()[\]{}<>"|#;:&%]/;

/** Where a node definition can end: an edge, a separator, a class or the end of the line. */
const LABEL_END = String.raw`(?=\s*(?:$|-->|---|-\.|==>|==|--|~~~|&|;|:::|\|))`;

function quote(label: string): string {
  const trimmed = label.trim();
  // Already quoted, or a Mermaid shape we should leave alone (e.g. [(db)], [[sub]], ((circle))).
  if (/^".*"$/.test(trimmed)) return label;
  return `"${trimmed.replace(/"/g, "#quot;")}"`;
}

function fixLine(line: string): string {
  const trimmed = line.trim();
  // Directives, comments, subgraph/end/style/class/link lines keep their own syntax.
  if (
    !trimmed ||
    trimmed.startsWith("%%") ||
    /^(graph|flowchart|subgraph|end|style|classDef|class|linkStyle|click|direction)\b/i.test(
      trimmed,
    )
  ) {
    return line;
  }

  let out = line;
  // ID[label] — the label runs to the last `]` before an edge or the end of the line.
  out = out.replace(
    new RegExp(String.raw`(\b[\w-]+)\[(?!\[|")(.+?)\]${LABEL_END}`, "gm"),
    (m, id: string, label: string) => (NEEDS_QUOTES.test(label) ? `${id}[${quote(label)}]` : m),
  );
  // ID{label}
  out = out.replace(
    new RegExp(String.raw`(\b[\w-]+)\{(?!\{|")(.+?)\}${LABEL_END}`, "gm"),
    (m, id: string, label: string) => (NEEDS_QUOTES.test(label) ? `${id}{${quote(label)}}` : m),
  );
  // ID(label) — rewritten as a rounded node with a quoted label.
  out = out.replace(
    new RegExp(String.raw`(\b[\w-]+)\((?!\(|\[|")(.+?)\)${LABEL_END}`, "gm"),
    (m, id: string, label: string) => (NEEDS_QUOTES.test(label) ? `${id}(${quote(label)})` : m),
  );
  // Edge labels: -->|label| with special characters.
  out = out.replace(/\|([^|"]+)\|/g, (m, label: string) =>
    /[()[\]{}<>]/.test(label) ? `|${quote(label)}|` : m,
  );
  return out;
}

export function sanitizeMermaid(code: string): string {
  let src = code.trim();
  // Strip a markdown fence the model may have left around the code.
  src = src.replace(/^```(?:mermaid)?\s*\n?/i, "").replace(/\n?```\s*$/, "");
  const firstLine = src.split("\n", 1)[0]?.trim() ?? "";
  if (!/^(graph|flowchart)\b/i.test(firstLine)) return src;
  return src
    .split("\n")
    .map((line, i) => (i === 0 ? line : fixLine(line)))
    .join("\n");
}
