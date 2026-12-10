// tests/api/vitfixsignal-constat-dde.test.ts
//
// Proposition du constat amiable dégât des eaux (décision du 07/12/2026) : réglage d'un cabinet.
//   GET /api/vitfixsignal/cabinets/[id]/constat-dde — lecture (super admin seul) ;
//   PUT /api/vitfixsignal/cabinets/[id]/constat-dde — état complet demandé, écrit par la fonction
//       signalements_qr_regler_constat_dde_cabinet (journal cabinet.modifie, simulée ici) ; p_acteur = la session ;
//   lireConstatDdePageQr — ce que la page publique reçoit : rien tant que le cabinet n'a pas activé, rien en portugais,
//       rien quand la migration 20261207d manque (repli journalisé une fois).
// Plan Signal'Eau du 09/12/2026, tâche 3 : le réglage lu porte aussi les couleurs de l'outil et le lien d'invitation
// (migration 20261209) ; colonnes absentes → couleurs par défaut (null) et pas de lien, repli journalisé une fois et
// retenu dix minutes (aucun essai voué à l'échec à chaque page).
// Tâche 8 : le PUT écrit aussi les couleurs et le lien (signalements_qr_regler_constat_signaleau_cabinet, simulée ici),
// contraste revérifié par le serveur ; sa réponse rend ce que la base a enregistré, couleurs et lien compris.
// Cabinets « cabinet-exemple », adresses fictives.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { baseQr } = await import('../helpers/vitfixsignal-base')
const { ADMIN_QR, contexteQr, reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const A = await import('../helpers/vitfixsignal-acces')
const { GET, PUT } = await import('@/app/api/vitfixsignal/cabinets/[id]/constat-dde/route')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const {
  MEMOIRE_COLONNES_SIGNALEAU_ABSENTES_MS, MIGRATION_CONSTAT_DDE_QR, MIGRATION_LIENS_CONSTAT_QR, lireConstatDdePageQr, lireReglageConstatDdeQr,
  reinitialiserReplisConstatDdeQr,
} = await import('@/lib/vitfixsignal/constat-dde/serveur')

const { CAB, CAB_AUTRE } = A
const COLONNES = ['constat_dde_active_le', 'constat_dde_logo_le', 'constat_dde_adresse']
const COLONNES_SIGNALEAU = ['constat_dde_couleur_principale', 'constat_dde_couleur_accent', 'constat_dde_lien_active_le']
/** Couleurs et lien d'un cabinet qui n'a rien réglé (ou d'une base sans la migration du 09/12/2026). */
const SANS_HABILLAGE = { couleurPrincipale: null, couleurAccent: null, lien: false, lienLe: null }
const ADRESSE = '1 place Fictive, 75000 Paris'
const FONCTION = 'signalements_qr_regler_constat_dde_cabinet'
const FONCTION_SIGNALEAU = 'signalements_qr_regler_constat_signaleau_cabinet'
const DATE = '2026-12-07T10:00:00+00:00'
const DATE_LIEN = '2026-12-09T10:00:00+00:00'
const CONTACT = 'contact@cabinet-exemple.test'
const POLITIQUE = 'https://cabinet-exemple.test/confidentialite'

const cabinet = (id: string) => {
  const ligne = baseQr.table('signalements_qr_cabinets').find((c) => c.id === id)
  if (!ligne) throw new Error('cabinet absent')
  return ligne
}

beforeEach(() => {
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  reinitialiserReplisConstatDdeQr()
  baseQr.reinitialiser()
  A.poserJeuAccesQr()
  for (const id of [CAB, CAB_AUTRE]) {
    Object.assign(cabinet(id), {
      constat_dde_active_le: null, constat_dde_logo_le: null, constat_dde_adresse: null,
      constat_dde_couleur_principale: null, constat_dde_couleur_accent: null, constat_dde_lien_active_le: null,
      // Exigés pour activer le lien (relecture juridique de la tâche 16, B1) : réglages de diffusion du cabinet.
      diffusion_contact_email: CONTACT, diffusion_politique_url: POLITIQUE,
    })
  }
  // Fonction SQL réduite à ses règles visibles depuis la route.
  baseQr.etat.fonctions[FONCTION] = (a) => {
    const ligne = baseQr.table('signalements_qr_cabinets').find((c) => c.id === a.p_cabinet)
    if (!ligne) return { error: { code: 'P0001', message: 'a_reverifier' } }
    const adresse = String(a.p_adresse ?? '').trim() || null
    if (a.p_active && !adresse) return { error: { code: '23514', message: 'adresse_requise' } }
    const active = a.p_active ? (ligne.constat_dde_active_le ?? DATE) : null
    const logo = a.p_logo ? (ligne.constat_dde_logo_le ?? DATE) : null
    const champs: string[] = []
    if ((active === null) !== (ligne.constat_dde_active_le == null)) champs.push('constat_dde_active')
    if ((logo === null) !== (ligne.constat_dde_logo_le == null)) champs.push('constat_dde_logo')
    if (adresse !== (ligne.constat_dde_adresse ?? null)) champs.push('constat_dde_adresse')
    Object.assign(ligne, { constat_dde_active_le: active, constat_dde_logo_le: logo, constat_dde_adresse: adresse })
    if (champs.length > 0) baseQr.table('signalements_qr_journal').push({ cabinet_id: a.p_cabinet, action: 'cabinet.modifie', champs })
    return { data: { active_le: active, logo_le: logo, adresse, modifie: champs.length > 0 } }
  }
  // Fonction du 09/12/2026, même réduction : couleur '' ou null = défaut, contrainte « #rrggbb » minuscules (23514),
  // date du lien gardée tant qu'il reste actif.
  baseQr.etat.fonctions[FONCTION_SIGNALEAU] = (a) => {
    const ligne = baseQr.table('signalements_qr_cabinets').find((c) => c.id === a.p_cabinet)
    if (!ligne) return { error: { code: 'P0001', message: 'a_reverifier' } }
    const principale = String(a.p_couleur_principale ?? '').trim() || null
    const accent = String(a.p_couleur_accent ?? '').trim() || null
    if ([principale, accent].some((c) => c !== null && !/^#[0-9a-f]{6}$/.test(c))) {
      return { error: { code: '23514', message: 'violates check constraint "signalements_qr_cabinets_constat_dde_couleurs"' } }
    }
    const lienLe = a.p_lien ? (ligne.constat_dde_lien_active_le ?? DATE_LIEN) : null
    Object.assign(ligne, { constat_dde_couleur_principale: principale, constat_dde_couleur_accent: accent, constat_dde_lien_active_le: lienLe })
    return { data: { couleur_principale: principale, couleur_accent: accent, lien_le: lienLe } }
  }
})

const lire = (id: string) => GET(requeteQr(`/api/vitfixsignal/cabinets/${id}/constat-dde`), contexteQr(id))
const regler = (id: string, corps: unknown) => PUT(requeteQr(`/api/vitfixsignal/cabinets/${id}/constat-dde`, 'PUT', corps), contexteQr(id))
const appels = () => baseQr.etat.appelsRpc.filter((a) => a.nom === FONCTION)
const ACTIVER = { active: true, logo: false, adresse: ADRESSE, accordEcrit: true }

describe('…/cabinets/[id]/constat-dde : droits', () => {
  it('401 sans session ; 403 super admin hors de la liste, « vue en tant que », gestionnaire ; aucune fonction appelée', async () => {
    simulQr.user = null
    expect((await lire(CAB)).status).toBe(401)
    expect((await regler(CAB, ACTIVER)).status).toBe(401)
    simulQr.user = { ...ADMIN_QR, email: 'autre@exemple.test' }
    expect((await regler(CAB, ACTIVER)).status).toBe(403)
    simulQr.user = { ...ADMIN_QR, app_metadata: { role: 'coproprio', _original_role: 'super_admin' } }
    expect((await regler(CAB, ACTIVER)).status).toBe(403)
    A.connecterQr(A.COMPTE_G1)
    expect((await lire(CAB)).status).toBe(403)
    expect((await regler(CAB, ACTIVER)).status).toBe(403)
    expect(appels()).toEqual([])
    expect(cabinet(CAB).constat_dde_active_le).toBeNull()
  })

  it('limite de débit : par adresse IP puis par compte ; refus → 429 sans appel', async () => {
    await regler(CAB, ACTIVER)
    expect(simulQr.limites).toEqual(['qr_cabinet_constat_203.0.113.7', `qr_cabinet_constat_${ADMIN_QR.id}`])
    simulQr.refuser = ['qr_cabinet_constat_']
    baseQr.etat.appelsRpc = []
    expect((await regler(CAB, ACTIVER)).status).toBe(429)
    expect((await lire(CAB)).status).toBe(429)
    expect(appels()).toEqual([])
  })
})

describe('GET …/cabinets/[id]/constat-dde', () => {
  it('inactif par défaut', async () => {
    const res = await lire(CAB)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({
      reglage: { active: false, activeLe: null, logo: false, logoLe: null, adresse: '', ...SANS_HABILLAGE }, langue: 'fr',
    })
  })

  it('réglage posé : dates, adresse, couleurs et lien rendus ; langue du cabinet', async () => {
    Object.assign(cabinet(CAB), {
      constat_dde_active_le: DATE, constat_dde_logo_le: DATE, constat_dde_adresse: ADRESSE, langue: 'pt',
      constat_dde_couleur_principale: '#1565c0', constat_dde_couleur_accent: '#e65100', constat_dde_lien_active_le: DATE,
    })
    expect(await (await lire(CAB)).json()).toEqual({
      reglage: {
        active: true, activeLe: DATE, logo: true, logoLe: DATE, adresse: ADRESSE,
        couleurPrincipale: '#1565c0', couleurAccent: '#e65100', lien: true, lienLe: DATE,
      },
      langue: 'pt',
    })
  })

  it('cabinet inconnu ou identifiant qui n’est pas un UUID : 404', async () => {
    expect((await lire('ca000000-0000-4000-8000-0000000000ff')).status).toBe(404)
    expect((await lire('pas-un-uuid')).status).toBe(404)
  })

  it('migration 20261207d absente (colonnes inconnues) : 503 base_absente, repli journalisé une fois', async () => {
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES
    for (let i = 0; i < 2; i++) {
      const res = await lire(CAB)
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'base_absente' })
    }
    const avertissements = simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('07/12/2026'))
    expect(avertissements).toHaveLength(1)
    expect(avertissements[0][1]).toEqual({ migration: MIGRATION_CONSTAT_DDE_QR, code: '42703' })
  })
})

