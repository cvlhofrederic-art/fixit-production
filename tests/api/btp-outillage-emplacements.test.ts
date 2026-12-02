// @vitest-environment node
// tests/api/btp-outillage-emplacements.test.ts — /api/btp/outillage, emplacements (28/11/2026) : viaturas qui portent des
// ferramentas, pontos de obra nommés (créés, modifiés, apagados), déplacement groupé (vers l'armazém…), et ce qu'en voit
// l'encarregado le vendredi.
//
// Base simulée en mémoire (tests/helpers/base-memoire-pointage.ts), comme tests/api/btp-outillage.test.ts. Les lignes
// portent point_id et viatura_id (migration 20261128e appliquée) sauf dans les cas « sans la migration ».

import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { C_GARAGE, C_SOC_B, C_VILLA, GERANT_A, M_GERANT, M_JEAN, M_LUC, M_PAUL, SOC_A, SOC_B, donnees, etat, type Ligne } from '../helpers/base-memoire-pointage'

vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/base-memoire-pointage')).supabaseMemoire }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/auth-helpers', async (original) => {
  const base = await import('../helpers/base-memoire-pointage')
  return { ...(await original<typeof import('@/lib/auth-helpers')>()), getAuthUser: vi.fn(async () => base.etat.user) }
})

const { GET, POST } = await import('@/app/api/btp/outillage/route')

// Vendredi 27/11/2026, 15:00 UTC.
const VENDREDI = Date.UTC(2026, 10, 27, 15, 0, 0)

const U_CHEF = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e09'
const M_CHEF = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f09'
const CHEF = { id: U_CHEF, email: 'paulo.chefe@a.example', app_metadata: { role: 'pro_societe', pro_team_role: 'CHEF_CHANTIER', company_id: SOC_A } }

const V_CARRINHA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01' // sur la Villa
const V_CAMIAO = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e02' // au dépôt
const V_SOC_B = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e03'
const O_BERBEQUIM = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e11' // dans la carrinha
const O_MARTELO = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e12' // dans le camião (au dépôt)
const O_BETONEIRA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e13' // sur la Villa
const O_ESCADOTE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e14' // au point « Armazém Águeda »
const O_GARAGE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e15' // sur le Garage
const O_SOC_B = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e16'
const P_AGUEDA = '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f01'
const P_SOC_B = '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f02'

const lire = async () => {
  const res = await GET(new NextRequest('https://vitfix.io/api/btp/outillage?fuseau=Europe%2FLisbon', { headers: { Authorization: 'Bearer tok' } }))
  return { status: res.status, json: await res.json() as Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any -- réponse JSON lue par les tests
}
const envoyer = async (corps: Record<string, unknown>) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/btp/outillage', {
    method: 'POST', headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any -- réponse JSON lue par les tests
}
const outillage = () => etat.tables.outillage_btp as Ligne[]
const ligne = (id: string) => outillage().find(o => o.id === id) as Ligne
const ecritures = () => etat.ecritures.filter(e => ['outillage_btp', 'outillage_points_btp', 'verifications_outillage_btp'].includes(e.table))
const vers = (champs: Partial<Record<'chantierId' | 'pointId' | 'viaturaId', string>>) => ({ chantierId: null, pointId: null, viaturaId: null, ...champs })

