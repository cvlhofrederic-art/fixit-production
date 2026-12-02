import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { imputerEnFile } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/file-ecritures'
import { annulerReleveImporte, controlerAnnulationReleve } from '@/lib/administrateur-judiciaire/db/annulation-releve'
import { cloturerCompteBancaire, enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import {
  cloturerArreteCompte,
  decloturerArreteCompte,
  listerArretes,
  ouvrirArreteCompte,
} from '@/lib/administrateur-judiciaire/db/rapprochements'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import * as relevesImportesBase from '@/lib/administrateur-judiciaire/db/releves-importes'
import { listerRelevesImportes } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import {
  compteBanque,
  lignesAvantOuverture,
  soldeCompteBancaireCentimes,
  soldeCompteCentimes,
} from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { lignesVivantes } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import type { ReleveCompte } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import type { ReleveRepris } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { AUJOURDHUI_ISO, CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * Annulation d'un relevé importé par erreur, dans la base locale (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A). Une transaction : une écriture contraire par écriture 512 et 471 du relevé, le relevé gardé marqué
 * « Annulé », tout tracé au journal d'activité ; rien n'est modifié ni supprimé. Un refus n'écrit rien. Base de
 * démonstration (Le Clos des Vignes, C2 ; jour figé au 04/06/2026), fichiers fictifs.
 */

const dossier = join(__dirname, 'fixtures', 'releves')
const CFONB = readFileSync(join(dossier, 'releve-nominal.cfonb120.txt'), 'latin1').replaceAll('\r\n', '\n')
/** Relevés 1 et 3 du fichier CFONB : ceux du seul compte 12345 00010 00012345678 (4 mouvements, puis 1). */
const CFONB_UN_COMPTE = CFONB.split('\n')
  .filter((ligne) => !ligne.includes('00087654321'))
  .join('\n')
const CAMT = readFileSync(join(dossier, 'releve-nominal.camt053.xml'), 'utf8')
const CAMT_UN_RELEVE = CAMT.slice(0, CAMT.lastIndexOf('<Stmt>')) + CAMT.slice(CAMT.lastIndexOf('</Stmt>') + '</Stmt>'.length)
/** Le même relevé daté avant le jour de la démonstration : du 30/04/2026 au 05/05/2026 (un arrêté peut le couvrir). */
const CAMT_MAI = CAMT_UN_RELEVE.replaceAll('2026-10-', '2026-05-').replaceAll('2026-09-30', '2026-04-30')
const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'
const MOTIF = { motif: 'mauvaise_fiche' as const }

const etat = () => useDonneesStore.getState()
const minuit = (iso: string): Date => {
  const [annee, mois, quantieme] = iso.split('-').map(Number)
  return new Date(annee, mois - 1, quantieme)
}
const entiers = (releves: readonly ReleveCompte[]): ReleveRepris[] => releves.map((releve) => ({ releve, repris: releve.mouvements }))
const lignesDe = (releves: readonly ReleveRepris[]) => releves.flatMap((releve) => releve.repris)
const importer = (texte: string, compteId = banqueId) => {
  const releves = entiers(lireReleve(texte).releves)
  return importerReleveSurCompte('C2', compteId, lignesDe(releves), releves)
}
const ecritures = () => ajDb.ecritures.toArray()
const solde = async (jusquau?: string, compteId = banqueId) => soldeCompteCentimes(await ecritures(), compteBanque(compteId), jusquau)
const journalDesEcritures = () => ajDb.activityLog.where('entite').equals('ecritures').count()
/** Photographie de ce qu'un refus ne doit pas changer. */
const photo = async () => ({
  ecritures: await ecritures(),
  releves: await listerRelevesImportes('C2'),
  journal: await ajDb.activityLog.count(),
  coproprietaires: await ajDb.coproprietaires.toArray(),
})
/** Un copropriétaire de la copropriété C2. */
const unCoproprietaire = () => {
  const lots = new Set(etat().lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id))
  return etat().coproprietaires.find((personne) => lots.has(personne.lotId)) as { id: string }
}

let banqueId: string

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
  banqueId = (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', iban: IBAN_FIXTURE, bic: null, etablissement: null })).id
})