describe('PUT …/cabinets/[id]/constat-dde', () => {
  it('activation : fonction appelée avec l’état demandé et l’acteur de la session ; le corps ne peut pas nommer l’acteur', async () => {
    const res = await regler(CAB, { ...ACTIVER, adresse: `  ${ADRESSE}  ` })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({ reglage: { active: true, activeLe: DATE, logo: false, logoLe: null, adresse: ADRESSE, ...SANS_HABILLAGE }, modifie: true })
    expect(appels()).toEqual([{ nom: FONCTION, args: { p_cabinet: CAB, p_active: true, p_logo: false, p_adresse: ADRESSE, p_acteur: ADMIN_QR.id } }])
    expect(baseQr.table('signalements_qr_journal')).toEqual([{ cabinet_id: CAB, action: 'cabinet.modifie', champs: ['constat_dde_active', 'constat_dde_adresse'] }])
    expect(cabinet(CAB_AUTRE).constat_dde_active_le).toBeNull()
  })

  it('même état renvoyé : modifie false, rien de journalisé', async () => {
    await regler(CAB, ACTIVER)
    const res = await regler(CAB, ACTIVER)
    expect((await res.json()).modifie).toBe(false)
    expect(baseQr.table('signalements_qr_journal')).toHaveLength(1)
  })

  it('accord du logo : réglage distinct, possible sans activer la proposition', async () => {
    const res = await regler(CAB, { active: false, logo: true, adresse: '' })
    expect(await res.json()).toEqual({ reglage: { active: false, activeLe: null, logo: true, logoLe: DATE, adresse: '', ...SANS_HABILLAGE }, modifie: true })
  })

  it('désactivation : sans accord à redéclarer, l’adresse peut rester', async () => {
    await regler(CAB, ACTIVER)
    const res = await regler(CAB, { active: false, logo: false, adresse: ADRESSE })
    expect(res.status).toBe(200)
    expect((await res.json()).reglage).toEqual({ active: false, activeLe: null, logo: false, logoLe: null, adresse: ADRESSE, ...SANS_HABILLAGE })
  })

  it.each([
    ['corps absent', undefined],
    ['corps non JSON', 'pas du json'],
    ['champ manquant', { active: true, adresse: ADRESSE, accordEcrit: true }],
    ['clé inconnue (acteur dans le corps)', { ...ACTIVER, acteur: 'x' }],
    ['activation sans adresse', { ...ACTIVER, adresse: '   ' }],
    ['activation sans accord écrit déclaré', { active: true, logo: false, adresse: ADRESSE }],
    ['activation avec accord écrit faux', { ...ACTIVER, accordEcrit: false }],
    ['adresse trop courte', { active: false, logo: false, adresse: 'Paris' }],
    ['adresse trop longue', { active: false, logo: false, adresse: 'x'.repeat(201) }],
    ['adresse sur deux lignes', { ...ACTIVER, adresse: '1 place Fictive\n75000 Paris' }],
    ['booléen en texte', { ...ACTIVER, active: 'true' }],
  ])('%s → 400 invalide, aucune fonction appelée', async (_cas, corps) => {
    const requete = typeof corps === 'string'
      ? new NextRequest(`https://vitfix.io/api/vitfixsignal/cabinets/${CAB}/constat-dde`, { method: 'PUT', body: corps })
      : requeteQr(`/api/vitfixsignal/cabinets/${CAB}/constat-dde`, 'PUT', corps)
    const res = await PUT(requete, contexteQr(CAB))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(appels()).toEqual([])
  })

  it('cabinet inconnu ou identifiant qui n’est pas un UUID : 404, aucune fonction appelée', async () => {
    expect((await regler('ca000000-0000-4000-8000-0000000000ff', ACTIVER)).status).toBe(404)
    expect((await regler('pas-un-uuid', ACTIVER)).status).toBe(404)
    expect(appels()).toEqual([])
  })

  it('réglage refusé par la base (23514) : 400 invalide, journalisé sans valeur', async () => {
    baseQr.etat.fonctions[FONCTION] = () => ({ error: { code: '23514', message: `violates check constraint (${ADRESSE})` } })
    const res = await regler(CAB, ACTIVER)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(simulQr.logger.warn).toHaveBeenCalled()
    expect(texteJournalServeurQr()).not.toContain(ADRESSE)
  })

  it('autre erreur de la base : 500 serveur, code seul au journal, jamais le message', async () => {
    baseQr.etat.fonctions[FONCTION] = () => ({ error: { code: '57014', message: 'canceling statement due to statement timeout' } })
    const res = await regler(CAB, ACTIVER)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(texteJournalServeurQr()).not.toContain('canceling statement')
  })

  it('réponse de la base inattendue : 500, rien d’inventé', async () => {
    baseQr.etat.fonctions[FONCTION] = () => ({ data: null })
    expect((await regler(CAB, ACTIVER)).status).toBe(500)
  })

  it('migration 20261207d absente (fonction absente, PGRST202) : 503 base_absente, repli journalisé une fois', async () => {
    delete baseQr.etat.fonctions[FONCTION]
    for (let i = 0; i < 2; i++) {
      const res = await regler(CAB, ACTIVER)
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'base_absente' })
    }
    const avertissements = simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('07/12/2026'))
    expect(avertissements).toHaveLength(1)
    expect(avertissements[0][1]).toEqual({ migration: MIGRATION_CONSTAT_DDE_QR, code: 'PGRST202' })
  })
})

