import { METIERS_RECHERCHES } from '@/lib/marches/recrutement'
import type { CandidatLu, Certification, OffreLue, StatutCandidat, StatutOffre } from '@/lib/marches/offres-publiees'
import type { TeinteTuile, TonStatut } from '../commun/Etiquettes'
import { ABSENT, euros } from '../commun/formats'
import { metierDe, type Metier } from '../commun/metiers'

type Mots = Readonly<{ fr: string; pt: string }>
export const dire = ({ fr, pt }: Mots, isPt: boolean): string => (isPt ? pt : fr)

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Recrutar subempreiteiros' : 'Recruter des sous-traitants')
export const publierUneOffre = (isPt: boolean): string => (isPt ? 'Publicar uma oferta' : 'Publier une offre')

/** `couleur` : celle de la pastille de l'indicateur. */
export const STATUTS: Readonly<Record<StatutOffre, { nom: Mots; ton: TonStatut; couleur: string }>> = {
  ouverte: { nom: { fr: 'Ouverte', pt: 'Aberta' }, ton: 'ok', couleur: 'g' },
  analyse: { nom: { fr: 'En analyse', pt: 'Em análise' }, ton: 'warn', couleur: 'a' },
  attribuee: { nom: { fr: 'Attribuée', pt: 'Adjudicada' }, ton: 'ok', couleur: 'b' },
  cloturee: { nom: { fr: 'Clôturée', pt: 'Encerrada' }, ton: 'mute', couleur: 'n' },
  annulee: { nom: { fr: 'Annulée', pt: 'Anulada' }, ton: 'mute', couleur: 'n' },
}

/** Une candidature en attente ne porte pas d'étiquette : ses boutons le disent. */
export const REPONSES: Readonly<Record<Exclude<StatutCandidat, 'attente'>, { nom: Mots; ton: TonStatut }>> = {
  acceptee: { nom: { fr: 'Acceptée', pt: 'Aceite' }, ton: 'ok' },
  refusee: { nom: { fr: 'Refusée', pt: 'Recusada' }, ton: 'bad' },
  retiree: { nom: { fr: 'Retirée', pt: 'Retirada' }, ton: 'mute' },
}

export const CERTIFICATIONS: Readonly<Record<Certification, { nom: Mots; teinte: TeinteTuile }>> = {
  rc: { nom: { fr: 'RC professionnelle', pt: 'RC profissional' }, teinte: 't' },
  decennale: { nom: { fr: 'Assurance décennale', pt: 'Seguro decenal' }, teinte: 'g' },
  qualibat: { nom: { fr: 'Qualibat', pt: 'Qualibat' }, teinte: 'v' },
}

export const TYPES: readonly { id: string; nom: Mots }[] = [
  { id: 'sous_traitance_complete', nom: { fr: 'Sous-traitance complète', pt: 'Subempreitada completa' } },
  { id: 'renfort_equipe', nom: { fr: "Renfort d'équipe", pt: 'Reforço de equipa' } },
]

export const URGENCES: readonly { id: string; nom: Mots }[] = [
  { id: 'normal', nom: { fr: 'Normal', pt: 'Normal' } },
  { id: 'urgent', nom: { fr: 'Urgent', pt: 'Urgente' } },
  { id: 'emergency', nom: { fr: 'Urgence absolue', pt: 'Emergência' } },
]

const nomDans = (choix: readonly { id: string; nom: Mots }[], id: string, isPt: boolean): string => {
  const trouve = choix.find((c) => c.id === id)
  return trouve ? dire(trouve.nom, isPt) : ''
}
export const nomDuType = (id: string, isPt: boolean): string => nomDans(TYPES, id, isPt)
export const nomDeLUrgence = (id: string, isPt: boolean): string => (id === 'normal' ? '' : nomDans(URGENCES, id, isPt))

export function nomDuMetier(id: string, isPt: boolean): string {
  const metier = METIERS_RECHERCHES.find((m) => m.id === id)
  if (!metier) return ABSENT
  return isPt ? metier.labelPt : metier.label
}

export function budgetEnMots({ budgetMin, budgetMax }: OffreLue, isPt: boolean): string {
  if (budgetMin !== null && budgetMin === budgetMax) return euros(budgetMin)
  if (budgetMin !== null && budgetMax !== null) return `${euros(budgetMin)} ${isPt ? 'a' : 'à'} ${euros(budgetMax)}`
  if (budgetMin !== null) return `${isPt ? 'A partir de' : 'À partir de'} ${euros(budgetMin)}`
  if (budgetMax !== null) return `${isPt ? 'Até' : "Jusqu'à"} ${euros(budgetMax)}`
  return isPt ? 'Valor a definir' : 'Montant à définir'
}

/** Icône et couleur d'un métier, les mêmes dans les deux langues. */
export const reperesDuMetier = (id: string): Metier => metierDe(nomDuMetier(id, false))

export const nomDuCandidat = ({ nom }: Pick<CandidatLu, 'nom'>, isPt: boolean): string => nom || (isPt ? 'Empresa sem nome' : 'Entreprise sans nom')
