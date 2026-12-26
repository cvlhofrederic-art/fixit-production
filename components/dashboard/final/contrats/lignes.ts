import type { ContratLu } from '@/hooks/dashboard/useContrats'
import { dateValide } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { periodiciteDuContrat, referenceContrat, type CleStatutContrat, type CleTypeContrat, type ContratItem } from '@/lib/contrats'
import type { Categorie, TonStatut } from '../commun/Etiquettes'
import { ABSENT, nomCourt } from '../commun/formats'

/** Sous-traitance d'un chantier, telle que le module Sous-traitance l'enregistre. */
export interface SousTraitance {
  id: string
  entreprise: string
  chantier: string
  lot: string
  montantMarche: number
  /** `en_attente`, `agréé` ou `refusé`. */
  statut: string
  dateAgrement?: string
  created_at?: string | null
}

/** Où en est un contrat. Une sous-traitance est en révision tant qu'elle n'est ni agréée ni refusée. */
export type EtatContrat = CleStatutContrat | 'revision' | 'refuse'

interface NomDeLEtat {
  pt: string
  fr: string
  /** Étiquette du tableau. */
  ton: TonStatut
  /** Pastille de l'indicateur. */
  pastille: string
}

/** Dans l'ordre des pastilles de l'indicateur. */
export const ETATS: Readonly<Record<EtatContrat, NomDeLEtat>> = {
  actif: { pt: 'Ativo', fr: 'Actif', ton: 'ok', pastille: 'g' },
  revision: { pt: 'Em revisão', fr: 'En révision', ton: 'warn', pastille: 'a' },
  enRenouvellement: { pt: 'Em renovação', fr: 'En renouvellement', ton: 'warn', pastille: 'a' },
  suspendu: { pt: 'Suspenso', fr: 'Suspendu', ton: 'warn', pastille: 'a' },
  expireStat: { pt: 'Expirado', fr: 'Expiré', ton: 'bad', pastille: 'r' },
  refuse: { pt: 'Recusado', fr: 'Refusé', ton: 'bad', pastille: 'n' },
}

interface NomDuType {
  pt: string
  fr: string
  /** Intitulé d'un contrat qui n'en a pas : en portugais, puis en français. */
  contrat: readonly [pt: string, fr: string]
  /** Étiquette du tableau. */
  teinte: Parameters<typeof Categorie>[0]['teinte']
  /** Part de l'indicateur. */
  part: string
}

const SANS_TYPE = ['Contrato', 'Contrat'] as const

export const TYPES: Readonly<Record<CleTypeContrat, NomDuType>> = {
  sousTraitanceFilter: { pt: 'Subempreitada', fr: 'Sous-traitance', contrat: ['Contrato de subempreitada', 'Contrat de sous-traitance'], teinte: 'amber', part: 'ax' },
  prestation: { pt: 'Prestação', fr: 'Prestation', contrat: ['Contrato de prestação de serviços', 'Contrat de prestation'], teinte: 'blue', part: 'bx' },
  maintenance: { pt: 'Manutenção', fr: 'Maintenance', contrat: ['Contrato de manutenção', 'Contrat de maintenance'], teinte: 'violet', part: 'vx' },
  assurance: { pt: 'Seguro', fr: 'Assurance', contrat: ['Contrato de seguro', "Contrat d'assurance"], teinte: 'teal', part: 'tx' },
  location: { pt: 'Arrendamento', fr: 'Location', contrat: ['Contrato de arrendamento', 'Contrat de location'], teinte: 'pink', part: 'px' },
  autre: { pt: 'Outro', fr: 'Autre', contrat: SANS_TYPE, teinte: 'yellow', part: 'yx' },
}

/** Une ligne de l'écran : un contrat enregistré ici, ou la sous-traitance d'un chantier. Dates « AAAA-MM-JJ », si elles sont connues. */
export interface LigneContrat {
  id: string
  reference: string
  titre: string
  /** Travaux dont il s'agit : ils donnent l'icône. */
  objet: string
  partie: string
  type: string
  /** Absente quand le type enregistré n'est pas reconnu. */
  cleType?: CleTypeContrat
  montant?: number
  periodicite: string
  debut?: string
  fin?: string
  statut: string
  /** Absent quand le statut enregistré n'est pas reconnu. */
  etat?: EtatContrat
  /** Instant de la création, pour l'ordre de la liste. */
  creation: number
  /** Absent pour une sous-traitance : son contrat est tenu dans son module, sans PDF ici. */
  contrat?: ContratItem
}

const jour = (valeur: string | undefined): string | undefined => (valeur && dateValide(valeur) ? valeur : undefined)
const instant = (valeur: string | null | undefined): number => (valeur && Date.parse(valeur)) || 0

/** Contrat enregistré dans cet écran. Il est expiré dès que sa date de fin est passée, quel que soit le statut noté. */
function ligneDuContrat(contrat: ContratLu, aujourdhui: string, isPt: boolean): LigneContrat {
  const { cleType, cleStatut, montant } = contrat
  const fin = jour(contrat.dateFin)
  const etat = fin && fin < aujourdhui ? 'expireStat' : cleStatut
  const langue = isPt ? 'pt' : 'fr'
  const titre = contrat.titre || (cleType ? TYPES[cleType].contrat : SANS_TYPE)[isPt ? 0 : 1]
  return {
    id: contrat.id, reference: referenceContrat(contrat), titre, objet: titre, partie: contrat.client || ABSENT,
    type: cleType ? TYPES[cleType][langue] : String(contrat.type || ABSENT), cleType,
    montant: montant && Number.isFinite(Number(montant)) ? Number(montant) : undefined, periodicite: periodiciteDuContrat(contrat.periodicite, isPt),
    debut: jour(contrat.dateDebut), fin, statut: etat ? ETATS[etat][langue] : String(contrat.statut || ABSENT), etat,
    creation: instant(contrat.createdAt), contrat,
  }
}

const ETAT_DE_LA_SOUS_TRAITANCE: Readonly<Record<string, EtatContrat>> = { agréé: 'actif', refusé: 'refuse' }

function ligneDeLaSousTraitance(sousTraitance: SousTraitance, isPt: boolean): LigneContrat {
  const { id, entreprise, chantier, lot, montantMarche, statut, dateAgrement, created_at } = sousTraitance
  const etat = ETAT_DE_LA_SOUS_TRAITANCE[statut] ?? 'revision'
  const langue = isPt ? 'pt' : 'fr'
  const type = TYPES.sousTraitanceFilter[langue]
  const creation = instant(created_at)
  const objet = lot || nomCourt(chantier)
  return {
    id: `dc4-${id}`, reference: referenceContrat({ id }), titre: objet ? `${type} · ${objet}` : type, objet, partie: entreprise || ABSENT,
    type, cleType: 'sousTraitanceFilter', montant: montantMarche || undefined, periodicite: periodiciteDuContrat('unique', isPt),
    debut: jour(dateAgrement) ?? (creation ? jourLocal(new Date(creation)) : undefined), statut: ETATS[etat][langue], etat, creation,
  }
}

/** Contrats de la société, le dernier créé en tête : ceux de cet écran et ceux du module Sous-traitance. */
export function lignesDesContrats(
  contrats: readonly ContratLu[], sousTraitances: readonly SousTraitance[], aujourdhui: string, isPt: boolean,
): LigneContrat[] {
  return [
    ...contrats.map((contrat) => ligneDuContrat(contrat, aujourdhui, isPt)),
    ...sousTraitances.map((sousTraitance) => ligneDeLaSousTraitance(sousTraitance, isPt)),
  ].sort((a, b) => b.creation - a.creation)
}
