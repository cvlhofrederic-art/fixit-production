// tests/components/compta-btp-profil-fiscal-pays.test.tsx — Contabilidade IA, onglet « Perfil fiscal » : le pays, le
// type de société et le régime de TVA sont ceux de la société (sa fiche), pas ceux de la langue de l'écran.
//
// Constat de Frédéric du 28/11/2026 : VITFIX CONSTRUÇÕES, société portugaise ouverte sur /pt/pro/dashboard, lisait
// « França », « SARL (França) » et « Regime real normal (França) ». Le pays venait du cookie de langue (resté au
// français), la colonne statut_juridique valait « sarl » par défaut, et le champ « País » ne s'enregistrait jamais
// (settings_btp n'a pas de colonne pays : l'API refusait toute la modification). Le vrai hook useBTPSettings tourne
// ici, devant un faux serveur.

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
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

/**
 * Ligne settings_btp telle qu'en base : statut « sarl » et taux 25/45/45 (défauts des colonnes, jamais saisis), ni pays
 * ni type de société. Le salaire (3 210) est la marque de la ligne lue : tant qu'il n'est pas affiché, l'écran montre
 * encore les valeurs par défaut du hook.
 */
const LIGNE_EN_BASE = {
  owner_id: 'u-1', salaire_patron_mensuel: 3210, salaire_patron_type: 'net', statut_juridique: 'sarl', regime_tva: 'reel_normal',
  taux_is: 25, taux_cotisations_patron: 45, frais_fixes_mensuels: [], objectif_marge_pct: 20, amortissements_mensuels: 0,
  charges_patronales_pct: 45, cout_horaire_ouvrier: 10, cout_horaire_chef_chantier: 16, cout_horaire_conducteur: 22,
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
/** Ligne renvoyée par GET /api/btp?table=settings (null : la société n'a encore rien enregistré). */
let ligneServeur: Record<string, unknown> | null
/** Contrainte appliquée par le faux serveur, comme la base (la route traduit son refus 23514 en 400). */
let admises: string[]

// Premier chargement du composant (transformation de tout son graphe) : long sur un poste lent, fait une fois ici.
// L'IRC suit l'année en cours (lib/fiscalite-pt.ts) : les attentes sont celles de 2026.
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-29T12:00:00Z'))
  await import('@/components/dashboard/ComptaBTPSection')
}, 120_000)
afterAll(() => { vi.useRealTimers() })

beforeEach(() => {
  envois = []
  ligneServeur = LIGNE_EN_BASE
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
    return json(table === 'settings' ? { settings: ligneServeur } : { [table]: [] })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  document.cookie = 'locale=; max-age=0'
})

const SOCIETE_PT = { id: 'a-1', user_id: 'u-1', company_name: 'Construções Ribeiro, Lda', language: 'pt', legal_form: 'Sociedade por Quotas' } as unknown as Artisan
const SOCIETE_FR = { id: 'a-2', user_id: 'u-1', company_name: 'Bâtiment Sud, SARL', language: 'fr', legal_form: 'SARL' } as unknown as Artisan
const SOCIETE_FR_SAS = { id: 'a-4', user_id: 'u-1', company_name: 'Rénovation Nord, SAS', language: 'fr', legal_form: 'SAS' } as unknown as Artisan
/** Fiche portugaise sans forme juridique reconnue : le sélecteur du type reste ouvert. */
const SOCIETE_PT_SANS_FORME = { id: 'a-5', user_id: 'u-1', company_name: 'Obras Exemplo', language: 'pt', legal_form: '' } as unknown as Artisan