const element = (id: string, owner: string, type: 'outil' | 'vehicule', nom: string, ou: Partial<Record<'chantier_id' | 'point_id' | 'viatura_id', string>>, depuis = '2026-11-20T09:00:00Z'): Ligne => ({
  id, owner_id: owner, type, nom, quantite: 1, etat: 'ok', categorie: type === 'outil' ? 'main' : null,
  chantier_id: null, point_id: null, viatura_id: null, responsavel_id: null, ...ou, chantier_depuis: depuis, created_at: '2026-11-20T09:00:00Z', retire_le: null,
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(VENDREDI)
  donnees()
  const t = etat.tables
  t.pro_team_members.push({ id: randomUUID(), company_id: SOC_A, user_id: U_CHEF, email: CHEF.email, role: 'CHEF_CHANTIER', is_active: true })
  t.membres_btp.push({ id: M_CHEF, owner_id: SOC_A, prenom: 'Paulo', nom: 'Chefe', email: CHEF.email, type_compte: 'chef_chantier', actif: true })
  const villa = t.chantiers_btp.find(c => c.id === C_VILLA) as Ligne
  villa.membres_ids = [...(villa.membres_ids as string[]), M_CHEF]
  t.outillage_points_btp = [
    { id: P_AGUEDA, owner_id: SOC_A, nom: 'Armazém Águeda', adresse: 'Rua Exemplo 1, Águeda', created_at: '2026-11-20T09:00:00Z' },
    { id: P_SOC_B, owner_id: SOC_B, nom: 'Point de la société B', adresse: null, created_at: '2026-11-20T09:00:00Z' },
  ]
  t.outillage_btp = [
    element(V_CARRINHA, SOC_A, 'vehicule', 'Carrinha', { chantier_id: C_VILLA }, '2026-11-25T09:00:00Z'),
    element(V_CAMIAO, SOC_A, 'vehicule', 'Camião', {}),
    element(V_SOC_B, SOC_B, 'vehicule', 'Camion B', {}),
    element(O_BERBEQUIM, SOC_A, 'outil', 'Berbequim', { viatura_id: V_CARRINHA }, '2026-11-20T09:00:00Z'),
    element(O_MARTELO, SOC_A, 'outil', 'Martelo', { viatura_id: V_CAMIAO }),
    element(O_BETONEIRA, SOC_A, 'outil', 'Betoneira', { chantier_id: C_VILLA }),
    element(O_ESCADOTE, SOC_A, 'outil', 'Escadote', { point_id: P_AGUEDA }),
    element(O_GARAGE, SOC_A, 'outil', 'Martelo pneumático', { chantier_id: C_GARAGE }),
    element(O_SOC_B, SOC_B, 'outil', 'Outil B', { chantier_id: C_SOC_B }),
  ]
  t.verifications_outillage_btp = []
  t.pro_role_permissions = []
  etat.user = GERANT_A
  etat.tablesAbsentes = new Set()
  etat.ecritures = []
})
afterEach(() => { vi.useRealTimers() })