describe('annulation réussie : écritures contraires, rien n’est effacé', () => {
  it('une écriture contraire par 512 et par 471 du relevé ; les écritures d’origine et l’autre relevé du fichier ne changent pas', async () => {
    await importer(CFONB_UN_COMPTE)
    const [premier, second] = await listerRelevesImportes('C2')
    const avant = await ecritures(),
      duPremier = avant.filter((ecriture) => ecriture.releve?.releveId === premier.id),
      sorties = duPremier.filter((ecriture) => ecriture.sens === 'credit').length,
      soldeDuSecond = soldeCompteCentimes(
        avant.filter((ecriture) => ecriture.releve?.releveId === second.id),
        compteBanque(banqueId),
      ),
      journalAvant = await journalDesEcritures()
    expect(duPremier).toHaveLength(4)
    expect(premier.importId).toBeTruthy()
    expect(second.importId).toBe(premier.importId)

    const { releve, contraires } = await annulerReleveImporte('C2', premier.id, MOTIF)

    expect(contraires).toHaveLength(4 + sorties)
    expect(releve.annulation).toEqual({ le: AUJOURDHUI_ISO, motif: 'mauvaise_fiche', precision: null, lignes: 4, aVentiler: sorties })
    const apres = await ecritures()
    // Rien n'est modifié ni supprimé : chaque écriture d'avant est encore là, telle quelle.
    for (const ecriture of avant) expect(apres.find((candidate) => candidate.id === ecriture.id)).toEqual(ecriture)
    expect(apres).toHaveLength(avant.length + contraires.length)
    for (const contraire of contraires) {
      const origine = avant.find((ecriture) => ecriture.id === contraire.annulation?.ecritureId) as Ecriture
      expect(contraire).toMatchObject({ journalId: origine.journalId, compte: origine.compte, montant: origine.montant })
      expect(contraire.sens).not.toBe(origine.sens)
      // Règle validée le 17/11/2026 (J67, R121 et R122) : datée du jour de l'annulation, pas du jour de l'écriture annulée.
      expect(contraire.date.getTime()).toBe(minuit(AUJOURDHUI_ISO).getTime())
      expect(contraire.date.getTime()).not.toBe(origine.date.getTime())
      expect(contraire.libelle).toContain(`Annulation du ${AUJOURDHUI_ISO.split('-').reverse().join('/')} (Importé sur la mauvaise fiche de compte) · écriture du `)
      expect(contraire.annulation).toEqual({ releveId: premier.id, ecritureId: origine.id, le: AUJOURDHUI_ISO })
      expect(contraire.releve).toBeUndefined()
      expect(apres.find((ecriture) => ecriture.id === contraire.id)).toEqual(contraire)
    }
    // Solde du compte, toutes écritures comptées : celui du second relevé seul ; le compte d'attente du premier est soldé.
    expect(await solde()).toBe(soldeDuSecond)
    const attenteDuPremier = avant.filter((ecriture) => ecriture.compte === '471' && duPremier.some((ligne) => ecriture.libelle.endsWith(`relevé ${ligne.id}`)))
    expect(attenteDuPremier).toHaveLength(sorties)
    expect(soldeCompteCentimes(apres, '471')).toBe((soldeCompteCentimes(avant, '471') ?? 0) - (soldeCompteCentimes(attenteDuPremier, '471') ?? 0))
    // Solde à une date : il se lit sur les lignes vivantes (l'écriture contraire n'est pas datée du jour de la ligne).
    expect(soldeCompteCentimes(lignesVivantes(apres), compteBanque(banqueId), '2026-10-05')).toBe(
      soldeCompteCentimes(avant.filter((ecriture) => ecriture.releve?.releveId === second.id), compteBanque(banqueId), '2026-10-05'),
    )
    expect(lignesVivantes(apres).filter((ecriture) => ecriture.releve?.releveId === premier.id)).toEqual([])
    expect(lignesVivantes(apres).filter((ecriture) => ecriture.releve?.releveId === second.id)).toHaveLength(1)
    // Traces : une création par écriture contraire, une modification du relevé avec l'état d'avant et d'après.
    expect(await journalDesEcritures()).toBe(journalAvant + contraires.length)
    const traces = (await ajDb.activityLog.where('entite').equals('relevesImportes').toArray()).filter((trace) => trace.action === 'update')
    expect(traces).toHaveLength(1)
    expect((traces[0].avant as { annulation?: unknown }).annulation).toBeUndefined()
    expect((traces[0].apres as { annulation?: unknown }).annulation).toEqual(releve.annulation)
    // L'état de l'écran porte les écritures contraires ; le second relevé reste en place.
    for (const contraire of contraires) expect(etat().ecritures.find((ecriture) => ecriture.id === contraire.id)).toEqual(contraire)
    expect((await listerRelevesImportes('C2')).map((garde) => garde.annulation?.le ?? null)).toEqual([AUJOURDHUI_ISO, null])
  })

  it('motif et précision gardés sur le relevé ; relevé sans ligne : seul le relevé est marqué', async () => {
    const [releve] = lireReleve(CAMT_UN_RELEVE).releves
    await importerReleveSurCompte('C2', banqueId, [], [{ releve, repris: [] }])
    const [garde] = await listerRelevesImportes('C2')
    const nombre = await ajDb.ecritures.count()
    const resultat = await annulerReleveImporte('C2', garde.id, { motif: 'autre', precision: ' Relevé de test ' })
    expect(resultat.contraires).toEqual([])
    expect(resultat.releve.annulation).toEqual({ le: AUJOURDHUI_ISO, motif: 'autre', precision: 'Relevé de test', lignes: 0, aVentiler: 0 })
    expect(await ajDb.ecritures.count()).toBe(nombre)
  })

  it('les lignes d’un import CSV du même compte ne sont jamais annulées avec un relevé', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-02', libelle: 'VIR CSV', montant: 12.5 }])
    await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    const { contraires } = await annulerReleveImporte('C2', garde.id, MOTIF)
    const csv = (await ecritures()).find((ecriture) => ecriture.libelle === 'VIR CSV') as Ecriture
    expect(contraires.map((contraire) => contraire.annulation?.ecritureId)).not.toContain(csv.id)
    expect(await solde()).toBe(1250)
  })
})

