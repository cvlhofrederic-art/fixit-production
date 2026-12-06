import { describe, expect, it } from 'vitest'
import {
  annulerAppelees,
  annulerEcheanceAppelee,
  controlerDateComptableAppel,
  marquerAppelees,
  suivreEcheances,
} from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { creerCompteCoproprietaire, creerPosition, numeroCompteCoproprietaire } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { postesDepuisAvis } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { creerPieceTraitement } from '@/lib/administrateur-judiciaire/domain/journal-traitements'
import { postesDesComptes, type DonneesPostes } from '@/lib/administrateur-judiciaire/domain/postes-comptes'
import {
  avisDAppel,
  codeContrepartie,
  creerCleRepartition,
  traitementAppelDeFonds,
  type AvisAppels,
  type EcheanceAppel,
  type SousComptes450,
} from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import { annulerTraitement, creerTraitement, type LigneMouvement, type Traitement } from '@/lib/administrateur-judiciaire/domain/traitements'
import { creerOperationTravaux, echeancesTravaux, traitementAppelDeFondsTravaux } from '@/lib/administrateur-judiciaire/domain/travaux-operations'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (questions produit, section C.14), thème « écran des appels de fonds ».
 * - F109 : l'écriture d'un appel de fonds a une ligne de débit 450 par compte de copropriétaire et par échéance ; chaque
 *   ligne porte son origine (identifiant de l'échéance et type d'appel) ; les soldes ne changent pas.
 * Données fictives : syndicat « Parc Bois Fictif » (segment BOIS), lots 1 à 3 (300, 300 et 400 millièmes), compte cA
 * (lots 1 et 2) et compte cB (lot 3).
 */

const SEGMENT = 'BOIS'
const cle = creerCleRepartition({
  id: 'cle-001',
  coproprieteId: 'copro-bois',
  code: '001',
  libelle: 'Charges communes générales',
  lots: [
    { lotId: 'lot-1', tantiemes: 300 },
    { lotId: 'lot-2', tantiemes: 300 },
    { lotId: 'lot-3', tantiemes: 400 },
  ],
})
const comptes = [
  creerCompteCoproprietaire({ id: 'cA', coproprieteId: 'copro-bois', serie: '1', libelle: 'Copropriétaire A (fictif)' }),
  creerCompteCoproprietaire({ id: 'cB', coproprieteId: 'copro-bois', serie: '2', libelle: 'Copropriétaire B (fictif)' }),
]
const position = (id: string, lotId: string, compteId: string) =>
  creerPosition({ id, identiteId: `i-${id}`, lotId, compteId, qualite: 'Copropriétaire', part: { numerateur: 1, denominateur: 1 }, statut: 'En place', dateEntree: '2020-01-01', dateSortie: null })
const positions = [position('p1', 'lot-1', 'cA'), position('p2', 'lot-2', 'cA'), position('p3', 'lot-3', 'cB')]

const echeance = (id: string, nature: EcheanceAppel['nature'], exigibilite: string, montantCentimes: number): EcheanceAppel => ({
  id,
  coproprieteId: 'copro-bois',
  cleId: cle.id,
  exigibilite,
  libelle: `Appel ${id}`,
  montantCentimes,
  nature,
})
const B1 = echeance('B-2026-1', 'budget', '2026-01-01', 100_000)
const FT1 = echeance('FT-2026-1', 'fonds_travaux', '2026-01-01', 5_000)
const TX1 = echeance('00042-T1', 'travaux', '2026-02-01', 20_001)
/** Tranche de travaux entièrement financée par le fonds : 0 centime, aucune ligne. */
const T0 = echeance('00042-T2', 'travaux', '2026-02-01', 0)
const ECHEANCES = [B1, FT1, TX1, T0]
const EXERCICES = [{ nom: '2026', ouverture: '2026-01-01', cloture: '2026-12-31' }]
const REGLAGE_450: SousComptes450 = { decision: 'AG du 10/03/2025, résolution 9 (fictive)', planBudget: '45010' }

const avisDe = (echeances: EcheanceAppel[]): AvisAppels => avisDAppel({ echeances, cles: [cle], positions, comptes })
const ecrire = (avis: AvisAppels, sousComptes450: SousComptes450 | null = null, id = 't-appel-1'): Traitement =>
  traitementAppelDeFonds(avis, { id, date: '2026-01-01', segmentSyndicat: SEGMENT, comptes, sousComptes450 })

/**
 * Écriture telle qu'elle était enregistrée AVANT la décision : un seul débit 450 par compte, toutes échéances confondues,
 * sans origine ; crédits cumulés par compte de contrepartie. Sert de référence (mêmes soldes) et d'écriture déjà
 * enregistrée (elle doit rester lisible telle quelle).
 */