describe('GET — points nommés et contenu des viaturas', () => {
  it('le gérant reçoit les points de SA société et tout le répertoire, avec l’emplacement de chaque élément', async () => {
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json).toMatchObject({ pointsDisponibles: true, points: [{ id: P_AGUEDA, nom: 'Armazém Águeda', adresse: 'Rua Exemplo 1, Águeda' }] })
    expect(JSON.stringify(json)).not.toContain('société B')
    const parId = Object.fromEntries(json.outils.map((o: Ligne) => [o.id, o]))
    expect(parId[O_BERBEQUIM]).toMatchObject({ viaturaId: V_CARRINHA, chantierId: null, pointId: null })
    expect(parId[O_ESCADOTE]).toMatchObject({ pointId: P_AGUEDA, viaturaId: null })
  })

  it('le client d’une obra : au gérant ; jamais à un compte qui a l’outillage en FULL sans voir les chantiers en entier', async () => {
    expect((await lire()).json.lieux.find((l: Ligne) => l.id === C_VILLA)).toMatchObject({ titre: 'Villa', client: 'Mme X' })
    // L'encarregado à qui le gérant ouvre l'outillage en accès complet (ses chantiers restent en lecture restreinte).
    const ligneEquipe = (etat.tables.pro_team_members as Ligne[]).find(m => m.user_id === U_CHEF) as Ligne
    etat.tables.pro_role_permissions = [{ company_id: SOC_A, member_id: ligneEquipe.id, module_id: 'outillage', access_level: 'FULL' }]
    etat.user = CHEF
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json.gestion).toBe(true)
    expect(json.lieux.length).toBeGreaterThan(0)
    expect(json.lieux.every((l: Ligne) => l.client === '')).toBe(true)
    expect(JSON.stringify(json)).not.toContain('Mme X')
    // Le même compte, s'il voit aussi les chantiers en entier, reçoit le client.
    etat.tables.pro_role_permissions.push({ company_id: SOC_A, member_id: ligneEquipe.id, module_id: 'chantiers', access_level: 'FULL' })
    expect((await lire()).json.lieux.find((l: Ligne) => l.id === C_VILLA)).toMatchObject({ client: 'Mme X' })
  })

  it('sans la migration 20261128e : pas de points, le reste du module marche', async () => {
    etat.tablesAbsentes = new Set(['outillage_points_btp'])
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json).toMatchObject({ disponible: true, pointsDisponibles: false, points: [] })
    expect(json.outils.length).toBeGreaterThan(0)
  })

  it('l’encarregado voit sur SA obra les ferramentas de la viatura qui y est, et rien d’autre (ni dépôt, ni point, ni autre viatura)', async () => {
    etat.user = CHEF
    const { json } = await lire()
    expect(json).toMatchObject({ gestion: false, points: [], pointsDisponibles: false })
    expect(json.outils.map((o: Ligne) => o.id).sort()).toEqual([V_CARRINHA, O_BERBEQUIM, O_BETONEIRA].sort())
    expect(json.chantiers).toEqual([expect.objectContaining({ id: C_VILLA, etat: 'a_faire' })])
  })

  it('la viatura repart au dépôt : ses ferramentas quittent la liste de l’obra avec elle', async () => {
    ligne(V_CARRINHA).chantier_id = null
    etat.user = CHEF
    expect((await lire()).json.outils.map((o: Ligne) => o.id)).toEqual([O_BETONEIRA])
  })

  it('une ferramenta rangée dans la viatura après le vendredi ne met pas la vérification en retard', async () => {
    // Lundi 30/11 : la Villa n'a que la carrinha (arrivée le 25) et le berbequim, rangé dedans le samedi 28.
    vi.setSystemTime(Date.UTC(2026, 10, 30, 9, 0, 0))
    ligne(O_BETONEIRA).chantier_id = C_GARAGE
    ligne(V_CARRINHA).chantier_depuis = '2026-11-28T09:00:00Z'
    ligne(O_BERBEQUIM).chantier_depuis = '2026-11-28T10:00:00Z'
    expect((await lire()).json.chantiers.find((c: Ligne) => c.id === C_VILLA)).toMatchObject({ etat: 'prochaine' })
    // La carrinha était déjà sur place le vendredi 27 : en retard, même si le berbequim y a été rangé après.
    ligne(V_CARRINHA).chantier_depuis = '2026-11-25T09:00:00Z'
    expect((await lire()).json.chantiers.find((c: Ligne) => c.id === C_VILLA)).toMatchObject({ etat: 'en_retard' })
  })
})

describe('POST valider — la viatura et ses ferramentas font partie de la liste de l’obra', () => {
  const lignes = (ids: string[]) => ids.map(outilId => ({ outilId, presents: 1, enPanne: false, remarque: null }))
  it('acceptée seulement avec les ferramentas de la viatura', async () => {
    etat.user = CHEF
    const corps = { action: 'valider', chantierId: C_VILLA, fuseau: 'Europe/Lisbon', observations: null }
    expect(await envoyer({ ...corps, lignes: lignes([V_CARRINHA, O_BETONEIRA]) })).toMatchObject({ status: 409, json: { error: 'liste_changee' } })
    const { status, json } = await envoyer({ ...corps, lignes: lignes([V_CARRINHA, O_BERBEQUIM, O_BETONEIRA]) })
    expect(status).toBe(201)
    expect(json.verification.lignes.map((l: Ligne) => l.nom).sort()).toEqual(['Berbequim', 'Betoneira', 'Carrinha'])
  })
})

