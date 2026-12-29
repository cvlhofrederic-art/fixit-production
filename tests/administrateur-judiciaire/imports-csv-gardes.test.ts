import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { analyserReleve } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { imputerEnFile } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/file-ecritures'
import { annulerReleveImporte, controlerAnnulationReleve } from '@/lib/administrateur-judiciaire/db/annulation-releve'
import { enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { cloturerArreteCompte, ouvrirArreteCompte } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { listerRelevesImportes } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { compteBanque, soldeCompteCentimes } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { examinerAnnulation, lignesVivantes } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import type { ReleveCompte } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import {
  ancienSoldePremierReleve,
  dejaImporteSurCompte,
  dernierReleveAu,
  estImportCsv,
  importCsvGarde,
  origineCsv,
  origineDuMouvement,
  releveImporte,
  relevesStructures,
  soldeBanquePropose,
  type ImportCsvGarde,
  type ImportGarde,
  type ReleveRepris,
} from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { AUJOURDHUI_ISO, CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * Trace de chaque import CSV (décision du 02/12/2026 du référent métier, point #913 · 5, choix A : « garder une trace de
 * chaque import CSV pour pouvoir l'annuler »). Un import CSV fait depuis l'écran laisse un import gardé dans la table des
 * relevés importés (format, nom du fichier, jour de l'import, période et nombre de lignes) ; ses lignes de banque le
 * citent, et il s'annule par le même mécanisme et avec les mêmes refus qu'un relevé CFONB 120 ou camt.053. Un CSV n'a ni
 * empreinte ni solde : il ne fait jamais reconnaître un relevé, ni proposer un solde banque. Base de démonstration (Le
 * Clos des Vignes, C2 ; jour figé au 04/06/2026), données fictives.
 */

const dossier = join(__dirname, 'fixtures', 'releves')
const CAMT = readFileSync(join(dossier, 'releve-nominal.camt053.xml'), 'utf8')
const CAMT_UN_RELEVE = CAMT.slice(0, CAMT.lastIndexOf('<Stmt>')) + CAMT.slice(CAMT.lastIndexOf('</Stmt>') + '</Stmt>'.length)
/** Le même relevé daté avant le jour de la démonstration : du 30/04/2026 au 05/05/2026. */
const CAMT_MAI = CAMT_UN_RELEVE.replaceAll('2026-10-', '2026-05-').replaceAll('2026-09-30', '2026-04-30')
const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'
const MOTIF = { motif: 'mauvaise_fiche' as const }
const REFUS_IMPUTE =
  '1 encaissement de ce relevé est imputé à un copropriétaire (contrepartie 450). Cet écran ne défait pas encore une imputation : le relevé ne peut pas être annulé pour l’instant.'

/** Lignes d'un CSV fictif, dans le désordre des dates : un encaissement et un décaissement. */
const LIGNES_CSV = [
  { date: '2026-05-20', libelle: 'VIR DIVERS RECU', montant: 120 },
  { date: '2026-05-12', libelle: 'PRLV FOURNISSEUR EAU', montant: -45.5 },
]
const CSV = { format: 'csv', nomFichier: 'releve-mai.csv' } as const

const etat = () => useDonneesStore.getState()
const ecritures = () => ajDb.ecritures.toArray()
const unCoproprietaire = () => {
  const lots = new Set(etat().lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id))
  return etat().coproprietaires.find((personne) => lots.has(personne.lotId)) as { id: string }
}
const entiers = (releves: readonly ReleveCompte[]): ReleveRepris[] => releves.map((releve) => ({ releve, repris: releve.mouvements }))

let banqueId: string

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
  banqueId = (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })).id
})

