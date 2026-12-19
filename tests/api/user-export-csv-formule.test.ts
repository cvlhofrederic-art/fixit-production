// @vitest-environment node
// tests/api/user-export-csv-formule.test.ts — GET /api/user/export-csv (test d'intrusion du 18/12/2026, constat F5).
// Nom, téléphone et notes d'une réservation sont saisis par le client et l'export s'ouvre dans l'Excel de l'artisan :
//   - une cellule qui commence par =, +, -, @, une tabulation ou un retour chariot sort préfixée d'une apostrophe, de
//     même que chaque morceau qui suit un « ; » ou un retour à la ligne : Excel réglé en français ou en portugais coupe
//     ce fichier au « ; » et n'y reconnaît pas les guillemets (relecture par tests/helpers/lecteur-csv.ts) ;
//   - les guillemets restent doublés ;
//   - un montant négatif reste un nombre.
// Données fictives seulement.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { cellulesFormules, cellulesLues } from '../helpers/lecteur-csv'

type Ligne = Record<string, unknown>

const h = vi.hoisted(() => {
  const etat = {
    user: null as null | { id: string },
    profils: [] as Ligne[],
    bookings: [] as Ligne[],
    utilisateurs: {} as Record<string, { id: string; email: string; user_metadata: Record<string, unknown> }>,
  }
  const from = (table: string) => {
    const filtres: Array<(l: Ligne) => boolean> = []
    const lignes = (): Ligne[] => {
      const source = table === 'profiles_artisan' ? etat.profils : table === 'bookings' ? etat.bookings : []
      return source.filter((l) => filtres.every((f) => f(l)))
    }
    const b: Record<string, unknown> = {}
    b.select = () => b
    b.eq = (c: string, v: unknown) => { filtres.push((l) => l[c] === v); return b }
    b.in = (c: string, v: unknown[]) => { filtres.push((l) => v.includes(l[c])); return b }
    b.order = () => b
    b.single = async () => {
      const [premiere] = lignes()
      return premiere ? { data: premiere, error: null } : { data: null, error: { message: 'no rows' } }
    }
    b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve({ data: lignes(), error: null }).then(ok, ko)
    return b
  }
  return { etat, from }
})

vi.mock('@/lib/auth-helpers', () => ({ getAuthUser: vi.fn(async () => h.etat.user) }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: {
    from: (t: string) => h.from(t),
    auth: {
      admin: {
        getUserById: async (id: string) => {
          const user = h.etat.utilisateurs[id] ?? null
          return { data: { user }, error: user ? null : { message: 'absent' } }
        },
      },
    },
  },
}))

const { GET } = await import('@/app/api/user/export-csv/route')

const USER = '550e8400-e29b-41d4-a716-446655440000'
const ARTISAN = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const CLIENT = 'c1000000-0000-4000-8000-000000000001'
const CREE_LE = '2026-12-01T12:00:00Z'
const JOUR = new Date(CREE_LE).toLocaleDateString('fr-FR')
/** Nom du client tel qu'il l'a saisi, puis la cellule attendue : apostrophe, guillemets doublés. */
const NOM_PIEGE = '=HYPERLINK("http://exemple.invalid","Cliquez")'
const CELLULE_NOM = '"\'=HYPERLINK(""http://exemple.invalid"",""Cliquez"")"'

/** Lignes du CSV exporté (le BOM, s'il reste après décodage, est retiré). */
const exporter = async (type: string) => {
  const res = await GET(new NextRequest(`https://vitfix.io/api/user/export-csv?type=${type}`, { headers: { Authorization: 'Bearer tok' } }))
  expect(res.status).toBe(200)
  expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8')
  return (await res.text()).replace(/^﻿/, '').split('\n')
}

beforeEach(() => {
  h.etat.user = { id: USER }
  h.etat.profils = [{ id: ARTISAN, user_id: USER }]
  h.etat.bookings = [{
    id: 'b1', artisan_id: ARTISAN, client_id: CLIENT, booking_date: '2026-12-02', booking_time: '09:00:00', status: 'completed',
    notes: '@SOMME(A1:A2);=1+1\r=2+2', price_ttc: -12.5, created_at: CREE_LE, services: { name: 'Plomberie' },
  }]
  h.etat.utilisateurs = {
    [CLIENT]: { id: CLIENT, email: 'client@example.com', user_metadata: { full_name: NOM_PIEGE, phone: '+33 6 00 00 00 00' } },
  }
})

describe('GET /api/user/export-csv — injection de formule (F5)', () => {
  it('clients : nom =HYPERLINK et téléphone +33 neutralisés, guillemets doublés', async () => {
    expect(await exporter('clients')).toEqual([
      'nom,email,telephone,service,premiere_reservation,nb_reservations',
      `${CELLULE_NOM},client@example.com,'+33 6 00 00 00 00,Plomberie,${JOUR},1`,
    ])
  })

  it('réservations : notes @… avec « ; » et retour chariot entre guillemets, prix négatif intact', async () => {
    expect(await exporter('bookings')).toEqual([
      'date,creneau,client,email,telephone,service,statut,prix_ttc,notes,cree_le',
      `2026-12-02,09:00,${CELLULE_NOM},client@example.com,'+33 6 00 00 00 00,Plomberie,completed,-12.5,"'@SOMME(A1:A2);'=1+1\r'=2+2",${JOUR}`,
    ])
  })

  it.each([';', ','])('relu au séparateur « %s » : aucune cellule ne commence par une formule', async (separateur) => {
    // Après le second « ; », le guillemet doublé à l'écriture ouvre une cellule « "" » à laquelle le tableur colle la suite.
    h.etat.utilisateurs[CLIENT].user_metadata.phone = 'x;=HYPERLINK(CHAR(104)&A2);"=1+1&"'
    for (const type of ['clients', 'bookings']) {
      expect(cellulesFormules((await exporter(type)).join('\n'), separateur)).toEqual([])
    }
  })

  it('Excel réglé sur le « ; » (tout en colonne A), puis « Convertir » à la virgule : aucune formule', async () => {
    h.etat.utilisateurs[CLIENT].user_metadata.full_name = '"=1+1"'
    h.etat.utilisateurs[CLIENT].user_metadata.phone = ' "@SOMME(A1:A2)"'
    for (const type of ['clients', 'bookings']) {
      const colonneA = cellulesLues((await exporter(type)).join('\n'), ';')
      expect(colonneA.flatMap((cellule) => cellulesFormules(cellule, ','))).toEqual([])
    }
  })

  it('revenus : montants négatifs restés des nombres', async () => {
    expect(await exporter('revenue')).toEqual([
      'mois,nb_reservations,revenu_total,revenu_moyen',
      '2026-12,1,-12.50,-12.50',
    ])
  })
})