describe('POST deplacer — plusieurs éléments d’un coup', () => {
  it('vers l’armazém : chacun quitte sa viatura, son point ou son obra ; date d’arrivée remise à maintenant', async () => {
    const { status, json } = await envoyer({ action: 'deplacer', ids: [O_BERBEQUIM, O_ESCADOTE, O_BETONEIRA], ...vers({}) })
    expect(status).toBe(200)
    expect(json).toEqual({ deplaces: 3 })
    for (const id of [O_BERBEQUIM, O_ESCADOTE, O_BETONEIRA]) {
      expect(ligne(id)).toMatchObject({ chantier_id: null, point_id: null, viatura_id: null, chantier_depuis: '2026-11-27T15:00:00.000Z' })
    }
  })

  it('ce qui est déjà à destination ne bouge pas (sa date d’arrivée est gardée)', async () => {
    const { json } = await envoyer({ action: 'deplacer', ids: [O_BETONEIRA, O_GARAGE], ...vers({ chantierId: C_VILLA }) })
    expect(json).toEqual({ deplaces: 1 })
    expect(ligne(O_BETONEIRA).chantier_depuis).toBe('2026-11-20T09:00:00Z')
    expect(ligne(O_GARAGE)).toMatchObject({ chantier_id: C_VILLA, chantier_depuis: '2026-11-27T15:00:00.000Z' })
  })

  it('dans une viatura et vers un ponto de obra de la société', async () => {
    expect((await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ viaturaId: V_CAMIAO }) })).status).toBe(200)
    expect(ligne(O_BETONEIRA)).toMatchObject({ chantier_id: null, viatura_id: V_CAMIAO })
    expect((await envoyer({ action: 'deplacer', ids: [O_BETONEIRA, V_CAMIAO], ...vers({ pointId: P_AGUEDA }) })).status).toBe(200)
    expect(ligne(O_BETONEIRA)).toMatchObject({ point_id: P_AGUEDA, viatura_id: null })
    expect(ligne(V_CAMIAO)).toMatchObject({ point_id: P_AGUEDA })
  })

  it('refuse sans rien écrire : viatura dans une viatura, viatura ou point d’une autre société, élément d’une autre société, deux destinations', async () => {
    expect(await envoyer({ action: 'deplacer', ids: [V_CAMIAO], ...vers({ viaturaId: V_CARRINHA }) })).toMatchObject({ status: 422, json: { error: 'viatura_dans_viatura' } })
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ viaturaId: V_SOC_B }) })).toMatchObject({ status: 422, json: { error: 'viatura_introuvable' } })
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ viaturaId: O_GARAGE }) })).toMatchObject({ status: 422, json: { error: 'viatura_introuvable' } })
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ pointId: P_SOC_B }) })).toMatchObject({ status: 422, json: { error: 'point_introuvable' } })
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ chantierId: C_SOC_B }) })).toMatchObject({ status: 422, json: { error: 'chantier_inconnu' } })
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA, O_SOC_B], ...vers({}) })).toMatchObject({ status: 404, json: { error: 'outil_introuvable' } })
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ chantierId: C_VILLA, pointId: P_AGUEDA }) })).toMatchObject({ status: 422, json: { error: 'emplacement_multiple' } })
    expect((await envoyer({ action: 'deplacer', ids: [], ...vers({}) })).status).toBe(400)
    expect(ecritures()).toEqual([])
    expect(ligne(O_SOC_B)).toMatchObject({ chantier_id: C_SOC_B, owner_id: SOC_B })
  })

  it('500 éléments d’un coup : lus et déplacés par lots de 80 (URL bornée), tous déplacés', async () => {
    const ids = Array.from({ length: 500 }, () => randomUUID())
    etat.tables.outillage_btp.push(...ids.map(id => element(id, SOC_A, 'outil', 'Grampo', { chantier_id: C_VILLA })))
    const { status, json } = await envoyer({ action: 'deplacer', ids, ...vers({}) })
    expect(status).toBe(200)
    expect(json).toEqual({ deplaces: 500 })
    const filtresIn = etat.ecritures.filter(e => e.table === 'outillage_btp' && e.op === 'update').map(e => e.filtres.find(f => f.startsWith('id in')) ?? '')
    expect(filtresIn).toHaveLength(7)
    expect(Math.max(...filtresIn.map(f => f.split(',').length))).toBe(80)
    expect(ids.every(id => ligne(id).chantier_id === null)).toBe(true)
  })

  it('l’encarregado ne déplace rien', async () => {
    etat.user = CHEF
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({}) })).toMatchObject({ status: 403, json: { error: 'reserve_a_la_gestion' } })
    expect(ecritures()).toEqual([])
  })
})