describe('ce qui est gardé d’un import CSV (fonctions pures)', () => {
  const contexte = { id: 'I1', coproprieteId: 'C2', banqueId: 'B1', dateImport: '2026-06-04', importId: 'F1' }

  it('format, nom du fichier, jour de l’import, période des lignes (première et dernière date) et nombre de lignes', () => {
    expect(importCsvGarde({ ...contexte, nomFichier: ' releve-mai.csv ' }, LIGNES_CSV)).toEqual({
      id: 'I1',
      coproprieteId: 'C2',
      banqueId: 'B1',
      dateImport: '2026-06-04',
      importId: 'F1',
      format: 'csv',
      nomFichier: 'releve-mai.csv',
      rang: 1,
      dateOuverture: '2026-05-12',
      dateCloture: '2026-05-20',
      nombreMouvements: 2,
      nombreMouvementsRepris: 2,
    })
  })

  it('texte collé (sans fichier) : nom du fichier null ; une seule ligne : période d’un jour', () => {
    const garde = importCsvGarde({ ...contexte, nomFichier: '  ' }, [LIGNES_CSV[0]])
    expect(garde).toMatchObject({ nomFichier: null, dateOuverture: '2026-05-20', dateCloture: '2026-05-20', nombreMouvements: 1 })
    expect(importCsvGarde({ ...contexte, nomFichier: null }, LIGNES_CSV).nomFichier).toBeNull()
  })

  it('rien n’est inventé : sans ligne, ou avec une date illisible, l’import CSV n’est pas gardé (erreur)', () => {
    expect(() => importCsvGarde({ ...contexte, nomFichier: null }, [])).toThrow('Import CSV sans ligne : rien à garder.')
    expect(() => importCsvGarde({ ...contexte, nomFichier: null }, [{ date: '2026-02-30' }])).toThrow(
      'Import CSV : date de ligne illisible (« 2026-02-30 »).',
    )
  })

  it('un CSV n’a ni empreinte ni solde : jamais un relevé déjà importé, jamais un solde banque proposé', () => {
    const [releve] = lireReleve(CAMT_UN_RELEVE).releves,
      structure = releveImporte({ releve, repris: releve.mouvements }, { id: 'R1', coproprieteId: 'C2', banqueId: 'B1', dateImport: '2026-11-20' }),
      csv: ImportCsvGarde = importCsvGarde({ ...contexte, nomFichier: null }, [{ date: '2026-10-10' }]),
      gardes: ImportGarde[] = [csv, structure]
    expect(estImportCsv(csv)).toBe(true)
    expect(estImportCsv(structure)).toBe(false)
    expect(relevesStructures(gardes)).toEqual([structure])
    const lignes = [
      { date: '2026-10-01', releve: origineDuMouvement('R1', releve.mouvements[0]) },
      { date: '2026-10-10', releve: origineCsv('I1') },
    ]
    const deja = dejaImporteSurCompte(gardes, lignes)
    expect(deja.releves).toEqual([structure])
    // La ligne du CSV ne donne aucune empreinte : rien n'est inventé pour elle.
    expect(deja.mouvements).toHaveLength(1)
    // Le CSV clos le 10/10/2026, après le relevé : il n'est jamais « le dernier relevé » du compte.
    expect(dernierReleveAu(gardes, 'B1', '2026-10-31')).toBe(structure)
    expect(dernierReleveAu([csv], 'B1', '2026-10-31')).toBeNull()
    expect(soldeBanquePropose([csv], 'B1', '2026-10-31')).toBeNull()
  })

  it('un CSV n’a pas d’ancien solde : jamais le premier relevé du compte dont vient le solde d’ouverture proposé (#858 · 8 A)', () => {
    const [releve] = lireReleve(CAMT_UN_RELEVE).releves,
      structure = releveImporte({ releve, repris: releve.mouvements }, { id: 'R1', coproprieteId: 'C2', banqueId: 'B1', dateImport: '2026-11-20' }),
      // Première ligne du CSV datée avant l'ancien solde du relevé : le CSV n'en est pas pour autant le premier relevé.
      csv = importCsvGarde({ ...contexte, nomFichier: null }, [{ date: '2026-09-01' }]),
      gardes: ImportGarde[] = [csv, structure]
    expect(csv.dateOuverture < structure.dateOuverture).toBe(true)
    expect(ancienSoldePremierReleve(gardes, 'B1')).toEqual({ centimes: structure.soldeOuvertureMineur, au: structure.dateOuverture, releve: structure })
    expect(ancienSoldePremierReleve([csv], 'B1')).toBeNull()
  })

  it('origine d’une ligne d’un import CSV : l’import gardé seul, sans information de mouvement', () => {
    expect(origineCsv('I1')).toEqual({ releveId: 'I1', format: 'csv' })
  })
})

