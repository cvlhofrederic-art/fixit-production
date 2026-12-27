/**
 * Sous-traitance d'une société BTP (« subempreitadas ») : le contrat d'un sous-traitant, son agrément et la fiche qui se
 * signe avec lui. Logique pure, partagée par l'écran actuel et par le design final.
 */

import type { Country } from '@/lib/config/companyTypes'
import { TAUX_TVA_PROPOSES } from '@/lib/tva-calculator'
import { jourDe, somme } from './painel'

/** Statuts d'un sous-traitant, tels qu'ils sont enregistrés. Aucun écran n'enregistre « refusé » aujourd'hui. */
export type StatutSousTraitance = 'en_attente' | 'agréé' | 'refusé'

/** Contrat d'un sous-traitant, tel que useBTPData le rend. */
export interface SousTraitance {
  id: string
  entreprise: string
  /** SIRET d'une entreprise française, NIF ou NIPC d'une portugaise. */
  siret: string
  responsable: string
  email: string
  telephone: string
  adresse: string
  /** Nom du chantier au moment de la saisie ; `chantier_id` le relie à sa fiche. */
  chantier: string
  chantier_id?: string
  lot: string
  /** Montant du contrat, hors taxes. */
  montantMarche: number
  tauxTVA: number
  statut: StatutSousTraitance
  /** Jour de l'agrément, AAAA-MM-JJ. */
  dateAgrement?: string
  dc4Genere: boolean
}

/** Ce qu'une fiche à signer reprend d'un contrat. */
export type ContratDeLaFiche = Omit<SousTraitance, 'statut' | 'chantier_id' | 'dc4Genere'>

/** Taux proposés, ceux du pays de la société ; le premier est celui d'un nouveau contrat. */
export const tauxDuPays = (pays: Country): readonly number[] => TAUX_TVA_PROPOSES[pays === 'FR' ? 'fr' : 'pt']

// ── Fiche exportée ───────────────────────────────────────────────────────────

const ttcDe = ({ montantMarche, tauxTVA }: ContratDeLaFiche): number => montantMarche * (1 + tauxTVA / 100)

// Formulaire français de déclaration d'un sous-traitant, toujours en français : seuls ses nombres suivent la langue de l'écran.
function lignesDuDC4(st: ContratDeLaFiche, dateLocale: string): string[] {
  const ttc = ttcDe(st)
  return [
    '═══════════════════════════════════════════════════════',
    '         DC4 — ACTE SPÉCIAL DE SOUS-TRAITANCE',
    '        (Art. 114 du Code de la commande publique)',
    '═══════════════════════════════════════════════════════',
    '', `Date : ${new Date().toLocaleDateString(dateLocale)}`,
    '', '── IDENTIFICATION DU MARCHÉ ──',
    `Chantier : ${st.chantier}`, `Lot concerné : ${st.lot}`,
    '', '── SOUS-TRAITANT DÉSIGNÉ ──',
    `Entreprise : ${st.entreprise}`, `SIRET : ${st.siret}`,
    `Représentant : ${st.responsable}`, `Adresse : ${st.adresse}`,
    `Contact : ${st.email} | ${st.telephone}`,
    '', '── CONDITIONS FINANCIÈRES ──',
    `Montant HT : ${st.montantMarche.toLocaleString(dateLocale)} €`,
    `TVA (${st.tauxTVA}%) : ${(st.montantMarche * st.tauxTVA / 100).toLocaleString(dateLocale)} €`,
    `Montant TTC : ${ttc.toLocaleString(dateLocale)} €`,
    `Date agrément : ${st.dateAgrement || '—'}`,
    '', '── PAIEMENT DIRECT ──',
    `Le sous-traitant bénéficie du paiement direct.`,
    `Caution personnelle et solidaire : ☐ OUI  ☐ NON`,
    '', '── SIGNATURES ──', '',
    'Le maître d\'ouvrage : _________________________',
    '', 'L\'entreprise principale : _________________________',
    '', 'Le sous-traitant : _________________________',
    '', '═══════════════════════════════════════════════════════',
  ]
}

// Fiche exportée en portugais. Le modèle français (DC4, article 114 du Code de la commande publique, paiement direct
// de droit) n'existe pas au Portugal : mêmes données, sans référence juridique, paiement direct et fiança à cocher.
function lignesFicheSubempreitada(st: ContratDeLaFiche): string[] {
  const ttc = ttcDe(st)
  return [
    '═══════════════════════════════════════════════════════',
    '                FICHA DE SUBEMPREITADA',
    '═══════════════════════════════════════════════════════',
    '', `Data: ${new Date().toLocaleDateString('pt-PT')}`,
    '', '── IDENTIFICAÇÃO DA OBRA ──',
    `Obra: ${st.chantier}`, `Lote: ${st.lot}`,
    '', '── SUBEMPREITEIRO ──',
    `Empresa: ${st.entreprise}`, `NIF: ${st.siret}`,
    `Representante: ${st.responsable}`, `Morada: ${st.adresse}`,
    `Contacto: ${st.email} | ${st.telephone}`,
    '', '── CONDIÇÕES FINANCEIRAS ──',
    `Montante s/ IVA: ${st.montantMarche.toLocaleString('pt-PT')} €`,
    `IVA (${st.tauxTVA}%): ${(st.montantMarche * st.tauxTVA / 100).toLocaleString('pt-PT')} €`,
    `Montante c/ IVA: ${ttc.toLocaleString('pt-PT')} €`,
    `Data de aprovação: ${st.dateAgrement || '—'}`,
    '', '── PAGAMENTO ──',
    `Pagamento direto ao subempreiteiro: ☐ SIM  ☐ NÃO`,
    `Fiança pessoal e solidária: ☐ SIM  ☐ NÃO`,
    '', '── ASSINATURAS ──', '',
    'O dono de obra: _________________________',
    '', 'O empreiteiro principal: _________________________',
    '', 'O subempreiteiro: _________________________',
    '', '═══════════════════════════════════════════════════════',
  ]
}

