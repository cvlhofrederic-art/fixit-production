import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { annulerImport, annulerReleveImporte, controlerAnnulationImport } from '@/lib/administrateur-judiciaire/db/annulation-releve'
import { cloturerCompteBancaire, enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { cloturerArreteCompte, decloturerArreteCompte, ouvrirArreteCompte } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { listerRelevesImportes } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { repoEcritures } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { compteBanque, soldeCompteCentimes } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { lignesVivantes } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import type { ReleveCompte } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import { AUJOURDHUI_ISO, CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * « Annuler tout l'import » dans la base locale (décision du 02/12/2026, point 913 · 4, choix A) : tous les relevés en
 * place d'un même fichier, en une transaction, avec un seul motif. Tout ou rien : un relevé refusé, ou une erreur en
 * cours d'écriture, et rien n'est écrit. Base de démonstration (Le Clos des Vignes, C2 ; jour figé au 04/06/2026).
 */

const dossier = join(__dirname, 'fixtures', 'releves')
/** Relevés 1 et 3 du fichier CFONB (un seul compte), datés de mai 2026 : 30/04 au 05/05 (4 lignes), 05/05 au 06/05 (1 ligne). */
const CFONB_MAI = readFileSync(join(dossier, 'releve-nominal.cfonb120.txt'), 'latin1')
  .replaceAll('\r\n', '\n')
  .split('\n')
  .filter((ligne) => !ligne.includes('00087654321'))
  .join('\n')
  .replaceAll(/([0-3]\d)1026/g, (_, quantieme: string) => `${quantieme}0526`)
  .replaceAll('300926', '300426')
const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'
const MOTIF = { motif: 'mauvaise_fiche' as const }
const AUJOURDHUI_FR = AUJOURDHUI_ISO.split('-').reverse().join('/')

const etat = () => useDonneesStore.getState()
const ecritures = () => ajDb.ecritures.toArray()
const gardes = () => listerRelevesImportes('C2')
const solde = async (jusquau?: string) => soldeCompteCentimes(lignesVivantes(await ecritures()), compteBanque(banqueId), jusquau)
/** Photographie de ce qu'un refus ne doit pas changer : base et état de l'écran. */
const photo = async () => ({
  ecritures: await ecritures(),
  releves: await gardes(),
  journal: await ajDb.activityLog.count(),
  etat: etat().ecritures,
})

const lus = (): ReleveCompte[] => lireReleve(CFONB_MAI).releves
/** Troisième relevé du fichier, fictif : le second relevé, décalé d'un jour. */
const troisieme = (): ReleveCompte => {
  const second = lus()[1]
  return {
    ...second,
    rang: 4,
    dateOuverture: '2026-05-06',
    dateCloture: '2026-05-07',
    soldeOuvertureMineur: second.soldeClotureMineur,
    soldeClotureMineur: second.soldeClotureMineur + (second.soldeClotureMineur - second.soldeOuvertureMineur),
    mouvements: second.mouvements.map((mouvement) => ({ ...mouvement, date: '2026-05-07' })),
  }
}
const importer = (releves: readonly ReleveCompte[] = lus()) =>
  importerReleveSurCompte(
    'C2',
    banqueId,
    releves.flatMap((releve) => releve.mouvements),
    releves.map((releve) => ({ releve, repris: releve.mouvements })),
  )
const importId = async (): Promise<string> => (await gardes())[0].importId as string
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
  banqueId = (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })).id
})

afterEach(() => vi.restoreAllMocks())

