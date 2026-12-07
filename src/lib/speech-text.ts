/**
 * Turns markdown (and simple LaTeX) into text that sounds right when read aloud, so
 * neither the server voice nor the browser voice says "asterisk" or "dollar".
 */
export function speechText(text: string): string {
  return (
    text
      // Code blocks and display maths are skipped; they don't read well aloud.
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/\$\$[\s\S]*?\$\$/g, " ")
      // Inline maths: keep the content, drop the delimiters and common commands.
      .replace(/\$([^$\n]+)\$/g, (_m, tex: string) =>
        tex
          .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "$1 over $2")
          .replace(/\\sqrt\{([^}]*)\}/g, "square root of $1")
          .replace(/\\(times|cdot)/g, " times ")
          .replace(/\\pm/g, " plus or minus ")
          .replace(/\^2\b/g, " squared")
          .replace(/\^\{?([^}\s]+)\}?/g, " to the power $1")
          .replace(/\\[a-zA-Z]+/g, " ")
          .replace(/[{}]/g, ""),
      )
      // Links keep their text; images go.
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      // List markers and headings at line starts.
      .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "")
      .replace(/[`*_#>~|]/g, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}
