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
// Le lien reçu par e-mail ramène ici avec la session dans l'ancre de l'adresse (flux « implicit ») :
// il marche aussi ouvert sur un autre appareil que celui qui l'a demandé. Supabase efface l'ancre aussitôt lue.
export const supabase = createClient(adresse, cle, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "implicit",
  },
});
