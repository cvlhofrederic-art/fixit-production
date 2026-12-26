// @vitest-environment node
// tests/api/agenda-horaires-compte-invite.test.ts
//
// Agenda et horaires d'un compte invité dans une société BTP (28/11/2026) : absences (/api/artisan-absences), créneaux
// (/api/availability), prestations par jour (/api/availability-services).
//
// Ces routes ne laissaient écrire que le propriétaire de la fiche. Un compte invité n'a pas de fiche à lui : ses
// écritures visaient son propre compte (403 ou 500) et rien ne se disait. Contrat vérifié ici :
//   - la fiche de SA société lui est ouverte avec le module voulu en Complet : Agenda (calendar) pour les absences,
//     Horaires pour les créneaux et les prestations par jour ; le détail des absences se lit dès la Lecture ;
//   - sans ce niveau, un refus avec un code que l'écran traduit ;
//   - la fiche d'une autre entreprise reste refusée comme avant, sans code ;
//   - l'artisan et le gérant titulaire gardent leur chemin d'origine.
// Aucune donnée réelle : identifiants et libellés d'exemple.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { appelsDe, clientMemoire, nouvelleBase, type BaseMemoire } from './syndic-supabase-memoire'

const GERANT = '11111111-1111-4111-8111-111111111111'
const AUTRE_COMPTE = '22222222-2222-4222-8222-222222222222'
const FICHE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const AUTRE_FICHE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ABSENCE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const CRENEAU = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

const h = vi.hoisted(() => ({
  base: null as unknown as BaseMemoire,
  user: null as null | { id: string; app_metadata?: Record<string, unknown> },
  requete: (q: Record<string, unknown>) => q,
}))

vi.mock('@/lib/auth-helpers', async (original) => ({
  ...(await original<typeof import('@/lib/auth-helpers')>()),
  getAuthUser: vi.fn(async (requete: NextRequest) => (requete.headers.get('Authorization') ? h.user : null)),
}))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (t: string) => h.requete(clientMemoire(h.base).from(t)) } }))

const absences = await import('@/app/api/artisan-absences/route')
const creneaux = await import('@/app/api/availability/route')
const prestationsParJour = await import('@/app/api/availability-services/route')

type Corps = { data?: unknown; error?: string; code?: string; success?: boolean }
const lireReponse = async (res: Response) => ({ status: res.status, json: await res.json() as Corps })
const avecJeton = (adresse: string, init: { method?: string; body?: unknown } = {}) => new NextRequest(adresse, {
  method: init.method ?? 'GET',
  headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
  ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
})

const creerAbsence = async (ficheId = FICHE) => lireReponse(await absences.POST(avecJeton('https://vitfix.io/api/artisan-absences', {
  method: 'POST', body: { artisan_id: ficheId, start_date: '2026-12-01', end_date: '2026-12-05', reason: 'Vacances', label: '' },
})))
const supprimerAbsence = async () => lireReponse(await absences.DELETE(avecJeton(`https://vitfix.io/api/artisan-absences?id=${ABSENCE}`, { method: 'DELETE' })))
const lireAbsences = async () => lireReponse(await absences.GET(avecJeton(`https://vitfix.io/api/artisan-absences?artisan_id=${FICHE}`)))
const basculerCreneau = async (ficheId = FICHE) => lireReponse(await creneaux.POST(avecJeton('https://vitfix.io/api/availability', {
  method: 'POST', body: { artisan_id: ficheId, day_of_week: 1, slot_type: 'rdv', is_available: true },
})))
const changerHeure = async () => lireReponse(await creneaux.PUT(avecJeton('https://vitfix.io/api/availability', {
  method: 'PUT', body: { availability_id: CRENEAU, field: 'start_time', value: '09:00' },
})))
const enregistrerPrestationsParJour = async (ficheId = FICHE) => lireReponse(await prestationsParJour.POST(avecJeton('https://vitfix.io/api/availability-services', {
  method: 'POST', body: { artisan_id: ficheId, dayServices: { '1': ['prestation-1'] } },
})))

// Un compte neuf par cas : resolveCompanyId garde la société d'un compte 60 s en mémoire.
let compteur = 0
/** Compte invité dans la société de GERANT, avec ce rôle et, au besoin, des dérogations posées par le gérant. */
const invite = (role: string, derogations: Array<{ module_id: string; access_level: string }> = []) => {
  compteur += 1
  const id = `00000000-0000-4000-9400-${String(compteur).padStart(12, '0')}`
  h.user = { id, app_metadata: { role: 'pro_societe', pro_team_role: role, company_id: GERANT } }
  h.base.lignes.pro_team_members = [{ id: `membre-${id}`, user_id: id, company_id: GERANT, is_active: true }]
  h.base.lignes.pro_role_permissions = derogations.map((d) => ({ ...d, member_id: `membre-${id}`, company_id: GERANT }))
}

