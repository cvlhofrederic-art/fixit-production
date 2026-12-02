// @vitest-environment node
// tests/api/devis-sync-jour-paiement.test.ts — le jour de paiement d'une facture BTP survit à un enregistrement
// depuis le formulaire (01/12/2026, relecture de la fenêtre « Payée »).
//
// Le jour de paiement vit dans le contenu du document (raw_data.paidAt), écrit par /api/pro/documents/etat. Le
// formulaire BTP ne le connaît pas : « Enregistrer » sur une facture payée renvoyait à /api/devis/sync un document
// sans `paidAt`, et l'upsert réécrivait tout le contenu. Ce que chaque cas protège :
//   - société BTP, facture payée en base, document reçu sans jour : le jour de la base est gardé ;
//   - document reçu avec son jour : il fait foi ;
//   - facture pas encore payée en base : rien n'est inventé ;
//   - artisan (fenêtre étendue le 02/12/2026) : même protection. Son formulaire n'envoie jamais « payée » (brouillon
//     ou envoyé : refusé en 409 sur une facture payée) ; un document « payé » sans jour ne lui arrive que par l'import
//     des documents du navigateur au démarrage (importLocalStorageDocsToSupabase), d'une copie antérieure au paiement.
// Données fictives.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { randomUUID } from 'node:crypto'

type Ligne = Record<string, unknown>

const simu = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  ecritures: [] as Array<{ table: string; ligne: Record<string, unknown> }>,
  lectures: [] as Array<{ table: string; colonnes: string }>,
  utilisateur: null as null | { id: string; app_metadata: Record<string, unknown> },
}))

function upsert(table: string, ligne: Ligne, onConflict: string) {
  const lignes = (simu.tables[table] ??= [])
  const cles = onConflict.split(',')
  const existante = lignes.find((l) => cles.every((c) => ligne[c] !== undefined && l[c] === ligne[c]))
  if (existante) Object.assign(existante, ligne)
  else lignes.push({ id: ligne.id ?? randomUUID(), ...ligne })
  simu.ecritures.push({ table, ligne })
  return { data: { id: (existante ?? ligne).id }, error: null }
}

function requete(table: string) {
  const filtres: Array<(l: Ligne) => boolean> = []
  let borne = Number.POSITIVE_INFINITY
  const lignes = () => (simu.tables[table] ?? []).filter((l) => filtres.every((f) => f(l))).slice(0, borne)
  const q = {
    select: (colonnes = '*') => { simu.lectures.push({ table, colonnes }); return q },
    eq: (c: string, v: unknown) => { filtres.push((l) => l[c] === v); return q },
    neq: (c: string, v: unknown) => { filtres.push((l) => l[c] !== v); return q },
    in: (c: string, vs: unknown[]) => { filtres.push((l) => vs.includes(l[c])); return q },
    limit: (n: number) => { borne = n; return q },
    maybeSingle: async () => {
      const r = lignes()
      return r.length > 1 ? { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } } : { data: r[0] ?? null, error: null }
    },
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: lignes(), error: null }).then(ok, ko),
    upsert: (ligne: Ligne, opts: { onConflict: string }) => ({ select: () => ({ single: async () => upsert(table, ligne, opts.onConflict) }) }),
  }
  return q
}

vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (table: string) => requete(table) } }))
vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => simu.utilisateur))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())

const COMPTE = '00000000-0000-4000-8000-0000000000d1'
const FICHE = '00000000-0000-4000-8000-0000000000d2'
const ID = '6f1c2a34-0000-4000-8000-0000000000e1'
const NUMERO = 'AD-2026-011'

const ligneEnBase = (status: string, raw: Ligne): Ligne => ({
  id: ID, artisan_user_id: COMPTE, artisan_id: FICHE, numero: NUMERO, status, client_name: 'Cliente Exemplo',
  content_hash: 'empreinte', raw_data: raw,
})

/** Ce que le formulaire BTP renvoie pour la facture payée : son contenu, sans `paidAt`. */
const duFormulaire = (sur: Ligne = {}): Ligne => ({
  id: ID, docType: 'facture', factureSubType: 'acompte', docNumber: NUMERO, status: 'paid', clientName: 'Cliente Exemplo',
  lines: [{ id: 1, description: 'Adiantamento', qty: 1, unit: 'f', priceHT: 500, tvaRate: 23, totalHT: 500 }],
  ...sur,
})

async function synchroniser(doc: Ligne) {
  const { POST } = await import('@/app/api/devis/sync/route')
  const res = await POST(new Request('http://localhost:3000/api/devis/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' },
    body: JSON.stringify({ docType: 'facture', artisanId: FICHE, doc }),
  }) as never)
  return { status: res.status }
}

const contenuEnBase = () => simu.tables.factures[0].raw_data as Ligne

beforeEach(() => {
  delete process.env.DOC_HASH_SECRET
  simu.ecritures.length = 0
  simu.lectures.length = 0
  simu.tables = {
    profiles_artisan: [{ id: FICHE, user_id: COMPTE }],
    pro_team_members: [],
    factures: [ligneEnBase('paid', { docNumber: NUMERO, paidAt: '2026-11-28' })],
    devis: [],
  }
  simu.utilisateur = { id: COMPTE, app_metadata: { role: 'pro_societe' } }
})

describe('synchro d’une facture BTP payée : le jour de paiement est gardé', () => {
  it('document du formulaire sans jour : le jour déjà en base reste dans le contenu', async () => {
    const { status } = await synchroniser(duFormulaire())

    expect(status).toBe(200)
    expect(contenuEnBase()).toMatchObject({ docNumber: NUMERO, status: 'paid', paidAt: '2026-11-28' })
    expect(simu.ecritures).toHaveLength(1)
  })

  it('document qui porte son jour : il fait foi', async () => {
    await synchroniser(duFormulaire({ paidAt: '2026-11-27' }))

    expect(contenuEnBase().paidAt).toBe('2026-11-27')
  })

  it('facture pas encore payée en base : aucun jour inventé', async () => {
    simu.tables.factures = [ligneEnBase('pending', { docNumber: NUMERO })]

    await synchroniser(duFormulaire({ status: 'envoye' }))

    expect(contenuEnBase()).not.toHaveProperty('paidAt')
    expect(simu.lectures.filter((l) => l.colonnes === 'raw_data')).toHaveLength(0)
  })

  it('artisan : copie « payée » sans jour (import du navigateur au démarrage), le jour en base est gardé', async () => {
    simu.utilisateur = { id: COMPTE, app_metadata: { role: 'artisan' } }

    const { status } = await synchroniser(duFormulaire())

    expect(status).toBe(200)
    expect(contenuEnBase()).toMatchObject({ status: 'paid', paidAt: '2026-11-28' })
  })
})
