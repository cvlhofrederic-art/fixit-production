// tests/components/rentabilite-charges-fixes.test.tsx
//
// Rentabilidade (tableau de bord BTP pro, orgRole 'pro_societe') : les charges fixes de la société (onglet « Frais
// fixes » de la Contabilidade IA, table charges_fixes) entrent dans le bénéfice net de chaque obra.
//
// Défaut corrigé le 29/11/2026, deux causes : la lecture /api/btp?table=charges_fixes partait sans jeton (la route
// répond 401 : getAuthUser ne lit que « Authorization: Bearer … »), et la réponse { charges_fixes: [...] } était lue
// comme un tableau (« data.reduce is not a function », rejet non géré). La quote-part restait à 0 : la ligne
// « Encargos fixos » affichait 0 € et « Esta obra rendeu-lhe » était surévalué de la quote-part moins l'IRC qu'elle fait
// économiser (225 € de charges, 186,75 € de bénéfice en trop dans le premier cas ci-dessous). Le KPI « Lucro Líquido »,
// le « +X € » des cartes et la marge réelle ne passent pas par le moteur : ils ne changent pas.
//
// La route est simulée comme la vraie (401 sans jeton, { charges_fixes } avec) ; le vrai moteur tourne
// (calculeQuotePartFixes, calculeRentabilite, calculeChargesFiscales) sur des taux de référence non vides. Modèle
// d'imputation inchangé : un mois de charges fixes, réparti au prorata du CA de toutes les obras non annulées.
// Données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { cleanup, render, waitFor, act } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  /** Jeton de la session simulée ; null : aucune session. */
  jeton: 'jeton-essai' as string | null,
  /** Corps renvoyé par la route pour table=charges_fixes quand le jeton est présent. */
  corpsChargesFixes: { charges_fixes: [] } as unknown,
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

const ARTISAN = { id: 'art-1', user_id: 'u1', company_name: 'Construções Exemplo, Lda', category: '', bio: '', specialties: [], email: 'geral@exemplo.pt', phone: '' } as never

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
  // Deux obras, CA porté par le budget (ni situation ni facture), aucun coût : 30 000 € et 10 000 €, soit 75 % et 25 %
  // du CA de la période.
  if (url.includes('table=chantiers')) return json({ chantiers: [
    { id: 'c1', titre: 'Moradia Gaia', client: 'Ana Costa', adresse: 'Rua das Flores 10', date_debut: '2026-10-01', date_fin: '2026-12-15', budget: 30000, statut: 'En cours' },
    { id: 'c2', titre: 'Armazém Maia', client: 'Rui Sousa', adresse: 'Rua do Porto 2', date_debut: '2026-09-01', date_fin: '2026-10-31', budget: 10000, statut: 'Terminé' },
  ] })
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
  // Dimanche 29 novembre 2026, midi : taux en vigueur et durées stables.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 29, 12, 0, 0) })
  etat.jeton = 'jeton-essai'
  etat.corpsChargesFixes = { charges_fixes: [] }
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

/** Montant d'une ligne du détail des encargos (« Encargos fixos », « Margem bruta »…) de la carte. */
function ligneDetail(el: HTMLElement, libelle: string): string | undefined {
  const ligne = [...el.querySelectorAll('details div.flex.justify-between')]
    .find(d => d.querySelector('span')?.textContent === libelle)
  return ligne?.querySelectorAll('span')[1]?.textContent ?? undefined
}

/** Bénéfice net affiché par « Esta obra rendeu-lhe ». */
const beneficeAffiche = (el: HTMLElement) => el.querySelector('.text-lg.font-bold')?.textContent

/**
 * Attend que les deux cartes portent le résultat du moteur. Le moteur ne calcule qu'une fois la lecture des charges
 * fixes terminée (réussie ou non) : le résultat affiché est donc déjà celui qui en tient compte.
 */
async function attendreResultats(c: HTMLElement) {
  await waitFor(() => {
    expect(carte(c, 'Moradia Gaia')).toBeTruthy()
    expect(carte(c, 'Armazém Maia')).toBeTruthy()
    expect(etat.autorisations.length).toBeGreaterThan(0)
  })
  // Rendus en attente éventuels.
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
}