beforeEach(() => {
  h.base = nouvelleBase()
  h.user = { id: GERANT, app_metadata: { role: 'pro_societe' } }
  h.base.lignes.profiles_artisan = [
    { id: FICHE, user_id: GERANT, bio: 'Entreprise de rénovation.' },
    { id: AUTRE_FICHE, user_id: AUTRE_COMPTE, bio: '' },
  ]
  h.base.lignes.artisan_absences = [
    { id: ABSENCE, artisan_id: FICHE, start_date: '2026-12-20', end_date: '2026-12-22', reason: 'Intervention', label: 'Client Exemple', created_at: '2026-11-20T08:00:00Z' },
  ]
  h.base.lignes.availability = [
    { id: CRENEAU, artisan_id: FICHE, day_of_week: 2, slot_type: 'rdv', is_available: true, start_time: '08:00', end_time: '17:30' },
  ]
  h.base.inserts.artisan_absences = { id: 'absence-nouvelle', artisan_id: FICHE, start_date: '2026-12-01', end_date: '2026-12-05', reason: 'Vacances', label: '' }
})

describe('absences — compte invité dans une société BTP', () => {
  it('la secrétaire (agenda en Complet) crée une absence sur la fiche de la société', async () => {
    invite('SECRETAIRE')
    const res = await creerAbsence()
    expect(res.status).toBe(200)
    expect(appelsDe(h.base, 'artisan_absences', 'insert')[0].donnees).toMatchObject({ artisan_id: FICHE, start_date: '2026-12-01' })
  })

  it('la secrétaire supprime une absence de la société', async () => {
    invite('SECRETAIRE')
    expect((await supprimerAbsence()).status).toBe(200)
    expect(appelsDe(h.base, 'artisan_absences', 'delete')).toHaveLength(1)
  })

  it('la secrétaire lit le détail des absences de la société (motif, libellé)', async () => {
    invite('SECRETAIRE')
    const res = await lireAbsences()
    expect(res.status).toBe(200)
    expect(appelsDe(h.base, 'artisan_absences', 'select')[0].colonnes).toContain('reason')
  })

  it('agenda en Lecture (dérogation) : le détail se lit, rien ne s’écrit', async () => {
    invite('OUVRIER', [{ module_id: 'calendar', access_level: 'READ' }])
    await lireAbsences()
    expect(appelsDe(h.base, 'artisan_absences', 'select')[0].colonnes).toContain('reason')
    const res = await creerAbsence()
    expect(res.status).toBe(403)
    expect(res.json.code).toBe('aucun_droit_agenda')
  })

  it('agenda ouvert en Complet par le gérant à un ouvrier : il crée une absence', async () => {
    invite('OUVRIER', [{ module_id: 'calendar', access_level: 'FULL' }])
    expect((await creerAbsence()).status).toBe(200)
  })

  it.each(['OUVRIER', 'COMPTABLE'])('%s (agenda fermé par défaut) : refus traduisible, rien n’est écrit, dates seules à la lecture', async (role) => {
    invite(role)
    const creation = await creerAbsence()
    expect(creation.status).toBe(403)
    expect(creation.json.code).toBe('aucun_droit_agenda')
    expect(appelsDe(h.base, 'artisan_absences', 'insert')).toHaveLength(0)

    const suppression = await supprimerAbsence()
    expect(suppression.status).toBe(403)
    expect(suppression.json.code).toBe('aucun_droit_agenda')
    expect(appelsDe(h.base, 'artisan_absences', 'delete')).toHaveLength(0)

    await lireAbsences()
    expect(appelsDe(h.base, 'artisan_absences', 'select').at(-1)?.colonnes).toBe('id, artisan_id, start_date, end_date')
  })

  it('jamais la fiche d’une autre entreprise : refus d’origine, sans code', async () => {
    invite('GERANT')
    const res = await creerAbsence(AUTRE_FICHE)
    expect(res.status).toBe(403)
    expect(res.json.code).toBeUndefined()
    expect(appelsDe(h.base, 'artisan_absences', 'insert')).toHaveLength(0)
  })

  it('rattachement annoncé sans ligne d’équipe active : 409 traduisible, rien n’est écrit', async () => {
    invite('SECRETAIRE')
    h.base.lignes.pro_team_members = []
    const res = await creerAbsence()
    expect(res.status).toBe(409)
    expect(res.json.code).toBe('societe_non_resolue')
    expect(appelsDe(h.base, 'artisan_absences', 'insert')).toHaveLength(0)
  })
})

