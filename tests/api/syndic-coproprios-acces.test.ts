// @vitest-environment node
// tests/api/syndic-coproprios-acces.test.ts
//
// Accès d'un résident à son espace, de bout en bout, sur les vraies routes :
//   - POST /api/syndic/coproprios/[id]/acces : le syndic invite l'occupant d'un lot ; l'e-mail Vitfix part, et rien d'autre
//     ne change (ni compte, ni rôle, ni « Accès activé ») ;
//   - GET et POST /api/coproprietaire/invitation : le résident suit le lien reçu, choisit son mot de passe (ou tape celui
//     du compte qu'il a déjà), et c'est alors seulement que son accès est ouvert : son espace trouve son lot
//     (resoudreCoproprietaire, lib/coproprietaire/acces.ts, non simulé).
// Le lien suivi par les tests est celui de l'e-mail capté. Simulés : le jeton du syndic, l'envoi de l'e-mail, la base et les
// comptes (en mémoire, vraiment modifiés), la connexion d'un compte (tests/lib/equipe-session-invite.test.ts).
// Jusqu'au 23/12/2026 : inviteUserByEmail de Supabase, dont le lien ne menait nulle part, et accès ouvert dès le clic.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { SupabaseClient, User } from '@supabase/supabase-js'

type Ligne = Record<string, unknown>

const h = vi.hoisted(() => {
  const etat = {
    user: null as null | Ligne,
    fiches: [] as Ligne[],
    cabinets: [] as Ligne[],
    comptes: [] as Array<{ id: string; email: string; motDePasse: string; confirme: boolean; app_metadata: Ligne; user_metadata: Ligne }>,
    /** Erreur forcée : 'fiche.select', 'fiche.update', 'cabinet.select', 'listUsers', 'createUser', 'updateUserById', 'connexion'. */
    erreurs: {} as Record<string, { code?: string; message: string }>,
    emails: [] as Array<{ to: string; subject: string; html: string }>,
    emailPart: true,
  }
  const from = (table: string) => {
    const filtres: Array<(l: Ligne) => boolean> = []
    let valeurs: Ligne | null = null
    const lignes = () => (table === 'syndic_cabinets' ? etat.cabinets : etat.fiches).filter((l) => filtres.every((f) => f(l)))
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'limit']) q[m] = () => q
    q.eq = (c: string, v: unknown) => { filtres.push((l) => l[c] === v); return q }
    q.or = (conditions: string) => {
      const egalites = conditions.split(',').map((c) => c.split('.eq.'))
      filtres.push((l) => egalites.some(([c, v]) => l[c] === v))
      return q
    }
    q.ilike = (c: string, motif: string) => { filtres.push((l) => String(l[c]).toLowerCase() === motif); return q }
    q.update = (v: Ligne) => { valeurs = v; return q }
    // Copie de la ligne, comme en base : une écriture qui suit ne change pas ce qui a été lu.
    q.maybeSingle = async () => {
      const error = etat.erreurs['fiche.select'] ?? null
      const ligne = lignes()[0]
      return { data: error || !ligne ? null : { ...ligne }, error }
    }
    q.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => {
      const error = etat.erreurs[valeurs ? 'fiche.update' : table === 'syndic_cabinets' ? 'cabinet.select' : ''] ?? null
      if (valeurs && !error) for (const l of lignes()) Object.assign(l, valeurs)
      return Promise.resolve({ data: valeurs || error ? null : lignes(), error }).then(ok, ko)
    }
    return q
  }
  const compte = (id: string) => etat.comptes.find((c) => c.id === id)
  const admin = {
    listUsers: async ({ page }: { page: number }) => etat.erreurs.listUsers
      ? { data: null, error: etat.erreurs.listUsers }
      : { data: { users: page === 1 ? etat.comptes : [] }, error: null },
    getUserById: async (id: string) => {
      const c = compte(id)
      return { data: { user: c ? { ...c, email_confirmed_at: c.confirme ? '2026-12-01T10:00:00Z' : undefined } : null }, error: null }
    },
    createUser: async (c: { email: string; password: string; email_confirm: boolean; app_metadata: Ligne; user_metadata: Ligne }) => {
      if (etat.erreurs.createUser) return { data: { user: null }, error: etat.erreurs.createUser }
      const user = { id: `compte-${etat.comptes.length + 1}`, email: c.email, motDePasse: c.password, confirme: c.email_confirm, app_metadata: c.app_metadata, user_metadata: c.user_metadata }
      etat.comptes.push(user)
      return { data: { user }, error: null }
    },
    updateUserById: async (id: string, { password, email_confirm, user_metadata, ...attributs }: Ligne) => {
      if (etat.erreurs.updateUserById) return { data: null, error: etat.erreurs.updateUserById }
      const c = compte(id) ?? { user_metadata: {} }
      // Comme Supabase Auth : user_metadata s'ajoute à l'existant, et une clé mise à null en est retirée.
      const cles = Object.entries({ ...c.user_metadata, ...user_metadata as Ligne }).filter(([, v]) => v !== null)
      Object.assign(c, attributs, { user_metadata: Object.fromEntries(cles) }, password ? { motDePasse: password } : {}, email_confirm ? { confirme: true } : {})
      return { data: { user: c }, error: null }
    },
  }
  return { etat, from, admin, limite: vi.fn(async (_cle: string) => true) }
})

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: h.limite,
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth-helpers')>()),
  getAuthUser: vi.fn(async () => h.etat.user),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: h.from, auth: { admin: h.admin } } }))
