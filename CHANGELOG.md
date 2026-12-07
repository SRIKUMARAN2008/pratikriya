# Changelog

All notable changes to Pratikriya AI are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Teach, Detective, Exam and Notes now stream too. Their AI server functions
  return a `RawStream` of progress (`src/lib/ai-stream.server.ts`), read in the
  browser by `readAiStream`:
  - Teach: your message appears at once and the student's reply types into its
    bubble; the session report shows its score and letter as they are written.
  - Detective: opening a case shows clues, suspects and probes as they are
    found; the verdict shows the prime suspect and explanation as it forms.
  - Exam: quiz writing shows each question as it is written (n of N); grading
    shows marks and feedback question by question.
  - Notes: building a pack shows real progress (topics, sections, flashcards,
    MCQs) instead of a timed step list; "Ask my notes" and "Explain like I'm
    10" stream their answers.
- `getStreamingModel("smart")` tries `AI_MODEL_SMART` first for streamed calls
  and falls back to the default model if the provider refuses it.
- Ask answers now stream: `POST /api/ask` sends the answer as it is written
  (newline-delimited JSON), so the summary and explanation appear within a
  second or two instead of after the whole answer. Older deploys without the
  endpoint fall back to the plain server function automatically.
- Photos are scaled down (longest side 2000 px) and re-encoded as JPEG in the
  browser before upload on Ask, Exam, Notes and Teach, so they upload faster.
- Tests for the streaming endpoint, its wire format, the Ask prompt builder and
  image sizing (42 tests in all).

### Fixed

- When the main AI provider rejects its key (invalid, revoked or out of
  credit), requests now go to the next configured provider instead of failing.
- `npm run lint` finished only after several minutes because it scanned build
  output (`.wrangler`, `.tanstack`, `.vercel`); it now finishes cleanly with
  no warnings.
- Replaced the deprecated `createServerFn().inputValidator()` with
  `validator()`, removing the dev-server deprecation warnings.

### Changed

- The Ask, Exam, Detective and Teach pages are split into components under
  `src/components/{ask,exam,detective,teach}`; each route file is now under
  900 lines.
- Dropped `framer-motion`; Teach uses `motion/react` like the rest of the app.

- CI pipeline (`.github/workflows/build.yml`) now runs lint, typecheck, tests
  with coverage, and production build on every push and PR.
- Vitest + `@vitest/coverage-v8` for measurable coverage over pure library
  helpers; existing `node:test` suite migrated to Vitest.
- Multi-stage `Dockerfile`, `docker-compose.yml`, and `.dockerignore` for
  self-hosted deployment.
- Weekly Lighthouse CI workflow (`.github/workflows/lighthouse.yml`) that
  audits the real production deployment and honestly skips (rather than
  fabricates) results when the site is unreachable.
- `docs/API.md` — server-function reference.
- Husky + lint-staged pre-commit hook.
- `public/.well-known/security.txt` (RFC 9116) linked from `docs/SECURITY.md`.
- Issue-template `config.yml` with security/docs/discussion links.
- README demo-video placeholder section.

### Changed

- `package.json` now carries a real `version` field (`1.0.0`) and a
  `pratikriya` name.
- `.gitignore` strengthened (coverage, lighthouse, Docker volumes,
  additional env variants).
- `.env` untracked from the working tree (was previously committed —
  see release notes about the historical exposure and key rotation).

### Security

- Documented that the previously-committed `.env` contained only Supabase
  public (anon / URL / project-id) values, not the service-role key or
  the AI-gateway key. Untracked going forward.

## [1.0.0] - 2026-08-22

### Added

- **AI Tutor** — Ask questions in natural language with step-by-step explanations, diagrams, and key takeaways
- **AI Notes Intelligence** — Transform PDFs, documents, and handwritten notes into 8-resource study packs (summaries, flashcards, MCQs, mindmaps, formula sheets, revision plans)
- **Exam Mode with OCR Grading** — Generate source-grounded exams by difficulty; grade handwritten or typed answers with AI
- **AI Detective** — Investigate mistake root causes with suspect hypotheses, diagnostic probes, and concept dependency trees
- **Reverse Teacher Mode** — Learn by teaching 5 AI student personalities (Curious, Skeptical, Exam-focused, Fast, Novice)
- **Learning Profile & Analytics** — Unified dashboard tracking XP, level, topic competency matrix, and recurring misconceptions
- **Offline-first PWA** — Full functionality without internet; sync when reconnected
- **Production-grade backend** — Supabase PostgreSQL with row-level security, typed server functions, Zod validation
- **Comprehensive documentation** — Architecture, deployment, contributing, and security guides included

### Tech Stack

- **Frontend:** React 19, TanStack Start (SSR), TanStack Router & Query, Tailwind CSS 4, Radix/shadcn UI, Framer Motion
- **AI:** Google Gemini 3 Flash, OpenAI TTS, Vercel AI SDK with structured outputs
- **Backend:** Supabase PostgreSQL, Row-Level Security, Supabase Auth (Email + Google OAuth)
- **Offline:** PWA with Workbox, IndexedDB, Service Workers
- **Quality:** TypeScript strict mode, ESLint 9, Prettier, Vitest

### Security

- Row-level security on all database tables
- Auth middleware on server functions
- No secrets exposed in browser bundle
- OWASP compliance

---

## Future Roadmap

- [ ] Collaborative peer teaching (multiplayer Reverse Teacher)
- [ ] Voice-to-voice streaming (duplex audio with AI)
- [ ] Native mobile apps (iOS/Android via Capacitor)
- [ ] Classroom dashboard for educators
- [ ] Advanced spaced-repetition system
- [ ] Multilingual support

---

**Built with 💚 for students who deserve instant, judgment-free feedback.**
