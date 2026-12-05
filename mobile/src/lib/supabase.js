import { createClient } from "@supabase/supabase-js";
import { authStorage } from "../services/authStorage";

const SUPABASE_URL      = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY.");
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage:            authStorage,
    autoRefreshToken:   true,
    persistSession:     true,
    detectSessionInUrl: false,
    flowType:           "implicit",
  },
  global: {
    headers: {
      "X-Client-Info": "gofit-expo-snack",
    },
  },
});

export { supabase, SUPABASE_URL, SUPABASE_ANON_KEY };