describe('PUT …/cabinets/[id]/constat-dde : couleurs de l’outil et lien (plan du 09/12/2026, tâche 8)', () => {
  const appelsSignalEau = () => baseQr.etat.appelsRpc.filter((a) => a.nom === FONCTION_SIGNALEAU)
  const HABILLAGE = { couleurPrincipale: '#1565C0', couleurAccent: '#E65100', lien: true }
  const PAR_DEFAUT = { couleurPrincipale: null, couleurAccent: null, lien: false }
  const replis0912 = () => simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('migration du 09/12/2026 absente'))

  it('couleurs normalisées en minuscules, lien : fonction du 09/12 appelée avec l’acteur de la session ; réponse = ce que la base a enregistré', async () => {
    const res = await regler(CAB, { ...ACTIVER, ...HABILLAGE })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({
      reglage: {
        active: true, activeLe: DATE, logo: false, logoLe: null, adresse: ADRESSE,
        couleurPrincipale: '#1565c0', couleurAccent: '#e65100', lien: true, lienLe: DATE_LIEN,
      },
      modifie: true,
    })
    expect(appelsSignalEau()).toEqual([{
      nom: FONCTION_SIGNALEAU,
      args: { p_cabinet: CAB, p_couleur_principale: '#1565c0', p_couleur_accent: '#e65100', p_lien: true, p_acteur: ADMIN_QR.id },
    }])
    expect(appels()).toHaveLength(1)
    // Ordre : couleurs et lien d'abord (un 409 migration_requise n'écrit rien), puis le réglage du 07/12/2026.
    expect(baseQr.etat.appelsRpc.map((a) => a.nom).filter((nom) => nom === FONCTION || nom === FONCTION_SIGNALEAU)).toEqual([FONCTION_SIGNALEAU, FONCTION])
    expect(cabinet(CAB)).toMatchObject({ constat_dde_couleur_principale: '#1565c0', constat_dde_couleur_accent: '#e65100', constat_dde_lien_active_le: DATE_LIEN })
    expect(cabinet(CAB_AUTRE).constat_dde_couleur_principale).toBeNull()
  })

  // Relecture juridique de la tâche 16 (B1, décisions 57 et 58) : l'information due à la personne invitée (RGPD,
  // art. 13) donne le contact du cabinet et renvoie à sa politique de confidentialité ; sans eux, pas de lien.
  it.each([
    ['sans adresse de contact', { diffusion_contact_email: null }, ['contact']],
    ['sans politique de confidentialité', { diffusion_politique_url: null }, ['politique']],
    ['sans l’une ni l’autre', { diffusion_contact_email: null, diffusion_politique_url: null }, ['contact', 'politique']],
    ['valeurs hors forme', { diffusion_contact_email: 'Contact <c@cabinet-exemple.test>', diffusion_politique_url: 'http://cabinet-exemple.test/' }, ['contact', 'politique']],
  ])('lien demandé, cabinet %s : 409 cabinet_incomplet { manque }, rien d’écrit', async (_cas, ligne, manque) => {
    Object.assign(cabinet(CAB), ligne)
    const res = await regler(CAB, { ...ACTIVER, ...HABILLAGE })
    expect(res.status).toBe(409)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({ error: 'cabinet_incomplet', manque })
    expect(appelsSignalEau()).toEqual([])
    expect(appels()).toEqual([])
    expect(cabinet(CAB).constat_dde_lien_active_le).toBeNull()
  })

  it('colonnes du contact absentes de la base : lien refusé (409 cabinet_incomplet, les deux manquent), rien d’écrit', async () => {
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = ['diffusion_contact_email', 'diffusion_politique_url']
    const res = await regler(CAB, { ...ACTIVER, ...HABILLAGE })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'cabinet_incomplet', manque: ['contact', 'politique'] })
    expect(appelsSignalEau()).toEqual([])
  })

  it('lien non demandé (éteint, ou corps sans couleurs ni lien) : ni contact ni politique exigés, ni lus', async () => {
    Object.assign(cabinet(CAB), { diffusion_contact_email: null, diffusion_politique_url: null })
    expect((await regler(CAB, { ...ACTIVER, ...HABILLAGE, lien: false })).status).toBe(200)
    expect((await regler(CAB, ACTIVER)).status).toBe(200)
    expect(baseQr.etat.lectures.some((l) => l.colonnes.includes('diffusion_contact_email'))).toBe(false)
  })

  it('« #RGB » développé ; couleurs par défaut (null) et lien éteint envoyés tels quels', async () => {
    await regler(CAB, { ...ACTIVER, couleurPrincipale: '#036', couleurAccent: null, lien: false })
    expect(appelsSignalEau()[0].args).toMatchObject({ p_couleur_principale: '#003366', p_couleur_accent: null, p_lien: false })
    baseQr.etat.appelsRpc = []
    const res = await regler(CAB, { ...ACTIVER, ...PAR_DEFAUT })
    expect((await res.json()).reglage).toEqual({ active: true, activeLe: DATE, logo: false, logoLe: null, adresse: ADRESSE, ...SANS_HABILLAGE })
    expect(appelsSignalEau()[0].args).toMatchObject({ p_couleur_principale: null, p_couleur_accent: null, p_lien: false })
  })

  it.each([
    ['principale jaune (#ffff00)', { couleurPrincipale: '#ffff00', couleurAccent: null, lien: false }],
    ['principale à 3,7 contre le blanc (#1e88e5 : accent possible, pas principale)', { couleurPrincipale: '#1e88e5', couleurAccent: null, lien: false }],
    ['principale à 4,48, jamais arrondie à 4,5 (#777777)', { couleurPrincipale: '#777777', couleurAccent: null, lien: false }],
    ['accent jaune en capitales (#FFFF00)', { couleurPrincipale: '#1565c0', couleurAccent: '#FFFF00', lien: true }],
  ])('couleur illisible, %s → 400 couleur_illisible, aucune fonction appelée', async (_cas, habillage) => {
    const res = await regler(CAB, { ...ACTIVER, ...habillage })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'couleur_illisible' })
    expect(appelsSignalEau()).toEqual([])
    expect(appels()).toEqual([])
    expect(cabinet(CAB).constat_dde_active_le).toBeNull()
  })

  it('accent à 3,03 contre le blanc (#949494) : accepté', async () => {
    const res = await regler(CAB, { ...ACTIVER, couleurPrincipale: null, couleurAccent: '#949494', lien: false })
    expect(res.status).toBe(200)
    expect((await res.json()).reglage.couleurAccent).toBe('#949494')
  })

  it.each([
    ['couleur hors format', { ...PAR_DEFAUT, couleurPrincipale: 'bleu' }],
    ['couleur à quatre chiffres', { ...PAR_DEFAUT, couleurAccent: '#1234' }],
    ['style injecté', { ...PAR_DEFAUT, couleurPrincipale: 'red;background:url(x)' }],
    ['couleur trop longue', { ...PAR_DEFAUT, couleurPrincipale: `#1565c0${' '.repeat(40)}` }],
    ['lien seul, sans les couleurs', { lien: true }],
    ['couleurs sans le lien', { couleurPrincipale: null, couleurAccent: null }],
    ['lien en texte', { ...PAR_DEFAUT, lien: 'true' }],
    ['couleur en nombre', { ...PAR_DEFAUT, couleurAccent: 0x1565c0 }],
  ])('%s → 400 invalide, aucune fonction appelée', async (_cas, habillage) => {
    const res = await regler(CAB, { ...ACTIVER, ...habillage })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(appelsSignalEau()).toEqual([])
    expect(appels()).toEqual([])
  })

  it('corps sans couleurs ni lien : réglage du 07/12 seul ; la réponse rend les couleurs et le lien déjà en base', async () => {
    Object.assign(cabinet(CAB), { constat_dde_couleur_principale: '#1565c0', constat_dde_couleur_accent: '#e65100', constat_dde_lien_active_le: DATE_LIEN })
    const res = await regler(CAB, ACTIVER)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      reglage: {
        active: true, activeLe: DATE, logo: false, logoLe: null, adresse: ADRESSE,
        couleurPrincipale: '#1565c0', couleurAccent: '#e65100', lien: true, lienLe: DATE_LIEN,
      },
      modifie: true,
    })
    expect(appelsSignalEau()).toEqual([])
    expect(appels()).toHaveLength(1)
  })

  it('modifie : faux pour le même état, vrai quand seules les couleurs ou le lien changent', async () => {
    await regler(CAB, { ...ACTIVER, ...HABILLAGE })
    expect((await (await regler(CAB, { ...ACTIVER, ...HABILLAGE })).json()).modifie).toBe(false)
    expect((await (await regler(CAB, { ...ACTIVER, ...HABILLAGE, couleurAccent: '#1e88e5' })).json()).modifie).toBe(true)
    const res = await regler(CAB, { ...ACTIVER, ...HABILLAGE, couleurAccent: '#1e88e5', lien: false })
    expect(await res.json()).toEqual({
      reglage: expect.objectContaining({ couleurPrincipale: '#1565c0', couleurAccent: '#1e88e5', lien: false, lienLe: null }), modifie: true,
    })
  })

  it.each([
    ['PGRST202 (fonction inconnue de PostgREST)', 'PGRST202'],
    ['42883 (fonction inconnue de PostgreSQL)', '42883'],
  ])('fonction du 09/12 absente, %s, couleurs ou lien demandés : 409 migration_requise, rien d’écrit, repli journalisé une fois', async (_cas, code) => {
    if (code === 'PGRST202') delete baseQr.etat.fonctions[FONCTION_SIGNALEAU]
    else baseQr.etat.fonctions[FONCTION_SIGNALEAU] = () => ({ error: { code, message: 'function does not exist' } })
    for (const habillage of [HABILLAGE, { ...PAR_DEFAUT, lien: true }, { ...PAR_DEFAUT, couleurAccent: '#1565c0' }]) {
      const res = await regler(CAB, { ...ACTIVER, ...habillage })
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ error: 'migration_requise' })
    }
    expect(appels()).toEqual([])
    expect(cabinet(CAB).constat_dde_active_le).toBeNull()
    expect(replis0912()).toHaveLength(1)
    expect(replis0912()[0][1]).toEqual({ migration: MIGRATION_LIENS_CONSTAT_QR, code })
    expect(texteJournalServeurQr()).not.toContain('does not exist')
  })

  it('fonction du 09/12 absente, couleurs par défaut et lien éteint : le réglage du 07/12 passe seul', async () => {
    delete baseQr.etat.fonctions[FONCTION_SIGNALEAU]
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES_SIGNALEAU
    const res = await regler(CAB, { ...ACTIVER, ...PAR_DEFAUT })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ reglage: { active: true, activeLe: DATE, logo: false, logoLe: null, adresse: ADRESSE, ...SANS_HABILLAGE }, modifie: true })
    expect(appels()).toHaveLength(1)
  })

  it.each([
    ['contrainte de la base (23514)', 400, 'invalide', { code: '23514', message: 'violates check constraint "signalements_qr_cabinets_constat_dde_couleurs"' }],
    ['paramètre refusé (22023)', 400, 'invalide', { code: '22023', message: 'parametre_invalide' }],
    ['cabinet disparu entre-temps (P0001 a_reverifier)', 409, 'a_reverifier', { code: 'P0001', message: 'a_reverifier' }],
    ['autre erreur (57014)', 500, 'serveur', { code: '57014', message: 'canceling statement due to statement timeout' }],
  ])('fonction du 09/12 en erreur, %s : %i %s, réglage du 07/12 non écrit, jamais le message', async (_cas, status, code, erreur) => {
    baseQr.etat.fonctions[FONCTION_SIGNALEAU] = () => ({ error: erreur })
    const res = await regler(CAB, { ...ACTIVER, ...HABILLAGE })
    expect(res.status).toBe(status)
    expect((await res.json()).error).toBe(code)
    expect(appels()).toEqual([])
    expect(texteJournalServeurQr()).not.toContain(erreur.message)
  })

  it.each([
    ['rien', null],
    ['couleur hors forme', { couleur_principale: 'red', couleur_accent: null, lien_le: null }],
    ['couleur en capitales', { couleur_principale: '#1565C0', couleur_accent: null, lien_le: null }],
    ['date du lien d’un autre type', { couleur_principale: null, couleur_accent: null, lien_le: 3 }],
    ['champ manquant', { couleur_principale: null, lien_le: null }],
  ])('réponse inattendue de la fonction du 09/12 (%s) : 500, rien d’inventé', async (_cas, data) => {
    baseQr.etat.fonctions[FONCTION_SIGNALEAU] = () => ({ data })
    const res = await regler(CAB, { ...ACTIVER, ...HABILLAGE })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
  })
})

