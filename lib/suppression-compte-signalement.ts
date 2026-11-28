// Signalement au support d'une suppression de compte incomplète : DELETE /api/user/delete-account a supprimé le compte,
// mais des lignes ou des fichiers restent (réponse 207), ou une erreur inattendue l'a interrompue après la suppression du
// compte. La route envoie alors un e-mail à l'adresse du support, AVANT de répondre.
//
// Pourquoi un e-mail, et non l'alerte Sentry seule (relectures adverses du 28/11/2026) : la page publique de suppression
// du compte promet que l'équipe efface à la main, dans les 30 jours, ce que la suppression en ligne n'a pas pu effacer ;
// encore faut-il que le support l'apprenne. Or le SDK serveur de Sentry (sentry.server.config.ts, @sentry/node) envoie
// ses événements par node:https.request, et le Worker (wrangler.toml : compatibility_date 2024-09-23, sans le drapeau
// enable_nodejs_http_modules) reçoit à la place de node:https le module de remplacement d'unenv, dont request lève
// « not implemented » : l'événement est perdu sans bruit. Resend (lib/email.ts) passe par fetch, que le Worker sait faire
// (tests/lib/suppression-compte-signalement.test.ts le rejoue avec le node:https du Worker).
//
// Contenu : identifiants du compte supprimé, de sa fiche et, pour un salarié, de sa société ; tables restées en échec ;
// restes de fichiers (journal de restesFichiers : chemins, colonnes, dossiers, sessions de suivi) ; l'échéance des
// 30 jours. Jamais l'adresse e-mail ni le nom du compte. Le message porte les identifiants d'un compte supprimé : le
// support l'efface une fois la suppression terminée (docs/data-retention-policy.md, docs/conformite/sentry-alerts.md).
// Module serveur : jamais importé par un composant.

import { CONTACT_EMAIL } from '@/lib/constants'
import { sendEmail, type EmailResult } from '@/lib/email'
import { logger } from '@/lib/logger'
import { echapperHtmlEmail } from '@/lib/sanitize'
import type { JournalRestes } from '@/lib/suppression-compte-fichiers'

/** Délai de l'effacement à la main, promis par la page publique et par la politique de confidentialité. */
export const DELAI_EFFACEMENT_JOURS = 30
/** Attente maximale de l'envoi avant la réponse de la route : le compte est déjà supprimé, la réponse ne doit pas pendre. */
export const DELAI_ENVOI_MS = 10_000
/** Destinataire : l'adresse du support, celle que la page publique donne pour supprimer un compte par e-mail. */
export const DESTINATAIRE_SIGNALEMENT = CONTACT_EMAIL

export interface SignalementSuppression {
  /** Identifiant complet du compte supprimé (auth.users.id). */
  compte: string
  /** Fiche du compte (profiles_artisan.id), lue avant la suppression ; null sans fiche. */
  fiche: string | null
  /** Salarié d'une société : le compte du gérant, dont les fiches désignent ce qui reste à la société. */
  societe?: string
  /** Tables restées en échec, à vider pour ce compte (colonnes de la phase 3 de la route). */
  tables: readonly string[]
  /** Restes de fichiers (restesFichiers(…).journal) ; absent : aucun reste connu. */
  fichiers?: JournalRestes
  /** Erreur inattendue après la suppression du compte : ce qui reste n'est pas connu. */
  erreurInattendue?: boolean
  /** Date de la suppression du compte. */
  supprimeLe: Date
}

const deuxChiffres = (n: number) => String(n).padStart(2, '0')

/** Date en JJ/MM/AAAA, en temps universel (le même jour sur tous les postes). */
export function dateJour(date: Date): string {
  return `${deuxChiffres(date.getUTCDate())}/${deuxChiffres(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`
}

/** Dernier jour de l'effacement à la main : DELAI_EFFACEMENT_JOURS après la suppression du compte. */
export function echeanceEffacement(supprimeLe: Date): Date {
  return new Date(supprimeLe.getTime() + DELAI_EFFACEMENT_JOURS * 86_400_000)
}

/** Listes du journal des restes, dans l'ordre du message, chacune avec ce que le support doit en faire. */
const RUBRIQUES: ReadonlyArray<{ cle: Exclude<keyof JournalRestes, 'fichiersRestants' | 'fichiersNomsRefusesNombre'>; titre: string }> = [
  { cle: 'fichiersEnEchec', titre: 'Fichiers d’un lot refusé par le stockage, à effacer tels quels' },
  { cle: 'fichiersHorsPlafond', titre: 'Fichiers laissés faute d’appels au stockage (plafond), à effacer tels quels' },
  { cle: 'fichiersDossiersNonParcourus', titre: 'Dossiers du compte non parcourus, à vider' },
  {
    cle: 'fichiersSessionsSuiviNonVerifiees',
    titre: 'Sessions de suivi GPS non vérifiées, chacune avec son entrée tracking/proprietaires/{compte}/{jeton} : n’effacer une session que si son champ artisan_user_id est le compte, puis son entrée',
  },
  { cle: 'fichiersNomsRefusesDossiers', titre: 'Dossiers qui contiennent un nom refusé par le contrôle des chemins, à examiner, sans rien effacer hors de ces dossiers' },
  {
    cle: 'fichiersAVerifier',
    titre: 'Fichiers à vérifier, rangés hors des dossiers du compte (seau/chemin (colonnes qui les désignaient)) : ne jamais les effacer sans la vérification de la procédure',
  },
]

