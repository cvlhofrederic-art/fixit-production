// @vitest-environment node
// tests/api/btp-seguros.test.ts — GET et POST /api/btp/seguros (assurances des viaturas et de la société, 04/12/2026).
//
// Base simulée en mémoire, partagée avec les tests du pointage (tests/helpers/base-memoire-pointage.ts). Société du
// compte et droits résolus par le VRAI code (lirePerimetreBtp, matrice de lib/permissions.ts). Données fictives.

import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { GERANT_A, OUVRIER_PAUL, SOC_A, SOC_B, donnees, etat, type Ligne } from '../helpers/base-memoire-pointage'

vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/base-memoire-pointage')).supabaseMemoire }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/auth-helpers', async (original) => {
  const base = await import('../helpers/base-memoire-pointage')
  return { ...(await original<typeof import('@/lib/auth-helpers')>()), getAuthUser: vi.fn(async () => base.etat.user) }
})

const { GET, POST } = await import('@/app/api/btp/seguros/route')

// Vendredi 04/12/2026, 10:00 UTC.
const MAINTENANT = Date.UTC(2026, 11, 4, 10, 0, 0)

const U_COMPTABLE = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e19'
const COMPTABLE = { id: U_COMPTABLE, email: 'contas@a.example', app_metadata: { role: 'pro_societe', pro_team_role: 'COMPTABLE', company_id: SOC_A } }
const ARTISAN = { id: randomUUID(), email: 'artisan@x.example', app_metadata: { role: 'artisan' } }

const V_CARRINHA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e01'
const V_CAMIAO = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e02'
const V_RETIREE = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e03'
const O_BETONEIRA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e04'
const V_SOC_B = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e05'
const S_CARRINHA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01'
const S_EMPRESA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e02'
const S_RETIREE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e03'
const S_SOC_B = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e04'

const lire = async () => {
  const res = await GET(new NextRequest('https://vitfix.io/api/btp/seguros?fuseau=Europe%2FLisbon', { headers: { Authorization: 'Bearer tok' } }))
  return { status: res.status, json: await res.json() as Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any -- réponse JSON lue par les tests
}
const envoyer = async (corps: Record<string, unknown>) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/btp/seguros', {
    method: 'POST',
    headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any -- réponse JSON lue par les tests
}
const seguros = () => (etat.tables.seguros_btp ?? []) as Ligne[]
const ecritures = () => etat.ecritures.filter(e => e.table === 'seguros_btp')

const saisie = (autres: Record<string, unknown> = {}) => ({
  categorie: 'vehicule', viaturaId: V_CAMIAO, objet: null, typeAssurance: 'tous_risques', assureur: 'Tranquilidade',
  numeroPolice: 'AU-777', dateDebut: '2026-12-01', echeance: '2027-12-01', prime: 980, periodicite: 'annuelle',
  intermediaire: 'Mediador Exemplo', notes: null, ...autres,
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MAINTENANT)
  donnees()
  const t = etat.tables
  t.pro_team_members.push({ id: randomUUID(), company_id: SOC_A, user_id: U_COMPTABLE, email: COMPTABLE.email, role: 'COMPTABLE', is_active: true })
  t.outillage_btp = [
    { id: V_CARRINHA, owner_id: SOC_A, type: 'vehicule', nom: 'Carrinha', reference: 'AA-00-BB', retire_le: null },
    { id: V_CAMIAO, owner_id: SOC_A, type: 'vehicule', nom: 'Camião', reference: 'CC-11-DD', retire_le: null },
    { id: V_RETIREE, owner_id: SOC_A, type: 'vehicule', nom: 'Velha', reference: null, retire_le: '2026-11-30T10:00:00Z' },
    { id: O_BETONEIRA, owner_id: SOC_A, type: 'outil', nom: 'Betoneira', reference: null, retire_le: null },
    { id: V_SOC_B, owner_id: SOC_B, type: 'vehicule', nom: 'Viatura da empresa B', reference: null, retire_le: null },
  ]
  t.seguros_btp = [
    { id: S_CARRINHA, owner_id: SOC_A, categorie: 'vehicule', viatura_id: V_CARRINHA, type_assurance: 'tiers', assureur: 'Fidelidade', echeance: '2026-12-20', prime: 412.5, periodicite: 'annuelle', date_debut: '2025-12-20' },
    { id: S_EMPRESA, owner_id: SOC_A, categorie: 'societe', viatura_id: null, type_assurance: 'accidents_travail', assureur: 'Allianz', echeance: '2027-01-31', prime: '150.00', periodicite: 'mensuelle' },
    { id: S_RETIREE, owner_id: SOC_A, categorie: 'vehicule', viatura_id: V_RETIREE, type_assurance: 'tiers', assureur: 'Zurich', echeance: '2026-11-01', periodicite: 'annuelle' },
    { id: S_SOC_B, owner_id: SOC_B, categorie: 'societe', viatura_id: null, type_assurance: 'autre', assureur: 'Seguradora da empresa B', echeance: '2027-01-01', periodicite: 'annuelle' },
  ]
  t.pro_role_permissions = []
  etat.user = GERANT_A
  etat.tablesAbsentes = new Set()
  etat.ecritures = []
})
afterEach(() => { vi.useRealTimers() })

