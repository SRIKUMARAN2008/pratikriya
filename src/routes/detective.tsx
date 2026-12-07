import { AppHeader } from "@/components/app-header";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Search,
  Fingerprint,
  FileSearch,
  Loader2,
  Trash2,
  CheckCircle2,
  Circle,
  AlertTriangle,
  Sparkles,
  Award,
  Timer,
  Route as RouteIcon,
  ClipboardList,
  Lightbulb,
  History,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/use-auth";
import { MermaidDiagram } from "@/components/mermaid-diagram";
import { SUBJECTS } from "@/lib/detective-misconceptions";
import {
  openCase,
  concludeCase,
  listCases,
  updateRepairProgress,
  deleteCase,
  type DetectiveCase,
} from "@/lib/detective.functions";
import {
  CaseFiles,
  EmptyBoard,
  InvestigationBoard,
  MistakeTimeline,
  PatternPanel,
} from "@/components/detective/detective-sections";
import { confidenceVerdict, glass } from "@/components/detective/detective-utils";
import { readAiStream, type ProgressPreview } from "@/lib/ai-stream";
import { AiProgress } from "@/components/ai-progress";

export const Route = createFileRoute("/detective")({
  component: DetectivePage,
  head: () => ({
    meta: [
      { title: "AI Detective — Investigate Why You Got It Wrong" },
      {
        name: "description",
        content:
          "AI Detective investigates every wrong answer like a mystery: evidence, suspects, root cause, missing prerequisites and a personal repair path.",
      },
      { property: "og:title", content: "AI Detective — Pratikriya" },
      {
        property: "og:description",
        content:
          "Every mistake is a clue. Find the root cause of your errors and repair the concept for good.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://pratikriya.lovable.app/detective" },
    ],
    links: [{ rel: "canonical", href: "https://pratikriya.lovable.app/detective" }],
  }),
});