/** Objet et texte de l'e-mail au support. */
export function messageSignalement(signalement: SignalementSuppression): { sujet: string; texte: string } {
  const { compte, fiche, societe, tables, fichiers, erreurInattendue, supprimeLe } = signalement
  const echeance = dateJour(echeanceEffacement(supprimeLe))
  const heure = `${deuxChiffres(supprimeLe.getUTCHours())}:${deuxChiffres(supprimeLe.getUTCMinutes())}`
  const lignes = [
    'Suppression de compte RGPD incomplète : le compte est supprimé, mais une partie de ses données ou de ses fichiers n’a pas pu être effacée par la suppression en ligne (DELETE /api/user/delete-account).',
    '',
    `À effacer à la main au plus tard le ${echeance} : ${DELAI_EFFACEMENT_JOURS} jours après la suppression, délai promis par la page publique de suppression du compte et par la politique de confidentialité.`,
    'Marche à suivre : docs/conformite/sentry-alerts.md, alerte 8, et « Suppression faite à la main » (requête 1 : fichiers restés sous les dossiers du compte).',
    '',
    `Suppression du compte : ${dateJour(supprimeLe)} à ${heure} (UTC)`,
    `Compte : ${compte}`,
    `Fiche : ${fiche ?? 'aucune'}`,
    ...(societe ? [`Société du salarié (compte du gérant) : ${societe}`] : []),
    `Tables à vider pour ce compte : ${tables.length > 0 ? tables.join(', ') : 'aucune'}`,
    ...(fichiers ? [`Fichiers restés dans le stockage : ${fichiers.fichiersRestants}`] : []),
    ...(fichiers?.fichiersNomsRefusesNombre ? [`Objets au nom refusé par le contrôle des chemins : ${fichiers.fichiersNomsRefusesNombre}`] : []),
  ]
  for (const { cle, titre } of RUBRIQUES) {
    const liste = fichiers?.[cle]
    if (liste && liste.length > 0) lignes.push('', `${titre} :`, ...liste.map((entree) => `- ${entree}`))
  }
  if (erreurInattendue) {
    lignes.push(
      '',
      'Erreur inattendue après la suppression du compte : ce qui reste n’est pas connu. Relancer la requête 1 de la procédure pour ce compte et cette fiche, et vérifier chaque table de la phase 3 de la route.',
    )
  }
  lignes.push('', 'Ce message porte les identifiants d’un compte supprimé : effacez-le une fois la suppression terminée.')
  return { sujet: `[RGPD] Suppression de compte incomplète : à effacer au plus tard le ${echeance}`, texte: lignes.join('\n') }
}

/**
 * Envoie le signalement au support (DESTINATAIRE_SIGNALEMENT) et attend sa fin, DELAI_ENVOI_MS au plus. Rend true si
 * le service d'e-mail l'a accepté, false sinon (la route journalise alors l'envoi manqué).
 */
export async function signalerSuppressionIncomplete(signalement: SignalementSuppression, delaiMs = DELAI_ENVOI_MS): Promise<boolean> {
  const { sujet, texte } = messageSignalement(signalement)
  let minuteur: ReturnType<typeof setTimeout> | undefined
  const delaiDepasse = new Promise<EmailResult>((resoudre) => {
    minuteur = setTimeout(() => resoudre({ success: false, error: 'délai dépassé' }), delaiMs)
  })
  try {
    const resultat = await Promise.race([
      sendEmail({
        to: DESTINATAIRE_SIGNALEMENT,
        subject: sujet,
        text: texte,
        html: `<pre style="white-space:pre-wrap;font-family:monospace">${echapperHtmlEmail(texte)}</pre>`,
      }),
      delaiDepasse,
    ])
    return resultat.success
  } catch (erreur: unknown) {
    // sendEmail rend ses échecs sans lever : une exception ici est inattendue, l'envoi est tenu pour manqué (la route le
    // journalise avec le compte).
    logger.warn('Signalement au support interrompu', { erreur: erreur instanceof Error ? erreur.name : 'inconnue' })
    return false
  } finally {
    clearTimeout(minuteur)
  }
}
