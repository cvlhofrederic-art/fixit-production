import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import {
  constaterAnnulation,
  ecrituresContraires,
  ecrituresDuReleve,
  estLigneAnnulee,
  lignesVivantes,
  validerSaisieAnnulation,
  type EcritureJournal,
} from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { reconnaitreReleve } from '@/lib/administrateur-judiciaire/domain/import/doublons-releves'
import {
  dejaImporteSurCompte,
  dernierReleveAu,
  estReleveAnnule,
  MOTIFS_ANNULATION_RELEVE,
  soldeBanquePropose,
  type OrigineReleve,
  type ReleveImporte,
} from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { motifPeriodeArretee } from '@/lib/administrateur-judiciaire/domain/periode-arretee'
import { refusArretesIllisibles, type ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'

/**
 * Annulation d'un relevé importé par erreur (décision du 28/11/2026 du référent métier, point #858 · 9, choix A) :
 * fonctions pures. Rien n'est effacé : chaque écriture du relevé (512 et 471) reçoit une écriture contraire, le relevé
 * gardé est marqué « Annulé ». Les refus sont dits dans un ordre qui ne fait jamais abandonner un arrêté pour rien.
 * Données fictives.
 */

const jour = (iso: string): Date => {
  const [annee, mois, quantieme] = iso.split('-').map(Number)
  return new Date(annee, mois - 1, quantieme)
}

const origine = (releveId: string, montantMineur: number, referenceBanque: string | null = null): OrigineReleve =>
  ({ releveId, montantMineur, referenceBanque, numeroEcriture: null }) as OrigineReleve

/** Ligne de banque d'un relevé gardé, au sous-compte 512 de la fiche B1. */
const ligne = (id: string, iso: string, montant: number, sens: 'debit' | 'credit', releveId = 'R1'): EcritureJournal => ({
  id,
  journalId: 'J1',
  date: jour(iso),
  compte: '512-B1',
  libelle: `LIGNE ${id}`,
  montant,
  sens,
  releve: origine(releveId, Math.round(montant * 100) * (sens === 'debit' ? 1 : -1)),
})

const attente = (id: string, de: EcritureJournal): EcritureJournal => ({
  id,
  journalId: de.journalId,
  date: de.date,
  compte: '471',
  libelle: `À ventiler · ${de.libelle} · relevé ${de.id}`,
  montant: de.montant,
  sens: 'debit',
})

const imputation = (id: string, de: EcritureJournal): EcritureJournal => ({
  id,
  journalId: de.journalId,
  date: de.date,
  compte: '450-P1',
  libelle: `Encaissement DURAND · relevé ${de.id}`,
  montant: de.montant,
  sens: 'credit',
})

const releve = (champs: Partial<ReleveImporte> = {}): ReleveImporte => ({
  id: 'R1',
  coproprieteId: 'C2',
  banqueId: 'B1',
  format: 'cfonb120',
  rang: 1,
  decimales: 2,
  nombreMouvements: 3,
  nombreMouvementsRepris: 3,
  dateImport: '2026-11-20',
  compte: { iban: 'FR7612345000100001234567849', rib: null, autreIdentifiant: null, titulaire: null },
  devise: 'EUR',
  identifiant: null,
  numeroSequence: null,
  dateOuverture: '2026-10-01',
  dateCloture: '2026-10-31',
  soldeOuvertureMineur: 100_000,
  soldeClotureMineur: 125_000,
  totalCreditsMineur: 35_000,
  totalDebitsMineur: 10_000,
  ...champs,
})

const arrete = (dateArrete: string, statut: ArreteRapprochement['statut'], id = `A-${dateArrete}`): ArreteRapprochement => ({
  id,
  banqueId: 'B1',
  dateArrete,
  soldeBanqueCentimes: 0,
  soldeComptaCentimes: 0,
  statut,
  elements: [],
})

// Relevé R1 : deux encaissements et un décaissement (avec son 471) ; R2 : une ligne ; une ligne de CSV sans relevé.
const E1 = ligne('E1', '2026-10-05', 200, 'debit')
const E2 = ligne('E2', '2026-10-12', 150, 'debit')
const D1 = ligne('D1', '2026-10-20', 100, 'credit')
const V1 = attente('V1', D1)
const AUTRE = ligne('X1', '2026-11-03', 80, 'debit', 'R2')
const CSV: EcritureJournal = { id: 'K1', journalId: 'J1', date: jour('2026-10-07'), compte: '512-B1', libelle: 'CSV', montant: 10, sens: 'debit' }
const JOURNAL = [E1, E2, D1, V1, AUTRE, CSV]

const entree = (surcharge: Partial<Parameters<typeof constaterAnnulation>[0]> = {}) => ({
  releve: releve(),
  ecritures: JOURNAL,
  arretes: [] as ArreteRapprochement[],
  illisibles: 0,
  compteCloture: false,
  soldeOuverture: null,
  autresReleves: [] as ReleveImporte[],
  ...surcharge,
})

describe('écritures d’un relevé gardé', () => {
  it('512 du relevé, 471 de ses décaissements, 450 de ses encaissements imputés ; pas celles d’un autre relevé ni d’un CSV', () => {
    const I1 = imputation('I1', E1),
      IX = imputation('IX', AUTRE)
    const trouvees = ecrituresDuReleve([...JOURNAL, I1, IX], 'R1')
    expect(trouvees.banque.map((ecriture) => ecriture.id)).toEqual(['E1', 'E2', 'D1'])
    expect(trouvees.aVentiler.map((ecriture) => ecriture.id)).toEqual(['V1'])
    expect(trouvees.imputations.map((ecriture) => ecriture.id)).toEqual(['I1'])
    expect(trouvees.renvois).toEqual([])
  })

  it('une autre écriture qui cite une ligne 512 ou 471 du relevé est un renvoi (ventilation d’un 471, non branchée à ce jour)', () => {
    const ventilation: EcritureJournal = { ...V1, id: 'W1', compte: '615', libelle: `Entretien · relevé ${V1.id}`, sens: 'debit' }
    expect(ecrituresDuReleve([...JOURNAL, ventilation], 'R1').renvois.map((ecriture) => ecriture.id)).toEqual(['W1'])
  })
})

describe('écritures contraires', () => {
  const ANNULATION = { le: '2026-12-01', motif: 'mauvaise_fiche' as const }
  const contraires = ecrituresContraires(JOURNAL, releve(), ANNULATION)

  it('une par écriture 512 et 471 du relevé : même journal, même compte, même montant, sens inverse', () => {
    expect(contraires.map(({ compte, montant, sens }) => [compte, montant, sens])).toEqual([
      ['512-B1', 200, 'credit'],
      ['512-B1', 150, 'credit'],
      ['512-B1', 100, 'debit'],
      ['471', 100, 'credit'],
    ])
    expect(new Set(contraires.map((contraire) => contraire.journalId))).toEqual(new Set(['J1']))
  })

  // Règle validée le 17/11/2026 (J67, R121 et R122, domain/verrou-saisie.ts) : une erreur se corrige par une écriture
  // contraire datée dans la période ouverte, contrôlée sur sa propre date, jamais sur celle de l'écriture annulée.
  it('datées du jour de l’annulation, jamais du jour de l’écriture annulée', () => {
    expect(contraires.map((contraire) => contraire.date.getTime())).toEqual([0, 1, 2, 3].map(() => jour('2026-12-01').getTime()))
    for (const annulee of [E1, E2, D1, V1]) expect(annulee.date.getTime()).not.toBe(jour('2026-12-01').getTime())
  })

  it('renvoi à l’écriture d’origine, au relevé et au jour de l’annulation ; jamais de champ « releve »', () => {
    expect(contraires.map((contraire) => contraire.annulation)).toEqual(
      ['E1', 'E2', 'D1', 'V1'].map((ecritureId) => ({ releveId: 'R1', ecritureId, le: '2026-12-01' })),
    )
    for (const contraire of contraires) expect(contraire).not.toHaveProperty('releve')
  })

  it('libellé : jour et motif de l’annulation, jour et libellé de l’écriture annulée, relevé annulé ; il ne finit jamais par « relevé <id> »', () => {
    expect(contraires[0].libelle).toBe(
      'Annulation du 01/12/2026 (Importé sur la mauvaise fiche de compte) · écriture du 05/10/2026 · LIGNE E1 · relevé annulé du 01/10/2026 au 31/10/2026',
    )
    expect(contraires[3].libelle).toBe(
      'Annulation du 01/12/2026 (Importé sur la mauvaise fiche de compte) · écriture du 20/10/2026 · À ventiler · LIGNE D1 · relevé D1 · relevé annulé du 01/10/2026 au 31/10/2026',
    )
    for (const contraire of contraires) expect(contraire.libelle).not.toMatch(/relevé (\S+)$/)
    // La précision, texte libre, n'entre jamais au journal : seul le motif de la liste y est repris.
    const autre = ecrituresContraires(JOURNAL, releve(), { le: '2026-12-01', motif: 'autre' })
    expect(autre[0].libelle).toBe('Annulation du 01/12/2026 (Autre erreur) · écriture du 05/10/2026 · LIGNE E1 · relevé annulé du 01/10/2026 au 31/10/2026')
  })

  it('écriture annulée sans date lisible : le libellé ne cite pas de jour d’origine', () => {
    const sansDate = { ...E1, date: new Date(Number.NaN) }
    const [contraire] = ecrituresContraires([sansDate], releve(), ANNULATION)
    expect(contraire.libelle).toBe('Annulation du 01/12/2026 (Importé sur la mauvaise fiche de compte) · LIGNE E1 · relevé annulé du 01/10/2026 au 31/10/2026')
    expect(contraire.date.getTime()).toBe(jour('2026-12-01').getTime())
  })

  it('une fois écrites, ni elles ni les écritures qu’elles annulent ne sont des lignes vivantes ; le reste est gardé', () => {
    const ecrites: EcritureJournal[] = contraires.map((contraire, rang) => ({ ...contraire, id: `C${rang}` }))
    const apres = [...JOURNAL, ...ecrites]
    expect(lignesVivantes(apres).map((ecriture) => ecriture.id)).toEqual(['X1', 'K1'])
    expect(estLigneAnnulee(apres, 'E1')).toBe(true)
    expect(estLigneAnnulee(apres, 'X1')).toBe(false)
    // Le relevé annulé n'a plus aucune écriture à annuler : l'écriture contraire d'un 471 n'est pas prise pour un 471.
    const restantes = ecrituresDuReleve(apres, 'R1')
    expect([restantes.banque, restantes.aVentiler, restantes.imputations, restantes.renvois]).toEqual([[], [], [], []])
  })
})

/** Décision du 03/12/2026 (point 913 · b4, choix B) : fin du refus d'un relevé d'une fiche clôturée, un arrêté clôturé puis plusieurs. */
const UN_ARRETE_FIGE = '\u00A0: il ne se déclôture plus, et ce relevé ne s’annule plus depuis cet écran.'
const ARRETES_FIGES = '\u00A0: ils ne se déclôturent plus, et ce relevé ne s’annule plus depuis cet écran.'

describe('constat avant l’annulation : ce qui la refuse, dans quel ordre', () => {
  it('rien ne s’y oppose : nombre de lignes et de 471, aucun refus', () => {
    expect(constaterAnnulation(entree())).toEqual({
      lignes: 3,
      lignesDansLeSolde: 3,
      aVentiler: 1,
      refus: null,
      arreteEnCours: null,
      lignesArreteEnCours: 0,
      repriseEnPartie: false,
    })
  })

  it('relevé sans ligne reprise (gardé pour son seul solde) : aucun refus', () => {
    const vide = releve({ id: 'R9', nombreMouvements: 0, nombreMouvementsRepris: 0 })
    expect(constaterAnnulation(entree({ releve: vide }))).toMatchObject({ lignes: 0, aVentiler: 0, refus: null })
  })

  it('déjà annulé', () => {
    const annule = releve({ annulation: { le: '2026-12-01', motif: 'autre', precision: 'Erreur', lignes: 3, aVentiler: 1 } })
    expect(constaterAnnulation(entree({ releve: annule })).refus).toBe('Relevé déjà annulé le 01/12/2026.')
  })

  it('arrêté illisible sur le compte : message du domaine', () => {
    expect(constaterAnnulation(entree({ illisibles: 2 })).refus).toBe(refusArretesIllisibles(2))
  })

  it('relevé et lignes qui ne correspondent pas : rien n’est deviné', () => {
    expect(constaterAnnulation(entree({ releve: releve({ nombreMouvementsRepris: 4 }) })).refus).toBe(
      'Ce relevé annonce 4 lignes, 3 sont retrouvées dans le journal de banque : à reprendre dans la base locale.',
    )
    expect(constaterAnnulation(entree({ ecritures: [E1, E2, D1] })).refus).toBe(
      'Les écritures d’attente (471) de ce relevé ne correspondent pas à ses décaissements : à reprendre dans la base locale.',
    )
  })

  it('encaissements imputés : refus, singulier et pluriel', () => {
    const une = constaterAnnulation(entree({ ecritures: [...JOURNAL, imputation('I1', E1)] }))
    expect(une.refus).toBe(
      '1 encaissement de ce relevé est imputé à un copropriétaire (contrepartie 450). Cet écran ne défait pas encore une imputation : le relevé ne peut pas être annulé pour l’instant.',
    )
    const deux = constaterAnnulation(entree({ ecritures: [...JOURNAL, imputation('I1', E1), imputation('I2', E2)] }))
    expect(deux.refus).toBe(
      '2 encaissements de ce relevé sont imputés à des copropriétaires (contrepartie 450). Cet écran ne défait pas encore une imputation : le relevé ne peut pas être annulé pour l’instant.',
    )
  })

  it('renvoi d’un élément d’arrêté qui compte (en cours, clôturé) à une ligne du relevé : refus de principe', () => {
    const pointe = { ...arrete('2026-09-30', 'Clôturé'), elements: [{ id: 'E1', cote: 'compta' as const, montantCentimes: 20_000, rapproche: 'manuel' as const }] }
    const refus = '1 renvoi à une ligne de ce relevé (pointage d’un arrêté ou ventilation d’un compte d’attente) : à défaire d’abord.'
    expect(constaterAnnulation(entree({ arretes: [pointe] })).refus).toBe(refus)
  })

  // Un arrêté abandonné est définitif et hors de toute règle (décision du 26/11/2026, rb-01 A) : ses éléments ne se
  // défont plus. Le constat ne le reçoit pas : il ne peut pas faire refuser une annulation « à défaire d'abord ».
  it('les arrêtés abandonnés ne sont pas reçus par le constat : aucun refus sans issue ne vient d’eux', () => {
    const elements = [{ id: 'E1', cote: 'compta' as const, montantCentimes: 20_000, rapproche: 'manuel' as const }]
    // Appelant resté à l'ancienne forme : le champ est ignoré.
    const ancienneForme = { ...entree(), abandonnes: [{ elements }] } as Parameters<typeof constaterAnnulation>[0]
    expect(constaterAnnulation(ancienneForme).refus).toBeNull()
  })

  it('lignes dans une période arrêtée, seules : marche à suivre du domaine, avec « annuler »', () => {
    const arretes = [arrete('2026-10-15', 'Clôturé')]
    const constat = constaterAnnulation(entree({ arretes }))
    expect(constat.refus).toBe(
      '2 lignes sont datées au plus tard du 15/10/2026, date du dernier arrêté clôturé de ce compte. ' +
        'Rien n’est annulé : déclôturer d’abord cet arrêté, puis annuler le relevé.',
    )
    const avecEnCours = constaterAnnulation(entree({ arretes: [...arretes, arrete('2026-11-30', 'En cours')] }))
    expect(avecEnCours.refus).toBe(
      '2 lignes sont datées au plus tard du 15/10/2026, date du dernier arrêté clôturé de ce compte. ' +
        'Rien n’est annulé : abandonner d’abord l’arrêté en cours du 30/11/2026, déclôturer celui du 15/10/2026, puis annuler le relevé.',
    )
  })

  it('imputées ET période arrêtée : le refus sans issue est dit, jamais la marche à suivre qui ferait abandonner un arrêté pour rien', () => {
    const constat = constaterAnnulation(
      entree({
        ecritures: [...JOURNAL, imputation('I1', E1)],
        arretes: [arrete('2026-10-10', 'Clôturé'), arrete('2026-10-31', 'Clôturé'), arrete('2026-11-30', 'En cours')],
      }),
    )
    expect(constat.refus).toBe(
      '1 encaissement de ce relevé est imputé à un copropriétaire (contrepartie 450). Cet écran ne défait pas encore une imputation : le relevé ne peut pas être annulé pour l’instant. ' +
        'Ses lignes sont aussi dans une période arrêtée (dernier arrêté clôturé du 31/10/2026) : ne déclôturer et n’abandonner aucun arrêté pour ce relevé, cela ne suffirait pas.',
    )
    expect(constat.refus).not.toMatch(/déclôturer d’abord|abandonner d’abord|un par un/)
  })

  it('fiche clôturée : refusée seulement si un arrêté clôturé couvre les lignes, sans jamais dire d’abandonner', () => {
    expect(constaterAnnulation(entree({ compteCloture: true })).refus).toBeNull()
    expect(constaterAnnulation(entree({ compteCloture: true, arretes: [arrete('2026-11-30', 'En cours')] })).refus).toBeNull()
    const constat = constaterAnnulation(entree({ compteCloture: true, arretes: [arrete('2026-10-15', 'Clôturé')] }))
    expect(constat.refus).toBe(`Ce compte est clôturé et son arrêté clôturé du 15/10/2026 couvre 2 lignes de ce relevé${UN_ARRETE_FIGE}`)
    expect(constat.refus).not.toMatch(/abandonner|après la déclôture/)
    // Lignes du 05/10, du 12/10 et du 20/10 : une seule au plus tard du 08/10.
    const uneLigne = constaterAnnulation(entree({ compteCloture: true, arretes: [arrete('2026-10-08', 'Clôturé')] }))
    expect(uneLigne.refus).toBe(`Ce compte est clôturé et son arrêté clôturé du 08/10/2026 couvre 1 ligne de ce relevé${UN_ARRETE_FIGE}`)
  })

  it('fiche clôturée, plusieurs arrêtés clôturés concernés : une seule phrase, leur nombre et leurs deux dates', () => {
    // Lignes du relevé : 05/10, 12/10 et 20/10. Les arrêtés clôturés du 15/10 et du 31/10 en comptent chacun.
    const deux = constaterAnnulation(entree({ compteCloture: true, arretes: [arrete('2026-10-15', 'Clôturé'), arrete('2026-10-31', 'Clôturé')] }))
    expect(deux.refus).toBe(`Ce compte est clôturé et 2 de ses arrêtés clôturés, du 15/10/2026 au 31/10/2026, couvrent des lignes de ce relevé${ARRETES_FIGES}`)
    expect(deux.refus).not.toMatch(/abandonner|après la déclôture/)
    // Dates dans l'ordre, quel que soit l'ordre reçu ; trois arrêtés : le premier et le dernier sont cités.
    const trois = constaterAnnulation(
      entree({ compteCloture: true, arretes: [arrete('2026-11-30', 'Clôturé'), arrete('2026-10-08', 'Clôturé'), arrete('2026-10-31', 'Clôturé')] }),
    )
    expect(trois.refus).toBe(`Ce compte est clôturé et 3 de ses arrêtés clôturés, du 08/10/2026 au 30/11/2026, couvrent des lignes de ce relevé${ARRETES_FIGES}`)
    // Une seule ligne sous les deux arrêtés : pas de pluriel.
    const uneLigne = constaterAnnulation(entree({ compteCloture: true, arretes: [arrete('2026-10-06', 'Clôturé'), arrete('2026-10-08', 'Clôturé')] }))
    expect(uneLigne.refus).toBe(`Ce compte est clôturé et 2 de ses arrêtés clôturés, du 06/10/2026 au 08/10/2026, couvrent 1 ligne de ce relevé${ARRETES_FIGES}`)
    // Un arrêté plus ancien que toutes les lignes n'est pas concerné : message d'un seul arrêté.
    const un = constaterAnnulation(entree({ compteCloture: true, arretes: [arrete('2026-09-30', 'Clôturé'), arrete('2026-10-31', 'Clôturé')] }))
    expect(un.refus).toBe(`Ce compte est clôturé et son arrêté clôturé du 31/10/2026 couvre 3 lignes de ce relevé${UN_ARRETE_FIGE}`)
  })

  // Décision du 03/12/2026 (point 913 · b4, choix B) : la phrase de ce cas rare est partie avec la marche à suivre.
  it('fiche clôturée avec un arrêté resté en cours : la même phrase, sans parler de cet arrêté', () => {
    const constat = constaterAnnulation(
      entree({ compteCloture: true, arretes: [arrete('2026-10-15', 'Clôturé'), arrete('2026-10-31', 'Clôturé'), arrete('2026-11-30', 'En cours')] }),
    )
    expect(constat.refus).toBe(`Ce compte est clôturé et 2 de ses arrêtés clôturés, du 15/10/2026 au 31/10/2026, couvrent des lignes de ce relevé${ARRETES_FIGES}`)
    expect(constat.refus).not.toMatch(/abandonner|en cours/)
  })

  it('compte actif : ni la période arrêtée ni un arrêté en cours ne disent que le relevé ne s’annule plus', () => {
    const arretes = [arrete('2026-10-15', 'Clôturé'), arrete('2026-11-30', 'En cours')]
    expect(constaterAnnulation(entree({ arretes })).refus).not.toContain('ne s’annule plus')
  })

  it('arrêté en cours seul : pas de refus, sa date est rendue ; arrêté antérieur aux lignes : rien', () => {
    expect(constaterAnnulation(entree({ arretes: [arrete('2026-11-30', 'En cours')] }))).toMatchObject({ refus: null, arreteEnCours: '2026-11-30' })
    expect(constaterAnnulation(entree({ arretes: [arrete('2026-09-30', 'En cours')] }))).toMatchObject({ refus: null, arreteEnCours: null })
  })

  // Retour de la relecture du 02/12/2026. Lignes du relevé : 05/10, 12/10 et 20/10.
  it('solde d’ouverture : seules les lignes datées après son jour comptent dans le solde du compte', () => {
    const dansLeSolde = (au: string | null) =>
      constaterAnnulation(entree({ soldeOuverture: au === null ? null : { centimes: 100, au } })).lignesDansLeSolde
    expect([dansLeSolde(null), dansLeSolde('2026-10-04'), dansLeSolde('2026-10-05'), dansLeSolde('2026-10-12'), dansLeSolde('2026-10-20')]).toEqual([3, 3, 2, 1, 0])
    // Ligne sans date lisible : déjà comprise dans le solde d'ouverture, comme dans le solde du compte.
    const sansDate = [{ ...E1, date: new Date(Number.NaN) }, E2, D1, V1]
    expect(constaterAnnulation(entree({ ecritures: sansDate, soldeOuverture: { centimes: 100, au: '2026-01-01' } }))).toMatchObject({ lignes: 3, lignesDansLeSolde: 2 })
  })

  it('solde d’ouverture et arrêté en cours : lignes qui sortent de son solde compta', () => {
    const sousArrete = (au: string | null) =>
      constaterAnnulation(entree({ arretes: [arrete('2026-10-15', 'En cours')], soldeOuverture: au === null ? null : { centimes: 100, au } }))
    expect(sousArrete(null)).toMatchObject({ arreteEnCours: '2026-10-15', lignesArreteEnCours: 2 })
    expect(sousArrete('2026-10-05')).toMatchObject({ arreteEnCours: '2026-10-15', lignesArreteEnCours: 1 })
    // Aucune n'y entre : l'arrêté est toujours annoncé (son solde banque a pu être repris du relevé).
    expect(sousArrete('2026-10-12')).toMatchObject({ arreteEnCours: '2026-10-15', lignesArreteEnCours: 0 })
  })

  it('solde d’ouverture : le refus par période arrêtée ne change pas (décision du 26/11/2026, rb-04 A)', () => {
    const arretes = [arrete('2026-10-15', 'Clôturé')]
    const sans = constaterAnnulation(entree({ arretes })).refus
    expect(sans).toMatch(/^2 lignes sont datées au plus tard du 15\/10\/2026/)
    expect(constaterAnnulation(entree({ arretes, soldeOuverture: { centimes: 100, au: '2026-10-12' } })).refus).toBe(sans)
  })

  it('autre relevé en place du même compte en banque repris en partie : signalé ; annulé ou d’un autre compte : non', () => {
    const partiel = releve({ id: 'R2', nombreMouvements: 5, nombreMouvementsRepris: 3 })
    expect(constaterAnnulation(entree({ autresReleves: [partiel] })).repriseEnPartie).toBe(true)
    const annule = { ...partiel, annulation: { le: '2026-11-30', motif: 'autre' as const, precision: 'x', lignes: 3, aVentiler: 0 } }
    expect(constaterAnnulation(entree({ autresReleves: [annule] })).repriseEnPartie).toBe(false)
    const ailleurs = { ...partiel, compte: { ...partiel.compte, iban: 'FR7630006000011234567890189' } }
    expect(constaterAnnulation(entree({ autresReleves: [ailleurs] })).repriseEnPartie).toBe(false)
  })
})

describe('motif de la période arrêtée selon l’opération', () => {
  const constat = { lignes: 2, dateArrete: '2026-10-15', arreteEnCours: null, arretesConcernes: 1, plusAncienArrete: '2026-10-15' }

  it('import : textes inchangés (par défaut)', () => {
    expect(motifPeriodeArretee(constat)).toBe(
      '2 lignes sont datées au plus tard du 15/10/2026, date du dernier arrêté clôturé de ce compte. ' +
        'Aucune ligne du relevé n’est importée : déclôturer d’abord cet arrêté, puis importer le relevé en entier.',
    )
    expect(motifPeriodeArretee({ ...constat, arretesConcernes: 2, plusAncienArrete: '2026-09-30' })).toContain(
      'Aucune ligne du relevé n’est importée, et déclôturer le dernier arrêté ne suffit pas. Pour importer le relevé en entier : ',
    )
  })

  it('annulation, plusieurs arrêtés clôturés concernés', () => {
    expect(motifPeriodeArretee({ ...constat, arretesConcernes: 2, plusAncienArrete: '2026-09-30', arreteEnCours: '2026-11-30' }, 'annulation')).toBe(
      '2 lignes sont datées au plus tard du 15/10/2026, date du dernier arrêté clôturé de ce compte, et 2 arrêtés clôturés sont concernés, ' +
        'jusqu’à celui du 30/09/2026. Rien n’est annulé, et déclôturer le dernier arrêté ne suffit pas. Pour annuler le relevé : ' +
        'abandonner d’abord l’arrêté en cours du 30/11/2026, puis déclôturer ces arrêtés un par un, du plus récent au plus ancien, en ' +
        'abandonnant chaque arrêté déclôturé avant de déclôturer le précédent. Un abandon est définitif : l’arrêté abandonné est à refaire.',
    )
  })
})

describe('un relevé annulé ne compte plus', () => {
  const annulation = { le: '2026-12-01', motif: 'mauvaise_fiche' as const, precision: null, lignes: 3, aVentiler: 1 }
  const enPlace = releve({ id: 'R0', dateOuverture: '2026-09-01', dateCloture: '2026-09-30', soldeOuvertureMineur: 90_000, soldeClotureMineur: 100_000 })
  const annule = releve({ annulation })

  it('estReleveAnnule, motifs proposés', () => {
    expect([estReleveAnnule(enPlace), estReleveAnnule(annule), estReleveAnnule(releve({ annulation: null }))]).toEqual([false, true, false])
    expect(MOTIFS_ANNULATION_RELEVE).toEqual({
      mauvaise_fiche: 'Importé sur la mauvaise fiche de compte',
      mauvaise_copropriete: 'Importé dans la mauvaise copropriété',
      autre: 'Autre erreur',
    })
  })

  it('il n’est jamais le dernier relevé du compte : son solde de clôture n’est plus proposé', () => {
    expect(dernierReleveAu([enPlace, annule], 'B1', '2026-11-30')?.id).toBe('R0')
    expect(soldeBanquePropose([enPlace, annule], 'B1', '2026-11-30')).toEqual({ centimes: 100_000, dateReleve: '2026-09-30', anterieur: true })
    expect(soldeBanquePropose([annule], 'B1', '2026-11-30')).toBeNull()
  })

  it('ni lui ni ses lignes ne font reconnaître un relevé : le même relevé est de nouveau « nouveau »', () => {
    const lignes = [E1, E2, D1].map((ecriture) => ({ date: '2026-10-05', releve: ecriture.releve }))
    const deja = dejaImporteSurCompte([enPlace, annule], lignes)
    expect((deja.releves as readonly ReleveImporte[]).map((garde) => garde.id)).toEqual(['R0'])
    expect(deja.mouvements).toEqual([])
    expect(reconnaitreReleve(annule, deja.releves)).toBeNull()
  })

  // Lien avec la décision du 28/11/2026, point #858 · 2 A (question 15, à trancher) : comportement codé, décrit ici.
  it('même période et autres soldes, ou même identifiant et autre contenu, qu’un relevé annulé : plus reconnu', () => {
    const autresSoldes = releve({ id: 'N1', soldeClotureMineur: 130_000, totalCreditsMineur: 40_000 })
    expect(reconnaitreReleve(autresSoldes, [annule])?.comparaison).toBe('periode')
    expect(reconnaitreReleve(autresSoldes, dejaImporteSurCompte([annule], []).releves)).toBeNull()
    const avecId = releve({ identifiant: 'STMT-1', annulation }),
      memeId = releve({ id: 'N2', identifiant: 'STMT-1', soldeClotureMineur: 130_000 })
    expect(reconnaitreReleve(memeId, [avecId])?.comparaison).toBe('identifiant')
    expect(reconnaitreReleve(memeId, dejaImporteSurCompte([avecId], []).releves)).toBeNull()
  })
})

describe('saisie de l’annulation : motif obligatoire, précision', () => {
  it('motif de la liste ; précision rognée, vide rendue nulle', () => {
    expect(validerSaisieAnnulation({ motif: 'mauvaise_fiche', precision: '  ' })).toEqual({ motif: 'mauvaise_fiche', precision: null })
    expect(validerSaisieAnnulation({ motif: 'mauvaise_copropriete', precision: ' Fichier du syndicat voisin ' })).toEqual({
      motif: 'mauvaise_copropriete',
      precision: 'Fichier du syndicat voisin',
    })
  })

  it('refus : motif absent ou inconnu, « Autre erreur » sans précision, précision de plus de 200 caractères', () => {
    expect(() => validerSaisieAnnulation({ motif: '' as never })).toThrow('Choisir le motif de l’annulation.')
    expect(() => validerSaisieAnnulation({ motif: 'doublon' as never })).toThrow('Choisir le motif de l’annulation.')
    expect(() => validerSaisieAnnulation({ motif: 'autre', precision: ' ' })).toThrow('Motif « Autre erreur » : dire laquelle dans « Précision ».')
    expect(() => validerSaisieAnnulation({ motif: 'mauvaise_fiche', precision: 'x'.repeat(201) })).toThrow('Précision : 200 caractères au plus.')
  })
})
