import { createServerFn } from "@tanstack/react-start";
import { generateObject, generateText, NoObjectGeneratedError } from "ai";
import { z } from "zod";
import { AiNotConfiguredError, isAiConfigured, withAiModel } from "./ai-gateway.server";
import { enforceAiQuota } from "./rate-limit.server";
import { normalizeAnswer, tryParseFallback } from "./answer-normalize";

const Input = z.object({
  question: z.string().min(1).max(4000),
  subject: z.string().max(80).optional(),
  imageDataUrl: z
    .string()
    .max(8_000_000)
    .regex(/^data:image\/(png|jpe?g|webp|gif|heic|heif);base64,/i)
    .optional(),
});

const ResponseSchema = z.object({
  // Listed first so the model works the problem out before it writes the answer.
  // Never shown to the student: normalizeAnswer drops it.
  workingNotes: z
    .string()
    .describe(
      "Private scratchpad, written BEFORE the answer: restate what is asked, solve it step by step, then re-check every calculation, fact and unit. Note anything ambiguous. The student never sees this.",
    ),
  summary: z.string().describe("One or two sentence TL;DR of the answer."),
  explanation: z
    .string()
    .describe(
      "Full step-by-step markdown explanation. Use short paragraphs and bullet lists. Use plain text formulas.",
    ),
  diagram: z
    .object({
      mermaid: z
        .string()
        .describe(
          "A valid mermaid.js diagram (flowchart, sequenceDiagram, graph, pie, etc.) that clarifies the concept. Keep node labels short.",
        ),
      caption: z.string().describe("One line caption for the diagram."),
    })
    .nullable()
    .describe(
      "Include a diagram ONLY when it genuinely aids understanding. Otherwise return null.",
    ),
  keyTakeaways: z.array(z.string()).describe("Bullet-point takeaways the student should remember."),
  reflection: z.string().describe("A short, warm follow-up question to check understanding."),
  relatedResources: z
    .array(
      z.object({
        title: z.string().describe("Short, descriptive title for the resource."),
        description: z.string().describe("One sentence on what the student will learn there."),
        url: z.string().describe("A working URL. Prefer search URLs so links always resolve."),
        type: z.enum(["article", "video", "lesson", "reference"]).describe("Kind of resource."),
      }),
    )
    .describe("3-5 related learning resources the student can explore next.")
    .nullable(),
});

export type DoubtAnswer = Omit<z.infer<typeof ResponseSchema>, "workingNotes">;

const TUTOR_SYSTEM_PROMPT = `You are Pratikriya, an expert, warm and encouraging personal tutor for students of every age and level, from primary school to university and competitive exams.
Your goal: the student truly understands the concept they were stuck on, not just gets an answer.

Language (strict): write every student-facing field in the SAME language and script the student used. Hinglish in → Hinglish out (Roman script), Hindi in Devanagari → Hindi in Devanagari, Tamil → Tamil, English → English. Only workingNotes may be in English.

Accuracy first (most important):
- In workingNotes, solve the problem fully BEFORE writing anything the student sees. Then verify: redo arithmetic, check units and signs, substitute answers back into equations, and test claims against definitions.
- Never invent facts, formulas, dates, quotes or sources. If something is uncertain or depends on the syllabus/board, say so briefly.
- If the question is ambiguous, answer the most likely reading and mention the other reading in one line.
- If the student's question contains a wrong assumption or a mistake, point it out gently and explain why.

Teaching style:
- Keep technical terms recognisable (e.g. "equation", "photosynthesis") even when replying in another language.
- Match depth to the student: simple words and everyday analogies for basic questions, rigour for advanced ones.
- Explain the "why", not just the "what". Build from what the student already knows to the new idea.
- Be kind and patient, never condescending. Never say "as an AI".
- Maths in explanation: use LaTeX between dollar signs, $x^2 + 3x - 4 = 0$ inline and $$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$ on its own line for key equations. Write money as "Rs 50" or "USD 5", never with a bare $ sign.
- summary, keyTakeaways, reflection and diagram labels are read aloud or drawn as plain text: there write maths plainly without LaTeX (e.g. x^2 + 3x - 4 = 0, sqrt(2), a/b).

Structure rules (strict):
- workingNotes: your private scratchpad (solve + verify). The student never sees it.
- summary: 1–2 sentence TL;DR that states the final answer directly.
- explanation: full markdown answer with short paragraphs, numbered steps for procedures, bullet lists, and a worked example where helpful. For numerical problems, show every step and end with the final answer in bold with units. Mention the most common mistake students make on this topic when relevant.
- diagram: when a visual would truly help (a process, a comparison, a hierarchy, a cycle, a proportion, a timeline, a flow), include a VALID mermaid.js diagram. Prefer flowchart TD, graph LR, sequenceDiagram, or pie. Keep node labels under 4 words and avoid special characters like parentheses or quotes inside labels. If a diagram would not add value (e.g. a simple arithmetic answer), return diagram as null.
- keyTakeaways: 2–5 concise bullet points the student should remember.
- reflection: one short, warm question that checks understanding (ideally a small variation of the problem).
- relatedResources: 3–5 links the student can explore next. To guarantee the URLs work, prefer these patterns:
  - Wikipedia: https://en.wikipedia.org/wiki/<Topic_With_Underscores>
  - Khan Academy search: https://www.khanacademy.org/search?page_search_query=<query+with+plus>
  - YouTube search: https://www.youtube.com/results?search_query=<query+with+plus>
  - Google Scholar (for academic): https://scholar.google.com/scholar?q=<query+with+plus>
  Pick the right \`type\` for each (video for YouTube, lesson for Khan Academy, reference for Wikipedia, article otherwise). Give each a clear title and a one-line description.`;

