// @vitest-environment node
// tests/api/artisan-settings-conditions-intervention.test.ts — enregistrement des conditions d'intervention (délai de
// visite, visite payante, début des travaux, rapport pour l'assurance) par POST /api/artisan-settings, pour l'artisan
// comme pour la société BTP (demande de Frédéric du 28/11/2026, les deux côtés).
// Vérifié : seule la colonne conditions_intervention est écrite (les autres réglages ne bougent pas) ; null retire tout ;
// une valeur hors format est refusée sans rien écrire ; colonne pas encore créée (migration 20261128q) : refus clair,
// rien d'écrit.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Ligne = Record<string, unknown>

const h = vi.hoisted(() => {
  const etat = {
    user: null as null | { id: string; email: string; app_metadata: Record<string, unknown> },
    fiche: {} as Ligne,
    colonnesAbsentes: new Set<string>(),
    ecritures: [] as Ligne[],
  }
  const from = (table: string) => {
    if (table !== 'profiles_artisan') throw new Error(`table inattendue : ${table}`)
    let colonnes = '*'
    let valeurs: Ligne | null = null
    const absente = () => colonnes.split(',').map((c) => c.trim()).find((c) => etat.colonnesAbsentes.has(c))
    const requete: Record<string, unknown> = {
      select: (c = '*') => { colonnes = c; return requete },
      eq: () => requete,
      like: () => requete,
      limit: () => requete,
      update: (v: Ligne) => { valeurs = v; return requete },
      single: async () => ({ data: { ...etat.fiche }, error: null }),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => {
        const colonne = absente()
        if (colonne) return Promise.resolve({ data: null, error: { code: '42703', message: `column ${colonne} does not exist` } }).then(ok, ko)
        if (valeurs) {
          etat.ecritures.push({ ...valeurs })
          Object.assign(etat.fiche, valeurs)
        }
        return Promise.resolve({ data: valeurs ? null : [{ ...etat.fiche }], error: null }).then(ok, ko)
      },
    }
    return requete
  }
  return { etat, from }
})

vi.mock('@/lib/auth-helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth-helpers')>()),
  getAuthUser: vi.fn(async () => h.etat.user),
}))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (t: string) => h.from(t) } }))

const COMPTE = '550e8400-e29b-41d4-a716-446655440000'
const FICHE = '0b9f8c1e-5d4a-4b6f-9e7d-1a2b3c4d5e6f'

const CONDITIONS = {
  delai_visite: { valeur: 48, unite: 'heures' },
  visite: 'payante',
  visite_prix_ttc: 50,
  visite_deduite: true,
  debut_travaux: '2027-01-15',
  rapport_assurance: true,
}

/** Route rechargée à chaque cas : elle garde en mémoire, cinq minutes, les colonnes trouvées en base. */
async function enregistrer(corps: Record<string, unknown>) {
  vi.resetModules()
  const { POST } = await import('@/app/api/artisan-settings/route')
  const res = await POST(new NextRequest('https://vitfix.io/api/artisan-settings', {
    method: 'POST',
    headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Record<string, unknown> }
}

function preparer(role: 'artisan' | 'pro_societe') {
  h.etat.user = { id: COMPTE, email: 'compte@example.com', app_metadata: { role } }
  h.etat.fiche = {
    id: FICHE, user_id: COMPTE, company_name: 'Exemple Rénovation', company_city: 'Exempleville',
    slug: 'exemple-renovation-exempleville', phone: '0600000000', conditions_intervention: null,
  }
}

beforeEach(() => {
  h.etat.ecritures = []
  h.etat.colonnesAbsentes = new Set()
})

describe.each(['artisan', 'pro_societe'] as const)('%s : conditions d’intervention dans Mon profil', (role) => {
  it('écrit la seule colonne conditions_intervention, telle que reçue', async () => {
    preparer(role)
    const { status, json } = await enregistrer({ conditions_intervention: CONDITIONS })

    expect(status).toBe(200)
    expect(json.success).toBe(true)
    expect(h.etat.ecritures).toEqual([{ conditions_intervention: CONDITIONS }])
    expect(h.etat.fiche.phone).toBe('0600000000')
  })

  it('null retire toutes les conditions', async () => {
    preparer(role)
    h.etat.fiche.conditions_intervention = CONDITIONS
    const { status } = await enregistrer({ conditions_intervention: null })

    expect(status).toBe(200)
    expect(h.etat.ecritures).toEqual([{ conditions_intervention: null }])
  })

  it.each([
    ['visite payante sans prix', { ...CONDITIONS, visite_prix_ttc: null }],
    ['clé inconnue', { ...CONDITIONS, script: '<script>' }],
    ['texte au lieu d’un objet', 'Visite sous 48 h'],
  ])('refuse sans rien écrire : %s', async (_cas, valeur) => {
    preparer(role)
    const { status } = await enregistrer({ conditions_intervention: valeur })

    expect(status).toBe(400)
    expect(h.etat.ecritures).toEqual([])
  })

  it('colonne pas encore créée en base : refus clair, rien d’écrit', async () => {
    preparer(role)
    h.etat.colonnesAbsentes = new Set(['conditions_intervention'])
    const { status, json } = await enregistrer({ conditions_intervention: CONDITIONS })

    expect(status).toBe(400)
    expect(String(json.error)).toContain('pas encore disponibles')
    expect(h.etat.ecritures).toEqual([])
  })
})