describe('refus : rien n’est écrit', () => {
  it('saisie refusée (motif absent, « Autre erreur » sans précision)', async () => {
    await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    const avant = await photo()
    await expect(annulerReleveImporte('C2', garde.id, { motif: '' as never })).rejects.toThrow('Choisir le motif de l’annulation.')
    await expect(annulerReleveImporte('C2', garde.id, { motif: 'autre' })).rejects.toThrow('Motif « Autre erreur » : dire laquelle dans « Précision ».')
    expect(await photo()).toEqual(avant)
  })

  it('relevé introuvable, ou d’une autre copropriété', async () => {
    await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    const avant = await photo()
    await expect(annulerReleveImporte('C1', garde.id, MOTIF)).rejects.toThrow('Relevé introuvable pour cette copropriété.')
    await expect(annulerReleveImporte('C2', 'inconnu', MOTIF)).rejects.toThrow('Relevé introuvable pour cette copropriété.')
    await expect(controlerAnnulationReleve('C1', garde.id)).rejects.toThrow('Relevé introuvable pour cette copropriété.')
    expect(await photo()).toEqual(avant)
  })

  it('deux annulations lancées ensemble : une seule passe, l’autre est refusée « déjà annulé »', async () => {
    await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    const resultats = await Promise.allSettled([annulerReleveImporte('C2', garde.id, MOTIF), annulerReleveImporte('C2', garde.id, MOTIF)])
    expect(resultats.map((resultat) => resultat.status).sort()).toEqual(['fulfilled', 'rejected'])
    const refus = resultats.find((resultat) => resultat.status === 'rejected') as PromiseRejectedResult
    expect((refus.reason as Error).message).toBe(`Relevé déjà annulé le ${AUJOURDHUI_ISO.split('-').reverse().join('/')}.`)
    expect((await ecritures()).filter((ecriture) => ecriture.annulation)).toHaveLength(4 + 2)
    expect(await solde()).toBe(0)
  })

  it('encaissement imputé à un copropriétaire : refus, ni écriture ni relevé ni solde touchés', async () => {
    const [virement] = await importer(CAMT_UN_RELEVE)
    await etat().imputerEncaissement(virement.id, unCoproprietaire().id, AUJOURDHUI_ISO)
    const [garde] = await listerRelevesImportes('C2')
    const avant = await photo()
    const controle = await controlerAnnulationReleve('C2', garde.id)
    expect(controle.refus).toMatch(/^1 encaissement de ce relevé est imputé à un copropriétaire \(contrepartie 450\)\./)
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).rejects.toThrow(controle.refus as string)
    expect(await photo()).toEqual(avant)
  })
})

