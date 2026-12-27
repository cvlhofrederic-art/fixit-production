/**
 * Accès réservé au cabinet : contrôle serveur (lib/administrateur-judiciaire/acces-cabinet-serveur.ts), appliqué par le
 * layout de la page et par les trois routes d'API du module.
 * - session lue par cookie ; liste fermée lue par getSecret('AJ_CABINETS_AUTORISES') ;
 * - collaborateur (syndic_*) : lignes ACTIVES de syndic_team_members relues à chaque appel (sans cache), par user_id ;
 * - lecture en erreur : refus (fermé par défaut) et logger.error avec le seul code ; refus journalisés par logger.warn
 *   avec leur motif ; jamais d'e-mail ni d'identifiant de compte dans les journaux ;
 * - réponse d'une route refusée : 401 sans session ou rôle hors syndic (comme avant), 403 pour un compte refusé.
 * Supabase en mémoire, auth-helpers réel (liste ADMIN_EMAIL posée avant l'import). Données fictives seulement.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appelsDe, clientMemoire, nouvelleBase, type BaseMemoire } from '../api/syndic-supabase-memoire'
import { EMAIL_HORS_LISTE, EMAIL_SUPER_ADMIN, compte, definirListeSuperAdmin } from '../api/super-admin-test-utils'

const CAB = '00000000-0000-4000-8000-00000000000a'
const AUTRE_CAB = '00000000-0000-4000-8000-00000000000b'
const MEMBRE = '00000000-0000-4000-8000-0000000000c1'
const ADMIN = '00000000-0000-4000-8000-0000000000d1'
const EMAIL_MEMBRE = 'collaborateur@exemple.test'

const h = vi.hoisted(() => ({
  base: null as unknown as BaseMemoire,
  utilisateur: null as unknown,
  cabinets: '',
  warn: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { warn: h.warn, error: h.error, info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/env', () => ({ getSecret: vi.fn(async (cle: string) => (cle === 'AJ_CABINETS_AUTORISES' ? h.cabinets : '')) }))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (t: string) => clientMemoire(h.base).from(t) } }))
vi.mock('@/lib/supabase-server-component', () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: h.utilisateur } }) } })),
}))

definirListeSuperAdmin()
const { controlerAccesAJ, controlerAccesRouteAJ } = await import('@/lib/administrateur-judiciaire/acces-cabinet-serveur')

const membre = (appMetadata: Record<string, unknown> = { cabinet_id: CAB }) =>
  compte({ id: MEMBRE, email: EMAIL_MEMBRE, role: 'syndic_gestionnaire', appMetadata })
const ligne = (cabinet_id: string, is_active = true) => ({ id: `ligne-${cabinet_id}`, cabinet_id, user_id: MEMBRE, is_active })

/** Rien de personnel dans les journaux : ni e-mail, ni identifiant de compte. */
const journauxSansDonneePersonnelle = () => {
  const texte = JSON.stringify([...h.warn.mock.calls, ...h.error.mock.calls])
  for (const interdit of [EMAIL_MEMBRE, EMAIL_SUPER_ADMIN, EMAIL_HORS_LISTE, MEMBRE, ADMIN, '@']) expect(texte).not.toContain(interdit)
}

beforeEach(() => {
  h.base = nouvelleBase()
  h.base.lignes.syndic_team_members = []
  h.utilisateur = null
  h.cabinets = CAB
  h.warn.mockReset()
  h.error.mockReset()
})

