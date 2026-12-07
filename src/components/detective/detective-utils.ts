/** Shared styling and wording helpers for the Detective screens. */

export const glass = "rounded-2xl border border-border/60 bg-card/70 backdrop-blur-xl shadow-sm";

export function confidenceVerdict(confidence: number, correct = false) {
  if (correct) {
    return confidence >= 70
      ? { label: "Mastery", tone: "text-primary" }
      : { label: "Lucky guess", tone: "text-muted-foreground" };
  }
  if (confidence >= 70) return { label: "Dangerous misconception", tone: "text-destructive" };
  if (confidence <= 35) return { label: "Knowledge gap", tone: "text-muted-foreground" };
  return { label: "Fragile understanding", tone: "text-foreground" };
}

export type Stats = {
  total: number;
  solved: number;
  misconceptions: number;
  topPatterns: [string, number][];
  heatmap: [string, number][];
};

export type Achievement = { name: string; need: number; have: number; hint: string };
