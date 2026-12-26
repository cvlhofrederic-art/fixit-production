/**
 * Écran Appels d'offres et métrés du design final d'une société BTP (components/dashboard/final/concursos), monté avec ses vrais
 * calculs : seules les lectures et les écritures sont simulées. Les règles ont leurs propres tests (btp-concursos,
 * useConcursos) ; ici, ce que l'écran montre et fait dans les deux langues, selon les droits et pendant la lecture.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  locale: 'pt', lignes: [] as Record<string, unknown>[], enLecture: false, enEchec: false, coupee: false,
  refresh: vi.fn(), add: vi.fn(), update: vi.fn(), succes: vi.fn(), alerte: vi.fn(), erreur: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, warning: etat.alerte, error: etat.erreur } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  mapFromSupabase: (_table: string, ligne: unknown) => ligne,
  useBTPData: () => ({
    items: etat.lignes, loading: etat.enLecture, error: etat.enEchec ? 'Erreur de chargement' : null, coupee: etat.coupee,
    refresh: etat.refresh, add: etat.add, update: etat.update,
  }),
}))

import ConcursosFinal from '@/components/dashboard/final/concursos/ConcursosFinal'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof ConcursosFinal>[0]

const lot = (numero: string, designation: string, montantHT: number) => ({ numero, designation, montantHT })
const concurso = (id: string, titre: string, dateRemise: string, montantEstime: number, statut = 'en_cours', plus: Record<string, unknown> = {}) => ({
  id: `id-${id}`, titre, client: 'Cliente A', dateRemise, montantEstime, statut, lots: [], created_at: `2030-01-0${id.at(-1)}T09:00:00Z`, ...plus,
})
const fiche = (language: 'pt' | 'fr') => ({ id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', language }) as unknown as Props['artisan']

const ouvrir = (plus: Partial<Props> = {}) => render(<ConcursosFinal {...{ artisan: fiche('pt'), droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ...plus }} />)
const ouvrirLeMetre = (titre: string, plus: Partial<Props> = {}) => {
  const ecran = ouvrir(plus)
  fireEvent.click(screen.getByText(titre, { selector: 'td b' }))
  return ecran
}
const titreDeLEcran = () => propre(screen.getByRole('heading', { level: 1 }).textContent)
const cartes = (container: HTMLElement) => [...container.querySelectorAll('.es-bh li')].map((li) => [
  ...['b', 'small', 'strong'].map((nom) => propre(li.querySelector(nom)?.textContent)), li.querySelector<HTMLElement>('.bh-b i')?.style.width])
const anneau = (container: HTMLElement) => [propre(container.querySelector('.anel text, .anel b')?.parentElement?.textContent), ...[...container.querySelectorAll('.anel li')].map((li) => propre(li.textContent))]
const lots = () => lignesDuTableau().filter((ligne) => ligne.length === 3 && ligne.some(Boolean))
const totaux = () => [...screen.getByRole('table').querySelectorAll('tfoot tr')].map((tr) => [...tr.children].map((th) => propre(th.textContent)))
const statutChoisi = () => [...document.querySelectorAll('.co-est [aria-pressed="true"]')].map((e) => e.textContent)
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
const ecrire = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const appuyer = (nom: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nom })) })
/** « 12e » dans un champ de nombre : le navigateur le montre, mais rend une valeur vide. */
const malTape = (montant: HTMLInputElement) => { Object.defineProperty(montant, 'validity', { value: { badInput: true } }) }
/** Une écriture dont l'essai choisit le moment de la réponse. */
const enAttente = (ecriture: typeof etat.add) => {
  let repondre: (reponse: unknown) => void = () => {}
  ecriture.mockImplementation(() => new Promise((fini) => { repondre = fini }))
  return (reponse: unknown) => act(async () => { repondre(reponse) })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 4, 10, 10, 0) })
  window.history.replaceState({ page: 'dpgf' }, '')
  Object.assign(etat, { locale: 'pt', enLecture: false, enEchec: false, coupee: false })
  etat.refresh.mockImplementation(async () => etat.lignes)
  etat.add.mockImplementation(async (ligne: Record<string, unknown>) => ({ ...ligne, id: 'id-nova01' }))
  etat.update.mockResolvedValue(true)
  // Le serveur rend ici la plus ancienne d'abord : l'écran range lui-même.
  etat.lignes = [
    concurso('aaaa01', 'Pintura do lar', '2030-05-30', 1000, 'en_cours', { lots: [lot('1', 'Pintura exterior', 250), lot('2', 'Andaime', 100.5), lot('3', 'Diversos', 49.5)] }),
    concurso('aaaa02', 'Telhado da escola', '2030-05-14', 3000, 'en_cours', { client: 'Cliente B', lots: [lot('1', 'Telhas', 4500)] }),
    concurso('aaaa03', 'Muro', '2030-05-02', 2000, 'soumis'),
    concurso('aaaa04', 'Canalização', '2030-04-01', 500, 'gagné'),
    concurso('aaaa05', 'Fachada', '2030-04-02', 700, 'perdu'),
  ]
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('la liste', () => {
  it('en portugais : la plus récente d’abord, le délai grisé dès que la proposition est entregue', () => {
    const { container } = ouvrir()
    expect(titreDeLEcran()).toBe('Concursos / Mapas de quantidades')
    expect(indicateurs(container)).toEqual([
      'A preparar 2/5 1 proposta entregue', 'Montante em jogo 6 000 € a preparar e entregues', 'Taxa de sucesso 50 % 1 ganho em 2 decididos', 'Próxima entrega 14/05 daqui a 4 dias',
    ])
    expect(lignesDuTableau().filter((ligne) => ligne.length > 0)).toEqual([
      ['AO-aaaa05', 'Fachada', 'Cliente A', '02/04/2030', '700 €', 'Perdido'],
      ['AO-aaaa04', 'Canalização', 'Cliente A', '01/04/2030', '500 €', 'Ganho'],
      ['AO-aaaa03', 'Muro', 'Cliente A', '02/05/2030', '2 000 €', 'Submetido'],
      ['AO-aaaa02', 'Telhado da escola', 'Cliente B', '14/05/2030 · daqui a 4 dias', '3 000 €', 'Em curso'],
      ['AO-aaaa01', 'Pintura do lar', 'Cliente A', '30/05/2030 · daqui a 20 dias', '1 000 €', 'Em curso'],
    ])
    expect([...container.querySelectorAll('td .due b')].map((b) => b.className)).toEqual(['dz-done', 'dz-done', 'dz-done', 'dz-soon', 'dz-mid'])
    // Un seul lot peut dépasser le budget : le pourcentage le dit, la barre s'arrête à 100.
    expect(cartes(container)).toEqual([
      ['Telhado da escola', 'entrega a 14/05 · 4 500 € orçamentados', '150 %', '100%'], ['Pintura do lar', 'entrega a 30/05 · 400 € orçamentados', '40 %', '40%'],
    ])
    expect(anneau(container)).toEqual(['7 200 €valor base', 'Em curso4 000 €56 %', 'Submetido2 000 €28 %', 'Ganho500 €7 %', 'Perdido700 €10 %'])
  })

  it('en français : mêmes chiffres, aucun mot portugais', () => {
    etat.locale = 'fr'
    const { container } = ouvrir({ rubrique: 'Commercial' })
    expect(titreDeLEcran()).toBe("Appels d'offres / Métrés")
    expect(indicateurs(container)).toEqual([
      'À préparer 2/5 1 offre remise', 'Montant en jeu 6 000 € à préparer et remis', 'Taux de réussite 50 % 1 gagné sur 2 jugés', 'Prochaine remise 14/05 dans 4 jours',
    ])
    expect(lignesDuTableau().filter((ligne) => ligne.length > 0).map((ligne) => ligne.at(-1))).toEqual(['Perdu', 'Gagné', 'Soumis', 'En cours', 'En cours'])
    expect(cartes(container)[0].slice(0, 2)).toEqual(['Telhado da escola', 'remise le 14/05 · 4 500 € chiffrés'])
    expect(paroles(container).filter((texte) => /concurso|mapa|entrega|prazo|estado|valor|lote|orçament/i.test(texte))).toEqual([])
  })

  it('les mini graphiques : une pastille par appel d’offres, une barre par budget en jeu, dix jours dès aujourd’hui', () => {
    poserLesMiniGraphiques()
    const { container } = ouvrir()
    const [aPreparer, enJeu, , prochaine] = container.querySelectorAll('.kpi')
    expect(bulles(aPreparer)).toEqual([
      ['c-y', 'Telhado da escola · Em curso'], ['c-y', 'Pintura do lar · Em curso'], ['c-b', 'Muro · Submetido'], ['c-g', 'Canalização · Ganho'], ['c-r', 'Fachada · Perdido'],
    ])
    expect(bulles(enJeu).map(([, texte]) => texte)).toEqual(['Telhado da escola · 3 000 €', 'Muro · 2 000 €', 'Pintura do lar · 1 000 €'])
    const jours = bulles(prochaine)
    expect(jours).toHaveLength(10)
    expect([jours[0][1], jours[4]]).toEqual(['Sex 10/05 · nada previsto', ['c-a', 'Ter 14/05 · Telhado da escola']])
  })

  it('pluriels et singuliers, rien de jugé, rien à venir', () => {
    etat.locale = 'fr'
    etat.lignes = [concurso('a1', 'A', '2030-05-01', 10), concurso('a2', 'B', '2030-05-01', 10, 'soumis'), concurso('a3', 'C', '2030-05-01', 10, 'soumis')]
    const { container } = ouvrir()
    expect(indicateurs(container)).toEqual(['À préparer 1/3 2 offres remises', 'Montant en jeu 30 € à préparer et remis', 'Taux de réussite — rien de jugé', 'Prochaine remise —'])
    etat.lignes = [concurso('a1', 'A', '2030-05-10', 10), ...['a2', 'a3'].map((id) => concurso(id, 'B', '2030-05-01', 10, 'gagné')), concurso('a4', 'C', '', 0, 'perdu')]
    expect(indicateurs(ouvrir().container).slice(2)).toEqual(['Taux de réussite 67 % 2 gagnés sur 3 jugés', "Prochaine remise 10/05 aujourd'hui"])
  })

  it('sans budget nulle part : pas de cartes de synthèse ; sans rien en cours : une seule carte, sur toute la largeur', () => {
    etat.lignes = [concurso('a1', 'A', '2030-05-20', 0)]
    expect(ouvrir().container.querySelector('.es-bh, .es-an')).toBeNull()
    etat.lignes = [concurso('a1', 'A', '2030-05-20', 100, 'gagné')]
    const { container } = ouvrir()
    expect(container.querySelector('.es-bh')).toBeNull()
    expect(container.querySelector('.es-an')?.parentElement).toHaveAttribute('class', 'mt2')
  })

  it('aucun appel d’offres : une phrase, ni indicateurs ni zéros', () => {
    etat.lignes = []
    const { container } = ouvrir()
    expect(screen.getByText('Sem concursos')).toBeInTheDocument()
    expect(container.querySelector('.kpi, .es-an')).toBeNull()
    etat.locale = 'fr'
    ouvrir()
    expect(screen.getByText("Aucun appel d'offres")).toBeInTheDocument()
  })

  it('anciennes lignes : sans lots, sans date, sans titre, lots mal formés, statut inconnu — l’écran tient et montre des tirets', () => {
    etat.lignes = [
      { id: 'id-velha0', titre: null, client: null, dateRemise: null, montantEstime: null, statut: 'en_cours', lots: null },
      concurso('a2', 'Obra solta', '0230-05-20', 100, 'archivado', { lots: [null, { montantHT: '40,5' }] }),
      concurso('a1', 'Muro', '2030-05-01', 100, 'en_cours', { lots: 'texto' }),
    ]
    const { container } = ouvrir()
    expect(lignesDuTableau().filter((ligne) => ligne.length > 0)).toEqual([
      ['AO-id-a2', 'Obra solta', 'Cliente A', '—', '100 €', 'archivado'], ['AO-id-a1', 'Muro', 'Cliente A', '01/05/2030 · prazo ultrapassado há 9 dias', '100 €', 'Em curso'], ['AO-velha0', '—', '—', '—', '—', 'Em curso'],
    ])
    expect(cartes(container)).toContainEqual(['—', 'sem data de entrega · 0 € orçamentados', '—', '1.5%'])
    fireEvent.click(screen.getByText('Obra solta'))
    expect(lots()).toEqual([['—', '—', '40,50 €']])
    expect(statutChoisi()).toEqual([])
  })

  it('un nom sans espace se coupe au lieu d’élargir l’écran ; un nom ordinaire n’est pas touché', () => {
    const long = 'Impermeabilizacao'.repeat(3)
    etat.lignes = [concurso('a1', long, '2030-05-20', 100, 'en_cours', { client: long }), concurso('a2', 'Muro de suporte', '2030-05-20', 100)]
    const { container } = ouvrir()
    const coupes = () => [...container.querySelectorAll<HTMLElement>('[style*="overflow-wrap"]')].map((e) => [e.tagName, propre(e.textContent)])
    expect(coupes()).toEqual([['B', long], ['SPAN', long], ['B', long]])
    fireEvent.click(screen.getByText(long, { selector: 'td b' }))
    expect(coupes().map(([element]) => element)).toEqual(['H1', 'SPAN'])
  })
})