vi.mock('@/lib/email', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email')>()),
  sendEmail: vi.fn(async (e: { to: string; subject: string; html: string }) => {
    if (!h.etat.emailPart) return { success: false, error: 'panne' }
    h.etat.emails.push(e)
    return { success: true }
  }),
}))
vi.mock('@/lib/equipe/session-invite', () => {
  const connecter = (email: string, mdp: string) => h.etat.comptes.find((c) => c.email === email && c.motDePasse === mdp)
  return {
    verifierMotDePasseDuCompte: async (email: string, mdp: string) => {
      if (h.etat.erreurs.connexion) return 'erreur'
      return connecter(email, mdp) ? 'valide' : 'refuse'
    },
    ouvrirSessionInvite: async (email: string, mdp: string) => connecter(email, mdp)
      ? { access_token: 'jeton-acces', refresh_token: 'jeton-renouvellement', expires_in: 3600 }
      : null,
  }
})

const { POST: inviter } = await import('@/app/api/syndic/coproprios/[id]/acces/route')
const { GET: lire, POST: accepter } = await import('@/app/api/coproprietaire/invitation/route')
const { resoudreCoproprietaire } = await import('@/lib/coproprietaire/acces')
const { logger } = await import('@/lib/logger')

const CABINET = '389c1c99-49f3-41d9-8bb3-e19ecbfb3dd4'
const FICHE = '0b6d2c1e-5f1a-4b7e-9c3d-2a1b3c4d5e6f'
const SOPHIE = 'sophie.martin@example.fr'
const MOT_DE_PASSE = 'Mimosa2027'

const ficheDuLot = (): Ligne => ({
  id: FICHE, cabinet_id: CABINET, immeuble: 'Résidence Le Prado',
  nom_proprietaire: 'Martin', prenom_proprietaire: 'Sophie', email_proprietaire: 'Sophie.Martin@Example.fr',
  nom_locataire: 'Dubois', prenom_locataire: 'Claire', email_locataire: 'claire.dubois@example.fr',
  acces_portail: false, acces_portail_locataire: false,
  invitation_portail_expire_le: null, invitation_portail_locataire_expire_le: null,
})

/** Compte déjà ouvert à l'adresse de la propriétaire (rôle absent : connexion avec Google, par exemple). */
const ancienCompte = (app_metadata: Ligne = {}, modifs: { confirme?: boolean; user_metadata?: Ligne } = {}) =>
  ({ id: 'compte-ancien', email: SOPHIE, motDePasse: 'ancien', confirme: true, app_metadata, user_metadata: {}, ...modifs })

