import { AppHeader } from "@/components/app-header";
import { BrandMark } from "@/components/brand-mark";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Upload,
  FileText,
  Loader2,
  ArrowLeft,
  Play,
  ClipboardList,
  Trophy,
  Target,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lightbulb,
  RefreshCw,
  Trash2,
  Printer,
  Download,
  Image as ImageIcon,
  BookOpen,
  History,
} from "lucide-react";
import { toast } from "sonner";
import {
  generateExam,
  listExams,
  getExam,
  deleteExam,
  evaluateExam,
  listAttempts,
  type SavedExam,
  type SavedAttempt,
} from "@/lib/exam.functions";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { fileToDataUrl } from "@/lib/file-to-data-url";
import {
  Header,
  ProgressOverview,
  QuizCard,
  RecentAttempts,
  ResultsCard,
  SetupCard,
  SubmitCard,
} from "@/components/exam/exam-sections";
import { readAiStream, type AiStream, type ProgressPreview } from "@/lib/ai-stream";
import { AiProgress } from "@/components/ai-progress";

export const Route = createFileRoute("/exam")({
  component: ExamPage,
  head: () => ({
    meta: [
      { title: "AI Exam Mode — Pratikriya" },
      {
        name: "description",
        content:
          "Upload notes or a PDF, get an AI-generated quiz, and receive graded feedback with analytics on what to revise.",
      },
      { property: "og:title", content: "AI Exam Mode — Pratikriya" },
      {
        property: "og:description",
        content:
          "Generate quizzes from your own PDFs and notes. Get scored, analyzed, and coached on weak topics.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://pratikriya.lovable.app/exam" },
    ],
    links: [{ rel: "canonical", href: "https://pratikriya.lovable.app/exam" }],
  }),
});

type Stage = "setup" | "quiz" | "submit" | "results";

