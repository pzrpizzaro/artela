import { createClient } from "@supabase/supabase-js";

// Aceste valori vin din fisierul .env (vezi README pasul 4).
// NU pune niciodata cheia "service_role" aici — doar "anon public".
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Daca lipsesc, aplicatia merge in continuare cu date demo (fara backend).
export const isSupabaseEnabled = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseEnabled
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;
