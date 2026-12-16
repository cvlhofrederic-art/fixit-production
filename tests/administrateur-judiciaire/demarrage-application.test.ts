import './fuseau-paris'
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { demarrerApplication, reinitialiserDemarrageEnTest } from '@/components/administrateur-judiciaire/AdministrateurJudiciaireApp'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * Démarrage de l'application (demarrerApplication) : base de démonstration, puis compte bancaire fictif (rb-07 A,
 * décision du 26/11/2026) et mise à jour des anciens mandats de démonstration (F30, décision du 30/11/2026). Le démarrage
 * est mémorisé au niveau du module : chaque test le réinitialise.
 * Stockage persistant (décision du 16/12/2026 du responsable du projet) : demandé au navigateur en mode réel seulement.
 */

const persist = vi.fn(async () => true)
const persisted = vi.fn(async () => false)

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  reinitialiserDemarrageEnTest()
  await viderBaseLocale()
  persist.mockClear()
  persisted.mockClear()
  Object.defineProperty(navigator, 'storage', { value: { persist, persisted }, configurable: true })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'storage')
})

describe('demarrerApplication', () => {
  it('en démonstration, base vidée : exactement un compte de démonstration, sur la copropriété C2', async () => {
    await demarrerApplication()
    const comptes = await ajDb.banques.toArray()
    expect(comptes).toHaveLength(1)
    expect(comptes[0].coproprieteId).toBe('C2')
  })

  it('un second appel ne relance pas le démarrage (un seul compte)', async () => {
    await demarrerApplication()
    await demarrerApplication()
    expect(await ajDb.banques.count()).toBe(1)
  })

  it('une démonstration déjà remplie avant la décision du 30/11/2026 (F30) est remise à jour', async () => {
    await demarrerApplication()
    const mandat = (await ajDb.mandats.toArray()).find((m) => m.coproprieteId === 'C2')
    if (!mandat) throw new Error('mandat de démonstration introuvable')
    await ajDb.mandats.put({ ...mandat, statut: 'Échéance proche', pill: 'amber' })
    reinitialiserDemarrageEnTest()
    await demarrerApplication()
    expect(await ajDb.mandats.get(mandat.id)).toMatchObject({ statut: 'En gestion', pill: 'sage' })
  })

  it('une démonstration ouverte avant la décision du 02/12/2026 (#927 · 5 A) reçoit la tâche et la notification des Tilleuls', async () => {
    await demarrerApplication()
    await ajDb.taches.update('t03', { libelle: 'Déposer la requête en prorogation de mission' })
    await ajDb.notifications.update('n07', {
      titre: 'Prorogation à demander',
      description: 'Les Tilleuls · mission art. 29-1 expirée le 05/05 · requête au TJ',
    })
    reinitialiserDemarrageEnTest()
    await demarrerApplication()
    expect((await ajDb.taches.get('t03'))?.libelle).toBe('Relancer le greffe sur la requête en prorogation')
    expect(await ajDb.notifications.get('n07')).toMatchObject({
      titre: 'Prorogation en attente',
      description: 'Les Tilleuls · requête du 20/04 · mission art. 29-1 expirée le 05/05',
    })
  })

  it('en mode réel : aucun compte n’est ajouté', async () => {
    localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
    await demarrerApplication()
    expect(await ajDb.banques.count()).toBe(0)
  })

  it('en mode réel : le stockage persistant est demandé au navigateur ; en démonstration, jamais', async () => {
    await demarrerApplication()
    expect(persisted).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
    localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
    reinitialiserDemarrageEnTest()
    await demarrerApplication()
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('un navigateur qui refuse le stockage persistant n’empêche pas le démarrage', async () => {
    persist.mockRejectedValueOnce(new Error('refus'))
    localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
    await expect(demarrerApplication()).resolves.toBeUndefined()
  })
})