describe('controlerAccesAJ', () => {
  it('sans session : connexion, aucune lecture', async () => {
    expect(await controlerAccesAJ('page')).toEqual({ acces: 'connexion' })
    expect(h.base.appels).toHaveLength(0)
  })

  it('super administrateur vérifié : autorisé avec son identifiant, même liste vide, sans lire l’équipe', async () => {
    h.cabinets = ''
    h.utilisateur = compte({ id: ADMIN, email: EMAIL_SUPER_ADMIN, role: 'super_admin' })
    expect(await controlerAccesAJ('page')).toMatchObject({ acces: 'autorise', cabinetId: ADMIN, profil: 'super_admin', user: { id: ADMIN } })
    expect(h.base.appels).toHaveLength(0)
  })

  it('rôle super_admin hors de la liste ADMIN_EMAIL : refusé, refus journalisé sans e-mail', async () => {
    h.utilisateur = compte({ id: ADMIN, email: EMAIL_HORS_LISTE, role: 'super_admin' })
    expect(await controlerAccesAJ('agent')).toEqual({ acces: 'refuse', motif: 'super_admin_non_verifie' })
    expect(h.warn).toHaveBeenCalledWith(expect.any(String), { contexte: 'agent', motif: 'super_admin_non_verifie' })
    journauxSansDonneePersonnelle()
  })

  it('« vue en tant que syndic » d’un super administrateur : pas de passe-droit, refusé hors liste', async () => {
    h.utilisateur = compte({ id: ADMIN, email: EMAIL_SUPER_ADMIN, role: 'syndic', appMetadata: { _original_role: 'super_admin' } })
    expect(await controlerAccesAJ('page')).toEqual({ acces: 'refuse', motif: 'cabinet_non_autorise' })
  })

  it('titulaire : autorisé si son identifiant est dans la liste ; variable absente = refusé', async () => {
    h.utilisateur = compte({ id: CAB, email: 'titulaire@exemple.test', role: 'syndic' })
    expect(await controlerAccesAJ('outils')).toMatchObject({ acces: 'autorise', cabinetId: CAB, profil: 'titulaire' })
    h.cabinets = ''
    expect(await controlerAccesAJ('outils')).toEqual({ acces: 'refuse', motif: 'cabinet_non_autorise' })
    expect(h.base.appels).toHaveLength(0)
  })

  it('collaborateur actif : lignes actives lues par user_id (deux au plus), autorisé avec le cabinet de la ligne', async () => {
    h.base.lignes.syndic_team_members = [ligne(CAB)]
    h.utilisateur = membre()
    expect(await controlerAccesAJ('ordres-prestataire')).toMatchObject({ acces: 'autorise', cabinetId: CAB, profil: 'membre' })
    const [lecture] = appelsDe(h.base, 'syndic_team_members', 'select')
    expect(lecture.eq).toEqual(expect.arrayContaining([['user_id', MEMBRE], ['is_active', true]]))
    expect(lecture.limite).toBe(2)
  })

  it('désactivé entre deux appels : le second est refusé (aucun cache)', async () => {
    h.base.lignes.syndic_team_members = [ligne(CAB)]
    h.utilisateur = membre()
    expect((await controlerAccesAJ('agent')).acces).toBe('autorise')
    h.base.lignes.syndic_team_members = [ligne(CAB, false)]
    expect(await controlerAccesAJ('agent')).toEqual({ acces: 'refuse', motif: 'membre_inactif' })
    expect(appelsDe(h.base, 'syndic_team_members', 'select')).toHaveLength(2)
  })

  it('retiré (aucune ligne) : refusé', async () => {
    h.utilisateur = membre()
    expect(await controlerAccesAJ('page')).toEqual({ acces: 'refuse', motif: 'membre_inactif' })
  })

  it('sans app_metadata.cabinet_id : refusé avec un motif distinct, journalisé sans donnée personnelle', async () => {
    h.base.lignes.syndic_team_members = [ligne(CAB)]
    h.utilisateur = membre({})
    expect(await controlerAccesAJ('page')).toEqual({ acces: 'refuse', motif: 'membre_sans_cabinet' })
    expect(h.warn).toHaveBeenCalledWith(expect.any(String), { contexte: 'page', motif: 'membre_sans_cabinet' })
    journauxSansDonneePersonnelle()
  })

  it('actif dans deux cabinets : refusé', async () => {
    h.base.lignes.syndic_team_members = [ligne(CAB), ligne(AUTRE_CAB)]
    h.cabinets = `${CAB},${AUTRE_CAB}`
    h.utilisateur = membre()
    expect(await controlerAccesAJ('page')).toEqual({ acces: 'refuse', motif: 'membre_plusieurs_cabinets' })
  })

  it('lecture de l’équipe en erreur : refusé (fermé par défaut), logger.error avec le seul code', async () => {
    h.base.erreurs['syndic_team_members.select'] = { message: `refus pour ${EMAIL_MEMBRE}`, code: 'XX000' } as { message: string }
    h.utilisateur = membre()
    expect(await controlerAccesAJ('outils')).toEqual({ acces: 'refuse', motif: 'erreur_lecture' })
    expect(h.error).toHaveBeenCalledTimes(1)
    expect(h.error.mock.calls[0][1]).toEqual({ contexte: 'outils', code: 'XX000' })
    journauxSansDonneePersonnelle()
  })
})

describe('controlerAccesRouteAJ — réponse d’une route', () => {
  it('autorisé : compte et cabinet', async () => {
    h.utilisateur = compte({ id: CAB, email: 'titulaire@exemple.test', role: 'syndic' })
    expect(await controlerAccesRouteAJ('agent')).toMatchObject({ ok: true, cabinetId: CAB, user: { id: CAB } })
  })

  it('sans session ou rôle hors syndic : 401 non_autorise (réponse d’avant)', async () => {
    for (const u of [null, compte({ id: ADMIN, role: 'artisan', appMetadata: { _original_role: 'super_admin' } })]) {
      h.utilisateur = u
      const controle = await controlerAccesRouteAJ('agent')
      if (controle.ok) throw new Error('accès inattendu')
      expect(controle.reponse.status).toBe(401)
      expect(await controle.reponse.json()).toEqual({ error: 'non_autorise' })
    }
  })

  it('compte syndic refusé ou super admin non vérifié : 403 acces_refuse, sans le motif', async () => {
    for (const u of [compte({ id: AUTRE_CAB, role: 'syndic' }), membre(), compte({ id: ADMIN, email: EMAIL_HORS_LISTE, role: 'super_admin' })]) {
      h.utilisateur = u
      const controle = await controlerAccesRouteAJ('ordres-prestataire')
      if (controle.ok) throw new Error('accès inattendu')
      expect(controle.reponse.status).toBe(403)
      expect(await controle.reponse.json()).toEqual({ error: 'acces_refuse' })
    }
  })
})
