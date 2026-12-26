/**
 * Écran Retenues de garantie du design final d'une société BTP (components/dashboard/final/retenues), monté avec ses vrais
 * calculs : seules les lectures et les écritures sont simulées. Les règles ont leurs propres tests (btp-retenues,
 * useRetenues) ; ici, ce que l'écran montre et fait dans les deux langues, selon les droits du compte et pendant la lecture.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  locale: 'pt',
  tables: {} as Record<string, unknown[]>,
  vide: [] as unknown[],
  enLecture: new Set<string>(),
  enEchec: new Set<string>(),
  add: vi.fn(),
  update: vi.fn(),
  succes: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: ({ table }: { table: string }) => ({
    items: etat.tables[table] ?? etat.vide, loading: etat.enLecture.has(table), error: etat.enEchec.has(table) ? 'Erreur de chargement' : null,
    add: etat.add, update: etat.update,
  }),
}))

import RetenuesFinal from '@/components/dashboard/final/retenues/RetenuesFinal'
import { bulles, ferme, indicateurs, lignesDuTableau, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof RetenuesFinal>[0]

const obra = (id: string, titre: string, plus: Record<string, unknown> = {}) => (
  { id, titre, client: 'Cliente A', statut: 'En cours', budget: '', dateFin: '', created_at: `2026-0${id.slice(1)}-01T09:00:00Z`, ...plus })
const retenue = (id: string, obraId: string, montantRetenu: number, dateFinTravaux: string, plus: Record<string, unknown> = {}) => ({
  id, chantier_id: obraId, chantier: 'Nome antigo', client: 'Cliente A', montantMarche: montantRetenu * 20, tauxRetenue: 5, montantRetenu,
  dateFinTravaux, dateLiberation: '', statut: 'active', caution: false, ...plus,
})

const ouvrir = (plus: Partial<Props> = {}) => render(<RetenuesFinal {...{
  artisan: { id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', language: 'pt' } as unknown as Props['artisan'],
  droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ...plus,
}} />)
const ligneDe = (nom: string) => within(screen.getByRole('table')).getByText(nom).closest('tr')!
const barres = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.bh li')]
  .map((li) => [propre(li.querySelector('b')?.textContent), propre(li.querySelector('small')?.textContent), li.querySelector('strong')?.textContent, li.querySelector<HTMLElement>('.bh-b i')?.style.width])

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  etat.locale = 'pt'
  etat.enLecture.clear()
  etat.enEchec.clear()
  etat.add.mockImplementation(async (ligne: Record<string, unknown>) => ({ ...ligne, id: 'nova' }))
  etat.update.mockResolvedValue(true)
  etat.tables = {
    chantiers: [
      obra('o3', 'Telhado · Rua de Cima', { client: 'Cliente C', budget: '18000', dateFin: '2027-03-31' }),
      obra('o2', 'Pintura exterior'), obra('o1', 'Muro de suporte', { statut: 'Annulé' }), obra('o4', 'Canalização', { budget: '1250.55' }),
    ],
    retenues: [
      retenue('r1', 'o2', 1000, '2026-06-30'), retenue('r2', 'o3', 250.5, '2026-03-01', { statut: 'mainlevée_demandée', caution: true, tauxRetenue: 2.5 }),
      retenue('r3', 'o1', 749.5, '2025-04-10', { statut: 'libérée', dateLiberation: '2026-05-02', client: '' }), retenue('r4', '', 500, ''),
    ],
  }
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ce que montre l’écran', () => {
  it('en portugais', () => {
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Retenções para garantia' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Acompanhamento dos 5% retidos e libertações')
    // Une libération demandée n'est pas encore payée : elle reste comptée dans ce que les clients gardent.
    expect(indicateurs(container)).toEqual([
      'Retido 1 750,50 € em 3 obras', 'Libertado 749,50 € 1 retenção libertada', 'Libertação pedida 1 250,50 €', 'Próxima libertação 68 dias CH-003 · 01/03/2027',
    ])
    expect(lignesDuTableau()).toEqual([
      ['TelhadoCH-003', 'Cliente A', '5 010 €', '250,50 €2,5 % · caução bancária', '01/03/2026libertação a 01/03/2027', 'Libertação pedida', 'Libertar'],
      ['Pintura exteriorCH-002', 'Cliente A', '20 000 €', '1 000 €5 %', '30/06/2026libertação a 30/06/2027', 'Em curso', 'Pedir libertação'],
      ['Nome antigo', 'Cliente A', '10 000 €', '500 €5 %', '—', 'Em curso', 'Pedir libertação'],
      ['Muro de suporteCH-001', '—', '14 990 €', '749,50 €5 %', '10/04/2025libertação a 10/04/2026', 'Libertadaem 02/05/2026', ''],
    ])
    expect(barres(container)).toEqual([
      ['Telhado', 'CH-003 · daqui a 68 dias · 250,50 €', '01/03/2027', '81.4%'], ['Pintura exterior', 'CH-002 · daqui a 189 dias · 1 000 €', '30/06/2027', '48.2%'],
    ])
    expect(screen.getByRole('heading', { name: 'Calendário das libertações' }).parentElement).toHaveTextContent('Um ano após o fim dos trabalhos · 250,50 € a libertar nos próximos 90 dias')
    expect(propre(container.querySelector('.anel-c')?.textContent)).toBe('2 500 €retidos')
    expect([...container.querySelectorAll('.anel li')].map((li) => propre(li.textContent))).toEqual(['Libertação pedida250,50 €10 %', 'Em curso1 500 €60 %', 'Libertada749,50 €30 %'])
  })

  it('en français : mêmes chiffres, mots français', () => {
    etat.locale = 'fr'
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Retenues de garantie' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Suivi des 5 % retenus et des libérations')
    expect(indicateurs(container)).toEqual([
      'Retenu 1 750,50 € sur 3 chantiers', 'Libéré 749,50 € 1 retenue libérée', 'Libération demandée 1 250,50 €', 'Prochaine libération 68 jours CH-003 · 01/03/2027',
    ])
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Chantier', 'Client', 'Contrat HT', 'Retenu', 'Fin des travaux', 'Statut', 'Actions'])
    expect(lignesDuTableau()[0]).toEqual(['TelhadoCH-003', 'Cliente A', '5 010 €', '250,50 €2,5 % · caution bancaire', '01/03/2026libération le 01/03/2027', 'Libération demandée', 'Libérer'])
    expect(lignesDuTableau()[3].slice(5)).toEqual(['Libéréele 02/05/2026', ''])
    expect(barres(container)[0][1]).toBe('CH-003 · dans 68 jours · 250,50 €')
    expect(screen.getByRole('heading', { name: 'Calendrier des libérations' }).parentElement).toHaveTextContent('Un an après la fin des travaux · 250,50 € à libérer dans les 90 prochains jours')
    expect(propre(container.querySelector('.anel-c')?.textContent)).toBe('2 500 €retenus au total')
  })

  it('les mini graphiques : une part, une pastille ou une barre par retenue', () => {
    poserLesMiniGraphiques()
    const { container } = ouvrir()
    const [retenu, libere, demande, prochaine] = container.querySelectorAll('.kpi')
    expect(bulles(retenu).map(([, texte]) => texte)).toEqual(['Pintura exterior · 1 000 €', 'Nome antigo · 500 €', 'Telhado · 250,50 €'])
    fireEvent.pointerMove(libere.querySelector('.kx')!, { clientX: 5, clientY: 5 })
    expect(propre(libere.querySelector('.kx-tip')?.textContent)).toBe('30% das retenções')
    expect(bulles(demande)).toEqual([
      ['c-b', 'Telhado · Libertação pedida'], ['c-g', 'Muro de suporte · Libertada'], ['c-n', 'Pintura exterior · Em curso'], ['c-n', 'Nome antigo · Em curso'],
    ])
    expect(bulles(prochaine).map(([, texte]) => texte)).toEqual(['Telhado · 68 dias', 'Pintura exterior · 189 dias'])
  })

  it('« Retido » compte les chantiers : deux retenues du même n’en font qu’un, deux chantiers du même nom en font deux', () => {
    etat.tables = {
      chantiers: [obra('o1', 'Pintura · Rua de Cima'), obra('o2', 'Pintura · Rua de Baixo')],
      retenues: [retenue('r1', 'o1', 100, '2026-06-30'), retenue('r2', 'o1', 50, '2026-06-30'), retenue('r3', 'o2', 10, '2026-06-30')],
    }
    expect(indicateurs(ouvrir().container)[0]).toBe('Retido 160 € em 2 obras')
  })

  it('l’alerte va jusqu’au 90e jour compris', () => {
    etat.tables.retenues = [retenue('r1', 'o2', 100, '2026-03-23'), retenue('r2', 'o3', 1000, '2026-03-24')]
    const { container } = ouvrir()
    expect(barres(container).map(([, precision]) => precision)).toEqual(['CH-002 · daqui a 90 dias · 100 €', 'CH-003 · daqui a 91 dias · 1 000 €'])
    expect(screen.getByRole('heading', { name: 'Calendário das libertações' }).parentElement).toHaveTextContent('· 100 € a libertar nos próximos 90 dias')
  })

  it('date atteinte : la retenue est à libérer maintenant, l’indicateur et le calendrier le disent', () => {
    etat.tables.retenues = [retenue('r1', 'o2', 1000, '2025-12-23'), retenue('r2', 'o3', 300, '2025-01-15'), retenue('r3', 'o4', 80, '2026-12-23')]
    const { container } = ouvrir()
    expect(indicateurs(container)[3]).toBe('Próxima libertação Agora 2 retenções por libertar · 1 300 €')
    const prochaine = container.querySelectorAll('.kpi')[3]
    expect(prochaine.querySelector('.kpi-ic')).toHaveClass('k-warn')
    // Une date passée garde une petite barre, posée sur la même ligne que les autres.
    expect([...prochaine.querySelectorAll<HTMLElement>('.kx i')].map(({ style }) => [style.bottom, style.height])).toEqual([['0%', '8%'], ['0%', '8%'], ['0%', '100%']])
    expect(barres(container).map(([nom, precision, , largeur]) => [nom, precision, largeur])).toEqual([
      ['Telhado', 'CH-003 · por libertar · 300 €', '100%'], ['Pintura exterior', 'CH-002 · por libertar · 1 000 €', '100%'], ['Canalização', 'CH-004 · daqui a 365 dias · 80 €', '1.5%'],
    ])
  })

  it('aucune retenue : des zéros, un tiret sans date, une phrase, et ni calendrier ni anneau', () => {
    etat.tables.retenues = []
    const { container } = ouvrir()
    expect(indicateurs(container)).toEqual(['Retido 0 € em 0 obras', 'Libertado 0 € 0 retenções libertadas', 'Libertação pedida 0 nenhum pedido', 'Próxima libertação —'])
    expect(container.querySelector('.kpi .kpi-ic')).toHaveClass('k-ok')
    expect(screen.getByText('Sem retenções registadas')).toBeInTheDocument()
    expect(container.querySelector('.es-bh, .es-an')).toBeNull()
  })
})

describe('faire avancer une retenue', () => {
  const bouton = (nom: string) => within(ligneDe(nom)).getByRole('button')

  it('demander la libération, puis libérer à la date du jour ; un message confirme chaque étape', async () => {
    ouvrir()
    await act(async () => { fireEvent.click(bouton('Pintura exterior')) })
    expect(etat.update).toHaveBeenLastCalledWith('r1', expect.objectContaining({ statut: 'mainlevée_demandée' }))
    expect(etat.succes).toHaveBeenLastCalledWith('Libertação pedida')
    await act(async () => { fireEvent.click(bouton('Telhado')) })
    expect(etat.update).toHaveBeenLastCalledWith('r2', { statut: 'libérée', dateLiberation: '2026-12-23' })
    expect(propre(etat.succes.mock.lastCall?.[0])).toBe('Retenção libertada: 250,50 €')
  })

  it('en français, les messages aussi ; chaque bouton nomme son chantier', async () => {
    etat.locale = 'fr'
    ouvrir()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Demander la libération · Pintura exterior' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Libérer · Telhado' })) })
    expect(etat.succes.mock.calls.map(([texte]) => propre(texte))).toEqual(['Libération demandée', 'Retenue libérée : 250,50 €'])
  })

  it('un second appui pendant l’envoi est ignoré ; un refus n’annonce aucun succès et laisse réessayer', async () => {
    let repondre: (reussi: boolean) => void = () => {}
    etat.update.mockImplementation(() => new Promise<boolean>((fini) => { repondre = fini }))
    ouvrir()
    fireEvent.click(bouton('Pintura exterior'))
    fireEvent.click(bouton('Telhado'))
    expect(etat.update).toHaveBeenCalledTimes(1)
    await act(async () => { repondre(false) })
    expect(etat.succes).not.toHaveBeenCalled()
    fireEvent.click(bouton('Telhado'))
    expect(etat.update).toHaveBeenCalledTimes(2)
    await act(async () => { repondre(true) })
  })
})

describe('nouvelle retenue', () => {
  const ouvrirLaFenetre = (plus: Partial<Props> = {}) => {
    ouvrir(plus)
    fireEvent.click(screen.getByRole('button', { name: etat.locale === 'pt' ? 'Nova retenção' : 'Nouvelle retenue' }))
    return within(screen.getByRole('dialog'))
  }
  const choisir = (id: string) => fireEvent.change(screen.getByRole('combobox'), { target: { value: id } })
  const saisir = (nom: RegExp, value: string) => fireEvent.change(screen.getByLabelText(nom), { target: { value } })
  const valeurs = () => [/^Cliente/, /^Montante/, /^Taxa/, /^Fim/].map((nom) => screen.getByLabelText<HTMLInputElement>(nom).value)

  it('les chantiers par numéro, les annulés à part ; celui qu’on choisit remplit le reste', () => {
    const fenetre = ouvrirLaFenetre()
    const liste = fenetre.getByRole('combobox', { name: /^Obra/ })
    expect([...liste.querySelectorAll(':scope > option')].map((o) => o.textContent)).toEqual(['Selecionar uma obra...', 'CH-002 · Pintura exterior', 'CH-003 · Telhado', 'CH-004 · Canalização'])
    expect(within(liste).getByRole('group', { name: 'Anuladas' })).toHaveTextContent('CH-001 · Muro de suporte')
    expect(fenetre.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    choisir('o3')
    expect(valeurs()).toEqual(['Cliente C', '18000', '5', '2027-03-31'])
    expect(document.querySelector('.rt-prev')).toHaveTextContent('Montante retido: 900 €')
    expect(fenetre.getByRole('button', { name: 'Guardar' })).toBeEnabled()
    // Un chantier sans montant ni date vide ces champs : ceux du précédent seraient faux.
    choisir('o2')
    expect(valeurs()).toEqual(['Cliente A', '', '5', ''])
    expect(fenetre.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })

  it('le taux reste entre 1 et 10 ; il se corrige en quittant le champ', () => {
    ouvrirLaFenetre()
    choisir('o4')
    const montant = () => propre(document.querySelector('.rt-prev')?.textContent)
    expect(montant()).toBe('Montante retido: 62,53 €')
    for (const [saisi, corrige, retenu] of [['25', '10', '125,06 €'], ['0.2', '1', '12,51 €'], ['', '5', '62,53 €'], ['7.5', '7.5', '93,79 €']]) {
      saisir(/^Taxa/, saisi)
      expect(montant()).toBe(`Montante retido: ${retenu}`)
      fireEvent.blur(screen.getByLabelText(/^Taxa/))
      expect(screen.getByLabelText(/^Taxa/)).toHaveValue(Number(corrige))
    }
  })

  it('enregistre la retenue du chantier, le confirme et ferme la fenêtre', async () => {
    const fenetre = ouvrirLaFenetre()
    choisir('o3')
    saisir(/^Cliente/, '  Cliente D ')
    saisir(/^Taxa/, '12')
    fireEvent.click(fenetre.getByRole('checkbox', { name: 'Caução bancária em substituição' }))
    await act(async () => { fireEvent.click(fenetre.getByRole('button', { name: 'Guardar' })) })
    expect(etat.add).toHaveBeenCalledWith({
      chantier_id: 'o3', chantier: 'Telhado · Rua de Cima', client: 'Cliente D', montantMarche: 18000, tauxRetenue: 10, montantRetenu: 1800,
      dateFinTravaux: '2027-03-31', caution: true, statut: 'active',
    })
    expect(etat.succes).toHaveBeenCalledWith('Retenção para garantia registada')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('fermée sans enregistrer, elle garde le chantier et la saisie ; une fois enregistrée, elle rouvre vide', async () => {
    const rouvrir = () => fireEvent.click(screen.getByRole('button', { name: 'Nova retenção' }))
    ouvrirLaFenetre()
    choisir('o3')
    saisir(/^Cliente/, 'Cliente D')
    saisir(/^Taxa/, '7.5')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    rouvrir()
    expect(screen.getByRole('combobox')).toHaveValue('o3')
    expect(valeurs()).toEqual(['Cliente D', '18000', '7.5', '2027-03-31'])
    expect(screen.getByRole('checkbox')).toBeChecked()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
    expect(etat.add).toHaveBeenCalledWith(expect.objectContaining({ chantier_id: 'o3', client: 'Cliente D', montantRetenu: 1350, caution: true }))
    rouvrir()
    expect(screen.getByRole('combobox')).toHaveValue('')
    expect(valeurs()).toEqual(['', '', '5', ''])
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })

  it('refusée : la fenêtre reste ouverte avec la saisie, sans message de succès', async () => {
    etat.locale = 'fr'
    etat.add.mockResolvedValue(null)
    const fenetre = ouvrirLaFenetre()
    expect(fenetre.getByRole('heading', { name: 'Nouvelle retenue de garantie' })).toBeInTheDocument()
    choisir('o3')
    expect(propre(document.querySelector('.rt-prev')?.textContent)).toBe('Montant retenu : 900 €')
    await act(async () => { fireEvent.click(fenetre.getByRole('button', { name: 'Enregistrer' })) })
    expect(etat.add).toHaveBeenCalledTimes(1)
    expect(etat.succes).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Client/)).toHaveValue('Cliente C')
  })

  it('liste partielle : le nom entier, sans numéro ; aucun chantier : une phrase le dit', () => {
    ouvrirLaFenetre({ droits: ferme({ modules: ['chantiers'] }) })
    expect(screen.getByRole('option', { name: 'Telhado · Rua de Cima' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    ['Nenhuma obra registada', undefined, false], ['Sem acesso', ferme({ modules: ['chantiers'] }), false], ['Não carregado', undefined, true],
  ])('sans chantier à choisir : « %s »', (phrase, droits, enEchec) => {
    etat.tables.chantiers = []
    if (enEchec) etat.enEchec.add('chantiers')
    ouvrirLaFenetre(droits && { droits })
    expect(screen.getByRole('combobox')).toHaveAccessibleDescription(phrase)
  })
})

describe('selon les droits du compte et pendant la lecture', () => {
  it('lecture seule : le serveur ne rend rien, l’écran ne montre ni faux zéro ni bouton', () => {
    etat.tables.retenues = []
    const { container } = ouvrir({ droits: ferme({ modules: ['garanties'] }) })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    expect(indicateurs(container).map((texte) => texte.slice(-12))).toEqual(Array.from({ length: 4 }, () => '— Sem acesso'))
    expect(container.querySelector('.tcard')).toHaveTextContent('Sem acesso')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('sans accès aux chantiers : ni numéro ni nom actuel, deux mêmes travaux se distinguent par leur lieu', () => {
    etat.tables = {
      chantiers: [],
      retenues: [
        retenue('r1', 'o1', 100, '2026-03-01', { chantier: 'Pintura · Rua de Cima' }), retenue('r2', 'o2', 200, '2026-04-01', { chantier: 'Pintura · Rua de Baixo' }),
      ],
    }
    const { container } = ouvrir({ droits: ferme({ ecrans: ['chantiers'], modules: ['chantiers'] }) })
    expect(lignesDuTableau().map(([nom]) => nom)).toEqual(['PinturaRua de Cima', 'PinturaRua de Baixo'])
    expect(barres(container).map(([nom, precision]) => [nom, precision])).toEqual([
      ['Pintura', 'Rua de Cima · daqui a 68 dias · 100 €'], ['Pintura', 'Rua de Baixo · daqui a 99 dias · 200 €'],
    ])
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Pedir libertação · Pintura · Rua de Cima', 'Pedir libertação · Pintura · Rua de Baixo'])
  })

  it('sans accès aux chantiers : pas de création, mais les retenues se libèrent', () => {
    ouvrir({ droits: ferme({ ecrans: ['chantiers'], modules: ['chantiers'] }) })
    expect(screen.queryByRole('button', { name: 'Nova retenção' })).toBeNull()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Libertar', 'Pedir libertação', 'Pedir libertação'])
  })

  it.each(['retenues', 'chantiers'])('%s pas encore lus : l’écran attend, puis montre ce qu’il a au bout de huit secondes', async (table) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    etat.enLecture.add(table)
    etat.tables[table] = []
    const { container } = ouvrir()
    expect(screen.getByRole('status')).toHaveTextContent('A carregar…')
    expect(container.querySelector('.kpi')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(8100) })
    expect(indicateurs(container)[0]).toBe(table === 'retenues' ? 'Retido — Não carregado' : 'Retido 1 750,50 € em 3 obras')
  })

  it('lecture en échec : « Não carregado », jamais une liste vide', () => {
    etat.tables.retenues = []
    etat.enEchec.add('retenues')
    const { container } = ouvrir()
    expect(indicateurs(container)[0]).toBe('Retido — Não carregado')
    expect(container.querySelector('.tcard')).toHaveTextContent('Não carregado')
    expect(screen.queryByText('Sem retenções registadas')).toBeNull()
  })
})
