// Dictionnaire des matériaux du design final : contenu, fiches, retours, langues, société d'un autre pays et conversation
// avec l'IA. La logique partagée avec l'écran actuel a ses propres essais (dictionnaire-materiaux-*.test.tsx).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { rechercher, type Dictionnaire } from '@/lib/dictionnaire-materiaux'
import { DICTIONNAIRE_PT } from '@/lib/dictionnaire-materiaux/donnees/pt'
import { DICO_ESSAI, DICO_ESSAI_FR } from '../dictionnaire-materiaux/dictionnaire-essai'

const h = vi.hoisted(() => ({
  langue: 'pt', dico: null as unknown, forcerLePays: false, appel: vi.fn(), copier: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => h.langue }))
vi.mock('@/lib/fetch-authentifie', () => ({ fetchAuthentifie: h.appel }))
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: vi.fn(async () => ({ dataUrl: PHOTO, redimensionnee: true })) }))
vi.mock('sonner', () => ({ toast: h.toast }))
vi.mock('@/lib/dictionnaire-materiaux', async (orig) => {
  const vrai = await orig<typeof import('@/lib/dictionnaire-materiaux')>()
  return { ...vrai, dictionnairePour: () => h.dico, paysDuDictionnaire: (langue: string, pays?: 'PT' | 'FR') => (h.forcerLePays ? pays : vrai.paysDuDictionnaire(langue, pays)) }
})

const { default: DicionarioFinal } = await import('@/components/dashboard/final/dicionario/DicionarioFinal')
const { bilanDuDictionnaire, teintesDe } = await import('@/components/dashboard/final/dicionario/bilan')
const { apparenceDeLaFamille, apparenceDuDomaine } = await import('@/components/dashboard/final/dicionario/apparences')
const { EXEMPLES } = await import('@/components/dashboard/final/dicionario/textes')

