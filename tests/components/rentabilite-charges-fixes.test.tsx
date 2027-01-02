// tests/components/rentabilite-charges-fixes.test.tsx
//
// Rentabilidade (tableau de bord BTP pro, orgRole 'pro_societe') : les charges fixes de la société (onglet « Frais
// fixes » de la Contabilidade IA, table charges_fixes) entrent dans le bénéfice net de chaque obra.
//
// Défaut corrigé le 29/11/2026, deux causes : la lecture /api/btp?table=charges_fixes partait sans jeton (la route
// répond 401 : getAuthUser ne lit que « Authorization: Bearer … »), et la réponse { charges_fixes: [...] } était lue
// comme un tableau (« data.reduce is not a function », rejet non géré). La quote-part restait à 0 : la ligne
// « Encargos fixos » affichait 0 € et « Esta obra rendeu-lhe » était surévalué de la quote-part moins l'IRC qu'elle fait
// économiser. Le KPI « Lucro Líquido », le « +X € » des cartes et la marge réelle ne passent pas par le moteur : ils ne
// changent pas.
//
// Répartition (décision « méthode pro » de Frédéric, 29/11/2026) : chaque obra porte sur son CA le taux de frais de
// structure de SA période. Cette période couvre les 12 mois qui se terminent à sa fin, raccourcis si l'historique est
// plus jeune. Le taux vaut les charges de la période ÷ le CA produit pendant la période
// (lib/rentabilite/periode-frais-structure.ts).
//
// La route est simulée comme la vraie (401 sans jeton, { charges_fixes } avec) ; le vrai moteur tourne
// (calculeQuotePartFixes, calculeRentabilite, calculeChargesFiscales) sur des taux de référence non vides. Données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { cleanup, render, waitFor, act } from '@testing-library/react'

/** Délai des attentes : le premier rendu à froid dépasse la seconde par défaut sur un poste chargé. */
const ATTENTE = { timeout: 10_000 }

/** Obras de la société : CA porté par le budget (ni situation ni facture), aucun coût. */
type ObraSimulee = {
  id: string; titre: string; client: string; adresse: string; date_debut: string; date_fin: string; budget: number; statut: string
  code_postal?: string; jours_travail?: unknown
}

// Deux obras de 30 000 € et 10 000 € qui se terminent aujourd'hui : la première est en cours, sa fin prévue est dépassée ;
// la seconde est terminée. Elles partagent donc la même période, du 29/11/2025 au 29/11/2026. Une obra ancienne
// (31/10/2024 → 31/10/2025) fait remonter l'historique à plus d'un an : la période couvre 12 mois pleins.
const OBRAS_SUR_UN_AN: ObraSimulee[] = [
  { id: 'c1', titre: 'Moradia Gaia', client: 'Ana Costa', adresse: 'Rua das Flores 10', date_debut: '2026-10-01', date_fin: '2026-11-20', budget: 30000, statut: 'En cours' },
  { id: 'c2', titre: 'Armazém Maia', client: 'Rui Sousa', adresse: 'Rua do Porto 2', date_debut: '2026-03-01', date_fin: '2026-11-29', budget: 10000, statut: 'Terminé' },
  { id: 'c3', titre: 'Escola Braga', client: 'Câmara Municipal', adresse: 'Av. Central 1', date_debut: '2024-10-31', date_fin: '2025-10-31', budget: 20000, statut: 'Terminé' },
]