describe('ce qui n’est pas connu', () => {
  it('pendant la lecture : ni zéros ni « Sem concursos »', () => {
    etat.enLecture = true
    etat.lignes = []
    const { container } = ouvrir()
    expect(screen.getByRole('status')).toHaveTextContent('A carregar…')
    expect(container.querySelector('.kpi, table')).toBeNull()
  })

  it.each([['pt', 'Não carregado'], ['fr', 'Non chargé']])('lecture en échec (%s) : des tirets et une phrase, jamais « aucun »', (locale, phrase) => {
    Object.assign(etat, { locale, enEchec: true, lignes: [] })
    const { container } = ouvrir()
    expect(container.querySelectorAll('.kpi')).toHaveLength(4)
    expect(indicateurs(container).every((texte) => texte.endsWith(`— ${phrase}`))).toBe(true)
    expect(container.querySelector('.card .vazio')).toHaveTextContent(phrase)
    expect(container.querySelector('table')).toBeNull()
  })

  it('liste coupée par le serveur : les lignes restent, aucun total n’est affiché', () => {
    etat.coupee = true
    const { container } = ouvrir()
    expect(lignesDuTableau().filter((ligne) => ligne.length > 0)).toHaveLength(5)
    expect(indicateurs(container).every((texte) => texte.includes('— Lista incompleta'))).toBe(true)
    expect(container.querySelector('.es-bh, .es-an')).toBeNull()
  })

  it('compte sans droit de modifier : lecture seule, aucun chiffre, aucun bouton d’écriture', () => {
    const { container } = ouvrir({ droits: ferme({ modules: ['dpgf'] }) })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.querySelector('table')).toBeNull()
    expect(indicateurs(container).every((texte) => texte.endsWith('— Sem acesso'))).toBe(true)
  })
})

