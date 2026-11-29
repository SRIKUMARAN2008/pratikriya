/**
 * Whether the browser has the Supabase settings it needs. When it doesn't
 * (e.g. a fresh local checkout without a .env), the app still runs: guests can
 * ask questions, and sign-in explains what is missing instead of hanging.
 */
export const isSupabaseConfigured: boolean = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);
