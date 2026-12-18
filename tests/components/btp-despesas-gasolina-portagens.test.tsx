// tests/components/btp-despesas-gasolina-portagens.test.tsx — gasolina, portagens et materiais par obra, dans la fiche
// de l'obra et dans les écrans de Finanças d'une société BTP (Rentabilidade, Contabilidade IA, Contabilidade).
// Demande de Frédéric du 29/11/2026 : « Dans le module obras et tous ceux qui touchent à Finanças, on va mettre despesas
// Gasolina, et despesas materiais, comme ça on peut voir exactement où on a dépensé quoi par chantier », puis « et
// portagens aussi pour les péages ». Réseau et Supabase simulés ; données fictives.

import React from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Artisan, Booking, Service } from '@/lib/types'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'

const etat = vi.hoisted(() => ({ locale: 'pt' as 'pt' | 'fr', tables: {} as Record<string, unknown[]> }))

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('@/components/common/RobotAvatars', () => ({ LeaAvatar: () => null }))
// Taux de référence du moteur : aucun (le moteur ne tourne pas, le tableau des obras s'affiche quand même).
vi.mock('@/lib/rentabilite/ref-taux', () => ({ loadRefTaux: async () => [] }))

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

// Obra fictive de novembre 2026 : 1 250,50 € de materiais, 111,50 € de gasolina, 12,40 € de portagens, 345 € d'autres
// frais (aluguer 300, transporte 45), tout hors IVA récupérable.
const OBRA = { id: 'c-1', titre: 'Moradia Lilás', client: 'Cliente Teste', date_debut: '2026-11-02', date_fin: '2026-11-20', budget: 10000, statut: 'En cours' }
const DEPENSES = [
  { id: 'd1', chantier_id: 'c-1', category: 'materiaux', amount: 1000, date: '2026-11-03', label: 'Cimento' },
  { id: 'd2', chantier_id: 'c-1', category: 'materiel', amount: 250.5, date: '2026-11-04', label: 'Azulejos' },
  { id: 'd3', chantier_id: 'c-1', category: 'carburant', amount: 111.5, date: '2026-11-05', label: 'Gasóleo carrinha' },
  { id: 'd4', chantier_id: 'c-1', category: 'peage', amount: 12.4, date: '2026-11-05', label: 'Portagem A1' },
  { id: 'd5', chantier_id: 'c-1', category: 'location', amount: 300, date: '2026-11-06', label: 'Andaime' },
  { id: 'd6', chantier_id: 'c-1', category: 'transport', amount: 45, date: '2026-11-07', label: 'Entrega' },
]
const LIGNE_RENTABILITE = {
  chantier_id: 'c-1', titre: 'Moradia Lilás', client: 'Cliente Teste', budget: 10000, date_debut: '2026-11-02', date_fin: '2026-11-20',
  statut: 'En cours', marge_prevue_pct: 20, tva_taux: 23, montant_facture: 0, acompte_recu: 0, penalite_retard_jour: 0,
  jours_prevu: 15, total_heures: 0, nb_ouvriers: 0, nb_jours_pointes: 0, cout_main_oeuvre_brut: 0, cout_charges_patronales: 0,
  cout_indemnites: 0, cout_main_oeuvre_total: 0, total_materiaux: 1250.5, total_autres: 468.9, total_depenses: 1719.4,
  cout_total: 1719.4, ca_reel: 10000, benefice_net: 8280.6, benefice_par_homme_jour: 0, perte_par_jour_retard: 0, detail_ouvriers: [],
}

const appels: string[] = []
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 29, 10, 0, 0) })
  localStorage.clear()
  appels.length = 0
  etat.locale = 'pt'
  etat.tables = { chantiers: [OBRA], depenses: DEPENSES, rentabilite: [LIGNE_RENTABILITE] }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    appels.push(String(url))
    if (init?.method === 'POST') return json({})
    const u = new URL(String(url), 'https://vitfix.io')
    const table = u.searchParams.get('table')
    // Comme la vraie route : 401 sans jeton. Rentabilidade envoie le sien depuis le 29/11/2026 (fix/btp-rentabilite-charges-fixes).
    if (table === 'charges_fixes' && !(init?.headers as Record<string, string> | undefined)?.Authorization) return json({ error: 'Non autorisé' }, 401)
    if (u.pathname === '/api/btp' && table) return json(table === 'settings' ? { settings: null } : { [table]: etat.tables[table] ?? [] })
    return json({})
  })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