describe('le métré', () => {
  it('en portugais : chiffres, lots, totaux, poids et métiers', () => {
    const { container } = ouvrirLeMetre('Pintura do lar')
    expect(titreDeLEcran()).toBe('Mapa de quantidades: Pintura do lar')
    expect(container.querySelector('.sub')).toHaveTextContent('AO-aaaa01 · Cliente A · entrega 30/05/2030')
    expect(indicateurs(container)).toEqual([
      'Total orçamentado 400 € 492 € com IVA', 'Valor estimado 1 000 € 40 % já orçamentado', 'Lotes 3 133,33 € em média', 'Entrega 30/05 daqui a 20 dias',
    ])
    expect(statutChoisi()).toEqual(['em curso'])
    expect(lots()).toEqual([['1', 'Pintura exterior', '250 €'], ['2', 'Andaime', '100,50 €'], ['3', 'Diversos', '49,50 €']])
    expect(totaux()).toEqual([['TOTAL s/ IVA', '400 €'], ['TOTAL c/ IVA (IVA 23%)', '492 €']])
    expect(champ('N.º do lote').value).toBe('4')
    expect(cartes(container).map((carte) => carte.slice(0, 3))).toEqual([['Pintura exterior', 'Lote 1', '62,5%'], ['Andaime', 'Lote 2', '25,1%'], ['Diversos', 'Lote 3', '12,4%']])
    expect(anneau(container)).toEqual(['400 €sem IVA', 'Pintura e casas de banho250 €63 %', 'Alvenaria e fachadas100,50 €25 %', 'Outros trabalhos49,50 €12 %'])
  })

  it('en français, la taxe reste celle du pays de la société', () => {
    etat.locale = 'fr'
    const { container, unmount } = ouvrirLeMetre('Pintura do lar')
    expect(titreDeLEcran()).toBe('Métré : Pintura do lar')
    expect(container.querySelector('.sub')).toHaveTextContent('AO-aaaa01 · Cliente A · remise le 30/05/2030')
    expect(totaux()).toEqual([['TOTAL HT', '400 €'], ['TOTAL TTC (IVA 23 %)', '492 €']])
    expect(paroles(container).filter((texte) => /concurso|mapa|entrega|prazo|estado|estimado|lotes?\b|em média/i.test(texte))).toEqual([])
    unmount()
    const enFrance = ouvrirLeMetre('Pintura do lar', { artisan: fiche('fr') })
    expect(totaux()[1]).toEqual(['TOTAL TTC (TVA 20 %)', '480 €'])
    enFrance.unmount()
    etat.locale = 'pt'
    ouvrirLeMetre('Pintura do lar', { artisan: fiche('fr') })
    expect(totaux()[1]).toEqual(['TOTAL c/ IVA (TVA 20%)', '480 €'])
  })

  it('un seul lot, ou aucun : pas de cartes ; sans budget, un tiret et pas de pourcentage', () => {
    const { container, unmount } = ouvrirLeMetre('Telhado da escola')
    expect(container.querySelector('.es-bh, .es-an')).toBeNull()
    unmount()
    etat.lignes = [concurso('a1', 'Novo', '', 0, 'soumis')]
    const vide = ouvrirLeMetre('Novo').container
    expect(indicateurs(vide)).toEqual(['Total orçamentado 0 € 0 € com IVA', 'Valor estimado —', 'Lotes 0 ainda sem lotes', 'Entrega —'])
    expect(screen.getByText('Ainda sem lotes', { selector: '.vazio' })).toBeInTheDocument()
    expect(champ('N.º do lote').value).toBe('1')
  })

  it('un numéro de lot à rallonge prend sa place au téléphone ; un numéro ordinaire garde celle de la feuille', () => {
    etat.lignes = [concurso('a1', 'A', '', 0, 'en_cours', { lots: [lot('12', 'Muro', 1), lot('2.1.10', 'Laje', 1)] })]
    const { container } = ouvrirLeMetre('A')
    expect([...container.querySelectorAll<HTMLElement>('.co-tbl tbody tr:not(.co-add)')].map((tr) => tr.style.gridTemplateColumns !== '')).toEqual([false, true])
  })

  it('soumis, ou date passée : le statut à la place d’un délai', () => {
    const { container, unmount } = ouvrirLeMetre('Muro')
    expect(indicateurs(container)[3]).toBe('Entrega 02/05 Submetido')
    unmount()
    etat.lignes = [concurso('a1', 'Atrasado', '2030-05-01', 10)]
    expect(indicateurs(ouvrirLeMetre('Atrasado').container)[3]).toBe('Entrega 01/05 Em curso')
  })

  it('l’électricité et les autres travaux ne partagent pas la même couleur', () => {
    const couleurs = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.anel li i')].map((i) => i.getAttribute('style'))
    etat.lignes = [concurso('a1', 'A', '', 0, 'en_cours', { lots: [lot('1', 'Diversos', 10), lot('2', 'Eletricidade', 5), lot('3', 'Muro', 1)] })]
    const [autres, electricite] = couleurs(ouvrirLeMetre('A').container)
    expect(autres).not.toBe(electricite)
  })

  it('exporte ce métré, dans la langue de l’écran', async () => {
    const adresses = { createObjectURL: vi.fn((_blob: Blob) => 'blob:essai'), revokeObjectURL: vi.fn() }
    vi.stubGlobal('URL', Object.assign(URL, adresses))
    const noms: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { noms.push(this.download) })
    ouvrirLeMetre('Pintura do lar')
    await appuyer('Exportar')
    expect(noms).toEqual(['Mapa_de_quantidades_Pintura_do_lar.txt'])
    expect(adresses.createObjectURL.mock.calls[0][0].type).toBe('text/plain')
  })
})