describe('annulation de tout l’import : réussie', () => {
  it('tous les relevés du fichier, un seul motif, écritures contraires et traces comme pour un relevé ; rien n’est modifié', async () => {
    await importer()
    const avant = await ecritures(),
      id = await importId()
    expect((await gardes()).map((releve) => [releve.dateOuverture, releve.dateCloture, releve.nombreMouvements])).toEqual([
      ['2026-04-30', '2026-05-05', 4],
      ['2026-05-05', '2026-05-06', 1],
    ])
    expect(await controlerAnnulationImport('C2', id)).toMatchObject({ refus: null, lignes: 5, dejaAnnules: 0 })

    const { releves, contraires } = await annulerImport('C2', id, { motif: 'autre', precision: ' Fichier de test ' })

    const annulables = avant.filter((ecriture) => ecriture.releve || ecriture.compte === '471')
    expect(contraires.map((contraire) => contraire.annulation?.ecritureId).sort()).toEqual(annulables.map((ecriture) => ecriture.id).sort())
    expect(releves).toHaveLength(2)
    for (const releve of await gardes()) expect(releve.annulation).toMatchObject({ le: AUJOURDHUI_ISO, motif: 'autre', precision: 'Fichier de test' })
    expect((await gardes()).map((releve) => releve.annulation?.lignes)).toEqual([4, 1])
    const apres = await ecritures()
    for (const ecriture of avant) expect(apres.find((candidate) => candidate.id === ecriture.id)).toEqual(ecriture)
    expect(apres).toHaveLength(avant.length + contraires.length)
    expect(await solde()).toBeNull()
    // Chaque écriture contraire renvoie au relevé de l'écriture qu'elle annule.
    for (const releve of await gardes()) {
      const duReleve = contraires.filter((contraire) => contraire.annulation?.releveId === releve.id)
      expect(duReleve).toHaveLength((releve.annulation?.lignes ?? 0) + (releve.annulation?.aVentiler ?? 0))
    }
    // Traces : une modification par relevé ; l'état de l'écran porte les écritures contraires.
    const traces = (await ajDb.activityLog.where('entite').equals('relevesImportes').toArray()).filter((trace) => trace.action === 'update')
    expect(traces).toHaveLength(2)
    for (const contraire of contraires) expect(etat().ecritures.find((ecriture) => ecriture.id === contraire.id)).toEqual(contraire)
    // Le même fichier peut être importé de nouveau.
    await expect(importer()).resolves.toHaveLength(5)
  })

  it('relevé déjà annulé laissé de côté ; autre import du même compte jamais touché', async () => {
    await importer([...lus(), troisieme()])
    const id = await importId()
    const [premier] = await gardes()
    await annulerReleveImporte('C2', premier.id, MOTIF)
    const autre: ReleveCompte = { ...troisieme(), dateOuverture: '2026-05-10', dateCloture: '2026-05-11', mouvements: troisieme().mouvements.map((m) => ({ ...m, date: '2026-05-11' })) }
    await importer([autre])
    const avantPremier = (await gardes()).find((releve) => releve.id === premier.id)

    expect(await controlerAnnulationImport('C2', id)).toMatchObject({ refus: null, lignes: 2, dejaAnnules: 1 })
    const { releves } = await annulerImport('C2', id, { motif: 'mauvaise_copropriete' })
    expect(releves.map((releve) => releve.dateCloture)).toEqual(['2026-05-06', '2026-05-07'])
    const apres = await gardes()
    expect(apres.find((releve) => releve.id === premier.id)).toEqual(avantPremier)
    expect(apres.map((releve) => releve.annulation?.motif ?? null)).toEqual(['mauvaise_fiche', 'mauvaise_copropriete', 'mauvaise_copropriete', null])
  })

  it('arrêté en cours : accepté et annoncé, son solde compta se recalcule', async () => {
    await importer()
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: 0 })
    await expect(cloturerArreteCompte(arrete.id)).rejects.toThrow()
    expect(await controlerAnnulationImport('C2', await importId())).toMatchObject({ refus: null, arreteEnCours: '2026-05-31', lignesArreteEnCours: 5 })
    await annulerImport('C2', await importId(), MOTIF)
    expect(await cloturerArreteCompte(arrete.id)).toMatchObject({ statut: 'Clôturé', soldeComptaCentimes: 0 })
  })
})

