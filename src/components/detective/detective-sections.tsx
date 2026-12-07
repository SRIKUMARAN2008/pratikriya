import {
  Search,
  Fingerprint,
  FileSearch,
  Loader2,
  Trash2,
  CheckCircle2,
  Circle,
  Sparkles,
  Award,
  Timer,
  Route as RouteIcon,
  ClipboardList,
  Lightbulb,
  History,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { MermaidDiagram } from "@/components/mermaid-diagram";
import { type DetectiveCase } from "@/lib/detective.functions";

import { confidenceVerdict, glass, type Achievement, type Stats } from "./detective-utils";

export function EmptyBoard({ stats, achievements }: { stats: Stats; achievements: Achievement[] }) {
  return (
    <section className={`${glass} p-8 text-center`}>
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10">
        <FileSearch className="h-6 w-6 text-primary" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-display text-xl font-semibold">The investigation board is clear</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Report a mistake on the left. I&apos;ll collect the evidence, question a few suspects, and
        tell you exactly which idea bent — not just which box was wrong.
      </p>
      {stats.total > 0 && (
        <div className="mt-6 grid grid-cols-3 gap-3 text-left">
          <Stat label="Cases" value={stats.total} />
          <Stat label="Solved" value={stats.solved} />
          <Stat label="Misconceptions" value={stats.misconceptions} />
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {achievements.map((a) => (
          <Badge
            key={a.name}
            variant={a.have >= a.need ? "default" : "secondary"}
            className="rounded-full"
          >
            <Award className="mr-1 h-3 w-3" aria-hidden="true" />
            {a.name}
          </Badge>
        ))}
      </div>
    </section>
  );
}

export function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/60 p-3">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

export function InvestigationBoard({
  kase,
  probeAnswers,
  setProbeAnswers,
  concluding,
  onConclude,
  onToggleStep,
}: {
  kase: DetectiveCase;
  probeAnswers: Record<string, string>;
  setProbeAnswers: (v: Record<string, string>) => void;
  concluding: boolean;
  onConclude: () => void;
  onToggleStep: (index: number) => void;
}) {
  const r = kase.report ?? {};
  const diagnosed = kase.status !== "investigating";
  const verdictTone = confidenceVerdict(kase.confidence);

  return (
    <div className="space-y-6">
      <section className={`${glass} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold">
              Case {kase.case_number} — {kase.topic || kase.subject}
            </h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            {kase.time_taken_seconds}s · confidence {kase.confidence}%
            <span className={verdictTone.tone}>· {verdictTone.label}</span>
          </div>
        </div>

        {r.openingLine && (
          <p className="mt-3 rounded-xl border border-border/60 bg-background/60 p-3 text-sm italic">
            “{r.openingLine}”
          </p>
        )}

        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Question</dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm">{kase.question}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Your answer</dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm">{kase.student_answer}</dd>
          </div>
        </dl>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <div className="space-y-6">
          {/* Suspects */}
          {r.suspects && r.suspects.length > 0 && (
            <section className={`${glass} p-5`}>
              <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                <Search className="h-4 w-4 text-primary" aria-hidden="true" /> Suspects
              </h3>
              <ul className="mt-3 space-y-3">
                {r.suspects.map((s) => (
                  <li key={s.cause}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{s.cause}</span>
                      <span className="tabular-nums text-muted-foreground">{s.confidence}%</span>
                    </div>
                    <Progress value={s.confidence} className="mt-1.5 h-1.5" />
                    <p className="mt-1 text-xs text-muted-foreground">{s.reasoning}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Probes */}
          {!diagnosed && kase.probes.length > 0 && (
            <section className={`${glass} p-5`}>
              <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                <Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" /> A few questions
                before I conclude
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Like a doctor asking about symptoms — your answers narrow the investigation.
              </p>
              <ol className="mt-4 space-y-4">
                {kase.probes.map((p) => (
                  <li key={p.id}>
                    <p className="text-sm font-medium">{p.question}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {p.choices.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setProbeAnswers({ ...probeAnswers, [p.id]: c })}
                          className={`rounded-full border px-3 py-1.5 text-xs transition ${
                            probeAnswers[p.id] === c
                              ? "border-primary bg-primary/10 text-foreground"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
              <Button className="mt-5 rounded-full" onClick={onConclude} disabled={concluding}>
                {concluding ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Following the
                    clues…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" /> Find the root cause
                  </>
                )}
              </Button>
            </section>
          )}

          {/* Verdict */}
          {diagnosed && (
            <section className={`${glass} p-5`}>
              <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" /> Investigation
                report
              </h3>
              <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Root cause
                </p>
                <p className="mt-1 font-display text-lg font-semibold">{kase.root_cause}</p>
                <div className="mt-2 flex items-center gap-2">
                  <Progress value={kase.root_cause_confidence} className="h-1.5 flex-1" />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {kase.root_cause_confidence}% confident
                  </span>
                </div>
                {kase.misconception && (
                  <p className="mt-3 text-sm">
                    <span className="font-medium">The belief behind it: </span>
                    {kase.misconception}
                  </p>
                )}
                {r.verdict && (
                  <p className="mt-2 text-xs text-muted-foreground">Verdict: {r.verdict}</p>
                )}
              </div>

              {r.explanation && (
                <div className="mt-4">
                  <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    What actually happened
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
                    {r.explanation}
                  </p>
                </div>
              )}

              {r.conceptTree && (
                <div className="mt-5">
                  <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Concept tree {r.missingNode ? `— missing node: ${r.missingNode}` : ""}
                  </h4>
                  <div className="mt-2">
                    <MermaidDiagram code={r.conceptTree} />
                  </div>
                </div>
              )}

              {r.closingLine && (
                <p className="mt-5 rounded-xl border border-border/60 bg-background/60 p-3 text-sm italic">
                  “{r.closingLine}”
                </p>
              )}
            </section>
          )}

          {/* Repair path */}
          {diagnosed && kase.repair_path.length > 0 && (
            <section className={`${glass} p-5`}>
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                  <RouteIcon className="h-4 w-4 text-primary" aria-hidden="true" /> Repair path
                </h3>
                <span className="text-xs text-muted-foreground">
                  {kase.completed_steps}/{kase.repair_path.length} done
                </span>
              </div>
              <Progress
                value={(kase.completed_steps / kase.repair_path.length) * 100}
                className="mt-3 h-1.5"
              />
              <ol className="mt-4 space-y-2">
                {kase.repair_path.map((step, i) => {
                  const done = i < kase.completed_steps;
                  return (
                    <li key={`${step.title}-${i}`}>
                      <button
                        type="button"
                        onClick={() => onToggleStep(i)}
                        className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                          done
                            ? "border-primary/40 bg-primary/5"
                            : "border-border/60 hover:border-primary/40"
                        }`}
                      >
                        {done ? (
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">{step.title}</span>
                          <span className="block text-xs text-muted-foreground">{step.detail}</span>
                          <span className="mt-1 block text-[11px] uppercase tracking-wide text-muted-foreground">
                            {step.kind} · {step.minutes} min
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>

        {/* Evidence panel */}
        <aside className="space-y-6">
          {r.evidence && r.evidence.length > 0 && (
            <EvidenceCard title="Evidence" items={r.evidence} />
          )}
          {diagnosed && r.ruledOut && r.ruledOut.length > 0 && (
            <EvidenceCard title="Ruled out" items={r.ruledOut} muted />
          )}
          {diagnosed && r.missingPrerequisites && r.missingPrerequisites.length > 0 && (
            <EvidenceCard title="Missing prerequisites" items={r.missingPrerequisites} />
          )}
          {diagnosed && r.prescription && r.prescription.length > 0 && (
            <EvidenceCard title="Learning prescription" items={r.prescription} />
          )}
          {diagnosed && r.prediction && r.prediction.length > 0 && (
            <EvidenceCard title="If left unfixed, expect trouble in" items={r.prediction} muted />
          )}
          {kase.tags.length > 0 && (
            <div className={`${glass} p-4`}>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Tags
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {kase.tags.map((t) => (
                  <Badge key={t} variant="secondary" className="rounded-full text-xs">
                    {t}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export function EvidenceCard({
  title,
  items,
  muted,
}: {
  title: string;
  items: string[];
  muted?: boolean;
}) {
  return (
    <div className={`${glass} p-4`}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
      <ul className="mt-2 space-y-2">
        {items.map((e, i) => (
          <li
            key={`${title}-${i}`}
            className={`rounded-lg border border-border/60 bg-background/60 p-2.5 text-xs leading-relaxed ${
              muted ? "text-muted-foreground" : ""
            }`}
          >
            {e}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CaseFiles({
  cases,
  activeId,
  onSelect,
  onDelete,
  loading,
}: {
  cases: DetectiveCase[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  loading: boolean;
}) {
  return (
    <section className={`${glass} p-5`} aria-labelledby="cases-h">
      <h2 id="cases-h" className="flex items-center gap-2 font-display text-lg font-semibold">
        <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" /> Detective notebook
      </h2>
      {loading ? (
        <p className="mt-3 text-sm text-muted-foreground">Opening the filing cabinet…</p>
      ) : cases.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No cases yet. Your first one is above.</p>
      ) : (
        <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
          {cases.map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                className={`min-w-0 flex-1 rounded-xl border p-3 text-left transition ${
                  activeId === c.id
                    ? "border-primary bg-primary/5"
                    : "border-border/60 hover:border-primary/40"
                }`}
              >
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="tabular-nums">{c.case_number}</span>
                  <span>·</span>
                  <span className="truncate">{c.subject}</span>
                  <span
                    className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide ${
                      c.status === "solved"
                        ? "bg-primary/15 text-primary"
                        : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    {c.status}
                  </span>
                </span>
                <span className="mt-1 block truncate text-sm font-medium">
                  {c.topic || c.question.slice(0, 60)}
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {c.root_cause || "Investigation in progress"}
                </span>
              </button>
              <Button
                size="sm"
                variant="ghost"
                className="rounded-full"
                aria-label={`Delete case ${c.case_number}`}
                onClick={() => onDelete(c.id)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MistakeTimeline({
  cases,
  onSelect,
}: {
  cases: DetectiveCase[];
  onSelect: (id: string) => void;
}) {
  const ordered = [...cases].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  return (
    <section className={`${glass} p-5`}>
      <h3 className="flex items-center gap-2 font-display text-base font-semibold">
        <History className="h-4 w-4 text-primary" aria-hidden="true" /> Mistake timeline
      </h3>
      <ol className="mt-4 border-l border-border/60 pl-4">
        {ordered.map((c) => (
          <li key={c.id} className="relative pb-4 last:pb-0">
            <span
              className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${
                c.status === "solved" ? "bg-primary" : "bg-muted-foreground/50"
              }`}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => onSelect(c.id)}
              className="text-left hover:underline"
            >
              <span className="block text-xs text-muted-foreground">
                {new Date(c.created_at).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}
              </span>
              <span className="block text-sm font-medium">{c.topic || c.subject}</span>
              <span className="block text-xs text-muted-foreground">
                {c.root_cause || "Investigating"}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function PatternPanel({
  stats,
  achievements,
}: {
  stats: Stats;
  achievements: Achievement[];
}) {
  const max = Math.max(1, ...stats.heatmap.map(([, n]) => n));
  return (
    <section className={`${glass} p-5`}>
      <h3 className="flex items-center gap-2 font-display text-base font-semibold">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" /> Patterns &amp; progress
      </h3>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="Cases" value={stats.total} />
        <Stat label="Solved" value={stats.solved} />
        <Stat label="Misconceptions" value={stats.misconceptions} />
      </div>

      {stats.topPatterns.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Repeat offenders
          </p>
          <ul className="mt-2 space-y-2">
            {stats.topPatterns.map(([name, n]) => (
              <li key={name}>
                <div className="flex items-center justify-between text-sm">
                  <span className="truncate">{name}</span>
                  <span className="tabular-nums text-muted-foreground">x{n}</span>
                </div>
                <Progress value={(n / Math.max(1, stats.total)) * 100} className="mt-1 h-1.5" />
              </li>
            ))}
          </ul>
        </div>
      )}

      {stats.heatmap.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Mistake heatmap
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {stats.heatmap.map(([tag, n]) => (
              <span
                key={tag}
                className="rounded-full border border-primary/30 px-2.5 py-1 text-xs"
                style={{
                  backgroundColor: `color-mix(in oklab, var(--primary) ${(n / max) * 45 + 6}%, transparent)`,
                }}
              >
                {tag} · {n}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {achievements.map((a) => {
          const unlocked = a.have >= a.need;
          return (
            <div
              key={a.name}
              className={`rounded-xl border p-3 ${
                unlocked ? "border-primary/40 bg-primary/5" : "border-border/60"
              }`}
            >
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Award
                  className={`h-3.5 w-3.5 ${unlocked ? "text-primary" : "text-muted-foreground"}`}
                  aria-hidden="true"
                />
                {a.name}
              </p>
              <p className="text-xs text-muted-foreground">{a.hint}</p>
              <Progress value={Math.min(100, (a.have / a.need) * 100)} className="mt-2 h-1" />
            </div>
          );
        })}
      </div>
    </section>
  );
}
