import { dateDeCle } from '@/lib/agenda/dates'
import { INSECABLE, jourMoisAnnee } from '../commun/formats'
import { avisDeLOrdre } from './apercu'
import type { Ordre } from './ordre'
import { creneauEnMots, type Duree } from './textes'
import type { Action, Issue, IssueAction } from './useEcritures'

type Mots = Readonly<{ pt: string; fr: string }>
const dire = (mots: Mots, isPt: boolean): string => (isPt ? mots.pt : mots.fr)

/** Pourquoi un message n'est pas parti ; ce qui a été tapé reste dans le champ. */
const REFUS: Readonly<Record<Exclude<Issue, 'envoyé'>, Mots>> = {
  'refusé': { pt: 'A mensagem não foi enviada. O texto mantém-se.', fr: "Le message n'est pas parti. Votre texte est gardé." },
  'sans rendez-vous': {
    pt: 'A mensagem não foi enviada: este cliente não tem nenhuma marcação com a sua empresa.',
    fr: `Le message n'est pas parti${INSECABLE}: ce client n'a pas de rendez-vous avec votre société.`,
  },
  'trop de messages': { pt: 'Demasiadas mensagens num minuto. Aguarde um pouco: o texto mantém-se.', fr: `Trop de messages en une minute. Attendez un peu${INSECABLE}: votre texte est gardé.` },
  incertain: {
    pt: 'Envio não confirmado: veja a conversa antes de reenviar. O texto mantém-se.',
    fr: `Envoi non confirmé${INSECABLE}: relisez la conversation avant de renvoyer. Votre texte est gardé.`,
  },
}
export const refusDuMessage = (issue: Exclude<Issue, 'envoyé'>, isPt: boolean): string => dire(REFUS[issue], isPt)

export function refusDuDocument(issue: Exclude<Issue, 'envoyé'>, isPt: boolean): string {
  if (issue === 'refusé' || issue === 'sans rendez-vous') return isPt ? 'O documento não foi enviado.' : "Le document n'est pas parti."
  return refusDuMessage(issue, isPt)
}

const REFUS_DE_L_ACTION: Readonly<Record<Exclude<IssueAction, 'faite'>, Mots>> = {
  'dépassée': { pt: 'Esta ordem de serviço mudou entretanto: vê agora o estado atual.', fr: `Cet ordre de service a changé entre-temps${INSECABLE}: vous voyez son état actuel.` },
  'refusée': { pt: 'Nada foi guardado. Tente novamente.', fr: "Rien n'a été enregistré. Réessayez." },
  incertaine: { pt: 'Resposta não recebida: veja o estado da ordem antes de repetir.', fr: `Réponse non reçue${INSECABLE}: vérifiez l'état de l'ordre avant de recommencer.` },
}
export const refusDeLAction = (issue: keyof typeof REFUS_DE_L_ACTION, isPt: boolean): string => dire(REFUS_DE_L_ACTION[issue], isPt)

/** Écran quitté puis rouvert pendant un envoi : la fenêtre ne sait pas encore ce que le premier a donné. */
const DEJA_EN_COURS: Readonly<Record<'document' | 'ordre', Mots>> = {
  document: { pt: 'Já está a ser enviado um documento a este contacto. Aguarde a resposta.', fr: "Un document est déjà en cours d'envoi vers ce contact. Attendez sa réponse." },
  ordre: { pt: 'Já há uma resposta a esta ordem a ser guardada. Aguarde um instante.', fr: "Une réponse à cet ordre est déjà en cours d'enregistrement. Attendez un instant." },
}
export const dejaEnCours = (quoi: keyof typeof DEJA_EN_COURS, isPt: boolean): string => dire(DEJA_EN_COURS[quoi], isPt)

/** « Agenda bloqué le 24/12/2026, 09:00 → 13:00 » ; sans rendez-vous lié, l'agenda ne change pas. */
export function avisDAcceptation({ date, rendezVousId }: Ordre, heure: string, duree: Duree, isPt: boolean): string {
  const creneau = [date && jourMoisAnnee(dateDeCle(date)), creneauEnMots(heure, duree, isPt)].filter(Boolean).join(', ')
  if (rendezVousId) return isPt ? `Agenda bloqueada a ${creneau}` : `Agenda bloqué le ${creneau}`
  return `${avisDeLOrdre('accepte', isPt)} · ${creneau}`
}
export const avisDeLAction = (action: Action, isPt: boolean): string => avisDeLOrdre(action, isPt)