describe('aller et revenir', () => {
  it.each(['Voltar', 'fil', 'téléphone'])('revient à la liste par %s, sur la même ligne et à la même hauteur', async (chemin) => {
    const zone = document.createElement('div')
    zone.className = 'v5-ct'
    document.body.append(zone)
    const aller = vi.fn()
    render(<ConcursosFinal artisan={fiche('pt')} droits={toutOuvrir} rubrique="Rubrica" aller={aller} />, { container: zone })
    zone.scrollTop = 300
    fireEvent.click(within(zone).getByText('Muro'))
    expect([zone.scrollTop, titreDeLEcran()]).toEqual([0, 'Mapa de quantidades: Muro'])
    expect(screen.getByRole('button', { name: 'Voltar' })).toHaveFocus()
    if (chemin === 'téléphone') act(() => { window.history.back() })
    else fireEvent.click(chemin === 'fil' ? screen.getByRole('link', { name: 'Concursos / Mapas de quantidades' }) : screen.getByRole('button', { name: chemin }))
    await waitFor(() => { expect(titreDeLEcran()).toBe('Concursos / Mapas de quantidades') })
    expect(zone.scrollTop).toBe(300)
    expect(screen.getByText('Muro').closest('tr')).toHaveFocus()
    expect(aller).not.toHaveBeenCalled()
    zone.remove()
  })

  it('au clavier : Entrée sur une ligne l’ouvre', () => {
    ouvrir()
    fireEvent.keyDown(screen.getByText('Muro').closest('tr')!, { key: 'Enter' })
    expect(titreDeLEcran()).toBe('Mapa de quantidades: Muro')
  })
})