const PHOTO = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(32).fill(3)]).toString('base64')}`
const VIDE = { resume: '', situations: [], etapes: [], conseils: [], attention: [], questions: [], horsCatalogue: [] }
const repondre = (corps: object, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
const corpsEnvoye = (n: number) => JSON.parse(String((h.appel.mock.calls[n][1] as RequestInit).body)) as { description: string; photos: string[]; historique: unknown[] }

const bouton = (name: string | RegExp) => screen.getByRole('button', { name })
const champ = () => screen.getByRole('searchbox')
const chercher = (texte: string) => fireEvent.change(champ(), { target: { value: texte } })
const texteDe = (element: Element | null) => (element?.textContent ?? '').replace(/\s/g, ' ')
const cartes = (racine: HTMLElement) => Array.from(racine.querySelectorAll('.kpi'), texteDe)
const situation = (racine: ParentNode, id: string) => racine.querySelector<HTMLElement>(`[data-fiche="situation:${id}"]`)!
const titreDeLaFiche = () => document.querySelector('.dm-cab h2')?.textContent
const reculer = () => act(async () => {
  const arrive = new Promise((fini) => window.addEventListener('popstate', fini, { once: true }))
  window.history.back()
  await arrive
})

/** Place d'un élément dans la fenêtre : jsdom n'en calcule aucune. */
const placer = (element: Element, haut: () => number) => {
  element.getBoundingClientRect = () => new DOMRect(0, haut(), 100, 40)
}

function montrer(langueDeLaFiche: 'pt' | 'fr' = 'pt') {
  const { container } = render(
    <main className="v5-ct"><DicionarioFinal artisan={{ id: 'a1', language: langueDeLaFiche } as never} droits={{} as never} rubrique="Obras" aller={vi.fn()} /></main>,
  )
  return container
}

/** `n` situations et `n` matériaux au même mot, dans le premier domaine et la première famille. */
function dicoLong(n: number): Dictionnaire {
  const [s, m] = [DICO_ESSAI.situations[0], DICO_ESSAI.materiaux[0]]
  return {
    ...DICO_ESSAI,
    situations: Array.from({ length: n }, (_, i) => ({ ...s, id: `s${i}`, titre: `Zorba ${i}`, etapes: [{ titre: 'Etapa', materiaux: [{ id: 'm0' }] }] })),
    materiaux: Array.from({ length: n }, (_, i) => ({ ...m, id: `m${i}`, nom: `Zorba material ${i}` })),
  }
}

beforeEach(() => {
  Object.assign(h, { langue: 'pt', dico: DICO_ESSAI, forcerLePays: false })
  h.appel.mockReset().mockImplementation(async () => repondre({ analyse: { ...VIDE, resume: 'Resumo.' } }))
  h.copier.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: h.copier } })
  Object.values(h.toast).forEach((f) => f.mockClear())
  window.history.replaceState({ ecran: 'dicionario' }, '')
})

// Une fiche fermée quitte son entrée d'historique un instant plus tard : ce retour ne doit pas tomber dans l'essai suivant.
afterEach(async () => {
  cleanup()
  await new Promise((fini) => { setTimeout(fini, 20) })
})

describe('Dictionnaire final : calculs', () => {
  it('compte ce que contient le dictionnaire ; un domaine ou une famille vides ne comptent pas', () => {
    const bilan = bilanDuDictionnaire({ ...DICO_ESSAI, domaines: [...DICO_ESSAI.domaines, { id: 'vazio', nom: 'Vazio', icone: '' }] })
    expect([bilan.situations, bilan.materiaux, bilan.familles.length]).toEqual([3, 8, 3])
    expect(bilan.domaines.map(({ id, situations }) => [id, situations.length])).toEqual([['fachadas', 2], ['casas-de-banho-cozinhas', 1]])
  })

  it('polyvalent : au moins trois situations, un matériau cité deux fois dans la même ne compte qu’une fois', () => {
    const avec = (id: string, fois: number[]) => fois.map((n, i) => ({
      ...DICO_ESSAI.situations[0], id: `${id}${i}`, etapes: [{ titre: 'A', materiaux: Array.from({ length: n }, () => ({ id })) }],
    }))
    const bilan = bilanDuDictionnaire({
      ...DICO_ESSAI, situations: [...avec('argamassa-reparacao', [1, 1, 1]), ...avec('hidrofugante-fachada', [2, 1]), ...avec('espatula-pintor', [1, 1, 1, 1])],
    })
    expect(bilan.polyvalents).toBe(2)
    // L'outil compte parmi les polyvalents, mais les barres ne montrent que des matériaux.
    expect(bilan.plusUtilises.map(({ materiau, situations }) => [materiau.id, situations])).toEqual([['argamassa-reparacao', 3], ['hidrofugante-fachada', 2]])
  })

  it('les points d’une situation : une couleur par famille employée, sans matériau inconnu', () => {
    const parId = new Map(DICO_ESSAI.materiaux.map((m) => [m.id, m]))
    expect(teintesDe(DICO_ESSAI.situations[0], parId)).toEqual(['g', 'y', 'm'])
    parId.delete('argamassa-reparacao')
    parId.delete('hidrofugante-fachada')
    expect(teintesDe(DICO_ESSAI.situations[0], parId)).toEqual(['y', 'm'])
  })

  it('dictionnaire réel : chaque domaine et chaque famille a son icône ; chaque mot à essayer trouve des situations et des matériaux', () => {
    const inconnu = apparenceDuDomaine('domaine-inconnu').icone
    expect(DICTIONNAIRE_PT.domaines.filter(({ id }) => apparenceDuDomaine(id).icone === inconnu)).toEqual([])
    expect(DICTIONNAIRE_PT.familles.filter(({ id }) => apparenceDeLaFamille(id).icone === inconnu)).toEqual([])
    for (const { pt } of EXEMPLES) {
      const { situations, materiaux } = rechercher(DICTIONNAIRE_PT, pt)
      expect([pt, situations.length > 0, materiaux.length > 0]).toEqual([pt, true, true])
    }
  })
})

describe('Dictionnaire final : parcourir et chercher', () => {
  it('indicateurs calculés, date de vérification et enseignes du dictionnaire', () => {
    const racine = montrer()
    expect(cartes(racine)).toEqual([
      'Situações3em 2 tipos de obra', 'Materiais8em 3 famílias', 'Mais polivalentes0servem em 3 situações ou mais', 'Verificado nas lojas14/11Leroy Merlin, Maxmat',
    ])
    expect(racine.querySelector('.dm-disp')).toHaveTextContent('Disponibilidade nas lojas verificada em 14/11/2026')
    expect(screen.getByRole('heading', { level: 1, name: 'Dicionário de materiais' })).toBeInTheDocument()
  })

  it('un groupe montre trois situations et cinq matériaux, puis tout, puis de nouveau les premiers', () => {
    h.dico = dicoLong(13)
    const racine = montrer()
    const [listeS, listeM] = [racine.querySelector('.dm-l')!, () => racine.querySelectorAll('[data-fiche^="materiau:"]')]
    expect([listeS.querySelectorAll('[data-fiche]').length, listeM().length]).toEqual([3, 5])
    fireEvent.click(bouton('Ver as 13 situações'))
    fireEvent.click(bouton('Ver os 13 materiais'))
    expect([listeS.querySelectorAll('[data-fiche]').length, listeM().length]).toEqual([13, 13])
    expect(screen.getByRole('heading', { level: 4, name: 'Silicone sanitário' })).toHaveAttribute('title', DICO_ESSAI.familles[0].sousFamilles[0].description)
    fireEvent.click(within(listeS as HTMLElement).getByRole('button', { name: 'Ver menos' }))
    expect(listeS.querySelectorAll('[data-fiche]')).toHaveLength(3)
  })

  it('trois situations ou cinq matériaux : rien à déplier', () => {
    h.dico = { ...dicoLong(5), situations: dicoLong(3).situations }
    const racine = montrer()
    expect(racine.querySelectorAll('[aria-expanded]')).toHaveLength(0)
  })

  it('« Ver os 13 materiais » reste le même bouton, et garde sa place à l’écran quand la liste se replie', () => {
    h.dico = dicoLong(13)
    const racine = montrer()
    const zone = racine.querySelector('.v5-ct')!
    const suite = bouton('Ver os 13 materiais')
    placer(suite, () => racine.querySelectorAll('[data-fiche^="materiau:"]').length * 50 - zone.scrollTop)
    suite.focus()
    zone.scrollTop = 100
    fireEvent.click(suite)
    expect([suite.textContent, suite.isConnected, zone.scrollTop]).toEqual(['Ver menos', true, 100])
    expect(suite).toHaveFocus()
    zone.scrollTop = 500
    fireEvent.click(suite)
    // Huit matériaux de moins au-dessus de lui.
    expect(zone.scrollTop).toBe(100)
  })

  it('une recherche dit le vrai nombre, montre 12 situations et 24 matériaux, et le reste à la demande', () => {
    h.dico = dicoLong(30)
    const racine = montrer()
    chercher('zorba')
    expect(Array.from(racine.querySelectorAll('.kcount'), texteDe)).toEqual(['30', '30'])
    const nombres = () => ['situation', 'materiau'].map((type) => racine.querySelectorAll(`[data-fiche^="${type}:"]`).length)
    expect(nombres()).toEqual([12, 24])
    fireEvent.click(bouton('Ver as 30 situações'))
    fireEvent.click(bouton('Ver os 30 materiais'))
    expect(nombres()).toEqual([30, 30])
    expect(racine.querySelector('.kpi')).toBeNull()
  })

  it('rien trouvé : le dit dans les deux listes et à voix haute, et propose l’IA ; la croix efface et rend le curseur', () => {
    const racine = montrer()
    chercher('xyzxyz')
    expect(Array.from(racine.querySelectorAll('.vazio'), texteDe)).toEqual([
      'Nenhuma situação encontrada. Experimente outra palavra, ou descreva a situação à IA.', 'Nenhum material encontrado.',
    ])
    expect(racine.querySelector('.view > output')).toHaveTextContent('Nada encontrado para «xyzxyz».')
    fireEvent.click(bouton(/Limpar|Apagar/))
    expect(champ()).toHaveValue('')
    expect(champ()).toHaveFocus()
    expect(cartes(racine)).toHaveLength(4)
  })

  it('un mot d’exemple remplit la recherche et reste marqué, accents et casse à part', () => {
    const racine = montrer()
    fireEvent.click(bouton('Fissuras'))
    expect(champ()).toHaveValue('Fissuras')
    chercher('fissuras ')
    expect(racine.querySelector('.dm-fq .on')).toHaveTextContent('Fissuras')
    expect(situation(racine, 'fissuras-fachada')).toHaveTextContent('Fissuras superficiais do reboco')
  })
})

describe('Dictionnaire final : fiches', () => {
  it('situation : résumé, étapes, optionnel, précautions, et les liens des seuls magasins où le matériau a été trouvé', () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    expect(titreDeLaFiche()).toBe('Infiltração em fachada')
    expect(texteDe(racine.querySelector('.dm-cab'))).toContain('4 materiais · 3 etapas · 1 opcional')
    expect(screen.getByText('A água da chuva atravessa a fachada por fissuras ou por reboco poroso.')).toBeInTheDocument()
    expect(Array.from(racine.querySelectorAll('.dm-ol strong'), texteDe)).toEqual(['Reparação', 'Proteção', 'Ferramentas'])
    expect(racine.querySelector('.dm-at')).toHaveTextContent('Uma fissura larga ou que volta a abrir pode ser estrutural.')
    const liens = Array.from(racine.querySelectorAll<HTMLAnchorElement>('.dm-lojas a'))
    expect(liens.map((a) => a.getAttribute('aria-label')!.split(', ')[1] + ':' + a.textContent)).toEqual([
      'Argamassa de reparação:Leroy Merlin', 'Argamassa de reparação:Maxmat', 'Mástique de poliuretano para fachadas:Maxmat',
      'Hidrofugante incolor para fachadas:Leroy Merlin', 'Espátula de pintor:Leroy Merlin', 'Espátula de pintor:Maxmat',
    ])
    expect(liens[1].href).toContain(encodeURIComponent('massa de reparação'))
    expect(liens.every((a) => a.target === '_blank' && a.rel === 'noopener noreferrer')).toBe(true)
    expect(screen.getByText(/Confirme o stock/)).toBeInTheDocument()
  })

  it('les points à vérifier se cochent ; tous cochés, l’écran le dit ; ils restent en revenant d’un matériau et s’effacent en quittant la fiche', () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    const points = () => Array.from(racine.querySelectorAll('.dm-v'), (b) => b.getAttribute('aria-pressed'))
    fireEvent.click(bouton('Largura das fissuras.'))
    expect([points(), racine.querySelector('.dm-n')?.textContent]).toEqual([['true', 'false'], '1/2'])
    expect(h.toast.success).not.toHaveBeenCalled()
    fireEvent.click(racine.querySelector('.dm-mt')!)
    expect(titreDeLaFiche()).toBe('Argamassa de reparação')
    fireEvent.click(bouton('Voltar'))
    expect(points()).toEqual(['true', 'false'])
    fireEvent.click(bouton('Estado dos remates das janelas.'))
    expect(h.toast.success).toHaveBeenCalledWith('Tudo verificado no local')
    fireEvent.click(bouton('Largura das fissuras.'))
    expect(points()).toEqual(['false', 'true'])
    fireEvent.click(bouton('Voltar'))
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    expect(points()).toEqual(['false', 'false'])
  })

  it('la même situation rouverte depuis un de ses matériaux garde ses coches jusqu’au bout', () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    fireEvent.click(bouton('Largura das fissuras.'))
    fireEvent.click(racine.querySelector('.dm-mt')!)
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    fireEvent.click(bouton('Voltar'))
    fireEvent.click(bouton('Voltar'))
    expect(bouton('Largura das fissuras.')).toHaveAttribute('aria-pressed', 'true')
  })

  it('situation sans point à vérifier ni précaution : ces blocs ne s’affichent pas', () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'fissuras-fachada'))
    expect(racine.querySelector('.dm-pr, .dm-cl, .dm-at')).toBeNull()
  })

  it('copie la liste des étapes ; un refus du navigateur est dit', async () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    fireEvent.click(bouton('Copiar a lista'))
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Lista copiada'))
    expect(h.copier.mock.calls[0][0]).toMatch(/^Infiltração em fachada\n[\s\S]*Hidrofugante incolor para fachadas.*opcional/)
    h.copier.mockRejectedValueOnce(new Error('refus'))
    fireEvent.click(bouton('Copiar a lista'))
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledTimes(1))
  })

  it('matériau : seulement les faits connus, sa note dans chaque situation, ses magasins', () => {
    const racine = montrer()
    fireEvent.click(bouton('Mástique de poliuretano para fachadas'))
    expect(Array.from(racine.querySelectorAll('.dm-fa dt'), texteDe)).toEqual(['Para que serve', 'Também chamado'])
    expect(racine.querySelectorAll('.dm-fa dd')[1]).toHaveTextContent(/^PU de juntas$/)
    expect(texteDe(racine.querySelector('.dm-cab'))).toContain('Mástique de poliuretano · 2 situações')
    expect(situation(racine, 'infiltracao-fachada')).toHaveTextContent('Selar as fissuras abertas.')
    // Sans note : le domaine et le contenu de la situation.
    expect(texteDe(situation(racine, 'fissuras-fachada'))).toContain('Fachadas e paredes exteriores · 1 material · 1 etapa')
    expect(Array.from(racine.querySelectorAll('.dm-lj a'), texteDe)).toEqual(['Ver na Maxmat'])
  })

  it('matériau que n’emploie aucune situation : pas de liste vide', () => {
    montrer()
    fireEvent.click(bouton('Espátula dentada'))
    expect(titreDeLaFiche()).toBe('Espátula dentada')
    expect(screen.queryByText('Usado nestas situações')).toBeNull()
  })

  it('une fiche qui n’est plus dans le dictionnaire ne casse pas l’écran', () => {
    const [premiere, ...autres] = DICO_ESSAI.situations
    h.dico = { ...DICO_ESSAI, situations: [{ ...premiere, domaine: 'disparu', etapes: [{ titre: 'Reparação', materiaux: [{ id: 'disparu' }, { id: 'espatula-pintor' }] }] }, ...autres] }
    const racine = montrer()
    chercher('infiltração')
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    expect(racine.querySelectorAll('.dm-ol .dm-r')).toHaveLength(1)
  })
})

describe('Dictionnaire final : revenir', () => {
  it('« Voltar » d’un matériau ramène dans la situation, à la même hauteur et sur la même ligne', async () => {
    const racine = montrer()
    const zone = racine.querySelector('.v5-ct')!
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    expect(bouton('Voltar')).toHaveFocus()
    zone.scrollTop = 310
    fireEvent.click(racine.querySelectorAll('.dm-mt')[2])
    expect([titreDeLaFiche(), zone.scrollTop]).toEqual(['Hidrofugante incolor para fachadas', 0])
    expect(bouton('Voltar')).toHaveFocus()
    fireEvent.click(bouton('Voltar'))
    expect(zone.scrollTop).toBe(310)
    await waitFor(() => expect(racine.querySelectorAll('.dm-mt')[2]).toHaveFocus())
  })

  it('un matériau cité dans deux étapes : le retour rend le clavier à la ligne touchée, pas à la première', async () => {
    const [s] = DICO_ESSAI.situations
    h.dico = { ...DICO_ESSAI, situations: [{ ...s, etapes: ['A', 'B'].map((titre) => ({ titre, materiaux: [{ id: 'hidrofugante-fachada' }] })) }] }
    const racine = montrer()
    fireEvent.click(situation(racine, s.id))
    fireEvent.click(racine.querySelectorAll('.dm-mt')[1])
    fireEvent.click(bouton('Voltar'))
    await waitFor(() => expect(racine.querySelectorAll('.dm-mt')[1]).toHaveFocus())
  })

  it('double clic sur une ligne : le second clic ne coche rien et n’ouvre aucun magasin dans la fiche qui arrive', () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'infiltracao-fachada'), { detail: 1 })
    const point = bouton('Largura das fissuras.')
    fireEvent.click(point, { detail: 2 })
    expect(point).toHaveAttribute('aria-pressed', 'false')
    // fireEvent rend faux quand le lien est retenu.
    expect(fireEvent.click(racine.querySelector('.dm-lojas a')!, { detail: 2 })).toBe(false)
    fireEvent.click(point, { detail: 1 })
    expect(point).toHaveAttribute('aria-pressed', 'true')
    // Deux clics rapides sur le même point : il se coche puis se décoche, comme voulu.
    fireEvent.click(point, { detail: 2 })
    expect(point).toHaveAttribute('aria-pressed', 'false')
  })

  it('« Voltar » revient fiche par fiche, à la même hauteur et sur la même ligne, avec la recherche', async () => {
    const racine = montrer()
    const zone = racine.querySelector('.v5-ct')!
    chercher('fachada')
    zone.scrollTop = 240
    fireEvent.click(situation(racine, 'fissuras-fachada'))
    expect(zone.scrollTop).toBe(0)
    fireEvent.click(racine.querySelector('.dm-mt')!)
    expect(titreDeLaFiche()).toBe('Mástique de poliuretano para fachadas')
    fireEvent.click(bouton('Voltar'))
    expect(titreDeLaFiche()).toBe('Fissuras finas no reboco da fachada')
    fireEvent.click(bouton('Voltar'))
    expect(titreDeLaFiche()).toBeUndefined()
    expect([zone.scrollTop, (champ() as HTMLInputElement).value]).toEqual([240, 'fachada'])
    await waitFor(() => expect(situation(racine, 'fissuras-fachada')).toHaveFocus())
  })

  it('le Retour du téléphone recule aussi d’une fiche à la fois', async () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    fireEvent.click(racine.querySelector('.dm-mt')!)
    await reculer()
    expect(titreDeLaFiche()).toBe('Infiltração em fachada')
    await reculer()
    expect(titreDeLaFiche()).toBeUndefined()
    expect(window.history.state).toEqual({ ecran: 'dicionario' })
  })

  it('chercher un autre mot ferme les fiches ouvertes', () => {
    const racine = montrer()
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    chercher('silicone')
    expect(titreDeLaFiche()).toBeUndefined()
    expect(situation(racine, 'junta-silicone-com-bolor')).toBeInTheDocument()
  })
})

describe('Dictionnaire final : langue et pays', () => {
  it('société française : pas encore de dictionnaire, et aucun contenu portugais', () => {
    h.langue = 'fr'
    const racine = montrer('fr')
    expect(screen.getByText('Dictionnaire pas encore disponible')).toBeInTheDocument()
    expect(screen.getByText("Le dictionnaire des matériaux n'est pas encore disponible pour ce pays.")).toBeInTheDocument()
    expect(racine.querySelector('.kpi, [data-fiche], input')).toBeNull()
  })

  it('société portugaise lue en français : dit où trouver le contenu ; société française lue en portugais : non disponible', () => {
    h.langue = 'fr'
    montrer('pt')
    expect(screen.getByText(/Ouvrez votre espace en portugais/)).toBeInTheDocument()
    h.langue = 'pt'
    const racine = montrer('fr')
    expect(within(racine).getByText('Dicionário ainda não disponível')).toBeInTheDocument()
  })

  it('un dictionnaire français : tout l’écran en français, apostrophes droites', async () => {
    Object.assign(h, { langue: 'fr', dico: DICO_ESSAI_FR, forcerLePays: true })
    const racine = montrer('fr')
    expect(cartes(racine)).toEqual([
      "Situations1dans 1 type d'ouvrage", 'Matériaux1dans 1 famille', 'Les plus polyvalents0utiles dans 3 situations ou plus', 'Vérifié en magasin14/11Leroy Merlin',
    ])
    const vues = [racine.textContent]
    fireEvent.click(situation(racine, 'joint-silicone-moisi'))
    vues.push(racine.textContent)
    fireEvent.click(racine.querySelector('.dm-mt')!)
    vues.push(racine.textContent)
    expect(Array.from(racine.querySelectorAll('.dm-fa dd'), texteDe)[1]).toBe('Joint de baignoire')
    chercher('zzz')
    vues.push(racine.textContent)
    fireEvent.click(bouton('Décrire la situation (IA)'))
    fireEvent.click(bouton('Terrasse qui fuit'))
    expect(screen.getByText('0/4 photos')).toBeInTheDocument()
    h.appel.mockResolvedValueOnce(repondre({ error: 'ia_indisponible' }, 503))
    fireEvent.click(bouton('Analyser'))
    expect(await screen.findByRole('alert')).toHaveTextContent("L'IA est indisponible pour le moment. Réessayez dans un instant.")
    vues.push(racine.textContent)
    fireEvent.click(bouton('Analyser'))
    expect(await screen.findByText('Il me faut un détail de plus')).toBeInTheDocument()
    vues.push(racine.textContent)
    expect(vues.join(' ')).not.toMatch(/’|situaç|materia[il]\b|etapa|fotos|loja/i)
  })
})

describe('Dictionnaire final : décrire à l’IA', () => {
  const ANALYSE = {
    resume: 'A água entra pelas fissuras.', situations: ['fissuras-fachada', 'infiltracao-fachada', 'inventada'],
    etapes: [
      { titre: 'Reparação', materiaux: [{ id: 'argamassa-reparacao', raison: 'Reboco solto' }, { id: 'produto-inventado', raison: 'x' }] },
      { titre: 'Acabamento', materiaux: [{ id: 'hidrofugante-fachada', raison: 'No fim' }] },
    ],
    conseils: ['Trabalhar com o suporte seco.'], attention: ['Trabalho em altura.'], questions: ['A mancha aparece só com chuva?'], horsCatalogue: ['Andaime'],
  }
  const zone = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Descrição da situação' })
  const ouvrirLIA = () => {
    const racine = montrer()
    fireEvent.click(bouton('Descrever a situação (IA)'))
    return racine
  }
  const analyser = async (racine: HTMLElement, attendues: number) => {
    fireEvent.click(bouton('Analisar'))
    await waitFor(() => expect(racine.querySelectorAll('.dm-rp')).toHaveLength(attendues))
  }

  it('une idée remplit le texte ; rien à envoyer : le bouton et Ctrl + Entrée disent ce qui manque, sans appel', () => {
    ouvrirLIA()
    fireEvent.click(bouton('Analisar'))
    expect(zone()).toHaveFocus()
    fireEvent.keyDown(zone(), { key: 'Enter', ctrlKey: true })
    expect(h.toast.warning.mock.calls).toEqual([['Descreva a situação ou junte fotos'], ['Descreva a situação ou junte fotos']])
    fireEvent.change(zone(), { target: { value: ' ab ' } })
    fireEvent.click(bouton('Analisar'))
    expect(h.toast.warning).toHaveBeenLastCalledWith('Descreva a situação em algumas palavras.')
    fireEvent.click(bouton('Bolor no teto'))
    expect(zone().value).toMatch(/^Bolor preto/)
    expect(bouton('Bolor no teto')).toHaveAttribute('aria-pressed', 'true')
    expect(bouton('Bolor no teto')).toHaveClass('on')
    expect(h.appel).not.toHaveBeenCalled()
  })

  /** Une analyse qui attend : `repondreAvec` la termine. */
  const enAttente = () => {
    let finir: (reponse: Response) => void = () => {}
    h.appel.mockReturnValueOnce(new Promise((fini) => { finir = fini }))
    return (corps: object) => act(async () => { finir(repondre(corps)) })
  }

  it('pendant l’analyse : un seul envoi, le bouton garde le clavier, et le texte choisi entre-temps n’est pas perdu', async () => {
    const repondreAvec = enAttente()
    const racine = ouvrirLIA()
    fireEvent.click(bouton('Bolor no teto'))
    bouton('Analisar').focus()
    fireEvent.click(bouton('Analisar'))
    const occupe = bouton('A analisar…')
    expect(occupe).toHaveFocus()
    expect(occupe).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(occupe)
    expect(h.appel).toHaveBeenCalledTimes(1)
    fireEvent.click(bouton('Duche com fuga'))
    await repondreAvec({ analyse: ANALYSE })
    expect(racine.querySelector('.dm-msg.eu p')).toHaveTextContent(/^Bolor preto/)
    expect(zone().value).toMatch(/^Silicone preto/)
    expect(bouton('Analisar')).toHaveAttribute('aria-disabled', 'false')
  })

  it('la réponse vient à l’écran, dans la seule zone qui défile', async () => {
    const mesure = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function placeDe(this: Element) {
      if (this.matches('.dm-rp')) return new DOMRect(0, 700, 100, hauteur)
      return new DOMRect(0, 60, 100, 740)
    })
    let hauteur = 0
    const racine = ouvrirLIA()
    const defilee = racine.querySelector('.v5-ct')!
    const suivante = async (numero: number, haute: number) => {
      hauteur = haute
      defilee.scrollTop = 0
      mesure.mockClear()
      fireEvent.change(zone(), { target: { value: 'E mais isto' } })
      await analyser(racine, numero)
      // La réponse s'affiche, puis se mesure un instant plus tard : lire avant rendrait l'ancienne place.
      await waitFor(() => expect(mesure.mock.contexts.includes(racine.querySelectorAll('.dm-rp')[numero - 1])).toBe(true))
      return defilee.scrollTop
    }
    // Déjà visible : rien ne bouge.
    expect(await suivante(1, 60)).toBe(0)
    // Sa dernière ligne au bas de l'écran ; ou, plus haute que l'écran, son début en haut.
    expect(await suivante(2, 300)).toBe(200)
    expect(await suivante(3, 2000)).toBe(640)
    // Revenir sur l'onglet n'est pas une réponse qui arrive.
    fireEvent.click(bouton('Pesquisar'))
    defilee.scrollTop = 0
    fireEvent.click(bouton('Descrever a situação (IA)'))
    expect([racine.querySelectorAll('.dm-rp').length, defilee.scrollTop]).toEqual([3, 0])
    mesure.mockRestore()
  })

  it('une réponse qui arrive pendant qu’on lit une fiche ne déplace personne ; elle attend dans la conversation', async () => {
    const repondreAvec = enAttente()
    const racine = ouvrirLIA()
    fireEvent.click(bouton('Bolor no teto'))
    fireEvent.click(bouton('Analisar'))
    fireEvent.click(bouton('Pesquisar'))
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    racine.querySelector('.v5-ct')!.scrollTop = 120
    await repondreAvec({ analyse: ANALYSE })
    expect([titreDeLaFiche(), racine.querySelector('.v5-ct')!.scrollTop]).toEqual(['Infiltração em fachada', 120])
    fireEvent.click(bouton('Descrever a situação (IA)'))
    expect(racine.querySelectorAll('.dm-rp')).toHaveLength(1)
    expect(zone()).toHaveValue('')
  })

  it('la réponse ne montre que des situations et des matériaux du dictionnaire, dans son ordre, avec leurs magasins', async () => {
    h.appel.mockResolvedValueOnce(repondre({ analyse: ANALYSE }))
    const racine = ouvrirLIA()
    fireEvent.change(zone(), { target: { value: 'Fachada com fissuras e humidade.' } })
    await analyser(racine, 1)
    expect(texteDe(racine.querySelector('.dm-rh'))).toBe('2 situações reconhecidas2 materiais')
    expect(Array.from(racine.querySelectorAll<HTMLElement>('.dm-rp [data-fiche]'), (l) => l.dataset.fiche)).toEqual([
      'materiau:argamassa-reparacao', 'materiau:hidrofugante-fachada', 'situation:fissuras-fachada', 'situation:infiltracao-fachada',
    ])
    expect(racine).not.toHaveTextContent(/inventad/)
    expect(racine.querySelectorAll('.dm-rp .dm-lojas a')).toHaveLength(3)
    expect(Array.from(racine.querySelectorAll('.dm-bx h4'), texteDe)).toEqual(['Conselhos de aplicação', 'Atenção', 'Para afinar a resposta', 'Fora do dicionário'])
    expect(zone()).toHaveValue('')
  })

  it('un mot sans espace dans la réponse de l’IA se coupe au lieu d’élargir l’écran', async () => {
    const mot = 'x'.repeat(80)
    const [etape] = ANALYSE.etapes
    h.appel.mockResolvedValueOnce(repondre({ analyse: { ...ANALYSE, resume: mot, etapes: [{ titre: mot, materiaux: [{ ...etape.materiaux[0], raison: mot }] }], conseils: [mot], attention: [mot], questions: [mot], horsCatalogue: [mot] } }))
    const racine = ouvrirLIA()
    fireEvent.change(zone(), { target: { value: mot } })
    await analyser(racine, 1)
    const longs = within(racine.querySelector<HTMLElement>('.dm-chat')!).getAllByText(mot)
    expect(longs).toHaveLength(8)
    expect(longs.filter((element) => element.style.overflowWrap !== 'anywhere')).toEqual([])
  })

  it('réponse sans situation ni matériau connus : le dit, sans étape ni liste vides', async () => {
    h.appel.mockResolvedValueOnce(repondre({ analyse: { ...VIDE, situations: ['inventada'], etapes: [{ titre: 'X', materiaux: [{ id: 'nada', raison: '' }] }] } }))
    const racine = ouvrirLIA()
    fireEvent.click(bouton('Duche com fuga'))
    await analyser(racine, 1)
    expect(texteDe(racine.querySelector('.dm-rh'))).toBe('Preciso de mais um detalheNão encontrei uma situação do dicionário com esta descrição.')
    expect(racine.querySelector('.dm-rp section')).toBeNull()
  })

  it('une question touchée complète le texte ; la suite part avec la conversation', async () => {
    h.appel.mockResolvedValueOnce(repondre({ analyse: ANALYSE }))
    const racine = ouvrirLIA()
    fireEvent.click(bouton('Fissuras na fachada'))
    await analyser(racine, 1)
    fireEvent.change(zone(), { target: { value: 'É virada a norte.' } })
    fireEvent.click(bouton('A mancha aparece só com chuva?'))
    expect(zone()).toHaveValue('É virada a norte. A mancha aparece só com chuva? ')
    expect(zone()).toHaveFocus()
    await analyser(racine, 2)
    expect(corpsEnvoye(1).historique).toHaveLength(2)
  })

  it('panne : message lisible, texte gardé ; puis nouvelle conversation', async () => {
    h.appel.mockRejectedValueOnce(new Error('réseau'))
    const racine = ouvrirLIA()
    fireEvent.click(bouton('Duche com fuga'))
    fireEvent.click(bouton('Analisar'))
    expect(await screen.findByRole('alert')).not.toHaveTextContent('réseau')
    expect(zone().value).toMatch(/^Silicone preto/)
    await analyser(racine, 1)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(bouton('Nova conversa'))
    expect(racine.querySelector('.dm-rp')).toBeNull()
    expect(bouton('Duche com fuga')).toBeInTheDocument()
  })

  it('photos : jointes, comptées, retirées une à une, envoyées', async () => {
    const racine = ouvrirLIA()
    const image = (nom: string) => new File([new Uint8Array([1])], nom, { type: 'image/jpeg' })
    fireEvent.change(racine.querySelector('input[type="file"]')!, { target: { files: [image('a.jpg'), image('b.jpg')] } })
    // Les photos se préparent : le bouton attend, il ne réclame pas ce qui arrive.
    fireEvent.click(bouton('Analisar'))
    expect(h.toast.warning).not.toHaveBeenCalled()
    expect(await screen.findByText('2/4 fotos')).toBeInTheDocument()
    fireEvent.click(within(racine.querySelector<HTMLElement>('.dm-in .dm-ft')!).getAllByRole('button')[0])
    expect(screen.getByText('1/4 fotos')).toBeInTheDocument()
    fireEvent.click(bouton('Fissuras na fachada'))
    await analyser(racine, 1)
    expect(corpsEnvoye(0).photos).toEqual([PHOTO])
    expect(racine.querySelectorAll('.dm-msg.eu img')).toHaveLength(1)
  })

  it('ouvrir une situation de la réponse puis revenir : la conversation et le texte sont toujours là', async () => {
    h.appel.mockResolvedValueOnce(repondre({ analyse: ANALYSE }))
    const racine = ouvrirLIA()
    fireEvent.click(bouton('Fissuras na fachada'))
    await analyser(racine, 1)
    fireEvent.change(zone(), { target: { value: 'E mais isto' } })
    fireEvent.click(situation(racine, 'infiltracao-fachada'))
    expect(titreDeLaFiche()).toBe('Infiltração em fachada')
    // La fiche prend la place de la conversation, sous la barre de recherche.
    expect([racine.querySelectorAll('.dm-rp').length, champ().tagName]).toEqual([0, 'INPUT'])
    fireEvent.click(bouton('Voltar'))
    expect(racine.querySelectorAll('.dm-rp')).toHaveLength(1)
    expect(zone()).toHaveValue('E mais isto')
    fireEvent.click(bouton('Pesquisar'))
    fireEvent.click(bouton('Descrever a situação (IA)'))
    expect(zone()).toHaveValue('E mais isto')
  })
})