// Premier chargement des écrans (transformation de leur graphe) : long sur un poste lent, fait une fois.
beforeAll(async () => {
  await import('@/components/dashboard/btp/DepensesObraEditeur')
  await import('@/components/dashboard/RentabiliteChantierSection')
  await import('@/components/dashboard/ComptaBTPSection')
  await import('@/components/dashboard/ComptabiliteSection')
}, 180_000)

const ARTISAN = { id: 'soc-1', user_id: 'u-1', company_name: 'Construções Teste, Lda', language: 'pt' } as unknown as Artisan

/** Cellule de la ligne `ligne` sous l'en-tête `entete` d'un tableau. */
function cellule(table: HTMLElement, entete: string, ligne: HTMLElement): string {
  const entetes = within(table).getAllByRole('columnheader').map(th => th.textContent?.trim())
  const i = entetes.indexOf(entete)
  if (i < 0) throw new Error(`colonne « ${entete} » absente : ${entetes.join(' | ')}`)
  return within(ligne).getAllByRole('cell')[i].textContent?.trim() ?? ''
}

// ── Fiche de l'obra ──────────────────────────────────────────────────────────

describe('fiche de l’obra : saisie de la gasolina et des portagens', () => {
  async function editeur(isPt: boolean, depenses: readonly DepenseObra[] = [], pays?: 'PT' | 'FR') {
    const { DepensesObraEditeur } = await import('@/components/dashboard/btp/DepensesObraEditeur')
    const onAjouter = vi.fn(async () => true)
    render(<DepensesObraEditeur depenses={depenses} onAjouter={onAjouter} onRetirer={async () => true} isPt={isPt} pays={pays} isV5 dl={isPt ? 'pt-PT' : 'fr-FR'} />)
    return onAjouter
  }

  it('société portugaise utilisée en français : taux portugais (23 %, gazole 50 %), libellés et rappel en français, « TVA » et non « IVA »', async () => {
    const onAjouter = await editeur(false, [], 'PT')
    const mode = screen.getByRole('combobox', { name: 'Le montant comprend-il la TVA ?' }) as HTMLSelectElement
    expect(within(mode).getAllByRole('option').map(o => o.textContent)[0]).toBe('TTC, TVA 23 %')
    fireEvent.change(screen.getByRole('combobox', { name: 'Type de dépense' }), { target: { value: 'carburant' } })
    expect(mode.value).toBe('23-50')
    expect(screen.getByText(/Gazole : TVA déductible à 50 % pour un véhicule léger/)).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Montant payé (€)' }), { target: { value: '123' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Ajouter/ })) })
    // Avant : taux français (20 %) appliqués selon la langue → 102,50 € au lieu de 111,50 €.
    expect(onAjouter).toHaveBeenCalledWith(expect.objectContaining({ category: 'carburant', amount: 111.5, label: 'Carburant' }))
  })

  it('société française utilisée en portugais : taux français, libellés portugais sans « TVA »', async () => {
    await editeur(true, [], 'FR')
    const mode = screen.getByRole('combobox', { name: 'O valor inclui IVA?' }) as HTMLSelectElement
    expect(within(mode).getAllByRole('option').map(o => o.textContent)).toEqual([
      'com IVA 20%', 'com IVA 10%', 'com IVA 5,5%', 'com IVA 20%, recuperável a 80% (combustível de viatura de turismo)',
      'com IVA não recuperável (conta o total)', 'sem IVA',
    ])
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de despesa' }), { target: { value: 'peage' } })
    expect(mode.value).toBe('20')
  })

  it('PT : Gasolina et Portagens sont proposées juste après Materiais', async () => {
    await editeur(true)
    const options = within(screen.getByRole('combobox', { name: 'Tipo de despesa' })).getAllByRole('option').map(o => o.textContent)
    expect(options.slice(0, 3)).toEqual(['Materiais', 'Gasolina / gasóleo', 'Portagens'])
  })

  it('PT, gasolina : IVA dedutível a 50% (gasóleo de ligeiros) mis d’office, rappel de la règle ; 123 € → 111,50 €', async () => {
    const onAjouter = await editeur(true)
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de despesa' }), { target: { value: 'carburant' } })
    expect((screen.getByRole('combobox', { name: 'O valor inclui IVA?' }) as HTMLSelectElement).value).toBe('23-50')
    expect(screen.getByText(/Gasolina: IVA não dedutível/)).toBeTruthy()
    expect(screen.getByText(/a 100% em pesados \(> 3 500 kg\) e máquinas não matriculadas/)).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor pago (€)' }), { target: { value: '123' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Adicionar/ })) })
    expect(onAjouter).toHaveBeenCalledWith(expect.objectContaining({ category: 'carburant', amount: 111.5, label: 'Gasolina / gasóleo' }))
  })

  it('PT, gasolina payée en « não dedutível » : le total compte', async () => {
    const onAjouter = await editeur(true)
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de despesa' }), { target: { value: 'carburant' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'O valor inclui IVA?' }), { target: { value: 'nd' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor pago (€)' }), { target: { value: '80,00' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Adicionar/ })) })
    expect(onAjouter).toHaveBeenCalledWith(expect.objectContaining({ category: 'carburant', amount: 80 }))
  })

  it('PT, portagens : IVA não dedutível mis d’office (CIVA art. 21.º n.º 1 c)) ; 12,40 € comptent 12,40 €', async () => {
    const onAjouter = await editeur(true)
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de despesa' }), { target: { value: 'peage' } })
    expect((screen.getByRole('combobox', { name: 'O valor inclui IVA?' }) as HTMLSelectElement).value).toBe('nd')
    expect(screen.getByText(/Portagens: IVA em regra não dedutível/)).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Descrição da despesa' }), { target: { value: 'A1 Porto-Aveiro' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor pago (€)' }), { target: { value: '12,40' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Adicionar/ })) })
    expect(onAjouter).toHaveBeenCalledWith(expect.objectContaining({ category: 'peage', amount: 12.4, label: 'A1 Porto-Aveiro' }))
  })

  it('PT : revenir aux materiais remet IVA 23% ; un choix fait sur une autre catégorie reste', async () => {
    await editeur(true)
    const categorie = screen.getByRole('combobox', { name: 'Tipo de despesa' })
    const mode = screen.getByRole('combobox', { name: 'O valor inclui IVA?' }) as HTMLSelectElement
    fireEvent.change(categorie, { target: { value: 'peage' } })
    fireEvent.change(categorie, { target: { value: 'materiaux' } })
    expect(mode.value).toBe('23')
    fireEvent.change(mode, { target: { value: '6' } })
    fireEvent.change(categorie, { target: { value: 'location' } })
    expect(mode.value).toBe('6')
  })

  it('FR : choisir le carburant ne touche pas au choix de TVA (utilitaire : TVA récupérable)', async () => {
    await editeur(false)
    const mode = screen.getByRole('combobox', { name: 'Le montant comprend-il la TVA ?' }) as HTMLSelectElement
    fireEvent.change(mode, { target: { value: '0' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Type de dépense' }), { target: { value: 'carburant' } })
    expect(mode.value).toBe('0')
    fireEvent.change(screen.getByRole('combobox', { name: 'Type de dépense' }), { target: { value: 'peage' } })
    expect(mode.value).toBe('0')
    expect(screen.getByText(/Véhicule de tourisme : non récupérable/)).toBeTruthy()
  })

  it('total de la fiche détaillé par poste : materiais, gasolina, portagens, outras', async () => {
    await editeur(true, DEPENSES)
    const total = screen.getByText(/^Total s\/ IVA:/)
    expect(total.textContent).toMatch(/1\s?719,40 € \(materiais 1\s?250,50 € · gasolina 111,50 € · portagens 12,40 € · outras despesas 345,00 €\)/)
  })

  it('une seule sorte de dépense : pas de détail répété', async () => {
    await editeur(true, [DEPENSES[2]])
    expect(screen.getByText(/^Total s\/ IVA:/).textContent).toBe('Total s/ IVA: 111,50 €')
  })
})

// ── Rentabilidade ────────────────────────────────────────────────────────────

describe('Rentabilidade : gasolina et portagens à part', () => {
  it('comparativo : colonnes Materiais, Gasolina, Portagens par obra ; détail : une ligne chacune, « outros custos » sans elles', async () => {
    const { default: RentabiliteChantierSection } = await import('@/components/dashboard/RentabiliteChantierSection')
    render(<RentabiliteChantierSection artisan={ARTISAN} orgRole="pro_societe" />)
    const titre = await screen.findByText('Comparativo orçamental')
    const table = titre.parentElement?.querySelector('table') as HTMLElement
    const ligne = within(table).getByText('Moradia Lilás').closest('tr') as HTMLElement
    expect(cellule(table, 'Materiais', ligne)).toMatch(/^1\s251 €$/)
    expect(cellule(table, 'Gasolina', ligne)).toBe('112 €')
    expect(cellule(table, 'Portagens', ligne)).toBe('12 €')
    // Réalisé = 1 250,50 + 111,50 + 12,40 + 345 (rien de compté deux fois, rien d'oublié).
    expect(cellule(table, 'Realizado', ligne)).toMatch(/^1\s719 €$/)

    fireEvent.click(ligne)
    const detail = (await screen.findByText('Elemento')).closest('table') as HTMLElement
    const montant = (libelle: string) => within(detail).getByText(libelle).closest('tr')?.querySelectorAll('td')[1].textContent?.trim()
    expect(montant('Gasolina')).toBe('- 112 €')
    expect(montant('Portagens')).toBe('- 12 €')
    expect(montant('Outros custos')).toBe('- 345 €')
  })

  it('une portagem (catégorie nouvelle) compte dans le coût : avant, une catégorie hors liste était ignorée', async () => {
    etat.tables.depenses = [{ id: 'p', chantier_id: 'c-1', category: 'peage', amount: 40, date: '2026-11-05', label: 'A1' }]
    const { default: RentabiliteChantierSection } = await import('@/components/dashboard/RentabiliteChantierSection')
    render(<RentabiliteChantierSection artisan={ARTISAN} orgRole="pro_societe" />)
    const table = (await screen.findByText('Comparativo orçamental')).parentElement?.querySelector('table') as HTMLElement
    const ligne = within(table).getByText('Moradia Lilás').closest('tr') as HTMLElement
    expect(cellule(table, 'Realizado', ligne)).toBe('40 €')
  })
})

// ── Contabilidade IA ─────────────────────────────────────────────────────────

describe('Contabilidade IA : répartition par obra', () => {
  it('colonnes Materiais, Gasolina, Portagens ; détail de l’obra avec « outras desp. » sans elles', async () => {
    const { ComptaBTPSection } = await import('@/components/dashboard/ComptaBTPSection')
    render(<ComptaBTPSection artisan={ARTISAN} orgRole="pro_societe" />)
    const table = (await screen.findByText('Repartição por obra')).parentElement?.querySelector('table') as HTMLElement
    const ligne = within(table).getByText('Moradia Lilás').closest('tr') as HTMLElement
    await waitFor(() => expect(cellule(table, 'Gasolina', ligne)).toBe('112'))
    expect(cellule(table, 'Materiais', ligne)).toMatch(/^1\s?251$/)
    expect(cellule(table, 'Portagens', ligne)).toBe('12')
    expect(cellule(table, 'Desp.', ligne)).toMatch(/^1\s?719$/)
    expect(appels).toContain('/api/btp?table=depenses')

    fireEvent.click(ligne)
    // Ligne du détail (un <span> de libellé suivi de sa valeur), pas l'en-tête du tableau.
    const valeur = (libelle: string) => screen.getAllByText(libelle).find(e => e.tagName === 'SPAN')?.parentElement?.textContent
    expect(valeur('Gasolina')).toContain('112 €')
    expect(valeur('Portagens')).toContain('12 €')
    expect(valeur('Outras desp.')).toContain('345 €')
  })

  it('dépenses non lues (panne, ou compte qui ne les voit pas) : un tiret, pas 0 ; « outras » garde tout', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') ?? ''
      if (table === 'depenses') return json({ depenses: [], restreint: true })
      return json(table === 'settings' ? { settings: null } : { [table]: etat.tables[table] ?? [] })
    })
    const { ComptaBTPSection } = await import('@/components/dashboard/ComptaBTPSection')
    render(<ComptaBTPSection artisan={ARTISAN} orgRole="pro_societe" />)
    const table = (await screen.findByText('Repartição por obra')).parentElement?.querySelector('table') as HTMLElement
    const ligne = within(table).getByText('Moradia Lilás').closest('tr') as HTMLElement
    expect(cellule(table, 'Gasolina', ligne)).toBe('—')
    expect(cellule(table, 'Portagens', ligne)).toBe('—')
    fireEvent.click(ligne)
    const valeur = (libelle: string) => screen.getAllByText(libelle).find(e => e.tagName === 'SPAN')?.parentElement?.textContent
    expect(valeur('Gasolina')).toBe('Gasolina—')
    expect(valeur('Outras desp.')).toMatch(/469 €$/)
  })
})

