/**
 * Sous-traitance d'une société BTP (« subempreitadas ») : le contrat d'un sous-traitant, son agrément et la fiche qui se
 * signe avec lui. Logique pure, partagée par l'écran actuel et par le design final.
 */

import type { Country } from '@/lib/config/companyTypes'
import { TAUX_TVA_PROPOSES } from '@/lib/tva-calculator'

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

/** Taux proposés, ceux du pays de la société ; le premier est celui d'un nouveau contrat. */
export const tauxDuPays = (pays: Country): readonly number[] => TAUX_TVA_PROPOSES[pays === 'FR' ? 'fr' : 'pt']

// ── Fiche exportée ───────────────────────────────────────────────────────────

const ttcDe = ({ montantMarche, tauxTVA }: SousTraitance): number => montantMarche * (1 + tauxTVA / 100)

// Formulaire français de déclaration d'un sous-traitant, toujours en français : seuls ses nombres suivent la langue de l'écran.
function lignesDuDC4(st: SousTraitance, dateLocale: string): string[] {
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
function lignesFicheSubempreitada(st: SousTraitance): string[] {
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
export const texteDeLaFiche = (st: SousTraitance, pays: Country, isPt: boolean): string => (
  pays === 'FR' ? lignesDuDC4(st, isPt ? 'pt-PT' : 'fr-FR') : lignesFicheSubempreitada(st)).join('\n')

export const fichierDeLaFiche = ({ entreprise }: SousTraitance, pays: Country): string => (
  `${pays === 'FR' ? 'DC4' : 'Ficha_subempreitada'}_${entreprise.replace(/\s+/g, '_')}.txt`)