describe('absences et créneaux — ce qu’un compte invité ne peut jamais atteindre', () => {
  const ABSENCE_AILLEURS = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  const CRENEAU_AILLEURS = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
  beforeEach(() => {
    h.base.lignes.artisan_absences.push({ id: ABSENCE_AILLEURS, artisan_id: AUTRE_FICHE, start_date: '2026-12-01', end_date: '2026-12-02', reason: 'Privé', label: 'Client Ailleurs', created_at: '2026-11-20T08:00:00Z' })
    h.base.lignes.availability.push({ id: CRENEAU_AILLEURS, artisan_id: AUTRE_FICHE, day_of_week: 3, slot_type: 'rdv', is_available: true, start_time: '08:00', end_time: '17:30' })
  })

  it('supprimer une absence ou changer un créneau d’une autre entreprise : refus d’origine, rien n’est écrit', async () => {
    invite('GERANT')
    const suppression = await lireReponse(await absences.DELETE(avecJeton(`https://vitfix.io/api/artisan-absences?id=${ABSENCE_AILLEURS}`, { method: 'DELETE' })))
    expect(suppression.status).toBe(403)
    expect(suppression.json.code).toBeUndefined()
    expect(appelsDe(h.base, 'artisan_absences', 'delete')).toHaveLength(0)

    const heure = await lireReponse(await creneaux.PUT(avecJeton('https://vitfix.io/api/availability', {
      method: 'PUT', body: { availability_id: CRENEAU_AILLEURS, field: 'start_time', value: '09:00' },
    })))
    expect(heure.status).toBe(403)
    expect(heure.json.code).toBeUndefined()
    expect(appelsDe(h.base, 'availability', 'update')).toHaveLength(0)
  })

  it('lire les absences d’une autre entreprise : dates seules, comme le public', async () => {
    invite('GERANT')
    await lireReponse(await absences.GET(avecJeton(`https://vitfix.io/api/artisan-absences?artisan_id=${AUTRE_FICHE}`)))
    expect(appelsDe(h.base, 'artisan_absences', 'select').at(-1)?.colonnes).toBe('id, artisan_id, start_date, end_date')
  })

  it('rôle d’équipe inconnu : aucun droit, refus traduisible', async () => {
    invite('STAGIAIRE')
    const res = await creerAbsence()
    expect(res.status).toBe(403)
    expect(res.json.code).toBe('aucun_droit_agenda')
    expect(appelsDe(h.base, 'artisan_absences', 'insert')).toHaveLength(0)
  })

  it('ligne d’équipe illisible (panne) : 503 « réessayez » avec Retry-After, rien n’est ouvert ni écrit', async () => {
    invite('SECRETAIRE')
    h.base.erreurs['pro_team_members.select'] = { message: 'délai dépassé' }
    const res = await absences.POST(avecJeton('https://vitfix.io/api/artisan-absences', {
      method: 'POST', body: { artisan_id: FICHE, start_date: '2026-12-01', end_date: '2026-12-05', reason: 'Vacances', label: '' },
    }))
    expect(res.status).toBe(503)
    expect(res.headers.get('Retry-After')).toBe('5')
    expect((await res.json() as Corps).code).toBe('perimetre_illisible')
    expect(appelsDe(h.base, 'artisan_absences', 'insert')).toHaveLength(0)
  })

  it('compte invité qui a sa propre fiche : il garde le refus d’origine sur la fiche de la société', async () => {
    invite('SECRETAIRE')
    h.base.lignes.profiles_artisan.push({ id: '99999999-9999-4999-8999-999999999999', user_id: h.user?.id, bio: '' })
    for (const res of [await creerAbsence(), await basculerCreneau()]) {
      expect(res.status).toBe(403)
      expect(res.json.code).toBeUndefined()
    }
    expect(appelsDe(h.base, 'artisan_absences', 'insert')).toHaveLength(0)
    expect(appelsDe(h.base, 'availability', 'insert')).toHaveLength(0)
  })
})