const etat = vi.hoisted(() => ({
  /** Jeton de la session simulée ; null : aucune session. */
  jeton: 'jeton-essai' as string | null,
  /** Corps renvoyé par la route pour table=charges_fixes quand le jeton est présent. */
  corpsChargesFixes: { charges_fixes: [] } as unknown,
  /** Obras renvoyées pour table=chantiers. */
  obras: [] as unknown[],
  /** En-tête Authorization reçu par chaque appel à table=charges_fixes. */
  autorisations: [] as Array<string | null>,
  /** Si présente, la route ne répond pour table=charges_fixes qu'une fois cette promesse résolue. */
  attenteChargesFixes: null as Promise<void> | null,
  /**
   * Fiche d'une Lda portugaise : pays et forme de la société pour le moteur. Même objet d'un rendu à l'autre, comme
   * l'état React du vrai hook (un objet neuf à chaque rendu relancerait sans fin le calcul du moteur).
   */
  reglages: { country: 'PT', statut_juridique: 'lda', regime_tva: 'reel_normal' },
  /** Taux de référence (table ref_taux) : TSU et FCT sur la masse salariale, IRC des PME par tranches, sans derrama. */
  taux: [
    { id: 't1', juridiction: 'PT', type_charge: 'tsu_patronal', regime: 'lda', taux: 23.75, seuil_min: null, seuil_max: null, date_debut_validite: '2026-01-01', date_fin_validite: null, source_reglementaire: 'Código dos Regimes Contributivos, art. 53.º', description: null },
    { id: 't2', juridiction: 'PT', type_charge: 'fct', regime: 'lda', taux: 1, seuil_min: null, seuil_max: null, date_debut_validite: '2026-01-01', date_fin_validite: null, source_reglementaire: 'Lei 70/2013', description: null },
    { id: 't3', juridiction: 'PT', type_charge: 'irc_seuil_pme', regime: 'all', taux: 17, seuil_min: 0, seuil_max: 50000, date_debut_validite: '2026-01-01', date_fin_validite: null, source_reglementaire: 'CIRC, art. 87.º, n.º 2', description: null },
    { id: 't4', juridiction: 'PT', type_charge: 'irc_seuil_pme', regime: 'all', taux: 21, seuil_min: 50000.01, seuil_max: null, date_debut_validite: '2026-01-01', date_fin_validite: null, source_reglementaire: 'CIRC, art. 87.º, n.º 1', description: null },
  ],
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: etat.jeton ? { access_token: etat.jeton } : null } }),
    },
  },
}))
vi.mock('@/lib/rentabilite/ref-taux', async (importOriginal) => ({
  // getTaux et les autres lectures du moteur restent les vraies ; seul le chargement depuis Supabase est simulé.
  ...(await importOriginal<typeof import('@/lib/rentabilite/ref-taux')>()),
  loadRefTaux: async () => etat.taux,
}))
vi.mock('@/lib/hooks/use-btp-data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/hooks/use-btp-data')>()),
  useBTPSettings: () => ({ settings: etat.reglages, save: async () => true, loading: false }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { LanguageProvider } from '@/lib/i18n/context'
import { formatPrice } from '@/lib/utils'
import RentabiliteChantierSection from '@/components/dashboard/RentabiliteChantierSection'

const ARTISAN = { id: 'art-1', user_id: 'u1', company_name: 'Construções Exemplo, Lda', category: '', bio: '', specialties: [], email: 'geral@example.com', phone: '' } as never

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })

/** Route /api/btp simulée : 401 sans jeton (comme getAuthUser), sinon la liste demandée. */
async function routeur(url: string, init?: RequestInit): Promise<Response> {
  if (url.includes('table=charges_fixes')) {
    const autorisation = new Headers(init?.headers).get('Authorization')
    etat.autorisations.push(autorisation)
    if (etat.attenteChargesFixes) await etat.attenteChargesFixes
    if (autorisation !== 'Bearer jeton-essai') return json({ error: 'Non autorisé' }, 401)
    return json(etat.corpsChargesFixes)
  }
  if (url.includes('table=chantiers')) return json({ chantiers: etat.obras })
  if (url.includes('table=membres')) return json({ membres: [] })
  if (url.includes('table=depenses')) return json({ depenses: [] })
  if (url.includes('table=pointages')) return json({ pointages: [] })
  if (url.includes('table=situations')) return json({ situations: [] })
  return json({})
}

/** Une charge fixe trimestrielle de 900 € (seguro), soit 300 € par mois. */
const SEGURO_TRIMESTRAL = { id: 'f1', label: 'Seguro de acidentes de trabalho', montant: 900, frequence: 'trimestriel', categorie: 'rc_pro', date_debut: null, date_fin: null }