describe('POST creer / modifier / retirer — viaturas qui portent des ferramentas', () => {
  const outil = { type: 'outil', categorie: 'main', nom: 'Colher', reference: null, quantite: 2, chantierId: null, etat: 'ok', notes: null }

  it('une ferramenta se crée directement dans une viatura ; une viatura, jamais', async () => {
    const { status, json } = await envoyer({ action: 'creer', outil: { ...outil, pointId: null, viaturaId: V_CARRINHA } })
    expect(status).toBe(201)
    expect(json.outil).toMatchObject({ viaturaId: V_CARRINHA, chantierId: null })
    expect(await envoyer({ action: 'creer', outil: { ...outil, type: 'vehicule', categorie: null, viaturaId: V_CARRINHA } }))
      .toMatchObject({ status: 422, json: { error: 'viatura_dans_viatura' } })
  })

  it('un écran chargé avant la mise à jour (sans pointId ni viaturaId) ne sort pas la ferramenta de sa viatura', async () => {
    const { status } = await envoyer({ action: 'modifier', id: O_BERBEQUIM, outil: { ...outil, nom: 'Berbequim Bosch' } })
    expect(status).toBe(200)
    expect(ligne(O_BERBEQUIM)).toMatchObject({ nom: 'Berbequim Bosch', viatura_id: V_CARRINHA, chantier_depuis: '2026-11-20T09:00:00Z' })
    // L'écran d'aujourd'hui, lui, la ramène à l'armazém s'il le demande.
    await envoyer({ action: 'modifier', id: O_BERBEQUIM, outil: { ...outil, pointId: null, viaturaId: null } })
    expect(ligne(O_BERBEQUIM)).toMatchObject({ viatura_id: null, chantier_id: null, point_id: null, chantier_depuis: '2026-11-27T15:00:00.000Z' })
  })

  it('une viatura chargée ne devient pas une ferramenta', async () => {
    expect(await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...outil, chantierId: C_VILLA } }))
      .toMatchObject({ status: 409, json: { error: 'viatura_com_ferramentas' } })
    expect(ligne(V_CARRINHA).type).toBe('vehicule')
  })

  it('retirer une viatura laisse ses ferramentas là où elle était, arrivées avec elle', async () => {
    const { status, json } = await envoyer({ action: 'retirer', id: V_CARRINHA })
    expect(status).toBe(200)
    expect(json).toEqual({ retire: V_CARRINHA, sortis: 1 })
    expect(ligne(V_CARRINHA).retire_le).toBeTruthy()
    // Rangé le 20, la carrinha arrivée sur la Villa le 25 : sur la Villa depuis le 25.
    expect(ligne(O_BERBEQUIM)).toMatchObject({ chantier_id: C_VILLA, viatura_id: null, point_id: null, chantier_depuis: '2026-11-25T09:00:00Z', retire_le: null })
    etat.user = CHEF
    expect((await lire()).json.outils.map((o: Ligne) => o.id).sort()).toEqual([O_BERBEQUIM, O_BETONEIRA].sort())
  })
})

