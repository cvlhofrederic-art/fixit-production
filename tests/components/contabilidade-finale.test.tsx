/**
 * Écran Contabilidade & Fiscalidade du design final d'une société BTP (components/dashboard/final/contabilidade), avec ses vrais
 * calculs : ce que montrent ses cinq onglets, dans les deux langues, et ce que chaque geste écrit ou ouvre.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

const simules = vi.hoisted(() => ({ apercu: vi.fn(), session: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/i18n/context', async () => {
  const { etat } = await import('../helpers/contabilidade-lectures')
  return { useLocale: () => etat.locale, useTranslation: () => ({ locale: etat.locale, t: (cle: string) => cle }) }
})
vi.mock('@/lib/hooks/use-btp-data', async () => ({ useBTPData: (await import('../helpers/contabilidade-lectures')).lireLaTable, signalerChargementImpossible: vi.fn() }))
vi.mock('@/lib/pdf/download-saved-devis', () => ({ apercuSavedDevis: simules.apercu }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: simules.session } } }))
vi.mock('sonner', () => ({ toast: simules.toast }))

import { canAccess, canWrite, getDefaultPermissionsForRole, type ProTeamRole } from '@/lib/permissions'
import { cleDesSaisies, cliquer, DOCUMENTS, etat, lignesDe, onglet, ouvrir, preparer, RESERVAS, saisies, SAISIE, TABLES } from '../helpers/contabilidade-finale'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'

const carte = (titre: string) => screen.getByText((texte) => texte.startsWith(titre), { selector: '.cb-k > small' }).closest<HTMLElement>('.cb-k')!
/** Droits par défaut d'un rôle de l'équipe, tels que la page les donne. */
function droitsDuRole(role: ProTeamRole) {
  const permissions = getDefaultPermissionsForRole(role)
  return { ouvre: (module: string) => canAccess(permissions, module), modifie: (module: string) => canWrite(permissions, module) }
}
const ligneDe = (texte: string) => screen.getAllByText(texte).map((e) => e.closest('tr')).find(Boolean)!