describe('GET /api/btp/seguros — qui voit quoi', () => {
  it('sans session : 401 ; artisan : 403 ; ouvrier (module fermé par défaut) : 403', async () => {
    etat.user = null
    expect((await lire()).status).toBe(401)
    etat.user = ARTISAN
    expect(await lire()).toMatchObject({ status: 403, json: { error: 'reserve_btp' } })
    etat.user = OUVRIER_PAUL
    expect(await lire()).toMatchObject({ status: 403, json: { error: 'acces_refuse' } })
  })

  it('le gérant : les assurances de SA société, ses viaturas (et la retirée qu’une assurance cite encore), sans les outils', async () => {
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json).toMatchObject({ disponible: true, gestion: true, aujourdhui: '2026-12-04' })
    expect(json.seguros.map((s: Ligne) => s.id)).toEqual([S_RETIREE, S_CARRINHA, S_EMPRESA])
    expect(json.seguros.find((s: Ligne) => s.id === S_EMPRESA)).toMatchObject({ prime: 150, periodicite: 'mensuelle', categorie: 'societe' })
    expect(json.viaturas).toEqual(expect.arrayContaining([
      { id: V_CARRINHA, nom: 'Carrinha', reference: 'AA-00-BB', retiree: false },
      { id: V_CAMIAO, nom: 'Camião', reference: 'CC-11-DD', retiree: false },
      { id: V_RETIREE, nom: 'Velha', reference: null, retiree: true },
    ]))
    expect(json.viaturas).toHaveLength(3)
    expect(JSON.stringify(json)).not.toContain('empresa B')
    expect(JSON.stringify(json)).not.toContain('Betoneira')
    expect(ecritures()).toEqual([])
  })

  it('le comptable : en lecture (gestion fausse), et il ne peut rien écrire', async () => {
    etat.user = COMPTABLE
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json.gestion).toBe(false)
    expect(json.seguros).toHaveLength(3)
    expect(await envoyer({ action: 'supprimer', id: S_EMPRESA })).toMatchObject({ status: 403, json: { error: 'reserve_a_la_gestion' } })
    expect(ecritures()).toEqual([])
  })

  it('un ouvrier à qui le gérant ouvre le module en lecture le voit', async () => {
    etat.tables.pro_role_permissions = [{ company_id: SOC_A, member_id: etat.tables.pro_team_members.find(m => m.user_id === OUVRIER_PAUL.id)?.id, module_id: 'seguros', access_level: 'READ' }]
    etat.user = OUVRIER_PAUL
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json.gestion).toBe(false)
  })

  it('migration non appliquée : disponible faux, pas d’erreur ; répertoire des viaturas absent : la liste sans noms', async () => {
    etat.tablesAbsentes = new Set(['seguros_btp'])
    expect(await lire()).toMatchObject({ status: 200, json: { disponible: false, seguros: [], viaturas: [] } })
    etat.tablesAbsentes = new Set(['outillage_btp'])
    const { json } = await lire()
    expect(json).toMatchObject({ disponible: true, viaturas: [] })
    expect(json.seguros).toHaveLength(3)
  })
})

