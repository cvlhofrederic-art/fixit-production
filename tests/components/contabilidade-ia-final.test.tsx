// Comptabilité intelligente du design final : ses chiffres, ses droits, ses manques et ses écritures, dans les deux langues.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { CHARGES, ligneRentabilite, LIGNES, REGLAGES } from '../helpers/compta-btp'
import { ecrits, EQUIPE, FACTURE, indicateurs, lu, ouvrirCompta, rangees, refus, reinitialiser, serveur, tous } from '../helpers/contabilidade-ia'

beforeEach(() => { reinitialiser(); vi.mocked(toast.warning).mockClear(); vi.mocked(toast.success).mockClear() })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

const FISCAL = '.cia-fis .ft-ic > div'
const valeurs = (vue: { container: HTMLElement }) => indicateurs(vue).map((carte) => carte.split('|')[1])

describe('tableau de bord', () => {
  it('indicateurs : facturation à ce jour, coûts, marge et ce qui reste après gérant, charges fixes et amortissements', async () => {
    const vue = await ouvrirCompta()
    // Alpha : 71 % de 10 000 € dépassent les 6 000 € facturés. Beta, terminé : 3 000 €. Coûts 4 500 + 4 500.
    // 1 100 − (3 800 + 1 100 + 100) × 1,4 mois.
    expect(indicateurs(vue)).toEqual([
      "CA HT cumulé|10 100 €|2 chantiers · 1,4 mois d'activité", 'Charges de sous-traitance|9 000 €|coût total des chantiers',
      'Marge brute|10,9%|1 100 € · objectif 30 %', 'Trésorerie|-5 900 €|bénéfice net après impôts',
    ])
    // TVA : 1 200 € facturés, moins 20 % de 2 100 € de dépenses.
    expect(tous(vue, FISCAL)).toEqual(['Taux effectif0%', 'Impôt0 €', 'TVA à payer780 €', 'Net après impôts-5 900 €'])
  })

  it('les factures priment quand elles dépassent l’avancement', async () => {
    const vue = await ouvrirCompta({ documents: [{ ...FACTURE, lines: [{ id: 1, description: 'Travaux', qty: 1, priceHT: 9000, tvaRate: 20, totalHT: 9000 }] } as unknown as typeof FACTURE] })
    expect(valeurs(vue)[0]).toBe('12 000 €')
  })

  it('en portugais, une société portugaise : IRC, IVA à 23 %, libellés traduits', async () => {
    const vue = await ouvrirCompta({ langue: 'pt', pays: 'PT' })
    expect(indicateurs(vue).map((carte) => carte.split('|')[0])).toEqual(['Faturação s/ IVA acumulada', 'Encargos subempreitada', 'Margem bruta', 'Tesouraria'])
    // 1 200 € facturés, moins 23 % de 2 100 €.
    expect(tous(vue, FISCAL)[2]).toBe('IVA a pagar717 €')
    expect(vue.container.textContent).toContain('IRC 2030')
    expect(vue.container.textContent).toMatch(/derrama municipal/)
  })

  it('le pays est celui de la fiche, pas celui de la langue', async () => {
    const vue = await ouvrirCompta({ langue: 'fr', pays: 'PT' })
    expect(tous(vue, FISCAL)[2]).toBe('TVA à payer717 €')
    expect(vue.container.textContent).toContain('IRC 2030')
    expect(vue.container.textContent).not.toContain('IS 2030')
  })

  it('IR ou IS : seulement pour une société française, et si l’IR coûte moins', async () => {
    serveur.tables.rentabilite = [ligneRentabilite({ budget: 90000, cout_total: 40000, statut: 'Terminé', date_debut: '2030-01-22' })]
    serveur.tables.chantiers = []
    const francaise = await ouvrirCompta()
    expect(tous(francaise, '.cia-a.info')).toHaveLength(1)
    expect(tous(francaise, '.cia-a.info')[0]).toMatch(/^L'IR estimé \(.*€\) serait plus avantageux que l'IS \(.*€\) pour ce bénéfice\.$/)
    cleanup()
    const portugaise = await ouvrirCompta({ langue: 'pt', pays: 'PT' })
    expect(tous(portugaise, '.cia-a.info')).toEqual([])
    expect(portugaise.container.textContent).not.toMatch(/IRS|IR estimado/)
  })

  it('alertes et phrases de Léa : marge, perte, chantier le plus rentable, charges par jour', async () => {
    const vue = await ouvrirCompta()
    expect(tous(vue, '.cia-a')).toEqual(["Marge brute de 10,9 %, sous l'objectif de 30 %.", 'CH-002 · Chantier Beta est en perte (-1 500 €).'])
    expect(tous(vue, '.cia-lea p')).toEqual([
      'Le chantier le plus rentable est Chantier Alpha (CH-001), avec 36,6 % de marge et 260 € de bénéfice par homme-jour.',
      "Les charges fixes, les amortissements et le coût du gérant représentent 227,27 € par jour ouvré : chaque chantier doit couvrir sa part avant d'être bénéficiaire.",
    ])
    expect(vue.container.textContent).not.toMatch(/autoliquidation/i)
  })

  it('« Aucune alerte » se dit quand un chantier a été vérifié et que tout va bien', async () => {
    serveur.tables.rentabilite = [ligneRentabilite({ budget: 90000, cout_total: 9000, statut: 'Terminé' })]
    serveur.tables.chantiers = []
    const vue = await ouvrirCompta({ pays: 'PT' })
    expect(tous(vue, '.cia-a')).toEqual([])
    expect(lu(vue.container)).toContain('Aucune alerte')
  })

  it('un chantier en retard prévient, avec sa perte par jour', async () => {
    serveur.tables.chantiers = (serveur.tables.chantiers as object[]).map((fiche) => ({ ...fiche, statut: 'En cours', date_fin: '2030-02-15' }))
    const vue = await ouvrirCompta()
    expect(tous(vue, '.cia-a.warn')[0]).toBe('CH-001 · Chantier Alpha est en retard : perte estimée de 480 € par jour.')
    expect(tous(vue, '.cia-lea p').join(' ')).toContain('Chaque jour de retard sur CH-001 coûte environ 480 € par jour.')
  })

  it('tableau : une ligne par chantier qui a produit ou coûté, sa note, ses postes', async () => {
    await ouvrirCompta()
    const lignes = rangees()
    expect(lignes).toHaveLength(2)
    expect(lignes[0].slice(0, 5)).toEqual(['Chantier AlphaCH-001 · En cours', '7 100 €', '2 600 €', '36,6%', '10'])
    expect(lignes[1].slice(0, 5)).toEqual(['Chantier BetaCH-002 · Terminé', '3 000 €', '-1 500 €', '-50%', '0'])
  })

  it('simulateur : ouvert à la souris, repart de zéro sur un autre chantier, se ferme', async () => {
    const vue = await ouvrirCompta()
    fireEvent.click(screen.getByRole('table').querySelectorAll('tbody tr')[0])
    const curseurs = () => screen.getAllByRole('slider')
    fireEvent.change(curseurs()[0], { target: { value: '2' } })
    fireEvent.change(curseurs()[1], { target: { value: '1' } })
    // 2 600 − 2 × 480 − 8 h × 25 € × 1,4 × 5 jours pointés.
    expect(tous(vue, '.cia-res b')).toEqual(['240 €', '3,4%'])
    expect(tous(vue, '.cia-det > .cap').pop()).toBe('2 jours de retard × 480 € = 960 € · 1 ouvrier à 8 h par jour et 35 €/h pendant 5 jours déjà pointés = 1 400 €.')
    fireEvent.click(screen.getByRole('table').querySelectorAll('tbody tr')[1])
    expect(curseurs().map((curseur) => (curseur as HTMLInputElement).value)).toEqual(['0', '0'])
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryAllByRole('slider')).toHaveLength(0)
    // Tab repart du chantier qu'on vient de quitter, pas du haut de la page.
    expect(document.activeElement).toBe(screen.getByRole('table').querySelectorAll('tbody tr')[1])
  })

  it('simulateur ouvert plus haut que l’écran : il y revient', async () => {
    const vue = await ouvrirCompta()
    const zone = vue.container.querySelector('.v5-ct')!
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return (this === zone ? { top: 80, bottom: 900 } : { top: -700, bottom: -300 }) as DOMRect
    })
    zone.scrollTop = 1000
    fireEvent.click(screen.getByRole('table').querySelectorAll('tbody tr')[0])
    await waitFor(() => expect(zone.scrollTop).toBe(220))
  })

  it('survol de la marge : l’objectif et l’écart, au signe près', async () => {
    const vue = await ouvrirCompta()
    const zone = vue.container.querySelectorAll('.kpi .kx')[2]
    fireEvent.pointerMove(zone, { clientX: 10, clientY: 5 })
    expect(lu(zone.querySelector('.kx-tip'))).toBe('Objectif 30 % · écart -19,1 pts')
  })

  it('la marge sous l’objectif avertit, au-dessus elle rassure', async () => {
    const couleurAvec = async (objectif: number) => {
      serveur.tables.settings = { ...REGLAGES, objectif_marge_pct: objectif }
      const vue = await ouvrirCompta()
      const pastille = vue.container.querySelectorAll('.kpi .kpi-ic')[2].className
      cleanup()
      return pastille
    }
    expect([await couleurAvec(30), await couleurAvec(5)]).toEqual([expect.stringContaining('k-warn'), expect.stringContaining('k-ok')])
  })

  it('un client à plusieurs chantiers : sa facture sans chantier n’est comptée nulle part, et l’écran le dit', async () => {
    const { chantierId: _sans, chantier_id: _rattachement, ...sansChantier } = FACTURE as unknown as Record<string, unknown>
    const documents = [{ ...sansChantier, lines: [{ id: 1, description: 'Travaux', qty: 1, priceHT: 90000, tvaRate: 20, totalHT: 90000 }] } as unknown as typeof FACTURE]
    const vue = await ouvrirCompta({ documents })
    expect(valeurs(vue)[0]).toBe('10 100 €')
    fireEvent.click(screen.getByRole('link', { name: '1 facture à rattacher à un chantier' }))
    expect(vue.props.aller).toHaveBeenCalledWith('factures')
    cleanup()
    expect((await ouvrirCompta({ documents, langue: 'pt', pays: 'PT' })).container.textContent).toContain('1 fatura por associar a uma obra')
  })

  it('coût d’un ouvrier jamais réglé : le simulateur dit que c’est celui de l’application', async () => {
    const phrase = async (settings: object | null) => {
      serveur.tables.settings = settings
      const vue = await ouvrirCompta()
      fireEvent.click(screen.getByRole('table').querySelectorAll('tbody tr')[0])
      const texte = tous(vue, '.cia-det > .cap').pop()
      cleanup()
      return texte
    }
    expect(await phrase(null)).toMatch(/pas encore réglé/)
    expect(await phrase(REGLAGES)).not.toMatch(/pas encore réglé/)
  })

  it('société sans rien : zéro et phrases, aucun calcul impossible', async () => {
    Object.assign(serveur.tables, { rentabilite: [], chantiers: [], membres: [], charges_fixes: [], depenses: [], settings: null })
    const vue = await ouvrirCompta({ documents: [] })
    expect(vue.container.textContent).not.toMatch(/NaN|Infinity|undefined/)
    // Rien n’a été vérifié, et aucune durée d’activité ne s’invente.
    expect(lu(vue.container)).toContain('Aucun chantier à vérifier')
    expect(lu(vue.container)).not.toMatch(/Aucune alerte|mois d.activité/i)
    expect(indicateurs(vue)[0]).toBe('CA HT cumulé|0 €|0 chantier')
    expect(valeurs(vue)[1]).toBe('0 €')
  })
})