describe('arrêtés du compte', () => {
  it('arrêté clôturé qui couvre les lignes : refus ; après la déclôture : accepté', async () => {
    await importer(CAMT_MAI)
    const [garde] = await listerRelevesImportes('C2')
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: (await solde('2026-05-31')) as number })
    await cloturerArreteCompte(arrete.id)
    const avant = await photo()
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).rejects.toThrow(
      '4 lignes sont datées au plus tard du 31/05/2026, date du dernier arrêté clôturé de ce compte. ' +
        'Rien n’est annulé : déclôturer d’abord cet arrêté, puis annuler le relevé.',
    )
    expect(await photo()).toEqual(avant)
    await decloturerArreteCompte(arrete.id)
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).resolves.toMatchObject({ releve: { annulation: { lignes: 4 } } })
  })

  it('imputé ET arrêté clôturé : le refus sans issue est dit, pas la déclôture', async () => {
    const [virement] = await importer(CAMT_MAI)
    await etat().imputerEncaissement(virement.id, unCoproprietaire().id, AUJOURDHUI_ISO)
    const [garde] = await listerRelevesImportes('C2')
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: (await solde('2026-05-31')) as number })
    await cloturerArreteCompte(arrete.id)
    const { refus } = await controlerAnnulationReleve('C2', garde.id)
    expect(refus).toMatch(/^1 encaissement de ce relevé est imputé/)
    expect(refus).toContain('Ses lignes sont aussi dans une période arrêtée (dernier arrêté clôturé du 31/05/2026)')
    expect(refus).not.toMatch(/déclôturer d’abord/)
  })

  it('arrêté en cours : accepté et annoncé ; son solde compta se recalcule, la clôture se fait sur le solde corrigé', async () => {
    await importer(CAMT_MAI)
    const [garde] = await listerRelevesImportes('C2')
    // Solde banque de 0 : l'arrêté n'est pas à l'équilibre tant que les lignes du relevé comptent.
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: 0 })
    await expect(cloturerArreteCompte(arrete.id)).rejects.toThrow()
    expect(await controlerAnnulationReleve('C2', garde.id)).toMatchObject({ refus: null, arreteEnCours: '2026-05-31', lignes: 4 })
    await annulerReleveImporte('C2', garde.id, MOTIF)
    expect(await cloturerArreteCompte(arrete.id)).toMatchObject({ statut: 'Clôturé', soldeComptaCentimes: 0 })
    expect((await listerArretes(banqueId)).arretes).toHaveLength(1)
  })

  it('arrêté ouvert après l’annulation, daté entre les lignes et le jour de l’annulation : son solde compta ne compte pas les lignes annulées', async () => {
    await importer(CAMT_MAI)
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, MOTIF)
    // Les écritures contraires sont datées du 04/06/2026 : au 31/05/2026, seules les lignes annulées sont en base.
    expect(await solde('2026-05-31')).not.toBe(0)
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: 0 })
    expect(arrete.soldeComptaCentimes).toBe(0)
    expect(await cloturerArreteCompte(arrete.id)).toMatchObject({ statut: 'Clôturé', soldeComptaCentimes: 0 })
  })

  it('fiche de compte clôturée, arrêté clôturé qui couvre les lignes : refus sans marche à suivre d’abandon, que rien ne lève', async () => {
    await importer(CAMT_MAI)
    const [garde] = await listerRelevesImportes('C2')
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: (await solde('2026-05-31')) as number })
    await cloturerArreteCompte(arrete.id)
    await cloturerCompteBancaire(banqueId)
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).rejects.toThrow(
      'Ce compte est clôturé et 4 lignes de ce relevé sont datées au plus tard du 31/05/2026, date de son dernier arrêté clôturé : ' +
        'le relevé ne s’annule qu’après la déclôture de cet arrêté. ' +
        'Les arrêtés d’un compte clôturé ne se déclôturent plus\u00A0: ce relevé ne s’annule plus depuis cet écran.',
    )
    // PR 857 : les arrêtés d'un compte clôturé sont en lecture seule, la déclôture y est refusée.
    const avant = await photo()
    await expect(decloturerArreteCompte(arrete.id)).rejects.toThrow('Compte bancaire clôturé : aucune écriture d’arrêté (arrêtés en lecture seule).')
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).rejects.toThrow(/^Ce compte est clôturé/)
    expect(await photo()).toEqual(avant)
  })

  it('fiche de compte clôturée sans arrêté clôturé : acceptée', async () => {
    await importer(CAMT_MAI)
    const [garde] = await listerRelevesImportes('C2')
    await cloturerCompteBancaire(banqueId)
    await expect(annulerReleveImporte('C2', garde.id, MOTIF)).resolves.toMatchObject({ releve: { annulation: { lignes: 4 } } })
  })
})