async function envoyerInvitation(corps: unknown = { occupant: 'proprietaire', langue: 'fr' }, id = FICHE) {
  const requete = new NextRequest(`https://vitfix.io/api/syndic/coproprios/${id}/acces`, { method: 'POST', body: JSON.stringify(corps) })
  const res = await inviter(requete, { params: Promise.resolve({ id }) })
  return { statut: res.status, corps: await res.json() as Ligne }
}

/** Adresse du bouton du dernier e-mail parti. */
const lienRecu = () => /href="([^"]+\/coproprietaire\/invitation\/[^"]+)"/.exec(h.etat.emails.at(-1)?.html ?? '')?.[1] ?? ''
const jetonRecu = () => new URL(lienRecu()).searchParams.get('token') ?? ''

async function ouvrirLien(token = jetonRecu()) {
  const res = await lire(new NextRequest(`https://vitfix.io/api/coproprietaire/invitation?token=${encodeURIComponent(token)}`))
  return { statut: res.status, corps: await res.json() as Ligne }
}

async function choisirMotDePasse(password = MOT_DE_PASSE, token = jetonRecu()) {
  const res = await accepter(new NextRequest('https://vitfix.io/api/coproprietaire/invitation', { method: 'POST', body: JSON.stringify({ token, password }) }))
  return { statut: res.status, corps: await res.json() as Ligne }
}

/** Lot que cette personne trouve dans son espace une fois connectée, ou le refus de l'espace. */
async function lotDe(email: string) {
  const { data } = await h.admin.getUserById(h.etat.comptes.find((c) => c.email === email)?.id ?? '')
  const espace = await resoudreCoproprietaire(data.user as unknown as User, { from: h.from } as unknown as SupabaseClient)
  return espace.ok ? espace.acces.fiche.id : espace.code
}

const fiche = () => h.etat.fiches[0]

beforeEach(() => {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'cle-de-test')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
  Object.assign(h.etat, {
    user: { id: CABINET, email: 'syndic@exemple.fr', app_metadata: { role: 'syndic' } },
    fiches: [ficheDuLot()], comptes: [], erreurs: {}, emails: [], emailPart: true,
    cabinets: [{ id: 'c-1', user_id: 'autre-cabinet', nom: 'Cabinet Voisin' }, { id: 'c-2', user_id: CABINET, nom: 'Cabinet Durand' }],
  })
  h.limite.mockReset().mockResolvedValue(true)
})

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