let avertissements: MockInstance<typeof console.warn>

/** Avertissements de l'écran (préfixe « [rentabilite] ») ; ceux des bibliothèques chargées par le test sont ignorés. */
const avertissementsEcran = () => avertissements.mock.calls
  .map(appel => String(appel[0]))
  .filter(message => message.startsWith('[rentabilite]'))

beforeEach(() => {
  // Dimanche 29 novembre 2026, midi : taux en vigueur, période de référence et durées stables.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 29, 12, 0, 0) })
  etat.jeton = 'jeton-essai'
  etat.corpsChargesFixes = { charges_fixes: [] }
  etat.obras = OBRAS_SUR_UN_AN
  etat.autorisations = []
  etat.attenteChargesFixes = null
  localStorage.clear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (entree, init) => routeur(String(entree), init))
  avertissements = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

const monter = () => render(
  <LanguageProvider initialLocale="pt"><RentabiliteChantierSection artisan={ARTISAN} orgRole="pro_societe" /></LanguageProvider>,
).container

/** Carte d'une obra dans la liste (bordure de couleur), une fois le résultat du moteur affiché. */
function carte(c: HTMLElement, titre: string): HTMLElement | undefined {
  return [...c.querySelectorAll<HTMLElement>('.v5-card[style*="border-left"]')]
    .find(el => el.textContent?.includes(titre) && el.textContent.includes('Esta obra rendeu-lhe'))
}

/** Ligne du détail des encargos dont le libellé commence par `libelle` (« Encargos fixos », « Margem bruta »…). */
function ligne(el: HTMLElement, libelle: string): Element | undefined {
  return [...el.querySelectorAll('details div.flex.justify-between')]
    .find(d => d.querySelector('span')?.textContent?.startsWith(libelle))
}
/** Montant de cette ligne. */
const ligneDetail = (el: HTMLElement, libelle: string) => ligne(el, libelle)?.querySelectorAll('span')[1]?.textContent ?? undefined
/** Libellé complet de cette ligne (avec le rappel du taux pour « Encargos fixos »). */
const libelleDetail = (el: HTMLElement, libelle: string) => ligne(el, libelle)?.querySelector('span')?.textContent ?? undefined

/** Bénéfice net affiché par « Esta obra rendeu-lhe ». */
const beneficeAffiche = (el: HTMLElement) => el.querySelector('.text-lg.font-bold')?.textContent

/**
 * Attend que les cartes portent le résultat du moteur. Le moteur ne calcule qu'une fois la lecture des charges fixes
 * terminée (réussie ou non) : le résultat affiché est donc déjà celui qui en tient compte.
 */
async function attendreResultats(c: HTMLElement, titres: string[] = ['Moradia Gaia', 'Armazém Maia']) {
  await waitFor(() => {
    for (const titre of titres) expect(carte(c, titre)).toBeTruthy()
    expect(etat.autorisations.length).toBeGreaterThan(0)
  }, ATTENTE)
  // Rendus en attente éventuels.
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
}

describe('Rentabilidade : charges fixes de la société dans le bénéfice net des obras', () => {
  it('lit les charges fixes avec le jeton : 300 €/mois sur 12 mois face à 40 000 € de CA = 9 %, soit 2 700 € et 900 €', async () => {
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    const c = monter()
    await attendreResultats(c)

    expect(etat.autorisations).toEqual(['Bearer jeton-essai'])
    const gaia = carte(c, 'Moradia Gaia') as HTMLElement
    const maia = carte(c, 'Armazém Maia') as HTMLElement
    // 900 € / 3 = 300 € par mois ; 12 mois = 3 600 € ; ÷ 40 000 € de CA = 9 % ; 30 000 × 9 % = 2 700 € ; 10 000 × 9 % = 900 €.
    expect(ligneDetail(gaia, 'Encargos fixos')).toBe(`-${formatPrice(2700, 'pt')}`)
    expect(ligneDetail(maia, 'Encargos fixos')).toBe(`-${formatPrice(900, 'pt')}`)
    expect(libelleDetail(gaia, 'Encargos fixos')).toBe('Encargos fixos (9% da faturação)')
    // Bénéfice net : (CA − quote-part) − IRC 17 % (aucun coût, aucune masse salariale, pas de derrama dans ces taux).
    // Moradia Gaia : 30 000 − 2 700 = 27 300 ; IRC 4 641 ; net 22 659. Armazém Maia : 9 100 ; IRC 1 547 ; net 7 553.
    expect(beneficeAffiche(gaia)).toBe(`Esta obra rendeu-lhe ${formatPrice(22659, 'pt')}`)
    expect(beneficeAffiche(maia)).toBe(`Esta obra rendeu-lhe ${formatPrice(7553, 'pt')}`)
    expect(ligneDetail(gaia, 'Líquido no seu bolso')).toBe(formatPrice(22659, 'pt'))
    expect(avertissementsEcran()).toEqual([])
  })

  it('une obra ancienne porte le taux de SA période : 12 mois de charges (3 600 €) face à ses seuls 20 000 €', async () => {
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    const c = monter()
    await attendreResultats(c, ['Moradia Gaia', 'Armazém Maia', 'Escola Braga'])

    // Du 31/10/2024 au 31/10/2025, Escola Braga a seule produit du CA : 3 600 € ÷ 20 000 € = 18 %. Elle porte les charges de
    // son année, et pas le taux d'aujourd'hui (9 %, soit 1 800 €). Elle n'entre pas dans le CA de la période de Moradia Gaia.
    const escola = carte(c, 'Escola Braga') as HTMLElement
    expect(ligneDetail(escola, 'Encargos fixos')).toBe(`-${formatPrice(3600, 'pt')}`)
    expect(libelleDetail(escola, 'Encargos fixos')).toBe('Encargos fixos (18% da faturação)')
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(2700, 'pt')}`)
  })

  it('historique enregistré depuis moins d’un an : charges des seuls jours écoulés depuis la première obra', async () => {
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    etat.obras = [OBRAS_SUR_UN_AN[0], { ...OBRAS_SUR_UN_AN[1], date_debut: '2026-09-01' }]
    const c = monter()
    await attendreResultats(c)

    // Du 01/09 au 29/11/2026 : 89 jours, soit 300 € × 89 ÷ 30,44 = 877,21 € ÷ 40 000 € = 2,19 % → 657,91 € et 219,30 €.
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(657.91, 'pt')}`)
    expect(ligneDetail(carte(c, 'Armazém Maia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(219.3, 'pt')}`)
    expect(libelleDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe('Encargos fixos (2,2% da faturação)')
  })

  it('obra en attente sans date : elle ne dilue pas le taux des obras en cours', async () => {
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    etat.obras = [...OBRAS_SUR_UN_AN, { id: 'c4', titre: 'Loja Porto', client: 'Rita Lopes', adresse: 'Rua Nova 4', date_debut: '', date_fin: '', budget: 200000, statut: 'En attente' }]
    const c = monter()
    await attendreResultats(c, ['Moradia Gaia', 'Loja Porto'])

    // Moradia Gaia garde 9 % (2 700 €) ; Loja Porto, pas commencée, compte son CA dans sa propre période :
    // 3 600 € × 200 000 ÷ (40 000 + 200 000) = 3 000 €.
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(2700, 'pt')}`)
    expect(ligneDetail(carte(c, 'Loja Porto') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(3000, 'pt')}`)
  })

  it('contre-témoin : sans charge fixe, quote-part nulle, aucun taux affiché, bénéfice de 24 900 €', async () => {
    const c = monter()
    await attendreResultats(c)

    const gaia = carte(c, 'Moradia Gaia') as HTMLElement
    expect(ligneDetail(gaia, 'Encargos fixos')).toBe(`-${formatPrice(0, 'pt')}`)
    expect(libelleDetail(gaia, 'Encargos fixos')).toBe('Encargos fixos')
    expect(beneficeAffiche(gaia)).toBe(`Esta obra rendeu-lhe ${formatPrice(24900, 'pt')}`)
    expect(avertissementsEcran()).toEqual([])
  })

  it('le moteur attend les charges fixes : aucun bénéfice affiché sans elles, même un instant', async () => {
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    let liberer = () => {}
    etat.attenteChargesFixes = new Promise<void>(r => { liberer = r })
    const c = monter()
    await waitFor(() => {
      expect(c.textContent).toContain('Moradia Gaia')
      expect(etat.autorisations).toEqual(['Bearer jeton-essai'])
    }, ATTENTE)
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    // Obras et taux chargés, charges fixes pas encore : pas de « Esta obra rendeu-lhe 24 900 € » provisoire.
    expect(c.textContent).not.toContain('Esta obra rendeu-lhe')

    await act(async () => { liberer() })
    await attendreResultats(c)
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(2700, 'pt')}`)
  })

  it('sans session, la route refuse (401) : quote-part à 0 et avertissement en console, sans rejet non géré', async () => {
    etat.jeton = null
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    const c = monter()
    await waitFor(() => expect(avertissementsEcran()).toEqual([expect.stringContaining('HTTP 401')]), ATTENTE)
    await attendreResultats(c)

    expect(etat.autorisations).toEqual([null])
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(0, 'pt')}`)
    expect(beneficeAffiche(carte(c, 'Moradia Gaia') as HTMLElement)).toBe(`Esta obra rendeu-lhe ${formatPrice(24900, 'pt')}`)
  })

  it('réponse sans liste charges_fixes (tableau nu) : quote-part à 0 et avertissement, sans « reduce is not a function »', async () => {
    etat.corpsChargesFixes = [SEGURO_TRIMESTRAL]
    const c = monter()
    await waitFor(() => expect(avertissementsEcran()).toEqual([expect.stringContaining('sans liste charges_fixes')]), ATTENTE)
    await attendreResultats(c)

    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(0, 'pt')}`)
  })

  it('mensuelle, trimestrielle, annuelle et fréquence inconnue : 100 + 900/3 + 1 200/12, la dernière ignorée', async () => {
    etat.corpsChargesFixes = { charges_fixes: [
      { ...SEGURO_TRIMESTRAL, id: 'f1' },
      { id: 'f2', label: 'Telemóveis', montant: '100', frequence: 'mensuel', categorie: 'telephone' },
      { id: 'f3', label: 'Software de faturação', montant: 1200, frequence: 'annuel', categorie: 'logiciel' },
      { id: 'f4', label: 'Fréquence inconnue', montant: 5000, frequence: 'semanal', categorie: 'autre' },
    ] }
    const c = monter()
    await attendreResultats(c)

    // 100 + 300 + 100 = 500 €/mois ; 12 mois = 6 000 € ÷ 40 000 € = 15 % → 4 500 € et 1 500 €.
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(4500, 'pt')}`)
    expect(ligneDetail(carte(c, 'Armazém Maia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(1500, 'pt')}`)
  })

  it('taux sous 1 % : deux décimales (100 €/an face à 40 000 € de CA = 0,25 %)', async () => {
    etat.corpsChargesFixes = { charges_fixes: [{ id: 'f9', label: 'Domínio', montant: 100, frequence: 'annuel', categorie: 'logiciel' }] }
    const c = monter()
    await attendreResultats(c)

    const gaia = carte(c, 'Moradia Gaia') as HTMLElement
    expect(libelleDetail(gaia, 'Encargos fixos')).toBe('Encargos fixos (0,25% da faturação)')
    expect(ligneDetail(gaia, 'Encargos fixos')).toBe(`-${formatPrice(75, 'pt')}`)
  })

  it('en français : libellé « Charges fixes (9 % du CA) »', async () => {
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    const c = render(
      <LanguageProvider initialLocale="fr"><RentabiliteChantierSection artisan={ARTISAN} orgRole="pro_societe" /></LanguageProvider>,
    ).container
    await waitFor(() => expect(c.textContent).toContain("Ce chantier t'a rapporté"), ATTENTE)
    const carteFr = [...c.querySelectorAll<HTMLElement>('.v5-card[style*="border-left"]')].find(el => el.textContent?.includes('Moradia Gaia')) as HTMLElement
    expect(libelleDetail(carteFr, 'Charges fixes')).toBe('Charges fixes (9 % du CA)')
    expect(ligneDetail(carteFr, 'Charges fixes')).toBe(`-${formatPrice(2700, 'fr')}`)
  })
})