describe('changer de statut', () => {
  it('le statut ne change à l’écran qu’une fois enregistré ; un second appui pendant l’envoi est ignoré', async () => {
    const repondre = enAttente(etat.update)
    ouvrirLeMetre('Pintura do lar')
    await appuyer('ganho')
    await appuyer('perdido')
    expect(etat.update.mock.calls).toEqual([['id-aaaa01', { statut: 'gagné' }]])
    expect(statutChoisi()).toEqual(['em curso'])
    await repondre(true)
    expect(statutChoisi()).toEqual(['ganho'])
    // Une étiquette : rien ne dit que le maître d'ouvrage a été prévenu.
    expect(etat.succes.mock.calls).toEqual([['AO-aaaa01: estado «ganho» guardado']])
  })

  it('le statut déjà choisi ne s’enregistre pas ; un refus laisse l’ancien, sans succès, et on peut réessayer', async () => {
    etat.locale = 'fr'
    ouvrirLeMetre('Pintura do lar')
    await appuyer('en cours')
    expect(etat.update).not.toHaveBeenCalled()
    etat.update.mockResolvedValueOnce(false)
    await appuyer('soumis')
    expect([statutChoisi(), etat.succes.mock.calls]).toEqual([['en cours'], []])
    await appuyer('soumis')
    expect(etat.succes.mock.lastCall).toEqual(['AO-aaaa01 : statut « soumis » enregistré'])
  })

  it('la réponse arrivée quand un autre appel d’offres est ouvert ne le touche pas', async () => {
    const repondre = enAttente(etat.update)
    ouvrirLeMetre('Pintura do lar')
    await appuyer('perdido')
    await appuyer('Voltar')
    fireEvent.click(screen.getByText('Telhado da escola', { selector: 'td b' }))
    await repondre(true)
    expect([titreDeLEcran(), statutChoisi()]).toEqual(['Mapa de quantidades: Telhado da escola', ['em curso']])
  })
})