describe('absences — artisan et gérant titulaire : chemin d’origine', () => {
  it('le gérant crée, supprime et lit le détail sur sa fiche', async () => {
    expect((await creerAbsence()).status).toBe(200)
    expect((await supprimerAbsence()).status).toBe(200)
    await lireAbsences()
    expect(appelsDe(h.base, 'artisan_absences', 'select').at(-1)?.colonnes).toContain('reason')
  })

  it('suppression : une panne de lecture répond 500, pas « introuvable » (l’agenda retirerait l’absence de l’écran)', async () => {
    h.base.erreurs['artisan_absences.select'] = { code: '57014', message: 'délai dépassé' } as { message: string }
    const res = await supprimerAbsence()
    expect(res.status).toBe(500)
    expect(appelsDe(h.base, 'artisan_absences', 'delete')).toHaveLength(0)
  })

  it('suppression d’une absence introuvable (PGRST116) : 404, comme avant', async () => {
    h.base.erreurs['artisan_absences.select'] = { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } as { message: string }
    expect((await supprimerAbsence()).status).toBe(404)
  })

  it('un artisan sur la fiche d’un autre : 403 d’origine, sans lecture d’équipe', async () => {
    h.user = { id: AUTRE_COMPTE, app_metadata: { role: 'artisan' } }
    const res = await creerAbsence(FICHE)
    expect(res.status).toBe(403)
    expect(res.json.code).toBeUndefined()
    expect(appelsDe(h.base, 'pro_team_members')).toHaveLength(0)
  })
})

describe('créneaux et prestations par jour — compte invité dans une société BTP', () => {
  it('la secrétaire (horaires en Complet) règle un créneau, une heure et les prestations par jour de la société', async () => {
    invite('SECRETAIRE')
    expect((await basculerCreneau()).status).toBe(200)
    expect(appelsDe(h.base, 'availability', 'insert')[0].donnees).toMatchObject({ artisan_id: FICHE, day_of_week: 1 })

    expect((await changerHeure()).status).toBe(200)
    expect(appelsDe(h.base, 'availability', 'update')[0].donnees).toEqual({ start_time: '09:00' })

    expect((await enregistrerPrestationsParJour()).status).toBe(200)
    const ecriture = appelsDe(h.base, 'profiles_artisan', 'update')[0]
    expect(ecriture.eq).toContainEqual(['id', FICHE])
    expect(String((ecriture.donnees as { bio: string }).bio)).toContain('<!--DS:')
  })

  it.each(['OUVRIER', 'COMPTABLE'])('%s (horaires fermés par défaut) : refus traduisible, rien n’est écrit', async (role) => {
    invite(role)
    for (const res of [await basculerCreneau(), await changerHeure(), await enregistrerPrestationsParJour()]) {
      expect(res.status).toBe(403)
      expect(res.json.code).toBe('aucun_droit_horaires')
    }
    expect(appelsDe(h.base, 'availability').filter((a) => a.op !== 'select')).toHaveLength(0)
    expect(appelsDe(h.base, 'profiles_artisan', 'update')).toHaveLength(0)
  })

  it('l’agenda en Complet n’ouvre pas les horaires', async () => {
    invite('OUVRIER', [{ module_id: 'calendar', access_level: 'FULL' }])
    const res = await basculerCreneau()
    expect(res.status).toBe(403)
    expect(res.json.code).toBe('aucun_droit_horaires')
  })

  it('jamais la fiche d’une autre entreprise : refus d’origine, sans code', async () => {
    invite('GERANT')
    for (const res of [await basculerCreneau(AUTRE_FICHE), await enregistrerPrestationsParJour(AUTRE_FICHE)]) {
      expect(res.status).toBe(403)
      expect(res.json.code).toBeUndefined()
    }
    expect(appelsDe(h.base, 'availability', 'insert')).toHaveLength(0)
    expect(appelsDe(h.base, 'profiles_artisan', 'update')).toHaveLength(0)
  })
})

