import { INSECABLE } from '../commun/formats'
import { DEUX_JOURS, heureA } from './creneaux'
import { minutesDe } from '../agenda/lignes'

interface Reponse { nom: string; texte: string }

const REPONSES_PT: readonly Reponse[] = [
  { nom: 'A caminho', texte: 'Bom dia, estamos a caminho. Chegamos dentro de 20 minutos.' },
  { nom: 'Terminado', texte: 'A intervenção ficou terminada. Qualquer questão, estamos ao dispor.' },
  { nom: 'Orçamento enviado', texte: 'Enviámos o orçamento por e-mail. Fico a aguardar a sua resposta.' },
  { nom: 'Fotos enviadas', texte: 'Seguem as fotos do antes e depois da intervenção.' },
]
const REPONSES_FR: readonly Reponse[] = [
  { nom: 'En route', texte: 'Bonjour, nous sommes en route. Nous arrivons dans 20 minutes.' },
  { nom: 'Terminé', texte: "L'intervention est terminée. Pour toute question, nous restons à votre disposition." },
  { nom: 'Devis envoyé', texte: "Nous avons envoyé le devis par e-mail. J'attends votre réponse." },
  { nom: 'Photos envoyées', texte: "Voici les photos avant et après l'intervention." },
]
/** En plus pour un particulier, chez qui l'on intervient. */
const PARTICULIER_PT: readonly Reponse[] = [
  { nom: 'Problema encontrado', texte: 'Encontrámos um problema durante a intervenção. Ligo-lhe para falarmos.' },
  { nom: 'Acesso necessário', texte: 'Precisamos de aceder ao local. Quando nos pode abrir a porta?' },
]
const PARTICULIER_FR: readonly Reponse[] = [
  { nom: 'Problème rencontré', texte: "Nous avons rencontré un problème pendant l'intervention. Je vous appelle pour en parler." },
  { nom: 'Accès requis', texte: `Nous avons besoin d'accéder au logement. Quand pouvez-vous nous ouvrir${INSECABLE}?` },
]

export function reponsesRapides(particulier: boolean, isPt: boolean): readonly Reponse[] {
  const [pourTous, enPlus] = isPt ? [REPONSES_PT, PARTICULIER_PT] : [REPONSES_FR, PARTICULIER_FR]
  return particulier ? [...pourTous, ...enPlus] : pourTous
}

const TEXTES_RAPIDES = new Set([REPONSES_PT, REPONSES_FR, PARTICULIER_PT, PARTICULIER_FR].flatMap((reponses) => reponses.map(({ texte }) => texte)))

/** Le champ après un clic sur une réponse rapide : elle remplace la précédente, mais s'ajoute à ce qui a été tapé. */
export function avecLaReponse(champ: string, texte: string): string {
  const tape = champ.trim()
  return tape === '' || TEXTES_RAPIDES.has(tape) ? texte : `${tape} ${texte}`
}

export interface Duree {
  id: string
  minutes: number
  pt: string
  fr: string
}

const DEMI_JOURNEE: Duree = { id: 'demi', minutes: 240, pt: '½ dia', fr: '½ journée' }
/** Durées qu'un ordre peut bloquer dans l'agenda : celles que le serveur connaît déjà, une journée valant huit heures. */
export const DUREES: readonly Duree[] = [
  { id: '30', minutes: 30, pt: '30 min', fr: '30 min' },
  { id: '60', minutes: 60, pt: '1 h', fr: '1 h' },
  { id: '90', minutes: 90, pt: '1 h 30', fr: '1 h 30' },
  { id: '120', minutes: 120, pt: '2 h', fr: '2 h' },
  { id: '180', minutes: 180, pt: '3 h', fr: '3 h' },
  { id: '240', minutes: 240, pt: '4 h', fr: '4 h' },
  DEMI_JOURNEE,
  { id: 'jour', minutes: 480, pt: 'Dia inteiro', fr: 'Journée entière' },
  { id: 'deux', minutes: DEUX_JOURS, pt: '2 dias', fr: '2 jours' },
]
export const DUREE_DE_DEPART = DEMI_JOURNEE
const UNE_NUIT = 24 * 60

/** Ce qu'un ordre accepté prend dans l'agenda ; l'heure seule si sa durée n'est pas connue. */
export function creneauDeLOrdre({ heure, minutes }: Readonly<{ heure: string; minutes: number }>, isPt: boolean): string {
  const duree = DUREES.find((une) => une.minutes === minutes)
  return heure && duree ? creneauEnMots(heure, duree, isPt) : heure
}

/** « 10:00 → 14:00 » : ce que l'ordre prendra dans l'agenda. */
export function creneauEnMots(heure: string, { minutes, pt, fr }: Duree, isPt: boolean): string {
  if (minutes >= DEUX_JOURS) return `${heure}, ${isPt ? pt : fr}`
  const fin = minutesDe(heure) + minutes
  const lendemain = isPt ? ' do dia seguinte' : ' le lendemain'
  return `${heure} → ${heureA(fin)}${fin >= UNE_NUIT ? lendemain : ''}`
}