describe('ajouter un lot', () => {
  const saisi = () => ['N.º do lote', 'Designação', 'Montante s/ IVA'].map((nom) => champ(nom).value)
  const dejaLa = () => etat.lignes[0].lots as unknown[]

  it('part à la suite de ceux du serveur, s’affiche dans le total, et le champ est prêt pour le suivant', async () => {
    ouvrirLeMetre('Pintura do lar')
    ecrire('Designação', '  Caleiras ')
    ecrire('Montante s/ IVA', '100.25')
    await appuyer('Adicionar lote')
    expect(etat.update).toHaveBeenCalledWith('id-aaaa01', { lots: [...dejaLa(), lot('4', 'Caleiras', 100.25)] })
    expect(lots()[3]).toEqual(['4', 'Caleiras', '100,25 €'])
    expect(totaux()[0][1]).toBe('500,25 €')
    expect(etat.succes).toHaveBeenCalledWith('Lote 4 adicionado')
    expect(saisi()).toEqual(['5', '', ''])
    expect(champ('Designação')).toHaveFocus()
  })

  it('un lot ajouté entre-temps par un collègue reste, et garde son numéro', async () => {
    ouvrirLeMetre('Pintura do lar')
    const collegue = lot('4', 'Do colega', 10)
    etat.refresh.mockImplementation(async () => etat.lignes.map((ligne) => ({ ...ligne, lots: [...(ligne.lots as unknown[]), collegue] })))
    ecrire('Designação', 'Meu')
    await appuyer('Adicionar lote')
    expect(etat.update).toHaveBeenCalledWith('id-aaaa01', { lots: [...dejaLa(), collegue, lot('5', 'Meu', 0)] })
    expect(etat.succes).toHaveBeenCalledWith('Lote 5 adicionado')
  })

  it('un numéro choisi est gardé tel quel, même vide', async () => {
    etat.locale = 'fr'
    ouvrirLeMetre('Telhado da escola')
    ecrire('Désignation', 'Bardage')
    ecrire('N° du lot', ' 2.A ')
    await appuyer('Ajouter un lot')
    expect(etat.update.mock.lastCall?.[1].lots.at(-1)).toEqual(lot('2.A', 'Bardage', 0))
    ecrire('Désignation', 'Zinc')
    ecrire('N° du lot', '')
    await appuyer('Ajouter un lot')
    expect(etat.update.mock.lastCall?.[1].lots.at(-1)).toEqual(lot('', 'Zinc', 0))
    expect(etat.succes.mock.calls).toEqual([['Lot 2.A ajouté'], ['Lot ajouté']])
  })

  it('Entrée ajoute ; la touche tenue ou un double clic n’envoie qu’un lot', async () => {
    const repondre = enAttente(etat.update)
    ouvrirLeMetre('Pintura do lar')
    ecrire('Designação', 'Caleiras')
    await act(async () => {
      fireEvent.keyDown(champ('Designação'), { key: 'Enter', repeat: true })
      fireEvent.keyDown(champ('Designação'), { key: 'a' })
    })
    expect(etat.refresh).not.toHaveBeenCalled()
    await act(async () => { fireEvent.keyDown(champ('Montante s/ IVA'), { key: 'Enter' }) })
    await appuyer('Adicionar lote')
    await appuyer('Adicionar lote')
    expect(etat.update).toHaveBeenCalledTimes(1)
    // Le lot suivant, commencé pendant l'envoi, n'est pas effacé.
    ecrire('Designação', 'Seguinte')
    await repondre(true)
    expect(saisi()[1]).toBe('Seguinte')
  })

  it.each([
    ['pt', '   ', '5', 'Indique a designação do lote', 1], ['pt', 'Muro', '-5', 'O montante não pode ser negativo', 2],
    ['fr', '', '5', 'Indiquez la désignation du lot', 1], ['fr', 'Muro', '-5', 'Le montant ne peut pas être négatif', 2],
  ] as const)('(%s) désignation « %s », montant %s : rien ne part, et le champ à corriger est montré', async (locale, designation, montant, message, rang) => {
    etat.locale = locale
    const { container } = ouvrirLeMetre('Pintura do lar')
    const champs = () => [...container.querySelectorAll<HTMLInputElement>('.co-add input')]
    fireEvent.change(champs()[1], { target: { value: designation } })
    fireEvent.change(champs()[2], { target: { value: montant } })
    await appuyer(/Adicionar lote|Ajouter un lot/)
    expect(etat.alerte.mock.calls).toEqual([[message]])
    expect(etat.refresh).not.toHaveBeenCalled()
    expect(champs()[rang]).toHaveFocus()
  })

  it.each([['pt', 'Verifique o montante'], ['fr', 'Vérifiez le montant']])('(%s) montant mal tapé, que le navigateur rend vide : rien ne part à 0 €', async (locale, message) => {
    etat.locale = locale
    ouvrirLeMetre('Pintura do lar')
    ecrire(/^D[eé]signa/, 'Caleiras')
    malTape(champ(/^Montant/))
    await appuyer(/Adicionar lote|Ajouter un lot/)
    expect([etat.alerte.mock.calls, etat.refresh.mock.calls]).toEqual([[[message]], []])
    expect(champ(/^Montant/)).toHaveFocus()
  })

  it('refusé, non relu ou disparu : la saisie reste, la raison est dite, aucun succès', async () => {
    ouvrirLeMetre('Pintura do lar')
    ecrire('Designação', 'Caleiras')
    etat.update.mockResolvedValueOnce(false)
    await appuyer('Adicionar lote')
    etat.refresh.mockResolvedValueOnce(null)
    await appuyer('Adicionar lote')
    etat.refresh.mockResolvedValueOnce([])
    await appuyer('Adicionar lote')
    expect(etat.update).toHaveBeenCalledTimes(1)
    expect(etat.erreur.mock.calls).toEqual([
      ['Lote não adicionado: não foi possível reler o concurso. Tente novamente.'], ['Lote não adicionado: este concurso já não está na lista'],
    ])
    expect(etat.succes).not.toHaveBeenCalled()
    expect(saisi()[1]).toBe('Caleiras')
    expect(lots()).toHaveLength(3)
  })
})