/** Fiche à signer avec le sous-traitant : le formulaire du pays de la société, dans sa langue, comme ses autres documents. */
export function texteDeLaFiche(st: ContratDeLaFiche, pays: Country, isPt: boolean): string {
  const langue = isPt ? 'pt-PT' : 'fr-FR'
  return (pays === 'FR' ? lignesDuDC4(st, langue) : lignesFicheSubempreitada(st)).join('\n')
}

export const fichierDeLaFiche = ({ entreprise }: ContratDeLaFiche, pays: Country): string => (
  `${pays === 'FR' ? 'DC4' : 'Ficha_subempreitada'}_${entreprise.replace(/\s+/g, '_')}.txt`)

// ── Contrat prêt à montrer ───────────────────────────────────────────────────

/** Champs lisibles, quel que soit l'état de la ligne enregistrée. `dateAgrement` : '' si inconnue. */
export interface SousTraitanceLue extends Omit<SousTraitance, 'statut'> {
  /** Null quand le statut enregistré n'est pas l'un des trois. */
  statut: StatutSousTraitance | null
  chantier_id: string
  dateAgrement: string
  ttc: number
}

const enNombre = (valeur: unknown): number => {
  const lu = typeof valeur === 'string' ? Number(valeur.replace(',', '.')) : valeur
  return typeof lu === 'number' && Number.isFinite(lu) ? lu : 0
}
const enTexte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur).trim() : '')

const STATUTS = ['en_attente', 'agréé', 'refusé'] as const

function lireContrat(ligne: Record<string, unknown>): SousTraitanceLue {
  const montantMarche = enNombre(ligne.montantMarche)
  // La colonne telle quelle : useBTPData rend 20 à la place d'un taux enregistré à 0 %.
  const tauxTVA = enNombre(ligne.taux_tva ?? ligne.tauxTVA)
  return {
    id: enTexte(ligne.id), entreprise: enTexte(ligne.entreprise), siret: enTexte(ligne.siret), responsable: enTexte(ligne.responsable), email: enTexte(ligne.email),
    telephone: enTexte(ligne.telephone), adresse: enTexte(ligne.adresse), chantier: enTexte(ligne.chantier), chantier_id: enTexte(ligne.chantier_id), lot: enTexte(ligne.lot),
    montantMarche, tauxTVA, ttc: montantMarche * (1 + tauxTVA / 100), statut: STATUTS.find((statut) => statut === ligne.statut) ?? null,
    dateAgrement: jourDe(ligne.dateAgrement) ?? '', dc4Genere: ligne.dc4Genere === true,
  }
}

/** Tous, du plus récemment créé au plus ancien. */
export function lireSousTraitances(lignes: readonly unknown[]): SousTraitanceLue[] {
  return lignes.filter((ligne): ligne is Record<string, unknown> => typeof ligne === 'object' && ligne !== null)
    .sort((a, b) => enTexte(b.created_at).localeCompare(enTexte(a.created_at))).map(lireContrat)
}

export interface BilanSousTraitance {
  /** Contrats de chaque statut connu. */
  parStatut: Readonly<Record<StatutSousTraitance, SousTraitanceLue[]>>
  /** Tous sauf les refusés, le plus gros d'abord. */
  retenus: SousTraitanceLue[]
  montantRetenu: number
}

export function bilanDesSousTraitances(contrats: readonly SousTraitanceLue[]): BilanSousTraitance {
  const dans = (cherche: StatutSousTraitance) => contrats.filter(({ statut }) => statut === cherche)
  const retenus = contrats.filter(({ statut }) => statut !== 'refusé').sort((a, b) => b.montantMarche - a.montantMarche)
  return { parStatut: { en_attente: dans('en_attente'), agréé: dans('agréé'), refusé: dans('refusé') }, retenus, montantRetenu: montantDe(retenus) }
}

export const montantDe = (contrats: readonly SousTraitanceLue[]): number => somme(contrats.map(({ montantMarche }) => montantMarche))

/** Part d'un contrat dans le budget de son chantier, tous deux hors taxes, en %. Null sans budget. */
export function partDuBudget(montant: number, budget: unknown): number | null {
  const total = enNombre(budget)
  return total > 0 ? montant / total * 100 : null
}

export interface Specialite {
  /** Lot tel qu'il est écrit dans le plus gros contrat ; '' sans lot. */
  lot: string
  entreprises: string[]
  montant: number
}

const SPECIALITES_MONTREES = 6
/** « Électricité » et « electricite » sont le même lot. */
const sansAccents = (texte: string): string => texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ')

/** Contrats rangés par lot, les plus gros montants d'abord. `retenus` : du plus gros au plus petit. */
export function specialitesDe(retenus: readonly SousTraitanceLue[]): Specialite[] {
  const groupes = new Map<string, SousTraitanceLue[]>()
  for (const contrat of retenus) {
    const cle = sansAccents(contrat.lot)
    groupes.set(cle, [...groupes.get(cle) ?? [], contrat])
  }
  return [...groupes.values()].map((contrats) => ({
    lot: contrats[0].lot, montant: montantDe(contrats),
    entreprises: [...new Map(contrats.map(({ entreprise }) => [sansAccents(entreprise), entreprise])).values()],
  })).filter(({ montant }) => montant > 0).sort((a, b) => b.montant - a.montant).slice(0, SPECIALITES_MONTREES)
}
