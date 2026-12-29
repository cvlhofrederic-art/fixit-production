import type { ContenuAvisAppel, ContenuAvisCompte, OptionsContenuAvis } from '@/lib/administrateur-judiciaire/domain/avis-appel'
import { NATURES_COMPTE_BANCAIRE, type CompteEncaissement } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { creerCompteCoproprietaire, creerPosition } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { avisDAppel, creerCleRepartition, type EcheanceAppel } from '@/lib/administrateur-judiciaire/domain/repartition-appels'

/**
 * Données fictives communes aux tests « avis d'appel » des décisions du 30/11/2026 : syndicat « Parc Bois Fictif »,
 * lots 1 et 2 (400 et 600 millièmes), comptes cpt-A et cpt-B, une échéance de budget et une de travaux.
 */

const COPROPRIETE = 'copro-bois'
/** Lot, compte et libellé de chaque copropriétaire fictif, avec les millièmes du lot. */
const COPROPRIETAIRES = [
  { lot: 'lot-1', compte: 'cpt-A', serie: '1', nom: 'A', tantiemes: 400 },
  { lot: 'lot-2', compte: 'cpt-B', serie: '2', nom: 'B', tantiemes: 600 },
] as const

export const cle = creerCleRepartition({
  id: 'cle-001',
  coproprieteId: COPROPRIETE,
  code: '001',
  libelle: 'Charges communes générales',
  lots: COPROPRIETAIRES.map(({ lot, tantiemes }) => ({ lotId: lot, tantiemes })),
})
export const comptes = COPROPRIETAIRES.map(({ compte, serie, nom }) =>
  creerCompteCoproprietaire({ id: compte, coproprieteId: COPROPRIETE, serie, libelle: `Copropriétaire ${nom} (fictif)` }),
)
export const positions = COPROPRIETAIRES.map(({ lot, compte }, i) =>
  creerPosition({
    id: `p${i + 1}`,
    identiteId: `i-${compte}`,
    lotId: lot,
    compteId: compte,
    qualite: 'Copropriétaire',
    part: { numerateur: 1, denominateur: 1 },
    statut: 'En place',
    dateEntree: '2020-01-01',
    dateSortie: null,
  }),
)
const echeances: EcheanceAppel[] = [
  { id: 'B-2027-1', coproprieteId: COPROPRIETE, cleId: cle.id, exigibilite: '2027-01-01', libelle: 'Budget 2027 — provision 1/4', montantCentimes: 100_000, nature: 'budget' },
  { id: '00042-T1', coproprieteId: COPROPRIETE, cleId: cle.id, exigibilite: '2027-01-01', libelle: 'Ravalement — appel n° 1 (30 %)', montantCentimes: 30_000, nature: 'travaux' },
]
export const avis = avisDAppel({ echeances, cles: [cle], positions, comptes })

const COMPTE_COURANT: CompteEncaissement = {
  designe: true,
  banqueId: 'banque-courant',
  nature: 'courant',
  libelle: NATURES_COMPTE_BANCAIRE.courant.libelle,
  iban: 'FR1420041010050500013M02606',
  auNomDuSyndicat: true,
}

/** Options d'un contenu d'avis : tout est renseigné, la surcharge ne change que ce que le test examine. */
export const options = (surcharge: Partial<OptionsContenuAvis> = {}): OptionsContenuAvis => ({
  cles: [cle],
  comptes,
  segmentSyndicat: 'BOIS',
  syndicat: { nom: 'SDC Parc Bois Fictif', adresse: '1 rue de l’Exemple, 75000 Paris' },
  compteEncaissement: COMPTE_COURANT,
  ics: null,
  dateEmission: '2026-12-15',
  reglements: COPROPRIETAIRES.map(({ compte }) => ({ compteId: compte, mode: 'Virement' as const })),
  ...surcharge,
})

export const compteDe = (contenu: ContenuAvisAppel, compteId: string): ContenuAvisCompte =>
  contenu.parCompte.find((c) => c.compteId === compteId) as ContenuAvisCompte