describe('le syndic invite', () => {
  it('l’e-mail part au nom du cabinet, avec le lien ; ni compte, ni rôle, ni accès avant que le résident n’entre', async () => {
    expect(await envoyerInvitation()).toEqual({ statut: 200, corps: { ok: true, email: SOPHIE } })
    expect(h.etat.emails).toHaveLength(1)
    expect(h.etat.emails[0]).toMatchObject({ to: SOPHIE, subject: 'Cabinet Durand vous donne accès à votre espace en ligne' })
    expect(lienRecu()).toMatch(/^https:\/\/vitfix\.io\/fr\/coproprietaire\/invitation\/\?token=/)
    // Rien de personnel dans l'adresse.
    expect(decodeURIComponent(lienRecu()).toLowerCase()).not.toMatch(/sophie|martin|@/)
    expect(h.etat.comptes).toHaveLength(0)
    expect(fiche().acces_portail).toBe(false)
    // « Invitation envoyée » : 7 jours, à quelques secondes près.
    const reste = Date.parse(String(fiche().invitation_portail_expire_le)) - Date.now()
    expect(reste).toBeGreaterThan(7 * 86_400_000 - 10_000)
    expect(reste).toBeLessThanOrEqual(7 * 86_400_000)
  })

  it('écran en portugais : e-mail et page en portugais', async () => {
    await envoyerInvitation({ occupant: 'proprietaire', langue: 'pt' })
    expect(h.etat.emails[0].subject).toBe('Cabinet Durand dá-lhe acesso ao seu espaço online')
    expect(lienRecu()).toMatch(/^https:\/\/vitfix\.io\/pt\/coproprietaire\/invitation\//)
  })

  it('cabinet sans fiche, ou illisible (journalisé) : le nom de son compte ; sans aucun nom : « Votre syndic »', async () => {
    h.etat.erreurs['cabinet.select'] = { message: 'timeout' }
    h.etat.comptes = [{ ...ancienCompte(), id: CABINET, email: 'syndic@exemple.fr', user_metadata: { company_name: 'Syndic Test' } }]
    await envoyerInvitation()
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('nom du cabinet illisible'), { message: 'timeout' })
    h.etat.erreurs = {}
    h.etat.cabinets = []
    h.etat.comptes = []
    await envoyerInvitation()
    expect(h.etat.emails.map((e) => e.subject)).toEqual([
      'Syndic Test vous donne accès à votre espace en ligne', 'Votre syndic vous donne accès à votre espace en ligne',
    ])
  })

  it('e-mail qui ne part pas : l’échec est dit et la fiche revient à son état d’avant', async () => {
    h.etat.emailPart = false
    expect(await envoyerInvitation()).toEqual({ statut: 502, corps: { error: 'email_non_envoye' } })
    expect(fiche().invitation_portail_expire_le).toBeNull()
    // Une première invitation encore en attente le reste si le renvoi échoue.
    fiche().invitation_portail_expire_le = '2027-01-01T00:00:00.000Z'
    await envoyerInvitation()
    expect(fiche().invitation_portail_expire_le).toBe('2027-01-01T00:00:00.000Z')
  })

  it('invitation impossible à noter : aucun e-mail (son lien serait refusé)', async () => {
    h.etat.erreurs['fiche.update'] = { message: 'timeout' }
    expect((await envoyerInvitation()).statut).toBe(500)
    expect(h.etat.emails).toHaveLength(0)
  })

  it('sans e-mail, e-mail mal écrit, accès déjà ouvert, compte d’un autre espace, comptes illisibles : refus, aucun e-mail', async () => {
    fiche().email_proprietaire = '  '
    expect(await envoyerInvitation()).toEqual({ statut: 400, corps: { error: 'email_manquant' } })
    for (const adresse of ['sophie.martin', 'sophie.martin@example', 'sophie martin@example.fr']) {
      fiche().email_proprietaire = adresse
      expect(await envoyerInvitation(), adresse).toEqual({ statut: 400, corps: { error: 'email_invalide' } })
    }
    h.etat.fiches = [{ ...ficheDuLot(), acces_portail: true }]
    expect(await envoyerInvitation()).toEqual({ statut: 409, corps: { error: 'deja_actif' } })
    h.etat.fiches = [ficheDuLot()]
    h.etat.comptes = [ancienCompte({ role: 'syndic' })]
    // Le rôle du compte n'est pas dit au syndic.
    expect(await envoyerInvitation()).toEqual({ statut: 409, corps: { error: 'compte_autre_role' } })
    h.etat.erreurs.listUsers = { message: 'panne' }
    expect((await envoyerInvitation()).statut).toBe(500)
    expect(h.etat.emails).toHaveLength(0)
    expect(fiche()).toEqual(ficheDuLot())
  })

  it('locataire sans colonne d’accès (migration 20261017 non appliquée) : 409 migration_requise', async () => {
    delete fiche().acces_portail_locataire
    expect(await envoyerInvitation({ occupant: 'locataire', langue: 'fr' })).toEqual({ statut: 409, corps: { error: 'migration_requise' } })
  })

  it('réservé au syndic du cabinet : 401, 403, 404 ; demande mal formée : 400', async () => {
    expect((await envoyerInvitation({ occupant: 'voisin', langue: 'fr' })).statut).toBe(400)
    expect((await envoyerInvitation({ occupant: 'proprietaire' })).statut).toBe(400)
    expect((await envoyerInvitation(undefined, 'pas-un-uuid')).statut).toBe(400)
    fiche().cabinet_id = 'autre-cabinet'
    expect((await envoyerInvitation()).statut).toBe(404)
    h.etat.user = { id: 'id-artisan', app_metadata: { role: 'artisan' } }
    expect((await envoyerInvitation()).statut).toBe(403)
    h.etat.user = null
    expect((await envoyerInvitation()).statut).toBe(401)
    expect(h.etat.emails).toHaveLength(0)
  })

  it('fiche illisible : 500', async () => {
    h.etat.erreurs['fiche.select'] = { message: 'timeout' }
    expect((await envoyerInvitation()).statut).toBe(500)
  })
})

