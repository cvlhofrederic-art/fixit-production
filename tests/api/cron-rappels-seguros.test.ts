// @vitest-environment node
// tests/api/cron-rappels-seguros.test.ts — rappel par e-mail des assurances BTP (05/12/2026) : la route
// GET /api/cron/rappels-seguros (secret, statuts de réponse) et son travail, lib/btp/seguros-rappels-serveur.ts
// (assurances à 30 jours, 7 jours et le jour même, un e-mail par société à l'adresse du compte, langue de la société,
// clé d'idempotence, rejeu, pannes). La base est simulée par un faux client qui applique vraiment les filtres `in` reçus.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Ligne = Record<string, unknown>
type Lot = { messages: Array<{ to: string; subject: string; html: string }>; cle: string }
interface Requete { table: string; select: string; filtres: Array<['eq' | 'in', string, unknown]>; ordres: string[]; limite: number | null }

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Ligne[]>,
  pannes: {} as Record<string, { code: string; message: string }>,
  comptes: {} as Record<string, { email: string } | { erreur: number }>,
  requetes: [] as Requete[],
  lots: [] as Lot[],
  reponseLot: null as null | ((messages: unknown[]) => unknown),
}))

function repondre(r: Requete): { data: unknown; error: unknown } {
  const panne = h.pannes[r.table]
  if (panne) return { data: null, error: panne }
  let lignes = [...(h.tables[r.table] ?? [])]
  for (const [op, colonne, valeur] of r.filtres) {
    lignes = lignes.filter(l => (op === 'eq' ? l[colonne] === valeur : (valeur as unknown[]).includes(l[colonne])))
  }
  if (r.limite !== null) lignes = lignes.slice(0, r.limite)
  return { data: lignes, error: null }
}

vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const r: Requete = { table, select: '', filtres: [], ordres: [], limite: null }
      h.requetes.push(r)
      const b: Record<string, unknown> = {
        select: (s: string) => { r.select = s; return b },
        eq: (c: string, v: unknown) => { r.filtres.push(['eq', c, v]); return b },
        in: (c: string, v: unknown[]) => { r.filtres.push(['in', c, v]); return b },
        order: (c: string) => { r.ordres.push(c); return b },
        limit: (n: number) => { r.limite = n; return b },
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(repondre(r)).then(ok, ko),
      }
      return b
    },
    auth: {
      admin: {
        getUserById: vi.fn(async (id: string) => {
          const compte = h.comptes[id]
          if (!compte) return { data: { user: null }, error: { status: 404, message: 'User not found' } }
          if ('erreur' in compte) return { data: { user: null }, error: { status: compte.erreur, message: 'x' } }
          return { data: { user: { id, email: compte.email } }, error: null }
        }),
      },
    },
  },
}))
vi.mock('@/lib/email', async (io) => ({
  ...(await io<typeof import('@/lib/email')>()),
  sendBatchEmailsDetaille: vi.fn(async (messages: Lot['messages'], options: { idempotencyKey: string }) => {
    h.lots.push({ messages, cle: options.idempotencyKey })
    return h.reponseLot ? h.reponseLot(messages) : { ok: true, acceptes: messages.map((_, i) => i), refuses: [] }
  }),
}))
const journal = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: journal }))

const { GET } = await import('@/app/api/cron/rappels-seguros/route')
const { DUREE_PASSAGE_MAX_MS, LIGNES_RAPPEL_MAX, PAUSE_ENTRE_ENVOIS_MS, envoyerRappelsSeguros } = await import('@/lib/btp/seguros-rappels-serveur')

/** Samedi 05/12/2026, 08:00 UTC. */
const MATIN = Date.UTC(2026, 11, 5, 8, 0)
const PT = 'societe-pt'
const FR = 'societe-fr'
const CARRINHA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d03'
const AUTRE_VIATURA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d99'
const seguro = (id: string, owner: string, echeance: string, p: Ligne = {}): Ligne => ({
  id, owner_id: owner, categorie: 'vehicule', viatura_id: null, objet: `Objet ${id}`, type_assurance: 'tiers',
  assureur: 'Fidelidade', numero_police: null, date_debut: null, echeance, prime: null, periodicite: 'annuelle', ...p,
})

const attendre = vi.fn(async (_ms: number) => {})
const envoyer = (maintenantMs = MATIN, horloge: () => number = () => maintenantMs) => envoyerRappelsSeguros({ maintenantMs, horloge, attendre })

