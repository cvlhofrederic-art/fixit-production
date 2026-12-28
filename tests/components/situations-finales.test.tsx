/**
 * Écran Situations de travaux du design final d'une société BTP (components/dashboard/final/situations), monté avec ses vrais
 * calculs : seules les lectures et les écritures sont simulées. Les règles ont leurs propres tests (btp-situations,
 * useSituations) ; ici, ce que l'écran montre et fait dans les deux langues, selon les droits et pendant la lecture.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  locale: 'pt',
  tables: {} as Record<string, Record<string, unknown>[]>,
  vide: [] as unknown[],
  enLecture: new Set<string>(),
  enEchec: new Set<string>(),
  coupees: new Set<string>(),
  refresh: vi.fn(),
  add: vi.fn(),
  update: vi.fn(),
  succes: vi.fn(),
  alerte: vi.fn(),
  erreur: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, warning: etat.alerte, error: etat.erreur } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  mapFromSupabase: (_table: string, ligne: unknown) => ligne,
  useBTPData: ({ table }: { table: string }) => ({
    items: etat.tables[table] ?? etat.vide, loading: etat.enLecture.has(table), error: etat.enEchec.has(table) ? 'Erreur de chargement' : null,
    coupee: etat.coupees.has(table), refresh: etat.refresh, add: etat.add, update: etat.update,
  }),
}))

import SituationsFinal from '@/components/dashboard/final/situations/SituationsFinal'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof SituationsFinal>[0]

const obra = (id: string, titre: string, plus: Record<string, unknown> = {}) => (
  { id, titre, client: 'Cliente A', statut: 'En cours', budget: '', dateFin: '', created_at: `2026-0${id.slice(1)}-01T09:00:00Z`, ...plus })
const poste = (nom: string, quantite: number, prixUnit: number, avancement: number, unite = 'u') => ({ poste: nom, quantite, unite, prixUnit, avancement })
const situation = (id: string, obraId: string, numero: number, date: string, statut: string, plus: Record<string, unknown> = {}) => ({
  id, chantier_id: obraId, chantier: 'Nome antigo', client: 'Cliente A', numero, date, montantMarche: 1000, statut, travaux: [poste('Rubrica', 1, 100, 100)], ...plus,
})

const ouvrir = (plus: Partial<Props> = {}) => render(<SituationsFinal {...{
  artisan: { id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', language: 'pt' } as unknown as Props['artisan'],
  droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ...plus,
}} />)
const largeur = (px: number) => { Object.defineProperty(window, 'innerWidth', { value: px, configurable: true, writable: true }) }

/** « CH-001 Pintura Cliente A », puis ses situations. */
const groupes = (container: HTMLElement) => [...container.querySelectorAll('.am-g')].map((carte) => [
  [...carte.querySelectorAll('.am-gh > .ref, .am-gh .c2 > *')].map((e) => propre(e.textContent)).join(' | '),
  ...[...carte.querySelectorAll('.am-i')].map((ligne) => [...ligne.querySelectorAll('.am-in > *, .am-iv, .st')].map((e) => propre(e.textContent)).join(' | ')),
])
const detail = (container: HTMLElement) => container.querySelector<HTMLElement>('.am-det')
const titreOuvert = (container: HTMLElement) => propre(detail(container)?.querySelector('h2')?.textContent)
const infos = (container: HTMLElement) => [...container.querySelectorAll('.am-meta dd')].map((e) => propre(e.textContent))
const etapes = (container: HTMLElement) => [...container.querySelectorAll('.am-steps li')].map((li) => li.className)
const cumul = (container: HTMLElement) => propre(container.querySelector('.am-cum-t')?.textContent)
/** Lignes de postes, puis le total. */
const postes = () => lignesDuTableau().filter((ligne) => ligne.length > 0)
const total = () => propre(screen.getByRole('table').querySelector('tfoot')?.textContent)
const jauge = (container: HTMLElement) => container.querySelector<HTMLElement>('.am-cum .meter i')?.style
const choisirEtape = (nom: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nom })) })
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
const ecrire = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })

const largeurAvant = window.innerWidth
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  largeur(1366)
  etat.locale = 'pt'
  for (const ensemble of [etat.enLecture, etat.enEchec, etat.coupees]) ensemble.clear()
  etat.refresh.mockImplementation(async () => etat.tables.situations)
  etat.add.mockImplementation(async (ligne: Record<string, unknown>) => ({ ...ligne, id: 'nova' }))
  etat.update.mockResolvedValue(true)
  etat.tables = {
    chantiers: [
      obra('o1', 'Pintura · Rua de Cima'), obra('o2', 'Telhado', { client: 'Cliente B', budget: '18000' }), obra('o3', 'Muro', { statut: 'Annulé' }), obra('o4', 'Canalização'),
    ],
    situations: [
      situation('s3', 'o1', 3, '2026-12-10', 'envoyée', { travaux: [poste('Lavagem', 12.5, 10, 50, 'm²'), poste('Andaime', 1, 200, 14.226, 'forfait')] }),
      situation('s4', 'o2', 1, '2026-12-01', 'validée', { client: 'Cliente B', montantMarche: 0, travaux: [poste('Telhas', 100, 45, 100)] }),
      situation('s2', 'o1', 2, '2026-11-15', 'brouillon', { travaux: [poste('Primário', 1, 250, 100)] }),
      situation('s1', 'o1', 1, '2026-10-05', 'payée', { travaux: [poste('Reboco', 3, 100, 100)] }),
    ],
  }
})
afterEach(() => {
  largeur(largeurAvant)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ce que montre l’écran', () => {
  it('en portugais', () => {
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Autos de medição' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Faturação progressiva pelo avanço dos trabalhos')
    // Le brouillon n'est compté nulle part ici ; il l'est dans le cumul du chantier, plus bas.
    expect(indicateurs(container)).toEqual([
      'Faturado por autos 4 890,95 € 3 autos emitidos', 'Pago 300 € 6,1% do emitido', 'À espera 4 590,95 € 1 validado, 1 enviado', 'Avanço médio 32 % em 2 contratos',
    ])
    expect(groupes(container)).toEqual([
      ['CH-001 | Pintura | Cliente A', 'Auto n.º 3 | 10/12/2026 | 90,95 € | Enviado', 'Auto n.º 2 | 15/11/2026 | 250 € | Rascunho', 'Auto n.º 1 | 05/10/2026 | 300 € | Pago'],
      ['CH-002 | Telhado | Cliente B', 'Auto n.º 1 | 01/12/2026 | 4 500 € | Validado'],
    ])
    expect(titreOuvert(container)).toBe('Auto de medição n.º 3')
    expect(infos(container)).toEqual(['CH-001 · Pintura', 'Cliente A', '10/12/2026', '1 000 €'])
    expect(cumul(container)).toBe('Faturado acumulado640,95 €64,1% do contrato')
    expect(jauge(container)?.width).toBe('64.095%')
    expect(postes()).toEqual([['Lavagem', '12,50', 'm²', '10 €', '50 %', '62,50 €'], ['Andaime', '1', 'vg', '200 €', '14,23 %', '28,45 €']])
    expect(total()).toBe('Total do auto90,95 €')
    expect(container.querySelector('.am-i.on')).toHaveAttribute('aria-current', 'true')
  })

  it('en français : mêmes chiffres, étapes au féminin, aucun mot portugais', () => {
    etat.locale = 'fr'
    const { container } = ouvrir({ rubrique: 'Facturation' })
    expect(screen.getByRole('heading', { level: 1, name: 'Situations de travaux' })).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([
      'Facturé par situations 4 890,95 € 3 situations émises', "Payé 300 € 6,1% de l'émis", 'En attente 4 590,95 € 1 validée, 1 envoyée', 'Avancement moyen 32 % sur 2 contrats',
    ])
    expect(groupes(container)[0].slice(1)).toEqual(['Situation n° 3 | 10/12/2026 | 90,95 € | Envoyée', 'Situation n° 2 | 15/11/2026 | 250 € | Brouillon', 'Situation n° 1 | 05/10/2026 | 300 € | Payée'])
    expect(titreOuvert(container)).toBe('Situation de travaux n° 3')
    expect(cumul(container)).toBe('Cumul facturé640,95 €64,1% du contrat')
    expect([...container.querySelectorAll('.am-steps li')].map((li) => propre(li.textContent))).toEqual(['Brouillon', 'Envoyée', 'Validée', 'Payée'])
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').slice(0, 6).map((th) => th.textContent)).toEqual(['Poste', 'Qté', 'U', 'P.U. €', 'Av. %', 'Montant €'])
    expect(postes()[1][2]).toBe('forfait')
    expect(paroles(container).filter((texte) => /auto|obra\b|rubrica|contrato|estado|unidade|adicionar/i.test(texte))).toEqual([])
  })

  it('les mini graphiques : une barre par situation émise, une part par situation attendue, une barre par contrat', () => {
    poserLesMiniGraphiques()
    const { container } = ouvrir()
    const [facture, paye, attente, avancement] = container.querySelectorAll('.kpi')
    expect(bulles(facture).map(([, texte]) => texte)).toEqual(['CH-001 · 300 €', 'CH-002 · 4 500 €', 'CH-001 · 90,95 €'])
    fireEvent.pointerMove(paye.querySelector('.kx')!, { clientX: 5, clientY: 5 })
    expect(propre(paye.querySelector('.kx-tip')?.textContent)).toBe('1 auto pago')
    expect(bulles(attente)).toEqual([['c-y', 'CH-002 · n.º 1 · 4 500 €'], ['c-b', 'CH-001 · n.º 3 · 90,95 €']])
    expect(bulles(avancement).map(([, texte]) => texte)).toEqual(['CH-001 · 39,1%', 'CH-002 · 25%'])
  })

  it('plusieurs chantiers mesurés le même jour : ouvrir l’un ne le fait pas passer devant les autres', () => {
    etat.tables.situations = ['o1', 'o2', 'o4'].map((id, i) => situation(`j${i}`, id, 1, '2026-12-20', 'envoyée', { client: `Cliente ${i}` }))
    const { container } = ouvrir()
    const avant = groupes(container)
    fireEvent.click(screen.getAllByRole('button', { name: /^Auto n/ })[2])
    expect(infos(container)[1]).toBe('Cliente 2')
    expect(groupes(container)).toEqual(avant)
  })

  it('un prix ou une quantité au millième s’écrit en entier', () => {
    etat.tables.situations = [situation('s1', 'o1', 1, '2026-12-20', 'envoyée', { travaux: [poste('Aço', 1000, 0.125, 100, 'kg'), poste('Betão', 12.345, 80, 50, 'm³')] })]
    ouvrir()
    expect(postes().map((ligne) => [ligne[1], ligne[3], ligne[5]])).toEqual([['1 000', '0,125 €', '125 €'], ['12,345', '80 €', '493,80 €']])
  })

  it('un nom sans espace se coupe au lieu de sortir de sa carte ; un nom ordinaire reste un simple texte', () => {
    const long = 'Impermeabilizacao'.repeat(4)
    etat.tables.situations = [situation('s1', '', 1, '2026-12-20', 'envoyée', { chantier: long, client: long, travaux: [poste(long, 1, 1, 100), poste('Muro de suporte', 1, 1, 100)] })]
    const { container } = ouvrir()
    const quiSeCoupent = [...container.querySelectorAll<HTMLElement>('[style*="overflow-wrap"]')].map((e) => [e.tagName, propre(e.textContent)])
    expect(quiSeCoupent).toEqual([['SPAN', long + long], ['DD', long], ['DD', long], ['SPAN', long]])
  })

  it('le cumul s’arrête à la situation ouverte', () => {
    const { container } = ouvrir()
    fireEvent.click(screen.getByRole('button', { name: /05\/10\/2026/ }))
    expect([titreOuvert(container), cumul(container)]).toEqual(['Auto de medição n.º 1', 'Faturado acumulado300 €30% do contrato'])
  })

  it.each([[640.95, 'am-cum av-g', '100% do contrato'], [500, 'am-cum av-o', '128,2% do contrato']])(
    'contrat de %s € atteint ou dépassé : le vrai pourcentage, la barre pleine', (montantMarche, classe, part) => {
      etat.tables.situations = etat.tables.situations.map((s) => ({ ...s, montantMarche }))
      const { container } = ouvrir()
      expect(container.querySelector('.am-cum')).toHaveAttribute('class', classe)
      expect(cumul(container)).toContain(part)
      expect(jauge(container)?.width).toBe('100%')
      expect(Boolean(jauge(container)?.background)).toBe(classe.endsWith('av-o'))
    })

  it('sans contrat sur la situation, celui du chantier ; sans aucun des deux, un tiret et pas de cumul', () => {
    const { container } = ouvrir()
    fireEvent.click(screen.getByRole('button', { name: /01\/12\/2026/ }))
    expect([infos(container)[3], cumul(container)]).toEqual(['18 000 €', 'Faturado acumulado4 500 €25% do contrato'])
    etat.tables = { ...etat.tables, situations: [situation('s9', 'o4', 1, '2026-12-20', 'envoyée', { montantMarche: 0 })] }
    const autre = ouvrir().container
    expect(infos(autre)[3]).toBe('—')
    expect(autre.querySelector('.am-cum')).toBeNull()
    expect(indicateurs(autre)[3]).toBe('Avanço médio — em 0 contratos')
  })
})