beforeEach(() => {
  vi.clearAllMocks()
  preparer()
  simules.session.mockResolvedValue({ data: { session: { access_token: 'essai' } } })
  simules.apercu.mockResolvedValue(undefined)
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Tableau de bord', () => {
  it('en portugais : trimestre en cours, chiffres des factures et des dépenses', () => {
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Contabilidade & Fiscalidade' })).toBeInTheDocument()
    expect(container.querySelector('.cb-per > .cap')).toHaveTextContent('4.º trimestre de 2026')
    expect(indicateurs(container)).toEqual([
      'Faturação c/IVA 3 690 € 3 documentos', 'Faturação s/IVA 3 000 € IVA: 690 €', 'Despesas dedutíveis 258,50 € IVA dedutível: 46 €', 'Resultado líquido 2 741,50 € receitas menos despesas, antes dos salários',
    ])
    expect(propre(carte('Estatuto fiscal').textContent)).toBe('Estatuto fiscalEmpresa de construção (contabilidade organizada)Sociedade Exemplo · NIPC 500000000')
    // 4 000 € de ventes et 258,50 € de dépenses dans l'année, au taux réduit de 2026.
    expect(propre(carte('IRC estimado').textContent)).toBe('IRC estimado · 2026561,23 €sobre um resultado de 3 741,50 €, antes dos salários')
    expect(propre(carte('Próxima declaração').textContent)).toBe('Próxima declaraçãoDeclaração periódica de IVA · 4.º trimestreaté 20/02/2027Faltam 59 dias')
  })

  it('en français, pour une société française : mots, taux et échéances de la France', () => {
    etat.locale = 'fr'
    const { container } = ouvrir({ pays: 'FR' })
    expect(screen.getByRole('heading', { level: 1, name: 'Comptabilité & Fiscalité' })).toBeInTheDocument()
    expect(container.querySelector('.cb-per > .cap')).toHaveTextContent('4e trimestre 2026')
    // 246 € au taux normal français : 205 € hors taxe.
    expect(indicateurs(container)[2]).toBe('Dépenses déductibles 263,50 € TVA déductible : 41 €')
    expect(carte('Statut fiscal')).toHaveTextContent('SIRET 500000000')
    expect(propre(carte('IS estimé').textContent)).toBe('IS estimé · 2026560,48 €sur un résultat de 3 736,50 €, avant salaires')
    expect(propre(carte('Prochaine déclaration').textContent)).toBe("Prochaine déclarationDéclaration mensuelle de TVA (CA3), du 15 au 24 selon l'entreprisejusqu'au 24/12/2026Encore 1 jour")
  })

  it('journal des ventes : un acompte compris dans une facture est grisé et le dit ; la ligne ouvre la facture, une fois', async () => {
    let finir: () => void = () => undefined
    simules.apercu.mockImplementation(() => new Promise<void>((resolve) => { finir = resolve }))
    ouvrir()
    expect(lignesDe('Jornal de vendas')).toEqual([
      ['15/12/2026', 'NC-1', 'Nota de crédito · Cliente AClientes / Vendas e prestações de serviços / IVA 23 %', '−615 €', '−615 €', 'Deduzido'],
      ['02/12/2026', 'AD-1', 'Adiantamento · Cliente BPagamento parcial de FT-3 · não conta nos totais', '738 €', '738 €', 'Recebido'],
      ['01/12/2026', 'FT-3', 'Fatura · Cliente BClientes / Vendas e prestações de serviços / IVA 23 %', '3 075 €', '3 075 €', 'Por receber'],
      ['08/10/2026', 'FT-2', 'Fatura · Cliente AClientes / Vendas e prestações de serviços / IVA 23 %', '1 230 €', '1 230 €', 'Recebido'],
    ])
    expect(within(ligneDe('AD-1')).getAllByText(/738/)[0].closest('td')).toHaveClass('cb-inc')
    fireEvent.click(ligneDe('FT-3'))
    fireEvent.click(ligneDe('FT-3'))
    expect(simules.apercu).toHaveBeenCalledTimes(1)
    expect(simules.apercu.mock.calls[0]).toEqual([expect.objectContaining({ docNumber: 'FT-3' }), expect.objectContaining({ useBtpDesign: true })])
    await act(async () => finir())
    simules.apercu.mockRejectedValue(new Error('pdf'))
    await act(async () => { fireEvent.click(ligneDe('FT-2')) })
    expect(simules.toast.error).toHaveBeenCalledWith('proDash.factures.erreurPDF')
  })

  it('graphique : un clic sur un mois le choisit pour tout l’écran ; au clavier, Entrée', () => {
    const { container } = ouvrir()
    const zone = screen.getByRole('slider', { name: 'Receitas e despesas por mês · 2026' })
    const colonnes = [...zone.querySelectorAll('.rn-col')]
    expect(colonnes.map((c) => c.classList.contains('on'))).toEqual(Array.from({ length: 12 }, (_, mois) => mois >= 9))
    expect(propre(zone.getAttribute('aria-valuetext'))).toBe('Dezembro de 2026, Faturação s/IVA 2 000 €, Despesas 258,50 €, Resultado 1 741,50 €')
    fireEvent.keyDown(zone, { key: 'ArrowLeft' })
    fireEvent.keyDown(zone, { key: 'ArrowLeft' })
    fireEvent.keyDown(zone, { key: 'Enter' })
    expect(container.querySelector('.cb-per > .cap')).toHaveTextContent('Novembro de 2026')
    expect(screen.getByRole('button', { name: 'Mês' })).toHaveAttribute('aria-pressed', 'true')
    expect(lignesDe('Jornal de vendas')).toEqual([['Sem vendas neste período']])
  })

  it('période : l’année et le trimestre valent pour tous les onglets', () => {
    const { container } = ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'T1' }))
    expect(indicateurs(container)[1]).toBe('Faturação s/IVA 1 000 € IVA: 230 €')
    onglet('Despesas')
    expect(screen.getByText('Sem despesas neste período')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Ano' }), { target: { value: '2025' } })
    expect(container.querySelector('.cb-per > .cap')).toHaveTextContent('1.º trimestre de 2025')
    fireEvent.click(screen.getByRole('button', { name: 'Ano' }))
    expect(container.querySelector('.cb-per > .cap')).toHaveTextContent('Ano 2025')
    expect(container.querySelector('.cb-bar')).toBeNull()
  })

  it('une année choisie reste dans le sélecteur quand sa dernière donnée s’en va', async () => {
    localStorage.setItem(cleDesSaisies(), JSON.stringify([{ ...SAISIE, date: '2021-05-04' }]))
    ouvrir()
    onglet('Despesas')
    const annee = screen.getByRole('combobox', { name: 'Ano' })
    fireEvent.change(annee, { target: { value: '2021' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ano' }))
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar despesa Areia' }))
    await cliquer('Eliminar')
    await waitFor(() => expect(saisies()).toHaveLength(0))
    expect(annee).toHaveValue('2021')
  })

  it('la bande de TVA mène à la déclaration', async () => {
    ouvrir()
    await cliquer('Sujeito a IVA (regime normal)')
    expect(screen.getByRole('tab', { name: 'Declaração' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'Calendário fiscal' })).toBeInTheDocument()
  })

  it('une perte reste une perte, sans impôt', () => {
    const { container } = ouvrir({ documents: [] })
    expect(indicateurs(container)[3]).toBe('Resultado líquido −258,50 € receitas menos despesas, antes dos salários')
    expect(container.querySelectorAll('.kpi')[3].querySelector('.kpi-ic')).toHaveClass('k-bad')
    expect(propre(carte('IRC estimado').textContent)).toBe('IRC estimado · 20260 €sobre um resultado de −258,50 €, antes dos salários')
  })
})

describe('Recettes', () => {
  it('les prestations terminées de l’Agenda, leur filtre et leur total', () => {
    const { container, props } = ouvrir()
    onglet('Receitas')
    expect(indicateurs(container)).toEqual([
      'Receitas sem IVA 300 € 2 intervenções', 'IVA cobrado 69 € taxa de 23 %', 'Valor médio 150 € por intervenção', 'Serviço mais vendido 200 € Pintura',
    ])
    expect(lignesDe('Receitas')).toEqual([
      ['04/12/2026', 'Pintura', 'Cliente D', '200 €', '246 €', 'Terminada'], ['04/11/2026', 'Muro de pedra', 'Cliente C', '100 €', '123 €', 'Terminada'], ['Total', '300 €', '369 €', ''],
    ])
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por serviço' }), { target: { value: 'Pintura' } })
    expect(lignesDe('Receitas')).toHaveLength(2)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cliente c' } })
    expect(lignesDe('Receitas')).toEqual([['Sem receitas neste período']])
    fireEvent.click(screen.getByRole('button', { name: 'Nova fatura' }))
    expect(props.nouvelleFacture).toHaveBeenCalledTimes(1)
  })

  it('un filtre dont la prestation n’existe plus ne cache rien : langue changée, ou prestation renommée', () => {
    const sansNom = [{ ...RESERVAS[0], service_id: null }, RESERVAS[1]]
    const { changer } = ouvrir({ bookings: sansNom as never })
    onglet('Receitas')
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por serviço' }), { target: { value: 'Intervenção' } })
    expect(lignesDe('Receitas')).toHaveLength(2)
    etat.locale = 'fr'
    changer({ bookings: sansNom as never })
    expect(screen.getByRole('combobox', { name: 'Filtrer par prestation' })).toHaveValue('')
    expect(lignesDe('Recettes')).toHaveLength(3)
  })
})

describe('Dépenses', () => {
  it('celles saisies ici et celles des chantiers, une seule fois chacune', () => {
    const { container, props } = ouvrir()
    onglet('Despesas')
    expect(indicateurs(container)).toEqual(['Despesas sem IVA 258,50 € 3 despesas', 'IVA dedutível 46 € 17,8% das despesas', 'Categorias 2 1.ª: Materiais & fornecimentos de obra', 'Maior despesa 200 € Areia'])
    expect(lignesDe('Despesas')).toEqual([
      ['10/12/2026', 'AreiaFatura 12', 'Materiais & fornecimentos de obra', '200 €', '46 €', '246 €', ''],
      ['05/12/2026', 'PortagemTelhado · CH-001', 'Transporte & combustível', '8,50 €', '—', '—', ''],
      ['04/12/2026', 'GasóleoTelhado · CH-001', 'Transporte & combustível', '50 €', '—', '—', ''],
      ['Total', '258,50 €', '46 €', '—', ''],
    ])
    expect(screen.getAllByTitle(/O IVA desta despesa não está registado/)[0]).toHaveTextContent('—')
    // Une dépense de chantier se corrige dans son chantier.
    expect(screen.getAllByRole('button', { name: /^Eliminar despesa/ }).map((bouton) => bouton.getAttribute('aria-label'))).toEqual(['Eliminar despesa Areia'])
    expect(lignesDe('Despesas por obra')).toEqual([['Cliente A · TelhadoCH-001', '0 €', '50 €', '8,50 €', '0 €', '58,50 €']])
    fireEvent.click(ligneDe('Gasóleo'))
    expect(props.ouvrirChantier).toHaveBeenCalledExactlyOnceWith('o1')
    fireEvent.click(ligneDe('Areia'))
    expect(props.ouvrirChantier).toHaveBeenCalledTimes(1)
    fireEvent.click(within(screen.getByRole('table', { name: 'Despesas por obra' })).getAllByRole('row')[1])
    expect(vi.mocked(props.ouvrirChantier)?.mock.calls).toEqual([['o1'], ['o1']])
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Obras' }))
    expect(props.aller).toHaveBeenCalledWith('chantiers')
  })

  it('recherche par note ou par chantier, filtre par catégorie', () => {
    ouvrir()
    onglet('Despesas')
    const chercher = (mots: string) => { fireEvent.change(screen.getByRole('searchbox'), { target: { value: mots } }) }
    chercher('fatura 12')
    expect(lignesDe('Despesas')[0][1]).toBe('AreiaFatura 12')
    chercher('ch-001')
    expect(lignesDe('Despesas')).toHaveLength(3)
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por categoria' }), { target: { value: 'materiel' } })
    expect(lignesDe('Despesas')).toEqual([['Sem despesas neste período']])
  })

  it('la recherche trouve aussi la catégorie affichée', () => {
    ouvrir()
    onglet('Despesas')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'combustivel' } })
    expect(lignesDe('Despesas').map((ligne) => ligne[0])).toEqual(['05/12/2026', '04/12/2026', 'Total'])
  })

  it('une année mal tapée est refusée ; déjà enregistrée, elle est comptée à part', async () => {
    localStorage.setItem(cleDesSaisies(), JSON.stringify([SAISIE, { ...SAISIE, id: '2', date: '0026-12-10' }, { ...SAISIE, id: '3', date: '2062-12-10' }]))
    ouvrir()
    onglet('Despesas')
    expect(screen.getByText('Data em falta ou ano impossível, fora de todos os períodos: 2 despesas.')).toBeInTheDocument()
    await cliquer('Adicionar despesa')
    fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Tijolo' } })
    fireEvent.change(screen.getByLabelText(/Montante c\/IVA/), { target: { value: '10' } })
    for (const jour of ['0026-12-23', '1999-12-31', '2028-01-01']) {
      fireEvent.change(screen.getByLabelText('Data'), { target: { value: jour } })
      await cliquer('Adicionar')
      expect(screen.getByRole('alert')).toHaveTextContent('Verifique o ano da data.')
    }
    expect(saisies()).toHaveLength(3)
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-01-04' } })
    await cliquer('Adicionar')
    expect(saisies()).toHaveLength(4)
  })

  it('deux clics de suite n’ajoutent qu’une dépense', async () => {
    ouvrir()
    onglet('Despesas')
    await cliquer('Adicionar despesa')
    fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Tijolo' } })
    fireEvent.change(screen.getByLabelText(/Montante c\/IVA/), { target: { value: '10' } })
    const bouton = screen.getByRole('button', { name: 'Adicionar' })
    // Comme dans un navigateur : l'écran se redessine entre les deux clics, sans attendre la suite.
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(saisies()).toHaveLength(2)
  })

  it('une dépense changée entre-temps par un autre onglet s’enlève quand même ; déjà enlevée, rien d’autre ne part', async () => {
    const autre = { ...SAISIE, id: '2', label: 'Outra' }
    localStorage.setItem(cleDesSaisies(), JSON.stringify([SAISIE, autre]))
    ouvrir()
    onglet('Despesas')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Eliminar despesa Areia' })) })
    localStorage.setItem(cleDesSaisies(), JSON.stringify([autre, { ...SAISIE, notes: 'mudada' }]))
    await cliquer('Eliminar')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(saisies()).toEqual([autre])
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar despesa Outra' }))
    localStorage.setItem(cleDesSaisies(), JSON.stringify([SAISIE]))
    await cliquer('Eliminar')
    expect(saisies()).toEqual([SAISIE])
  })

  it('un doublon possible est signalé, rien n’est retiré', () => {
    etat.tables = { ...TABLES, depenses: [{ id: 'd9', label: 'Areia lavada', amount: 200, category: 'materiaux', date: '2026-12-10', chantier_id: 'o1' }] }
    const { container } = ouvrir()
    onglet('Despesas')
    expect(screen.getByText(/A verificar: mesmo dia e mesmo montante/)).toHaveTextContent('Areia (10/12/2026 · 246 €)')
    expect(indicateurs(container)[0]).toBe('Despesas sem IVA 400 € 2 despesas')
  })

  it('ajoute une dépense à la forme de toujours, après avoir relu la copie du navigateur', async () => {
    ouvrir()
    onglet('Despesas')
    await cliquer('Adicionar despesa')
    const fenetre = within(screen.getByRole('dialog'))
    const ajouter = () => fireEvent.click(fenetre.getByRole('button', { name: 'Adicionar' }))
    ajouter()
    expect(await fenetre.findByRole('alert')).toHaveTextContent('Indique a descrição.')
    fireEvent.change(fenetre.getByLabelText(/Descrição/), { target: { value: ' Tijolo ' } })
    ajouter()
    await waitFor(() => expect(fenetre.getByRole('alert')).toHaveTextContent('Indique o montante c/IVA.'))
    fireEvent.change(fenetre.getByLabelText(/Montante c\/IVA/), { target: { value: '0' } })
    ajouter()
    await waitFor(() => expect(fenetre.getByRole('alert')).toHaveTextContent('Indique o montante c/IVA.'))
    fireEvent.change(fenetre.getByLabelText(/Montante c\/IVA/), { target: { value: '12.30' } })
    // Un autre onglet a enregistré une dépense entre-temps.
    const autre = { ...SAISIE, id: '2', label: 'Outra' }
    localStorage.setItem(cleDesSaisies(), JSON.stringify([SAISIE, autre]))
    ajouter()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(saisies()).toEqual([SAISIE, autre, { label: 'Tijolo', amount: 12.3, category: 'materiel', date: '2026-12-23', notes: '', id: expect.stringMatching(/^\d+$/) }])
    expect(lignesDe('Despesas').map((ligne) => ligne[1])).toContain('Tijolo')
    expect(simules.toast.success).toHaveBeenCalledWith('Despesa adicionada')
  })

  it('hors de la période affichée, un message le dit ; une saisie fermée sans enregistrer est gardée', async () => {
    ouvrir()
    onglet('Despesas')
    await cliquer('Adicionar despesa')
    fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Tijolo' } })
    await cliquer('Cancelar')
    await cliquer('Adicionar despesa')
    expect(screen.getByLabelText(/Descrição/)).toHaveValue('Tijolo')
    fireEvent.change(screen.getByLabelText(/Montante c\/IVA/), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '' } })
    await cliquer('Adicionar')
    expect(screen.getByRole('alert')).toHaveTextContent('Indique a data.')
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-01-02' } })
    await cliquer('Adicionar')
    expect(simules.toast.info).toHaveBeenCalledWith('Está fora do período mostrado (4.º trimestre de 2026).')
    // Enregistrée, elle ne revient pas dans la fenêtre suivante.
    await cliquer('Adicionar despesa')
    expect(screen.getByLabelText(/Descrição/)).toHaveValue('')
  })

  it('navigateur plein : la fenêtre reste, la saisie aussi, et rien n’a changé', async () => {
    ouvrir()
    onglet('Despesas')
    await cliquer('Adicionar despesa')
    fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Tijolo' } })
    fireEvent.change(screen.getByLabelText(/Montante c\/IVA/), { target: { value: '10' } })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    await cliquer('Adicionar')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText(/Descrição/)).toHaveValue('Tijolo')
    expect(saisies()).toEqual([SAISIE])
  })

  it('supprime une seule dépense, après confirmation, même sans identifiant', async () => {
    const [ancienne, jumelle] = [{ label: 'Prego', amount: 5, date: '2026-12-11' }, { label: 'Lixa', amount: 6, date: '2026-12-12' }]
    localStorage.setItem(cleDesSaisies(), JSON.stringify([SAISIE, ancienne, ancienne, jumelle]))
    ouvrir()
    onglet('Despesas')
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar despesa Prego' })[0])
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Eliminar a despesa «Prego» de 5 €?')
    expect(saisies()).toHaveLength(4)
    await cliquer('Eliminar')
    await waitFor(() => expect(saisies()).toEqual([SAISIE, ancienne, jumelle]))
    expect(simules.toast.success).toHaveBeenCalledWith('Despesa eliminada')
  })

  it.each(['{abimé', '{"id":"1"}'])('une copie illisible (%s) reste telle quelle : rien ne s’écrit par-dessus, aucun total', async (copie) => {
    localStorage.setItem(cleDesSaisies(), copie)
    const { container } = ouvrir()
    expect(indicateurs(container)[2]).toMatch(/^Despesas dedutíveis —/)
    onglet('Despesas')
    expect(screen.getByText(/não se conseguem ler/)).toHaveAttribute('role', 'alert')
    await cliquer('Adicionar despesa')
    fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Tijolo' } })
    fireEvent.change(screen.getByLabelText(/Montante c\/IVA/), { target: { value: '10' } })
    await cliquer('Adicionar')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(localStorage.getItem(cleDesSaisies())).toBe(copie)
  })

  it('une dépense écrite par un autre onglet, ou rendue par le serveur, arrive toute seule', () => {
    ouvrir()
    onglet('Despesas')
    localStorage.setItem(cleDesSaisies(), JSON.stringify([SAISIE, { ...SAISIE, id: '2', label: 'Outra' }]))
    act(() => { window.dispatchEvent(new Event('storage')) })
    expect(lignesDe('Despesas').map((ligne) => ligne[1])).toContain('OutraFatura 12')
  })

  it('lignes vides ou abîmées : l’écran tient, et les dépenses sans date sont comptées à part', () => {
    localStorage.setItem(cleDesSaisies(), JSON.stringify([null, 'x', SAISIE, { label: 'Sem data', amount: 'abc' }]))
    etat.tables = { ...TABLES, depenses: [null, { id: 'd1', chantier_id: 'o9', amount: null, date: '2026-12-04' }] }
    ouvrir({ bookings: [null] as never, documents: [null] as never })
    onglet('Despesas')
    expect(screen.getByText('Data em falta ou ano impossível, fora de todos os períodos: 1 despesa.')).toBeInTheDocument()
    expect(lignesDe('Despesas')).toHaveLength(3)
  })
})

