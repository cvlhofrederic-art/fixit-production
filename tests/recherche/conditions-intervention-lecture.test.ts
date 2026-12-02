// @vitest-environment node
// tests/recherche/conditions-intervention-lecture.test.ts — lecture publique des conditions d'intervention
// (lib/conditions-intervention-lecture.ts) par la recherche et la fiche, à part de la lecture des fiches.
// Vérifié : seules les colonnes id et conditions_intervention sont demandées, par lots courts ; une colonne pas encore
// créée (42703, migration 20261128q non lancée) ne laisse aucune trace ; toute autre erreur est signalée ; une valeur
// illisible ou vide n'est jamais rendue ; la fonction ne lève jamais.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { avecConditionsIntervention, lireConditionsIntervention } from '@/lib/conditions-intervention-lecture'
import { normaliserConditionsIntervention, type ConditionsIntervention } from '@/lib/conditions-intervention'
import { TAILLE_LOT_IDS } from '@/lib/recherche/creneaux-par-lots'
import { SELECT_CONDITIONS_PUBLIQUES } from '@/lib/fiche-publique'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

type Reponse = { data: unknown[] | null; error: { code?: string; message: string } | null }

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function client(repondre: (lot: string[]) => Reponse | Promise<Reponse>) {
  const appels: Array<{ table: string; colonnes: string; lot: string[] }> = []
  const faux = {
    from: (table: string) => ({
      select: (colonnes: string) => ({
        in: (colonne: string, lot: string[]) => {
          expect(colonne).toBe('id')
          appels.push({ table, colonnes, lot })
          return Promise.resolve().then(() => repondre(lot))
        },
      }),
    }),
  }
  return { faux: faux as unknown as SupabaseClient, appels }
}

const CONDITIONS = {
  delai_visite: { valeur: 48, unite: 'heures' },
  visite: 'gratuite',
  visite_prix_ttc: null,
  visite_deduite: false,
  debut_travaux: 'immediat',
  rapport_assurance: true,
}

beforeEach(() => {
  vi.mocked(Sentry.captureException).mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('lecture des conditions d’intervention', () => {
  it('ne demande que id et conditions_intervention, par lots, et rend les fiches qui ont quelque chose à afficher', async () => {
    const ids = Array.from({ length: TAILLE_LOT_IDS + 5 }, (_, i) => uuid(i))
    const { faux, appels } = client((lot) => ({
      data: lot.map((id, i) => ({ id, conditions_intervention: i === 0 ? CONDITIONS : null })),
      error: null,
    }))

    const resultat = await lireConditionsIntervention(faux, [...ids, ids[0], ''])

    expect(appels.map((a) => [a.table, a.colonnes, a.lot.length])).toEqual([
      ['profiles_artisan', SELECT_CONDITIONS_PUBLIQUES, TAILLE_LOT_IDS],
      ['profiles_artisan', SELECT_CONDITIONS_PUBLIQUES, 5],
    ])
    expect([...resultat.keys()]).toEqual([ids[0], ids[TAILLE_LOT_IDS]])
    expect(resultat.get(ids[0])).toEqual(CONDITIONS)
  })

  it('aucun identifiant : aucune requête', async () => {
    const { faux, appels } = client(() => ({ data: [], error: null }))
    expect((await lireConditionsIntervention(faux, [])).size).toBe(0)
    expect(appels).toEqual([])
  })

  it('colonne pas encore créée (42703) : rien d’affiché, aucun signalement', async () => {
    const { faux } = client(() => ({ data: null, error: { code: '42703', message: 'column profiles_artisan.conditions_intervention does not exist' } }))
    expect((await lireConditionsIntervention(faux, [uuid(1)])).size).toBe(0)
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  it('autre erreur (droit de lecture, réseau) : signalée, les autres lots restent', async () => {
    const ids = Array.from({ length: TAILLE_LOT_IDS + 1 }, (_, i) => uuid(i))
    const { faux } = client((lot) => (lot.length === 1
      ? { data: lot.map((id) => ({ id, conditions_intervention: CONDITIONS })), error: null }
      : { data: null, error: { code: '42501', message: 'permission denied for table profiles_artisan' } }))

    const resultat = await lireConditionsIntervention(faux, ids, { page: 'fiche' })

    expect([...resultat.keys()]).toEqual([ids[TAILLE_LOT_IDS]])
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Sentry.captureException).mock.calls[0][1]).toMatchObject({
      tags: { feature: 'recherche', table: 'profiles_artisan.conditions_intervention' },
      extra: { code: '42501', page: 'fiche', lotsEnEchec: 1, lots: 2 },
    })
  })

  it('tous les lots en échec : un seul signalement par affichage', async () => {
    const ids = Array.from({ length: TAILLE_LOT_IDS * 3 }, (_, i) => uuid(i))
    const { faux } = client(() => ({ data: null, error: { code: '42501', message: 'permission denied' } }))
    expect((await lireConditionsIntervention(faux, ids)).size).toBe(0)
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Sentry.captureException).mock.calls[0][1]).toMatchObject({ extra: { lotsEnEchec: 3, lots: 3 } })
  })

  it('requête qui lève : aucune exception, signalée', async () => {
    const { faux } = client(() => { throw new Error('réseau coupé') })
    await expect(lireConditionsIntervention(faux, [uuid(1)])).resolves.toEqual(new Map())
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })

  it('valeurs illisibles ou vides : jamais rendues', async () => {
    const { faux } = client((lot) => ({
      data: [
        { id: lot[0], conditions_intervention: 'visite sous 48 h' },
        { id: lot[1], conditions_intervention: { visite: 'offerte', rapport_assurance: 'oui' } },
        { id: lot[2], conditions_intervention: { rapport_assurance: true } },
      ],
      error: null,
    }))
    const resultat = await lireConditionsIntervention(faux, [uuid(1), uuid(2), uuid(3)])
    expect([...resultat.keys()]).toEqual([uuid(3)])
    expect(resultat.get(uuid(3))?.rapport_assurance).toBe(true)
  })
})

describe('ajout des conditions à une liste déjà affichée (recherche)', () => {
  const conditions = normaliserConditionsIntervention(CONDITIONS) as ConditionsIntervention
  const liste = [{ id: uuid(1), nom: 'A' }, { id: uuid(2), nom: 'B' }]

  it('rapproche par identifiant de fiche, sans toucher aux autres', () => {
    const resultat = avecConditionsIntervention(liste, new Map([[uuid(2), conditions]]))
    expect(resultat).toEqual([{ id: uuid(1), nom: 'A' }, { id: uuid(2), nom: 'B', conditions_intervention: conditions }])
    expect(resultat[0]).toBe(liste[0])
  })

  it('rien à ajouter (aucune condition, ou fiches d’une autre recherche) : la même liste, sans nouveau rendu', () => {
    expect(avecConditionsIntervention(liste, new Map())).toBe(liste)
    expect(avecConditionsIntervention(liste, new Map([[uuid(9), conditions]]))).toBe(liste)
  })
})

describe('page de recherche', () => {
  it('affiche la liste sans attendre les conditions, puis les y ajoute', () => {
    const source = readFileSync(join(process.cwd(), 'app/fr/recherche/page.tsx'), 'utf8')
    const affichage = source.indexOf('setArtisans(deduped)')
    const ajout = source.indexOf('void conditionsPromise.then(')
    expect(affichage).toBeGreaterThan(0)
    expect(ajout).toBeGreaterThan(affichage)
    expect(source).not.toMatch(/await conditionsPromise/)
    expect(source).toContain('setArtisans((liste) => avecConditionsIntervention(liste, conditionsParFiche))')
  })
})
