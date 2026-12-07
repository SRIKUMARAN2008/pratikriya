import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Sparkles,
  Loader2,
  Plus,
  BookOpen,
  Lightbulb,
  MessageCircleQuestion,
  Volume2,
  Pause,
  ThumbsUp,
  ThumbsDown,
  HelpCircle,
  Link2,
  Video,
  FileText,
  GraduationCap,
  BookMarked,
} from "lucide-react";
import { deepenAnswer, type DoubtAnswer } from "@/lib/ask.functions";
import { speakSummary } from "@/lib/tts.functions";
import { speakInBrowser, stopBrowserSpeech } from "@/lib/browser-speech";
import { Button } from "@/components/ui/button";
import { MermaidDiagram } from "@/components/mermaid-diagram";
import { toast } from "sonner";

function safeHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

function ResourceIcon({ type }: { type: "article" | "video" | "lesson" | "reference" }) {
  const cls = "h-4 w-4";
  if (type === "video") return <Video className={cls} aria-hidden="true" />;
  if (type === "lesson") return <GraduationCap className={cls} aria-hidden="true" />;
  if (type === "reference") return <BookOpen className={cls} aria-hidden="true" />;
  return <FileText className={cls} aria-hidden="true" />;
}

export function AnswerCard({
  answer,
  question,
  onAskNew,
}: {
  answer: DoubtAnswer;
  question: string;
  onAskNew: () => void;
}) {
  const speakFn = useServerFn(speakSummary);
  const deepenFn = useServerFn(deepenAnswer);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [feedback, setFeedback] = useState<"up" | "down" | null>(null);
  const [showDeepen, setShowDeepen] = useState(false);
  const [clarification, setClarification] = useState("");
  const [deeperMd, setDeeperMd] = useState<string | null>(null);
  const [deepenLoading, setDeepenLoading] = useState(false);

  useEffect(() => {
    setAudioUrl(null);
    setPlaying(false);
    stopBrowserSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setFeedback(null);
    setShowDeepen(false);
    setClarification("");
    setDeeperMd(null);
    setDeepenLoading(false);
  }, [answer]);

  const handleFeedback = (value: "up" | "down") => {
    setFeedback(value);
    if (value === "up") {
      toast.success("Glad it helped!");
    } else {
      toast("Thanks — try asking for a deeper explanation below.");
      setShowDeepen(true);
    }
  };

  const handleDeepen = async () => {
    const c = clarification.trim();
    if (!c) {
      toast.error("Tell Pratikriya what to clarify.");
      return;
    }
    try {
      setDeepenLoading(true);
      const { markdown } = await deepenFn({
        data: {
          question: question || "(no original question)",
          previousSummary: answer.summary,
          previousExplanation: answer.explanation,
          clarification: c,
        },
      });
      setDeeperMd(markdown);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't fetch a deeper explanation.");
    } finally {
      setDeepenLoading(false);
    }
  };

  const handleListen = async () => {
    if (playing) {
      audioRef.current?.pause();
      stopBrowserSpeech();
      setPlaying(false);
      return;
    }
    if (audioUrl && audioRef.current) {
      await audioRef.current.play();
      setPlaying(true);
      return;
    }
    const text = `${answer.summary} Here are the key things to remember. ${answer.keyTakeaways.join(". ")}.`;
    try {
      setLoadingAudio(true);
      const { audio, mime } = await speakFn({ data: { text } });
      const url = `data:${mime};base64,${audio}`;
      setAudioUrl(url);
      const el = new Audio(url);
      audioRef.current = el;
      el.onended = () => setPlaying(false);
      el.onpause = () => setPlaying(false);
      await el.play();
      setPlaying(true);
    } catch {
      // No server voice available (or it failed) — read it with the browser's own voice.
      if (speakInBrowser(text, () => setPlaying(false))) setPlaying(true);
      else toast.error("Couldn't play the summary on this device.");
    } finally {
      setLoadingAudio(false);
    }
  };

  return (
    <article className="animate-in fade-in slide-in-from-bottom-2 space-y-6 duration-500">
      {question && (
        <div className="rounded-2xl border border-border bg-secondary/40 px-5 py-4">
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            You asked
          </p>
          <p className="mt-1 text-sm text-foreground">{question}</p>
        </div>
      )}

      {/* AI assistant summary */}
      <div className="rounded-3xl border border-primary/20 bg-[image:var(--gradient-hero)] p-6 shadow-[var(--shadow-soft)] sm:p-7">
        <div className="flex items-start gap-4">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[image:var(--gradient-primary)] text-primary-foreground shadow-[var(--shadow-glow)]">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-widest text-primary">
              Pratikriya · your AI tutor
            </p>
            <p className="mt-1 font-display text-lg font-semibold leading-snug text-foreground sm:text-xl">
              {answer.summary}
            </p>
            <div className="mt-4">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleListen}
                disabled={loadingAudio}
                className="rounded-full"
              >
                {loadingAudio ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Preparing voice…
                  </>
                ) : playing ? (
                  <>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause summary
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    Listen to summary
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Full explanation */}
      <div className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
        <div className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          Step-by-step
        </div>
        <div className="prose prose-sm max-w-none text-foreground prose-headings:font-display prose-headings:font-semibold prose-p:leading-relaxed prose-strong:text-foreground prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:text-foreground sm:prose-base">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer.explanation}</ReactMarkdown>
        </div>
      </div>

      {/* Diagram */}
      {answer.diagram && (
        <div className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
          <div className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Visual explainer
          </div>
          <MermaidDiagram code={answer.diagram.mermaid} />
          {answer.diagram.caption && (
            <p className="mt-3 text-center text-sm text-muted-foreground">
              {answer.diagram.caption}
            </p>
          )}
        </div>
      )}

      {/* Key takeaways */}
      <div className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
        <div className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
          <Lightbulb className="h-4 w-4" aria-hidden="true" />
          Remember this
        </div>
        <ul className="space-y-3">
          {answer.keyTakeaways.map((t, i) => (
            <li
              key={i}
              className="flex items-start gap-3 text-sm leading-relaxed text-foreground sm:text-base"
            >
              <span
                aria-hidden="true"
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
              />
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Reflection */}
      <div className="rounded-3xl border border-accent/60 bg-accent/40 p-6">
        <div className="flex items-start gap-3">
          <MessageCircleQuestion
            className="mt-0.5 h-5 w-5 shrink-0 text-accent-foreground"
            aria-hidden="true"
          />
          <p className="text-sm leading-relaxed text-accent-foreground sm:text-base">
            <span className="font-semibold">Check yourself: </span>
            {answer.reflection}
          </p>
        </div>
      </div>

      {/* Related resources */}
      {answer.relatedResources && answer.relatedResources.length > 0 && (
        <div className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
          <div className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
            <BookMarked className="h-4 w-4" aria-hidden="true" />
            Related resources
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {answer.relatedResources.map((r, i) => (
              <li key={`${r.url}-${i}`}>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex h-full items-start gap-3 rounded-2xl border border-border bg-background p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[var(--shadow-soft)]"
                >
                  <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
                    <ResourceIcon type={r.type} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-primary">
                        {r.type}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {safeHostname(r.url)}
                      </span>
                    </span>
                    <span className="mt-1.5 block font-medium text-foreground group-hover:text-primary">
                      {r.title}
                    </span>
                    {r.description && (
                      <span className="mt-1 block text-sm text-muted-foreground">
                        {r.description}
                      </span>
                    )}
                  </span>
                  <Link2
                    className="mt-1 h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Feedback + deeper explanation */}
      <div className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-base font-semibold text-foreground">
              Was this answer helpful?
            </p>
            <p className="text-sm text-muted-foreground">
              Your feedback helps Pratikriya improve for you.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={feedback === "up" ? "default" : "secondary"}
              onClick={() => handleFeedback("up")}
              className="rounded-full"
              aria-pressed={feedback === "up"}
            >
              <ThumbsUp className="h-4 w-4" aria-hidden="true" />
              Helpful
            </Button>
            <Button
              type="button"
              size="sm"
              variant={feedback === "down" ? "default" : "secondary"}
              onClick={() => handleFeedback("down")}
              className="rounded-full"
              aria-pressed={feedback === "down"}
            >
              <ThumbsDown className="h-4 w-4" aria-hidden="true" />
              Not quite
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowDeepen((v) => !v)}
              className="rounded-full"
              aria-expanded={showDeepen}
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              Request deeper explanation
            </Button>
          </div>
        </div>

        {showDeepen && (
          <div className="mt-5 space-y-3 border-t border-border pt-5">
            <label
              htmlFor="clarify"
              className="block text-xs font-medium uppercase tracking-widest text-muted-foreground"
            >
              What would you like clarified?
            </label>
            <textarea
              id="clarify"
              value={clarification}
              onChange={(e) => setClarification(e.target.value)}
              rows={3}
              placeholder="e.g. Walk me through step 2 more slowly, or explain why we divide by 2 here."
              className="w-full rounded-2xl border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={handleDeepen}
                disabled={deepenLoading || !clarification.trim()}
                className="rounded-full"
              >
                {deepenLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Going deeper…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Get a deeper explanation
                  </>
                )}
              </Button>
            </div>

            {deeperMd && (
              <div className="mt-4 rounded-2xl border border-primary/20 bg-secondary/40 p-5">
                <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Deeper explanation
                </div>
                <div className="prose prose-sm max-w-none text-foreground prose-headings:font-display prose-headings:font-semibold prose-p:leading-relaxed prose-strong:text-foreground prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:text-foreground">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{deeperMd}</ReactMarkdown>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* CTA: new question */}
      <div className="flex flex-col items-center gap-3 pt-2 sm:flex-row sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Got another doubt? Start a fresh session — your last question won't get in the way.
        </p>
        <Button
          onClick={onAskNew}
          size="lg"
          className="w-full rounded-full shadow-[var(--shadow-glow)] sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Ask a new question
        </Button>
      </div>
    </article>
  );
}

/**
 * The answer while the model is still writing it: summary and explanation only.
 * Replaced by the full AnswerCard (diagram, links, Listen, Go deeper) once done.
 */
export function StreamingAnswer({ answer }: { answer: DoubtAnswer }) {
  return (
    <article aria-busy="true" className="space-y-6">
      <div className="rounded-3xl border border-primary/20 bg-[image:var(--gradient-hero)] p-6 shadow-[var(--shadow-soft)] sm:p-7">
        <div className="flex items-center gap-2 text-xs font-medium text-primary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Writing your answer…
        </div>
        {answer.summary && (
          <p className="mt-3 font-display text-lg font-semibold leading-snug text-foreground sm:text-xl">
            {answer.summary}
          </p>
        )}
      </div>
      {answer.explanation && (
        <div className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
          <div className="prose prose-sm max-w-none text-foreground prose-headings:font-display prose-headings:font-semibold prose-p:leading-relaxed prose-strong:text-foreground prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:text-foreground sm:prose-base">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer.explanation}</ReactMarkdown>
          </div>
        </div>
      )}
    </article>
  );
}
