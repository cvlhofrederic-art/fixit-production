/**
 * Calculs de l'écran Statistiques du design final d'une société BTP : devis signés et chantiers actifs, mois par mois ;
 * et de l'écran Prestations : montant signé par métier. Logique pure : ni React, ni lecture, ni texte affiché. Montants
 * hors taxes.
 */

import { cleDate } from '@/lib/agenda/dates'
import { estAnnule, estDevisSigne, estDocumentEmis, estDuType, numeroDe } from '@/lib/documents/liste-effective'
import { docRevenueHT } from '@/lib/stats-doc-total'
import { clientDe, jourDe, moisSuivant, somme, travauxDe, type FacturePainel, type ObraDuPainel } from './painel'

export interface ObraDesStatistiques extends ObraDuPainel {
  created_at?: string | null
}

/** Vrai si ce jour précède la fin du mois ; un jour inconnu ne compte que dans le dernier mois, celui en cours. */
export const avantLaFinDu = (mois: readonly Date[], i: number) => (jour: string | null): boolean =>
  i === mois.length - 1 || (jour !== null && jour < cleDate(moisSuivant(mois[i])))

const devisDe = (documents: ReadonlyArray<FacturePainel | null | undefined>): FacturePainel[] =>
  documents.filter((d): d is FacturePainel => estDuType(d, 'devis') && !estAnnule(d))

const estSigne = (devis: FacturePainel): boolean => estDocumentEmis(devis) && estDevisSigne(devis.status)

/** Devis émis et signés à la fin d'un mois. */
export interface DevisALaFinDuMois {
  emis: number
  signes: number
  /** Devis signés sur devis émis, en % ; null tant qu'aucun devis n'est émis. */
  conversion: number | null
  /** Valeur moyenne d'un devis signé ; null tant qu'aucun devis n'est signé. */
  valeurMoyenne: number | null
}

export interface ChiffresDesDevis {
  /** Devis de la société, brouillons compris ; les annulés n'y sont pas, comme dans la liste des devis. */
  nombre: number
  parMois: DevisALaFinDuMois[]
}

/** Un devis compte à partir de sa date ; `mois` finit par celui en cours, qui compte tout. */
export function chiffresDesDevis(documents: ReadonlyArray<FacturePainel | null | undefined>, mois: readonly Date[]): ChiffresDesDevis {
  const devis = devisDe(documents)
  const dates = devis.filter(estDocumentEmis).map(d => ({ jour: jourDe(d.docDate), montantHT: estSigne(d) ? docRevenueHT(d) : null }))
  return {
    nombre: devis.length,
    parMois: mois.map((_, i) => {
      const emis = dates.filter(({ jour }) => avantLaFinDu(mois, i)(jour))
      const signes = emis.map(({ montantHT }) => montantHT).filter(montant => montant !== null)
      return {
        emis: emis.length, signes: signes.length,
        conversion: emis.length === 0 ? null : (signes.length / emis.length) * 100,
        valeurMoyenne: signes.length === 0 ? null : somme(signes) / signes.length,
      }
    }),
  }
}

/**
 * Chantiers ni terminés ni annulés, à la fin de chaque mois ; le dernier est le compte d'aujourd'hui. Un chantier compte
 * depuis le devis qui lui est rattaché, sinon depuis son début, sinon depuis sa création. Terminé depuis, il comptait
 * encore les mois d'avant sa fin.
 */
export function obrasActivesParMois(
  obras: readonly ObraDesStatistiques[],
  documents: ReadonlyArray<FacturePainel | null | undefined>,
  mois: readonly Date[],
): number[] {
  const premierDevis = new Map<string, string>()
  for (const devis of devisDe(documents)) {
    const jour = jourDe(devis.docDate)
    if (!devis.chantierId || jour === null || !estDocumentEmis(devis)) continue
    const connu = premierDevis.get(devis.chantierId)
    if (connu === undefined || jour < connu) premierDevis.set(devis.chantierId, jour)
  }
  const comptees = obras.filter(o => o.statut !== 'Annulé').map(o => ({
    ouverte: o.statut !== 'Terminé',
    depuis: premierDevis.get(o.id) ?? jourDe(o.dateDebut) ?? jourDe(o.created_at),
    fin: jourDe(o.dateFin) ?? '',
  }))
  return mois.map((m, i) => {
    if (i === mois.length - 1) return comptees.filter(o => o.ouverte).length
    return comptees.filter(o => avantLaFinDu(mois, i)(o.depuis) && (o.ouverte || o.fin >= cleDate(moisSuivant(m)))).length
  })
}

export interface ChantierSigne {
  cle: string
  /** Nom du chantier ; à défaut, le titre et le client de son dernier devis. */
  nom: string
  /** Total de ses devis signés. */
  montantHT: number
}

/** Derniers chantiers signés, le plus récent d'abord. Un devis qui n'est rattaché à aucun chantier compte pour un chantier. */
export function derniersChantiersSignes(
  documents: ReadonlyArray<FacturePainel | null | undefined>,
  obras: readonly ObraDesStatistiques[],
  combien: number,
): ChantierSigne[] {
  const titres = new Map(obras.map(o => [o.id, o.titre]))
  const recents = devisDe(documents).filter(estSigne).sort((a, b) => (jourDe(b.docDate) ?? '').localeCompare(jourDe(a.docDate) ?? '')
    || numeroDe(b).localeCompare(numeroDe(a), 'fr', { numeric: true }))
  const chantiers = new Map<string, ChantierSigne>()
  recents.forEach((devis, i) => {
    const cle = devis.chantierId || devis.id || numeroDe(devis) || String(i)
    const connu = chantiers.get(cle)
    const nom = connu?.nom ?? (titres.get(cle) || [travauxDe(devis), clientDe(devis)].filter(Boolean).join(' · ') || numeroDe(devis))
    chantiers.set(cle, { cle, nom, montantHT: somme([connu?.montantHT ?? 0, docRevenueHT(devis)]) })
  })
  return [...chantiers.values()].slice(0, combien)
}

export interface MontantSigne<Famille> {
  famille: Famille
  /** Devis signés de cette famille. */
  nombre: number
  montantHT: number
}

/** Devis signés par famille de travaux, du plus gros montant au plus petit. `familleDe` la lit dans le titre du devis. */
export function montantsSignesParFamille<Famille>(
  documents: ReadonlyArray<FacturePainel | null | undefined>,
  familleDe: (travaux: string) => Famille,
): MontantSigne<Famille>[] {
  const parFamille = new Map<Famille, number[]>()
  for (const devis of devisDe(documents).filter(estSigne)) {
    const famille = familleDe(travauxDe(devis))
    parFamille.set(famille, [...(parFamille.get(famille) ?? []), docRevenueHT(devis)])
  }
  return [...parFamille].map(([famille, montants]) => ({ famille, nombre: montants.length, montantHT: somme(montants) }))
    .sort((a, b) => b.montantHT - a.montantHT)
}