describe('POST points — créer, modifier, apagar quand on veut', () => {
  it('crée un point au nom et à l’adresse libres, sous SA société', async () => {
    const { status, json } = await envoyer({ action: 'creer_point', point: { nom: '  Estaleiro do Porto ', adresse: 'Rua X, Porto' } })
    expect(status).toBe(201)
    expect(json.point).toMatchObject({ nom: 'Estaleiro do Porto', adresse: 'Rua X, Porto' })
    expect((etat.tables.outillage_points_btp as Ligne[]).find(p => p.id === json.point.id)).toMatchObject({ owner_id: SOC_A })
    expect((await envoyer({ action: 'creer_point', point: { nom: '   ' } })).status).toBe(400)
  })

  it('modifie le sien, jamais celui d’une autre société', async () => {
    expect(await envoyer({ action: 'modifier_point', id: P_AGUEDA, point: { nom: 'Armazém de Águeda', adresse: null } })).toMatchObject({ status: 200, json: { point: { nom: 'Armazém de Águeda', adresse: null } } })
    expect(await envoyer({ action: 'modifier_point', id: P_SOC_B, point: { nom: 'Pris', adresse: null } })).toMatchObject({ status: 404, json: { error: 'point_introuvable' } })
    expect((etat.tables.outillage_points_btp as Ligne[]).find(p => p.id === P_SOC_B)).toMatchObject({ nom: 'Point de la société B' })
  })

  it('apagar : ce qui y était revient à l’armazém (arrivé maintenant), puis le point disparaît', async () => {
    ligne(V_CAMIAO).point_id = P_AGUEDA
    const { status, json } = await envoyer({ action: 'supprimer_point', id: P_AGUEDA })
    expect(status).toBe(200)
    expect(json).toEqual({ supprime: P_AGUEDA, ramenes: 2 })
    expect(ligne(O_ESCADOTE)).toMatchObject({ point_id: null, chantier_id: null, chantier_depuis: '2026-11-27T15:00:00.000Z' })
    expect(ligne(V_CAMIAO)).toMatchObject({ point_id: null })
    // Le martelo reste dans le camião, revenu au dépôt avec lui.
    expect(ligne(O_MARTELO)).toMatchObject({ viatura_id: V_CAMIAO })
    expect((etat.tables.outillage_points_btp as Ligne[]).map(p => p.id)).toEqual([P_SOC_B])
    expect(await envoyer({ action: 'supprimer_point', id: P_AGUEDA })).toMatchObject({ status: 404 })
    expect(await envoyer({ action: 'supprimer_point', id: P_SOC_B })).toMatchObject({ status: 404 })
    expect(etat.tables.outillage_points_btp).toHaveLength(1)
  })

  it('100 points au plus par société', async () => {
    etat.tables.outillage_points_btp = Array.from({ length: 100 }, (_, i) => ({ id: randomUUID(), owner_id: SOC_A, nom: `P${i}`, created_at: '2026-11-20T09:00:00Z' }))
    expect(await envoyer({ action: 'creer_point', point: { nom: 'Um a mais' } })).toMatchObject({ status: 422, json: { error: 'trop_de_points' } })
  })

  it('l’encarregado ne touche pas aux points', async () => {
    etat.user = CHEF
    expect(await envoyer({ action: 'creer_point', point: { nom: 'X' } })).toMatchObject({ status: 403 })
    expect(await envoyer({ action: 'supprimer_point', id: P_AGUEDA })).toMatchObject({ status: 403 })
    expect(ecritures()).toEqual([])
  })
})