describe('Déclaration', () => {
  it('TVA de la période, échéances triées et impôt de l’année', () => {
    poserLesMiniGraphiques()
    const { container } = ouvrir()
    onglet('Declaração')
    expect(indicateurs(container)).toEqual([
      'IVA cobrado 690 € 4.º trimestre de 2026', 'IVA dedutível 46 € 1 despesa', 'IVA a pagar 644 € a entregar ao Estado · sem IVA das obras',
    ])
    expect(bulles(container.querySelectorAll('.kpi')[2])).toEqual([['c-d', 'Dedutível · 46 €'], ['c-a', 'A pagar · 644 €']])
    // En gras : le nom d'une part ; pour un taux, le montant.
    bulles(container.querySelectorAll('.kpi')[0])
    expect([...container.querySelectorAll('.kx-tip b')].map((gras) => propre(gras.textContent))).toEqual(['690 €', 'A pagar'])
    const echeances = [...container.querySelectorAll('.cb-ev')].map((e) => propre(e.textContent))
    expect(echeances).toHaveLength(8)
    expect(echeances.slice(0, 2)).toEqual(['20Fev 2027Declaração periódica de IVA · 4.º trimestreFaltam 59 dias', '20Mai 2027Declaração periódica de IVA · 1.º trimestreFaltam 148 dias'])
    expect(screen.getByRole('link', { name: 'Submeter declaração' })).toHaveAttribute('href', 'https://www.portaldasfinancas.gov.pt/')
    expect(propre(carte('Resultado fiscal').textContent)).toBe('Resultado fiscal · 20263 741,50 €receitas 4 000 € − despesas 258,50 €, antes dos salários')
    expect(carte('Taxas de IRC (PME)')).toHaveTextContent('15 % até 50 000 € · 19 % acima')
    expect(propre(carte('IRC estimado').textContent)).toBe('IRC estimado561,23 €Provisão aconselhada (25 % do IRC): 140,31 €')
  })

  it('crédit de TVA : montant positif, à reporter', () => {
    const { container } = ouvrir({ documents: [] })
    onglet('Declaração')
    expect(indicateurs(container)[2]).toBe('Crédito de IVA 46 € a reportar para o período seguinte · sem IVA das obras')
  })

  it('le fichier garde ses lignes et le solde de la période ; sans tous les chiffres, il ne part pas', async () => {
    const fichiers: string[] = []
    const lire: Promise<void>[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => { lire.push(blob.text().then((texte) => { fichiers.push(texte) })); return 'blob:x' }, revokeObjectURL: vi.fn() }))
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { changer } = ouvrir()
    onglet('Declaração')
    await cliquer('Descarregar CSV')
    await Promise.all(lire)
    expect(fichiers).toEqual(['Período,Montante\nVolume de negócios c/ IVA 4.º trimestre de 2026,3690.00\nVolume de negócios s/ IVA 4.º trimestre de 2026,3000.00\nIVA recolhido,690.00\nIVA dedutível,46.00\nSaldo IVA,644.00'])
    expect((clic.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe('iva-2026-T4.csv')
    etat.enEchec.add('depenses')
    changer({})
    await cliquer('Descarregar CSV')
    expect(fichiers).toHaveLength(1)
    expect(simules.toast.error).toHaveBeenCalledWith('Faltam faturas ou despesas: o ficheiro ficaria errado.')
  })

  it('le fichier en français, pour un mois et pour une année : la période dans ses premières lignes et dans son nom', async () => {
    const lire: Promise<string>[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => { lire.push(blob.text()); return 'blob:x' }, revokeObjectURL: vi.fn() }))
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    etat.locale = 'fr'
    ouvrir({ pays: 'FR' })
    onglet('Déclaration')
    for (const genre of ['Mois', 'Année']) {
      fireEvent.click(screen.getByRole('button', { name: genre }))
      await cliquer('Télécharger CSV')
    }
    const fichiers = (await Promise.all(lire)).map((texte) => texte.split('\n').slice(0, 3))
    expect(fichiers).toEqual([
      ['Période,Montant', 'CA TTC Décembre 2026,2460.00', 'CA HT Décembre 2026,2000.00'], ['Période,Montant', 'CA TTC Année 2026,4920.00', 'CA HT Année 2026,4000.00'],
    ])
    expect(clic.mock.instances.map((lien) => (lien as unknown as HTMLAnchorElement).download)).toEqual(['tva-2026-12.csv', 'tva-2026.csv'])
  })

  it.each([
    { langue: 'pt', manque: 'IVA desconhecido: 1 fatura', journal: 'IVA desconhecido · 500 € s/IVA', refus: 'IVA desconhecido: 1 fatura. O ficheiro ficaria errado.', onglets: ['Declaração', 'Descarregar CSV', 'Assistente IA', 'Painel'] },
    { langue: 'fr', manque: 'TVA inconnue : 1 facture', journal: 'TVA inconnue · 500 € HT', refus: 'TVA inconnue : 1 facture. Le fichier serait faux.', onglets: ['Déclaration', 'Télécharger CSV', 'Assistant IA', 'Tableau de bord'] },
  ])('une facture qui n’a que son total hors taxe : la TVA manque et cela se dit, le reste s’affiche ($langue)', async ({ langue, manque, journal, refus, onglets }) => {
    etat.locale = langue
    const muette = { docType: 'facture', docNumber: 'FT-9', docDate: '2026-11-02', status: 'envoye', clientName: 'Cliente C', totalHT: 500 }
    const { container } = ouvrir({ documents: [...DOCUMENTS, muette] as never })
    const [ttc, ht, , resultat] = indicateurs(container)
    expect(ttc).toContain(`— ${manque}`)
    expect(ht).toContain(`3 500 € ${manque}`)
    expect(resultat).toContain('3 241,50 €')
    const ligne = propre(ligneDe('FT-9').textContent)
    expect(ligne).toContain(journal)
    expect(ligne).toMatch(/——/)
    onglet(onglets[0])
    const [collectee, , solde] = indicateurs(container)
    expect([collectee, solde].map((texte) => texte.endsWith(`— ${manque}`))).toEqual([true, true])
    await cliquer(onglets[1])
    expect(propre(String(simules.toast.error.mock.calls[0]?.[0]))).toBe(refus)
    onglet(onglets[2])
    expect(propre(screen.getByRole('status').textContent)).toBe(manque)
    expect(container.querySelector('.cb-qs, .chat-in')).toBeNull()
  })

  it('société française, écran en portugais : IS, son barème et le portail français', () => {
    ouvrir({ pays: 'FR' })
    onglet('Declaração')
    expect(carte('Taxas de IS (PME)')).toHaveTextContent('15 % até 42 500 € · 25 % acima')
    expect(screen.getByRole('link', { name: 'Submeter declaração' })).toHaveAttribute('href', 'https://www.impots.gouv.fr/accueil')
    expect(screen.getByText('Datas indicativas: confirme em impots.gouv.fr.')).toBeInTheDocument()
  })
})

