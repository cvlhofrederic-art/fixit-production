// Ce que dit l'enregistrement des conditions d'intervention d'un pro, dans sa langue : partagé par la carte de Mon profil
// (components/dashboard/ConditionsInterventionCard.tsx) et par le design final.

import { DELAI_VISITE_MAX, PRIX_VISITE_MAX } from '@/lib/conditions-intervention'
import type { ErreurFormulaireConditions } from '@/lib/conditions-intervention-formulaire'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'

/** Plafond du prix affiché au pro : « 1 000 € » en français, « 1000 € » en portugais. */
const PRIX_MAX_FR = PRIX_VISITE_MAX.toLocaleString('fr-FR')

function messageErreur(erreur: ErreurFormulaireConditions, isPt: boolean): string {
  if (erreur === 'delai') {
    return isPt ? `Indique um prazo de visita entre 1 e ${DELAI_VISITE_MAX}.` : `Indiquez un délai de visite entre 1 et ${DELAI_VISITE_MAX}.`
  }
  if (erreur === 'prix') {
    return isPt
      ? `Indique o valor da visita paga (até ${PRIX_VISITE_MAX}\u00a0€, IVA incluído).`
      : `Indiquez le prix de la visite payante (jusqu’à ${PRIX_MAX_FR}\u00a0€ TTC).`
  }
  return isPt
    ? 'Escolha uma data a partir de hoje e nos próximos três anos, ou «De imediato».'
    : 'Choisissez une date à partir d’aujourd’hui et dans les trois ans, ou « Dès maintenant ».'
}

export interface ReponseEnregistrement { error?: unknown; code?: unknown; partial?: unknown }

/**
 * Refus ou enregistrement incomplet, dit au pro dans sa langue : jamais le texte brut du serveur (en français, avec des
 * noms de colonnes), sauf un refus qui a son code (droits d'un compte invité, lib/documents/messages-refus.ts).
 */
export function messageEchec(statut: number, corps: ReponseEnregistrement, isPt: boolean): string {
  if (typeof corps.code === 'string') {
    return messageRefusDocuments({ message: typeof corps.error === 'string' ? corps.error : '', code: corps.code }, isPt)
  }
  // Colonne pas encore créée en base (migration 20261128q) : réponse « partielle », ou refus du champ seul.
  const indisponible = corps.partial === true || (typeof corps.error === 'string' && corps.error.includes('pas encore disponibles'))
  if (indisponible) {
    return isPt
      ? 'Esta opção ainda não está disponível. Tente novamente mais tarde.'
      : 'Cette option n’est pas encore disponible. Réessayez un peu plus tard.'
  }
  if (statut === 400) return isPt ? 'Alguns valores foram recusados. Verifique os campos.' : 'Certaines valeurs ont été refusées. Vérifiez les champs.'
  if (statut === 429) return isPt ? 'Demasiadas tentativas. Aguarde um minuto.' : 'Trop de tentatives. Patientez une minute.'
  return isPt ? 'Erro ao guardar. Tente novamente.' : 'Erreur lors de la sauvegarde. Réessayez.'
}

/** Issue d'un enregistrement ; « réponse » : le serveur a refusé, ou n'a enregistré qu'une partie. */
export type IssueConditions =
  | { issue: 'enregistrées' | 'session' | 'réseau' }
  /** Conditions pas encore lues : rien n'est parti. */
  | { issue: 'fermé' }
  | { issue: 'saisie'; erreur: ErreurFormulaireConditions }
  | { issue: 'réponse'; statut: number; corps: ReponseEnregistrement }

/** Message à montrer après un enregistrement, réussi ou non. */
export function messageDeLIssue(issue: Exclude<IssueConditions, { issue: 'fermé' }>, isPt: boolean): string {
  switch (issue.issue) {
    case 'saisie': return messageErreur(issue.erreur, isPt)
    case 'réponse': return messageEchec(issue.statut, issue.corps, isPt)
    case 'session': return isPt ? 'Sessão expirada. Volte a iniciar sessão.' : 'Session expirée. Reconnectez-vous.'
    case 'réseau': return isPt ? 'Erro de rede ao guardar' : 'Erreur réseau lors de la sauvegarde'
    default: return isPt ? 'Condições de intervenção guardadas' : 'Conditions d’intervention enregistrées'
  }
}