/**
 * Solde d'ouverture (PR 848) et relevé annulé (PR 913). Solde du compte = solde d'ouverture + lignes datées après son
 * jour, hors lignes annulées ET leurs écritures contraires. Le piège : une ligne datée avant le solde d'ouverture n'entre
 * pas dans le solde, mais son écriture contraire, datée du jour de l'annulation, y entrerait seule.
 * Relevé de mai : 01/05 +350,00 ; 02/05 -1 234,56 ; 03/05 +120,00 ; 05/05 -12,50. Ouverture au 02/05 : 365,44 €.
 */
describe('solde d’ouverture du compte et relevé annulé', () => {
  const OUVERTURE = { centimes: 36_544, au: '2026-05-02' }
  /** Solde du compte, tel que l'écran le lit : sur les lignes vivantes. */
  const soldeDuCompte = async (jusquau?: string) => soldeCompteBancaireCentimes(lignesVivantes(await ecritures()), banqueId, OUVERTURE, jusquau)

  beforeEach(async () => {
    await enregistrerCompteBancaire(
      'C2',
      {
        nature: 'courant',
        libelle: 'Compte principal',
        iban: IBAN_FIXTURE,
        bic: null,
        etablissement: null,
        soldeOuverture: { montant: '365,44', au: OUVERTURE.au },
      },
      { id: banqueId },
    )
    await importer(CAMT_MAI)
  })

  it('le solde revient au solde d’ouverture, à toute date, et aucune ligne n’est plus « déjà comprise » dans ce solde', async () => {
    expect(await soldeDuCompte()).toBe(47_294)
    expect(lignesAvantOuverture(lignesVivantes(await ecritures()), banqueId, OUVERTURE)).toBe(2)
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, MOTIF)
    for (const date of [undefined, '2026-05-02', '2026-05-31', AUJOURDHUI_ISO]) expect(await soldeDuCompte(date)).toBe(OUVERTURE.centimes)
    expect(lignesAvantOuverture(lignesVivantes(await ecritures()), banqueId, OUVERTURE)).toBe(0)
    // Lu sur toutes les écritures, le solde serait faux : les écritures contraires des lignes d'avant l'ouverture y entrent seules.
    expect(soldeCompteBancaireCentimes(await ecritures(), banqueId, OUVERTURE)).not.toBe(OUVERTURE.centimes)
    expect(lignesAvantOuverture(await ecritures(), banqueId, OUVERTURE)).toBe(2)
  })

  it('le constat relit le solde d’ouverture de la fiche : 2 lignes sur 4 comptent dans le solde du compte et dans l’arrêté en cours', async () => {
    await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-04', soldeBanqueCentimes: 0 })
    const [garde] = await listerRelevesImportes('C2')
    // 03/05 et 05/05 comptent dans le solde du compte ; 03/05 seule dans l'arrêté du 04/05.
    expect(await controlerAnnulationReleve('C2', garde.id)).toMatchObject({
      lignes: 4,
      lignesDansLeSolde: 2,
      arreteEnCours: '2026-05-04',
      lignesArreteEnCours: 1,
    })
  })

  it('arrêté en cours avant l’annulation, puis arrêté du jour de l’annulation : solde compta = solde d’ouverture, à la clôture comme à l’ouverture', async () => {
    const mai = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: OUVERTURE.centimes })
    expect(mai.soldeComptaCentimes).toBe(47_294)
    await expect(cloturerArreteCompte(mai.id)).rejects.toThrow()
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, MOTIF)
    expect(await cloturerArreteCompte(mai.id)).toMatchObject({ statut: 'Clôturé', soldeComptaCentimes: OUVERTURE.centimes })
    // Le jour de l'annulation est aussi la date des écritures contraires.
    const juin = await ouvrirArreteCompte(banqueId, { dateArrete: AUJOURDHUI_ISO, soldeBanqueCentimes: OUVERTURE.centimes })
    expect(juin.soldeComptaCentimes).toBe(OUVERTURE.centimes)
    expect(await cloturerArreteCompte(juin.id)).toMatchObject({ statut: 'Clôturé', soldeComptaCentimes: OUVERTURE.centimes })
  })

  it('relevé importé de nouveau après l’annulation : le solde est celui d’un seul import', async () => {
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, MOTIF)
    await importer(CAMT_MAI)
    expect(await soldeDuCompte()).toBe(47_294)
    expect(lignesAvantOuverture(lignesVivantes(await ecritures()), banqueId, OUVERTURE)).toBe(2)
  })
})

