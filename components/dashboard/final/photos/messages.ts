import type { IssueGeste } from '@/hooks/dashboard/usePhotosChantier'
import type { IssueEnvoi } from '@/lib/photos-chantier'
import { compte } from '../commun/formats'

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Fotos de obra' : 'Photos de chantier')

export const sessionExpiree = (isPt: boolean): string => (isPt ? 'A sessão expirou. Inicie sessão novamente.' : 'La session a expiré. Reconnectez-vous.')

/** Pourquoi une photo n'a pas été modifiée. Un compte sans droit ne l'aura pas davantage au prochain essai. */
export function messageDuRefus(issue: Exclude<IssueGeste, 'fait'>, isPt: boolean): string {
  if (issue === 'session') return sessionExpiree(isPt)
  if (issue === 'interdit') return isPt ? 'A sua conta não permite alterar as fotos.' : 'Votre compte ne permet pas de modifier les photos.'
  if (issue === 'introuvable') return isPt ? 'Esta foto já não existe: foi eliminada entretanto.' : "Cette photo n'existe plus : elle a été supprimée entre-temps."
  if (issue === 'sans réponse') {
    return isPt ? 'Sem resposta do servidor. Verifique a ligação e tente novamente.' : 'Le serveur ne répond pas. Vérifiez la connexion, puis réessayez.'
  }
  return isPt ? 'A alteração não foi guardada. Tente novamente dentro de momentos.' : "Le changement n'a pas été enregistré. Réessayez dans un instant."
}

const RAISONS: Readonly<Record<Exclude<IssueEnvoi, 'ajoutée'>, { pt: string; fr: string }>> = {
  type: { pt: 'não é uma imagem', fr: "ce n'est pas une image" },
  format: { pt: 'formato não aceite: use JPEG, PNG, GIF ou WebP (HEIC não)', fr: "format non accepté : utilisez JPEG, PNG, GIF ou WebP (pas HEIC)" },
  taille: { pt: 'mais de 15 MB', fr: 'plus de 15 Mo' },
  cadence: { pt: 'demasiados envios num minuto: volte a enviar daqui a um minuto', fr: "trop d'envois en une minute : renvoyez dans une minute" },
  session: { pt: 'a sessão expirou, inicie sessão novamente', fr: 'la session a expiré, reconnectez-vous' },
  refus: { pt: 'a sua conta não permite adicionar fotos', fr: "votre compte ne permet pas d'ajouter de photos" },
  serveur: { pt: 'o servidor não a guardou: tente novamente', fr: "le serveur ne l'a pas enregistrée : réessayez" },
  réseau: { pt: 'sem ligação: tente novamente', fr: 'connexion coupée : réessayez' },
}

export interface FichierTraite {
  fichier: Pick<File, 'name'>
  issue: IssueEnvoi
}

/** Sous Windows, le navigateur ne reconnaît pas une photo d'iPhone : elle n'est pas « une image », mais d'un format refusé. */
const raisonDe = ({ fichier, issue }: FichierTraite): IssueEnvoi => (issue === 'type' && /\.hei[cf]$/i.test(fichier.name) ? 'format' : issue)

/** Un message par raison, avec le nom de chaque fichier refusé : « plan.pdf : ce n'est pas une image ». */
export function refusDesFichiers(issues: readonly FichierTraite[], isPt: boolean): string[] {
  const parRaison = new Map<Exclude<IssueEnvoi, 'ajoutée'>, string[]>()
  for (const traite of issues) {
    const raison = raisonDe(traite)
    if (raison !== 'ajoutée') parRaison.set(raison, [...(parRaison.get(raison) ?? []), traite.fichier.name])
  }
  return [...parRaison].map(([issue, noms]) => `${noms.join(', ')}${isPt ? ':' : ' :'} ${RAISONS[issue][isPt ? 'pt' : 'fr']}`)
}

export const photosAjoutees = (nombre: number, isPt: boolean): string =>
  (isPt ? compte(nombre, 'foto adicionada', 'fotos adicionadas', isPt) : compte(nombre, 'photo ajoutée', 'photos ajoutées', isPt))
