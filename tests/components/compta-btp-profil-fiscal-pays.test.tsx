// tests/components/compta-btp-profil-fiscal-pays.test.tsx — Contabilidade IA, onglet « Perfil fiscal » : le pays, le
// type de société et le régime de TVA sont ceux de la société (sa fiche), pas ceux de la langue de l'écran.
//
// Constat de Frédéric du 28/11/2026 : VITFIX CONSTRUÇÕES, société portugaise ouverte sur /pt/pro/dashboard, lisait
// « França », « SARL (França) » et « Regime real normal (França) ». Le pays venait du cookie de langue (resté au
// français), la colonne statut_juridique valait « sarl » par défaut, et le champ « País » ne s'enregistrait jamais
// (settings_btp n'a pas de colonne pays : l'API refusait toute la modification). Le vrai hook useBTPSettings tourne
// ici, devant un faux serveur.

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Artisan } from '@/lib/types'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })), onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })) } },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
const ecran = vi.hoisted(() => ({ langue: 'pt' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => ecran.langue }))

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

/** Ligne settings_btp telle qu'en base : statut « sarl » (défaut de la colonne), ni pays ni type de société. */
const LIGNE_EN_BASE = {
  owner_id: 'u-1', salaire_patron_mensuel: 0, salaire_patron_type: 'net', statut_juridique: 'sarl', regime_tva: 'reel_normal',
  taux_is: 21, taux_cotisations_patron: 24, frais_fixes_mensuels: [], objectif_marge_pct: 20, amortissements_mensuels: 0,
  charges_patronales_pct: 24, cout_horaire_ouvrier: 10, cout_horaire_chef_chantier: 16, cout_horaire_conducteur: 22,
  depot_rayon_m: 100, geo_pointage_enabled: false, devise: 'EUR',
}

/** Valeurs de statut_juridique admises par la base : contrainte CHECK de la migration donnée. */
function valeursAdmises(migration: string): string[] {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations', migration), 'utf8')
  const liste = sql.match(/statut_juridique\s+in\s*\(([^)]*)\)/i)?.[1] ?? ''
  return [...liste.matchAll(/'([a-z_]+)'/g)].map(m => m[1])
}
const AVANT_20261128N = valeursAdmises('030_compta_btp_avancee.sql')
const APRES_20261128N = valeursAdmises('20261128n_settings_btp_types_societe.sql')

let envois: Array<{ table: string; action: string; data: Record<string, unknown> }>
/** Contrainte appliquée par le faux serveur, comme la base (la route traduit son refus 23514 en 400). */
let admises: string[]

// Premier chargement du composant (transformation de tout son graphe) : long sur un poste lent, fait une fois ici.
beforeAll(async () => { await import('@/components/dashboard/ComptaBTPSection') }, 120_000)

beforeEach(() => {
  envois = []
  admises = APRES_20261128N
  vi.resetModules() // le cache des réglages vit dans le module : chaque cas repart de zéro
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body))
      envois.push(corps)
      const statut = corps.data?.statut_juridique
      if (statut !== undefined && !admises.includes(statut)) {
        return json({ error: 'Enregistrement refusé : valeur non autorisée pour statut_juridique.' }, 400)
      }
      return json({ settings: corps.data })
    }
    const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') ?? ''
    return json(table === 'settings' ? { settings: LIGNE_EN_BASE } : { [table]: [] })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  document.cookie = 'locale=; max-age=0'
})

const SOCIETE_PT = { id: 'a-1', user_id: 'u-1', company_name: 'Construções Ribeiro, Lda', language: 'pt', legal_form: 'Sociedade por Quotas' } as unknown as Artisan
const SOCIETE_FR = { id: 'a-2', user_id: 'u-1', company_name: 'Bâtiment Sud, SARL', language: 'fr', legal_form: 'SARL' } as unknown as Artisan

/** Monte la Compta, ouvre l'onglet du profil fiscal et rend ses trois sélecteurs (pays, type de société, régime). */
async function ouvrirProfil(artisan: Artisan) {
  const { ComptaBTPSection } = await import('@/components/dashboard/ComptaBTPSection')
  render(<ComptaBTPSection artisan={artisan} orgRole="pro_societe" />)
  fireEvent.click(await screen.findByRole('button', { name: ecran.langue === 'pt' ? /Perfil fiscal/ : /Profil patron/ }))
  const selecteur = (libelle: string) => {
    const s = screen.getByText(libelle).parentElement?.querySelector('select')
    if (!s) throw new Error(`sélecteur « ${libelle} » introuvable`)
    return s
  }
  const libelles = ecran.langue === 'pt' ? ['País', 'Tipo de empresa', 'Regime de IVA'] : ['Pays', 'Type de société', 'Régime de TVA']
  // Le pays des réglages arrive avec leur lecture : on attend la ligne lue (taux d'IRC enregistré).
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes('table=settings'))).toBe(true))
  const [pays, type, regime] = libelles.map(selecteur)
  return { pays, type, regime, options: (s: HTMLSelectElement) => [...s.options].map(o => o.textContent) }
}