describe('après l’annulation : le relevé peut être importé de nouveau', () => {
  it('sur la même fiche : un nouveau relevé gardé, l’ancien reste « Annulé » ; le solde est celui d’un seul import', async () => {
    await importer(CAMT_UN_RELEVE)
    const unSeul = await solde()
    const [garde] = await listerRelevesImportes('C2')
    await expect(importer(CAMT_UN_RELEVE)).rejects.toThrow(/déjà importé sur ce compte/)
    await annulerReleveImporte('C2', garde.id, MOTIF)
    await expect(importer(CAMT_UN_RELEVE)).resolves.toHaveLength(4)
    const gardes = await listerRelevesImportes('C2')
    expect(gardes.map((releve) => releve.annulation?.le ?? null)).toEqual([AUJOURDHUI_ISO, null])
    expect(gardes[1].importId).not.toBe(gardes[0].importId)
    expect(await solde()).toBe(unSeul)
  })

  it('sur une autre fiche du même IBAN (fiche clôturée puis recréée) : accepté', async () => {
    await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    await cloturerCompteBancaire(banqueId)
    const autre = await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Second compte', iban: IBAN_FIXTURE, bic: null, etablissement: null })
    await expect(importer(CAMT_UN_RELEVE, autre.id)).rejects.toThrow(/déjà importé sur un autre compte de la copropriété/)
    await annulerReleveImporte('C2', garde.id, MOTIF)
    await expect(importer(CAMT_UN_RELEVE, autre.id)).resolves.toHaveLength(4)
    expect((await listerRelevesImportes('C2')).map((releve) => [releve.banqueId, releve.annulation != null])).toEqual([
      [banqueId, true],
      [autre.id, false],
    ])
    expect(await solde(undefined, banqueId)).toBe(0)
    expect(await solde(undefined, autre.id)).not.toBe(0)
  })

  // Lien avec la décision du 28/11/2026, point #858 · 2 A (question 15, à trancher) : comportement codé, décrit ici.
  it('relevé de même période et d’autres soldes : refusé tant que le relevé gardé est en place, accepté une fois annulé', async () => {
    await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    const [lu] = lireReleve(CAMT_UN_RELEVE).releves
    const corrige: ReleveCompte = { ...lu, identifiant: null, soldeOuvertureMineur: lu.soldeOuvertureMineur + 100, soldeClotureMineur: lu.soldeClotureMineur + 100 }
    const reprendre = () => importerReleveSurCompte('C2', banqueId, lignesDe(entiers([corrige])), entiers([corrige]))
    await expect(reprendre()).rejects.toThrow(/déjà importé sur ce compte/)
    await annulerReleveImporte('C2', garde.id, { motif: 'autre', precision: 'Relevé corrigé par la banque' })
    await expect(reprendre()).resolves.toHaveLength(4)
  })
})