// « Sois cohérent » (30/11/2026) : les durées de Rentabilidade se comptent en jours de travail de chaque obra, comme Obras.
describe('Rentabilidade : durées en jours de travail de chaque obra', () => {
  it('Moradia Gaia, du 01/10 au dimanche 29/11, au Portugal : 41 dias úteis (week-ends et 5 de outubro exclus), pas 59 jours', async () => {
    const c = monter()
    await attendreResultats(c)
    expect(c.textContent).toContain('Rua das Flores 10 · Em curso · 41 dias úteis')
  })

  it('obra qui travaille aussi le samedi : « dias de trabalho », les neuf samedis comptés (50)', async () => {
    etat.obras = [{ ...OBRAS_SUR_UN_AN[0], jours_travail: { semaine: [1, 2, 3, 4, 5, 6] } }, ...OBRAS_SUR_UN_AN.slice(1)]
    const c = monter()
    await attendreResultats(c)
    expect(c.textContent).toContain('Rua das Flores 10 · Em curso · 50 dias de trabalho')
  })

  it('fériés du pays de l’obra (code postal) : Armazém Maia, 01/03 → 29/11, 190 dias úteis au Portugal, 188 en France', async () => {
    // Fériés de semaine sur la période : Portugal 5 (3/4, 1/5, 4/6, 10/6, 5/10) ; France 7 (6/4, 1/5, 8/5, 14/5, 25/5, 14/7, 11/11).
    const c = monter()
    await attendreResultats(c)
    expect(c.textContent).toContain('Rua do Porto 2 · Concluída · 190 dias úteis')
    cleanup()
    etat.obras = OBRAS_SUR_UN_AN.map(o => (o.id === 'c2' ? { ...o, code_postal: '13008' } : o))
    const fr = monter()
    await attendreResultats(fr)
    expect(fr.textContent).toContain('Rua do Porto 2 · Concluída · 188 dias úteis')
  })
})

