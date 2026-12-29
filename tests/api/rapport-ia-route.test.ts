// @vitest-environment node
/**
 * Route du texte d'un rapport d'intervention (/api/rapport-ia), 28/12/2026 : le rapport va au client. Il ne dit que le jour,
 * l'adresse, l'artisan et ce que celui-ci a écrit ; les notes du rendez-vous et sa durée prévue n'y entrent plus.
 * Base et session simulées, aucune donnée réelle, IA éteinte.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  compte: { id: 'compte-artisan' } as { id: string } | null,
  rdv: {} as Record<string, unknown>,
  ecrits: [] as { table: string; ou: unknown[]; valeur: Record<string, unknown> }[],
}))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [] }) }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: h.compte } }) } }) }))
vi.mock('@/lib/supabase-server', () => {
  const lignes: Record<string, () => Record<string, unknown>> = {
    bookings: () => h.rdv, profiles_artisan: () => ({ id: 'fiche', user_id: 'compte-artisan', company_name: 'Atelier Exemple' }),
  }
  // Comme la base : la ligne n'est rendue que si le filtre la désigne.
  const lire = (table: string, colonne: string, valeur: unknown) => {
    if (!lignes[table]) throw new Error(`table absente de la base : ${table}`)
    return async () => ({ data: lignes[table]()[colonne] === valeur ? lignes[table]() : null, error: null })
  }
  return {
    supabaseAdmin: {
      from: (table: string) => ({
        select: () => ({ eq: (...filtre: [string, unknown]) => ({ single: lire(table, ...filtre), maybeSingle: lire(table, ...filtre) }) }),
        update: (valeur: Record<string, unknown>) => ({ eq: async (...ou: unknown[]) => { h.ecrits.push({ table, ou, valeur }); return { error: null } } }),
      }),
    },
  }
})
const { POST } = await import('@/app/api/rapport-ia/route')

const RDV = 'b1b1b1b1-0000-4000-8000-000000000001'
const demander = (corps: Record<string, unknown> = {}) =>
  POST(new NextRequest('http://localhost/api/rapport-ia', { method: 'POST', body: JSON.stringify({ booking_id: RDV, ...corps }) }))
/** Demande acceptée : son texte, qui doit être celui gardé en base sur ce rendez-vous, et sur lui seul. */
async function texte(corps?: Record<string, unknown>): Promise<Record<string, string>> {
  const reponse = await demander(corps)
  expect(reponse.status).toBe(200)
  const { contenu } = await reponse.json()
  const [ecrit] = h.ecrits.splice(0)
  expect(ecrit).toMatchObject({ table: 'bookings', ou: ['id', RDV], valeur: { rapport_ia_source: 'fallback_structurel' } })
  expect(JSON.parse(String(ecrit.valeur.rapport_ia_texte_brut))).toEqual(contenu)
  return contenu
}

beforeEach(() => {
  h.compte = { id: 'compte-artisan' }
  h.ecrits = []
  h.rdv = {
    id: RDV, artisan_id: 'fiche', client_id: 'compte-client', client_name: 'Ana Exemplo', booking_date: '2026-12-20', duration_minutes: 95,
    address: 'Rua do Exemplo 1, Lisboa', notes: 'Client: Ana Exemplo | Tel: 900000000 | Email: ana@exemple.pt | código da porta 4321',
  }
})

describe('/api/rapport-ia', () => {
  it('en portugais, avec le jour du téléphone et la note de l’artisan', async () => {
    expect(await texte({ langue: 'pt', jour: '2026-12-28', description: 'vedante substituído' })).toMatchObject({
      introduction: 'Intervenção realizada a 28 de dezembro de 2026, na seguinte morada: Rua do Exemplo 1, Lisboa.',
      travaux_realises: 'vedante substituído',
      observations: '',
      conclusion: 'Intervenção realizada por Atelier Exemple.',
    })
  })

  it('appli restée ouverte sur l’ancienne version (ni langue ni jour) : en français, au jour du rendez-vous', async () => {
    const { introduction } = await texte({ description: 'joint changé', texte_dictee: 'joint changé', notes: h.rdv.notes })
    expect(introduction).toBe('Intervention réalisée le dimanche 20 décembre 2026, à l\'adresse suivante : Rua do Exemplo 1, Lisboa.')
  })

  it('rien des notes du rendez-vous ni de sa durée prévue', async () => {
    for (const langue of ['fr', 'pt']) {
      const rapport = Object.values(await texte({ langue, jour: '2026-12-28' })).join(' ')
      expect(rapport).not.toMatch(/Ana|900000000|exemple\.pt|4321|95|1[.,]5/)
    }
  })

  it('adresse inconnue : le texte n’en parle pas', async () => {
    for (const address of ['A definir', 'À définir', null]) {
      h.rdv.address = address
      expect((await texte({ langue: 'fr', jour: '2026-12-28' })).introduction).toBe('Intervention réalisée le lundi 28 décembre 2026.')
    }
  })

  it('refus : sans connexion, rendez-vous d’un autre artisan, date impossible', async () => {
    expect((await demander({ jour: '2026-02-31' })).status).toBe(400)
    h.compte = { id: 'autre-compte' }
    expect((await demander()).status).toBe(403)
    h.compte = { id: 'compte-artisan' }
    h.rdv.artisan_id = 'autre-fiche'
    expect((await demander()).status).toBe(403)
    h.compte = null
    expect((await demander()).status).toBe(401)
    expect(h.ecrits).toHaveLength(0)
  })
})