function DetectivePage() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const qc = useQueryClient();

  const fetchCases = useServerFn(listCases);
  const runOpen = useServerFn(openCase);
  const runConclude = useServerFn(concludeCase);
  const runProgress = useServerFn(updateRepairProgress);
  const runDelete = useServerFn(deleteCase);

  const casesQuery = useQuery({
    queryKey: ["detective-cases"],
    queryFn: () => fetchCases(),
    enabled: isAuthenticated,
  });
  const cases = useMemo(() => casesQuery.data ?? [], [casesQuery.data]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const activeCase = useMemo(() => cases.find((c) => c.id === activeId) ?? null, [cases, activeId]);

  // intake state
  const [subject, setSubject] = useState("Electronics");
  const [question, setQuestion] = useState("");
  const [studentAnswer, setStudentAnswer] = useState("");
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [confidence, setConfidence] = useState(60);
  const startedAt = useRef<number | null>(null);
  const [probeAnswers, setProbeAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    setProbeAnswers({});
  }, [activeId]);

  // Live progress while the detective is writing.
  const [openPreview, setOpenPreview] = useState<ProgressPreview | null>(null);
  const [verdictPreview, setVerdictPreview] = useState<ProgressPreview | null>(null);

  const openMutation = useMutation({
    mutationFn: async () => {
      const stream = await runOpen({
        data: {
          question: question.trim(),
          studentAnswer: studentAnswer.trim(),
          correctAnswer: correctAnswer.trim(),
          subject,
          confidence,
          timeTakenSeconds: startedAt.current
            ? Math.min(86_400, Math.round((Date.now() - startedAt.current) / 1000))
            : 0,
        },
      });
      return readAiStream(stream, setOpenPreview);
    },
    onSettled: () => setOpenPreview(null),
    onSuccess: (row: DetectiveCase) => {
      qc.setQueryData<DetectiveCase[]>(["detective-cases"], (old) => [row, ...(old ?? [])]);
      setActiveId(row.id);
      setQuestion("");
      setStudentAnswer("");
      setCorrectAnswer("");
      startedAt.current = null;
      toast.success(`Case ${row.case_number} opened`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const concludeMutation = useMutation({
    mutationFn: async (id: string) => {
      const stream = await runConclude({
        data: {
          caseId: id,
          probeAnswers: Object.entries(probeAnswers).map(([pid, answer]) => ({ id: pid, answer })),
        },
      });
      return readAiStream(stream, setVerdictPreview);
    },
    onSettled: () => setVerdictPreview(null),
    onSuccess: (row: DetectiveCase) => {
      qc.setQueryData<DetectiveCase[]>(["detective-cases"], (old) =>
        (old ?? []).map((c) => (c.id === row.id ? row : c)),
      );
      toast.success("Root cause found");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const progressMutation = useMutation({
    mutationFn: (v: { caseId: string; completedSteps: number; totalSteps: number }) =>
      runProgress({ data: v }),
    onSuccess: (row: DetectiveCase) => {
      qc.setQueryData<DetectiveCase[]>(["detective-cases"], (old) =>
        (old ?? []).map((c) => (c.id === row.id ? row : c)),
      );
      if (row.status === "solved") toast.success("Case closed — concept repaired 🎉");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => runDelete({ data: { caseId: id } }),
    onSuccess: (_r, id) => {
      qc.setQueryData<DetectiveCase[]>(["detective-cases"], (old) =>
        (old ?? []).filter((c) => c.id !== id),
      );
      if (activeId === id) setActiveId(null);
    },
  });

  const stats = useMemo(() => {
    const solved = cases.filter((c) => c.status === "solved").length;
    const misconceptions = new Set(
      cases.map((c) => c.misconception).filter((m) => m && m.length > 0),
    ).size;
    const patterns = new Map<string, number>();
    for (const c of cases) {
      if (!c.root_cause) continue;
      const k = c.root_cause.split(/[.—-]/)[0].trim().slice(0, 60);
      patterns.set(k, (patterns.get(k) ?? 0) + 1);
    }
    const topPatterns = [...patterns.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const tagCounts = new Map<string, number>();
    for (const c of cases) for (const t of c.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    const heatmap = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
    return { total: cases.length, solved, misconceptions, topPatterns, heatmap };
  }, [cases]);

  const achievements = [
    { name: "Detective Rookie", need: 10, have: stats.total, hint: "Open 10 cases" },
    {
      name: "Concept Hunter",
      need: 50,
      have: stats.misconceptions,
      hint: "Find 50 misconceptions",
    },
    { name: "Master Detective", need: 500, have: stats.solved, hint: "Repair 500 mistakes" },
    {
      name: "Perfect Investigation",
      need: 1,
      have: stats.solved,
      hint: "Fully repair one concept",
    },
  ];

  const canOpen = question.trim().length > 3 && studentAnswer.trim().length > 0;

  return (
    <div className="min-h-dvh bg-background font-sans text-foreground">
      <AppHeader current="AI Detective" />

      <main className="mx-auto w-full max-w-7xl px-4 pb-24 sm:px-6 lg:px-8">
        <section className="mb-8 max-w-2xl">
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            Every mistake is a clue.
          </h1>
          <p className="mt-3 text-muted-foreground">
            Most tutors tell you the right answer. The AI Detective investigates <em>why</em> you
            got it wrong — collecting evidence, questioning suspects, naming the root cause and
            prescribing a repair path so the mistake never returns.
          </p>
        </section>

        {!authLoading && !isAuthenticated && (
          <div className={`${glass} mb-8 flex flex-wrap items-center gap-3 p-5`}>
            <AlertTriangle className="h-4 w-4 text-primary" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              Sign in to open case files and keep your detective notebook.
            </p>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/auth">Sign in</Link>
            </Button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          {/* LEFT — the question / intake */}
          <div className="space-y-6">
            <section className={`${glass} p-5`} aria-labelledby="intake-h">
              <h2
                id="intake-h"
                className="flex items-center gap-2 font-display text-lg font-semibold"
              >
                <Search className="h-4 w-4 text-primary" aria-hidden="true" /> Report a mistake
              </h2>

              <label
                className="mt-4 block text-xs font-medium text-muted-foreground"
                htmlFor="det-subject"
              >
                Subject
              </label>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {[...SUBJECTS, "General"].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSubject(s)}
                    className={`rounded-full border px-2.5 py-1 text-xs transition ${
                      subject === s
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <input id="det-subject" type="hidden" value={subject} readOnly />

              <label
                className="mt-4 block text-xs font-medium text-muted-foreground"
                htmlFor="det-q"
              >
                The question
              </label>
              <Textarea
                id="det-q"
                value={question}
                onFocus={() => {
                  if (!startedAt.current) startedAt.current = Date.now();
                }}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. At what gate voltage does drain current begin to flow in an n-channel MOSFET?"
                className="mt-1 min-h-24 rounded-xl"
              />

              <label
                className="mt-3 block text-xs font-medium text-muted-foreground"
                htmlFor="det-a"
              >
                What you answered
              </label>
              <Textarea
                id="det-a"
                value={studentAnswer}
                onChange={(e) => setStudentAnswer(e.target.value)}
                placeholder="Write exactly what you thought — wrong working included. That's the evidence."
                className="mt-1 min-h-20 rounded-xl"
              />

              <label
                className="mt-3 block text-xs font-medium text-muted-foreground"
                htmlFor="det-c"
              >
                Correct answer (optional)
              </label>
              <Input
                id="det-c"
                value={correctAnswer}
                onChange={(e) => setCorrectAnswer(e.target.value)}
                placeholder="If you know it"
                className="mt-1 rounded-xl"
              />

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-muted-foreground">How confident were you?</span>
                  <span className="tabular-nums text-foreground">{confidence}%</span>
                </div>
                <Slider
                  value={[confidence]}
                  onValueChange={(v) => setConfidence(v[0] ?? 50)}
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Confidence"
                  className="mt-3"
                />
                <p className={`mt-2 text-xs ${confidenceVerdict(confidence).tone}`}>
                  {confidenceVerdict(confidence).label}
                </p>
              </div>

              <Button
                className="mt-4 w-full rounded-full"
                disabled={!canOpen || !isAuthenticated || openMutation.isPending}
                onClick={() => openMutation.mutate()}
              >
                {openMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Investigating…
                  </>
                ) : (
                  <>
                    <Fingerprint className="h-4 w-4" aria-hidden="true" /> Open investigation
                  </>
                )}
              </Button>
            </section>

            <CaseFiles
              cases={cases}
              activeId={activeId}
              onSelect={setActiveId}
              onDelete={(id) => deleteMutation.mutate(id)}
              loading={casesQuery.isLoading}
            />
          </div>

          {/* CENTER/RIGHT — investigation board */}
          <div className="space-y-6">
            {openMutation.isPending && (
              <AiProgress preview={openPreview} waiting="Opening the case file…" />
            )}
            {concludeMutation.isPending && (
              <AiProgress
                preview={verdictPreview}
                waiting="The detective is reviewing your answers…"
              />
            )}
            {!activeCase ? (
              <EmptyBoard stats={stats} achievements={achievements} />
            ) : (
              <InvestigationBoard
                kase={activeCase}
                probeAnswers={probeAnswers}
                setProbeAnswers={setProbeAnswers}
                concluding={concludeMutation.isPending}
                onConclude={() => concludeMutation.mutate(activeCase.id)}
                onToggleStep={(index) => {
                  const total = activeCase.repair_path.length;
                  const next =
                    index + 1 === activeCase.completed_steps ? index : Math.min(total, index + 1);
                  progressMutation.mutate({
                    caseId: activeCase.id,
                    completedSteps: next,
                    totalSteps: total,
                  });
                }}
              />
            )}

            {cases.length > 0 && (
              <>
                <MistakeTimeline cases={cases} onSelect={setActiveId} />
                <PatternPanel stats={stats} achievements={achievements} />
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