describe('annulation de tout l’import : tout ou rien', () => {
  const refuse = async (motif: string | RegExp, importAnnule?: string) => {
    const id = importAnnule ?? (await importId())
    const avant = await photo()
    await expect(annulerImport('C2', id, MOTIF)).rejects.toThrow(motif)
    expect(await photo()).toEqual(avant)
  }

  it('un encaissement imputé sur un seul relevé : rien n’est annulé, le relevé est nommé', async () => {
    const [virement] = await importer()
    await etat().imputerEncaissement(virement.id, unCoproprietaire().id, AUJOURDHUI_ISO)
    await refuse(/^Aucun relevé de cet import n’est annulé, à cause du relevé du 30\/04\/2026 au 05\/05\/2026\. 1 encaissement de ce relevé est imputé/)
  })

  it('arrêté clôturé qui ne couvre que le premier relevé : tout est refusé ; après la déclôture : accepté', async () => {
    await importer()
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-05', soldeBanqueCentimes: (await solde('2026-05-05')) as number })
    await cloturerArreteCompte(arrete.id)
    await refuse(
      'Aucun relevé de cet import n’est annulé, à cause du relevé du 30/04/2026 au 05/05/2026. ' +
        '4 lignes sont datées au plus tard du 05/05/2026, date du dernier arrêté clôturé de ce compte. Rien n’est annulé : déclôturer d’abord cet arrêté, puis annuler le relevé.',
    )
    await decloturerArreteCompte(arrete.id)
    await expect(annulerImport('C2', await importId(), MOTIF)).resolves.toMatchObject({ releves: [{}, {}] })
  })

  it('compte clôturé : accepté sans arrêté clôturé ; avec, refus dit « ne s’annule plus depuis cet écran »', async () => {
    await importer()
    const arrete = await ouvrirArreteCompte(banqueId, { dateArrete: '2026-05-31', soldeBanqueCentimes: (await solde('2026-05-31')) as number })
    await cloturerArreteCompte(arrete.id)
    await cloturerCompteBancaire(banqueId)
    await refuse(
      'Aucun relevé de cet import n’est annulé, à cause du relevé du 30/04/2026 au 05/05/2026. ' +
        'Ce compte est clôturé et son arrêté clôturé du 31/05/2026 couvre 4 lignes de ce relevé\u00A0: ' +
        'il ne se déclôture plus, et ce relevé ne s’annule plus depuis cet écran. 1 autre relevé de cet import est refusé aussi.',
    )
  })

  it('compte clôturé sans arrêté : accepté', async () => {
    await importer()
    await cloturerCompteBancaire(banqueId)
    await expect(annulerImport('C2', await importId(), MOTIF)).resolves.toMatchObject({ releves: [{}, {}] })
  })

  it('une ligne manque au journal : refus, le relevé est nommé', async () => {
    const creees = await importer()
    await ajDb.ecritures.delete(creees[4].id)
    await refuse(/à cause du relevé du 05\/05\/2026 au 06\/05\/2026\. Ce relevé annonce 1 ligne, aucune n’est retrouvée dans le journal de banque/)
  })

  it('erreur au milieu de l’écriture (second relevé) : la transaction est défaite en entier', async () => {
    await importer()
    const creer = repoEcritures.create.bind(repoEcritures)
    let creations = 0
    vi.spyOn(repoEcritures, 'create').mockImplementation(async (...parametres) => {
      creations += 1
      if (creations === 7) throw new Error('Disque plein')
      return creer(...parametres)
    })
    await refuse('Disque plein')
    expect(creations).toBe(7)
  })

  it('moins de deux relevés en place, tous annulés, import inconnu ou d’une autre copropriété : refus', async () => {
    await importer()
    const id = await importId()
    const [premier, second] = await gardes()
    await refuse('Import introuvable pour cette copropriété.', 'inconnu')
    await expect(annulerImport('C1', id, MOTIF)).rejects.toThrow('Import introuvable pour cette copropriété.')
    await expect(controlerAnnulationImport('C1', id)).rejects.toThrow('Import introuvable pour cette copropriété.')
    await annulerReleveImporte('C2', premier.id, MOTIF)
    await refuse('Il ne reste qu’un relevé à annuler dans cet import : utiliser « Annuler ce relevé ».')
    await annulerReleveImporte('C2', second.id, MOTIF)
    await refuse('Tous les relevés de cet import sont déjà annulés.')
  })

  it('relevés gardés avant l’identifiant d’import : jamais pris pour un même import', async () => {
    await importer()
    await ajDb.relevesImportes.toCollection().modify((releve) => {
      delete releve.importId
    })
    await refuse('Import introuvable pour cette copropriété.', 'x')
    await refuse('Import introuvable pour cette copropriété.', '')
    await refuse('Import introuvable pour cette copropriété.', undefined as unknown as string)
  })

  it('saisie refusée : motif absent, « Autre erreur » sans précision', async () => {
    await importer()
    const id = await importId()
    const avant = await photo()
    await expect(annulerImport('C2', id, { motif: '' as never })).rejects.toThrow('Choisir le motif de l’annulation.')
    await expect(annulerImport('C2', id, { motif: 'autre' })).rejects.toThrow('Motif « Autre erreur » : dire laquelle dans « Précision ».')
    expect(await photo()).toEqual(avant)
  })

  it('deux annulations lancées ensemble : une seule passe', async () => {
    await importer()
    const id = await importId()
    const resultats = await Promise.allSettled([annulerImport('C2', id, MOTIF), annulerImport('C2', id, MOTIF)])
    expect(resultats.map((resultat) => resultat.status).sort()).toEqual(['fulfilled', 'rejected'])
    const refus = resultats.find((resultat) => resultat.status === 'rejected') as PromiseRejectedResult
    expect((refus.reason as Error).message).toBe('Tous les relevés de cet import sont déjà annulés.')
    expect(await solde()).toBeNull()
  })

  it('un relevé annulé seul une fois l’import annulé : refusé « déjà annulé »', async () => {
    await importer()
    await annulerImport('C2', await importId(), MOTIF)
    const [premier] = await gardes()
    await expect(annulerReleveImporte('C2', premier.id, MOTIF)).rejects.toThrow(`Relevé déjà annulé le ${AUJOURDHUI_FR}.`)
  })
})