describe('responsable d’une viatura (29/11/2026)', () => {
  const viatura = { type: 'vehicule', categorie: null, nom: 'Carrinha', reference: null, quantite: 1, chantierId: C_VILLA, pointId: null, viaturaId: null, etat: 'ok', notes: null }

  it('le gérant reçoit les fiches actives de SA société, par nom, sans e-mail ; l’encarregado aucune', async () => {
    // Luc n'est plus actif : sa fiche n'est pas proposée.
    ;(etat.tables.membres_btp.find(m => m.id === M_LUC) as Ligne).actif = false
    const { json } = await lire()
    expect(json.membres.map((m: Ligne) => m.id).sort()).toEqual([M_CHEF, M_PAUL, M_JEAN, M_GERANT].sort())
    expect(json.membres.map((m: Ligne) => m.nom)).toEqual([...json.membres.map((m: Ligne) => m.nom)].sort((a: string, b: string) => a.localeCompare(b, 'pt')))
    expect(JSON.stringify(json.membres)).not.toContain('@')
    // Fonction seulement pour départager des homonymes (fonction libre, sinon type de compte), la plus ancienne d'abord ;
    // jamais d'autre donnée de la fiche (téléphone, salaire).
    const paul = etat.tables.membres_btp.find(m => m.id === M_PAUL) as Ligne
    Object.assign(paul, { telephone: '+351 900 000 000', salaire_brut_mensuel: 1500, created_at: '2026-11-01T09:00:00Z' })
    // Plus récente, et son nom (« Paul  exemple », espace en trop) passerait devant par l'ordre alphabétique brut.
    const PAUL_2 = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f31'
    etat.tables.membres_btp.push({ id: PAUL_2, owner_id: SOC_A, prenom: 'Paul ', nom: 'exemple', role_perso: 'Pedreiro', type_compte: 'ouvrier', actif: true, created_at: '2026-11-20T09:00:00Z' })
    const relu = (await lire()).json.membres
    const homonymes = relu.filter((m: Ligne) => m.id === M_PAUL || m.id === PAUL_2)
    expect(homonymes.map((m: Ligne) => m.id)).toEqual([M_PAUL, PAUL_2])
    expect(homonymes.map((m: Ligne) => m.poste)).toEqual(['ouvrier', 'Pedreiro'])
    expect(relu.find((m: Ligne) => m.id === M_CHEF)).toMatchObject({ poste: '' })
    for (const m of relu) expect(Object.keys(m).sort()).toEqual(['id', 'nom', 'poste'])
    expect(JSON.stringify(relu)).not.toContain('900')
    expect(JSON.stringify(json.membres)).not.toContain('Homonyme')
    etat.user = CHEF
    expect((await lire()).json.membres).toEqual([])
  })

  it('associe une viatura à une fiche de SA société, jamais à celle d’une autre', async () => {
    expect((await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, responsableId: M_PAUL } })).status).toBe(200)
    expect(ligne(V_CARRINHA).responsavel_id).toBe(M_PAUL)
    expect((await lire()).json.outils.find((o: Ligne) => o.id === V_CARRINHA)).toMatchObject({ responsableId: M_PAUL })
    const ficheB = (etat.tables.membres_btp as Ligne[]).find(m => m.owner_id === SOC_B)?.id as string
    for (const responsableId of [ficheB, randomUUID()]) {
      expect(await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, responsableId } })).toMatchObject({ status: 422, json: { error: 'responsavel_inconnu' } })
    }
    expect(ligne(V_CARRINHA).responsavel_id).toBe(M_PAUL)
    // Nouvelle viatura avec son responsable.
    const { json } = await envoyer({ action: 'creer', outil: { ...viatura, nom: 'Camião 2', responsableId: M_JEAN } })
    expect(json.outil).toMatchObject({ responsableId: M_JEAN })
  })

  it('un écran d’avant (sans responsableId) garde le responsable ; « personne » le retire ; une ferramenta n’en a jamais', async () => {
    ligne(V_CARRINHA).responsavel_id = M_PAUL
    await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, nom: 'Carrinha Master' } })
    expect(ligne(V_CARRINHA)).toMatchObject({ nom: 'Carrinha Master', responsavel_id: M_PAUL })
    await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, responsableId: null } })
    expect(ligne(V_CARRINHA).responsavel_id).toBeNull()
    const { status } = await envoyer({ action: 'modifier', id: O_BETONEIRA, outil: { ...viatura, type: 'outil', categorie: 'main', responsableId: M_PAUL } })
    expect(status).toBe(200)
    expect(ligne(O_BETONEIRA).responsavel_id).toBeNull()
  })

  it('fiche du responsable supprimée depuis : la viatura s’enregistre toujours et le garde ; un autre id inconnu reste refusé', async () => {
    ligne(V_CARRINHA).responsavel_id = M_LUC
    etat.tables.membres_btp = (etat.tables.membres_btp as Ligne[]).filter(m => m.id !== M_LUC)
    const { status } = await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, nom: 'Carrinha renomeada', responsableId: M_LUC } })
    expect(status).toBe(200)
    expect(ligne(V_CARRINHA)).toMatchObject({ nom: 'Carrinha renomeada', responsavel_id: M_LUC })
    expect(await envoyer({ action: 'modifier', id: V_CAMIAO, outil: { ...viatura, chantierId: null, responsableId: M_LUC } }))
      .toMatchObject({ status: 422, json: { error: 'responsavel_inconnu' } })
  })

  it('l’encarregado ne choisit pas le responsable (garde-fou : 403 avant tout contrôle)', async () => {
    etat.user = CHEF
    expect(await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, responsableId: M_CHEF } })).toMatchObject({ status: 403 })
  })

  it('sans la migration 20261129v : choisir un responsable répond migration_responsavel, le reste s’enregistre', async () => {
    etat.colonnesAbsentes = new Set(['outillage_btp.responsavel_id'])
    for (const l of outillage()) delete l.responsavel_id
    expect(await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, responsableId: M_PAUL } })).toMatchObject({ status: 409, json: { error: 'migration_responsavel' } })
    expect((await envoyer({ action: 'modifier', id: V_CARRINHA, outil: { ...viatura, nom: 'Sem responsável', responsableId: null } })).status).toBe(200)
    expect((await envoyer({ action: 'creer', outil: { ...viatura, nom: 'Nova', responsableId: null } })).status).toBe(201)
    expect((await envoyer({ action: 'modifier', id: O_BETONEIRA, outil: { ...viatura, type: 'outil', categorie: 'main' } })).status).toBe(200)
  })
})