describe('import CSV depuis l’écran : un import gardé, cité par chacune de ses lignes de banque', () => {
  it('un import gardé (format CSV, fichier, jour, période, lignes, compte) ; les 512 le citent, les 471 non ; tracé au journal', async () => {
    const creees = await importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)
    const [garde] = await listerRelevesImportes('C2')
    expect(await ajDb.relevesImportes.count()).toBe(1)
    expect(garde).toMatchObject({
      coproprieteId: 'C2',
      banqueId,
      format: 'csv',
      nomFichier: 'releve-mai.csv',
      rang: 1,
      dateImport: AUJOURDHUI_ISO,
      dateOuverture: '2026-05-12',
      dateCloture: '2026-05-20',
      nombreMouvements: 2,
      nombreMouvementsRepris: 2,
    })
    expect(garde.importId).toBeTruthy()
    expect(garde.annulation ?? null).toBeNull()
    expect(creees.map((ecriture) => ecriture.releve)).toEqual([origineCsv(garde.id), origineCsv(garde.id)])
    const attente = (await ecritures()).filter((ecriture) => ecriture.compte === '471')
    expect(attente).toHaveLength(1)
    expect(attente[0].releve).toBeUndefined()
    const traces = await ajDb.activityLog.where('entite').equals('relevesImportes').toArray()
    expect(traces.map((trace) => [trace.action, trace.entiteId])).toEqual([['create', garde.id]])
  })

  it('texte collé : nom du fichier null ; deux imports CSV : deux imports gardés, chacun avec ses lignes', async () => {
    await importerReleveSurCompte('C2', banqueId, [LIGNES_CSV[0]], { format: 'csv', nomFichier: null })
    await importerReleveSurCompte('C2', banqueId, [LIGNES_CSV[1]], CSV)
    const gardes = await listerRelevesImportes('C2')
    expect(gardes.map((garde) => (estImportCsv(garde) ? garde.nomFichier : 'structuré')).sort()).toEqual(['releve-mai.csv', null].sort())
    expect(gardes[0].importId).not.toBe(gardes[1].importId)
    for (const garde of gardes) expect((await ecritures()).filter((ecriture) => ecriture.releve?.releveId === garde.id)).toHaveLength(1)
  })

  it('appel sans marque CSV (lignes seules) : inchangé, rien n’est gardé', async () => {
    const creees = await importerReleveSurCompte('C2', banqueId, LIGNES_CSV)
    expect(await ajDb.relevesImportes.count()).toBe(0)
    for (const ecriture of creees) expect('releve' in ecriture).toBe(false)
  })

  it('import refusé (période arrêtée) : ni ligne ni import gardé', async () => {
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: 0 })
    await cloturerArreteCompte(arrete.id)
    const avant = await ajDb.ecritures.count()
    await expect(importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)).rejects.toThrow()
    expect(await ajDb.ecritures.count()).toBe(avant)
    expect(await ajDb.relevesImportes.count()).toBe(0)
  })

  it('un import CSV gardé ne fait pas refuser un relevé structuré, et le même CSV peut encore s’écrire (dédoublonnage de l’analyse)', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-01', libelle: 'VIR CSV', montant: 12 }], CSV)
    const releves = entiers(lireReleve(CAMT_UN_RELEVE).releves)
    await expect(importerReleveSurCompte('C2', banqueId, releves.flatMap((releve) => releve.repris), releves)).resolves.toHaveLength(4)
    await expect(importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-01', libelle: 'VIR CSV', montant: 12 }], CSV)).resolves.toHaveLength(1)
    expect((await listerRelevesImportes('C2')).map((garde) => garde.format).sort()).toEqual(['camt053', 'csv', 'csv'])
  })
})