describe('le résident ouvre son espace', () => {
  it('sans compte : il choisit son mot de passe, l’accès s’ouvre, il repart avec sa session', async () => {
    await envoyerInvitation()
    expect(await ouvrirLien()).toEqual({
      statut: 200,
      corps: { email: 'so***@example.fr', nom: 'Sophie Martin', cabinet: 'Cabinet Durand', immeuble: 'Résidence Le Prado', compteExistant: false },
    })
    expect(fiche().acces_portail).toBe(false)

    expect(await choisirMotDePasse()).toEqual({
      statut: 200,
      corps: { ok: true, session: { access_token: 'jeton-acces', refresh_token: 'jeton-renouvellement', expires_in: 3600 } },
    })
    expect(h.etat.comptes).toEqual([{
      id: 'compte-1', email: SOPHIE, motDePasse: MOT_DE_PASSE, confirme: true, app_metadata: { role: 'coproprio' }, user_metadata: { full_name: 'Sophie Martin' },
    }])
    expect(fiche()).toMatchObject({ acces_portail: true, acces_portail_locataire: false, invitation_portail_expire_le: null })
    expect(await lotDe(SOPHIE)).toBe(FICHE)
  })

  it('locataire : rôle locataire et son propre accès, jamais celui du propriétaire', async () => {
    await envoyerInvitation({ occupant: 'locataire', langue: 'fr' })
    expect(h.etat.emails[0].to).toBe('claire.dubois@example.fr')
    expect((await choisirMotDePasse()).statut).toBe(200)
    expect(h.etat.comptes[0]).toMatchObject({ email: 'claire.dubois@example.fr', app_metadata: { role: 'locataire' } })
    expect(fiche()).toMatchObject({ acces_portail: false, acces_portail_locataire: true })
    expect(await lotDe('claire.dubois@example.fr')).toBe(FICHE)
  })

  it('compte existant : son mot de passe est exigé et gardé, le rôle s’ajoute au reste', async () => {
    h.etat.comptes = [ancienCompte({ provider: 'email' })]
    await envoyerInvitation()
    expect((await ouvrirLien()).corps.compteExistant).toBe(true)

    expect(await choisirMotDePasse('Mauvais1')).toEqual({ statut: 401, corps: { error: 'mot_de_passe_incorrect' } })
    expect(h.etat.comptes).toEqual([ancienCompte({ provider: 'email' })])
    expect(fiche().acces_portail).toBe(false)

    expect((await choisirMotDePasse('ancien')).statut).toBe(200)
    expect(h.etat.comptes).toEqual([ancienCompte({ provider: 'email', role: 'coproprio' })])
    expect(await lotDe(SOPHIE)).toBe(FICHE)
  })

  it('propriétaire invité comme locataire d’un autre lot : il reste propriétaire', async () => {
    fiche().email_locataire = SOPHIE
    h.etat.comptes = [ancienCompte({ role: 'coproprio' })]
    await envoyerInvitation({ occupant: 'locataire', langue: 'fr' })
    expect((await choisirMotDePasse('ancien')).statut).toBe(200)
    expect(h.etat.comptes[0].app_metadata).toEqual({ role: 'coproprio' })
  })

  it('mot de passe trop faible, ou refusé par Supabase : 400, aucun accès', async () => {
    await envoyerInvitation()
    expect(await choisirMotDePasse('mimosa')).toEqual({ statut: 400, corps: { error: 'mot_de_passe_refuse' } })
    h.etat.erreurs.createUser = { code: 'weak_password', message: 'Password is known to be weak' }
    expect(await choisirMotDePasse()).toEqual({ statut: 400, corps: { error: 'mot_de_passe_refuse' } })
    expect(h.etat.comptes).toHaveLength(0)
    expect(fiche().acces_portail).toBe(false)
  })

  it.each([
    ['sans rôle', {}],
    ['laissé par l’ancienne invitation de Supabase', { provider: 'email', role: 'coproprio' }],
    ['client', { role: 'client' }],
  ])('compte jamais confirmé (%s) : personne ne l’a prouvé, le résident choisit son mot de passe', async (_cas, app_metadata) => {
    h.etat.comptes = [ancienCompte(app_metadata, { confirme: false, user_metadata: { full_name: 'Un Inconnu', phone: '00' } })]
    await envoyerInvitation()
    expect((await ouvrirLien()).corps.compteExistant).toBe(false)
    expect(await choisirMotDePasse('ancien')).toEqual({ statut: 400, corps: { error: 'mot_de_passe_refuse' } })
    expect(fiche().acces_portail).toBe(false)

    expect((await choisirMotDePasse()).statut).toBe(200)
    // Rien de ce qu'un autre a pu y écrire ne reste.
    expect(h.etat.comptes).toEqual([
      { ...ancienCompte({ ...app_metadata, role: 'coproprio' }, { user_metadata: { full_name: 'Sophie Martin' } }), motDePasse: MOT_DE_PASSE },
    ])
    expect(await lotDe(SOPHIE)).toBe(FICHE)
  })

  it('panne en chemin : l’échec est dit, et le même mot de passe suffit au second essai', async () => {
    await envoyerInvitation()
    h.etat.erreurs['fiche.update'] = { message: 'timeout' }
    expect(await choisirMotDePasse()).toEqual({ statut: 500, corps: { error: 'erreur' } })
    expect(fiche().acces_portail).toBe(false)
    h.etat.erreurs = {}
    expect((await choisirMotDePasse()).statut).toBe(200)
    expect(h.etat.comptes).toHaveLength(1)
    expect(fiche().acces_portail).toBe(true)
  })

  it('mot de passe invérifiable, rôle impossible à poser, comptes illisibles : aucun accès ouvert', async () => {
    h.etat.comptes = [ancienCompte()]
    await envoyerInvitation()
    h.etat.erreurs.connexion = { message: 'panne' }
    expect((await choisirMotDePasse('ancien')).statut).toBe(503)
    expect(h.etat.comptes).toEqual([ancienCompte()])
    h.etat.erreurs = {}
    h.etat.erreurs.updateUserById = { message: 'panne' }
    expect((await choisirMotDePasse('ancien')).statut).toBe(500)
    h.etat.erreurs = { listUsers: { message: 'panne' } }
    expect((await ouvrirLien()).statut).toBe(503)
    expect((await choisirMotDePasse('ancien')).statut).toBe(503)
    expect(fiche().acces_portail).toBe(false)
  })

  it.each([
    ['client', () => ancienCompte({ role: 'client' })],
    ['artisan jamais confirmé', () => ancienCompte({ role: 'artisan' }, { confirme: false })],
    // Cas réel des artisans inscrits sans session : leur rôle n'est que là, et le tableau de bord les reçoit (middleware.ts).
    ['artisan dont le rôle n’est que dans user_metadata', () => ancienCompte({}, { user_metadata: { role: 'artisan' } })],
  ])('compte d’un autre espace (%s) : jamais invité ni converti, même ouvert depuis l’envoi', async (_cas, autreEspace) => {
    await envoyerInvitation()
    h.etat.comptes = [autreEspace()]
    expect(await envoyerInvitation()).toEqual({ statut: 409, corps: { error: 'compte_autre_role' } })
    expect(await ouvrirLien()).toEqual({ statut: 409, corps: { error: 'autre_espace' } })
    expect(await choisirMotDePasse()).toEqual({ statut: 409, corps: { error: 'autre_espace' } })
    expect(h.etat.comptes).toEqual([autreEspace()])
    expect(fiche().acces_portail).toBe(false)
  })

  it('essais de mot de passe bornés par invitation et par compte, avec ceux de la connexion', async () => {
    await envoyerInvitation()
    await choisirMotDePasse('mimosa')
    expect(h.limite.mock.calls.map(([cle]) => cle)).toEqual(expect.arrayContaining([
      'resident_invite_post_127.0.0.1', `resident_invite_essais_${FICHE}`, `login_email_${SOPHIE}`,
    ]))
    h.limite.mockImplementation(async (cle) => !cle.startsWith('login_email_'))
    expect((await choisirMotDePasse()).statut).toBe(429)
    expect(h.etat.comptes).toHaveLength(0)
  })
})