// ── Contabilidade (écran partagé artisan / société BTP) ──────────────────────

describe('Contabilidade : despesas por obra, société BTP seulement', () => {
  async function ouvrirDespesas(orgRole: 'pro_societe' | 'artisan') {
    const { default: ComptabiliteSection } = await import('@/components/dashboard/ComptabiliteSection')
    const navigateTo = vi.fn()
    render(<ComptabiliteSection bookings={[] as Booking[]} artisan={ARTISAN} services={[] as Service[]} orgRole={orgRole} navigateTo={navigateTo} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Despesas' })[0])
    return navigateTo
  }

  it('société BTP, mois de novembre 2026 : une ligne par obra avec materiais, gasolina, portagens, outras ; lien vers Obras', async () => {
    etat.tables.depenses = [...DEPENSES, { id: 'd7', chantier_id: 'c-1', category: 'carburant', amount: 50, date: '2026-10-15', label: 'Outubro' }]
    const navigateTo = await ouvrirDespesas('pro_societe')
    const table = await screen.findByRole('table', { name: 'Despesas por obra (s/ IVA)' })
    const ligne = within(table).getByText('Moradia Lilás').closest('tr') as HTMLElement
    expect(cellule(table, 'Materiais', ligne)).toMatch(/^1\s?250,50 €$/)
    // Le plein d'octobre est hors du mois affiché.
    expect(cellule(table, 'Gasolina', ligne)).toBe('111,50 €')
    expect(cellule(table, 'Portagens', ligne)).toBe('12,40 €')
    expect(cellule(table, 'Outras despesas', ligne)).toBe('345,00 €')
    expect(cellule(table, 'Total', ligne)).toMatch(/^1\s?719,40 €$/)
    expect(screen.getByText(/Não entram nos totais desta página/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Obras' }))
    expect(navigateTo).toHaveBeenCalledWith('chantiers')
  })

  it('compte sans droit sur les dépenses (liste vide et restreinte) : le bloc disparaît une fois la réponse lue', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      appels.push(String(url))
      const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table')
      if (table === 'depenses') return json({ depenses: [], restreint: true })
      return json(table ? { [table]: etat.tables[table] ?? [] } : {})
    })
    await ouvrirDespesas('pro_societe')
    await waitFor(() => expect(appels).toContain('/api/btp?table=depenses'))
    await waitFor(() => expect(screen.queryByText('Despesas por obra (s/ IVA)')).toBeNull())
  })

  it('rôle Comptable (voit les dépenses et la rentabilité, pas les obras) : titres tirés de la rentabilité, pas de bouton Obras', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table')
      if (table === 'chantiers') return json({ chantiers: [], restreint: true })
      return json(table ? { [table]: etat.tables[table] ?? [] } : {})
    })
    await ouvrirDespesas('pro_societe')
    const table = await screen.findByRole('table', { name: 'Despesas por obra (s/ IVA)' })
    expect(within(table).getByText('Moradia Lilás')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Abrir Obras' })).toBeNull()
  })

  it('lecture en échec : le bloc le dit au lieu d’afficher « aucune dépense »', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table')
      if (table === 'depenses') return json({ error: 'x' }, 500)
      return json(table ? { [table]: etat.tables[table] ?? [] } : {})
    })
    await ouvrirDespesas('pro_societe')
    expect(await screen.findByText(/Não foi possível carregar as despesas das obras/)).toBeTruthy()
  })

  it('artisan (règle n° 1) : ni bloc, ni lecture des dépenses BTP', async () => {
    await ouvrirDespesas('artisan')
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    expect(screen.queryByText('Despesas por obra (s/ IVA)')).toBeNull()
    expect(appels).not.toContain('/api/btp?table=depenses')
  })
})
