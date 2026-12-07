import { createServerFn } from "@tanstack/react-start";
import { generateObject, generateText, NoObjectGeneratedError } from "ai";
import { z } from "zod";
import { AiNotConfiguredError, isAiConfigured, withAiModel } from "./ai-gateway.server";
import { enforceAiQuota } from "./rate-limit.server";
import { normalizeAnswer, tryParseFallback } from "./answer-normalize";
import {
  AskInput,
  AskResponseSchema,
  buildAskPrompt,
  unstructuredAnswer,
  type DoubtAnswer,
} from "./ask-prompt";

export type { DoubtAnswer };

export const askDoubt = createServerFn({ method: "POST" })
  .validator((data: unknown) => AskInput.parse(data))
  .handler(async ({ data }) => {
    if (!isAiConfigured()) throw new AiNotConfiguredError();
    await enforceAiQuota("ask");
    const { system, input } = buildAskPrompt(data);

    try {
      const { object } = await withAiModel("smart", (model, abortSignal) =>
        generateObject({
          model,
          abortSignal,
          system,
          ...input,
          schema: AskResponseSchema,
          temperature: 0.3,
        }),
      );
      return normalizeAnswer(object);
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        const fallback = tryParseFallback(error.text);
        if (fallback) return normalizeAnswer(fallback);
        return unstructuredAnswer(error.text);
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
  .validator((data: unknown) => DeepenInput.parse(data))
  .handler(async ({ data }) => {
    if (!isAiConfigured()) throw new AiNotConfiguredError();
    await enforceAiQuota("deepen");
    const system = `You are Pratikriya, a warm AI tutor. The student already received an answer but wants a deeper, more detailed follow-up on a specific part.

Rules:
- Focus tightly on what the student is asking to clarify — do not repeat the whole original answer.
- Go deeper: unpack the reasoning, work through a fuller example, define terms, or show more intermediate steps.
- Use clear markdown: short paragraphs, numbered steps, bullet lists, plain-text formulas (no LaTeX).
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
