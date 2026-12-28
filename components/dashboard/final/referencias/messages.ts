import type { IssueReference } from '@/lib/references-chantier'
import { NON_ENREGISTRE } from '../commun/stockage'
import { entreGuillemets } from './lignes'

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Referências de obra' : 'Références de chantier')

const RAISONS: Readonly<Record<Exclude<IssueReference, 'ajoutée' | 'non gardée'>, { pt: string; fr: string }>> = {
  format: { pt: 'Formato não aceite: use uma imagem JPEG, PNG, WebP ou GIF (HEIC não).', fr: 'Format non accepté : utilisez une image JPEG, PNG, WebP ou GIF (pas HEIC).' },
  taille: { pt: 'A fotografia tem mais de 10 MB: escolha uma mais leve.', fr: 'La photo dépasse 10 Mo : choisissez-en une plus légère.' },
  cadence: { pt: 'Demasiados envios num minuto. Aguarde um minuto.', fr: "Trop d'envois en une minute. Patientez une minute." },
  session: { pt: 'A sessão expirou. Inicie sessão novamente.', fr: 'La session a expiré. Reconnectez-vous.' },
  interdit: { pt: 'A sua conta não permite adicionar fotografias.', fr: "Votre compte ne permet pas d'ajouter de photo." },
  serveur: { pt: 'O servidor não guardou a fotografia. Tente novamente.', fr: "Le serveur n'a pas enregistré la photo. Réessayez." },
  réseau: { pt: 'Sem ligação: a fotografia não foi enviada. Tente novamente.', fr: "Connexion coupée : la photo n'est pas partie. Réessayez." },
}

/** Pourquoi la référence n'a pas été ajoutée. */
export function raisonDuRefus(issue: Exclude<IssueReference, 'ajoutée'>, isPt: boolean): string {
  const raison = issue === 'non gardée' ? NON_ENREGISTRE : RAISONS[issue]
  return raison[isPt ? 'pt' : 'fr']
}

/** La même chose hors de la fenêtre, avec le nom du fichier en cause. */
export const refusDeLaPhoto = (nom: string, issue: Exclude<IssueReference, 'ajoutée'>, isPt: boolean): string =>
  `${entreGuillemets(nom, isPt)}${isPt ? '' : ' '}: ${raisonDuRefus(issue, isPt)}`