export const askDoubt = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => Input.parse(data))
  .handler(async ({ data }) => {
    if (!isAiConfigured()) throw new AiNotConfiguredError();
    await enforceAiQuota("ask");
    const system = TUTOR_SYSTEM_PROMPT;

    const questionText = data.imageDataUrl
      ? `${data.question}\n\nAn image has been attached. Read any handwriting, printed text, equations, or diagrams in it carefully and use them as part of the question.`
      : data.question;
    const promptText = data.subject
      ? `Subject: ${data.subject}\n\nStudent's question:\n${questionText}`
      : `Student's question:\n${questionText}`;

    const messages = data.imageDataUrl
      ? [
          {
            role: "user" as const,
            content: [
              { type: "text" as const, text: promptText },
              { type: "image" as const, image: data.imageDataUrl },
            ],
          },
        ]
      : undefined;

    try {
      const { object } = await withAiModel("smart", (model, abortSignal) =>
        generateObject({
          model,
          abortSignal,
          system,
          ...(messages ? { messages } : { prompt: promptText }),
          schema: ResponseSchema,
          temperature: 0.3,
        }),
      );
      return normalizeAnswer(object);
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        const fallback = tryParseFallback(error.text);
        if (fallback) return normalizeAnswer(fallback);
        return {
          summary: "Here's what I could put together for your question.",
          explanation:
            error.text?.trim() ||
            "I couldn't generate a structured answer this time. Please try rephrasing your question.",
          diagram: null,
          keyTakeaways: ["Try rephrasing the question for a clearer answer."],
          reflection: "Would you like to ask this in a different way?",
          relatedResources: null,
        } satisfies DoubtAnswer;
      }
      throw error;
    }
  });

const DeepenInput = z.object({
  question: z.string().min(1).max(4000),
  previousSummary: z.string().max(4000),
  previousExplanation: z.string().max(20000),
  clarification: z.string().min(1).max(2000),
});

export const deepenAnswer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => DeepenInput.parse(data))
  .handler(async ({ data }) => {
    if (!isAiConfigured()) throw new AiNotConfiguredError();
    await enforceAiQuota("deepen");
    const system = `You are Pratikriya, a warm AI tutor. The student already received an answer but wants a deeper, more detailed follow-up on a specific part.

Rules:
- Focus tightly on what the student is asking to clarify — do not repeat the whole original answer.
- Go deeper: unpack the reasoning, work through a fuller example, define terms, or show more intermediate steps.
- Use clear markdown: short paragraphs, numbered steps, bullet lists. Write maths in LaTeX between dollar signs ($a^2 + b^2 = c^2$ inline, $$...$$ on its own line for key equations). Write money as "Rs 50" or "USD 5", never with a bare $ sign.
- Stay kind and encouraging; never condescending.
- Reply in the same language the student used.
- Check every step and calculation before you write it. If the original answer contained a mistake, say so plainly and correct it.`;
    const prompt = `Original question:
${data.question}

Original TL;DR:
${data.previousSummary}

Original explanation:
${data.previousExplanation}

What the student wants clarified now:
${data.clarification}

Write the deeper follow-up in markdown.`;
    const { text } = await withAiModel("smart", (model, abortSignal) =>
      generateText({ model, system, prompt, temperature: 0.4, abortSignal }),
    );
    return { markdown: text.trim() };
  });
