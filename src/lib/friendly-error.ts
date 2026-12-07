/**
 * Turns an error from a server function or the network into a sentence a student can
 * act on. Messages the app wrote for people (rate limits, validation, "AI isn't
 * configured") pass through unchanged; raw provider and SDK errors such as
 * "Failed after 3 attempts. Last error: AI_APICallError: Service Unavailable" do not.
 */
export function friendlyError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const msg = raw.trim();
  if (!msg) return fallback;

  const has = (re: RegExp) => re.test(msg);

  // Offline or the server couldn't be reached at all.
  if (has(/failed to fetch|networkerror|network request failed|load failed|ERR_INTERNET/i)) {
    return "Can't reach Pratikriya right now. Check your internet connection and try again.";
  }
  // Provider rate limits (the app's own limit message is already friendly and passes through).
  if (
    has(/\b429\b|too many requests|rate.?limit|resource.?exhausted|quota/i) &&
    !has(/^You've reached/)
  ) {
    return "The AI is getting a lot of requests right now. Please wait a minute and try again.";
  }
  // Overloaded, down, or retried until it gave up.
  if (
    has(
      /service unavailable|overloaded|bad gateway|gateway time-?out|internal server error|\b50[0-4]\b|failed after \d+ attempts|AI_APICallError|AI_RetryError/i,
    )
  ) {
    return "The AI tutor is busy right now. Please try again in a minute.";
  }
  if (has(/timed? ?out|timeout|aborted/i)) {
    return "That took too long to answer. Please try again, or ask a shorter question.";
  }
  // The model replied, but not in the shape the app needs.
  if (
    has(
      /AI_NoObjectGeneratedError|no object generated|AI_TypeValidationError|AI_JSONParseError|could not parse the response/i,
    )
  ) {
    return "The AI's answer came back incomplete. Please try again.";
  }
  if (has(/unauthori[sz]ed|invalid api key|incorrect api key|\b401\b|\b403\b/i)) {
    return "The AI service rejected this server's key. If you run this app, check the API key in your settings.";
  }
  // Long stack-like or JSON blobs aren't useful to a student.
  if (msg.length > 300 || /^[{[]/.test(msg)) return fallback;
  return msg;
}