describe('droits et manques', () => {
  it('comptable : ni réglages, ni équipe, ni impôt calculé sur des valeurs par défaut', async () => {
    Object.assign(serveur.tables, { settings: null, membres: [], chantiers: [] })
    Object.assign(serveur.extra, { membres: { restreint: true }, chantiers: { restreint: true } })
    const vue = await ouvrirCompta({ compte: 'comptable' })
    expect(indicateurs(vue)[3]).toBe("Trésorerie|—|Pas d'accès")
    expect(indicateurs(vue)[2]).toBe('Marge brute|10,9%|1 100 €')
    expect(tous(vue, FISCAL)).toEqual(['Taux effectif—', 'Impôt—', 'TVA à payer—', 'Net après impôts—'])
    expect(vue.container.textContent).toContain('Retards non vérifiés : ce compte ne voit pas les fiches des chantiers.')
    expect(vue.container.textContent).not.toContain('objectif')
    fireEvent.click(screen.getByRole('tab', { name: "Coûts de l'équipe" }))
    expect(vue.container.textContent).toContain("Les coûts de l'équipe sont réservés aux comptes qui ont accès à Équipes.")
    expect(vue.container.textContent).not.toMatch(/Ajoutez/)
    fireEvent.click(screen.getByRole('tab', { name: 'Profil fiscal' }))
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0)
    // Il tient les charges fixes.
    fireEvent.click(screen.getByRole('tab', { name: 'Charges fixes' }))
    expect(valeurs(vue)[0]).toBe('1 100 €')
  })

  it.each([
    ['rentabilite', 'Tableau de bord'], ['settings', 'Profil fiscal'], ['membres', "Coûts de l'équipe"], ['charges_fixes', 'Charges fixes'],
  ])('%s non lue : une phrase et « Réessayer », jamais un zéro', async (table, onglet) => {
    serveur.refusees.add(table)
    const vue = await ouvrirCompta({ onglet })
    const [reessayer] = screen.getAllByRole('button', { name: 'Réessayer' })
    expect(vue.container.textContent).toContain('Non chargé')
    serveur.refusees.clear()
    await act(async () => { fireEvent.click(reessayer) })
    await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Réessayer' })).toHaveLength(0))
  })

  it('compte en lecture : aucun champ ni bouton d’écriture, aucune valeur de l’application, rien ne part', async () => {
    serveur.tables.settings = null
    serveur.extra.settings = { restreint: true }
    const vue = await ouvrirCompta({ compte: 'lecture' })
    for (const onglet of ['Profil fiscal', "Coûts de l'équipe", 'Charges fixes', 'Tableau de bord']) {
      fireEvent.click(screen.getByRole('tab', { name: onglet }))
      expect(vue.container.querySelectorAll('.cia-add, input[type=number], select, .oc-x')).toHaveLength(0)
    }
    expect(tous(vue, FISCAL)).toEqual(['Taux effectif—', 'Impôt—', 'TVA à payer—', 'Net après impôts—'])
    vue.unmount()
    expect(serveur.ecritures).toHaveLength(0)
  })

  it('réglages non lus : la trésorerie manque, la marge reste', async () => {
    serveur.refusees.add('settings')
    const vue = await ouvrirCompta()
    expect(valeurs(vue)).toEqual(['10 100 €', '9 000 €', '10,9%', '—'])
  })

  it('chantiers non lus : Léa le dit, sans inviter à saisir des heures', async () => {
    serveur.refusees.add('rentabilite').add('charges_fixes').add('settings')
    const vue = await ouvrirCompta()
    expect(lu(vue.container.querySelector('.cia-lea'))).toBe('LéaNon chargé')
    expect(valeurs(vue)).toEqual(['—', '—', '—', '—'])
  })

  it('liste de chantiers coupée : les lignes restent, les totaux disparaissent', async () => {
    serveur.extra.rentabilite = { plafondsAtteints: { rentabilite: 2 } }
    const vue = await ouvrirCompta()
    expect(rangees()).toHaveLength(2)
    expect(valeurs(vue)[0]).toBe('—')
    expect(vue.container.textContent).toContain('les totaux ne sont pas calculés')
  })

  it('factures non lues : ni facturation ni marge', async () => {
    const vue = await ouvrirCompta({ documents: [], lecture: 'en échec', fiche: { org_role: 'comptable', society_owner_id: 'u-9' } })
    expect(vue.container.textContent).not.toMatch(/NaN/)
    expect(valeurs(vue)).toEqual(['—', '—', '—', '—'])
    // Rien n'a pu être contrôlé : ni « aucune alerte », ni conseil de saisir des heures ; les factures se redemandent.
    expect(vue.container.textContent).not.toMatch(/Aucune alerte|Enregistrez des heures/)
    expect(lu(vue.container)).toContain('Non chargé : factures.')
    const avant = vi.mocked(vue.props.relireDocuments).mock.calls.length
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Réessayer' })) })
    expect(vi.mocked(vue.props.relireDocuments).mock.calls.length).toBe(avant + 1)
  })

  it('rien à signaler, mais une liste manque : elle se dit, jamais « aucune alerte »', async () => {
    Object.assign(serveur.tables, { rentabilite: [ligneRentabilite({ budget: 90000, cout_total: 9000, statut: 'Terminé' })], chantiers: [], settings: null })
    serveur.refusees.add('charges_fixes')
    const vue = await ouvrirCompta({ pays: 'PT' })
    expect(tous(vue, '.cia-a')).toEqual([])
    expect(lu(vue.container)).toContain('Non chargé : charges fixes.')
    expect(lu(vue.container)).not.toContain('Aucune alerte')
  })

  it('dépenses non lues et rien d’autre à dire : Léa dit ce qui manque', async () => {
    Object.assign(serveur.tables, { chantiers: [], settings: null, charges_fixes: [] })
    serveur.refusees.add('depenses')
    const vue = await ouvrirCompta()
    expect(lu(vue.container.querySelector('.cia-lea'))).toBe('LéaNon chargé')
  })

  it('dépenses non lues : ni coût ni marge, les factures de fournisseurs y manqueraient', async () => {
    serveur.refusees.add('depenses')
    const vue = await ouvrirCompta({ langue: 'pt', pays: 'PT' })
    expect(valeurs(vue)).toEqual(['10 100 €', '—', '—', '—'])
    expect(rangees()[0].slice(1, 13)).toEqual(['7 100 €', '—', '—', '—', '1 600 €', '720 €', '80 €', '—', '—', '—', '—', '—'])
    expect(tous(vue, FISCAL)[2]).toBe('IVA a pagar—')
    expect(vue.container.textContent).toContain('custos, lucro e margem não são calculados')
    expect(vue.container.textContent).not.toContain('Sem alertas')
    fireEvent.click(screen.getByRole('table').querySelectorAll('tbody tr')[0])
    expect(tous(vue, '.cia-rec b')).toEqual(['7 100 €', '—', '—', '—'])
  })

  it('liste de dépenses coupée : même règle, sans « Réessayer » qui n’y changerait rien', async () => {
    serveur.extra.depenses = { plafondsAtteints: { depenses: 4 } }
    serveur.tables.settings = { ...REGLAGES, salaire_patron_mensuel: 0 }
    const vue = await ouvrirCompta()
    expect(valeurs(vue)).toEqual(['10 100 €', '—', '—', '—'])
    expect(lu(vue.container.querySelector('.cia-al'))).toBe('AlertesMarge et pertes non vérifiéesListe incomplète')
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull()
  })

  it('un crédit de TVA se dit par son nom, sans signe moins', async () => {
    expect(tous(await ouvrirCompta({ documents: [] }), FISCAL)[2]).toBe('Crédit de TVA420 €')
    cleanup()
    expect(tous(await ouvrirCompta({ documents: [], langue: 'pt', pays: 'PT' }), FISCAL)[2]).toBe('Crédito de IVA483 €')
  })

  it('forme imposée sur le revenu : l’écran dit que son calcul est celui d’une société', async () => {
    const phrase = 'le calcul est celui d’une société'.replace('’', "'")
    serveur.tables.settings = { ...REGLAGES, taux_is: 0 }
    expect((await ouvrirCompta({ fiche: { legal_form: 'EURL' } })).container.textContent).toContain(phrase)
    cleanup()
    expect((await ouvrirCompta()).container.textContent).not.toContain(phrase)
  })

  it('la TVA dit son calcul en clair sous les chiffres : l’écran Comptabilité & Fiscalité en montre un autre', async () => {
    const enFrance = tous(await ouvrirCompta({}), '.cia-fis > .cap')
    expect(enFrance).toContain('Estimation de la TVA : factures de 2030 moins toutes les dépenses, chantiers compris, au taux normal de 20 %.')
    cleanup()
    const auPortugal = tous(await ouvrirCompta({ langue: 'pt', pays: 'PT' }), '.cia-fis > .cap')
    expect(auPortugal).toContain('Estimativa do IVA: faturas de 2030 menos todas as despesas, obras incluídas, à taxa normal de 23 %.')
  })

  it('franchise de TVA : un tiret', async () => {
    serveur.tables.settings = { ...REGLAGES, regime_tva: 'franchise' }
    const vue = await ouvrirCompta()
    expect(tous(vue, FISCAL)[2]).toBe('TVA à payer—')
  })

  it('lignes abîmées : l’écran s’ouvre et compte les bonnes', async () => {
    Object.assign(serveur.tables, {
      rentabilite: [...LIGNES, null, {}, { chantier_id: 'c-9', titre: null, statut: null, budget: 'abc', cout_total: '250' }],
      membres: [...EQUIPE, { id: 'm-9', prenom: null, nom: null }], charges_fixes: [{ id: 'f-9', label: null, montant: '45', frequence: 'mensuel', categorie: 'inventee' }],
      depenses: [{ id: 'd-9', amount: null, date: null }],
    })
    const vue = await ouvrirCompta()
    expect(vue.container.textContent).not.toMatch(/NaN|undefined|null/)
    expect(rangees().map(([titre]) => titre)).toHaveLength(3)
    for (const nom of ['Profil fiscal', "Coûts de l'équipe", 'Charges fixes']) {
      fireEvent.click(screen.getByRole('tab', { name: nom }))
      expect(vue.container.textContent).not.toMatch(/NaN|undefined|null/)
    }
    expect(valeurs(vue)[0]).toBe('45 €')
  })
})

