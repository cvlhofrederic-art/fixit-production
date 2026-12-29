import './fuseau-paris'
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Export et import complets et chiffrés de la base locale (décision du 16/12/2026 du responsable du projet ; note de
 * sécurité du 20/11/2026, point 5 A). Toutes les tables ; import seulement dans une base VIDE, de même version, du même
 * compte et du même mode ; tout ou rien. La liste des tables ci-dessous est FIGÉE : elle est à mettre à jour, avec
 * VERSION_ATTENDUE, à chaque nouvelle version de la base (db/schema.ts). Données et identifiants fictifs.
 */

const VERSION_ATTENDUE = 6
const TABLES_ATTENDUES = [
  'activityLog', 'ags', 'appelsDeFonds', 'assurances', 'banques', 'batiments', 'budgets', 'cabinets', 'cages',
  'changementsStatut', 'clesRepartition', 'comptes', 'comptesCoproprietaires', 'contrats', 'coproprietaires',
  'coproprietes', 'courriers', 'demandes', 'documents', 'echeances', 'echeancesAppel', 'ecritures', 'encaissements',
  'exercices', 'factures', 'fondsTravaux', 'identites', 'immeubles', 'impayes', 'journaux', 'lots', 'mandats',
  'modelesCourrier', 'notifications', 'occupants', 'planComptable', 'positions', 'presences', 'prestataires',
  'procurations', 'rapprochements', 'reglements', 'relevesImportes', 'resolutions', 'roles', 'sinistres', 'societes',
  'taches', 'traitements', 'travaux', 'utilisateurs',
]

const COMPTE_A = '00000000-0000-4000-8000-00000000000a'
const COMPTE_B = '00000000-0000-4000-8000-00000000000b'
const PHRASE = 'phrase fictive de test'
const ITERATIONS = 1000
const CLE_MODE = 'vitfix.aj.mode.v2'

/** Charge le module comme une page neuve : mode enregistré, compte vérifié, base fixée avant le schéma. */
async function ouvrirPage(mode: 'reel' | 'demo', compte = COMPTE_A) {
  vi.resetModules()
  localStorage.setItem(CLE_MODE, mode)
  const base = await import('@/lib/administrateur-judiciaire/db/base-active')
  const empreinte = await base.empreinteCompte(compte)
  base.fixerBaseActive({ nom: base.nomBaseLocale(mode, empreinte), empreinte })
  const { ajDb } = await import('@/lib/administrateur-judiciaire/db/schema')
  const sauvegarde = await import('@/lib/administrateur-judiciaire/db/sauvegarde')
  const chiffrement = await import('@/lib/administrateur-judiciaire/domain/sauvegarde/chiffrement')
  const serialisation = await import('@/lib/administrateur-judiciaire/domain/sauvegarde/serialisation')
  return { ajDb, empreinte, ...sauvegarde, ...chiffrement, ...serialisation }
}
type Page = Awaited<ReturnType<typeof ouvrirPage>>

/** Une ligne fictive dans CHAQUE table : date, clé posée à undefined, objet imbriqué. */
async function remplirToutesLesTables(ajDb: Page['ajDb']): Promise<void> {
  for (const table of ajDb.tables) {
    await table.put({
      id: `fictif-${table.name}`,
      coproprieteId: 'C-fictive',
      serie: 1,
      code: 'A',
      numero: `N-${table.name}`,
      date: new Date('2026-03-02T00:00:00.000Z'),
      motifCorrection: undefined,
      fiche: { nom: 'Personne Fictive', dates: [new Date('2026-01-15T00:00:00.000Z')] },
    })
  }
}

async function contenu(ajDb: Page['ajDb']): Promise<Record<string, unknown[]>> {
  const tables: Record<string, unknown[]> = {}
  for (const table of ajDb.tables) tables[table.name] = await table.toArray()
  return tables
}