beforeEach(() => {
  h.tables = {
    seguros_btp: [
      seguro('j30', PT, '2027-01-04', { viatura_id: CARRINHA, objet: null, numero_police: 'AU-1' }),
      seguro('j7', PT, '2026-12-12', { categorie: 'societe', type_assurance: 'accidents_travail', objet: null, assureur: 'Allianz' }),
      seguro('j0', FR, '2026-12-05', { assureur: 'AXA' }),
      // Hors paliers : rien.
      seguro('j29', PT, '2027-01-03'), seguro('j8', PT, '2026-12-13'), seguro('hier', PT, '2026-12-04'), seguro('j31', FR, '2027-01-05'),
    ],
    profiles_artisan: [
      { user_id: PT, company_name: 'VITFIX CONSTRUÇÕES', language: 'pt' },
      { user_id: FR, company_name: 'PROVENCE PRO', language: 'fr' },
    ],
    outillage_btp: [
      { id: CARRINHA, owner_id: PT, nom: 'Carrinha Renault', reference: 'AA-00-BB' },
      { id: AUTRE_VIATURA, owner_id: 'autre-societe', nom: 'Viatura de outra empresa', reference: 'ZZ-99-ZZ' },
    ],
  }
  h.pannes = {}
  h.comptes = { [PT]: { email: 'gerencia@exemplo.test' }, [FR]: { email: ' contact@exemple.test ' } }
  h.requetes = []
  h.lots = []
  h.reponseLot = null
  attendre.mockClear()
  journal.error.mockClear()
  journal.warn.mockClear()
})

