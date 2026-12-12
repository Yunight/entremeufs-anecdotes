import { createClient } from "@supabase/supabase-js";

const adresse = import.meta.env.VITE_SUPABASE_URL;
const cle = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!adresse || !cle) {
  throw new Error("VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY manquent (voir README).");
}

/**
 * Client Supabase des coulisses. La clé publique ne donne accès à rien seule : ce sont les règles
 * de la base (RLS) qui ouvrent les anecdotes, et seulement à l'équipe connectée.
 */
export const supabase = createClient(adresse, cle, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
