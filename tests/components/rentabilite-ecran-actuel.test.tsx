// Écran Rentabilité actuel (design d'avant le design final) : ce que calculent ses cartes, son détail, son simulateur et sa
// fenêtre de coûts. Essais écrits avant de sortir ses calculs dans lib/rentabilite/chantiers.ts et
// hooks/dashboard/useRentabiliteChantiers.ts : ils disent ce qui ne doit pas bouger. Données fictives.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  tables: {} as Record<string, unknown>,
  statut: 200,
  panne: false,
  reglages: { country: 'PT', statut_juridique: 'lda', regime_tva: 'reel_normal' },
}))

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) } } }))
vi.mock('@/lib/rentabilite/ref-taux', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rentabilite/ref-taux')>()),
  loadRefTaux: async () => [],
}))
vi.mock('@/lib/hooks/use-btp-data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/hooks/use-btp-data')>()),
  useBTPSettings: () => ({ settings: etat.reglages, save: async () => true, loading: false }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { LanguageProvider } from '@/lib/i18n/context'
import RentabiliteChantierSection from '@/components/dashboard/RentabiliteChantierSection'

const ATTENTE = { timeout: 10_000 }
const ARTISAN = { id: 'societe-1', user_id: 'compte-1', company_name: 'Empresa de Teste, Lda' } as never

/** Dix jours ouvrés prévus, du lundi 7 au vendredi 18 décembre ; on est le mercredi 23. */
const OBRA = { id: 'o1', titre: 'Casa Azul', client: 'Cliente Um', adresse: 'Rua Um 1', date_debut: '2026-12-07', date_fin: '2026-12-18', budget: 10000, statut: 'En cours', code_postal: '4000-001' }
const PETITE = { ...OBRA, id: 'o2', titre: 'Muro Verde', client: 'Cliente Dois', budget: 1000 }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 12, 0, 0) })
  Object.assign(etat, { statut: 200, panne: false })
  etat.tables = {
    chantiers: [PETITE, OBRA],
    membres: [{ id: 'm1', prenom: 'Ana', nom: 'Chefe', type_compte: 'chef_chantier' }],
    pointages: [
      { id: 'p1', chantier_id: 'o1', employe: 'Ana Chefe', heures_travaillees: 10 },
      { id: 'p2', chantier_id: 'o1', employe: 'Fulano', heures_travaillees: 20 },
    ],
    depenses: [
      { id: 'd1', chantier_id: 'o1', category: 'materiaux', amount: '1000.40', label: 'Tinta' },
      { id: 'd2', chantier_id: 'o1', category: 'location', amount: 200, label: 'Andaime' },
    ],
    situations: [], charges_fixes: [],
  }
  localStorage.clear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (entree) => {
    if (etat.panne) throw new Error('réseau')
    const table = /table=(\w+)/.exec(String(entree))?.[1] ?? ''
    return new Response(JSON.stringify({ [table]: etat.tables[table] ?? [] }), { status: etat.statut })
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

const monter = (documents?: readonly unknown[], langue: 'pt' | 'fr' = 'pt') => render(
  <LanguageProvider initialLocale={langue}><RentabiliteChantierSection artisan={ARTISAN} orgRole="pro_societe" savedDocuments={documents as never} pays={langue === 'pt' ? 'PT' : 'FR'} /></LanguageProvider>,
)
const texte = (e: Element | null | undefined) => (e?.textContent ?? '').replaceAll(/\s+/g, ' ').trim()
/** Valeur et sous-titre d'un indicateur, par son libellé. */
const indicateur = (libelle: string, dans: HTMLElement = document.body) => {
  const cle = within(dans).getAllByText(libelle).find((e) => e.className === 'v5-kpi-l')
  return [texte(cle?.parentElement?.querySelector('.v5-kpi-v')), texte(cle?.parentElement?.querySelector('.v5-kpi-s'))]
}
const lignes = () => Array.from(document.querySelectorAll('tbody tr')).map(texte)
const ouvrir = async (titre = 'Casa Azul') => {
  const cellule = (await screen.findAllByText(titre, {}, ATTENTE)).find((e) => e.closest('tr'))
  fireEvent.click(cellule?.closest('tr') as HTMLElement)
  await screen.findByText('Elemento')
}

describe('écran Rentabilité actuel', () => {
  it('main-d’œuvre par fonction, dépenses, total et ordre par bénéfice', async () => {
    monter()
    await waitFor(() => expect(lignes()).toHaveLength(2), ATTENTE)
    // 10 h × 30 € + 20 h × 22 € = 740 ; + 1 000,40 + 200 = 1 940,40.
    expect(lignes()[0]).toContain('Casa Azul')
    expect(lignes()[0]).toContain('1 940 €')
    expect(lignes()[1]).toContain('Muro Verde')
    expect(indicateur('Faturação total')).toEqual(['11 000 €', '2 obras'])
    expect(indicateur('Lucro Líquido')).toEqual(['9 060 €', '82,4%'])
    expect(indicateur('Rentáveis')[0]).toBe('2/2')
  })

  it('détail : bénéfice sans charges fixes, durée, retard, projection sur 22 jours', async () => {
    monter()
    await ouvrir()
    // 13 jours ouvrés du 7 au 23, moins aucun férié hors le 8 décembre : 12 ; prévu 9.
    expect(indicateur('Duração da obra')).toEqual(['12 / 9 dias úteis', '+3 dias úteis de atraso'])
    expect(indicateur('Lucro líquido')).toEqual(['+8 060 €', '80,6% de margem'])
    expect(indicateur('Lucro / dia')[0]).toBe('672 €')
    expect(indicateur('Projeção mensal')).toEqual(['14 776 €', '22 dias úteis/mês'])
  })

  it('simulateur : jours, ouvriers et surcoût, puis remise à zéro', async () => {
    monter()
    await ouvrir()
    const [jours, ouvriers] = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="range"]'))
    fireEvent.change(jours, { target: { value: '4' } })
    // 4 × 1 940,40 ÷ 12 = 646,80 : 8 059,60 − 646,80 = 7 412,80.
    const nouveau = () => Array.from(document.querySelectorAll('.v5-kpi')).map(texte).find((t) => /^Lucro.*[↑↓]/.test(t) && !t.includes('/dia'))
    expect(nouveau()).toBe('Lucro8 060 €↓ 7 413 €')
    fireEvent.change(ouvriers, { target: { value: '1' } })
    // + 1 × 22 × 8 × (12 + 4) = 2 816.
    expect(nouveau()).toBe('Lucro8 060 €↓ 4 597 €')
    const [surcout] = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="number"]'))
    fireEvent.change(surcout, { target: { value: '100.5' } })
    expect(nouveau()).toBe('Lucro8 060 €↓ 4 496 €')
    fireEvent.click(screen.getByRole('button', { name: /Reiniciar/ }))
    expect(nouveau()).toBeUndefined()
  })

  it('coûts horaires : chaque frappe s’enregistre sous la clé du compte et refait le calcul', async () => {
    monter()
    await waitFor(() => expect(lignes()).toHaveLength(2), ATTENTE)
    fireEvent.click(screen.getByRole('button', { name: /Custos horários/ }))
    const champs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="number"]'))
    expect(champs.map((c) => c.value)).toEqual(['22', '30', '40', '20', '45'])
    fireEvent.change(champs[0], { target: { value: '32' } })
    expect(JSON.parse(localStorage.getItem('fixit_couts_horaires_societe-1') ?? '{}')).toEqual({ ouvrier: 32, chef_chantier: 30, conducteur_travaux: 40, secretaire: 20, gerant: 45 })
    expect(lignes()[0]).toContain('2 140 €')
  })

  it('chiffre d’affaires : le plus grand entre situations validées, factures et prix du chantier', async () => {
    etat.tables.situations = [
      { id: 's1', chantier_id: 'o2', statut: 'validée', travaux: [{ quantite: 10, prixUnit: 500, avancement: 50 }] },
      { id: 's2', chantier_id: 'o2', statut: 'brouillon', travaux: [{ quantite: 10, prixUnit: 5000, avancement: 50 }] },
    ]
    monter([{ id: 'f1', docType: 'facture', docNumber: 'FT-1', status: 'envoye', clientName: 'Cliente Um', lines: [{ qty: 1, priceHT: 12000, totalHT: 12000 }] }])
    await waitFor(() => expect(indicateur('Faturação total')[0]).toBe('14 500 €'), ATTENTE)
  })

  it('serveur en panne : les anciennes listes de ce navigateur prennent la place', async () => {
    etat.panne = true
    localStorage.setItem('fixit_chantiers_societe-1', JSON.stringify([{ ...OBRA, dateDebut: OBRA.date_debut, dateFin: OBRA.date_fin, titre: 'Obra Antiga' }]))
    localStorage.setItem('fixit_expenses_societe-1', JSON.stringify([{ id: 'x', chantier: 'Obra Antiga', category: 'autre', amount: 50 }]))
    monter()
    await waitFor(() => expect(lignes()).toHaveLength(1), ATTENTE)
    expect(lignes()[0]).toContain('Obra Antiga')
    expect(lignes()[0]).toContain('50 €')
  })

  it('ce que cet écran garde tel quel : une dépense d’une catégorie inconnue n’entre dans aucun total', async () => {
    etat.tables.depenses = [{ id: 'd9', chantier_id: 'o1', category: 'nouvelle', amount: 5000 }]
    monter()
    await waitFor(() => expect(lignes()).toHaveLength(2), ATTENTE)
    expect(lignes()[0]).toContain('740 €')
    expect(document.body.textContent).not.toContain('5 740')
  })
})
