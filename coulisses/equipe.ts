/**
 * Pages « Équipe » et « Mon profil » des coulisses.
 *
 * - Tout le monde voit l'équipe ; seules les admins ajoutent, retirent et changent les rôles.
 *   Ajouter ou retirer passe par notre API (création ou suppression du compte de connexion).
 * - Chacun change son nom d'affichage et son adresse e-mail (confirmée par un lien).
 */
import { supabase } from "./supabase.ts";

export const ROLES = ["admin", "editeur"] as const;
export type Role = (typeof ROLES)[number];
export type Membre = { user_id: string; email: string; nom: string; role: Role };

export const NOMS_ROLES: Record<Role, string> = { admin: "Admin", editeur: "Éditeur" };
export const DROITS_ROLES: Record<Role, string> = {
  admin: "tout, y compris ajouter et retirer des membres",
  editeur: "lire, trier, annoter, exporter et supprimer les anecdotes",
};
export const COLONNES_MEMBRE = "user_id, email, nom, role";

type Outils = {
  trouver: <T extends HTMLElement>(id: string) => T;
  signaler: (zone: HTMLElement, message: string) => void;
  demanderConfirmation: (titre: string, texte: string, bouton: string) => Promise<boolean>;
  /** Le membre connecté, et ce qu'il faut faire quand il change (nom en haut à droite). */
  moi: () => Membre | undefined;
  quandJeChange: (membre: Membre) => void;
};

