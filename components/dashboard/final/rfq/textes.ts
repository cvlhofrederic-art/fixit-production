import type { RefusDeDemande } from '@/hooks/dashboard/useDemandesDePrix'
import type { EtatDemande, StatutOffre } from '@/lib/btp/bilan-demandes-de-prix'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import type { TonStatut } from '../commun/Etiquettes'
import { compte } from '../commun/formats'

interface Bilingue { pt: string; fr: string }
interface Habillage extends Bilingue { ton: TonStatut }

export const dire = (texte: Bilingue, isPt: boolean): string => (isPt ? texte.pt : texte.fr)

/** Nom court de l'écran, au-dessus du titre de sa fenêtre. */
export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Orçamentos de fornecedores' : 'Devis fournisseurs')

export const ETATS: Readonly<Record<EtatDemande, Habillage>> = {
  pending: { pt: 'Pendente', fr: 'En attente', ton: 'warn' },
  answered: { pt: 'Com respostas', fr: 'Avec réponses', ton: 'ok' },
  closed: { pt: 'Encerrado', fr: 'Clôturé', ton: 'mute' },
  'non envoyée': { pt: 'Não enviado', fr: 'Non envoyée', ton: 'mute' },
}

export const STATUTS_OFFRE: Readonly<Record<StatutOffre, Habillage>> = {
  pending: { pt: 'Pendente', fr: 'En attente', ton: 'warn' },
  accepted: { pt: 'Aceite', fr: 'Acceptée', ton: 'ok' },
  rejected: { pt: 'Recusada', fr: 'Refusée', ton: 'bad' },
}

export const enJours = (jours: number, isPt: boolean): string => compte(jours, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)
export const enFournisseurs = (n: number, isPt: boolean): string => compte(n, isPt ? 'fornecedor' : 'fournisseur', isPt ? 'fornecedores' : 'fournisseurs', isPt)

// ── Refus du serveur ─────────────────────────────────────────────────────────

const REFUS: Readonly<Record<'envoi' | 'decision', Readonly<Record<number, Bilingue>>>> = {
  envoi: {
    400: { pt: 'O servidor recusou estes dados: nada foi guardado nem enviado. Verifique os campos.', fr: "Le serveur a refusé ces informations : rien n'a été enregistré ni envoyé. Vérifiez les champs." },
    403: { pt: 'A sua conta não pode pedir preços aos fornecedores: nada foi guardado nem enviado.', fr: "Votre compte n'a pas le droit de demander des prix aux fournisseurs : rien n'a été enregistré ni envoyé." },
  },
  decision: {
    400: { pt: 'O servidor recusou esta decisão: nada foi alterado.', fr: "Le serveur a refusé cette décision : rien n'a changé." },
    403: { pt: 'A sua conta não pode aceitar nem recusar propostas: nada foi alterado.', fr: "Votre compte n'a pas le droit d'accepter ou de refuser une offre : rien n'a changé." },
    404: { pt: 'Esta proposta já não existe: nada foi alterado.', fr: "Cette offre n'existe plus : rien n'a changé." },
    409: { pt: 'Esta proposta já foi decidida ou o pedido está encerrado: nada foi alterado.', fr: "Cette offre est déjà décidée, ou la demande est close : rien n'a changé." },
  },
}
const PLAFOND_DU_JOUR: Bilingue = {
  pt: 'Atingiu o limite de pedidos em 24 horas: nada foi enviado. Tente novamente amanhã.', fr: "Vous avez atteint le nombre de demandes possible en 24 heures : rien n'est parti. Réessayez demain.",
}
const SANS_CERTITUDE: Readonly<Record<'envoi' | 'decision', Bilingue>> = {
  envoi: {
    pt: 'O servidor não confirmou: o pedido pode ter sido guardado. Verifique a lista antes de o enviar de novo.',
    fr: "Le serveur n'a pas confirmé : la demande a pu être enregistrée. Vérifiez la liste avant de la renvoyer.",
  },
  decision: {
    pt: 'O servidor não confirmou a decisão. Verifique o estado da proposta antes de recomeçar.',
    fr: "Le serveur n'a pas confirmé la décision. Vérifiez le statut de l'offre avant de recommencer.",
  },
}

/** La demande précédente est enregistrée, mais la liste se relit encore : une autre ne part pas. */
export const ENVOI_PRECEDENT: Bilingue = {
  pt: 'O pedido anterior ainda está a ser concluído: este não foi enviado. Tente novamente dentro de instantes.',
  fr: "La demande précédente n'est pas encore terminée : celle-ci n'est pas partie. Réessayez dans un instant.",
}

/** Refus qui a un message commun aux écrans : session, droits illisibles, trop de demandes. */
function codeCommun({ statut, code }: RefusDeDemande): string | undefined {
  if (statut === 401) return 'session_expiree'
  if (statut === 429) return 'trop_de_requetes'
  return code
}

// Le plafond du jour et celui de la minute ont le même numéro : seule la phrase du serveur les distingue.
const estLePlafondDuJour = ({ statut, message }: RefusDeDemande): boolean => statut === 429 && Boolean(message?.includes('24 heures'))

const messageCommun = (refus: RefusDeDemande, isPt: boolean): string => messageRefusDocuments({ message: '', code: codeCommun(refus) }, isPt)

/** Pourquoi le geste n'a pas abouti, dans la langue de l'écran. */
export function raisonDuRefus(refus: RefusDeDemande, geste: 'envoi' | 'decision', isPt: boolean): string {
  if (estLePlafondDuJour(refus)) return dire(PLAFOND_DU_JOUR, isPt)
  return messageCommun(refus, isPt) || dire(REFUS[geste][refus.statut] ?? SANS_CERTITUDE[geste], isPt)
}

/** Aucune réponse, ou une panne en cours de route : seule la liste relue dira ce qui a été enregistré. */
export const estIncertain = ({ statut, code }: RefusDeDemande): boolean => !code && (statut === 0 || statut >= 500)

/** Pourquoi la liste n'a pas été lue. */
export function raisonDeLEchec(refus: RefusDeDemande | null, isPt: boolean): string {
  if (refus?.statut === 403) return isPt ? 'A sua conta não tem acesso aos pedidos de cotação.' : "Votre compte n'a pas accès aux demandes de prix."
  return (refus && messageCommun(refus, isPt)) || (isPt ? 'Verifique a ligação e tente novamente.' : 'Vérifiez la connexion, puis réessayez.')
}