function ancienneForme(avis: AvisAppels, id = 't-appel-1'): Traitement {
  const debits: LigneMouvement[] = avis.parCompte
    .filter((a) => a.totalAppeleCentimes > 0)
    .map((a) => ({
      compte: numeroCompteCoproprietaire(comptes.find((c) => c.id === a.compteId) as (typeof comptes)[number], SEGMENT, '45000'),
      sens: 'debit',
      montantCentimes: a.totalAppeleCentimes,
    }))
  const credits = new Map<string, number>()
  for (const e of avis.echeances) if (e.montantCentimes > 0) credits.set(codeContrepartie(e), (credits.get(codeContrepartie(e)) ?? 0) + e.montantCentimes)
  return creerTraitement({
    id,
    famille: 'Appel de fonds',
    date: '2026-01-01',
    mouvements: [...debits, ...[...credits].map(([code, montantCentimes]): LigneMouvement => ({ compte: `${SEGMENT}.${code}.00000.0`, sens: 'credit', montantCentimes }))],
  })
}

/** Solde de chaque compte mouvementé (débit − crédit), trié par numéro de compte. */
const soldes = (t: Traitement): [string, number][] => {
  const parCompte = new Map<string, number>()
  for (const m of t.mouvements) parCompte.set(m.compte, (parCompte.get(m.compte) ?? 0) + (m.sens === 'debit' ? m.montantCentimes : -m.montantCentimes))
  return [...parCompte].sort(([a], [b]) => a.localeCompare(b))
}
const debitsDe = (t: Traitement) => t.mouvements.filter((m) => m.sens === 'debit')
const creditsDe = (t: Traitement) => t.mouvements.filter((m) => m.sens === 'credit')
const origineDe = (m: LigneMouvement): [string, string] | null => (m.origine?.type === 'appel' ? [m.origine.appelId, m.origine.typeAppel] : null)