describe('envoyerRappelsSeguros', () => {
  it('lit les assurances renouvelées dans 30 jours, 7 jours et aujourd’hui, et seulement elles', async () => {
    const { bilan, rejouer } = await envoyer()
    const lecture = h.requetes.find(r => r.table === 'seguros_btp')
    expect(lecture?.filtres).toEqual([['in', 'echeance', ['2027-01-04', '2026-12-12', '2026-12-05']]])
    // Même ordre à chaque lecture : le texte de l'e-mail ne change pas d'un appel au rejeu.
    expect(lecture?.ordres).toEqual(['owner_id', 'id'])
    expect(lecture?.limite).toBe(LIGNES_RAPPEL_MAX)
    expect(bilan).toEqual({ societes: 2, seguros: 3, emails: 2, refuses: 0, sansAdresse: 0, lotsEnEchec: 0, dejaTraites: 0, nonTraites: 0, coupee: false })
    expect(rejouer).toBe(false)
  })

  it('un e-mail par société, à l’adresse du compte, dans sa langue, clé jour + société', async () => {
    await envoyer()
    expect(h.lots).toHaveLength(2)
    const [pt, fr] = h.lots
    expect(pt.cle).toBe(`rappel-seguros-2026-12-05-${PT}`)
    expect(pt.messages).toHaveLength(1)
    expect(pt.messages[0].to).toBe('gerencia@exemplo.test')
    expect(pt.messages[0].subject).toBe('[VITFIX CONSTRUÇÕES] 2 seguros a renovar')
    // La plus proche d'abord ; la viatura nommée par le répertoire, avec sa matrícula.
    const html = pt.messages[0].html
    expect(html).toContain('Os seguintes seguros têm a renovação próxima:')
    expect(html.indexOf('Acidentes de trabalho — Allianz: renovação a 12/12/2026 (daqui a 7 dias)')).toBeGreaterThan(-1)
    expect(html.indexOf('Carrinha Renault (AA-00-BB) — Responsabilidade civil (terceiros) — Fidelidade, apólice AU-1: renovação a 04/01/2027 (daqui a 30 dias)'))
      .toBeGreaterThan(html.indexOf('Acidentes de trabalho'))
    expect(html).toContain('https://vitfix.io/pt/pro/dashboard/?p=seguros')
    expect(html).toContain('Ver os seguros')

    expect(fr.cle).toBe(`rappel-seguros-2026-12-05-${FR}`)
    expect(fr.messages[0].to).toBe('contact@exemple.test')
    expect(fr.messages[0].subject).toBe('[PROVENCE PRO] Une assurance à renouveler')
    expect(fr.messages[0].html).toContain('L’assurance suivante arrive à sa date de renouvellement :')
    expect(fr.messages[0].html).not.toContain('Les assurances suivantes')
    expect(fr.messages[0].html).toContain('Objet j0 — Responsabilité civile (au tiers) — AXA : échéance le 05/12/2026 (expire aujourd’hui)')
    expect(fr.messages[0].html).toContain('https://vitfix.io/fr/pro/dashboard/?p=seguros')
  })

  it('objet au singulier en portugais, au pluriel en français', async () => {
    h.tables.seguros_btp = [
      seguro('pt1', PT, '2026-12-12'),
      seguro('fr1', FR, '2026-12-12'), seguro('fr2', FR, '2027-01-04'),
    ]
    await envoyer()
    expect(h.lots[0].messages[0].subject).toBe('[VITFIX CONSTRUÇÕES] Um seguro a renovar')
    expect(h.lots[0].messages[0].html).toContain('O seguinte seguro tem a renovação próxima:')
    expect(h.lots[1].messages[0].subject).toBe('[PROVENCE PRO] 2 assurances à renouveler')
    expect(h.lots[1].messages[0].html).toContain('Les assurances suivantes arrivent à leur date de renouvellement :')
  })

  it('viatura d’une autre société : jamais nommée, lue dans la seule société de l’assurance', async () => {
    h.tables.seguros_btp = [seguro('x', PT, '2026-12-12', { viatura_id: AUTRE_VIATURA, objet: null })]
    await envoyer()
    const lecture = h.requetes.find(r => r.table === 'outillage_btp')
    expect(lecture?.filtres).toContainEqual(['eq', 'owner_id', PT])
    const { html } = h.lots[0].messages[0]
    expect(html).not.toContain('outra empresa')
    expect(html).toContain('Viatura — Responsabilidade civil (terceiros)')
  })

  it('durée du passage atteinte : les sociétés restantes attendent le rejeu, sans envoi', async () => {
    let maintenant = MATIN
    // Chaque lecture de l'horloge avance d'une demi-durée : la seconde société est commencée au-delà de la limite.
    const horloge = () => { const t = maintenant; maintenant += DUREE_PASSAGE_MAX_MS / 2 + 1; return t }
    const { bilan, rejouer } = await envoyer(MATIN, horloge)
    expect(bilan.emails).toBe(1)
    expect(bilan.nonTraites).toBe(1)
    expect(rejouer).toBe(true)
  })

  it('une seconde entre deux envois, pas avant le premier', async () => {
    await envoyer()
    expect(attendre).toHaveBeenCalledTimes(1)
    expect(attendre).toHaveBeenCalledWith(PAUSE_ENTRE_ENVOIS_MS)
  })

  it('le texte saisi est échappé dans l’e-mail', async () => {
    h.tables.seguros_btp = [seguro('x', PT, '2026-12-12', { objet: '<b>Kangoo</b>', assureur: 'A & B' })]
    await envoyer()
    const { html } = h.lots[0].messages[0]
    expect(html).not.toContain('<b>Kangoo</b>')
    expect(html).toContain('&lt;b&gt;Kangoo&lt;/b&gt;')
    expect(html).toContain('A &amp; B')
  })

  it('rien à rappeler : aucune lecture de plus, aucun envoi', async () => {
    h.tables.seguros_btp = [seguro('j29', PT, '2027-01-03')]
    const { bilan, rejouer } = await envoyer()
    expect(bilan.societes).toBe(0)
    expect(h.lots).toHaveLength(0)
    expect(h.requetes.map(r => r.table)).toEqual(['seguros_btp'])
    expect(rejouer).toBe(false)
  })

  it('compte supprimé ou adresse illisible : la société est sautée, sans rejeu', async () => {
    h.comptes = { [FR]: { email: 'pas-une-adresse' } }
    const { bilan, rejouer } = await envoyer()
    expect(bilan.sansAdresse).toBe(2)
    expect(h.lots).toHaveLength(0)
    expect(rejouer).toBe(false)
  })

  it('compte illisible pour une autre raison : société non traitée, appel à rejouer, les autres partent', async () => {
    h.comptes[PT] = { erreur: 500 }
    const { bilan, rejouer } = await envoyer()
    expect(rejouer).toBe(true)
    expect(bilan.emails).toBe(1)
    expect(h.lots.map(l => l.cle)).toEqual([`rappel-seguros-2026-12-05-${FR}`])
    expect(journal.error).toHaveBeenCalled()
  })

  it('panne passagère de l’envoi : à rejouer ; refus définitif : compté, sans rejeu', async () => {
    h.reponseLot = () => ({ ok: false, code: 'reseau', statutHttp: null, motif: 'delai_depasse' })
    let resultat = await envoyer()
    expect(resultat.rejouer).toBe(true)
    expect(resultat.bilan.lotsEnEchec).toBe(2)
    expect(resultat.bilan.refuses).toBe(2)

    h.lots = []
    h.reponseLot = () => ({ ok: false, code: 'quota', statutHttp: 429, motif: 'daily_quota_exceeded' })
    resultat = await envoyer()
    expect(resultat.rejouer).toBe(false)
    expect(resultat.bilan.lotsEnEchec).toBe(2)
  })

  it('clé déjà employée aujourd’hui avec un autre texte : déjà traité, rien en double', async () => {
    h.reponseLot = () => ({ ok: false, code: 'rejeu_refuse', statutHttp: 409, motif: 'invalid_idempotent_request' })
    const { bilan, rejouer } = await envoyer()
    expect(bilan.dejaTraites).toBe(2)
    expect(bilan.lotsEnEchec).toBe(0)
    expect(rejouer).toBe(false)
  })

  it('table absente : rien n’est fait, sans rejeu', async () => {
    h.pannes.seguros_btp = { code: 'PGRST205', message: 'x' }
    const { bilan, rejouer } = await envoyer()
    expect(bilan.raison).toBe('table_absente')
    expect(rejouer).toBe(false)
    expect(h.lots).toHaveLength(0)
  })

  it('lecture des assurances en échec : exception (la route répond 500)', async () => {
    h.pannes.seguros_btp = { code: '57014', message: 'timeout' }
    await expect(envoyer()).rejects.toThrow('lecture des assurances : 57014')
  })

  it('lecture des viaturas en échec : la société est à rejouer', async () => {
    h.pannes.outillage_btp = { code: '57014', message: 'timeout' }
    const { rejouer, bilan } = await envoyer()
    expect(rejouer).toBe(true)
    expect(bilan.emails).toBe(1) // la société française, sans viatura citée, part quand même
  })

  it('liste coupée à la limite : signalée', async () => {
    h.tables.seguros_btp = Array.from({ length: LIGNES_RAPPEL_MAX + 5 }, (_, i) => seguro(`s${i}`, PT, '2026-12-12'))
    const { bilan } = await envoyer()
    expect(bilan.coupee).toBe(true)
    expect(bilan.seguros).toBe(LIGNES_RAPPEL_MAX)
  })
})

