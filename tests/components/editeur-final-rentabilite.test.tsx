/**
 * Fenêtre d'analyse de rentabilité de l'éditeur du design final : les choix, ce qui part, d'où viennent les valeurs, le
 * résultat dans les deux langues, un résultat qui ne correspond plus aux choix, et chaque échec. Les appels et les corps du
 * formulaire actuel sont dans rentabilite-devis-envois.test.tsx : la logique est la même.
 */
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (importOriginal) => ({ ...await importOriginal<typeof import('@/lib/i18n/context')>(), useLocale: () => ecran.locale }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/analyse-rentabilite')).supabaseAvecSession())

import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { FenetreDeRentabilite, lignesAAnalyser } from '@/components/dashboard/final/editeur/FenetreDeRentabilite'
import { bilan, court, estLisible, reglagesDeLaSociete, taux } from '@/components/dashboard/final/editeur/rentabilite/textes'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { ANALYSE, LIGNE, MEMBRES, preparerLAnalyse, RESULTAT, serveur, session } from '../helpers/analyse-rentabilite'
import { lignesDuTableau, paroles, propre } from '../helpers/ecran-final'

beforeEach(() => {
  preparerLAnalyse()
  ecran.locale = 'fr'
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const laisser = () => act(async () => { await new Promise((suite) => { setTimeout(suite, 5) }) })
const TOTAUX = { totalHT: 700, totalTTC: 840, remise: 0, baseRemise: 700 }

type Changement = Partial<Record<keyof EditeurDevisBtp, unknown>>
/** Ce que l'éditeur donne à la fenêtre ; `changer` fait ce que ferait l'éditeur derrière elle. */
async function ouvrir(depart: Changement = {}) {
  const page = { ouverte: true, changer: (_: Changement) => {} }
  function Editeur() {
    const [champs, setChamps] = useState<Changement>({ showRentaModal: true, ...depart })
    page.changer = (suite) => act(() => { setChamps((avant) => ({ ...avant, ...suite })) })
    page.ouverte = Boolean(champs.showRentaModal)
    const ed = {
      locale: ecran.locale, docType: 'devis', lines: [LIGNE], totaux: TOTAUX, regimeTva: 'classique', paysTva: 'fr', statutJuridique: 'SARL', tx: traducteurDevisBtp(ecran.locale),
      setShowRentaModal: (showRentaModal: boolean) => setChamps((avant) => ({ ...avant, showRentaModal })), ...champs,
    } as unknown as EditeurDevisBtp
    return <FenetreDeRentabilite ed={ed} />
  }
  const vue = render(<Editeur />)
  await laisser()
  return { ...vue, page }
}
const fenetre = () => screen.getByRole('dialog')
const bouton = (nom: string | RegExp) => within(fenetre()).getByRole('button', { name: nom })
const cliquer = async (nom: string | RegExp) => { fireEvent.click(bouton(nom)); await laisser() }
const analyser = () => cliquer(/^Anal/)
const champ = (nom: string | RegExp) => within(fenetre()).getByLabelText(nom)
const taper = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const cocher = (nom: string | RegExp) => fireEvent.click(within(fenetre()).getByRole('checkbox', { name: nom }))
const valeurs = () => [...fenetre().querySelectorAll('.cb-dec-l > div')].map((e) => [...e.children].map((c) => propre(c.textContent)).join(' : '))
const erreur = () => propre(within(fenetre()).queryByRole('alert')?.textContent)
const resultat = () => within(fenetre()).queryByRole('region')
const ITEMS = [{ description: 'Pose de carrelage', qty: 10, unit: 'm2', priceHT: 40, totalHT: 400 }]
const DE_LA_SOCIETE = { coutHoraireOverride: 17.75, chargesPatronalesPctOverride: 42, chargesFixesMensuellesOverride: 600 }

describe('à l’ouverture', () => {
  it('fermée, elle ne lit rien', async () => {
    await ouvrir({ showRentaModal: false })
    expect(serveur.lectures).toEqual([])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('l’équipe cochée, la durée d’avant, et d’où viennent les valeurs', async () => {
    await ouvrir()
    expect(fenetre()).toHaveAccessibleName('Rentabilité du devis')
    expect(within(fenetre()).getAllByRole('checkbox').map((e) => [propre(e.closest('label')!.textContent), (e as HTMLInputElement).checked])).toEqual([
      ["AEAna ExempleChef d'équipe20 €/h", true], ['RMRui ModeloFaçadier15,50 €/h', true],
    ])
    expect(fenetre()).toHaveTextContent('2 sur 2 cochées')
    expect([champ(/Jours/), champ(/Heures/)]).toEqual([expect.objectContaining({ value: '5' }), expect.objectContaining({ value: '8' })])
    expect(valeurs()).toEqual(['Statut juridique : SARL', 'Coût horaire, hors charges (moyenne des personnes cochées) : 17,75 €/h', 'Charges patronales (vos réglages) : 42 %', 'Charges fixes du mois : 600 €'])
    expect(['Coût horaire (€)', 'Charges patronales (%)', 'Charges fixes du mois (€)'].map((nom) => (champ(nom) as HTMLInputElement).placeholder)).toEqual(['17,75', '42', '600'])
    expect(bouton('Analyser')).toBeEnabled()
    expect(resultat()).toBeNull()
  })

  it.each([
    ['devis', 'fr', 'Rentabilité du devis', 'Analyser'], ['facture', 'fr', 'Rentabilité de la facture', 'Analyser'],
    ['devis', 'pt', 'Rentabilidade do orçamento', 'Analisar'], ['facture', 'pt', 'Rentabilidade da fatura', 'Analisar'],
  ] as const)('%s en %s : « %s »', async (docType, langue, titre, action) => {
    ecran.locale = langue
    await ouvrir({ docType })
    expect(fenetre()).toHaveAccessibleName(titre)
    expect(bouton(action)).toBeInTheDocument()
  })

  it('Tab continue après « Ajuster les valeurs », vers les champs et le bouton', async () => {
    await ouvrir()
    const titre = fenetre().querySelector('summary')!
    titre.focus()
    // Vrai : la garde du focus laisse le navigateur passer à la commande suivante.
    expect(fireEvent.keyDown(titre, { key: 'Tab' })).toBe(true)
    expect(titre).toHaveFocus()
  })

  it('société portugaise sans réglages : sa forme et son taux, jamais ceux de la France', async () => {
    serveur.reponses.settings.corps = { settings: null }
    serveur.reponses.charges_fixes.corps = { charges_fixes: [] }
    ecran.locale = 'pt'
    await ouvrir({ paysTva: 'pt', statutJuridique: 'Sociedade por quotas (Lda)' })
    expect(valeurs()).toEqual([
      expect.stringMatching(/^Forma jurídica : .*Lda/), 'Custo por hora, sem encargos (média das pessoas marcadas) : 17,75 €/h', 'Encargos patronais (taxa habitual desta forma jurídica) : 24 %', 'Custos fixos do mês : nenhum registado',
    ])
    cleanup()
    // Affichée en français, elle reste portugaise : la langue ne change que les mots.
    ecran.locale = 'fr'
    await ouvrir({ paysTva: 'pt', statutJuridique: 'Sociedade por quotas (Lda)' })
    expect(valeurs()[2]).toBe('Charges patronales (taux habituel de ce statut) : 24 %')
    // Les trois taux d'origine de la base sont français : jamais saisis, ils ne valent rien pour elle.
    expect(reglagesDeLaSociete({ statut_juridique: 'sarl', charges_patronales_pct: 45, taux_is: 25, taux_cotisations_patron: 45 } as never, 'PT', 'Lda').charges_patronales_pct).toBe(24)
    expect(reglagesDeLaSociete({ charges_patronales_pct: 30 }, 'PT', 'Lda').charges_patronales_pct).toBe(30)
    expect(reglagesDeLaSociete(null, 'FR', 'SAS')).toMatchObject({ statut_juridique: 'sas', charges_patronales_pct: undefined })
  })
})

describe('ce qui part', () => {
  it('toute l’équipe et les valeurs de la société, puis les choix de l’utilisateur', async () => {
    await ouvrir()
    await analyser()
    cocher(/Ana/)
    taper(/Jours/, '2.5')
    taper(/Heures/, '7')
    await analyser()
    taper('Coût horaire (€)', '0')
    taper('Charges patronales (%)', '30.5')
    taper('Charges fixes du mois (€)', '0')
    await analyser()
    expect(serveur.analyses).toEqual([
      { items: ITEMS, nbPersonnes: 2, joursChantier: 5, heuresParJour: 8, ...DE_LA_SOCIETE },
      { items: ITEMS, nbPersonnes: 1, joursChantier: 2.5, heuresParJour: 7, ...DE_LA_SOCIETE, coutHoraireOverride: 15.5 },
      { items: ITEMS, nbPersonnes: 1, joursChantier: 2.5, heuresParJour: 7, coutHoraireOverride: 0, chargesPatronalesPctOverride: 30.5, chargesFixesMensuellesOverride: 0 },
    ])
  })

  it('seulement la main-d’œuvre chiffrée, au prix vraiment facturé', async () => {
    const lines = [LIGNE, { ...LIGNE, id: 2, qty: 0 }, { ...LIGNE, id: 3, priceHT: 0, totalHT: 0 }]
    expect(lignesAAnalyser({ lines: lines as never })).toHaveLength(1)
    await ouvrir({ lines, totaux: { ...TOTAUX, remise: 40, baseRemise: 400 } })
    await analyser()
    expect(serveur.analyses).toEqual([expect.objectContaining({ items: [{ ...ITEMS[0], priceHT: 36, totalHT: 360 }] })])
  })

  it.each([
    [/Jours/, '', 'Jours sur le chantier : entre 0,5 et 365.'], [/Jours/, '366', 'Jours sur le chantier : entre 0,5 et 365.'], [/Heures/, '0.5', 'Heures par jour : entre 1 et 14.'],
    ['Coût horaire (€)', '501', 'Coût horaire (€) : entre 0 et 500.'], ['Charges patronales (%)', '-1', 'Charges patronales (%) : entre 0 et 100.'],
    ['Charges fixes du mois (€)', '100001', 'Charges fixes du mois (€) : entre 0 et 100 000.'],
  ])('hors des bornes (%s « %s ») : rien ne part, le champ est marqué et prend le curseur', async (nom, texte, message) => {
    await ouvrir()
    taper(nom, texte)
    await analyser()
    expect(erreur()).toBe(message)
    expect(serveur.analyses).toEqual([])
    expect(champ(nom)).toHaveAttribute('aria-invalid', 'true')
    expect(champ(nom)).toHaveFocus()
    expect(champ(nom).closest('details')?.open ?? true).toBe(true)
    taper(nom, '2')
    expect(erreur()).toBeUndefined()
  })

  it('un nombre à moitié tapé se signale, même replié', async () => {
    await ouvrir()
    const cout = champ('Coût horaire (€)') as HTMLInputElement
    Object.defineProperty(cout, 'validity', { value: { badInput: true } })
    cout.checkValidity = () => cout.dispatchEvent(new Event('invalid', { cancelable: true }))
    await analyser()
    expect(erreur()).toBe('Vérifiez le champ signalé : la valeur est incomplète.')
    expect(cout.closest('details')).toHaveAttribute('open')
    expect(serveur.analyses).toEqual([])
  })

  it('personne de coché, équipe encore en lecture, document vidé ou trop long : une phrase', async () => {
    const { unmount } = await ouvrir()
    cocher(/Ana/)
    cocher(/Rui/)
    await analyser()
    expect(erreur()).toBe('Cochez au moins une personne.')
    expect(within(fenetre()).getAllByRole('checkbox')[0]).toHaveFocus()
    cocher(/Ana/)
    expect(erreur()).toBeUndefined()
    unmount()
    const suite = await ouvrir({ lines: [] })
    await analyser()
    expect(erreur()).toBe("Ajoutez une ligne de main-d'œuvre chiffrée.")
    suite.page.changer({ lines: Array.from({ length: 101 }, (_, id) => ({ ...LIGNE, id })) })
    await analyser()
    expect(erreur()).toBe("L'analyse prend 100 lignes au plus : ce document en a 101.")
    suite.unmount()
    serveur.reponses.membres.corps = { membres: Array.from({ length: 101 }, (_, i) => ({ ...MEMBRES[0], id: `p${i}` })) }
    await ouvrir()
    await analyser()
    expect(erreur()).toBe("L'analyse prend 100 personnes au plus.")
    expect(serveur.analyses).toEqual([])
  })

  it('un seul envoi à la fois ; les données encore en lecture ne partent pas', async () => {
    let repondre = () => {}
    serveur.attente = new Promise((suite) => { repondre = suite })
    await ouvrir()
    fireEvent.click(bouton('Analyser'))
    fireEvent.click(bouton('Analyser'))
    await laisser()
    expect(serveur.analyses).toHaveLength(1)
    // Fenêtre retenue jusqu'à la réponse, comme toutes celles qui envoient : aucun résultat n'arrive après coup.
    fireEvent.keyDown(fenetre(), { key: 'Escape' })
    expect(fenetre()).toBeInTheDocument()
    repondre()
    await laisser()
    expect(resultat()).toBeInTheDocument()
  })
})

describe('ce qui manque', () => {
  it('listes non lues : dites, jamais remplacées par 0 € ou 25 €/h, et relues sur demande', async () => {
    for (const table of ['settings', 'membres', 'charges_fixes']) serveur.reponses[table].statut = 500
    await ouvrir()
    expect(valeurs()).toEqual(['Statut juridique : SARL', 'Coût horaire, hors charges : non lu', 'Charges patronales : non lu', 'Charges fixes du mois : non lu'])
    expect(fenetre()).toHaveTextContent("L'équipe n'a pas été lue : sans elle, l'analyse compte une personne, au coût horaire que vous saisissez.")
    expect(fenetre()).not.toHaveTextContent(/25 €|\b0 €/)
    await analyser()
    expect(erreur()).toBe('Coût horaire (€) : valeur inconnue, saisissez-la.')
    expect(fenetre().querySelectorAll('[aria-invalid="true"]')).toHaveLength(3)
    expect(serveur.analyses).toEqual([])
    preparerLAnalyse()
    fireEvent.click(bouton('Réessayer'))
    await analyser()
    expect(erreur()).toBe("Les données de l'équipe se chargent encore. Réessayez dans un instant.")
    expect(valeurs()[1]).toBe('Coût horaire, hors charges (moyenne des personnes cochées) : 17,75 €/h')
    expect(within(fenetre()).queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
    expect(fenetre()).toContainElement(document.activeElement as HTMLElement)
  })

  it('équipe seule non lue : pas de coût, même avec les réglages ; « Réessayer » garde le clavier dans la fenêtre', async () => {
    serveur.reponses.membres.statut = 500
    await ouvrir()
    expect(valeurs().slice(1, 3)).toEqual(['Coût horaire, hors charges : non lu', 'Charges patronales (vos réglages) : 42 %'])
    preparerLAnalyse()
    bouton('Réessayer').focus()
    await cliquer('Réessayer')
    await laisser()
    expect(within(fenetre()).queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
    expect(within(fenetre()).getByRole('group', { name: 'Valeurs de votre société' })).toHaveFocus()
  })

  it('valeurs saisies à la place : l’analyse part pour une personne', async () => {
    for (const table of ['settings', 'membres', 'charges_fixes']) serveur.reponses[table].corps = { [table]: table === 'settings' ? null : [], restreint: true }
    await ouvrir()
    expect(fenetre()).toHaveTextContent("Vous n'avez pas accès à l'équipe")
    expect(valeurs().slice(1)).toEqual(["Coût horaire, hors charges : pas d'accès", "Charges patronales : pas d'accès", "Charges fixes du mois : pas d'accès"])
    expect(within(fenetre()).queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
    taper('Coût horaire (€)', '30')
    taper('Charges patronales (%)', '40')
    taper('Charges fixes du mois (€)', '900')
    await analyser()
    expect(serveur.analyses).toEqual([{ items: ITEMS, nbPersonnes: 1, joursChantier: 5, heuresParJour: 8, coutHoraireOverride: 30, chargesPatronalesPctOverride: 40, chargesFixesMensuellesOverride: 900 }])
  })

  it('équipe vide : dite, avec un coût présenté comme une valeur du logiciel', async () => {
    serveur.reponses.membres.corps = { membres: [] }
    await ouvrir()
    expect(fenetre()).toHaveTextContent("Votre équipe est vide : l'analyse compte une personne.")
    expect(valeurs()[1]).toBe('Coût horaire, hors charges (valeur par défaut du logiciel) : 25 €/h')
  })

  it('une personne sans coût, et une équipe coupée par le serveur', async () => {
    serveur.reponses.membres.corps = { membres: [MEMBRES[0], { id: 'm9', prenom: 'Zoé', cout_horaire: null }], plafondsAtteints: { membres: 2 } }
    await ouvrir()
    expect(fenetre()).toHaveTextContent('2 sur 2 cochées · liste incomplète')
    expect(fenetre()).toHaveTextContent('Sans coût horaire dans leur fiche : 1. Chacune de ces personnes compte à 25 €/h.')
    cocher(/Zoé/)
    expect(fenetre()).not.toHaveTextContent('Sans coût horaire')
  })
})

describe('le résultat', () => {
  it('phrases, quatre chiffres et lignes ; le clavier y arrive, le bouton change', async () => {
    await ouvrir()
    await analyser()
    const zone = resultat()!
    expect(zone).toHaveFocus()
    expect(zone).toHaveAccessibleName('Résultat')
    expect(zone.querySelector('.cb-fin-h .st')).toHaveTextContent('Marge correcte')
    expect(propre(zone.querySelector('p')!.textContent)).toBe(
      'Marge de 24,4 % hors matériaux. 1 ligne sous les prix du marché. 1 ligne au-dessus des prix du marché : risque de perdre le chantier. 1 ligne sans prix de référence : elle ne se compare pas.',
    )
    expect([...zone.querySelectorAll('.cb-real > div')].map((e) => propre(e.textContent))).toEqual([
      "Chiffre d'affaires HT1 600 €Total TTC : 840 €", "Main-d'œuvre1 160 €40 h × 20 €/h + 45 % de charges", 'Charges fixes50 €5 jours sur 30 × 300 €/mois', 'Bénéfice hors matériaux390 €Marge de 24,4 %',
    ])
    expect(zone).toHaveTextContent("L'analyse ne prend que la main-d'œuvre")
    expect(within(zone).getAllByRole('columnheader').map((e) => e.textContent)).toEqual(['Prestation', 'Prix du devis', 'Prix moyen du marché', 'Écart', 'Verdict'])
    expect(lignesDuTableau()).toEqual([
      ['Pose de carrelageRéférence : Pose carrelage sol', '40 €/m²', '50 €/m²', '−20,0 %', 'Trop bas'], ['PeintureRéférence : Peinture mur', '40 €/m²', '38,50 €/m²', '+3,9 %', 'Dans le marché'],
      ['DéposeRéférence : Dépose sol', '40 €/m²', '25 €/m²', '+60,0 %', 'Trop haut'], ['Divers', '40 €/m²', '—', '—', 'Non analysée'],
    ])
    expect(fenetre()).not.toHaveTextContent(/✅|marché français/)
    expect(bouton('Analyser de nouveau')).toBeInTheDocument()
  })

  it('société portugaise : le prix moyen est celui de la France, et cela se dit dans les deux langues', async () => {
    const { unmount } = await ouvrir({ paysTva: 'pt', statutJuridique: 'Lda', docType: 'facture' })
    await analyser()
    expect(within(fenetre()).getAllByRole('columnheader').map((e) => e.textContent).slice(1, 3)).toEqual(['Prix de la facture', 'Prix moyen en France'])
    expect(fenetre()).toHaveTextContent("Les prix de référence du logiciel sont français : pour une société portugaise, l'écart n'est qu'indicatif.")
    expect(fenetre()).toHaveTextContent('1 ligne sous les prix du marché français.')
    unmount()
    ecran.locale = 'pt'
    await ouvrir({ paysTva: 'pt', statutJuridique: 'Lda', regimeTva: 'autoliquidation_btp' })
    await analyser()
    expect(within(fenetre()).getAllByRole('columnheader').map((e) => e.textContent)).toEqual(['Serviço', 'Preço do orçamento', 'Preço médio em França', 'Desvio', 'Avaliação'])
    expect([...fenetre().querySelectorAll('.cb-real > div')].map((e) => propre(e.textContent))).toEqual([
      'Volume de negócios sem IVA1 600 €Total sem IVA: 840 €', 'Mão de obra1 160 €40 h × 20 €/h + 45 % de encargos', 'Custos fixos50 €5 dias em 30 × 300 €/mês', 'Lucro sem materiais390 €Margem de 24,4 %',
    ])
    expect(fenetre()).toHaveTextContent('Os preços de referência do software são franceses')
    const francais = paroles(fenetre()).filter((texte) => /\b(chantier|devis|équipe|charges|coût|marché|vous|votre|HT|TTC)\b/i.test(texte))
    expect(francais).toEqual([])
  })

  it('une société française lue en portugais garde le marché, sans le pays', async () => {
    ecran.locale = 'pt'
    await ouvrir()
    await analyser()
    expect(within(fenetre()).getAllByRole('columnheader')[2]).toHaveTextContent('Preço médio do mercado')
    expect(fenetre()).not.toHaveTextContent('franceses')
  })

  it.each([
    ['critique', -12.5, -200, 'Marge de -12,5 % hors matériaux. Visez au moins 20 %. Perte estimée de 200 € sur la durée du chantier.', 'Margem de -12,5 % sem materiais. O objetivo é de, pelo menos, 20 %. Prejuízo estimado de 200 € ao longo da obra.'],
    ['attention', 15, 240, 'Marge de 15 % hors matériaux. Visez au moins 25 %.', 'Margem de 15 % sem materiais. O objetivo é de, pelo menos, 25 %.'],
    ['excellent', 40, 640, 'Marge de 40 % hors matériaux.', 'Margem de 40 % sem materiais.'],
  ] as const)('niveau « %s »', (niveau, margePct, beneficeNet, fr, pt) => {
    const autre = { ...RESULTAT, niveau, totaux: { ...RESULTAT.totaux, margePct, beneficeNet }, stats: { ...RESULTAT.stats, nbTropBas: 0, nbTropHaut: 0, nbNonAnalysees: 0 } }
    expect([false, true].map((isPt) => propre(bilan(autre, false, isPt).join(' ')))).toEqual([fr, pt])
  })

  it('un chantier à perte se voit : étiquette et tuile rouges', async () => {
    serveur.reponses[ANALYSE].corps = { ...RESULTAT, niveau: 'critique', totaux: { ...RESULTAT.totaux, beneficeNet: -200, margePct: -12.5 } }
    await ouvrir()
    await analyser()
    expect(resultat()!.querySelector('.cb-fin-h .st')).toHaveClass('bad')
    expect(resultat()!.querySelectorAll('.cb-real > div')[3]).toHaveClass('tom-r')
  })

  it('plusieurs lignes : les accords', () => {
    const autre = { ...RESULTAT, niveau: 'correct' as const, stats: { ...RESULTAT.stats, nbTropBas: 2, nbTropHaut: 3, nbNonAnalysees: 4 } }
    expect(bilan(autre, false, false).slice(1)).toEqual(['2 lignes sous les prix du marché.', '3 lignes au-dessus des prix du marché : risque de perdre le chantier.', '4 lignes sans prix de référence : elles ne se comparent pas.'])
    expect(bilan(autre, true, true).slice(1)).toEqual(['2 linhas abaixo dos preços do mercado francês.', '3 linhas acima dos preços do mercado francês: risco de perder a obra.', '4 linhas sem preço de referência: não se comparam.'])
    expect([court(100), court(7.5), court(23.75), propre(taux(0))]).toEqual(['100', '7,5', '23,75', '0 %'])
  })
})

describe('un résultat qui ne correspond plus', () => {
  const PERIME = "Vos choix ou le document ont changé depuis l'analyse : analysez de nouveau."
  it.each([
    ['une personne décochée', () => cocher(/Ana/), () => cocher(/Ana/)], ['des jours changés', () => taper(/Jours/, '6'), () => taper(/Jours/, '5')],
    ['un coût ajusté', () => taper('Coût horaire (€)', '40'), () => taper('Coût horaire (€)', '')],
  ])('%s : il s’efface, et revient si l’on revient au choix d’avant', async (_, changer, revenir) => {
    await ouvrir()
    await analyser()
    changer()
    expect(resultat()).toBeNull()
    expect(fenetre()).toHaveTextContent(PERIME)
    revenir()
    expect(resultat()).toBeInTheDocument()
    expect(fenetre()).not.toHaveTextContent(PERIME)
  })

  it('fermée puis rouverte : les choix et le résultat restent, sauf si une ligne du document a changé', async () => {
    const { page } = await ouvrir()
    taper(/Jours/, '3')
    cocher(/Rui/)
    await analyser()
    await cliquer('Fermer')
    expect(page.ouverte).toBe(false)
    page.changer({ showRentaModal: true })
    await laisser()
    expect(champ(/Jours/)).toHaveValue(3)
    expect(fenetre()).toHaveTextContent('1 sur 2 cochées')
    expect(resultat()).toBeInTheDocument()
    page.changer({ lines: [{ ...LIGNE, priceHT: 41, totalHT: 410 }] })
    expect(resultat()).toBeNull()
    expect(fenetre()).toHaveTextContent(PERIME)
  })

  it('choix changé pendant l’analyse : la réponse ne passe pas pour à jour', async () => {
    let repondre = () => {}
    serveur.attente = new Promise((suite) => { repondre = suite })
    await ouvrir()
    fireEvent.click(bouton('Analyser'))
    await laisser()
    taper(/Jours/, '9')
    repondre()
    await laisser()
    expect(resultat()).toBeNull()
    expect(fenetre()).toHaveTextContent(PERIME)
  })
})

describe('échecs', () => {
  const NON_ABOUTI = "L'analyse n'a pas abouti. Réessayez dans un instant."
  it.each([
    [401, { fr: "Votre session a expiré. Reconnectez-vous, puis relancez l'analyse.", pt: 'A sessão expirou. Inicie sessão novamente e repita a análise.' }],
    [429, { fr: "Trop d'analyses en peu de temps. Attendez une minute, puis réessayez.", pt: 'Demasiadas análises em pouco tempo. Aguarde um minuto e tente novamente.' }],
    [400, { fr: 'Le serveur a refusé ces valeurs. Vérifiez vos choix et les lignes du document.', pt: 'O servidor recusou estes valores. Verifique as escolhas e as linhas do documento.' }],
    [500, { fr: NON_ABOUTI, pt: 'Não foi possível concluir a análise. Tente novamente dentro de momentos.' }],
    [0, { fr: "Le serveur n'a pas répondu. Vérifiez votre connexion, puis réessayez.", pt: 'O servidor não respondeu. Verifique a ligação e tente novamente.' }],
  ])('réponse %s : une phrase dans la langue de l’écran, la saisie gardée', async (statut, message) => {
    serveur.reponses[ANALYSE] = { statut, corps: { error: 'détail technique' } }
    for (const langue of ['fr', 'pt'] as const) {
      ecran.locale = langue
      const { unmount } = await ouvrir()
      taper(/^(Jours|Dias)/, '3')
      await analyser()
      expect(erreur()).toBe(message[langue])
      expect(champ(/^(Jours|Dias)/)).toHaveValue(3)
      expect(resultat()).toBeNull()
      unmount()
    }
  })

  it('session fermée : rien ne part', async () => {
    await ouvrir()
    session.jeton = null
    await analyser()
    expect(erreur()).toBe("Votre session a expiré. Reconnectez-vous, puis relancez l'analyse.")
    expect(serveur.analyses).toEqual([])
  })

  it('réponse sans chiffres ou illisible : un échec ; le résultat encore bon reste', async () => {
    await ouvrir()
    await analyser()
    serveur.reponses[ANALYSE] = { statut: 200, corps: 'page de panne' }
    await analyser()
    expect(erreur()).toBe(NON_ABOUTI)
    expect(resultat()).toBeInTheDocument()
    serveur.reponses[ANALYSE] = { statut: 200, corps: {} }
    await analyser()
    expect(erreur()).toBe(NON_ABOUTI)
    expect(resultat()).toBeNull()
    expect(estLisible(null)).toBe(false)
  })
})
