import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

export const Route = createFileRoute("/api/ask")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Loaded lazily so no server-only code reaches the browser bundle.
        const { handleAskStream } = await import("@/lib/ask-stream.server");
        return handleAskStream(request);
      },
    },
  },
});
