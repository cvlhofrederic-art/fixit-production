// tests/api/vitfixsignal-cloture-lecture.test.ts
//
// Vitfix Signal — ce que les lectures rendent de la dernière clôture d'un signalement (décision du 07/12/2026) :
//   - tableau et signalements d'une copropriété : `cloture` = date de l'e-mail de clôture et commentaire adressé au
//     déclarant, ou raison SIMPLE de son absence (limite, adresse, échec) ; jamais le texte enregistré de l'erreur,
//     ni pour le super admin ni pour un gestionnaire ; champ absent tant qu'aucun e-mail de clôture n'a été demandé ;
//   - colonnes de la migration 20261207 absentes (42703) : relecture par select('*'), 200, champ absent, repli
//     journalisé une fois au nom de CETTE migration (et non de celles du 06/11/2026) ; absence retenue dix minutes
//     par isolat : les lectures suivantes ne nomment plus ces colonnes (une requête au lieu de deux), puis les
//     redemandent ; migration appliquée entre-temps : vue dès que la mémoire expire ;
//   - GET …/signalements/[id]/rattaches : en plus du nombre, la liste des rattachés ouverts dans la portée, de proche
//     en proche (chaque niveau du plus ancien au plus récent) — identifiant, prénom, nom, bâtiment, étage, lot, et
//     rien d'autre ;
//   - client (compterRattachesOuvertsQr) : forme validée ; réponse d'un serveur ancien (nombre seul) tolérée.
// Données fictives (tests/helpers/vitfixsignal-acces.ts).

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { baseQr } = await import('../helpers/vitfixsignal-base')
const { ADMIN_QR, contexteQr, reinitialiserSimulQr, requeteQr, simulQr } = await import('../helpers/vitfixsignal-routes')
const A = await import('../helpers/vitfixsignal-acces')
const { GET: TABLEAU } = await import('@/app/api/vitfixsignal/tableau/route')
const { GET: SIGNALEMENTS_COPRO } = await import('@/app/api/vitfixsignal/coproprietes/[id]/signalements/route')
const { GET: RATTACHES } = await import('@/app/api/vitfixsignal/signalements/[id]/rattaches/route')
const { MEMOIRE_MIGRATION_CLOTURE_ABSENTE_MS, reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const { compterRattachesOuvertsQr } = await import('@/lib/vitfixsignal/api')
const { ERREURS_EMAIL_CLOTURE_QR } = await import('@/lib/vitfixsignal/cloture')

const S = A.S1
const ERREUR_SERVICE = 'refus du service 550 pour [e-mail]'
const ligne = (id: string) => baseQr.table('signalements_qr').find((l) => l.id === id) as Record<string, unknown>

type SignalementLu = { id: string; cloture?: unknown } & Record<string, unknown>
const duTableau = async (id: string): Promise<SignalementLu> => {
  const res = await TABLEAU(requeteQr('/api/vitfixsignal/tableau'))
  expect(res.status).toBe(200)
  return ((await res.json()).tableau.signalements as SignalementLu[]).find((s) => s.id === id) as SignalementLu
}
const deLaCopropriete = async (id: string): Promise<SignalementLu> => {
  const res = await SIGNALEMENTS_COPRO(requeteQr(`/api/vitfixsignal/coproprietes/${A.C1}/signalements?statut=tous`), contexteQr(A.C1))
  expect(res.status).toBe(200)
  return ((await res.json()).signalements as SignalementLu[]).find((s) => s.id === id) as SignalementLu
}
const LECTURES: Array<[string, (id: string) => Promise<SignalementLu>]> = [['tableau', duTableau], ['signalements d’une copropriété', deLaCopropriete]]
const PROFILS = [['super admin', () => { simulQr.user = ADMIN_QR }], ['gestionnaire', () => { A.connecterQr(A.COMPTE_G1) }]] as const

beforeEach(() => {
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  baseQr.reinitialiser()
  A.poserJeuAccesQr()
  simulQr.user = ADMIN_QR
})

describe.each(PROFILS)('état de l’e-mail de clôture lu par le %s', (_profil, connecter) => {
  beforeEach(() => { connecter() })

  it.each(LECTURES)('%s : e-mail parti → sa date et le commentaire adressé au déclarant', async (_nom, lire) => {
    Object.assign(ligne(S), {
      statut: 'terminee', cloture_le: '2026-12-07T09:00:00+00:00', cloture_commentaire: 'Réparé ce matin.',
      cloture_email_envoye_le: '2026-12-07T09:00:02+00:00', cloture_email_erreur: null,
    })
    expect((await lire(S)).cloture).toEqual({ emailEnvoyeLe: '2026-12-07T09:00:02+00:00', emailNonEnvoye: null, commentaire: 'Réparé ce matin.' })
  })

  it.each(LECTURES)('%s : e-mail parti sans commentaire → commentaire null', async (_nom, lire) => {
    Object.assign(ligne(S), { statut: 'annulee', cloture_le: '2026-12-07T09:00:00+00:00', cloture_email_envoye_le: '2026-12-07T09:00:02+00:00' })
    expect((await lire(S)).cloture).toEqual({ emailEnvoyeLe: '2026-12-07T09:00:02+00:00', emailNonEnvoye: null, commentaire: null })
  })

  it.each([
    [ERREURS_EMAIL_CLOTURE_QR.limite, 'limite'],
    [ERREURS_EMAIL_CLOTURE_QR.adresse, 'adresse'],
    [ERREURS_EMAIL_CLOTURE_QR.copropriete, 'echec'],
    [ERREURS_EMAIL_CLOTURE_QR.interne, 'echec'],
    [ERREUR_SERVICE, 'echec'],
  ])('e-mail non parti (« %s ») → raison simple « %s », jamais le texte enregistré', async (erreur, raison) => {
    Object.assign(ligne(S), { statut: 'terminee', cloture_le: '2026-12-07T09:00:00+00:00', cloture_email_erreur: erreur })
    for (const [, lire] of LECTURES) {
      const lu = await lire(S)
      expect(lu.cloture).toEqual({ emailEnvoyeLe: null, emailNonEnvoye: raison, commentaire: null })
      expect(JSON.stringify(lu)).not.toContain(erreur)
    }
  })

  it.each(LECTURES)('%s : clôture sans e-mail demandé, ou signalement jamais clôturé → champ absent', async (_nom, lire) => {
    expect('cloture' in (await lire(S))).toBe(false)
    Object.assign(ligne(S), { statut: 'terminee', cloture_le: '2026-12-07T09:00:00+00:00', cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null })
    expect('cloture' in (await lire(S))).toBe(false)
  })

  it.each(LECTURES)('%s : commentaire effacé par la purge des 12 mois → la date de l’e-mail reste, commentaire null', async (_nom, lire) => {
    Object.assign(ligne(S), { statut: 'terminee', cloture_le: '2025-11-01T09:00:00+00:00', cloture_commentaire: null, cloture_email_envoye_le: '2025-11-01T09:00:02+00:00' })
    expect((await lire(S)).cloture).toEqual({ emailEnvoyeLe: '2025-11-01T09:00:02+00:00', emailNonEnvoye: null, commentaire: null })
  })

  it.each(LECTURES)('%s : colonnes de la migration 20261207 absentes (42703) → relu par select(*), 200, champ absent, repli journalisé une fois', async (_nom, lire) => {
    baseQr.etat.colonnesAbsentes = { signalements_qr: ['cloture_le', 'cloture_commentaire', 'cloture_email_envoye_le', 'cloture_email_erreur'] }
    const lu = await lire(S)
    expect(lu).toMatchObject({ id: S, prenom: 'Prénom', statut: 'en_attente' })
    expect('cloture' in lu).toBe(false)
    const lectures = baseQr.etat.lectures.filter((l) => l.table === 'signalements_qr').map((l) => l.colonnes)
    expect(lectures.at(-1)).toBe('*')
    await lire(S)
    const replis = simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('repli'))
    expect(replis.filter((m) => m.includes('07/12/2026'))).toHaveLength(1)
    expect(replis.filter((m) => m.includes('06/11/2026'))).toEqual([])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  it.each(LECTURES)('%s : absence retenue dix minutes — une seule requête, sans les colonnes de clôture ; puis elles sont redemandées, et la migration arrivée entre-temps est vue', async (_nom, lire) => {
    baseQr.etat.colonnesAbsentes = { signalements_qr: ['cloture_le', 'cloture_commentaire', 'cloture_email_envoye_le', 'cloture_email_erreur'] }
    // Colonnes demandées à chaque SELECT sur signalements_qr, refusés compris (etat.lectures ne garde que les aboutis).
    const demandes: string[] = []
    const from = baseQr.client.from
    const espion = vi.spyOn(baseQr.client, 'from').mockImplementation((table: string, rappel?: () => void) => {
      const q = from(table, rappel)
      if (table !== 'signalements_qr') return q
      const select = q.select as (colonnes?: string) => unknown
      q.select = (colonnes?: string) => { demandes.push(colonnes ?? '*'); return select(colonnes) }
      return q
    })
    const depart = Date.now()
    let decalage = 0
    const temps = vi.spyOn(Date, 'now').mockImplementation(() => depart + decalage)
    try {
      await lire(S)
      expect(demandes).toHaveLength(2)
      expect(demandes[0]).toContain('cloture_email_envoye_le')
      expect(demandes[1]).toBe('*')
      // Pendant dix minutes : la lecture réussit du premier coup, sans nommer ces colonnes.
      demandes.length = 0
      decalage = 9 * 60 * 1000
      const lu = await lire(S)
      expect(lu).toMatchObject({ id: S, prenom: 'Prénom', statut: 'en_attente' })
      expect('cloture' in lu).toBe(false)
      expect(demandes).toHaveLength(1)
      expect(demandes[0]).not.toContain('cloture_')
      expect(demandes[0]).toContain('statut')
      // La migration est appliquée pendant ce temps : rien de faux n'est rendu, le champ reste absent…
      baseQr.etat.colonnesAbsentes = {}
      Object.assign(ligne(S), { statut: 'terminee', cloture_le: '2026-12-07T09:00:00+00:00', cloture_email_envoye_le: '2026-12-07T09:00:02+00:00' })
      expect('cloture' in (await lire(S))).toBe(false)
      // … et dès que la mémoire expire, les colonnes sont redemandées : l'état de l'e-mail apparaît.
      demandes.length = 0
      decalage = MEMOIRE_MIGRATION_CLOTURE_ABSENTE_MS + 1
      expect((await lire(S)).cloture).toEqual({ emailEnvoyeLe: '2026-12-07T09:00:02+00:00', emailNonEnvoye: null, commentaire: null })
      expect(demandes).toHaveLength(1)
      expect(demandes[0]).toContain('cloture_email_envoye_le')
    } finally {
      espion.mockRestore()
      temps.mockRestore()
    }
  })
})

describe('GET rattaches : la liste des rattachés encore ouverts, dans la portée', () => {
  const R1 = '6a000000-0000-4000-8000-000000000011'
  const R2 = '6a000000-0000-4000-8000-000000000012'
  const R_CLOS = '6a000000-0000-4000-8000-000000000013'
  const R_AILLEURS = '6a000000-0000-4000-8000-000000000014'
  const lireRattaches = (id: string) => RATTACHES(requeteQr(`/api/vitfixsignal/signalements/${id}/rattaches`), contexteQr(id))

  beforeEach(() => {
    baseQr.table('signalements_qr').push(
      // Posés dans le désordre : rattachés directs d'abord (du plus ancien au plus récent), puis ceux du niveau suivant.
      A.ligneSignalementQr(R2, A.C1, 22, { signalement_lie_id: R1, prenom: 'Second', nom: 'Voisin', batiment: '', etage: '', num_lot: '3', email: 'second@exemple.test', statut: 'acceptee' }),
      A.ligneSignalementQr(R1, A.C1, 21, { signalement_lie_id: S, prenom: 'Premier', nom: 'Voisin', batiment: 'B', etage: '4', num_lot: '12', email: 'premier@exemple.test', telephone: '0611111111', description: 'Même fuite, côté cuisine' }),
      A.ligneSignalementQr(R_CLOS, A.C1, 23, { signalement_lie_id: S, prenom: 'Ancien', statut: 'terminee' }),
      A.ligneSignalementQr(R_AILLEURS, A.C3, 24, { signalement_lie_id: S, prenom: 'Ailleurs', nom: 'Hors Portée' }),
    )
  })

  it('super admin : nombre et liste ; six champs par rattaché, et aucun autre', async () => {
    const res = await lireRattaches(S)
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(Object.keys(corps).sort((a, b) => a.localeCompare(b))).toEqual(['ouverts', 'rattaches'])
    expect(corps.ouverts).toBe(3)
    expect(corps.rattaches).toEqual([
      { id: R1, prenom: 'Premier', nom: 'Voisin', batiment: 'B', etage: '4', numLot: '12' },
      { id: R_AILLEURS, prenom: 'Ailleurs', nom: 'Hors Portée', batiment: 'A', etage: '1', numLot: '7' },
      { id: R2, prenom: 'Second', nom: 'Voisin', batiment: '', etage: '', numLot: '3' },
    ])
    // Ni e-mail, ni téléphone, ni description, ni copropriété, ni statut.
    const texte = JSON.stringify(corps)
    for (const interdit of ['exemple.test', '0611111111', '0600000000', 'fuite', 'Fuite', A.C1, A.C3, 'en_attente', 'acceptee', 'Ancien']) expect(texte, interdit).not.toContain(interdit)
  })

  it('gestionnaire : seulement les rattachés de sa portée ; rien de celui d’une autre copropriété', async () => {
    A.connecterQr(A.COMPTE_G1)
    const corps = await (await lireRattaches(S)).json()
    expect(corps.ouverts).toBe(2)
    expect(corps.rattaches.map((r: { id: string }) => r.id)).toEqual([R1, R2])
    expect(JSON.stringify(corps)).not.toMatch(/Ailleurs|Hors Portée/)
  })

  it('aucun rattaché ouvert : nombre 0 et liste vide', async () => {
    expect(await (await lireRattaches(R2)).json()).toEqual({ ouverts: 0, rattaches: [] })
  })

  it('colonne « batiment » absente de la base : lecture par select(*), champ vide, la liste reste rendue', async () => {
    baseQr.etat.colonnesAbsentes = { signalements_qr: ['batiment'] }
    for (const l of baseQr.table('signalements_qr')) delete l.batiment
    const corps = await (await lireRattaches(S)).json()
    expect(corps.ouverts).toBe(3)
    expect(corps.rattaches[0]).toEqual({ id: R1, prenom: 'Premier', nom: 'Voisin', batiment: '', etage: '4', numLot: '12' })
  })

  it('colonne signalement_lie_id absente (migration du 06/11/2026) : aucun rattaché, 200', async () => {
    // Schéma d'avant le 06/11/2026 : toute requête qui nomme la colonne (ici le filtre) reçoit 42703.
    baseQr.etat.colonnesConnues.signalements_qr = Object.keys(ligne(S)).filter((c) => c !== 'signalement_lie_id')
    const res = await lireRattaches(S)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ouverts: 0, rattaches: [] })
  })
})