describe('à l’arrivée', () => {
  it('au-dessus de 1000 px, la plus récente est ouverte ; en dessous, l’écran commence par la liste', () => {
    largeur(1000)
    const { container } = ouvrir()
    expect(detail(container)).toBeNull()
    expect(screen.getByText('Selecione um auto de medição')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /01\/12\/2026/ }))
    expect(titreOuvert(container)).toBe('Auto de medição n.º 1')
  })

  it('aucune situation : deux phrases, ni indicateurs ni zéros', () => {
    etat.locale = 'fr'
    etat.tables.situations = []
    const { container } = ouvrir()
    expect(screen.getByText('Créez votre première situation de travaux')).toBeInTheDocument()
    expect(screen.getByText('Sélectionnez une situation de travaux')).toBeInTheDocument()
    expect(container.querySelector('.kpi')).toBeNull()
  })

  it('le détail est sous la liste : la zone de l’écran défile jusqu’à lui ; à côté, rien ne bouge', async () => {
    const places = (dessous: boolean) => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('am-side')) return new DOMRect(0, dessous ? 900 : 200, 300, 400)
      return this.classList.contains('am-list') ? new DOMRect(0, 200, 300, 600) : new DOMRect(0, 70, 300, 700)
    })
    for (const [dessous, attendu] of [[true, 830], [false, 0]] as const) {
      const vue = places(dessous)
      const zone = document.createElement('div')
      zone.className = 'v5-ct'
      document.body.append(zone)
      const { container, unmount } = render(<SituationsFinal artisan={{ id: 'f', user_id: 'c' } as unknown as Props['artisan']} droits={toutOuvrir} rubrique="Rubrica" aller={vi.fn()} />, { container: zone })
      fireEvent.click(within(container).getByRole('button', { name: /01\/12\/2026/ }))
      await act(async () => { await new Promise((fini) => { requestAnimationFrame(fini) }) })
      expect(zone.scrollTop).toBe(attendu)
      unmount()
      zone.remove()
      vue.mockRestore()
    }
  })
})

