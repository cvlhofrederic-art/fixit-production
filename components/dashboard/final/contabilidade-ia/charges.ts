import { BookOpen, Calculator, House, Monitor, Phone, Receipt, ShieldCheck, Truck, type LucideIcon } from 'lucide-react'
import { chargeParMois, totalMensuelDesCharges, type ChargeFixe } from '@/lib/btp/compta-btp'
import { somme } from '@/lib/btp/painel'
import { cleDate } from '@/lib/agenda/dates'
import { periodesFraisStructure, tauxFraisStructure, type PeriodeFraisStructure } from '@/lib/rentabilite/periode-frais-structure'
import type { TeinteTuile } from '../commun/Etiquettes'
import { nombreSur, type LigneCompta } from './lignes'

interface Categorie { pt: string; fr: string; icone: LucideIcon; teinte: TeinteTuile }

const assurance = { icone: ShieldCheck, teinte: 't' } as const
const vehicule = { icone: Truck, teinte: 'b' } as const

/** Les dix catégories que la base accepte. */
export const CATEGORIES: Readonly<Record<string, Categorie>> = {
  decennale: { pt: 'Seguro decenal', fr: 'Assurance décennale', ...assurance },
  rc_pro: { pt: 'Seguro RC', fr: 'Assurance RC', ...assurance },
  loyer: { pt: 'Renda', fr: 'Loyer', icone: House, teinte: 'p' },
  leasing: { pt: 'Leasing', fr: 'Leasing', ...vehicule },
  vehicule: { pt: 'Veículos', fr: 'Véhicules', ...vehicule },
  comptabilite: { pt: 'Contabilidade', fr: 'Comptabilité', icone: Calculator, teinte: 'v' },
  telephone: { pt: 'Telecomunicações', fr: 'Télécommunications', icone: Phone, teinte: 'g' },
  logiciel: { pt: 'Software', fr: 'Logiciel', icone: Monitor, teinte: 'b' },
  formation: { pt: 'Formação', fr: 'Formation', icone: BookOpen, teinte: 'a' },
  autre: { pt: 'Outro', fr: 'Autre', icone: Receipt, teinte: 'y' },
}

/** `couleur` : celle de sa part dans la répartition par jour. */
export interface Groupe { pt: string; fr: string; couleur: string; categories: readonly string[] }

export const GROUPES: readonly Groupe[] = [
  { pt: 'Seguros', fr: 'Assurances', couleur: 'tx', categories: ['decennale', 'rc_pro'] },
  { pt: 'Instalações e veículos', fr: 'Locaux et véhicules', couleur: 'bx', categories: ['loyer', 'leasing', 'vehicule'] },
  { pt: 'Administrativo', fr: 'Administratif', couleur: 'vx', categories: ['comptabilite', 'telephone', 'logiciel', 'formation'] },
  { pt: 'Outros', fr: 'Autres', couleur: 'yx', categories: ['autre'] },
]

export const FREQUENCES: Readonly<Record<string, { pt: string; fr: string }>> = {
  mensuel: { pt: 'Mensal', fr: 'Mensuel' },
  trimestriel: { pt: 'Trimestral', fr: 'Trimestriel' },
  annuel: { pt: 'Anual', fr: 'Annuel' },
}

/** Une charge prête à montrer, ramenée au mois. */
export interface LigneDeCharge extends ChargeFixe { parMois: number }

/** De la plus chère à la moins chère. Une catégorie inconnue se range avec les autres. */
export function lignesDesCharges(brutes: readonly (Partial<ChargeFixe> | null)[]): LigneDeCharge[] {
  return brutes.filter((brute): brute is Partial<ChargeFixe> & { id: string } => typeof brute?.id === 'string').map((brute) => {
    const charge = {
      id: brute.id, label: String(brute.label ?? '').trim(), montant: nombreSur(brute.montant), frequence: String(brute.frequence),
      categorie: brute.categorie !== undefined && Object.hasOwn(CATEGORIES, brute.categorie) ? brute.categorie : 'autre',
    }
    return { ...charge, parMois: chargeParMois(charge) }
  }).sort((a, b) => b.parMois - a.parMois)
}

export const totalDesCharges = (lignes: readonly LigneDeCharge[]): number => somme([totalMensuelDesCharges(lignes)])

export const lignesDuGroupe = ({ categories }: Groupe, lignes: readonly LigneDeCharge[]): LigneDeCharge[] => lignes.filter(({ categorie }) => categories.includes(categorie))

export interface TauxDeStructure extends PeriodeFraisStructure {
  /** En % de la facturation de la période ; null si elle est nulle. */
  taux: number | null
  /** Charges fixes de la période. */
  charges: number
  /** Chantiers dont la facturation est inconnue : elle manque au diviseur, le vrai taux est donc plus bas. */
  sansFacturation: number
}

/** Charges fixes des douze derniers mois, ou depuis le premier chantier s'il est plus récent, sur la facturation des chantiers de ces mois-là, par la règle de Rentabilité : tous les chantiers ouvrent la période, même sans montant. */
export function tauxDeStructure(parMois: number, lignes: readonly LigneCompta[], aujourdhui: Date): TauxDeStructure {
  const jour = (date: Date | null) => (date ? cleDate(date) : '')
  // Un chantier en cours qui ne rapporte rien : sa période est celle des douze derniers mois, sans rien ajouter à leur facturation.
  const temoin = { id: '', statut: 'En cours', ca: 0 }
  // La règle étale la facturation jusqu'à la fin du chantier ; celle de cet écran s'arrête à aujourd'hui, sa durée aussi.
  const arretee = (fin: Date | null) => (fin && fin > aujourdhui ? aujourdhui : fin)
  const obras = lignes.map(({ id, statut, depuis, fin, facture }) => ({ id, statut, dateDebut: jour(depuis), dateFin: jour(arretee(fin)), ca: facture ?? 0 }))
  const periode = periodesFraisStructure([...obras, temoin], cleDate(aujourdhui)).get('') ?? { mois: 12, caPeriode: 0 }
  const sansFacturation = lignes.filter(({ facture }) => facture === null).length
  return { ...periode, sansFacturation, charges: somme([parMois * periode.mois]), taux: periode.caPeriode > 0 ? tauxFraisStructure(parMois, periode) * 100 : null }
}