describe('Rentabilidade : détail d’une obra en jours de travail', () => {
  it('Moradia Gaia (fin le 20/11) : 41 / 36 dias úteis, +5 dias úteis de atraso, 22 dias úteis/mês, simulateur en dias úteis', async () => {
    const c = monter()
    await attendreResultats(c)
    const ligneGaia = [...c.querySelectorAll<HTMLElement>('tr')].find(tr => tr.textContent?.startsWith('Moradia Gaia')) as HTMLElement
    await act(async () => { ligneGaia.click() })
    // Du 01/10 au 20/11 : 36 dias úteis ; du 21/11 au dimanche 29/11, cinq jours de travail perdus (23 au 27).
    await waitFor(() => expect(c.textContent).toContain('41 / 36 dias úteis'), ATTENTE)
    expect(c.textContent).toContain('+5 dias úteis de atraso')
    expect(c.textContent).toContain('22 dias úteis/mês')
    expect(c.textContent).toContain('Dias úteis adicionais')
  })

  it('obra qui travaille aussi le samedi : 26 dias de trabalho/mês et « Dias de trabalho adicionais »', async () => {
    etat.obras = [{ ...OBRAS_SUR_UN_AN[0], jours_travail: { semaine: [1, 2, 3, 4, 5, 6] } }, ...OBRAS_SUR_UN_AN.slice(1)]
    const c = monter()
    await attendreResultats(c)
    const ligneGaia = [...c.querySelectorAll<HTMLElement>('tr')].find(tr => tr.textContent?.startsWith('Moradia Gaia')) as HTMLElement
    await act(async () => { ligneGaia.click() })
    await waitFor(() => expect(c.textContent).toContain('26 dias de trabalho/mês'), ATTENTE)
    expect(c.textContent).toContain('Dias de trabalho adicionais')
  })
})