describe('anciennes fiches', () => {
  it('sans liste de postes, sans client, sans date, sans numéro ni chantier lié : l’écran tient et montre des tirets', () => {
    etat.tables.situations = [
      { id: 'vieille', chantier: null, chantier_id: undefined, client: null, numero: null, date: null, montantMarche: null, travaux: null, statut: 'brouillon' },
      situation('s1', '', 1, '2026-10-05', 'inconnue', { chantier: 'Obra solta', travaux: [null, { poste: 'Sem valores' }, poste('Reboco', 1, 100, 100)] }),
    ]
    const { container } = ouvrir()
    expect(groupes(container)).toEqual([['Obra solta | Cliente A', 'Auto n.º 1 | 05/10/2026 | 100 € | inconnue'], ['— | —', 'Auto n.º — | — | 0 € | Rascunho']])
    expect(postes()[0]).toEqual(['Sem valores', '0', '', '0 €', '0 %', '0 €'])
    fireEvent.click(screen.getByRole('button', { name: /^Auto.*Rascunho$/ }))
    expect(infos(container)).toEqual(['—', '—', '—', '—'])
    expect(within(screen.getByRole('table')).getByText('Sem rubricas')).toBeInTheDocument()
  })
})

describe('changer d’étape', () => {
  it('l’étape n’avance qu’une fois enregistrée ; le message la nomme sans dire que quelque chose est parti', async () => {
    const { container } = ouvrir()
    expect(etapes(container)).toEqual(['done', 'cur s-enviado', '', ''])
    let repondre: (reussi: boolean) => void = () => {}
    etat.update.mockImplementation(() => new Promise<boolean>((fini) => { repondre = fini }))
    fireEvent.click(screen.getByRole('button', { name: 'Pago' }))
    // Un second appui pendant l'envoi est ignoré.
    fireEvent.click(screen.getByRole('button', { name: 'Validado' }))
    expect(etat.update.mock.calls).toEqual([['s3', { statut: 'payée' }]])
    expect(etapes(container)[3]).toBe('')
    await act(async () => { repondre(true) })
    expect(etapes(container)).toEqual(['done', 'done', 'done', 'done'])
    expect(groupes(container)[0][1]).toBe('Auto n.º 3 | 10/12/2026 | 90,95 € | Pago')
    expect(etat.succes.mock.calls.map(([texte]) => propre(texte))).toEqual(['Auto n.º 3: estado «Pago» guardado'])
  })

  it('en arrière aussi ; l’étape en cours ne s’enregistre pas une seconde fois', async () => {
    etat.locale = 'fr'
    const { container } = ouvrir()
    await choisirEtape('Envoyée')
    expect(etat.update).not.toHaveBeenCalled()
    await choisirEtape('Brouillon')
    expect(etapes(container)).toEqual(['cur s-rascunho', '', '', ''])
    expect(propre(etat.succes.mock.lastCall?.[0])).toBe('Situation n° 3 : étape « Brouillon » enregistrée')
  })

  it('refusée : l’étape reste, aucun succès annoncé, et on peut réessayer', async () => {
    etat.update.mockResolvedValue(false)
    const { container } = ouvrir()
    await choisirEtape('Validado')
    expect(etapes(container)[1]).toBe('cur s-enviado')
    expect(etat.succes).not.toHaveBeenCalled()
    await choisirEtape('Validado')
    expect(etat.update).toHaveBeenCalledTimes(2)
  })
})