const total = async (ajDb: Page['ajDb']) => (await Promise.all(ajDb.tables.map((t) => t.count()))).reduce((a, b) => a + b, 0)

const codeDe = async (action: () => Promise<unknown>): Promise<string> => {
  try {
    await action()
  } catch (e) {
    if (e instanceof Error && e.name === 'ErreurSauvegarde') return (e as Error & { code: string }).code
    throw e
  }
  return 'aucune erreur'
}

/** Un autre poste : la base du compte n'y existe pas encore. */
async function changerDePoste(ajDb: Page['ajDb']): Promise<void> {
  await ajDb.delete()
}

afterEach(async () => {
  vi.restoreAllMocks()
  localStorage.clear()
  for (const nom of await Dexie.getDatabaseNames()) await Dexie.delete(nom)
})

describe('export', () => {
  it('toutes les tables de la base sont exportées : liste figée, à mettre à jour à chaque version de la base', async () => {
    const page = await ouvrirPage('reel')
    await remplirToutesLesTables(page.ajDb)
    expect(page.ajDb.verno).toBe(VERSION_ATTENDUE)
    const { contenu: fichier, lignes, nomFichier } = await page.exporterBase(PHRASE, {
      iterations: ITERATIONS,
      maintenant: new Date(2026, 11, 16, 9, 5),
    })
    const enveloppe = page.lireEnveloppe(fichier, { iterationsMinimales: ITERATIONS })
    const clair = JSON.parse(await page.dechiffrerSauvegarde(enveloppe, PHRASE))
    expect(Object.keys(clair.tables).sort()).toEqual(TABLES_ATTENDUES)
    expect(TABLES_ATTENDUES).toHaveLength(51)
    for (const table of TABLES_ATTENDUES) expect(clair.tables[table], table).toHaveLength(1)
    expect(lignes).toBe(51)
    expect(nomFichier).toBe('vitfix-aj-sauvegarde-2026-12-16-0905.vitfixaj')
    expect(enveloppe.entete).toMatchObject({ versionSchema: VERSION_ATTENDUE, mode: 'reel', compte: page.empreinte })
    expect(clair.empreinte).toBe(await page.empreinteSha256(page.serialiserTables(await contenu(page.ajDb))))
    expect(fichier).not.toContain('Personne Fictive')
    expect(fichier).not.toContain(COMPTE_A)
  })

  it('en production, la clé est dérivée à 600 000 itérations', async () => {
    const page = await ouvrirPage('reel')
    const { contenu: fichier } = await page.exporterBase(PHRASE)
    expect(page.lireEnveloppe(fichier).entete.kdf.iterations).toBe(600_000)
  })

  it('refusé en démonstration, avec une phrase trop courte, ou si le compte de la base n’est pas vérifié', async () => {
    const demo = await ouvrirPage('demo')
    expect(await codeDe(() => demo.exporterBase(PHRASE, { iterations: ITERATIONS }))).toBe('mode_demonstration')
    const reel = await ouvrirPage('reel')
    expect(await codeDe(() => reel.exporterBase('onze caract', { iterations: ITERATIONS }))).toBe('phrase_trop_courte')
    vi.resetModules()
    localStorage.setItem(CLE_MODE, 'reel')
    const sansCompte = await import('@/lib/administrateur-judiciaire/db/sauvegarde')
    expect(await codeDe(() => sansCompte.exporterBase(PHRASE, { iterations: ITERATIONS }))).toBe('compte_inconnu')
  })

  it('une donnée d’un type non pris en charge arrête l’export, en nommant la table, la ligne et le champ', async () => {
    const page = await ouvrirPage('reel')
    await page.ajDb.table('lots').put({ id: 'L9', piece: new Map([['a', 1]]) })
    const erreur = await page.exporterBase(PHRASE, { iterations: ITERATIONS }).catch((e: unknown) => e)
    expect(erreur).toMatchObject({ name: 'ErreurSauvegarde', code: 'donnee_non_prise_en_charge' })
    expect((erreur as Error).message).toMatch(/« lots ».*« L9 ».*piece/)
  })

  it('un fichier que l’import refuserait pour sa taille n’est pas produit : l’export est refusé', async () => {
    const page = await ouvrirPage('reel')
    await remplirToutesLesTables(page.ajDb)
    const options = { iterations: ITERATIONS }
    const { contenu: fichier } = await page.exporterBase(PHRASE, options)
    expect(page.TAILLE_MAX_FICHIER).toBe(50 * 1024 * 1024)
    expect(await codeDe(() => page.exporterBase(PHRASE, { ...options, tailleMaximale: fichier.length - 1 }))).toBe(
      'sauvegarde_trop_volumineuse',
    )
    // Témoin : à la limite exacte, le fichier est produit (l'import l'accepte jusqu'à cette taille comprise).
    expect((await page.exporterBase(PHRASE, { ...options, tailleMaximale: fichier.length })).contenu).toHaveLength(fichier.length)
  })
})