/** Valeur du champ numérique placé sous ce libellé. */
const champ = (libelle: RegExp) => screen.getByText(libelle).parentElement?.querySelector('input')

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
  // Les réglages calculés dépendent de la ligne lue : on attend qu'elle soit affichée (son salaire de 3 210).
  if (ligneServeur) await waitFor(() => expect(champ(ecran.langue === 'pt' ? /Salário mensal/ : /Salaire mensuel/)).toHaveValue(3210))
  else await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes('table=settings'))).toBe(true))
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
    expect(type).toBeDisabled() // forme juridique de la fiche : elle fait foi
    expect(options(type)).toContain('Sociedade por Quotas (Lda.)')
    expect(options(type).join(' ')).not.toMatch(/França|SARL/)
    expect(regime).toHaveValue('reel_normal')
    expect(options(regime)).toEqual(['Regime normal', 'Regime especial de isenção (art. 53.º do CIVA, volume de negócios do ano anterior até 15 000 €)'])
    // Taux jamais saisis (anciens défauts 21/24/24) : IRC 2026 de la Lda, 19 %
    expect(champ(/Taxa de IRC/)).toHaveValue(19)
    expect(champ(/Contribuições patronais/)).toHaveValue(24)
  })

  it('écran en français : la société reste portugaise (libellés français des formes et régimes portugais)', async () => {
    ecran.langue = 'fr'
    document.cookie = 'locale=fr; path=/'
    const { pays, type, regime, options } = await ouvrirProfil(SOCIETE_PT)

    await waitFor(() => expect(pays).toHaveValue('PT'))
    expect(type).toHaveValue('lda')
    expect(options(type)).toContain('LDA (Sociedade por Quotas)')
    expect(champ(/Taux IRC/)).toHaveValue(19) // l'impôt de la fiche, pas l'IS
    fireEvent.click(screen.getByRole('button', { name: /Frais fixes/ }))
    expect(screen.getByPlaceholderText('ex: Assurance responsabilité civile')).toBeVisible() // pas la décennale
    expect(options(regime)).toEqual(['Régime normal de TVA (Portugal)', 'Exonération, art. 53 du Código do IVA (Portugal, chiffre d’affaires de l’année précédente jusqu’à 15 000 €)'])
  })

  it('fiche sans forme reconnue, choix d’un autre type : ni country ni company_type ne partent au serveur', async () => {
    ecran.langue = 'pt'
    const { type } = await ouvrirProfil(SOCIETE_PT_SANS_FORME)
    expect(type).not.toBeDisabled()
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
    const { type } = await ouvrirProfil(SOCIETE_PT_SANS_FORME)
    const { toast } = await import('sonner')
    await waitFor(() => expect(type).toHaveValue('lda'))

    fireEvent.change(type, { target: { value: 'lda_unipessoal' } })

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Enregistrement refusé : valeur non autorisée pour statut_juridique.', expect.anything()))
    await waitFor(() => expect(type).toHaveValue('lda'))
  })
})

describe('Contabilidade IA — saisie d’un seul taux sous des taux jamais saisis', () => {
  it('Lda aux défauts de la base : l’IRC saisi part avec les taux calculés, « Contribuições » reste à 24', async () => {
    ecran.langue = 'pt'
    await ouvrirProfil(SOCIETE_PT)
    expect(champ(/Contribuições patronais/)).toHaveValue(24)

    fireEvent.change(champ(/Taxa de IRC/) as HTMLInputElement, { target: { value: '17' } })

    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0].data).toEqual({ statut_juridique: 'lda', taux_is: 17, taux_cotisations_patron: 24, charges_patronales_pct: 24 })
    expect(champ(/Taxa de IRC/)).toHaveValue(17)
    expect(champ(/Contribuições patronais/)).toHaveValue(24)
  })
})

describe('Contabilidade IA — société sans ligne de réglages en base', () => {
  it('premier enregistrement : la ligne naît avec la forme, le régime et les trois taux de la société, pas 25/45/45', async () => {
    ecran.langue = 'pt'
    ligneServeur = null
    await ouvrirProfil(SOCIETE_PT)
    await waitFor(() => expect(champ(/Taxa de IRC/)).toHaveValue(19))

    fireEvent.change(champ(/Taxa de IRC/) as HTMLInputElement, { target: { value: '17' } })

    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0].data).toEqual({ statut_juridique: 'lda', regime_tva: 'reel_normal', taux_is: 17, taux_cotisations_patron: 24, charges_patronales_pct: 24 })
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
    expect(champ(/Taxa de IS/)).toHaveValue(25) // l'impôt de la fiche, pas l'IRC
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

  it('fiche « SAS » et « sarl » en base (défaut de la colonne) : SAS, verrouillée, taux du président assimilé salarié', async () => {
    ecran.langue = 'fr'
    const { pays, type } = await ouvrirProfil(SOCIETE_FR_SAS)

    await waitFor(() => expect(pays).toHaveValue('FR'))
    await waitFor(() => expect(type).toHaveValue('sas'))
    expect(type).toBeDisabled()
    expect(champ(/Taux IS/)).toHaveValue(25)
    expect(champ(/Cotisations patronales/)).toHaveValue(82)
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