// Relevé du 23/12/2026 : lu comme une ligne unique, un jour à deux plages passait pour absent, et une lecture en échec
// aussi. Chaque clic ajoutait alors une plage : le jour ne se fermait plus.
describe('créneaux — jour déjà enregistré', () => {
  const SECONDE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  const basculerMardi = async (etat?: boolean) => lireReponse(await creneaux.POST(avecJeton('https://vitfix.io/api/availability', {
    method: 'POST', body: { artisan_id: FICHE, day_of_week: 2, slot_type: 'rdv', is_available: etat },
  })))

  beforeEach(() => { h.base.lignes.availability.unshift({ ...h.base.lignes.availability[0], id: SECONDE, is_available: false }) })

  it.each([
    ['fermeture demandée', false, false],
    ['ouverture demandée', true, true],
    ['sans état demandé, une plage encore ouverte', undefined, false],
  ])('deux plages, %s : les deux changent, aucune n’est ajoutée', async (_cas, etat, attendu) => {
    expect((await basculerMardi(etat)).status).toBe(200)
    const [ecriture] = appelsDe(h.base, 'availability', 'update')
    expect(ecriture.donnees).toEqual({ is_available: attendu })
    expect(ecriture.in).toEqual([['id', [SECONDE, CRENEAU]]])
    expect(appelsDe(h.base, 'availability', 'insert')).toHaveLength(0)
  })

  // À la première ouverture, l'écran demande les créneaux par défaut qui manquaient à sa lecture. Ceux que Fixy avait
  // écrits entre-temps étaient remplacés.
  it('créneau par défaut demandé pour un jour déjà réglé : il reste tel quel', async () => {
    const res = await lireReponse(await creneaux.POST(avecJeton('https://vitfix.io/api/availability', {
      method: 'POST', body: { artisan_id: FICHE, day_of_week: 2, slot_type: 'rdv', is_available: true, start_time: '08:00', end_time: '17:30', si_absent: true },
    })))
    expect(res.status).toBe(200)
    expect((res.json.data as { id: string }).id).toBe(SECONDE)
    expect(appelsDe(h.base, 'availability').filter((a) => a.op !== 'select')).toHaveLength(0)
  })

  it('créneau par défaut demandé pour un jour sans créneau : créé, sans la consigne dans la ligne', async () => {
    const res = await lireReponse(await creneaux.POST(avecJeton('https://vitfix.io/api/availability', {
      method: 'POST', body: { artisan_id: FICHE, day_of_week: 6, slot_type: 'visite', is_available: false, start_time: '14:00', end_time: '17:30', si_absent: true },
    })))
    expect(res.status).toBe(200)
    const [ajout] = appelsDe(h.base, 'availability', 'insert')
    expect(ajout.donnees).toEqual({ artisan_id: FICHE, day_of_week: 6, slot_type: 'visite', is_available: false, start_time: '14:00', end_time: '17:30' })
  })

  it('lecture en échec : 500, rien n’est écrit', async () => {
    h.base.erreurs['availability.select'] = { message: 'délai dépassé' }
    expect((await basculerMardi(false)).status).toBe(500)
    expect(appelsDe(h.base, 'availability').filter((a) => a.op !== 'select')).toHaveLength(0)
  })
})

describe('prestations par jour — lecture', () => {
  const lire = async () => lireReponse(await prestationsParJour.GET(avecJeton(`https://vitfix.io/api/availability-services?artisan_id=${FICHE}`)))
  afterEach(() => { h.requete = (q) => q })

  // Démonstration, gestionnaire : ces comptes ouvrent le tableau de bord sans fiche. Une erreur leur annonçait des
  // horaires non chargés à chaque ouverture de l'agenda.
  it('compte sans fiche : aucun réglage, pas une panne', async () => {
    h.base.lignes.profiles_artisan = []
    // Comme PostgREST, contrairement à la base simulée : `.single()` sans ligne est une erreur.
    h.requete = (q) => Object.assign(q, { single: async () => ({ data: null, error: { code: 'PGRST116', message: 'no rows' } }) })
    expect(await lire()).toEqual({ status: 200, json: { data: {} } })
  })

  it('panne de la base : 500, l’écran ne la prend pas pour un réglage vide', async () => {
    h.base.erreurs['profiles_artisan.select'] = { message: 'délai dépassé' }
    expect((await lire()).status).toBe(500)
  })
})

describe('créneaux et prestations par jour — artisan et gérant titulaire : chemin d’origine', () => {
  it('le gérant règle ses créneaux et ses prestations par jour', async () => {
    expect((await basculerCreneau()).status).toBe(200)
    expect((await changerHeure()).status).toBe(200)
    expect((await enregistrerPrestationsParJour()).status).toBe(200)
  })

  it('un artisan sur la fiche d’un autre : 403 d’origine, sans lecture d’équipe', async () => {
    h.user = { id: AUTRE_COMPTE, app_metadata: { role: 'artisan' } }
    for (const res of [await basculerCreneau(FICHE), await changerHeure(), await enregistrerPrestationsParJour(FICHE)]) {
      expect(res.status).toBe(403)
      expect(res.json.code).toBeUndefined()
    }
    expect(appelsDe(h.base, 'pro_team_members')).toHaveLength(0)
  })
})