describe('ajouter un poste', () => {
  const remplir = () => {
    ecrire('Rubrica', '  Pintura ')
    ecrire('Qtd', '0.5')
    ecrire('Unidade', 'forfait')
    ecrire('P.U. €', '120.4')
    ecrire(/^Progresso/, '90')
  }
  const saisi = () => ['Rubrica', 'Qtd', 'Unidade', 'P.U. €', /^Progresso/].map((nom) => champ(nom).value)
  const ajouter = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Adicionar' })) })

  it('part à la suite de ceux du serveur, s’affiche dans le total, et le champ est prêt pour le suivant', async () => {
    const { container } = ouvrir()
    expect([...champ('Unidade').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['u', 'm²', 'm³', 'ml', 'kg', 'h', 'vg'])
    remplir()
    expect(propre(container.querySelector('.am-sl label')?.textContent)).toBe('Progresso: 90 %')
    expect(champ(/^Progresso/).style.getPropertyValue('--p')).toBe('90%')
    const dejaLa = etat.tables.situations[0].travaux as unknown[]
    await ajouter()
    expect(etat.refresh).toHaveBeenCalledTimes(1)
    expect(etat.update).toHaveBeenCalledWith('s3', { travaux: [...dejaLa, poste('Pintura', 0.5, 120.4, 90, 'forfait')] })
    expect(postes()[2]).toEqual(['Pintura', '0,50', 'vg', '120,40 €', '90 %', '54,18 €'])
    expect(total()).toBe('Total do auto145,13 €')
    expect(etat.succes).toHaveBeenCalledWith('Rubrica adicionada')
    expect(saisi()).toEqual(['', '1', 'u', '', '100'])
    expect(champ('Rubrica')).toHaveFocus()
  })

  it('Entrée dans un champ ajoute ; la touche tenue, ou un double clic, n’envoie qu’un poste', async () => {
    let repondre: (reussi: boolean) => void = () => {}
    etat.update.mockImplementation(() => new Promise<boolean>((fini) => { repondre = fini }))
    ouvrir()
    remplir()
    await act(async () => {
      fireEvent.keyDown(champ('P.U. €'), { key: 'Enter', repeat: true })
      fireEvent.keyDown(champ('P.U. €'), { key: 'a' })
    })
    expect(etat.refresh).not.toHaveBeenCalled()
    await act(async () => { fireEvent.keyDown(champ('P.U. €'), { key: 'Enter' }) })
    await ajouter()
    await ajouter()
    expect([etat.refresh.mock.calls.length, etat.update.mock.calls.length]).toEqual([1, 1])
    await act(async () => { repondre(true) })
    expect(etat.succes).toHaveBeenCalledTimes(1)
  })

  it('un autre poste commencé pendant l’envoi reste saisi', async () => {
    let repondre: (reussi: boolean) => void = () => {}
    etat.update.mockImplementation(() => new Promise<boolean>((fini) => { repondre = fini }))
    ouvrir()
    remplir()
    await ajouter()
    ecrire('Rubrica', 'Seguinte')
    await act(async () => { repondre(true) })
    expect(etat.succes).toHaveBeenCalledWith('Rubrica adicionada')
    expect(champ('Rubrica')).toHaveValue('Seguinte')
  })

  // « 12e » : le navigateur le montre, mais rend une valeur vide ; le poste partirait à 0, sans pouvoir être corrigé.
  it.each([
    ['pt', 'Qtd', 'Verifique a quantidade'], ['pt', 'P.U. €', 'Verifique o preço unitário'],
    ['fr', 'Qté', 'Vérifiez la quantité'], ['fr', 'P.U. €', 'Vérifiez le prix unitaire'],
  ])('(%s) « %s » mal tapé : rien ne part, le champ reprend la main', async (locale, nom, message) => {
    etat.locale = locale
    ouvrir()
    ecrire(/^(Rubrica|Poste)$/, 'Pintura')
    Object.defineProperty(champ(nom), 'validity', { value: { badInput: true } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^(Adicionar|Ajouter)$/ })) })
    expect([etat.alerte.mock.calls, etat.update.mock.calls]).toEqual([[[message]], []])
    expect(champ(nom)).toHaveFocus()
  })

  it('sans désignation : le champ manquant est montré, rien ne part', async () => {
    etat.locale = 'fr'
    ouvrir()
    ecrire('Poste', '   ')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ajouter' })) })
    expect(etat.alerte).toHaveBeenCalledWith('Indiquez le poste')
    expect(champ('Poste')).toHaveFocus()
    expect(etat.refresh).not.toHaveBeenCalled()
  })

  it.each([
    ['refusé par le serveur', () => { etat.update.mockResolvedValue(false) }, []],
    ['situation illisible', () => { etat.refresh.mockResolvedValue(null) }, ['Rubrica não adicionada: não foi possível reler o auto. Tente novamente.']],
    ['situation supprimée', () => { etat.refresh.mockResolvedValue([]) }, ['Rubrica não adicionada: este auto já não existe']],
  ])('%s : aucun succès, la saisie reste, on peut réessayer', async (_cas, preparer, messages) => {
    preparer()
    ouvrir()
    remplir()
    await ajouter()
    expect(etat.erreur.mock.calls.map(([texte]) => texte)).toEqual(messages)
    expect(etat.succes).not.toHaveBeenCalled()
    expect(saisi()).toEqual(['  Pintura ', '0.5', 'forfait', '120.4', '90'])
    await ajouter()
    expect(etat.refresh).toHaveBeenCalledTimes(2)
  })

  it('la saisie commencée sur une situation ne passe pas à une autre', () => {
    ouvrir()
    remplir()
    fireEvent.click(screen.getByRole('button', { name: /01\/12\/2026/ }))
    expect(champ('Rubrica')).toHaveValue('')
  })
})