describe('Léa', () => {
  const demandes: { message: string; financialContext: Record<string, unknown>; conversationHistory: unknown[] }[] = []
  const repondre = (reponse: () => Promise<Partial<Response>>) => vi.stubGlobal('fetch', vi.fn((url: string, options: RequestInit) => {
    if (url === '/api/comptable-ai') demandes.push(JSON.parse(String(options.body)))
    return reponse()
  }))
  const reussie = (texte: string) => async () => ({ ok: true, json: async () => ({ response: texte }) }) as Partial<Response>
  beforeEach(() => { demandes.length = 0 })
  const bullesDeLea = (container: HTMLElement) => [...container.querySelectorAll('.cb-msgs .msg')].map((e) => propre(e.textContent))

  it('une question part une fois, avec les chiffres de l’écran ; la conversation survit au changement d’onglet', async () => {
    repondre(reussie('**Resposta** da Léa'))
    const { container } = ouvrir()
    onglet('Assistente IA')
    expect(container.querySelectorAll('.cb-qs .agt-q')).toHaveLength(5)
    expect(screen.getByText(/^A Léa fornece informações indicativas baseadas nos seus dados Vitfix\..*contabilista certificado\.$/)).toBeInTheDocument()
    const question = screen.getByRole('button', { name: 'Quanto IVA tenho a pagar neste período?' })
    await act(async () => { fireEvent.click(question); fireEvent.click(question) })
    expect(demandes).toHaveLength(1)
    expect(demandes[0].message).toBe('Quanto IVA tenho a pagar neste período (4.º trimestre de 2026)?')
    expect(demandes[0].financialContext).toMatchObject({
      country: 'PT', locale: 'pt', orgRole: 'pro_societe', annualCA: 4920, annualCAHT: 4000, tvaCollectee: 920, factureLaTva: true, completedCount: 4, totalExpenses: 258.5, quarterData: [1000, 0, 0, 3000],
      expenseCategories: { materiel: 200, transport: 58.5 }, teamPayroll: [], masseSalariale: 0,
    })
    const { allBookings, allExpenses } = demandes[0].financialContext as Record<string, unknown[]>
    // L'acompte déjà compris dans une facture n'y est pas : il compterait deux fois.
    expect(allBookings).toHaveLength(4)
    expect(allBookings).toContainEqual({ status: 'completed', booking_date: '2026-12-01', clientName: 'Cliente B', price_ht: 2500, price_ttc: 3075, serviceName: 'Fatura FT-3' })
    expect(allExpenses).toContainEqual({ date: '2026-12-10', category: 'materiel', label: 'Areia', amount: 200, notes: 'valor sem IVA · Fatura 12' })
    expect(bullesDeLea(container).slice(1)).toEqual(['Quanto IVA tenho a pagar neste período (4.º trimestre de 2026)?', 'Resposta da Léa'])
    onglet('Painel')
    onglet('Assistente IA')
    expect(bullesDeLea(container)).toHaveLength(3)
    await cliquer('Nova conversa')
    expect(bullesDeLea(container)).toHaveLength(1)
  })

  it('une question pendant une réponse attend ; une réponse coupée se dit ; les huit derniers messages partent', async () => {
    let finir: (reponse: Partial<Response>) => void = () => undefined
    repondre(() => new Promise((resolve) => { finir = resolve }))
    const { container } = ouvrir()
    onglet('Assistente IA')
    const champ = screen.getByLabelText('Mensagem')
    const demander = async (texte: string) => {
      fireEvent.change(champ, { target: { value: texte } })
      await cliquer('Enviar')
    }
    await demander('Primeira')
    await demander('Segunda')
    expect(demandes).toHaveLength(1)
    expect(champ).toHaveValue('Segunda')
    await act(async () => finir({ ok: true, json: async () => { throw new SyntaxError('Unexpected end of JSON input') } }))
    expect(bullesDeLea(container)[2]).toMatch(/^Erro de ligação/)
    for (let i = 0; i < 5; i += 1) {
      await demander(`Pergunta ${i}`)
      await act(async () => finir({ ok: true, json: async () => ({ response: `Resposta ${i}` }) }))
    }
    expect(demandes).toHaveLength(6)
    expect(demandes[5].conversationHistory).toHaveLength(8)
    expect(demandes[5].conversationHistory[7]).toEqual({ role: 'assistant', content: 'Resposta 3' })
  })

  it.each([['pt', 'Assistente IA', 'Como está a tesouraria?', 'valor sem IVA'], ['fr', 'Assistant IA', /^Comment va la trésorerie/, 'montant hors taxe']] as const)(
    'une note de chantier qui nomme un salarié ne quitte pas l’écran (%s)', async (langue, nom, question, mention) => {
      etat.locale = langue
      etat.tables = { ...TABLES, depenses: [{ ...TABLES.depenses[0], notes: 'Adiantado por Funcionário X' }] }
      repondre(reussie('ok'))
      ouvrir()
      onglet(nom)
      await cliquer(question)
      expect(JSON.stringify(demandes[0])).not.toContain('Funcionário X')
      expect(demandes[0].financialContext.allExpenses).toContainEqual({ date: '2026-12-04', category: 'transport', label: 'Gasóleo', amount: 50, notes: mention })
    })

  it('nouvelle conversation pendant une réponse : la réponse de l’ancienne n’y entre pas', async () => {
    let finir: (reponse: Partial<Response>) => void = () => undefined
    repondre(() => new Promise((resolve) => { finir = resolve }))
    const { container } = ouvrir()
    onglet('Assistente IA')
    await cliquer('Como está a tesouraria?')
    await cliquer('Nova conversa')
    expect(screen.queryByText('A Léa está a responder…')).toBeNull()
    await act(async () => finir({ ok: true, json: async () => ({ response: 'Tarde demais' }) }))
    expect(bullesDeLea(container)).toHaveLength(1)
  })

  it('écrire une question, attendre, puis un refus du serveur : tout se dit, sans pictogramme', async () => {
    etat.locale = 'fr'
    let finir: (reponse: Partial<Response>) => void = () => undefined
    repondre(() => new Promise((resolve) => { finir = resolve }))
    const { container } = ouvrir({ pays: 'FR' })
    onglet('Assistant IA')
    const champ = screen.getByLabelText('Message')
    await cliquer('Envoyer')
    expect(demandes).toHaveLength(0)
    fireEvent.change(champ, { target: { value: 'Quel est mon résultat ?' } })
    await cliquer('Envoyer')
    expect(champ).toHaveValue('')
    expect(screen.getByText('Léa répond…')).toHaveAttribute('role', 'status')
    await act(async () => finir({ ok: false, status: 429, json: async () => ({}) }))
    expect(bullesDeLea(container)[2]).toBe('Trop de requêtes. Patientez un instant.')
    expect(screen.getByText(/^Léa fournit des informations indicatives/)).toBeInTheDocument()
    expect(paroles(container).join(' ')).not.toMatch(/\p{Extended_Pictographic}/u)
  })

  it('sans tous les chiffres, elle ne répond pas : ses totaux seraient faux', () => {
    etat.enEchec.add('depenses')
    const { container, props } = ouvrir()
    onglet('Assistente IA')
    expect(container.querySelector('.cb-qs, .chat-in')).toBeNull()
    vi.mocked(props.relireDocuments).mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect([etat.relire.mock.calls.length > 0, vi.mocked(props.relireDocuments).mock.calls.length]).toEqual([true, 1])
  })
})