describe('un lien ne vaut que pour ce qu’il désigne', () => {
  const INVALIDE = { statut: 404, corps: { error: 'invalide' } }

  it('mal formé ou modifié (occupant, durée, signature, autre lot) : 404, rien ne s’ouvre', async () => {
    // Les deux occupants invités à la même adresse : seule la signature distingue leurs liens.
    fiche().email_locataire = SOPHIE
    await envoyerInvitation({ occupant: 'locataire', langue: 'fr' })
    await envoyerInvitation()
    const jeton = jetonRecu()
    const [id, , fin, signature] = jeton.split('.')
    const AUTRE_LOT = '11111111-2222-4333-8444-555555555555'
    h.etat.fiches.push({ ...fiche(), id: AUTRE_LOT })
    const faux = [
      'n-importe-quoi',
      `${jeton}0`,
      `${id}.l.${fin}.${signature}`,
      `${id}.p.${Number(fin) + 1}.${signature}`,
      `${id}.p.${fin}.${signature.startsWith('0') ? '1' : '0'}${signature.slice(1)}`,
      `${AUTRE_LOT}.p.${fin}.${signature}`,
    ]
    for (const token of faux) {
      expect(await ouvrirLien(token), token).toEqual(INVALIDE)
      expect(await choisirMotDePasse(MOT_DE_PASSE, token), token).toEqual(INVALIDE)
    }
    expect(await ouvrirLien('')).toEqual(INVALIDE)
    expect(h.etat.comptes).toHaveLength(0)
    expect(h.etat.fiches.some((f) => f.acces_portail || f.acces_portail_locataire)).toBe(false)
  })

  it('e-mail du lot changé depuis l’envoi : l’ancien destinataire n’entre plus', async () => {
    await envoyerInvitation()
    fiche().email_proprietaire = 'nouveau@example.fr'
    expect(await ouvrirLien()).toEqual(INVALIDE)
    expect(await choisirMotDePasse()).toEqual(INVALIDE)
  })

  it('après 7 jours : 410 ; accès déjà ouvert : 409', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-23T12:00:00Z'), toFake: ['Date'] })
    await envoyerInvitation()
    vi.setSystemTime(new Date('2026-12-30T11:59:59Z'))
    expect((await ouvrirLien()).statut).toBe(200)
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'))
    expect(await choisirMotDePasse()).toEqual({ statut: 410, corps: { error: 'expiree' } })
    fiche().acces_portail = true
    expect(await ouvrirLien()).toEqual({ statut: 409, corps: { error: 'deja_utilisee' } })
  })

  it('accès fermé par le syndic après coup : le lien déjà utilisé ne le rouvre pas', async () => {
    await envoyerInvitation()
    await choisirMotDePasse()
    fiche().acces_portail = false
    expect(await choisirMotDePasse()).toEqual(INVALIDE)
    expect(fiche().acces_portail).toBe(false)
  })

  it('sans les colonnes de la migration 20261223 : l’invitation marche de la même façon', async () => {
    delete fiche().invitation_portail_expire_le
    delete fiche().invitation_portail_locataire_expire_le
    expect((await envoyerInvitation()).statut).toBe(200)
    expect((await choisirMotDePasse()).statut).toBe(200)
    expect(fiche().acces_portail).toBe(true)
    // Aucune colonne inconnue écrite : la base refuserait toute la mise à jour.
    expect(fiche()).not.toHaveProperty('invitation_portail_expire_le')
  })
})