describe('POST /api/btp/seguros — tenir la liste', () => {
  it('ajoute l’assurance d’une viatura de la société', async () => {
    const { status, json } = await envoyer({ action: 'creer', seguro: saisie() })
    expect(status).toBe(201)
    expect(json.seguro).toMatchObject({ viaturaId: V_CAMIAO, assureur: 'Tranquilidade', echeance: '2027-12-01', prime: 980 })
    const ligne = seguros().find(s => s.id === json.seguro.id) as Ligne
    expect(ligne).toMatchObject({ owner_id: SOC_A, categorie: 'vehicule', viatura_id: V_CAMIAO, type_assurance: 'tous_risques', numero_police: 'AU-777' })
  })

  it('refuse une viatura d’une autre société, un outil, une viatura retirée, une viatura inconnue', async () => {
    for (const viaturaId of [V_SOC_B, O_BETONEIRA, V_RETIREE, randomUUID()]) {
      expect(await envoyer({ action: 'creer', seguro: saisie({ viaturaId }) }), viaturaId).toMatchObject({ status: 422, json: { error: 'viatura_inconnue' } })
    }
    expect(ecritures()).toEqual([])
  })

  it('une viatura hors répertoire s’écrit en clair ; l’entreprise n’a jamais de viatura', async () => {
    expect((await envoyer({ action: 'creer', seguro: saisie({ viaturaId: null, objet: 'Renault Kangoo EE-22-FF' }) })).status).toBe(201)
    expect(await envoyer({ action: 'creer', seguro: saisie({ viaturaId: null, objet: null }) })).toMatchObject({ status: 400 })
    expect(await envoyer({ action: 'creer', seguro: saisie({ categorie: 'societe', typeAssurance: 'responsabilite_civile' }) })).toMatchObject({ status: 400 })
    const { status, json } = await envoyer({ action: 'creer', seguro: saisie({ categorie: 'societe', viaturaId: null, typeAssurance: 'responsabilite_civile', objet: 'Armazém de Águeda' }) })
    expect(status).toBe(201)
    expect(json.seguro).toMatchObject({ categorie: 'societe', viaturaId: null, objet: 'Armazém de Águeda' })
  })

  it('modifie une assurance ; celle qui cite une viatura retirée depuis s’enregistre encore', async () => {
    const { status, json } = await envoyer({ action: 'modifier', id: S_RETIREE, seguro: saisie({ viaturaId: V_RETIREE, assureur: 'Zurich Portugal' }) })
    expect(status).toBe(200)
    expect(json.seguro).toMatchObject({ id: S_RETIREE, viaturaId: V_RETIREE, assureur: 'Zurich Portugal' })
    expect(await envoyer({ action: 'modifier', id: S_SOC_B, seguro: saisie() })).toMatchObject({ status: 404, json: { error: 'seguro_introuvable' } })
    expect(seguros().find(s => s.id === S_SOC_B)?.assureur).toBe('Seguradora da empresa B')
  })

  it('« Renovar » : nouvelle échéance après l’actuelle, l’ancienne devient le début ; la prime ne change que si elle est donnée', async () => {
    expect(await envoyer({ action: 'renouveler', id: S_CARRINHA, echeance: '2026-12-20' })).toMatchObject({ status: 422, json: { error: 'echeance_non_repoussee' } })
    expect(await envoyer({ action: 'renouveler', id: S_CARRINHA, echeance: '2027-02-30' })).toMatchObject({ status: 400 })
    const { status, json } = await envoyer({ action: 'renouveler', id: S_CARRINHA, echeance: '2027-12-20' })
    expect(status).toBe(200)
    expect(json.seguro).toMatchObject({ dateDebut: '2026-12-20', echeance: '2027-12-20', prime: 412.5, renouveleLe: '2026-12-04' })
    expect((await envoyer({ action: 'renouveler', id: S_CARRINHA, echeance: '2028-12-20', prime: 430 })).json.seguro).toMatchObject({ prime: 430 })
    expect(await envoyer({ action: 'renouveler', id: S_SOC_B, echeance: '2030-01-01' })).toMatchObject({ status: 404 })
  })

  it('supprime une assurance de SA société seulement', async () => {
    expect(await envoyer({ action: 'supprimer', id: S_SOC_B })).toMatchObject({ status: 404 })
    expect(seguros().map(s => s.id)).toContain(S_SOC_B)
    expect(await envoyer({ action: 'supprimer', id: S_EMPRESA })).toMatchObject({ status: 200, json: { supprime: S_EMPRESA } })
    expect(seguros().map(s => s.id)).not.toContain(S_EMPRESA)
  })

  it('corps illisible : 400 ; migration non appliquée : 409 migration_requise', async () => {
    expect((await envoyer({ action: 'effacer_tout' })).status).toBe(400)
    etat.tablesAbsentes = new Set(['seguros_btp'])
    expect(await envoyer({ action: 'creer', seguro: saisie() })).toMatchObject({ status: 409, json: { error: 'migration_requise' } })
    expect(await envoyer({ action: 'supprimer', id: S_EMPRESA })).toMatchObject({ status: 409, json: { error: 'migration_requise' } })
  })

  it('plafond de 500 assurances par société : la 501e est refusée, une modification passe ; l’autre société ne compte pas', async () => {
    // 3 assurances de la société A dans la base de départ (S_SOC_B est à la société B) : 497 de plus = 500.
    const ajoutees = Array.from({ length: 497 }, () => ({
      id: randomUUID(), owner_id: SOC_A, categorie: 'societe', viatura_id: null, type_assurance: 'autre', assureur: 'Exemplo', echeance: '2027-06-01', periodicite: 'annuelle',
    }))
    seguros().push(...ajoutees)
    expect(await envoyer({ action: 'creer', seguro: saisie() })).toMatchObject({ status: 422, json: { error: 'trop_de_seguros' } })
    expect(ecritures()).toEqual([])
    expect((await envoyer({ action: 'modifier', id: S_EMPRESA, seguro: saisie({ categorie: 'societe', viaturaId: null, typeAssurance: 'multirisque' }) })).status).toBe(200)
    // 499 : la 500e passe.
    etat.tables.seguros_btp = seguros().filter(s => s.id !== ajoutees[0].id)
    expect((await envoyer({ action: 'creer', seguro: saisie() })).status).toBe(201)
  })

  it('viatura citée puis passée en « outil » : elle garde son nom, hors des viaturas actives ; plus de nouvelle assurance sur elle', async () => {
    const carrinha = (etat.tables.outillage_btp as Ligne[]).find(o => o.id === V_CARRINHA) as Ligne
    carrinha.type = 'outil'
    const { json } = await lire()
    expect(json.viaturas).toContainEqual({ id: V_CARRINHA, nom: 'Carrinha', reference: 'AA-00-BB', retiree: true })
    // La bétonnière, outil qu'aucune assurance ne cite, n'apparaît toujours pas.
    expect(JSON.stringify(json.viaturas)).not.toContain('Betoneira')
    // Son assurance se modifie encore (viatura inchangée) ; une nouvelle assurance sur elle est refusée.
    expect((await envoyer({ action: 'modifier', id: S_CARRINHA, seguro: saisie({ viaturaId: V_CARRINHA }) })).status).toBe(200)
    expect(await envoyer({ action: 'creer', seguro: saisie({ viaturaId: V_CARRINHA }) })).toMatchObject({ status: 422, json: { error: 'viatura_inconnue' } })
  })
})

