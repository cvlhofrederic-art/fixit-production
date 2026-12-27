import { cleDate, dateValide } from '@/lib/agenda/dates'
import type { Certification } from '@/lib/marches/offres-publiees'
import type { SaisieDeLOffre } from '@/lib/marches/recrutement'
import type { Faute } from '../commun/useSaisie'

/** Limites de la route. */
export const LETTRES = { titre: { min: 5, max: 200 }, description: { min: 20, max: 5000 }, ville: { min: 2, max: 200 } } as const
const PERSONNES_AU_PLUS = 100
const MONTANT_AU_PLUS = 10_000_000
/** Le temps laissé pour répondre, proposé d'avance. */
const JOURS_POUR_REPONDRE = 10

/** Ce qui se tape ; les certifications se cochent à part. */
export type TextesDeLOffre = Omit<SaisieDeLOffre, 'require_rc_pro' | 'require_decennale' | 'require_qualibat'>

export interface OffreEnSaisie {
  textes: TextesDeLOffre
  certifications: ReadonlySet<Certification>
}

export function offreVide(): OffreEnSaisie {
  const limite = new Date()
  limite.setDate(limite.getDate() + JOURS_POUR_REPONDRE)
  return {
    textes: {
      title: '', description: '', category: '', mission_type: '', location_city: '', location_postal: '', location_address: '', budget_min: '', budget_max: '',
      start_date: '', duration_text: '', deadline: cleDate(limite), urgency: 'normal', nb_intervenants_souhaite: '',
    },
    certifications: new Set(),
  }
}

type Champ = keyof TextesDeLOffre
type Refus = [champ: Champ, fr: string, pt: string]

const OBLIGATOIRES: readonly Refus[] = [
  ['title', 'Indiquez le titre de la mission', 'Indique o título da missão'],
  ['description', 'Indiquez la description détaillée', 'Indique a descrição detalhada'],
  ['category', 'Indiquez la spécialité', 'Indique a especialidade'],
  ['mission_type', 'Indiquez le type de mission', 'Indique o tipo de missão'],
  ['location_city', 'Indiquez la ville du chantier', 'Indique a cidade da obra'],
  ['deadline', 'Indiquez la date limite de candidature', 'Indique a data limite de candidatura'],
]
const MINIMUMS = { title: LETTRES.titre.min, description: LETTRES.description.min, location_city: LETTRES.ville.min }
const COURTS: readonly [champ: keyof typeof MINIMUMS, fr: string, pt: string][] = [
  ['title', `Le titre doit compter au moins ${LETTRES.titre.min} caractères`, `O título deve ter pelo menos ${LETTRES.titre.min} caracteres`],
  ['description', `La description doit compter au moins ${LETTRES.description.min} caractères`, `A descrição deve ter pelo menos ${LETTRES.description.min} caracteres`],
  ['location_city', 'Vérifiez la ville du chantier', 'Verifique a cidade da obra'],
]
const NOMBRES: readonly Refus[] = [
  ['nb_intervenants_souhaite', 'Vérifiez le nombre de professionnels', 'Verifique o número de profissionais'],
  ['budget_min', 'Vérifiez le montant minimum', 'Verifique o valor mínimo'],
  ['budget_max', 'Vérifiez le montant maximum', 'Verifique o valor máximo'],
]
const DEBUT: Refus = ['start_date', 'Vérifiez la date de début', 'Verifique a data de início']
const LIMITE: Refus = ['deadline', 'Vérifiez la date limite de candidature', 'Verifique a data limite de candidatura']
const DEPASSEE: Refus = ['deadline', 'La date limite de candidature est déjà passée', 'A data limite de candidatura já passou']
const INVERSES: Refus = ['budget_min', 'La valeur minimale est supérieure à la maximale', 'O valor mínimo é superior ao máximo']

function nombreRefuse(champ: Champ, texte: string): boolean {
  if (!texte) return false
  const valeur = Number(texte)
  if (champ === 'nb_intervenants_souhaite') return !Number.isInteger(valeur) || valeur < 1 || valeur > PERSONNES_AU_PLUS
  return !(valeur >= 0 && valeur <= MONTANT_AU_PLUS)
}

const dateRefusee = (date: string): boolean => date !== '' && !dateValide(date)

/** Premier champ à corriger, avant d'envoyer : le serveur, lui, répond « Données invalides » sans dire lequel. */
export function fauteDeLOffre(textes: TextesDeLOffre, illisible: (champ: Champ) => boolean, aujourdhui: string, isPt: boolean): Faute<TextesDeLOffre> | undefined {
  const { budget_min: min, budget_max: max, deadline: limite, start_date: debut } = textes
  const controles: (Refus | false | undefined)[] = [
    OBLIGATOIRES.find(([champ]) => !textes[champ].trim() && !illisible(champ)),
    COURTS.find(([champ]) => textes[champ].trim().length < MINIMUMS[champ]),
    (illisible('deadline') || dateRefusee(limite)) && LIMITE,
    limite < aujourdhui && DEPASSEE,
    (illisible('start_date') || dateRefusee(debut)) && DEBUT,
    NOMBRES.find(([champ]) => illisible(champ) || nombreRefuse(champ, textes[champ])),
    Boolean(min && max) && Number(min) > Number(max) && INVERSES,
  ]
  const refus = controles.find(Boolean)
  if (!refus) return undefined
  const [champ, fr, pt] = refus
  return { champ, message: isPt ? pt : fr }
}

/** Ce qui part : sans espaces autour, et Qualibat seulement où il existe. */
export function offreAEnvoyer({ textes, certifications }: OffreEnSaisie, enFrance: boolean): SaisieDeLOffre {
  const net = Object.fromEntries(Object.entries(textes).map(([nom, texte]) => [nom, texte.trim()])) as unknown as TextesDeLOffre
  return {
    ...net, require_rc_pro: certifications.has('rc'), require_decennale: certifications.has('decennale'), require_qualibat: enFrance && certifications.has('qualibat'),
  }
}
