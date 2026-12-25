/**
 * Ordres de service du module judiciaire, écartés de l'espace Syndic (décision du 18/12/2026).
 *
 * Un ordre envoyé par le module est une ligne de syndic_missions marquée par demandeur_role, et ses messages de
 * conversation portent metadata.origine. Les lecteurs de l'espace Syndic (listes, assistant, Canal, portail
 * copropriétaire, sauvegarde) écartent ces lignes avec les filtres ci-dessous.
 *
 * C'est un cloisonnement par finalité, pas par personne : les mêmes comptes lisent ces ordres par la route du module.
 *
 * Fichier sans dépendance serveur ni navigateur, et sans lien vers lib/administrateur-judiciaire. Seul import :
 * coteDuMessage (./messagerie-pro, lui-même sans dépendance).
 */
import { coteDuMessage } from './messagerie-pro'

/** Valeur de syndic_missions.demandeur_role et de metadata.origine pour un ordre du module judiciaire. */
export const MARQUE_ORDRE_JUDICIAIRE = 'administrateur_judiciaire' as const

/**
 * Argument de .or() sur syndic_missions : toutes les missions sauf les ordres du module. Constante sans interpolation.
 * Un .neq seul perdrait les lignes sans rôle de demandeur (NULL), d'où la première condition.
 */
export const FILTRE_MISSIONS_HORS_MODULE = 'demandeur_role.is.null,demandeur_role.neq.administrateur_judiciaire'

/** Argument de .or() sur conversation_messages : tous les messages sauf ceux que le module a écrits. Même règle. */
export const FILTRE_MESSAGES_HORS_MODULE = 'metadata->>origine.is.null,metadata->>origine.neq.administrateur_judiciaire'

/** Vrai si la valeur, sans espaces de bord et en minuscules, est la marque : elle est réservée au module en écriture. */
export function estMarqueReservee(valeur: unknown): boolean {
  return typeof valeur === 'string' && valeur.trim().toLowerCase() === MARQUE_ORDRE_JUDICIAIRE
}

/** Vrai si la mission est un ordre du module (égalité exacte, pour un filtrage après lecture). */
export function estMissionDuModule(mission: { demandeur_role?: string | null }): boolean {
  return mission.demandeur_role === MARQUE_ORDRE_JUDICIAIRE
}

/** Message d'une conversation « pro », tel que le Canal « Professionnels » le lit. */
export interface MessageDuCanal {
  id: string
  type?: string | null
  sender_id?: string | null
  metadata?: unknown
  created_at: string
}

/** Message écrit par le module dans la conversation (metadata.origine = marque), lu sans fenêtre. */
export interface MarqueDuModule {
  id: string
  type: string | null
  created_at: string
  /** Rendez-vous de l'ordre (ordre_mission.mission_id) : son chat est recopié dans la conversation sans la marque. */
  rendezVousId?: string | null
}

const metadonnees = (m: MessageDuCanal): Record<string, unknown> =>
  typeof m.metadata === 'object' && m.metadata !== null && !Array.isArray(m.metadata) ? (m.metadata as Record<string, unknown>) : {}

const identifiant = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

/**
 * Messages d'une conversation partagée qui restent visibles dans le Canal « Professionnels » de l'espace Syndic.
 * `fenetre` : messages de la conversation en ordre chronologique ; `marques` : messages du module dans cette
 * conversation ; `marquesCompletes` : faux quand la lecture des marques a atteint son plafond. Pour chaque message,
 * dans l'ordre :
 *   1. écrit par le module (metadata.origine) : écarté ;
 *   2. recopié du chat d'un rendez-vous (metadata.booking_id) qui est celui d'un ordre du module : écarté, quel que
 *      soit son côté ; il ne compte pas comme un message du Syndic ;
 *   3. rattaché à un ordre (metadata.ordre_message_id : acceptation, démarrage, fin) : écarté si c'est un ordre du
 *      module, gardé sinon ;
 *   4. côté donneur d'ordre : gardé, c'est un message de l'espace Syndic ;
 *   5. message du prestataire sans rattachement (réponse libre, document) : règle du dernier contexte. Écarté si le
 *      dernier événement qui le précède relève du module, gardé sinon.
 * Le contexte est celui du dernier événement : un message côté donneur d'ordre (Syndic ou module), ou une suite
 * rattachée, qui porte le contexte de son ordre. La facture envoyée après la fin d'une mission du Syndic reste donc
 * visible même si un ordre du module est passé entre-temps, et une réponse reste avec la question à laquelle elle répond.
 * Marques incomplètes : le doute ferme. Une suite rattachée à un ordre inconnu est écartée, et un message du
 * prestataire que rien du Syndic ne précède dans la fenêtre l'est aussi.
 */
export function messagesHorsModule<T extends MessageDuCanal>(
  fenetre: readonly T[],
  marques: readonly MarqueDuModule[],
  artisanId: string | null | undefined,
  marquesCompletes = true,
): T[] {
  const ordresDuModule = new Set(marques.filter((m) => m.type === 'ordre_mission').map((m) => m.id))
  const rendezVousDuModule = new Set(marques.map((m) => m.rendezVousId).filter((id): id is string => !!id))
  const datesDuModule = marques.map((m) => Date.parse(m.created_at)).filter((d) => !Number.isNaN(d))
  const ordresDuSyndic = new Set(fenetre.filter((m) => m.type === 'ordre_mission' && metadonnees(m).origine !== MARQUE_ORDRE_JUDICIAIRE).map((m) => m.id))
  let contexteSyndic = Number.NEGATIVE_INFINITY
  // Marques incomplètes : un message du module plus ancien que tout ce qui a été lu est tenu pour possible.
  let contexteModule = marquesCompletes ? Number.NEGATIVE_INFINITY : -Number.MAX_VALUE
  return fenetre.filter((message) => {
    const meta = metadonnees(message)
    const date = Date.parse(message.created_at)
    if (meta.origine === MARQUE_ORDRE_JUDICIAIRE) return false
    const rendezVous = identifiant(meta.booking_id)
    if (rendezVous && rendezVousDuModule.has(rendezVous)) {
      contexteModule = date
      return false
    }
    const ordreLie = identifiant(meta.ordre_message_id)
    if (ordreLie) {
      const duModule = ordresDuModule.has(ordreLie) || (!marquesCompletes && !ordresDuSyndic.has(ordreLie))
      if (duModule) contexteModule = date
      else contexteSyndic = date
      return !duModule
    }
    if (coteDuMessage(message, artisanId) === 'donneur_ordre') {
      contexteSyndic = date
      return true
    }
    // À date égale, le doute profite au cloisonnement : le message est écarté.
    const dernierDuModule = datesDuModule.reduce((max, d) => (d <= date && d > max ? d : max), contexteModule)
    return dernierDuModule === Number.NEGATIVE_INFINITY || dernierDuModule < contexteSyndic
  })
}
