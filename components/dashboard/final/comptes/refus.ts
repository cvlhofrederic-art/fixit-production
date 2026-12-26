import { MESSAGES_EQUIPE, type ReponseEquipe, type TexteBilingue } from '@/lib/btp/comptes-equipe'

/** Refus sans code, d'après leur numéro : le serveur ne les explique qu'en français, ou en anglais. */
const REFUS: Readonly<Record<number, TexteBilingue>> = {
  0: {
    pt: 'O servidor não respondeu. Verifique a ligação à internet, e depois a lista das contas antes de recomeçar.',
    fr: "Le serveur n'a pas répondu. Vérifiez votre connexion internet, puis la liste des comptes avant de recommencer.",
  },
  400: { pt: 'O servidor recusou estes dados: nada foi guardado. Verifique os campos.', fr: "Le serveur a refusé ces informations : rien n'a été enregistré. Vérifiez les champs." },
  401: { pt: 'A sua sessão terminou. Inicie sessão de novo.', fr: 'Votre session est terminée. Reconnectez-vous.' },
  403: { pt: 'A sua conta não tem permissão para fazer esta alteração.', fr: "Votre compte n'a pas le droit de faire ce changement." },
  404: { pt: 'Esta conta já não existe.', fr: "Ce compte n'existe plus." },
  429: { pt: 'Demasiados pedidos seguidos. Aguarde um minuto.', fr: 'Trop de demandes à la suite. Attendez une minute.' },
}
const PLAFOND_DU_JOUR: TexteBilingue = {
  pt: 'O limite de convites em 24 horas foi atingido. Tente novamente amanhã.', fr: "Le nombre d'invitations possible en 24 heures est atteint. Réessayez demain.",
}
const PANNE: TexteBilingue = { pt: 'Ocorreu um erro no servidor. Tente novamente dentro de instantes.', fr: 'Une erreur est survenue sur le serveur. Réessayez dans un instant.' }

function texteDuRefus({ statut, corps }: ReponseEquipe): TexteBilingue {
  const connu = corps.code ? MESSAGES_EQUIPE[corps.code] : undefined
  if (connu) return connu
  // Le plafond du jour et celui de la minute ont le même numéro : seule la phrase du serveur les distingue.
  if (statut === 429 && corps.error?.includes('24 heures')) return PLAFOND_DU_JOUR
  return REFUS[statut] ?? PANNE
}

/** Pourquoi le serveur a refusé, dans la langue de l'écran. */
export const raisonDuRefus = (reponse: ReponseEquipe, isPt: boolean): string => texteDuRefus(reponse)[isPt ? 'pt' : 'fr']

/** Refus d'écrire sur un compte que la liste relue ne contient plus. */
export const COMPTE_DISPARU: ReponseEquipe = { reussi: false, statut: 404, corps: {} }

/** Compte supprimé entre-temps, ou demande restée sans réponse et peut-être faite : seule une liste relue le dira. */
export const listeDouteuse = ({ statut }: ReponseEquipe): boolean => statut === 404 || statut === 0