describe('lireConstatDdePageQr : ce que la page publique reçoit', () => {
  const CABINET = { id: CAB, nom: 'Cabinet Exemple' }

  it('inactif par défaut : rien', async () => {
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toBeNull()
  })

  it('activé : nom et adresse du cabinet, accord du logo, couleurs et lien ; rien d’autre', async () => {
    Object.assign(cabinet(CAB), { constat_dde_active_le: DATE, constat_dde_adresse: ADRESSE })
    const page = { cabinetNom: 'Cabinet Exemple', cabinetAdresse: ADRESSE, couleurPrincipale: null, couleurAccent: null, lien: false, devis: false }
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toEqual({ ...page, logo: false })
    cabinet(CAB).constat_dde_logo_le = DATE
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toEqual({ ...page, logo: true })
    Object.assign(cabinet(CAB), { constat_dde_couleur_principale: '#1565c0', constat_dde_couleur_accent: '#e65100', constat_dde_lien_active_le: DATE })
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toEqual({ ...page, logo: true, couleurPrincipale: '#1565c0', couleurAccent: '#e65100', lien: true })
  })

  it('colonnes du 09/12/2026 absentes : proposition gardée, couleurs par défaut, sans lien', async () => {
    Object.assign(cabinet(CAB), { constat_dde_active_le: DATE, constat_dde_adresse: ADRESSE, constat_dde_lien_active_le: DATE })
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES_SIGNALEAU
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toEqual({
      cabinetNom: 'Cabinet Exemple', cabinetAdresse: ADRESSE, logo: false, couleurPrincipale: null, couleurAccent: null, lien: false, devis: false,
    })
  })

  // Revue finale de la branche (I2, décision 70) : la demande de devis est un interrupteur du SERVICE (variable serveur
  // VITFIXSIGNAL_DEVIS_ACTIF, seule la valeur exacte « 1 » l'allume), pas un réglage du cabinet. Elle est lue à chaque
  // page, hors de la mémoire du réglage.
  it('devis : éteint sans la variable ou avec une autre valeur que « 1 » ; lu à chaque page, hors de la mémoire du réglage', async () => {
    Object.assign(cabinet(CAB), { constat_dde_active_le: DATE, constat_dde_adresse: ADRESSE })
    try {
      for (const valeur of ['', '0', 'true', '1 ']) {
        vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', valeur)
        expect(await lireConstatDdePageQr(CABINET, 'fr')).toMatchObject({ devis: false })
      }
      vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '1')
      expect(await lireConstatDdePageQr(CABINET, 'fr')).toMatchObject({ devis: true, lien: false })
      vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '')
      expect(await lireConstatDdePageQr(CABINET, 'fr')).toMatchObject({ devis: false })
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('page en portugais : rien, sans aucune lecture', async () => {
    Object.assign(cabinet(CAB), { constat_dde_active_le: DATE, constat_dde_adresse: ADRESSE })
    baseQr.etat.lectures = []
    expect(await lireConstatDdePageQr(CABINET, 'pt')).toBeNull()
    expect(baseQr.etat.lectures).toEqual([])
  })

  it('accord du logo sans activation, cabinet sans nom, cabinet inconnu : rien', async () => {
    cabinet(CAB).constat_dde_logo_le = DATE
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toBeNull()
    Object.assign(cabinet(CAB), { constat_dde_active_le: DATE, constat_dde_adresse: ADRESSE })
    expect(await lireConstatDdePageQr({ id: CAB, nom: '  ' }, 'fr')).toBeNull()
    expect(await lireConstatDdePageQr({ id: 'ca000000-0000-4000-8000-0000000000ff', nom: 'Cabinet Exemple' }, 'fr')).toBeNull()
  })

  it('migration 20261207d absente (42703 ou PGRST204) : pas de proposition, repli journalisé une fois, jamais d’exception', async () => {
    Object.assign(cabinet(CAB), { constat_dde_active_le: DATE, constat_dde_adresse: ADRESSE })
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toBeNull()
    expect(await lireConstatDdePageQr(CABINET, 'fr')).toBeNull()
    const avertissements = simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('07/12/2026'))
    expect(avertissements).toHaveLength(1)
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })
})

