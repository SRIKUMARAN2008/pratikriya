import { AppHeader } from "@/components/app-header";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  Brain,
  GraduationCap,
  Loader2,
  Mic,
  MicOff,
  NotebookPen,
  Send,
  Sparkles,
  Volume2,
  ImagePlus,
  Trophy,
  Timer,
  FlaskConical,
  MessageCircleQuestion,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/hooks/use-auth";
import { Whiteboard } from "@/components/teach/whiteboard";
import { speakSummary } from "@/lib/tts.functions";
import { speakInBrowser, stopBrowserSpeech } from "@/lib/browser-speech";
import {
  PERSONALITIES,
  deleteTeachSession,
  endTeachSession,
  getTeachSession,
  listTeachSessions,
  sendTeachTurn,
  startTeachSession,
  type PersonalityKey,
  type TeachMessage,
  type TeachSession,
} from "@/lib/teach.functions";
import { fileToDataUrl } from "@/lib/file-to-data-url";
import { SessionView, SignedOut, Welcome } from "@/components/teach/teach-sections";

export const Route = createFileRoute("/teach")({
  component: TeachPage,
  head: () => ({
    meta: [
      { title: "Reverse Teacher Mode — Teach your AI student | Pratikriya" },
      {
        name: "description",
        content:
          "Become the teacher. Your AI student asks questions, makes mistakes and learns from you — the deepest way to master any concept.",
      },
      { property: "og:title", content: "Reverse Teacher Mode — Pratikriya" },
      {
        property: "og:description",
        content:
          "Teach an AI student that asks real questions, holds misconceptions and gets smarter as you explain.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function TeachPage() {
  const { isAuthenticated, loading } = useAuth();
  const [activeId, setActiveId] = useState<string | null>(null);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-70"
        style={{
          background:
            "radial-gradient(60rem 40rem at 15% -10%, rgba(56,189,248,.16), transparent 60%), radial-gradient(50rem 35rem at 100% 0%, rgba(167,139,250,.16), transparent 60%)",
        }}
      />
      <div className="relative mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <AppHeader current="Reverse Teacher" />
        <div className="mb-8" />

        <main>
          {loading ? (
            <div className="grid place-items-center py-24 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : !isAuthenticated ? (
            <SignedOut />
          ) : activeId ? (
            <SessionView sessionId={activeId} onExit={() => setActiveId(null)} />
          ) : (
            <Welcome onStarted={setActiveId} />
          )}
        </main>
      </div>
    </div>
  );
}
