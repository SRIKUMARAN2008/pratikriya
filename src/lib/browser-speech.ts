import { speechText as plain } from "./speech-text";

/**
 * Fallback voice using the browser's built-in speech synthesis, used when the
 * server has no text-to-speech backend or the request fails. Free, offline-capable,
 * and available in every modern browser.
 */

export function canSpeakInBrowser(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const english = voices.filter((v) => v.lang?.toLowerCase().startsWith("en"));
  return (
    english.find((v) => /female|samantha|zira|aria|jenny|google uk english female/i.test(v.name)) ??
    english.find((v) => v.localService) ??
    english[0]
  );
}

/** Speaks the text. Returns false when the browser can't speak. */
export function speakInBrowser(text: string, onEnd?: () => void): boolean {
  if (!canSpeakInBrowser()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(plain(text));
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.rate = 1;
  utterance.pitch = 1.05;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  synth.speak(utterance);
  return true;
}

export function stopBrowserSpeech(): void {
  if (canSpeakInBrowser()) window.speechSynthesis.cancel();
}