describe('sans la migration 20261128e', () => {
  beforeEach(() => {
    etat.tablesAbsentes = new Set(['outillage_points_btp'])
    etat.colonnesAbsentes = new Set(['outillage_btp.point_id', 'outillage_btp.viatura_id'])
    // Lignes telles que PostgREST les rend sans la migration : ni point_id ni viatura_id.
    for (const l of outillage()) {
      delete l.point_id
      delete l.viatura_id
      delete l.responsavel_id
    }
  })

  it('le dépôt et les obras marchent comme avant ; un point ou une viatura répond 409 migration_points', async () => {
    expect((await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({}) })).status).toBe(200)
    expect((await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ chantierId: C_GARAGE }) })).status).toBe(200)
    expect((await envoyer({ action: 'creer', outil: { type: 'outil', categorie: 'main', nom: 'X', reference: null, quantite: 1, chantierId: null, pointId: null, viaturaId: null, etat: 'ok', notes: null } })).status).toBe(201)
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ viaturaId: V_CAMIAO }) })).toMatchObject({ status: 409, json: { error: 'migration_points' } })
    expect(await envoyer({ action: 'deplacer', ids: [O_BETONEIRA], ...vers({ pointId: P_AGUEDA }) })).toMatchObject({ status: 409, json: { error: 'migration_points' } })
    expect(await envoyer({ action: 'creer_point', point: { nom: 'X' } })).toMatchObject({ status: 409, json: { error: 'migration_points' } })
    expect(await envoyer({ action: 'supprimer_point', id: P_AGUEDA })).toMatchObject({ status: 409, json: { error: 'migration_points' } })
  })

  it('créer ou modifier une ferramenta DANS une viatura : migration_points, jamais migration_categorie', async () => {
    const outil = { type: 'outil', categorie: 'main', nom: 'X', reference: null, quantite: 1, chantierId: null, pointId: null, viaturaId: V_CAMIAO, etat: 'ok', notes: null }
    expect(await envoyer({ action: 'creer', outil })).toMatchObject({ status: 409, json: { error: 'migration_points' } })
    expect(await envoyer({ action: 'modifier', id: O_BETONEIRA, outil })).toMatchObject({ status: 409, json: { error: 'migration_points' } })
  })

  it('l’encarregado lit son obra et valide, même si la colonne viatura_id n’existe pas encore (42703 au filtre)', async () => {
    etat.user = CHEF
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json.outils.map((o: Ligne) => o.id).sort()).toEqual([V_CARRINHA, O_BETONEIRA].sort())
    const lignes = [V_CARRINHA, O_BETONEIRA].map(outilId => ({ outilId, presents: 1, enPanne: false, remarque: null }))
    expect((await envoyer({ action: 'valider', chantierId: C_VILLA, fuseau: 'Europe/Lisbon', observations: null, lignes })).status).toBe(201)
  })

  it('retirer une viatura marche (elle ne contient rien)', async () => {
    expect(await envoyer({ action: 'retirer', id: V_CAMIAO })).toMatchObject({ status: 200, json: { sortis: 0 } })
  })
})