export function brancherEquipe(outils: Outils): {
  afficherEquipe: () => Promise<void>;
  afficherProfil: () => void;
} {
  const { trouver, signaler, demanderConfirmation, moi, quandJeChange } = outils;
  const liste = trouver<HTMLUListElement>("membres");
  const erreur = trouver("erreur-equipe");
  const formMembre = trouver<HTMLFormElement>("form-membre");
  const formNom = trouver<HTMLFormElement>("form-nom");
  const formAdresse = trouver<HTMLFormElement>("form-adresse");
  const etatNom = trouver("etat-nom");
  const etatAdresse = trouver("etat-adresse");

  // ---------- L'équipe ----------

  async function afficherEquipe(): Promise<void> {
    const connectee = moi();
    if (!connectee) return;
    const admin = connectee.role === "admin";
    formMembre.hidden = !admin;
    trouver("equipe-intro").textContent = admin
      ? "Tu es admin : tu peux ajouter des membres, changer leur rôle ou les retirer."
      : "Pour ajouter ou retirer quelqu'un, demande à une admin.";
    liste.ariaBusy = "true";
    const { data, error } = await supabase.from("equipe").select(COLONNES_MEMBRE).order("nom");
    liste.ariaBusy = null;
    if (error) {
      signaler(erreur, "Impossible de charger l'équipe. Recharge la page.");
      return;
    }
    signaler(erreur, "");
    liste.replaceChildren(...(data as Membre[]).map((m) => ligneMembre(m, connectee)));
  }

  function ligneMembre(membre: Membre, connectee: Membre): HTMLLIElement {
    const ligne = document.createElement("li");
    ligne.className = "membre";
    ligne.dataset.id = membre.user_id;
    const soi = membre.user_id === connectee.user_id;

    const identite = document.createElement("div");
    identite.className = "membre-identite";
    const nom = document.createElement("strong");
    nom.textContent = soi ? `${membre.nom} (toi)` : membre.nom;
    const email = document.createElement("span");
    email.textContent = membre.email;
    identite.append(nom, email);
    ligne.append(identite);

    if (connectee.role !== "admin" || soi) {
      const badge = document.createElement("span");
      badge.className = `badge membre-role membre-role-${membre.role}`;
      badge.textContent = NOMS_ROLES[membre.role];
      ligne.append(badge);
      return ligne;
    }

    // Admin, sur quelqu'un d'autre : changer son rôle, le retirer.
    const role = document.createElement("select");
    role.className = "select select-sm membre-role";
    role.ariaLabel = `Rôle de ${membre.nom}`;
    for (const valeur of ROLES) {
      role.append(new Option(NOMS_ROLES[valeur], valeur, false, valeur === membre.role));
    }
    role.addEventListener("change", async () => {
      const avant = membre.role;
      const { error } = await supabase
        .from("equipe")
        .update({ role: role.value })
        .eq("user_id", membre.user_id)
        .select(COLONNES_MEMBRE)
        .single();
      if (error) {
        role.value = avant;
        signaler(
          erreur,
          error.code === "PT409"
            ? "Il faut garder au moins une admin dans l'équipe."
            : "Le rôle n'a pas changé. Réessaie.",
        );
        return;
      }
      membre.role = role.value as Role;
      signaler(erreur, "");
    });

    const retirer = document.createElement("button");
    retirer.type = "button";
    retirer.className = "btn btn-sm btn-ghost text-error";
    retirer.textContent = "Retirer";
    retirer.ariaLabel = `Retirer ${membre.nom} de l'équipe`;
    retirer.addEventListener("click", async () => {
      const oui = await demanderConfirmation(
        `Retirer ${membre.nom} ?`,
        "Son accès aux coulisses s'arrête tout de suite et son compte est supprimé. " +
          "Les anecdotes, elles, restent.",
        "Retirer",
      );
      if (!oui) return;
      const reponse = await appelerApi("DELETE", `/api/equipe?id=${membre.user_id}`);
      if (!reponse.ok) {
        signaler(erreur, reponse.erreur);
        return;
      }
      signaler(erreur, "");
      ligne.remove();
    });

    const actions = document.createElement("div");
    actions.className = "membre-actions";
    actions.append(role, retirer);
    ligne.append(actions);
    return ligne;
  }

  formMembre.addEventListener("submit", async (evenement) => {
    evenement.preventDefault();
    if (!formMembre.reportValidity()) return;
    const donnees = new FormData(formMembre);
    const bouton = formMembre.querySelector<HTMLButtonElement>("button");
    if (bouton) bouton.ariaBusy = "true";
    const reponse = await appelerApi("POST", "/api/equipe", {
      email: donnees.get("email"),
      nom: donnees.get("nom"),
      role: donnees.get("role"),
    });
    if (bouton) bouton.ariaBusy = null;
    if (!reponse.ok) {
      signaler(erreur, reponse.erreur);
      return;
    }
    signaler(erreur, "");
    formMembre.reset();
    await afficherEquipe();
  });

  /** Appel à notre API, avec le jeton de la session : c'est elle qui vérifie qu'on est admin. */
  async function appelerApi(
    methode: "POST" | "DELETE",
    chemin: string,
    corps?: unknown,
  ): Promise<{ ok: true } | { ok: false; erreur: string }> {
    const { data } = await supabase.auth.getSession();
    try {
      const reponse = await fetch(chemin, {
        method: methode,
        headers: {
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
          "content-type": "application/json",
        },
        ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
      });
      if (reponse.ok) return { ok: true };
      const { erreur: message } = (await reponse.json().catch(() => ({}))) as { erreur?: string };
      return { ok: false, erreur: message ?? "Ça n'a pas marché. Réessaie." };
    } catch {
      return { ok: false, erreur: "Pas de réseau ? Réessaie dans un instant." };
    }
  }

  // ---------- Mon profil ----------

  function afficherProfil(): void {
    const connectee = moi();
    if (!connectee) return;
    (formNom.elements.namedItem("nom") as HTMLInputElement).value = connectee.nom;
    (formAdresse.elements.namedItem("email") as HTMLInputElement).value = connectee.email;
    trouver("profil-role").textContent =
      `${NOMS_ROLES[connectee.role]} : ${DROITS_ROLES[connectee.role]}.`;
  }

  formNom.addEventListener("submit", async (evenement) => {
    evenement.preventDefault();
    const connectee = moi();
    const champ = formNom.elements.namedItem("nom") as HTMLInputElement;
    const nom = champ.value.trim();
    if (!connectee || !nom) {
      signaler(etatNom, "Écris un nom d'affichage.");
      return;
    }
    const { data, error } = await supabase
      .from("equipe")
      .update({ nom })
      .eq("user_id", connectee.user_id)
      .select(COLONNES_MEMBRE)
      .single();
    if (error || !data) {
      signaler(etatNom, "Le nom n'a pas changé. Réessaie.");
      return;
    }
    quandJeChange(data as Membre);
    signaler(etatNom, "C'est enregistré.");
  });

  formAdresse.addEventListener("submit", async (evenement) => {
    evenement.preventDefault();
    const connectee = moi();
    const champ = formAdresse.elements.namedItem("email") as HTMLInputElement;
    const email = champ.value.trim().toLowerCase();
    if (!connectee || !champ.checkValidity() || !email) {
      signaler(etatAdresse, "Écris une adresse e-mail valide.");
      return;
    }
    if (email === connectee.email) {
      signaler(etatAdresse, "C'est déjà ton adresse.");
      return;
    }
    const { error } = await supabase.auth.updateUser(
      { email },
      { emailRedirectTo: `${location.origin}/coulisses/#profil` },
    );
    if (error) {
      signaler(
        etatAdresse,
        error.status === 422
          ? "Cette adresse est déjà utilisée par un autre compte."
          : "L'adresse n'a pas changé. Réessaie dans une minute.",
      );
      return;
    }
    signaler(
      etatAdresse,
      `Presque fini : clique sur le lien envoyé à ${email} (et à ton adresse actuelle si on te le ` +
        "demande). D'ici là, tu te connectes avec l'ancienne.",
    );
  });

  return { afficherEquipe, afficherProfil };
}