describe('nouvelle situation', () => {
  const ouvrirLaFenetre = (plus: Partial<Props> = {}) => {
    const vue = ouvrir(plus)
    fireEvent.click(screen.getByRole('button', { name: etat.locale === 'pt' ? 'Novo auto de medição' : 'Nouvelle situation de travaux' }))
    return { ...vue, fenetre: within(screen.getByRole('dialog')) }
  }
  const choisir = (id: string) => fireEvent.change(champ(/^(Obra|Chantier)/), { target: { value: id } })
  const valeurs = () => [champ(/^Client/).value, champ(/^Montant/).value]
  const valider = (nom: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nom })) })

  it('les chantiers par numéro, les annulés à part ; celui qu’on choisit apporte client et montant', () => {
    ouvrirLaFenetre()
    const liste = champ(/^Obra/)
    expect([...liste.querySelectorAll(':scope > option')].map((o) => o.textContent)).toEqual(['Selecionar uma obra...', 'CH-001 · Pintura', 'CH-002 · Telhado', 'CH-004 · Canalização'])
    expect(within(liste).getByRole('group', { name: 'Anuladas' })).toHaveTextContent('CH-003 · Muro')
    choisir('o2')
    expect(valeurs()).toEqual(['Cliente B', '18000'])
    // Un chantier sans montant vide le champ : celui du précédent serait faux.
    choisir('o1')
    expect(valeurs()).toEqual(['Cliente A', ''])
  })

  it.each([
    ['pt', 'Criar', ['Selecione uma obra.', 'Indique o cliente.', 'O montante do contrato não pode ser negativo.']],
    ['fr', 'Créer', ['Sélectionnez un chantier.', 'Indiquez le client.', 'Le montant du contrat ne peut pas être négatif.']],
  ])('en %s, « %s » est toujours cliquable : ce qui manque est dit, son champ montré, et rien ne part', async (langue, creer, phrases) => {
    etat.locale = langue
    const { fenetre } = ouvrirLaFenetre()
    const refus = async (nom: RegExp) => {
      expect(fenetre.getByRole('button', { name: creer })).toBeEnabled()
      expect(fenetre.queryByRole('alert')).toBeNull()
      await valider(creer)
      expect(champ(nom)).toHaveFocus()
      expect(champ(nom)).toHaveAttribute('aria-invalid', 'true')
      return fenetre.getByRole('alert').textContent
    }
    expect(await refus(/^(Obra|Chantier)/)).toBe(phrases[0])
    choisir('o2')
    ecrire(/^Client/, '  ')
    expect(await refus(/^Client/)).toBe(phrases[1])
    ecrire(/^Client/, 'Cliente B')
    ecrire(/^Montant/, '-5')
    expect(await refus(/^Montant/)).toBe(phrases[2])
    expect(etat.add).not.toHaveBeenCalled()
  })

  it('créée avec le numéro suivant, ouverte et vide ; la fenêtre rouvre sans l’ancienne saisie', async () => {
    etat.tables.situations = etat.tables.situations.map((s) => ({ ...s, chantier: s.chantier_id === 'o1' ? 'Pintura · Rua de Cima' : 'Telhado' }))
    const { container } = ouvrirLaFenetre()
    choisir('o1')
    ecrire(/^Cliente/, ' Cliente A ')
    ecrire(/^Montante/, '1500.5')
    await valider('Criar')
    expect(etat.add.mock.calls).toEqual([[{
      chantier_id: 'o1', chantier: 'Pintura · Rua de Cima', client: 'Cliente A', montantMarche: 1500.5, numero: 4, date: '2026-12-23', travaux: [], statut: 'brouillon',
    }]])
    expect(propre(etat.succes.mock.lastCall?.[0])).toBe('Auto de medição n.º 4 criado')
    expect(screen.queryByRole('dialog')).toBeNull()
    // Ouverte même si la liste relue ne l'a pas encore.
    expect([titreOuvert(container), etapes(container)[0], groupes(container)[0][1]]).toEqual(['Auto de medição n.º 4', 'cur s-rascunho', 'Auto n.º 4 | 23/12/2026 | 0 € | Rascunho'])
    // Un appui sur sa ligne la garde ouverte.
    fireEvent.click(screen.getByRole('button', { name: /23\/12\/2026/ }))
    expect(titreOuvert(container)).toBe('Auto de medição n.º 4')
    fireEvent.click(screen.getByRole('button', { name: 'Novo auto de medição' }))
    expect([champ(/^Obra/).value, ...valeurs()]).toEqual(['', '', ''])
  })

  it('double clic sur « Créer » : une seule situation', async () => {
    let repondre: (ligne: unknown) => void = () => {}
    etat.add.mockImplementation(() => new Promise((fini) => { repondre = fini }))
    ouvrirLaFenetre()
    choisir('o2')
    await valider('Criar')
    await act(async () => { fireEvent.submit(screen.getByRole('dialog').querySelector('form') ?? screen.getByRole('dialog')) })
    expect(etat.add).toHaveBeenCalledTimes(1)
    await act(async () => { repondre(null) })
  })

  it('liste impossible à relire : rien ne part, et la fenêtre dit que rien n’est créé', async () => {
    etat.refresh.mockResolvedValue(null)
    const { fenetre } = ouvrirLaFenetre()
    choisir('o2')
    await valider('Criar')
    expect(etat.add).not.toHaveBeenCalled()
    expect(fenetre.getByRole('alert')).toHaveTextContent('O auto de medição não foi criado. Os dados introduzidos mantêm-se.')
  })

  it('refusée, ou fermée sans créer : la saisie reste, aucun succès', async () => {
    etat.locale = 'fr'
    etat.add.mockResolvedValue(null)
    const { fenetre } = ouvrirLaFenetre()
    expect(fenetre.getByRole('heading', { name: 'Nouvelle situation de travaux' })).toBeInTheDocument()
    choisir('o2')
    ecrire(/^Client/, 'Client C')
    await valider('Créer')
    expect(etat.succes).not.toHaveBeenCalled()
    expect(fenetre.getByRole('alert')).toHaveTextContent("La situation n'a pas été créée. Votre saisie est gardée.")
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle situation de travaux' }))
    expect([champ(/^Chantier/).value, ...valeurs()]).toEqual(['o2', 'Client C', '18000'])
  })
})