describe('lireReglageConstatDdeQr : couleurs de l’outil et lien (migration du 09/12/2026)', () => {
  const lecturesReglage = () => baseQr.etat.lectures.filter((l) => l.table === 'signalements_qr_cabinets' && l.colonnes.includes('constat_dde_'))
  const replis0912 = () => simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('migration du 09/12/2026 absente'))

  it('colonnes du 09/12/2026 absentes (42703) : couleurs null, lien éteint, le reste du réglage lu ; repli journalisé une fois', async () => {
    Object.assign(cabinet(CAB), {
      constat_dde_active_le: DATE, constat_dde_logo_le: DATE, constat_dde_adresse: ADRESSE,
      constat_dde_couleur_principale: '#1565c0', constat_dde_lien_active_le: DATE,
    })
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES_SIGNALEAU
    for (let i = 0; i < 2; i += 1) {
      const res = await lire(CAB)
      expect(res.status).toBe(200)
      expect((await res.json()).reglage).toEqual({ active: true, activeLe: DATE, logo: true, logoLe: DATE, adresse: ADRESSE, ...SANS_HABILLAGE })
    }
    expect(replis0912()).toHaveLength(1)
    expect(replis0912()[0][1]).toEqual({ migration: MIGRATION_LIENS_CONSTAT_QR, code: '42703' })
    expect(simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('07/12/2026'))).toEqual([])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  it('absence retenue dix minutes pour la page publique (memoire) : aucun nouvel essai des colonnes absentes, puis un essai complet', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(Date.UTC(2026, 11, 10, 8, 0, 0))
      baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES_SIGNALEAU
      expect((await lireReglageConstatDdeQr(CAB, { memoire: true })).ok).toBe(true)
      baseQr.etat.lectures = []
      expect(await lireReglageConstatDdeQr(CAB, { memoire: true })).toEqual({ ok: true, reglage: expect.objectContaining(SANS_HABILLAGE) })
      expect(lecturesReglage().map((l) => l.colonnes)).toEqual(['id, constat_dde_active_le, constat_dde_logo_le, constat_dde_adresse'])
      // Migration appliquée entre-temps : la page garde sa mémoire ; sans memoire (super admin, lecture avant une
      // écriture), l'essai complet voit tout de suite les colonnes.
      baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = []
      cabinet(CAB).constat_dde_lien_active_le = DATE
      baseQr.etat.lectures = []
      expect(await lireReglageConstatDdeQr(CAB, { memoire: true })).toEqual({ ok: true, reglage: expect.objectContaining(SANS_HABILLAGE) })
      expect(await lireReglageConstatDdeQr(CAB)).toEqual({ ok: true, reglage: expect.objectContaining({ lien: true, lienLe: DATE }) })
      expect(lecturesReglage().map((l) => l.colonnes.includes('constat_dde_lien_active_le'))).toEqual([false, true])
      // La page la voit au plus dix minutes plus tard, sans redéploiement.
      vi.setSystemTime(Date.UTC(2026, 11, 10, 8, 0, 0) + MEMOIRE_COLONNES_SIGNALEAU_ABSENTES_MS)
      baseQr.etat.lectures = []
      expect(await lireReglageConstatDdeQr(CAB, { memoire: true })).toEqual({ ok: true, reglage: expect.objectContaining({ lien: true, lienLe: DATE }) })
      expect(lecturesReglage()).toHaveLength(1)
      expect(lecturesReglage()[0].colonnes).toContain('constat_dde_lien_active_le')
    } finally {
      vi.useRealTimers()
    }
  })

  it('mémoire « absentes » posée par la page, migration appliquée depuis : la fenêtre lit couleurs et lien, un PUT du logo seul ne les remet pas à zéro', async () => {
    const page = { id: CAB, nom: 'Cabinet Exemple' }
    const HABILLAGE_BASE = { constat_dde_couleur_principale: '#1565c0', constat_dde_couleur_accent: '#e65100', constat_dde_lien_active_le: DATE_LIEN }
    Object.assign(cabinet(CAB), { constat_dde_active_le: DATE, constat_dde_adresse: ADRESSE })
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES_SIGNALEAU
    expect(await lireConstatDdePageQr(page, 'fr')).toEqual(expect.objectContaining({ lien: false }))
    // Migration appliquée entre-temps, couleurs et lien réglés : la page garde sa mémoire (lecture sans ces colonnes).
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = []
    Object.assign(cabinet(CAB), HABILLAGE_BASE)
    baseQr.etat.lectures = []
    expect(await lireConstatDdePageQr(page, 'fr')).toEqual(expect.objectContaining({ lien: false, couleurPrincipale: null }))
    expect(lecturesReglage().map((l) => l.colonnes)).toEqual(['id, constat_dde_active_le, constat_dde_logo_le, constat_dde_adresse'])
    // Fenêtre du super admin : lecture complète.
    const lu = (await (await lire(CAB)).json()).reglage
    expect(lu).toMatchObject({ couleurPrincipale: '#1565c0', couleurAccent: '#e65100', lien: true, lienLe: DATE_LIEN })
    // La fenêtre renvoie l'état lu, logo seul changé : couleurs et lien inchangés en base et dans la réponse.
    const fenetre = await regler(CAB, { ...ACTIVER, logo: true, couleurPrincipale: lu.couleurPrincipale, couleurAccent: lu.couleurAccent, lien: lu.lien })
    expect(await fenetre.json()).toEqual({ reglage: { ...lu, logo: true, logoLe: DATE }, modifie: true })
    expect(cabinet(CAB)).toMatchObject(HABILLAGE_BASE)
    // Corps du 07/12/2026 (logo seul) : la réponse rend les couleurs et le lien de la base.
    const ancien = await regler(CAB, ACTIVER)
    expect(await ancien.json()).toEqual({ reglage: { ...lu, logo: false, logoLe: null }, modifie: true })
    expect(cabinet(CAB)).toMatchObject(HABILLAGE_BASE)
  })

  it('colonnes du 07/12/2026 absentes aussi : erreur rendue, rien retenu ni journalisé pour le 09/12/2026', async () => {
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = [...COLONNES, ...COLONNES_SIGNALEAU]
    expect(await lireReglageConstatDdeQr(CAB)).toEqual({ ok: false, erreur: expect.objectContaining({ code: '42703' }) })
    expect(replis0912()).toEqual([])
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = []
    baseQr.etat.lectures = []
    expect((await lireReglageConstatDdeQr(CAB)).ok).toBe(true)
    expect(lecturesReglage()[0].colonnes).toContain('constat_dde_couleur_principale')
  })

  it('autre erreur de la base : rendue telle quelle, sans second essai', async () => {
    baseQr.etat.erreursPonctuelles.signalements_qr_cabinets = { code: 'XX000', message: 'panne simulée' }
    expect(await lireReglageConstatDdeQr(CAB)).toEqual({ ok: false, erreur: expect.objectContaining({ code: 'XX000' }) })
    expect(lecturesReglage()).toEqual([])
    expect(replis0912()).toEqual([])
  })

  it('couleur hors de la forme « #rrggbb » en base : couleur par défaut (jamais recopiée dans la page)', async () => {
    Object.assign(cabinet(CAB), { constat_dde_couleur_principale: 'red;background:url(x)', constat_dde_couleur_accent: '#E65100' })
    const lecture = await lireReglageConstatDdeQr(CAB)
    expect(lecture).toEqual({ ok: true, reglage: expect.objectContaining({ couleurPrincipale: null, couleurAccent: null }) })
  })
})