function ExamPage() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const generateFn = useServerFn(generateExam);
  const listFn = useServerFn(listExams);
  const getFn = useServerFn(getExam);
  const deleteFn = useServerFn(deleteExam);
  const evaluateFn = useServerFn(evaluateExam);
  const attemptsFn = useServerFn(listAttempts);

  const [stage, setStage] = useState<Stage>("setup");
  const [activeExam, setActiveExam] = useState<SavedExam | null>(null);
  const [attempt, setAttempt] = useState<SavedAttempt | null>(null);
  // Live progress of the quiz or grading being written right now.
  const [live, setLive] = useState<{ waiting: string; preview: ProgressPreview | null } | null>(
    null,
  );

  async function streamed<R>(
    waiting: string,
    start: () => Promise<AiStream<ProgressPreview, R>>,
  ): Promise<R> {
    setLive({ waiting, preview: null });
    try {
      return await readAiStream(await start(), (preview) => setLive({ waiting, preview }));
    } finally {
      setLive(null);
    }
  }

  const examsQuery = useQuery({
    queryKey: ["exams"],
    queryFn: () => listFn(),
    enabled: isAuthenticated,
  });
  const attemptsQuery = useQuery({
    queryKey: ["exam-attempts"],
    queryFn: () => attemptsFn(),
    enabled: isAuthenticated,
  });

  const openExam = async (id: string) => {
    try {
      const ex = await getFn({ data: { id } });
      setActiveExam(ex);
      setAttempt(null);
      setStage("quiz");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't open exam.");
    }
  };

  const removeExam = async (id: string) => {
    try {
      await deleteFn({ data: { id } });
      toast.success("Exam removed");
      queryClient.invalidateQueries({ queryKey: ["exams"] });
      queryClient.invalidateQueries({ queryKey: ["exam-attempts"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed.");
    }
  };

  if (!authLoading && !isAuthenticated) {
    return (
      <div className="min-h-dvh bg-background text-foreground">
        <Header />
        <main className="mx-auto max-w-3xl px-6 py-16 text-center">
          <h1 className="font-display text-3xl font-semibold">Sign in to use AI Exam Mode</h1>
          <p className="mt-3 text-muted-foreground">
            Your quizzes, scores, and progress live in your personal space.
          </p>
          <Button className="mt-6 rounded-full" onClick={() => navigate({ to: "/auth" })}>
            Sign in to continue
          </Button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background font-sans text-foreground">
      <Header />
      <main className="mx-auto max-w-6xl px-6 pb-24">
        <section className="pt-2">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
                <ClipboardList className="h-3.5 w-3.5" /> AI Exam Mode
              </span>
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
                Turn any document into a personalized exam.
              </h1>
              <p className="mt-2 max-w-2xl text-muted-foreground">
                Upload a PDF or notes, pick difficulty and question count, and Pratikriya writes
                questions grounded in your source. Answer offline, upload your work, and get scored
                with strengths, mistakes, and topics to revise.
              </p>
            </div>
          </div>
        </section>

        <ProgressOverview attempts={attemptsQuery.data ?? []} />

        <div className="mt-8 grid gap-8 lg:grid-cols-[1.15fr_1fr]">
          <div>
            {live && <AiProgress className="mb-6" preview={live.preview} waiting={live.waiting} />}
            {stage === "setup" && (
              <SetupCard
                onGenerate={async (input) => {
                  const ex = await streamed("Reading your material…", () =>
                    generateFn({ data: input }),
                  );
                  queryClient.invalidateQueries({ queryKey: ["exams"] });
                  setActiveExam(ex);
                  setStage("quiz");
                }}
              />
            )}
            {stage === "quiz" && activeExam && (
              <QuizCard
                exam={activeExam}
                onSubmitStart={() => setStage("submit")}
                onBack={() => setStage("setup")}
              />
            )}
            {stage === "submit" && activeExam && (
              <SubmitCard
                exam={activeExam}
                onBack={() => setStage("quiz")}
                onEvaluate={async (input) => {
                  const res = await streamed("Reading your answers…", () =>
                    evaluateFn({ data: { examId: activeExam.id, ...input } }),
                  );
                  setAttempt(res);
                  setStage("results");
                  queryClient.invalidateQueries({ queryKey: ["exam-attempts"] });
                }}
              />
            )}
            {stage === "results" && activeExam && attempt && (
              <ResultsCard
                exam={activeExam}
                attempt={attempt}
                onNewFromWeak={async () => {
                  const weak = [...attempt.revise_topics, ...attempt.missing_concepts].slice(0, 6);
                  toast.info("Building a focused quiz on your weak topics…");
                  try {
                    const ex = await streamed("Writing a quiz on your weak topics…", () =>
                      generateFn({
                        data: {
                          sourceText: `Focus a new practice quiz on these weak areas from a prior exam titled "${activeExam.title}":\n- ${weak.join("\n- ")}\n\nUse general knowledge to write clean questions on these specific topics.`,
                          sourceName: `Practice: ${activeExam.title}`,
                          difficulty: "medium",
                          count: Math.min(activeExam.question_count, 8),
                          focusTopics: weak,
                        },
                      }),
                    );
                    queryClient.invalidateQueries({ queryKey: ["exams"] });
                    setActiveExam(ex);
                    setAttempt(null);
                    setStage("quiz");
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Couldn't build a new quiz.");
                  }
                }}
                onRetake={() => setStage("submit")}
                onNew={() => {
                  setActiveExam(null);
                  setAttempt(null);
                  setStage("setup");
                }}
              />
            )}
          </div>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                  <BookOpen className="h-4 w-4 text-primary" /> Your exams
                </h2>
                {stage !== "setup" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="rounded-full"
                    onClick={() => setStage("setup")}
                  >
                    New exam
                  </Button>
                )}
              </div>
              {examsQuery.isLoading ? (
                <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
              ) : (examsQuery.data ?? []).length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  No exams yet. Generate your first quiz from a source document.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {(examsQuery.data ?? []).map((ex) => (
                    <li
                      key={ex.id}
                      className="group flex items-start justify-between gap-2 rounded-xl border border-border/60 bg-background px-3 py-2 text-sm"
                    >
                      <button className="min-w-0 flex-1 text-left" onClick={() => openExam(ex.id)}>
                        <p className="truncate font-medium">{ex.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {ex.question_count} questions · {ex.difficulty}
                        </p>
                      </button>
                      <button
                        onClick={() => removeExam(ex.id)}
                        aria-label="Delete exam"
                        className="rounded-md p-1.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <RecentAttempts
              attempts={attemptsQuery.data ?? []}
              exams={examsQuery.data ?? []}
              onOpen={openExam}
            />
          </aside>
        </div>
      </main>
    </div>
  );
}