describe('selon les droits du compte et pendant la lecture', () => {
  it('lecture seule : ni faux zéro, ni bouton', () => {
    etat.tables.situations = []
    const { container } = ouvrir({ droits: ferme({ modules: ['situations'] }) })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    expect(indicateurs(container).map((texte) => texte.slice(-12))).toEqual(Array.from({ length: 4 }, () => '— Sem acesso'))
    expect(container.querySelector('.am-wrap')).toBeNull()
    expect(container.querySelector('.card .vazio')).toHaveTextContent('Sem acesso')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('sans accès aux chantiers : pas de création, mais postes et étapes restent ; le nom écrit remplace le numéro', () => {
    etat.tables.chantiers = []
    const { container } = ouvrir({ droits: ferme({ ecrans: ['chantiers'], modules: ['chantiers'] }) })
    expect(screen.queryByRole('button', { name: 'Novo auto de medição' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Adicionar' })).toBeEnabled()
    expect(groupes(container)[0][0]).toBe('Nome antigo | Cliente A')
    expect(infos(container)[0]).toBe('Nome antigo')
  })

  it('liste coupée : les situations rendues se montrent, les totaux et le cumul qui seraient faux non', () => {
    etat.coupees.add('situations')
    const { container } = ouvrir()
    expect(indicateurs(container)[0]).toBe('Faturado por autos — Lista incompleta')
    expect(container.querySelectorAll('.am-i')).toHaveLength(4)
    expect(container.querySelector('.am-list > .vazio')).toHaveTextContent('Lista incompleta')
    expect(cumul(container)).toBe('Faturado acumulado—Lista incompleta')
    expect(jauge(container)).toBeUndefined()
    expect(total()).toBe('Total do auto90,95 €')
  })

  it('lecture en échec : « Não carregado », jamais une liste vide', () => {
    etat.tables.situations = []
    etat.enEchec.add('situations')
    const { container } = ouvrir()
    expect(indicateurs(container)[0]).toBe('Faturado por autos — Não carregado')
    expect(container.querySelector('.card .vazio')).toHaveTextContent('Não carregado')
    expect(screen.queryByText('Crie o seu primeiro auto de medição')).toBeNull()
  })

  it.each(['situations', 'chantiers'])('%s pas encore lus : l’écran attend, puis montre ce qu’il a au bout de huit secondes', async (table) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    etat.enLecture.add(table)
    etat.tables[table] = []
    const { container } = ouvrir()
    expect(screen.getByRole('status')).toHaveTextContent('A carregar…')
    expect(container.querySelector('.kpi')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(8100) })
    expect(indicateurs(container)[0]).toBe(table === 'situations' ? 'Faturado por autos — Não carregado' : 'Faturado por autos 4 890,95 € 3 autos emitidos')
  })
})