describe('Contabilidade IA — profil fiscal d’une société portugaise', () => {
  it('écran en portugais, cookie de langue resté au français : Portugal, Lda et régimes d’IVA portugais', async () => {
    ecran.langue = 'pt'
    document.cookie = 'locale=fr; path=/'
    const { pays, type, regime, options } = await ouvrirProfil(SOCIETE_PT)

    await waitFor(() => expect(pays).toHaveValue('PT'))
    expect(pays).toBeDisabled()
    expect(type).toHaveValue('lda')
    expect(options(type)).toContain('Sociedade por Quotas (Lda.)')
    expect(options(type).join(' ')).not.toMatch(/França|SARL/)
    expect(regime).toHaveValue('reel_normal')
    expect(options(regime)).toEqual(['Regime normal', 'Regime especial de isenção (art. 53.º do CIVA)'])
  })

  it('écran en français : la société reste portugaise (libellés français des formes et régimes portugais)', async () => {
    ecran.langue = 'fr'
    document.cookie = 'locale=fr; path=/'
    const { pays, type, regime, options } = await ouvrirProfil(SOCIETE_PT)

    await waitFor(() => expect(pays).toHaveValue('PT'))
    expect(type).toHaveValue('lda')
    expect(options(type)).toContain('LDA (Sociedade por Quotas)')
    expect(options(regime)).toEqual(['Régime normal de TVA (Portugal)', 'Régime d’exonération, art. 53 du Código do IVA (Portugal)'])
  })

  it('choix d’un autre type : seule la colonne statut_juridique part au serveur (ni country ni company_type)', async () => {
    ecran.langue = 'pt'
    const { type } = await ouvrirProfil(SOCIETE_PT)
    await waitFor(() => expect(type).toHaveValue('lda'))

    fireEvent.change(type, { target: { value: 'lda_unipessoal' } })

    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0].table).toBe('settings_btp')
    expect(envois[0].data.statut_juridique).toBe('lda_unipessoal')
    expect(envois[0].data).not.toHaveProperty('company_type')
    expect(envois[0].data).not.toHaveProperty('country')
    expect(type).toHaveValue('lda_unipessoal')
  })

  it('base sans la migration 20261128n (contrainte de la 030) : refus affiché, la forme d’avant revient', async () => {
    ecran.langue = 'pt'
    admises = AVANT_20261128N
    expect(admises).not.toContain('lda_unipessoal')
    const { type } = await ouvrirProfil(SOCIETE_PT)
    const { toast } = await import('sonner')
    await waitFor(() => expect(type).toHaveValue('lda'))

    fireEvent.change(type, { target: { value: 'lda_unipessoal' } })

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Enregistrement refusé : valeur non autorisée pour statut_juridique.', expect.anything()))
    await waitFor(() => expect(type).toHaveValue('lda'))
  })
})

describe('Contabilidade IA — profil fiscal d’une société française', () => {
  it('écran en portugais avec cookie portugais : France, SARL (França), régimes français', async () => {
    ecran.langue = 'pt'
    document.cookie = 'locale=pt; path=/'
    const { pays, type, regime, options } = await ouvrirProfil(SOCIETE_FR)

    await waitFor(() => expect(pays).toHaveValue('FR'))
    expect(type).toHaveValue('sarl')
    expect(options(type)).toContain('SARL (França)')
    expect(options(type).join(' ')).not.toMatch(/Quotas|Lda/)
    expect(options(regime)).toEqual(['Regime real normal (França)', 'Regime real simplificado (França)', 'Franquia de IVA (França)', 'Mini-real (França)'])
  })

  it('écran en français : inchangé (France, SARL, réel normal)', async () => {
    ecran.langue = 'fr'
    const { pays, type, regime, options } = await ouvrirProfil(SOCIETE_FR)

    await waitFor(() => expect(pays).toHaveValue('FR'))
    expect(type).toHaveValue('sarl')
    expect(regime).toHaveValue('reel_normal')
    expect(options(regime)).toEqual(['Réel normal', 'Réel simplifié', 'Franchise de TVA', 'Mini-réel'])
  })
})

describe('Fiche sans langue connue : repli d’avant sur le cookie de langue', () => {
  it('cookie portugais : Portugal', async () => {
    ecran.langue = 'pt'
    document.cookie = 'locale=pt; path=/'
    const { pays } = await ouvrirProfil({ id: 'a-3', user_id: 'u-1', company_name: 'Sem língua' } as unknown as Artisan)
    await waitFor(() => expect(pays).toHaveValue('PT'))
  })
})