describe('/api/btp/seguros — droits illisibles (panne passagère)', () => {
  /** Le comptable sous un compte neuf (resolveCompanyId garde 60 s une société lue). */
  const comptableNeuf = () => {
    const id = randomUUID()
    etat.user = { ...COMPTABLE, id }
    etat.tables.pro_team_members.push({ id: randomUUID(), company_id: SOC_A, user_id: id, email: COMPTABLE.email, role: 'COMPTABLE', is_active: true })
  }

  it('ligne d’équipe illisible : 503 perimetre_illisible, pas acces_refuse, et rien d’écrit ; la panne passée, la lecture revient', async () => {
    comptableNeuf()
    etat.pannes.set('pro_team_members', 2)
    expect(await envoyer({ action: 'supprimer', id: S_EMPRESA })).toMatchObject({ status: 503, json: { error: 'perimetre_illisible' } })
    expect(ecritures()).toEqual([])

    comptableNeuf()
    etat.pannes.set('pro_team_members', 2)
    expect(await lire()).toMatchObject({ status: 503, json: { error: 'perimetre_illisible' } })
    expect(etat.pannes.get('pro_team_members')).toBe(0)

    const apres = await lire()
    expect(apres.status).toBe(200)
    expect(apres.json.gestion).toBe(false)
    expect(apres.json.seguros).toHaveLength(3)
  })
})