describe('profil fiscal', () => {
  const champs = () => screen.getAllByRole<HTMLInputElement>('spinbutton').map(({ value }) => value)

  it('coût du gérant, avec le total à couvrir chaque mois et par jour', async () => {
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    const carte = lu(vue.container.querySelector('.cia-rc'))
    for (const morceau of ['Salaire net indiqué2 000 €', 'Coût mensuel3 800 €', 'Coût annuel45 600 €', 'Amortissements100 €', 'Charges fixes1 100 €', 'TOTAL mensuel à couvrir5 000 €', '227,27 €']) expect(carte).toContain(morceau)
  })

  it('salaire réglé en brut : il se dit brut, et le net se calcule', async () => {
    serveur.tables.settings = { ...REGLAGES, salaire_patron_type: 'brut' }
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    const carte = lu(vue.container.querySelector('.cia-rc'))
    for (const morceau of ['Salaire brut indiqué2 000 €', 'Salaire net mensuel']) expect(carte).toContain(morceau)
  })

  it('fiche de l’entreprise verrouillée : pays, forme et numéro', async () => {
    const vue = await ouvrirCompta({ onglet: 'Perfil fiscal', langue: 'pt', pays: 'PT' })
    const fiche = lu(vue.container.querySelector('.cf-lock'))
    expect(fiche).toContain('NIPC 000 000 000')
    expect(fiche).toContain('Portugal')
    expect(vue.container.querySelectorAll('.cf-lock input, .cf-lock select')).toHaveLength(0)
    expect(screen.queryByLabelText('Tipo de empresa')).toBeNull()
  })

  it('zéro réglé : un salaire de 0 € et des cotisations à 0 %, jamais « non réglé » ni le taux de la forme', async () => {
    serveur.tables.settings = { ...REGLAGES, salaire_patron_mensuel: 0, taux_cotisations_patron: 0 }
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    expect(champs()).toEqual(['0', '0', '100', '30', '25'])
    expect(tous(vue, '.cia-rc .oc-rv').slice(0, 4)).toEqual(['Salaire net indiqué0 €', 'Salaire brut mensuel0 € (estimé)', 'Cotisations patronales (0 %)0 €', 'Coût mensuel0 €'])
  })

  it('régime de TVA changé : les dépenses sont relues, les factures de fournisseurs y comptent avec ou sans leur taxe', async () => {
    await ouvrirCompta({ onglet: 'Profil fiscal' })
    const lectures = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('table=depenses')).length
    const avant = lectures()
    await act(async () => { fireEvent.change(screen.getByLabelText('Régime de TVA'), { target: { value: 'franchise' } }) })
    await waitFor(() => expect(lectures()).toBe(avant + 1))
  })

  it('jamais réglé : champs vides et « non réglé », aucune valeur de l’application', async () => {
    serveur.tables.settings = null
    await ouvrirCompta({ onglet: 'Profil fiscal' })
    const champs = screen.getAllByRole<HTMLInputElement>('spinbutton')
    expect(champs.map(({ value }) => value)).toEqual(champs.map(() => ''))
    expect(champs.map(({ placeholder }) => placeholder)).toEqual(champs.map(() => 'non réglé'))
    expect(screen.getAllByRole<HTMLSelectElement>('combobox').map(({ selectedOptions }) => selectedOptions[0].textContent)).toEqual(['non réglé', 'non réglé'])
  })

  it('premier réglage enregistré : ni objectif ni montant que la base inventerait', async () => {
    serveur.tables.settings = null
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    const salaire = screen.getByLabelText('Salaire mensuel')
    fireEvent.change(salaire, { target: { value: '2000' } })
    await act(async () => { fireEvent.blur(salaire) })
    await waitFor(() => expect(ecrits('settings_btp')).toHaveLength(1))
    expect(ecrits('settings_btp')[0]).toMatchObject({ salaire_patron_mensuel: 2000, amortissements_mensuels: null, objectif_marge_pct: null })
    expect(screen.getByLabelText<HTMLInputElement>('Objectif de marge').value).toBe('')
    fireEvent.click(screen.getByRole('tab', { name: 'Tableau de bord' }))
    expect(indicateurs(vue)[2]).toBe('Marge brute|10,9%|1 100 €')
    expect(vue.container.textContent).not.toContain("sous l'objectif")
  })

  it('une saisie part à la sortie du champ, une fois ; vide, elle efface le réglage', async () => {
    await ouvrirCompta({ onglet: 'Profil fiscal' })
    const objectif = screen.getByLabelText('Objectif de marge')
    for (const value of ['3', '35']) fireEvent.change(objectif, { target: { value } })
    expect(serveur.ecritures).toHaveLength(0)
    await act(async () => { fireEvent.blur(objectif) })
    await waitFor(() => expect(ecrits('settings_btp')).toHaveLength(1))
    expect(ecrits('settings_btp')[0]).toMatchObject({ objectif_marge_pct: 35 })
    fireEvent.change(objectif, { target: { value: '' } })
    await act(async () => { fireEvent.blur(objectif) })
    await waitFor(() => expect(ecrits('settings_btp')).toHaveLength(2))
    expect(ecrits('settings_btp')[1]).toMatchObject({ objectif_marge_pct: null })
  })

  it('un refus garde la saisie et la marque', async () => {
    serveur.repondre = async () => refus()
    await ouvrirCompta({ onglet: 'Profil fiscal' })
    const salaire = screen.getByLabelText<HTMLInputElement>('Salaire mensuel')
    fireEvent.change(salaire, { target: { value: '2600' } })
    await act(async () => { fireEvent.blur(salaire) })
    await waitFor(() => expect(salaire.getAttribute('aria-invalid')).toBe('true'))
    expect(salaire.value).toBe('2600')
    expect(document.getElementById(salaire.getAttribute('aria-describedby') ?? '')?.textContent).toMatch(/^Non enregistré/)
  })

  it('une liste part au choix', async () => {
    await ouvrirCompta({ onglet: 'Profil fiscal' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Régime de TVA'), { target: { value: 'franchise' } }) })
    await waitFor(() => expect(ecrits('settings_btp')).toHaveLength(1))
    expect(ecrits('settings_btp')[0]).toMatchObject({ regime_tva: 'franchise' })
  })
})

describe('coûts de l’équipe', () => {
  it('le même coût que l’écran Équipes ; les inactifs sont dits, une fiche sans salaire n’a pas de coût', async () => {
    const { chiffrerMembre, societeEmployeur } = await import('@/lib/btp/equipes')
    const attendu = chiffrerMembre(EQUIPE[0] as never, societeEmployeur({ country: 'FR', company_type: 'sarl' })).payroll
    const vue = await ouvrirCompta({ onglet: "Coûts de l'équipe" })
    const [alix, caro] = rangees()
    expect(rangees()).toHaveLength(2)
    expect(alix[5].replace(/[^\d,]/g, '')).toBe(attendu?.cost_per_day.toFixed(2).replace('.', ','))
    // Au centime, comme dans Équipes : le montant de la fiche à côté de celui que donne le salaire.
    expect(alix[4].replace(/[^\d,]/g, '')).toBe(attendu?.cost_per_hour.toFixed(2).replace('.', ','))
    expect(alix).toContain('20,00 €')
    expect(lu(vue.container)).toContain('Coût/h = montant noté sur la fiche')
    expect(alix[0]).toContain('CDI')
    expect(caro.slice(4)).toEqual(['—', '—'])
    expect(lu(vue.container)).toContain('1 collaborateur inactif non listé')
  })

  it.each([['FR', 'sarl'], ['PT', 'lda']] as const)('sans taux sur la fiche, ceux du pays de la société : %s', async (pays, forme) => {
    const { chiffrerMembre, societeEmployeur } = await import('@/lib/btp/equipes')
    const fiche = { ...EQUIPE[0], charges_salariales_pct: 0, charges_patronales_pct: 0 }
    serveur.tables.membres = [fiche]
    const taux = (country: 'FR' | 'PT', company_type: string) =>
      chiffrerMembre(fiche as never, societeEmployeur({ country, company_type })).payroll?.cost_per_day.toFixed(2).replace('.', ',')
    await ouvrirCompta({ onglet: "Coûts de l'équipe", pays })
    expect(rangees()[0][5].replace(/[^\d,]/g, '')).toBe(taux(pays, forme))
    expect(taux('FR', 'sarl')).not.toBe(taux('PT', 'lda'))
  })

  it('liste coupée : aucun total', async () => {
    serveur.extra.membres = { plafondsAtteints: { membres: 3 } }
    const vue = await ouvrirCompta({ onglet: "Coûts de l'équipe" })
    expect(valeurs(vue)).toEqual(['—', '—', '—', '—'])
  })

  it('personne : l’écran envoie vers Équipes', async () => {
    serveur.tables.membres = []
    const vue = await ouvrirCompta({ onglet: 'Custos da equipa', langue: 'pt', pays: 'PT' })
    expect(vue.container.textContent).toContain('Sem colaboradores ativos')
  })
})

describe('charges fixes', () => {
  const remplir = (label: string, montant: string) => {
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: label } })
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: montant } })
  }

  it('ramenées au mois, rangées par groupe, avec le taux de la période', async () => {
    const vue = await ouvrirCompta({ onglet: 'Charges fixes' })
    // 900 + 300 ÷ 3 + 1 200 ÷ 12 ; 1,4 mois de charges sur les 10 100 € facturés.
    expect(valeurs(vue)).toEqual(['1 100 €', '50 €', '15,7%', '900 €'])
    expect(tous(vue, '.cia-g').map((carte) => carte.split('€')[0])).toEqual(['Assurances100 ', 'Locaux et véhicules900 ', 'Administratif100 ', 'Autres0 '])
    expect(lu(vue.container)).toContain("Taux = charges fixes de 1,4 mois, depuis le premier chantier (1 590,14 €) ÷ chiffre d'affaires des chantiers (10 100 €).")
  })

  it('assurance absente : décennale en France, responsabilité civile au Portugal, dans la langue de l’écran', async () => {
    const vue = await ouvrirCompta({ onglet: 'Charges fixes' })
    expect(tous(vue, '.cia-a')).toEqual(["Vous n'avez pas renseigné d'assurance décennale : elle est obligatoire dans le bâtiment."])
    cleanup()
    serveur.tables.charges_fixes = []
    const portugaise = await ouvrirCompta({ onglet: 'Charges fixes', pays: 'PT' })
    expect(tous(portugaise, '.cia-a')).toEqual(["Vous n'avez pas renseigné d'assurance de responsabilité civile : elle est recommandée dans le bâtiment."])
  })

  it('ajout : contrôlé, envoyé une seule fois malgré deux appuis, puis le formulaire se vide', async () => {
    await ouvrirCompta({ onglet: 'Charges fixes' })
    const ajouter = screen.getByRole('button', { name: 'Ajouter' })
    fireEvent.click(ajouter)
    expect(toast.warning).toHaveBeenCalledWith('Indiquez la description et le montant')
    expect(document.activeElement).toBe(screen.getByLabelText('Description'))
    remplir('Box', '0')
    fireEvent.click(ajouter)
    expect(serveur.ecritures).toHaveLength(0)
    remplir('Box', '80.5')
    ajouter.focus()
    // Un navigateur retire le focus d'un bouton qui se grise ; jsdom le lui laisse.
    await act(async () => { fireEvent.click(ajouter); fireEvent.click(ajouter); ajouter.blur() })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Charge fixe ajoutée', { id: 'btp-ecriture-charges_fixes' }))
    expect(ecrits('charges_fixes')).toEqual([expect.objectContaining({ label: 'Box', montant: 80.5, frequence: 'mensuel', categorie: 'autre' })])
    expect(screen.getByLabelText<HTMLInputElement>('Description').value).toBe('')
    await waitFor(() => expect(document.activeElement).toBe(ajouter))
  })

  it('ajout refusé : la saisie reste', async () => {
    serveur.repondre = async () => refus()
    await ouvrirCompta({ onglet: 'Charges fixes' })
    remplir('Box', '80')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ajouter' })) })
    await waitFor(() => expect(serveur.ecritures).toHaveLength(1))
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.getByLabelText<HTMLInputElement>('Description').value).toBe('Box')
  })

  it('suppression après confirmation ; « Annuler » n’envoie rien', async () => {
    await ouvrirCompta({ onglet: 'Encargos fixos', langue: 'pt', pays: 'PT' })
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Local' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(serveur.ecritures).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Local' }))
    serveur.tables.charges_fixes = CHARGES.slice(1)
    await act(async () => { fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' })) })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(serveur.ecritures).toEqual([expect.objectContaining({ table: 'charges_fixes', action: 'delete', id: 'f-1' })])
    expect(screen.queryByRole('button', { name: 'Eliminar Local' })).toBeNull()
  })

  it('premier ajout refusé : le formulaire et sa saisie restent, la liste n’est pas dite « non chargée »', async () => {
    serveur.tables.charges_fixes = []
    serveur.repondre = async () => refus()
    const vue = await ouvrirCompta({ onglet: 'Charges fixes' })
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Local' } })
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '500' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ajouter' })) })
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Ajouter' }).disabled).toBe(false))
    expect(screen.getByLabelText<HTMLInputElement>('Description').value).toBe('Local')
    expect(vue.container.textContent).not.toContain('Non chargé')
  })

  it('réponse perdue après l’écriture : la liste relue montre la charge, elle n’est pas à renvoyer', async () => {
    serveur.repondre = async ({ data }) => {
      serveur.tables.charges_fixes = [{ id: 'neuve', ...data }, ...CHARGES]
      throw new TypeError('coupure')
    }
    const vue = await ouvrirCompta({ onglet: 'Charges fixes' })
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Hangar' } })
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '500' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ajouter' })) })
    await waitFor(() => expect(tous(vue, '.cia-l').some((charge) => charge.startsWith('Hangar'))).toBe(true))
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Description').value).toBe(''))
    expect(ecrits('charges_fixes')).toHaveLength(1)
  })

  it('suppression dont la réponse se perd : la fenêtre ne dit pas « rien n’a été supprimé »', async () => {
    serveur.repondre = async ({ id }) => {
      serveur.tables.charges_fixes = CHARGES.filter((charge) => charge.id !== id)
      throw new TypeError('coupure')
    }
    const vue = await ouvrirCompta({ onglet: 'Charges fixes' })
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Local' }))
    await act(async () => { fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' })) })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(tous(vue, '.cia-l').some((charge) => charge.startsWith('Local'))).toBe(false)
  })

  it('un chantier de facturation inconnue : le taux de structure se dit « au plus »', async () => {
    serveur.tables.chantiers = (serveur.tables.chantiers as { id: string }[]).map((obra) => (obra.id === 'c-2' ? { ...obra, statut: 'En cours', date_debut: null, date_fin: null } : obra))
    const vue = await ouvrirCompta({ onglet: 'Charges fixes' })
    expect(indicateurs(vue)[2]).toMatch(/^Taux de frais de structure\|.+%\|au plus · 1 chantier sans facturation connue$/)
    expect(vue.container.textContent).toContain('Le vrai taux est plus bas')
  })

  it('suppression refusée : la fenêtre reste et le dit', async () => {
    serveur.repondre = async () => refus()
    await ouvrirCompta({ onglet: 'Charges fixes' })
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Local' }))
    await act(async () => { fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' })) })
    await waitFor(() => expect(screen.getByRole('alertdialog').textContent).toContain("Rien n'a été supprimé."))
  })
})