describe('client : compterRattachesOuvertsQr', () => {
  const R = '6a000000-0000-4000-8000-000000000011'
  const rattache = { id: R, prenom: 'Premier', nom: 'Voisin', batiment: 'B', etage: '4', numLot: '12' }
  const appeler = (corps: unknown) => compterRattachesOuvertsQr(S, null, (async () => Response.json(corps)) as unknown as typeof fetch)

  it('nombre et liste rendus par le serveur ; tout champ en trop est écarté', async () => {
    const r = await appeler({ ouverts: 1, rattaches: [{ ...rattache, email: 'premier@exemple.test', telephone: '0611111111' }] })
    expect(r).toEqual({ ok: true, ouverts: 1, rattaches: [rattache] })
  })

  it('serveur ancien (nombre seul) : le nombre est gardé, la liste est « non lue » (null), jamais vide par invention', async () => {
    expect(await appeler({ ouverts: 2 })).toEqual({ ok: true, ouverts: 2, rattaches: null })
    expect(await appeler({ ouverts: 0 })).toEqual({ ok: true, ouverts: 0, rattaches: null })
  })

  it.each([
    ['pas une liste', { ouverts: 1, rattaches: 'un' }],
    ['élément sans identifiant', { ouverts: 1, rattaches: [{ ...rattache, id: 7 }] }],
    ['identifiant mal formé', { ouverts: 1, rattaches: [{ ...rattache, id: 'pas-un-uuid' }] }],
    ['champ qui n’est pas un texte', { ouverts: 1, rattaches: [{ ...rattache, nom: null }] }],
    ['élément qui n’est pas un objet', { ouverts: 1, rattaches: ['Premier Voisin'] }],
    ['liste et nombre en désaccord', { ouverts: 2, rattaches: [rattache] }],
  ])('liste inattendue (%s) : le nombre est gardé, la liste est « non lue »', async (_cas, corps) => {
    expect(await appeler(corps)).toEqual({ ok: true, ouverts: corps.ouverts, rattaches: null })
  })

  it('nombre absent ou mal formé : échec, même avec une liste', async () => {
    expect(await appeler({ rattaches: [rattache] })).toEqual({ ok: false, code: 'serveur' })
    expect(await appeler({ ouverts: -1, rattaches: [] })).toEqual({ ok: false, code: 'serveur' })
  })
})
