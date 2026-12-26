// @vitest-environment node
/**
 * « Mon activité » du tableau de bord pro (/api/stats/resume), 23/12/2026 : le mois, la semaine et le prochain chantier
 * partent du jour de l'utilisateur, envoyé par son navigateur, pas de celui du serveur, à l'heure UTC. Le nombre de jours
 * avant le prochain chantier se compte de date à date : compté depuis l'heure, il annonçait un jour de trop chaque matin.
 * Base et session simulées, aucune donnée réelle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { dansLeFuseau } from '../helpers/fuseau'

const h = vi.hoisted(() => ({
  /** Filtres posés sur la base : « gte(booking_date, 2027-01-01) ». */
  filtres: [] as string[],
  prochain: null as string | null,
}))

vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [] }) }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'compte-exemple' } } }) } }) }))
vi.mock('@/lib/supabase-server', () => {
  const requete = (table: string) => {
    const chaine: Record<string, unknown> = {}
    for (const methode of ['select', 'eq', 'neq', 'not', 'in', 'gte', 'lte', 'order', 'limit']) {
      chaine[methode] = (...args: unknown[]) => {
        h.filtres.push(`${methode}(${args.join(', ')})`)
        return chaine
      }
    }
    chaine.maybeSingle = async () => ({ data: table === 'bookings' ? h.prochain && { booking_date: h.prochain } : { id: 'fiche-exemple' } })
    chaine.then = (suite: (v: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(suite)
    return chaine
  }
  return { supabaseAdmin: { from: requete } }
})

const { GET } = await import('@/app/api/stats/resume/route')

async function resume(parametres: string) {
  h.filtres = []
  const reponse = await GET(new NextRequest(`https://vitfix.io/api/stats/resume?${parametres}`))
  expect(reponse.status).toBe(200)
  return reponse.json()
}

/** Un seul filtre attendu au 31 décembre, jour du serveur : la fin du mois précédent, à laquelle on se compare. */
const filtresAuJourDuServeur = () => h.filtres.filter((filtre) => filtre.includes('2026-12-31'))

afterEach(() => { vi.useRealTimers() })

describe('« Mon activité » : date du jour de l’utilisateur', () => {
  dansLeFuseau('UTC')
  beforeEach(() => {
    h.prochain = null
    // Le Worker, à l'heure UTC, est encore le jeudi 31 décembre ; à Paris, il est 0 h 30 le vendredi 1er janvier.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00Z') })
  })

  it('mois, année, semaine et prochain chantier partent de la date envoyée', async () => {
    const mois = await resume('periode=mois_en_cours&aujourdhui=2027-01-01')
    expect(mois.resume.mois_en_cours.label).toBe('janvier 2027')
    expect(mois.resume.calcule_le).toBe('2026-12-31T23:30:00.000Z')
    expect(h.filtres).toEqual(expect.arrayContaining([
      'gte(booking_date, 2027-01-01)', 'lte(booking_date, 2027-01-01)', // le mois, jusqu'à aujourd'hui
      'gte(booking_date, 2026-12-28)', 'lte(booking_date, 2027-01-03)', // la semaine, du lundi au dimanche
      'lte(created_at, 2026-12-25T23:59:59)', 'lte(booking_date, 2026-12-29)', // relances : 7 et 3 jours
    ]))
    expect(filtresAuJourDuServeur()).toEqual(['lte(booking_date, 2026-12-31)'])
    expect((await resume('periode=mois_precedent&aujourdhui=2027-01-01')).resume.mois_en_cours.label).toBe('décembre 2026')
    expect((await resume('periode=annee_en_cours&aujourdhui=2027-01-01')).resume.mois_en_cours.label).toBe('année 2027')
    expect(filtresAuJourDuServeur()).toEqual(['lte(booking_date, 2026-12-31)'])
  })

  it('sans date, ou mal formée : celle du serveur', async () => {
    for (const parametres of ['periode=mois_en_cours', 'periode=mois_en_cours&aujourdhui=2027-02-31', 'periode=mois_en_cours&aujourdhui=demain']) {
      expect((await resume(parametres)).resume.mois_en_cours.label).toBe('décembre 2026')
    }
  })
})

describe('« Mon activité » : jours avant le prochain chantier', () => {
  dansLeFuseau('UTC')

  it.each(['06:00', '11:59', '12:01', '22:00'])('le 4 janvier 2027 à %s UTC, un chantier le lundi 11 est dans 7 jours', async (heure) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`2027-01-04T${heure}:00Z`) })
    h.prochain = '2027-01-11'
    const { resume: chiffres, phrases } = await resume('periode=mois_en_cours&aujourdhui=2027-01-04')
    expect(chiffres.agenda.prochain_chantier_dans_jours).toBe(7)
    expect(phrases.phrases_details).toContain('Prochain chantier dans 7 jours.')
  })

  it('le dimanche 10 au matin : un chantier du jour est dans 0 jour, celui du lundi 11 est « demain »', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T08:00:00Z') })
    h.prochain = '2027-01-10'
    expect((await resume('periode=mois_en_cours&aujourdhui=2027-01-10')).resume.agenda.prochain_chantier_dans_jours).toBe(0)
    h.prochain = '2027-01-11'
    expect((await resume('periode=mois_en_cours&aujourdhui=2027-01-10')).phrases.phrases_details).toContain('Prochain chantier demain.')
  })
})