describe('import', () => {
  it('base du même compte, vide, sur un autre poste : contenu identique (dates, undefined, clé composée, journal)', async () => {
    const depart = await ouvrirPage('reel')
    await remplirToutesLesTables(depart.ajDb)
    const avant = await contenu(depart.ajDb)
    const { contenu: fichier } = await depart.exporterBase(PHRASE, { iterations: ITERATIONS })
    await changerDePoste(depart.ajDb)

    const arrivee = await ouvrirPage('reel')
    expect(await total(arrivee.ajDb)).toBe(0)
    expect(await arrivee.importerBase(fichier, PHRASE, { iterationsMinimales: ITERATIONS })).toEqual({ lignes: 51 })
    const apres = await contenu(arrivee.ajDb)
    expect(apres).toStrictEqual(avant)
    const mandat = apres.mandats[0] as { date: Date; fiche: { dates: Date[] } }
    expect(mandat.date).toBeInstanceOf(Date)
    expect(mandat.fiche.dates[0]).toBeInstanceOf(Date)
    expect('motifCorrection' in (apres.mandats[0] as object)).toBe(true)
    expect(await arrivee.ajDb.table('echeancesAppel').get(['C-fictive', 'fictif-echeancesAppel'])).toBeDefined()
    expect(apres.activityLog).toHaveLength(1)
  })

  it('rattachement fait à l’écran Lots : sa marque et le journal survivent ; il s’annule après la restauration, sans redonner sa série', async () => {
    const depart = await ouvrirPage('reel')
    const suivi = { createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z', createdBy: null, updatedBy: null }
    await depart.ajDb.table('lots').add({ id: 'L1', coproprieteId: 'C1', numero: '1', tantiemes: { numerateur: 1, denominateur: 1 }, ...suivi })
    await depart.ajDb.table('identites').add({ id: 'i1', nature: 'physique', nom: 'Personne Fictive', prenom: null, ...suivi })
    const saisie = { lotId: 'L1', identiteId: 'i1', dateEntree: '2026-12-01' }
    const jour = { aujourdhui: '2026-12-19' }
    const { position, compte } = await (await import('@/lib/administrateur-judiciaire/db/lots')).rattacherCoproprietaire('C1', saisie, jour)
    const { contenu: fichier } = await depart.exporterBase(PHRASE, { iterations: ITERATIONS })
    await changerDePoste(depart.ajDb)

    const arrivee = await ouvrirPage('reel')
    await arrivee.importerBase(fichier, PHRASE, { iterationsMinimales: ITERATIONS })
    expect(await arrivee.ajDb.positions.toArray()).toEqual([position])
    expect(position.rattachement).toEqual({ compteCree: true })
    const lots = await import('@/lib/administrateur-judiciaire/db/lots')
    expect((await lots.lireAnnulationsPossibles('C1')).possibles.map((a) => a.positionId)).toEqual([position.id])
    expect((await lots.annulerRattachement('C1', position.id)).compteRetire).toBe(true)
    expect([compte.serie, (await lots.rattacherCoproprietaire('C1', saisie, jour)).compte.serie]).toEqual(['00001', '00002'])
  })

  it('refus nommés, sans aucune écriture : autre version, autre compte, autre mode, base non vide, format, fichier tronqué, phrase', async () => {
    const depart = await ouvrirPage('reel')
    await remplirToutesLesTables(depart.ajDb)
    const { contenu: fichier } = await depart.exporterBase(PHRASE, { iterations: ITERATIONS })
    const options = { iterationsMinimales: ITERATIONS }
    const objet = JSON.parse(fichier)

    // Base non vide (celle de l'export) : refus, rien ne change.
    const avant = await contenu(depart.ajDb)
    expect(await codeDe(() => depart.importerBase(fichier, PHRASE, options))).toBe('base_non_vide')
    expect(await contenu(depart.ajDb)).toStrictEqual(avant)
    await changerDePoste(depart.ajDb)

    const vide = await ouvrirPage('reel')
    const autreVersion = JSON.stringify({ ...objet, entete: { ...objet.entete, versionSchema: VERSION_ATTENDUE + 1 } })
    expect(await codeDe(() => vide.importerBase(autreVersion, PHRASE, options))).toBe('autre_version')
    const autreFormat = JSON.stringify({ ...objet, entete: { ...objet.entete, format: 'autre-logiciel' } })
    expect(await codeDe(() => vide.importerBase(autreFormat, PHRASE, options))).toBe('format_inconnu')
    expect(await codeDe(() => vide.importerBase(fichier.slice(0, -30), PHRASE, options))).toBe('fichier_illisible')
    expect(await codeDe(() => vide.importerBase(fichier, 'une autre phrase fictive', options))).toBe('phrase_incorrecte_ou_fichier_altere')
    expect(await codeDe(() => vide.importerBase(fichier, 'court', options))).toBe('phrase_trop_courte')
    // Sans le paramètre de test : un fichier dérivé à moins de 600 000 itérations est refusé.
    expect(await codeDe(() => vide.importerBase(fichier, PHRASE))).toBe('fichier_illisible')
    expect(await total(vide.ajDb)).toBe(0)

    const autreCompte = await ouvrirPage('reel', COMPTE_B)
    const deriver = vi.spyOn(crypto.subtle, 'deriveKey')
    expect(await codeDe(() => autreCompte.importerBase(fichier, PHRASE, options))).toBe('autre_compte')
    expect(deriver).not.toHaveBeenCalled()
    expect(await total(autreCompte.ajDb)).toBe(0)

    const demonstration = await ouvrirPage('demo')
    expect(await codeDe(() => demonstration.importerBase(fichier, PHRASE, options))).toBe('autre_mode')
    expect(await total(demonstration.ajDb)).toBe(0)
  })

  it('tout ou rien : une écriture qui échoue au milieu laisse la base vide', async () => {
    const depart = await ouvrirPage('reel')
    await remplirToutesLesTables(depart.ajDb)
    const { contenu: fichier } = await depart.exporterBase(PHRASE, { iterations: ITERATIONS })
    await changerDePoste(depart.ajDb)
    const arrivee = await ouvrirPage('reel')
    const mandats = arrivee.ajDb.table('mandats')
    vi.spyOn(mandats, 'bulkAdd').mockImplementation(() => Dexie.Promise.reject(new Error('panne simulée')) as never)
    await expect(arrivee.importerBase(fichier, PHRASE, { iterationsMinimales: ITERATIONS })).rejects.toThrow('panne simulée')
    expect(await total(arrivee.ajDb)).toBe(0)
  })

  it('une ligne écrite par un autre onglet pendant le déchiffrement fait refuser l’import (contrôle refait dans la transaction)', async () => {
    const depart = await ouvrirPage('reel')
    await remplirToutesLesTables(depart.ajDb)
    const { contenu: fichier } = await depart.exporterBase(PHRASE, { iterations: ITERATIONS })
    await changerDePoste(depart.ajDb)
    const arrivee = await ouvrirPage('reel')
    const dechiffrer = crypto.subtle.decrypt.bind(crypto.subtle)
    vi.spyOn(crypto.subtle, 'decrypt').mockImplementation(async (...args) => {
      await arrivee.ajDb.table('lots').put({ id: 'saisie-concurrente' })
      return dechiffrer(...args)
    })
    expect(await codeDe(() => arrivee.importerBase(fichier, PHRASE, { iterationsMinimales: ITERATIONS }))).toBe('base_non_vide')
    expect(await total(arrivee.ajDb)).toBe(1)
  })

  it('contenu incohérent (table en trop, table manquante, empreinte fausse) : refusé, base vide', async () => {
    const page = await ouvrirPage('reel')
    const tablesVides = Object.fromEntries(TABLES_ATTENDUES.map((nom) => [nom, []]))
    const fabriquer = async (tables: Record<string, unknown[]>, empreinte?: string) => {
      const texte = page.serialiserTables(tables)
      return page.chiffrerSauvegarde({
        clair: `{"empreinte":"${empreinte ?? (await page.empreinteSha256(texte))}","tables":${texte}}`,
        phrase: PHRASE,
        versionSchema: VERSION_ATTENDUE,
        mode: 'reel',
        compte: page.empreinte,
        creeLe: '2026-12-16T10:00:00.000Z',
        iterations: ITERATIONS,
      })
    }
    const options = { iterationsMinimales: ITERATIONS }
    const { lots: _lots, ...sansLots } = tablesVides
    expect(await codeDe(async () => page.importerBase(await fabriquer({ ...tablesVides, inconnue: [{ id: 'x' }] }), PHRASE, options))).toBe(
      'fichier_illisible',
    )
    expect(await codeDe(async () => page.importerBase(await fabriquer(sansLots), PHRASE, options))).toBe('fichier_illisible')
    expect(await codeDe(async () => page.importerBase(await fabriquer(tablesVides, '0'.repeat(64)), PHRASE, options))).toBe('fichier_illisible')
    expect(await total(page.ajDb)).toBe(0)
    // Témoin : le même fichier, cohérent, est accepté.
    expect(await page.importerBase(await fabriquer(tablesVides), PHRASE, options)).toEqual({ lignes: 0 })
  })
})

/**
 * Le semis de démonstration ne remplit qu'une partie des 51 tables. Les tables écrites seulement par les écrans réels
 * (encaissements, relevés importés, écritures, traitements, courriers…) ne sont pas exercées ici : leurs types ont été
 * relevés sur les interfaces TypeScript de db/schema.ts (ni Map, ni Set, ni Blob, ni tableau d'octets).
 */
describe('types présents dans les tables', () => {
  it('le jeu de démonstration, mises à jour comprises, fait l’aller-retour à l’identique (aucun type refusé)', async () => {
    const page = await ouvrirPage('demo')
    const seed = await import('@/lib/administrateur-judiciaire/db/seed-demo')
    await seed.initialiserBaseDemo()
    await seed.ajouterCompteBancaireDemo()
    await seed.mettreAJourMandatsDemo()
    await seed.mettreAJourProrogationDemo()
    await seed.mettreAJourHonorairesDemo()
    const tables = await contenu(page.ajDb)
    expect(await total(page.ajDb)).toBeGreaterThan(100)
    const texte = page.serialiserTables(tables)
    const relu = page.deserialiserTables(JSON.parse(texte))
    expect(page.serialiserTables(relu)).toBe(texte)
    for (const [nom, lignes] of Object.entries(tables)) {
      expect(relu[nom], nom).toHaveLength(lignes.length)
      expect(relu[nom], nom).toEqual(expect.arrayContaining(lignes))
    }
  })
})