describe('GET /api/cron/rappels-seguros', () => {
  // La route lit l'heure réelle : elle est figée au matin des données (sans quoi le test changerait de résultat le
  // 07/12/2026).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MATIN)
  })
  afterEach(() => { vi.useRealTimers() })

  const appel = (autorisation?: string) => GET(new NextRequest('https://vitfix.io/api/cron/rappels-seguros', {
    headers: autorisation ? { authorization: autorisation } : {},
  }))

  beforeEach(() => { vi.stubEnv('CRON_SECRET', 'secret-de-test-assez-long') })

  it('401 sans le secret, ou avec un autre', async () => {
    expect((await appel()).status).toBe(401)
    expect((await appel('Bearer autre')).status).toBe(401)
    expect(h.lots).toHaveLength(0)
  })

  it('200 avec le bilan', async () => {
    const res = await appel('Bearer secret-de-test-assez-long')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ societes: 2, emails: 2 })
  })

  it('503 s’il faut rejouer, signalé à Sentry', async () => {
    h.reponseLot = () => ({ ok: false, code: 'limite', statutHttp: 429, motif: 'rate_limit_exceeded' })
    const res = await appel('Bearer secret-de-test-assez-long')
    expect(res.status).toBe(503)
    expect(journal.error).toHaveBeenCalledWith('[cron/rappels-seguros] passage incomplet', expect.anything(), expect.any(Error))
  })

  it('500 sans détail si la lecture de départ échoue', async () => {
    h.pannes.seguros_btp = { code: '57014', message: 'timeout' }
    const res = await appel('Bearer secret-de-test-assez-long')
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Erreur interne' })
  })
})