describe('droits et lectures', () => {
  it('lecture seule : ni création, ni suppression, ni question', () => {
    const { container } = ouvrir({ droits: ferme({ modules: ['comptabilite'] }) as never })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    onglet('Receitas')
    expect(screen.queryByRole('button', { name: 'Nova fatura' })).toBeNull()
    onglet('Despesas')
    expect(screen.queryByRole('button', { name: /Adicionar|Eliminar/ })).toBeNull()
    expect(lignesDe('Despesas')[0][1]).toBe('AreiaFatura 12')
    onglet('Assistente IA')
    expect(container.querySelector('.cb-qs, .chat-in')).toBeNull()
    expect(screen.getByText(/só consulta/)).toBeInTheDocument()
  })

  it('factures ou dépenses de chantier fermées à ce compte : aucun total, et l’écran le dit', () => {
    const { container } = ouvrir({ droits: ferme({ ecrans: ['factures', 'chantiers'], modules: ['compta_btp', 'chantiers'] }) as never, ouvrirChantier: undefined })
    expect(indicateurs(container).map((texte) => texte.replace(/ —.*/, ' —'))).toEqual(['Faturação c/IVA —', 'Faturação s/IVA —', 'Despesas dedutíveis —', 'Resultado líquido —'])
    onglet('Despesas')
    expect(screen.queryByRole('button', { name: 'Abrir Obras' })).toBeNull()
    expect(container.querySelectorAll('.kpi')).toHaveLength(0)
  })

  it.each([['pt', 'Sem acesso'], ['fr', "Pas d'accès"]])('comptable : les dépenses de chantier comptent avec son droit entier ; sans lui, la raison, jamais zéro (%s)', (langue, raison) => {
    etat.locale = langue
    const { container, changer } = ouvrir({ droits: droitsDuRole('COMPTABLE') as never })
    expect(indicateurs(container)[2]).toContain('258,50 €')
    changer({ droits: ferme({ modules: ['compta_btp'] }) as never })
    expect(indicateurs(container).slice(2).map((texte) => texte.endsWith(`— ${raison}`))).toEqual([true, true])
  })

  it('compte d’un salarié : son agenda n’est pas celui de la société, ses prestations n’en sont pas les recettes', () => {
    const { container, props, changer } = ouvrir()
    changer({ artisan: { ...props.artisan, fiche_societe_id: 'fiche-societe' } as never })
    onglet('Receitas')
    expect(container.querySelectorAll('.kpi, table')).toHaveLength(0)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('dépenses de chantier non lues : celles saisies ici restent, sans total ; « Réessayer » relit', () => {
    etat.enEchec.add('depenses')
    const { props } = ouvrir()
    onglet('Despesas')
    expect(lignesDe('Despesas')).toHaveLength(1)
    expect(screen.queryByText('Total')).toBeNull()
    vi.mocked(props.relireDocuments).mockClear()
    fireEvent.click(screen.getAllByRole('button', { name: 'Tentar novamente' })[0])
    expect(props.relireDocuments).toHaveBeenCalledTimes(1)
    expect(new Set(etat.relire.mock.calls.flat())).toEqual(new Set(['chantiers', 'depenses']))
  })

  it('liste coupée : une période entière garde ses totaux, une période coupée n’en a pas', () => {
    etat.coupees.add('depenses')
    etat.tables = { ...TABLES, depenses: [...TABLES.depenses, { id: 'd8', label: 'Prego', amount: 1, date: '2026-09-30', chantier_id: 'o1' }] }
    const { container } = ouvrir()
    expect(indicateurs(container)[2]).toMatch(/^Despesas dedutíveis 258,50 €/)
    fireEvent.click(screen.getByRole('button', { name: 'T3' }))
    expect(indicateurs(container)[2]).toMatch(/^Despesas dedutíveis —/)
  })

  it('liste coupée le premier jour de la période : d’autres dépenses de ce jour manquent peut-être, aucun total', () => {
    etat.coupees.add('depenses')
    etat.tables = { ...TABLES, depenses: [...TABLES.depenses, { id: 'd8', label: 'Prego', amount: 1, date: '2026-10-01', chantier_id: 'o1' }] }
    const { container } = ouvrir()
    expect(indicateurs(container)[2]).toMatch(/^Despesas dedutíveis —/)
  })

  it('société sans rien : chaque onglet le dit', () => {
    localStorage.clear()
    etat.tables = {}
    const { container } = ouvrir({ documents: [], bookings: [] })
    expect(indicateurs(container)[0]).toBe('Faturação c/IVA 0 € 0 documentos')
    expect(screen.getByText('Sem vendas neste período')).toBeInTheDocument()
    onglet('Receitas')
    expect(screen.getByText('Sem receitas neste período')).toBeInTheDocument()
    onglet('Despesas')
    expect(screen.getByText('Sem despesas neste período')).toBeInTheDocument()
    expect(screen.getByText('Sem despesas de obra neste período.')).toBeInTheDocument()
    expect(container.querySelectorAll('.kpi')).toHaveLength(0)
    expect(localStorage).toHaveLength(0)
  })
})