describe('Rentabilidade : charges fixes de la société dans le bénéfice net des obras', () => {
  it('lit les charges fixes avec le jeton et impute 300 €/mois au prorata du CA (225 € et 75 €)', async () => {
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    const c = monter()
    await attendreResultats(c)

    expect(etat.autorisations).toEqual(['Bearer jeton-essai'])
    const gaia = carte(c, 'Moradia Gaia') as HTMLElement
    const maia = carte(c, 'Armazém Maia') as HTMLElement
    // 900 € / 3 = 300 € pour le mois ; 30 000 / 40 000 = 75 % → 225 € ; 10 000 / 40 000 = 25 % → 75 €.
    await waitFor(() => expect(ligneDetail(gaia, 'Encargos fixos')).toBe(`-${formatPrice(225, 'pt')}`))
    expect(ligneDetail(maia, 'Encargos fixos')).toBe(`-${formatPrice(75, 'pt')}`)
    // Bénéfice net : (CA − quote-part) − IRC 17 % (aucun coût, aucune masse salariale, pas de derrama dans ces taux).
    // Moradia Gaia : 30 000 − 225 = 29 775 ; IRC 5 061,75 ; net 24 713,25. Armazém Maia : 9 925 ; IRC 1 687,25 ; 8 237,75.
    expect(beneficeAffiche(gaia)).toBe(`Esta obra rendeu-lhe ${formatPrice(24713.25, 'pt')}`)
    expect(beneficeAffiche(maia)).toBe(`Esta obra rendeu-lhe ${formatPrice(8237.75, 'pt')}`)
    expect(ligneDetail(gaia, 'Líquido no seu bolso')).toBe(formatPrice(24713.25, 'pt'))
    expect(avertissementsEcran()).toEqual([])
  })

  it('contre-témoin : sans charge fixe, quote-part nulle et bénéfice de 24 900 € (ce qu’affichait l’écran avant)', async () => {
    const c = monter()
    await attendreResultats(c)

    const gaia = carte(c, 'Moradia Gaia') as HTMLElement
    expect(ligneDetail(gaia, 'Encargos fixos')).toBe(`-${formatPrice(0, 'pt')}`)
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
    })
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    // Obras et taux chargés, charges fixes pas encore : pas de « Esta obra rendeu-lhe 24 900 € » provisoire.
    expect(c.textContent).not.toContain('Esta obra rendeu-lhe')

    await act(async () => { liberer() })
    await attendreResultats(c)
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(225, 'pt')}`)
  })

  it('sans session, la route refuse (401) : quote-part à 0 et avertissement en console, sans rejet non géré', async () => {
    etat.jeton = null
    etat.corpsChargesFixes = { charges_fixes: [SEGURO_TRIMESTRAL] }
    const c = monter()
    await waitFor(() => expect(avertissementsEcran()).toEqual([expect.stringContaining('HTTP 401')]))
    await attendreResultats(c)

    expect(etat.autorisations).toEqual([null])
    expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(0, 'pt')}`)
    expect(beneficeAffiche(carte(c, 'Moradia Gaia') as HTMLElement)).toBe(`Esta obra rendeu-lhe ${formatPrice(24900, 'pt')}`)
  })

  it('réponse sans liste charges_fixes (tableau nu) : quote-part à 0 et avertissement, sans « reduce is not a function »', async () => {
    etat.corpsChargesFixes = [SEGURO_TRIMESTRAL]
    const c = monter()
    await waitFor(() => expect(avertissementsEcran()).toEqual([expect.stringContaining('sans liste charges_fixes')]))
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

    // 100 + 300 + 100 = 500 €/mois ; Moradia Gaia 75 % → 375 €, Armazém Maia 25 % → 125 €.
    await waitFor(() => expect(ligneDetail(carte(c, 'Moradia Gaia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(375, 'pt')}`))
    expect(ligneDetail(carte(c, 'Armazém Maia') as HTMLElement, 'Encargos fixos')).toBe(`-${formatPrice(125, 'pt')}`)
  })
})