describe('relevé gardé : une seule modification permise, son annulation', () => {
  it('le repository générique (update sur tout champ, remove) n’est pas exporté ; marquerReleveAnnule ne pose que « annulation »', async () => {
    expect(Object.keys(relevesImportesBase)).not.toContain('repoRelevesImportes')
    await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    const annulation = { le: AUJOURDHUI_ISO, motif: 'autre' as const, precision: 'Essai', lignes: 4, aVentiler: 0 }
    const marque = await ajDb.transaction('rw', [ajDb.relevesImportes, ajDb.activityLog], () => relevesImportesBase.marquerReleveAnnule(garde.id, annulation))
    const { annulation: posee, updatedAt: _apres, ...reste } = marque,
      { annulation: _avant, updatedAt: _maj, ...origine } = garde
    expect(posee).toEqual(annulation)
    expect(reste).toEqual(origine)
    // Déjà annulé : refusé, le premier constat reste.
    await expect(relevesImportesBase.marquerReleveAnnule(garde.id, { ...annulation, motif: 'mauvaise_fiche' })).rejects.toThrow('Relevé déjà annulé')
    await expect(relevesImportesBase.marquerReleveAnnule('inconnu', annulation)).rejects.toThrow()
    expect((await listerRelevesImportes('C2'))[0].annulation).toEqual(annulation)
  })
})

describe('imputation d’une ligne annulée depuis un état périmé (autre onglet)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('l’imputation ne relit pas tout le journal de la copropriété : le relevé gardé de la ligne, et les écritures de son jour', async () => {
    const [virement] = await importer(CAMT_UN_RELEVE)
    const lectures = vi.spyOn(ajDb.ecritures, 'where')
    await expect(imputerEnFile(virement.id, unCoproprietaire().id)).resolves.toBe(true)
    expect(lectures.mock.calls.map(([index]) => index)).not.toContain('journalId')
  })

  it('refusée, sans contrepartie 450 ni solde de copropriétaire modifié', async () => {
    const [virement] = await importer(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    const perime = etat().ecritures
    await annulerReleveImporte('C2', garde.id, MOTIF)
    // L'autre onglet n'a pas vu l'annulation : son état porte encore la ligne, sans son écriture contraire.
    useDonneesStore.setState({ ecritures: perime })
    const avant = await photo()
    await expect(imputerEnFile(virement.id, unCoproprietaire().id)).rejects.toThrow('Ligne annulée avec son relevé : recharger l’écran.')
    expect(await photo()).toEqual(avant)
    expect(etat().ecritures.some((ecriture) => ecriture.compte.startsWith('450-'))).toBe(false)
  })

  it('une ligne en place s’impute toujours ; une seconde imputation de la même ligne n’écrit rien', async () => {
    const [virement] = await importer(CAMT_UN_RELEVE)
    const personne = unCoproprietaire()
    await expect(imputerEnFile(virement.id, personne.id)).resolves.toBe(true)
    // État périmé : la contrepartie 450 n'y est pas encore, mais elle est en base.
    useDonneesStore.setState({ ecritures: etat().ecritures.filter((ecriture) => !ecriture.compte.startsWith('450-')) })
    await expect(imputerEnFile(virement.id, personne.id)).resolves.toBe(false)
    expect((await ecritures()).filter((ecriture) => ecriture.compte.startsWith('450-'))).toHaveLength(1)
  })
})