describe('F109 — écriture de l’appel : une ligne de débit 450 par compte et par échéance, chacune avec son origine', () => {
  const avis = avisDe(ECHEANCES)

  it('un débit par compte et par échéance, dans l’ordre des comptes puis des échéances de l’avis ; les lots d’un même compte sont cumulés', () => {
    expect(debitsDe(ecrire(avis)).map((m) => [m.compte, m.montantCentimes, origineDe(m)])).toEqual([
      ['BOIS.45000.00001.0', 60_000, ['B-2026-1', 'Budget']],
      ['BOIS.45000.00001.0', 3_000, ['FT-2026-1', 'Fonds travaux']],
      ['BOIS.45000.00001.0', 12_000, ['00042-T1', 'Travaux']],
      ['BOIS.45000.00002.0', 40_000, ['B-2026-1', 'Budget']],
      ['BOIS.45000.00002.0', 2_000, ['FT-2026-1', 'Fonds travaux']],
      ['BOIS.45000.00002.0', 8_001, ['00042-T1', 'Travaux']],
    ])
  })

  it('chaque ligne de débit porte son origine : l’identifiant de l’échéance et son type d’appel, celui de ses postes', () => {
    const typeDesPostes = new Map(postesDepuisAvis(avis).map((p) => [p.appelId, p.typeAppel]))
    const debits = debitsDe(ecrire(avis))
    expect(debits).toHaveLength(6)
    for (const m of debits) {
      expect(m.origine).toMatchObject({ type: 'appel' })
      const [appelId, typeAppel] = origineDe(m) as [string, string]
      expect(typeAppel).toBe(typeDesPostes.get(appelId))
    }
  })

  it('les crédits de contrepartie ne changent pas : cumulés par compte, sans origine ; l’écriture reste équilibrée', () => {
    const ecriture = ecrire(avis)
    expect(creditsDe(ecriture)).toEqual(creditsDe(ancienneForme(avis)))
    expect(creditsDe(ecriture).map((m) => [m.compte, m.montantCentimes, m.origine ?? null])).toEqual([
      ['BOIS.70100.00000.0', 100_000, null],
      ['BOIS.10500.00000.0', 5_000, null],
      ['BOIS.10200.00000.0', 20_001, null],
    ])
    const total = (t: LigneMouvement[]) => t.reduce((s, m) => s + m.montantCentimes, 0)
    expect(total(debitsDe(ecriture))).toBe(total(creditsDe(ecriture)))
  })

  it('il y a plus de lignes, mais les soldes ne changent pas : même solde de chaque compte qu’avec un débit par compte', () => {
    expect(soldes(ecrire(avis))).toEqual(soldes(ancienneForme(avis)))
    expect(ecrire(avis).mouvements).toHaveLength(9)
    expect(ancienneForme(avis).mouvements).toHaveLength(5)
    // Une seule échéance : une ligne par compte, comme avant, l'origine en plus.
    const seule = avisDe([B1])
    expect(soldes(ecrire(seule))).toEqual(soldes(ancienneForme(seule)))
    expect(debitsDe(ecrire(seule)).map((m) => [m.compte, m.montantCentimes])).toEqual(debitsDe(ancienneForme(seule)).map((m) => [m.compte, m.montantCentimes]))
  })

  it('une échéance à 0 centime n’écrit toujours rien : aucune ligne ne porte son origine', () => {
    const origines = ecrire(avis).mouvements.map((m) => origineDe(m)?.[0])
    expect(origines).not.toContain('00042-T2')
    // Une quote-part arrondie à zéro n'écrit rien non plus : 1 centime sur trois lots ne va qu'au plus fort reste.
    const centime = avisDe([echeance('B-2026-2', 'budget', '2026-04-01', 1)])
    expect(debitsDe(ecrire(centime)).map((m) => [m.compte, m.montantCentimes])).toEqual([['BOIS.45000.00002.0', 1]])
  })

  it('J67, R104 gardé : avec les sous-comptes du 450, le budget est au 450-1, les autres natures au 450, ligne par ligne', () => {
    const ecriture = ecrire(avis, REGLAGE_450)
    expect(debitsDe(ecriture).map((m) => [m.compte, m.montantCentimes, origineDe(m)?.[0]])).toEqual([
      ['BOIS.45010.00001.0', 60_000, 'B-2026-1'],
      ['BOIS.45000.00001.0', 3_000, 'FT-2026-1'],
      ['BOIS.45000.00001.0', 12_000, '00042-T1'],
      ['BOIS.45010.00002.0', 40_000, 'B-2026-1'],
      ['BOIS.45000.00002.0', 2_000, 'FT-2026-1'],
      ['BOIS.45000.00002.0', 8_001, '00042-T1'],
    ])
    expect(creditsDe(ecriture)).toEqual(creditsDe(ecrire(avis)))
  })

  it('refuse un avis incohérent : la même échéance deux fois, ou une ligne d’une échéance absente de l’avis', () => {
    expect(() => ecrire({ ...avis, echeances: [...avis.echeances, B1] })).toThrow(/échéance « B-2026-1 » en double/)
    expect(() => ecrire({ ...avis, echeances: avis.echeances.filter((e) => e.id !== 'FT-2026-1') })).toThrow(/échéance « FT-2026-1 » absente de l'avis/)
  })

  it('appel de travaux sur l’auxiliaire de l’opération : mêmes débits, une ligne par compte et par échéance, avec son origine', () => {
    const operation = creerOperationTravaux({
      numero: '00042',
      coproprieteId: 'copro-bois',
      libelle: 'Ravalement (fictif)',
      cleId: cle.id,
      decision: { date: '2025-11-12', resolution: 'Résolution 8 (fictive)' },
      budgetTtcCentimes: 200_000,
      financementFondsTravauxCentimes: 0,
      affectationFonds: null,
      tranches: [
        { date: '2026-01-01', tauxPct: 50 },
        { date: '2026-02-01', tauxPct: 50 },
      ],
    })
    const avisTravaux = avisDe([B1, ...echeancesTravaux(operation)])
    const contexte = { id: 't-appel-tx', date: '2026-01-01', segmentSyndicat: SEGMENT, comptes }
    const ecriture = traitementAppelDeFondsTravaux(avisTravaux, { ...contexte, operations: [operation] })
    expect(debitsDe(ecriture).map((m) => [m.compte, m.montantCentimes, origineDe(m)])).toEqual([
      ['BOIS.45000.00001.0', 60_000, ['B-2026-1', 'Budget']],
      ['BOIS.45000.00001.0', 60_000, ['00042-T1', 'Travaux']],
      ['BOIS.45000.00001.0', 60_000, ['00042-T2', 'Travaux']],
      ['BOIS.45000.00002.0', 40_000, ['B-2026-1', 'Budget']],
      ['BOIS.45000.00002.0', 40_000, ['00042-T1', 'Travaux']],
      ['BOIS.45000.00002.0', 40_000, ['00042-T2', 'Travaux']],
    ])
    expect(debitsDe(ecriture)).toEqual(debitsDe(traitementAppelDeFonds(avisTravaux, contexte)))
    expect(creditsDe(ecriture).map((m) => [m.compte, m.montantCentimes])).toEqual([
      ['BOIS.70100.00000.0', 100_000],
      ['BOIS.10200.00042.0', 200_000],
    ])
  })
})

describe('F109 — les lecteurs de l’écriture d’appel acceptent la nouvelle forme, et lisent encore l’ancienne', () => {
  const avis = avisDe(ECHEANCES)
  const suivies = () => suivreEcheances(ECHEANCES)

  it('marquerAppelees et le contrôle de la date comptable acceptent une ligne par compte et par échéance', () => {
    const ecriture = ecrire(avis)
    const apres = marquerAppelees(suivies(), ecriture, avis, { exercices: EXERCICES })
    expect(apres.map((e) => [e.id, e.statut, e.traitementId])).toEqual(ECHEANCES.map((e) => [e.id, 'Appelé', 't-appel-1']))
    // Écriture datée de la plus ancienne exigibilité : l'échéance de février, dans le même exercice, n'est qu'un avertissement.
    expect(controlerDateComptableAppel(ecriture, avis, EXERCICES).map((a) => [a.echeanceId, a.code, a.gravite])).toEqual([
      ['00042-T1', 'date_autre_que_exigibilite', 'avertissement'],
    ])
    // Avec les sous-comptes : le total par compte copropriétaire (série) reste celui de l'avis.
    expect(() => marquerAppelees(suivies(), ecrire(avis, REGLAGE_450), avis, { exercices: EXERCICES })).not.toThrow()
  })

  it('une écriture déjà enregistrée à l’ancienne forme (un débit par compte, sans origine) reste acceptée par marquerAppelees', () => {
    const apres = marquerAppelees(suivies(), ancienneForme(avis), avis, { exercices: EXERCICES })
    expect(apres.every((e) => e.statut === 'Appelé')).toBe(true)
  })

  it('lecture des postes : la pièce à l’ancienne forme et la pièce à la nouvelle donnent les mêmes postes, sans écart', () => {
    const donnees = (traitement: Traitement): DonneesPostes => ({
      echeances: marquerAppelees(suivies(), traitement, avis, { exercices: EXERCICES }),
      cles: [cle],
      positions,
      comptes,
      pieces: [creerPieceTraitement({ traitement, numero: 1, coproprieteId: 'copro-bois', segmentSyndicat: SEGMENT, mandatId: 'M1', parametres: [] })],
      encaissements: [],
    })
    const ancienne = postesDesComptes(donnees(ancienneForme(avis)))
    const nouvelle = postesDesComptes(donnees(ecrire(avis)))
    expect(ancienne.ecarts).toEqual([])
    expect(nouvelle.ecarts).toEqual([])
    expect(nouvelle.postes).toEqual(ancienne.postes)
    expect(nouvelle.postes.map((p) => [p.id, p.compteId, p.montantCentimes, p.planCompte])).toEqual([
      ['B-2026-1:lot-1', 'cA', 30_000, '45000'],
      ['B-2026-1:lot-2', 'cA', 30_000, '45000'],
      ['FT-2026-1:lot-1', 'cA', 1_500, '45000'],
      ['FT-2026-1:lot-2', 'cA', 1_500, '45000'],
      ['00042-T1:lot-1', 'cA', 6_000, '45000'],
      ['00042-T1:lot-2', 'cA', 6_000, '45000'],
      ['B-2026-1:lot-3', 'cB', 40_000, '45000'],
      ['FT-2026-1:lot-3', 'cB', 2_000, '45000'],
      ['00042-T1:lot-3', 'cB', 8_001, '45000'],
    ])
    // Sous-comptes du 450 : le poste du budget relit le 450-1 que SA ligne a débité.
    const avecSousComptes = postesDesComptes(donnees(ecrire(avis, REGLAGE_450)))
    expect(avecSousComptes.ecarts).toEqual([])
    expect(avecSousComptes.postes.filter((p) => p.planCompte === '45010').map((p) => p.appelId)).toEqual(['B-2026-1', 'B-2026-1', 'B-2026-1'])
  })

  it('annulation de tout l’appel : l’écriture contraire reprend chaque ligne avec son origine ; l’ancienne forme s’annule comme avant', () => {
    const ecriture = ecrire(avis)
    const contraire = annulerTraitement(ecriture, { id: 't-annul-1', date: '2026-02-10' })
    expect(contraire.mouvements.filter((m) => m.sens === 'credit').map((m) => [m.compte, m.montantCentimes, origineDe(m)?.[0]])).toEqual(
      debitsDe(ecriture).map((m) => [m.compte, m.montantCentimes, origineDe(m)?.[0]]),
    )
    const appelees = marquerAppelees(suivies(), ecriture, avis, { exercices: EXERCICES })
    expect(annulerAppelees(appelees, contraire, postesDepuisAvis(avis)).every((e) => e.statut === 'Annulé')).toBe(true)
    const ancienne = ancienneForme(avis)
    const anciennes = marquerAppelees(suivies(), ancienne, avis, { exercices: EXERCICES })
    const contraireAncienne = annulerTraitement(ancienne, { id: 't-annul-2', date: '2026-02-10' })
    expect(annulerAppelees(anciennes, contraireAncienne, postesDepuisAvis(avis)).every((e) => e.statut === 'Annulé')).toBe(true)
  })

  it('annulation d’une seule échéance (F104) : ses lignes contraires portent la même origine, le 450 de l’échéance est soldé', () => {
    const ecriture = ecrire(avis)
    const appelees = marquerAppelees(suivies(), ecriture, avis, { exercices: EXERCICES })
    const options = {
      echeanceId: 'FT-2026-1',
      appel: ecriture,
      avis,
      postes: postesDepuisAvis(avis),
      annulation: { id: 't-annul-ft', date: '2026-02-10', motif: 'Cotisation appelée à tort (fictif)' },
      segmentSyndicat: SEGMENT,
      comptes,
    }
    const { traitement } = annulerEcheanceAppelee(appelees, options)
    expect(traitement?.mouvements.map((m) => [m.compte, m.sens, m.montantCentimes, origineDe(m)])).toEqual([
      ['BOIS.10500.00000.0', 'debit', 5_000, null],
      ['BOIS.45000.00001.0', 'credit', 3_000, ['FT-2026-1', 'Fonds travaux']],
      ['BOIS.45000.00002.0', 'credit', 2_000, ['FT-2026-1', 'Fonds travaux']],
    ])
    // Net par compte 450 et par échéance : les lignes de l'échéance annulée s'annulent, les autres restent dues.
    const net = new Map<string, number>()
    for (const m of [...ecriture.mouvements, ...(traitement?.mouvements ?? [])]) {
      const origine = origineDe(m)
      if (!origine) continue
      const cleNet = `${m.compte}|${origine[0]}`
      net.set(cleNet, (net.get(cleNet) ?? 0) + (m.sens === 'debit' ? m.montantCentimes : -m.montantCentimes))
    }
    expect([...net].filter(([k]) => k.endsWith('|FT-2026-1')).map(([, v]) => v)).toEqual([0, 0])
    expect(net.get('BOIS.45000.00001.0|B-2026-1')).toBe(60_000)
    // Un appel enregistré à l'ancienne forme s'annule encore échéance par échéance.
    const ancienne = ancienneForme(avis)
    const anciennes = marquerAppelees(suivies(), ancienne, avis, { exercices: EXERCICES })
    const ancienneAnnulation = annulerEcheanceAppelee(anciennes, { ...options, appel: ancienne })
    expect(ancienneAnnulation.traitement?.mouvements.map((m) => [m.compte, m.sens, m.montantCentimes])).toEqual([
      ['BOIS.10500.00000.0', 'debit', 5_000],
      ['BOIS.45000.00001.0', 'credit', 3_000],
      ['BOIS.45000.00002.0', 'credit', 2_000],
    ])
  })
})

describe('F109 — en-têtes : la décision remplace la question ouverte', () => {
  it('echeancier-appels : la question du débit 450 par échéance n’est plus en 🔴 ; la décision est citée', () => {
    const { texte, item } = enTeteDuModule('echeancier-appels')
    const ouvert = texte.slice(texte.indexOf('🔴 Non établi'))
    expect(ouvert).not.toMatch(/un débit 450 par compte ET par échéance/)
    expect(texte).not.toMatch(/traitementAppelDeFonds ne la pose\s+pas/)
    expect(item('- Décision du 30/11/2026 (questions produit, F109)')).toMatch(
      /une ligne de débit 450 par compte de copropriétaire et par échéance.*origine.*identifiant.*type d'appel.*les soldes ne changent pas.*arrêté du 14\/03\/2005, art\. 4/,
    )
    expect(item('- Décision du 30/11/2026 (questions produit, F109)')).toMatch(/déjà enregistrée.*un débit par compte.*reste lue telle quelle/)
  })

  it('repartition-appels : l’écriture est décrite ligne par ligne, textes relus le 02/12/2026', () => {
    const { texte } = enTeteDuModule('repartition-appels')
    expect(texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F109\).*traitementAppelDeFonds.*un débit 450 par compte et par échéance/)
    expect(texte).toMatch(/relus sur Légifrance le 02\/12\/2026/)
  })
})