describe('annulation d’un import CSV : même mécanisme, mêmes refus qu’un relevé', () => {
  it('constat puis annulation : une écriture contraire par 512 et par 471, l’import gardé marqué « Annulé », les lignes sortent du solde', async () => {
    const attenteAvant = soldeCompteCentimes(await ecritures(), '471') ?? 0
    await importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)
    expect(soldeCompteCentimes(await ecritures(), '471') ?? 0).not.toBe(attenteAvant)
    const [garde] = await listerRelevesImportes('C2')
    const controle = await controlerAnnulationReleve('C2', garde.id)
    expect(controle).toMatchObject({ lignes: 2, lignesDansLeSolde: 2, aVentiler: 1, refus: null, arreteEnCours: null, repriseEnPartie: false })
    const { releve, contraires } = await annulerReleveImporte('C2', garde.id, MOTIF)
    expect(contraires).toHaveLength(3)
    expect(releve.annulation).toEqual({ le: AUJOURDHUI_ISO, motif: 'mauvaise_fiche', precision: null, lignes: 2, aVentiler: 1 })
    for (const contraire of contraires) {
      expect(contraire.annulation?.releveId).toBe(garde.id)
      expect(contraire.libelle).toContain('relevé annulé du 12/05/2026 au 20/05/2026')
    }
    expect(soldeCompteCentimes(await ecritures(), compteBanque(banqueId))).toBe(0)
    expect(soldeCompteCentimes(await ecritures(), '471') ?? 0).toBe(attenteAvant)
    expect((await listerRelevesImportes('C2'))[0].annulation?.le).toBe(AUJOURDHUI_ISO)
    // Une seconde annulation est refusée, comme pour un relevé.
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).rejects.toThrow(`Relevé déjà annulé le ${AUJOURDHUI_ISO.split('-').reverse().join('/')}.`)
  })

  it('après l’annulation, le même CSV analysé de nouveau : ses lignes sont reprises (aucun doublon)', async () => {
    await importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, MOTIF)
    const lignesBanque = lignesVivantes(await ecritures()).filter((ecriture) => ecriture.compte === compteBanque(banqueId))
    const analyse = analyserReleve({
      texte: 'Date;Libellé;Montant\n20/05/2026;VIR DIVERS RECU;120,00\n12/05/2026;PRLV FOURNISSEUR EAU;-45,50',
      compte: { id: banqueId, iban: IBAN_FIXTURE },
      lignesBanque,
      personnes: [],
      relevesImportes: await listerRelevesImportes('C2'),
    })
    expect(analyse.retenues).toHaveLength(2)
    expect(analyse.doublons).toEqual([])
  })

  it('encaissement imputé à un copropriétaire : le refus de #913, tel quel ; rien n’est écrit', async () => {
    const [virement] = await importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)
    await etat().imputerEncaissement(virement.id, unCoproprietaire().id, AUJOURDHUI_ISO)
    const [garde] = await listerRelevesImportes('C2')
    const avant = { ecritures: await ecritures(), gardes: await listerRelevesImportes('C2') }
    expect((await controlerAnnulationReleve('C2', garde.id)).refus).toBe(REFUS_IMPUTE)
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).rejects.toThrow(REFUS_IMPUTE)
    expect({ ecritures: await ecritures(), gardes: await listerRelevesImportes('C2') }).toEqual(avant)
  })

  it('lignes dans une période arrêtée : le refus d’un relevé, avec la marche à suivre de la déclôture', async () => {
    await importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)
    const [garde] = await listerRelevesImportes('C2')
    const solde = soldeCompteCentimes(await ecritures(), compteBanque(banqueId), '2026-05-31') as number
    await cloturerArreteCompte((await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: solde })).id)
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).rejects.toThrow(
      '2 lignes sont datées au plus tard du 31/05/2026, date du dernier arrêté clôturé de ce compte. ' +
        'Rien n’est annulé : déclôturer d’abord cet arrêté, puis annuler le relevé.',
    )
  })

  it('ligne d’un import CSV annulé : l’imputation est refusée, comme pour une ligne d’un relevé annulé', async () => {
    const [virement] = await importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, MOTIF)
    await expect(imputerEnFile(virement.id, unCoproprietaire().id)).rejects.toThrow('Ligne annulée avec son relevé : recharger l’écran.')
  })

  it('les lignes d’un relevé structuré du même compte ne sont jamais annulées avec le CSV, et inversement', async () => {
    await importerReleveSurCompte('C2', banqueId, LIGNES_CSV, CSV)
    const releves = entiers(lireReleve(CAMT_MAI).releves)
    await importerReleveSurCompte('C2', banqueId, releves.flatMap((releve) => releve.repris), releves)
    const [csv, structure] = await listerRelevesImportes('C2')
    const { contraires } = await annulerReleveImporte('C2', csv.id, MOTIF)
    const duStructure = (await ecritures()).filter((ecriture: Ecriture) => ecriture.releve?.releveId === structure.id).map((ecriture) => ecriture.id)
    expect(duStructure).toHaveLength(4)
    for (const contraire of contraires) expect(duStructure).not.toContain(contraire.annulation?.ecritureId)
    expect((await controlerAnnulationReleve('C2', structure.id)).lignes).toBe(4)
  })

  it('autre relevé du même compte repris en partie : sans effet sur le constat d’un CSV (un CSV n’a pas de compte en banque lu)', () => {
    const [releve] = lireReleve(CAMT_UN_RELEVE).releves,
      enPartie = releveImporte({ releve, repris: releve.mouvements.slice(1) }, { id: 'R1', coproprieteId: 'C2', banqueId: 'B1', dateImport: '2026-11-20' }),
      csv = importCsvGarde({ id: 'I1', coproprieteId: 'C2', banqueId: 'B1', dateImport: '2026-11-20', nomFichier: null }, [{ date: '2026-10-10' }])
    const entree = { ecritures: [], arretes: [], illisibles: 0, compteCloture: false, soldeOuverture: null, autresReleves: [enPartie, csv] }
    expect(examinerAnnulation({ ...entree, releve: csv }).constat.repriseEnPartie).toBe(false)
    // Et le constat d'un relevé structuré ignore les CSV gardés.
    expect(() => examinerAnnulation({ ...entree, releve: enPartie })).not.toThrow()
  })
})

describe('analyse d’un relevé structuré : une ligne d’un import CSV reste une ligne sans relevé gardé', () => {
  it('la limite des empreintes est dite pour elle, comme avant', () => {
    const ligneCsv = { compte: '512-B1', date: new Date(2026, 9, 2), libelle: 'VIR CSV', montant: 10, sens: 'debit' as const, releve: origineCsv('I1') }
    const csv = importCsvGarde({ id: 'I1', coproprieteId: 'C2', banqueId: 'B1', dateImport: '2026-11-20', nomFichier: null }, [{ date: '2026-10-02' }])
    const analyse = analyserReleve({
      texte: CAMT_UN_RELEVE,
      compte: { id: 'B1', iban: 'FR7612345000100001234567849' },
      lignesBanque: [ligneCsv],
      personnes: [],
      relevesImportes: [csv],
    })
    expect(analyse.limiteEmpreintes).toBe('compte')
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.retenues).toHaveLength(4)
  })
})