describe('créer un appel d’offres', () => {
  const fenetre = () => screen.queryByRole('dialog')
  const saisi = () => [...(fenetre()?.querySelectorAll('input') ?? [])].map(({ value }) => value)

  it('part une seule fois, puis ouvre son métré vide ; la fenêtre suivante est vide', async () => {
    const repondre = enAttente(etat.add)
    ouvrir()
    await appuyer('Novo concurso')
    // Trois semaines, d'habitude, pour préparer une proposition.
    expect(saisi()).toEqual(['', '', '2030-05-31', ''])
    ecrire(/^Título/, ' Escola ')
    ecrire(/^Cliente/, ' Cliente C ')
    ecrire(/^Montante estimado/, '1250.5')
    await appuyer('Criar')
    fireEvent.submit(fenetre()!)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(fenetre()).not.toBeNull()
    expect(etat.add.mock.calls).toEqual([[{ titre: 'Escola', client: 'Cliente C', dateRemise: '2030-05-31', montantEstime: 1250.5, statut: 'en_cours', lots: [] }]])
    await repondre({ ...etat.add.mock.calls[0][0], id: 'id-nova01' })
    expect([fenetre(), titreDeLEcran()]).toEqual([null, 'Mapa de quantidades: Escola'])
    expect(etat.succes).toHaveBeenCalledWith('Concurso AO-nova01 criado')
    expect(screen.getByRole('button', { name: 'Voltar' })).toHaveFocus()
    await appuyer('Voltar')
    await appuyer('Novo concurso')
    expect(saisi()).toEqual(['', '', '2030-05-31', ''])
  })

  it.each([
    ['pt', /^Título/, '  ', 'Indique o título.'], ['fr', /^Titre/, '', 'Indiquez le titre.'],
    ['pt', /^Data de entrega/, '0230-05-20', 'Verifique a data de entrega.'], ['fr', /^Date de remise/, '2130-05-20', 'Vérifiez la date de remise.'],
    ['pt', /^Montante/, '-1', 'O montante não pode ser negativo.'], ['fr', /^Montant/, '-1', 'Le montant ne peut pas être négatif.'],
  ])('(%s) %s à « %s » : rien ne part, le champ est signalé', async (locale, nom, valeur, message) => {
    etat.locale = locale
    ouvrir()
    await appuyer(/^(Novo concurso|Nouvel appel)/)
    ecrire(/^(Título|Titre)/, 'Escola')
    ecrire(nom, valeur)
    await appuyer(/^(Criar|Créer)$/)
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(champ(nom)).toHaveAttribute('aria-invalid', 'true')
    expect(etat.add).not.toHaveBeenCalled()
  })

  it.each([['pt', 'Verifique o montante estimado.'], ['fr', 'Vérifiez le montant estimé.']])('(%s) montant mal tapé : rien ne part, le champ est signalé', async (locale, message) => {
    etat.locale = locale
    ouvrir()
    await appuyer(/^(Novo concurso|Nouvel appel)/)
    ecrire(/^(Título|Titre)/, 'Escola')
    malTape(champ(/^Montant/))
    await appuyer(/^(Criar|Créer)$/)
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(champ(/^Montant/)).toHaveAttribute('aria-invalid', 'true')
    expect(etat.add).not.toHaveBeenCalled()
  })

  it('le titre suffit ; refusée, la fenêtre reste avec sa saisie et le dit', async () => {
    etat.locale = 'fr'
    etat.add.mockResolvedValue(null)
    ouvrir()
    await appuyer("Nouvel appel d'offres")
    ecrire(/^Titre/, 'École')
    ecrire(/^Date de remise/, '')
    await appuyer('Créer')
    expect(etat.add).toHaveBeenCalledWith({ titre: 'École', client: '', dateRemise: '', montantEstime: 0, statut: 'en_cours', lots: [] })
    expect(screen.getByText("L'appel d'offres n'a pas été créé. Votre saisie est gardée.")).toBeInTheDocument()
    expect(saisi()[0]).toBe('École')
    expect(etat.succes).not.toHaveBeenCalled()
  })

  it('fermée sans créer, elle garde le brouillon', async () => {
    ouvrir()
    await appuyer('Novo concurso')
    ecrire(/^Título/, 'Escola')
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => { expect(fenetre()).toBeNull() })
    await appuyer('Novo concurso')
    expect(saisi()[0]).toBe('Escola')
  })
})
