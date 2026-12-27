/**
 * Écran Modules du design final d'une société BTP, dans les deux langues : ce qu'il montre du menu enregistré, et ce que
 * chaque geste y change. Vrais réglages du navigateur ; ce que l'ancien écran enregistre est comparé dans
 * modules-finaux-memes-reglages.test.tsx.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const messages = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast: messages }))
const etat = vi.hoisted(() => ({ locale: 'fr' as 'pt' | 'fr' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle }),
  useLocale: () => etat.locale,
}))

import { modulesActifs, modulesMasques } from '@/components/dashboard/final/modulos/Indicateurs'
import ModulosFinal from '@/components/dashboard/final/modulos/ModulosFinal'
import { rubriquesVisibles } from '@/components/dashboard/menu-pro/menu-btp'
import type { ModCategory } from '@/hooks/useModuleCategories'
import { sectionOuverteAuCompte } from '@/lib/btp/sections-tableau-de-bord'
import { getDefaultPermission, type ProTeamRole } from '@/lib/permissions'
import type { DroitsDuCompte } from '@/components/dashboard/final/commun/droits'
import type { Artisan } from '@/lib/types'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { cleConfig, cleRubriques, configEnregistree, contenuBrut, glisser, monterLeReglage, rubriquesEnregistrees } from '../helpers/organisation-du-menu'

const COMPTE = 'societe-essai'
const unModule = (id: string, on = true) => ({ id, icon: '', name: id, on })
const rubrique = (id: string, name: string, modules: ReturnType<typeof unModule>[], open = true): ModCategory => ({ id, name, open, modules })

/** Petit menu enregistré : tout ce qu'il ne nomme pas se range tout seul à l'ouverture, donc il nomme tout ce qui compte. */
const enregistrer = (rubriques: ModCategory[]) => localStorage.setItem(cleRubriques(COMPTE), JSON.stringify(rubriques))

interface Options { droits?: DroitsDuCompte; lues?: boolean }

const ouvrir = (langue: 'fr' | 'pt' = 'fr', { droits = toutOuvrir, lues }: Options = {}) => {
  etat.locale = langue
  return monterLeReglage(COMPTE, langue === 'pt', ({ ALL_MODULES, rubriquesLues, ...reglages }) => (
    <ModulosFinal
      artisan={{ id: COMPTE } as unknown as Artisan} droits={droits} aller={vi.fn()} rubrique="Compte" definitions={ALL_MODULES}
      rubriquesLues={lues ?? rubriquesLues} {...reglages}
    />
  ))
}

const carte = (id: string) => document.querySelector<HTMLElement>(`[data-md-catc="${id}"]`)!
const ligne = (id: string) => document.querySelector<HTMLElement>(`[data-md="${id}"]`)!
const ordre = (catId: string) => [...carte(catId).querySelectorAll<HTMLElement>('[data-md]')].map((e) => e.dataset.md)
const interrupteur = (id: string) => within(ligne(id)).getByRole('checkbox')
const dernierMessage = () => propre(messages.success.mock.lastCall?.[0] as string)

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe.each(['fr', 'pt'] as const)('Modules, %s : ce que montre l’écran', (langue) => {
  const isPt = langue === 'pt'
  const selon = <T,>(fr: T, pt: T): T => (isPt ? pt : fr)

  it('compte neuf : tout est au menu, « Compte » à part et en dernier, et rien n’est écrit à l’ouverture', async () => {
    const { container, reglages } = await ouvrir(langue)
    const auMenu = reglages().categories.filter(({ id }) => id !== 'cat-compte')
    const total = auMenu.flatMap(({ modules }) => modules).length
    expect(indicateurs(container)).toEqual(selon(
      [`Modules actifs ${total}/${total} tous dans le menu`, `Catégories ${auMenu.length} ordre du menu latéral`, 'Modules masqués 0 rien de caché', 'Agents IA 5 toujours disponibles'],
      [`Módulos ativos ${total}/${total} todos no menu`, `Categorias ${auMenu.length} ordem do menu lateral`, 'Módulos ocultos 0 nada escondido', 'Agentes IA 5 sempre disponíveis'],
    ))
    expect([...container.querySelectorAll<HTMLElement>('[data-md-catc]')].at(-1)).toBe(carte('cat-compte'))
    expect(carte('cat-compte')).toHaveTextContent(selon('ne sont dans aucune catégorie du menu', 'não estão em nenhuma categoria do menu'))
    expect(carte('cat-pilotage')).toHaveTextContent(selon('Gestion', 'Gestão'))
    expect(ligne('revenus')).toHaveTextContent(selon('Recettes', 'Receitas'))
    expect(auMenu.map(({ id }) => carte(id).className.match(/tom-(\w)/)?.[1]).join('')).toBe('yabgtvpmy')
    expect(contenuBrut(COMPTE)).toEqual([null, null])
    expect(paroles(container).filter((texte) => (isPt ? /module|catégorie|masqué/i : /módulo|categoria|oculto/i).test(texte))).toEqual([])
  })

  it('un module masqué : son nom, sa pastille, et la ligne grisée', async () => {
    poserLesMiniGraphiques()
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home'), unModule('stats', false)]), rubrique('cat-perso', 'Atelier', [unModule('devis')])])
    const { container } = await ouvrir(langue)
    const nom = selon('Statistiques', 'Estatísticas')
    const [actifs, , masques] = container.querySelectorAll('.kpi')
    expect(actifs).toHaveTextContent(selon('1 masqué du menu', '1 oculto do menu'))
    expect(masques).toHaveTextContent(nom)
    expect(bulles(masques)).toEqual([['c-a', `${nom} · ${selon('masqué', 'oculto')}`]])
    expect(ligne('stats')).toHaveClass('off')
    expect(interrupteur('stats')).not.toBeChecked()
    // Une rubrique créée par le compte garde son nom et prend la couleur neutre.
    expect(carte('cat-perso')).toHaveClass('tom-m')
    expect(carte('cat-perso')).toHaveTextContent('Atelier')
    expect(carte('cat-perso').querySelector('.md-n')).toHaveTextContent(selon('(1/1 actifs)', '(1/1 ativos)'))
  })

  it('compte limité : les écrans que ses droits ferment sont dits, et n’entrent pas dans « visibles »', async () => {
    poserLesMiniGraphiques()
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home'), unModule('stats')])])
    const agents = ['agent_fixy', 'agent_max', 'agent_lea', 'agent_alfredo', 'agent_tempo']
    const { container } = await ouvrir(langue, { droits: ferme({ ecrans: ['stats', ...agents] }) })
    const [actifs, , masques, ia] = container.querySelectorAll('.kpi')
    expect(actifs).toHaveTextContent(selon('1 fermé par vos droits', '1 fechado pelas suas permissões'))
    expect(ligne('stats')).toHaveTextContent(selon('Fermé par vos droits', 'Fechado pelas suas permissões'))
    expect(bulles(masques).map(([, texte]) => texte).join()).not.toContain(selon('Statistiques', 'Estatísticas'))
    expect(ia).toHaveTextContent(selon('—réservés aux comptes de gestion', '—reservados às contas de gestão'))
  })

  it('messages : chaque geste dit ce qu’il a changé, dans la langue de l’écran', async () => {
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home'), unModule('stats'), unModule('revenus')]), rubrique('cat-perso', 'Atelier', [unModule('devis')])])
    await ouvrir(langue)
    const nom = selon('Statistiques', 'Estatísticas')
    fireEvent.click(interrupteur('stats'))
    expect(dernierMessage()).toBe(selon(`Module masqué : ${nom}`, `Módulo ocultado: ${nom}`))
    fireEvent.click(interrupteur('stats'))
    expect(dernierMessage()).toBe(selon(`Module activé : ${nom}`, `Módulo ativado: ${nom}`))
    fireEvent.click(ligne('stats').querySelector('[data-commande=monter]')!)
    expect(dernierMessage()).toBe(selon(`Module déplacé : ${nom} · place 1`, `Módulo movido: ${nom} · posição 1`))
    glisser(ligne('stats'), carte('cat-perso').querySelector('.md-list')!, 'basse', carte('cat-perso'))
    expect(dernierMessage()).toBe(selon(`Module déplacé : ${nom} · dans « Atelier »`, `Módulo movido: ${nom} · em «Atelier»`))
    glisser(carte('cat-perso').querySelector('.md-h')!, carte('cat-pilotage'), 'basse', carte('cat-pilotage'))
    expect(dernierMessage()).toBe(selon('Catégorie déplacée : Atelier · place 1', 'Categoria movida: Atelier · posição 1'))
    fireEvent.click(carte('cat-perso').querySelector('.md-x')!)
    expect(dernierMessage()).toMatch(selon(/^Catégorie « Atelier » supprimée · 2 modules passés dans « Gestion »$/, /^Categoria «Atelier» eliminada · 2 módulos passaram para «Gestão»$/))
    // Une seule bulle à la fois, sans l'« Annuler » d'avant.
    expect(messages.success.mock.calls.every(([, options]) => (options as { id: string }).id === 'organisation-du-menu')).toBe(true)
    expect(messages.success.mock.lastCall?.[1]).toHaveProperty('action', undefined)
  })
})

describe('Modules : ce que l’écran dit au menu est ce que le menu montre', () => {
  it.each<ProTeamRole | 'GERANT TITULAIRE'>(['GERANT TITULAIRE', 'SECRETAIRE', 'COMPTABLE'])('%s', async (role) => {
    localStorage.setItem(cleConfig(COMPTE), JSON.stringify([{ id: 'gantt', enabled: false, order: 0 }]))
    const isProGerant = role === 'GERANT TITULAIRE'
    const proCanAccess = (module: string) => isProGerant || getDefaultPermission(role, module) !== 'NONE'
    const droits = { ouvre: (ecran: string) => isProGerant || sectionOuverteAuCompte(ecran, { proCanAccess, salarieDeTerrain: false }), modifie: () => true }
    const { container, reglages } = await ouvrir('pt', { droits })
    fireEvent.click(interrupteur('devis'))
    const { categories, modulesConfig } = reglages()
    const menu = rubriquesVisibles(categories, {
      isPt: true, isProGerant, proCanAccess, salarieDeTerrain: false,
      isModuleEnabled: (id) => modulesConfig.find((module) => module.id === id)?.enabled ?? true,
    }).flatMap(({ modules }) => modules.map(({ id }) => id))
    const annonces = [...container.querySelectorAll<HTMLElement>('.md-cat:not([data-md-catc=cat-compte]) .md-r:not(.off)')]
      .filter((e) => !e.textContent?.includes('Fechado pelas suas permissões')).map((e) => e.dataset.md)
    expect(annonces).toEqual(menu)
    expect(annonces).not.toContain('devis')
  })
})

it('mini graphiques : la part des modules actifs, zéro sans aucun module, et huit pastilles au plus', () => {
  const liste = (actifs: number, total: number) => Array.from({ length: total }, (_, i) => ({ id: `m${i}`, nom: `m${i}`, actif: i < actifs, verrouille: false, ferme: false }))
  expect(modulesActifs(liste(3, 12), false).graphique).toMatchObject({ type: 'graduations', pourcentage: 25 })
  expect(modulesActifs([], false).graphique).toMatchObject({ pourcentage: 0 })
  expect(modulesMasques(liste(12, 12), false).graphique).toHaveProperty('elements.length', 8)
})

describe('Modules : gestes', () => {
  it('organisation pas encore lue : ni carte ni bouton, un geste écraserait celle du compte', async () => {
    const { container } = await ouvrir('fr', { lues: false })
    expect(container.querySelector('.md-cat')).toBeNull()
    expect(screen.queryByRole('button', { name: /Rétablir/ })).toBeNull()
  })

  it('« Tableau de bord » reste au menu ; caché depuis l’ancien design, il se rallume, seul ou au premier geste', async () => {
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home', false), unModule('stats')])])
    await ouvrir()
    expect(interrupteur('home')).toBeEnabled()
    expect(interrupteur('home')).not.toBeChecked()
    fireEvent.click(interrupteur('stats'))
    expect(rubriquesEnregistrees(COMPTE)[0].modules.slice(0, 2)).toMatchObject([{ id: 'home', on: true }, { id: 'stats', on: false }])
    expect(interrupteur('home')).toBeChecked()
    expect(interrupteur('home')).toBeDisabled()
    expect(ligne('home')).toHaveTextContent('Toujours actif')
  })

  it('un module éteint dans la seconde clé seulement se montre éteint, comme au menu, et se rallume d’un clic', async () => {
    localStorage.setItem(cleConfig(COMPTE), JSON.stringify([{ id: 'stats', enabled: false, order: 0 }]))
    await ouvrir()
    expect(interrupteur('stats')).not.toBeChecked()
    fireEvent.click(interrupteur('stats'))
    expect(interrupteur('stats')).toBeChecked()
    expect(configEnregistree(COMPTE).find(({ id }) => id === 'stats')?.enabled).toBe(true)
  })

  it('flèches : le clavier suit le module, et passe à l’autre flèche au bout de la liste', async () => {
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home'), unModule('stats'), unModule('revenus')])])
    await ouvrir()
    const fleche = (sens: string) => ligne('revenus').querySelector<HTMLElement>(`[data-commande=${sens}]`)!
    fireEvent.click(fleche('monter'))
    expect(ordre('cat-pilotage').slice(0, 3)).toEqual(['home', 'revenus', 'stats'])
    expect(fleche('monter')).toHaveFocus()
    fireEvent.click(fleche('monter'))
    expect(ordre('cat-pilotage').slice(0, 3)).toEqual(['revenus', 'home', 'stats'])
    expect(fleche('monter')).toBeDisabled()
    expect(fleche('descendre')).toHaveFocus()
  })

  it('numéro de place : Entrée valide et garde le clavier, Échap rend le numéro, une saisie vide ne fait rien', async () => {
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home'), unModule('stats'), unModule('revenus')])])
    await ouvrir()
    const champ = () => within(ligne('home')).getByRole('spinbutton')
    const saisir = (value: string) => fireEvent.change(champ(), { target: { value } })
    saisir('9')
    fireEvent.keyDown(champ(), { key: 'Escape' })
    expect(champ()).toHaveValue(1)
    fireEvent.blur(champ())
    saisir('')
    fireEvent.blur(champ())
    expect(champ()).toHaveValue(1)
    expect(messages.success).not.toHaveBeenCalled()
    saisir('2')
    fireEvent.keyDown(champ(), { key: 'Enter' })
    expect(ordre('cat-pilotage').slice(0, 2)).toEqual(['stats', 'home'])
    expect(champ()).toHaveValue(2)
    expect(champ()).toHaveFocus()
    expect(messages.success).toHaveBeenCalledTimes(1)
  })

  it('renommer : Entrée valide, Échap et un nom vide gardent l’ancien, et « Gestion » revalidé ne s’écrit pas', async () => {
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home')])])
    await ouvrir()
    const avant = contenuBrut(COMPTE)
    const nom = () => within(carte('cat-pilotage')).getByTitle('Cliquez pour renommer')
    const saisir = (value: string, key: string) => {
      fireEvent.click(nom())
      const champ = screen.getByRole('textbox', { name: 'Nom de la catégorie' })
      expect(champ).toHaveFocus()
      expect(champ).toHaveAttribute('maxlength', '40')
      fireEvent.change(champ, { target: { value } })
      fireEvent.keyDown(champ, { key })
      expect(nom()).toHaveFocus()
    }
    saisir('Gestion', 'Enter')
    saisir('Autre', 'Escape')
    saisir('  ', 'Enter')
    expect(contenuBrut(COMPTE)).toEqual(avant)
    expect(messages.success).not.toHaveBeenCalled()
    saisir(' Atelier ', 'Enter')
    expect(rubriquesEnregistrees(COMPTE)[0].name).toBe('Atelier')
    expect(messages.success).toHaveBeenCalledTimes(1)
  })

  it('ajouter : la nouvelle catégorie est vide, prête à nommer', async () => {
    await ouvrir()
    const categories = document.querySelectorAll('.kpi')[1]
    const segments = () => categories.querySelectorAll('.kx > i').length
    expect(segments()).toBe(9)
    fireEvent.click(screen.getByRole('button', { name: '+ Catégorie' }))
    expect(categories).toHaveTextContent('10')
    expect(segments()).toBe(9)
    expect(screen.getByRole('textbox', { name: 'Nom de la catégorie' })).toHaveValue('Nouvelle catégorie')
    expect(screen.getByText('Aucun module : glissez-en un ici')).toBeVisible()
    expect(dernierMessage()).toBe('Catégorie créée')
    // Enregistrée après « Compte », qui n'est pas au menu et garde la dernière place à l'écran.
    expect(rubriquesEnregistrees(COMPTE).at(-1)?.id).not.toBe('cat-compte')
    expect([...document.querySelectorAll('[data-md-catc]')].at(-1)).toBe(carte('cat-compte'))
  })

  it('réduire : les modules se cachent, l’état est gardé, sans message', async () => {
    await ouvrir()
    const bouton = () => carte('cat-pilotage').querySelector('[data-md-col]')!
    fireEvent.click(bouton())
    expect(bouton()).toHaveAttribute('aria-expanded', 'false')
    expect(bouton()).toHaveAccessibleName('Déplier Gestion')
    expect(carte('cat-pilotage').querySelector('.md-list')).not.toBeVisible()
    expect(rubriquesEnregistrees(COMPTE)[0].open).toBe(false)
    expect(messages.success).not.toHaveBeenCalled()
  })

  it('la dernière catégorie du menu ne se supprime pas, même s’il reste « Compte »', async () => {
    enregistrer([rubrique('cat-perso', 'Atelier', [unModule('home')]), rubrique('cat-autre', 'Bureau', [])])
    const { reglages } = await ouvrir()
    for (const { id } of reglages().categories.filter((r) => !['cat-perso', 'cat-compte'].includes(r.id))) fireEvent.click(carte(id).querySelector('.md-x')!)
    const croix = carte('cat-perso').querySelector('.md-x')!
    expect(croix).toBeDisabled()
    expect(croix).toHaveAttribute('title', 'Gardez au moins une catégorie')
  })

  it('rétablir : le menu d’origine revient, et « Annuler » remet exactement l’organisation d’avant', async () => {
    enregistrer([rubrique('cat-perso', 'Atelier', [unModule('home'), unModule('stats', false)])])
    await ouvrir()
    fireEvent.click(interrupteur('stats'))
    const avant = contenuBrut(COMPTE)
    fireEvent.click(screen.getByRole('button', { name: '↻ Rétablir' }))
    expect(carte('cat-perso')).toBeNull()
    expect(dernierMessage()).toBe('Organisation par défaut rétablie')
    const { action } = messages.success.mock.lastCall?.[1] as { action: { label: string; onClick: () => void } }
    expect(action.label).toBe('Annuler')
    act(() => action.onClick())
    expect(contenuBrut(COMPTE)).toEqual(avant)
    expect(dernierMessage()).toBe('Organisation précédente remise')
  })

  it('rétablir deux fois de suite : « Annuler » remet toujours l’organisation d’avant la première', async () => {
    enregistrer([rubrique('cat-perso', 'Atelier', [unModule('home'), unModule('stats', false)])])
    await ouvrir()
    fireEvent.click(interrupteur('stats'))
    const avant = contenuBrut(COMPTE)
    const retablir = screen.getByRole('button', { name: '↻ Rétablir' })
    fireEvent.click(retablir)
    fireEvent.click(retablir)
    const { action } = messages.success.mock.lastCall?.[1] as { action: { onClick: () => void } }
    act(() => action.onClick())
    expect(contenuBrut(COMPTE)).toEqual(avant)
    // Rien à remettre pour un menu déjà d'origine.
    cleanup()
    localStorage.clear()
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: '↻ Rétablir' }))
    expect(messages.success.mock.lastCall?.[1]).toHaveProperty('action', undefined)
  })

  it('double clic : le second ne touche pas à ce qui a pris la place, catégorie ou module', async () => {
    await ouvrir()
    const nombre = () => document.querySelectorAll('.md-cat').length
    const depart = nombre()
    fireEvent.click(carte('cat-vitrine').querySelector('.md-x')!, { detail: 1 })
    // La croix est partie avec sa carte : le clavier passe à la voisine.
    expect(carte('cat-compte').querySelector('.md-nm')).toHaveFocus()
    fireEvent.click(carte('cat-compte').querySelector('.md-x')!, { detail: 2 })
    fireEvent.click(interrupteur('horaires'), { detail: 2 })
    expect(interrupteur('horaires')).toBeChecked()
    expect(nombre()).toBe(depart - 1)
    expect(carte('cat-compte')).toBeVisible()
    const ajouter = screen.getByRole('button', { name: '+ Catégorie' })
    fireEvent.click(ajouter, { detail: 1 })
    fireEvent.click(ajouter, { detail: 2 })
    expect(nombre()).toBe(depart)
    // Flèche : le module descendu a laissé la sienne à son voisin, qui redescendrait à son tour.
    fireEvent.click(ligne('devis').querySelector('[data-commande=descendre]')!, { detail: 1 })
    const range = ordre('cat-commercial')
    fireEvent.click(ligne('dpgf').querySelector('[data-commande=descendre]')!, { detail: 2 })
    expect(ordre('cat-commercial')).toEqual(range)
    expect(range).toEqual(['pipeline', 'dpgf', 'devis', 'marches'])
    // Rien n'a bougé : deux clics rapides sur un interrupteur l'éteignent puis le rallument.
    fireEvent.click(interrupteur('stats'), { detail: 1 })
    fireEvent.click(interrupteur('stats'), { detail: 2 })
    expect(interrupteur('stats')).toBeChecked()
  })

  it('au téléphone : les flèches restent, la phrase d’aide et la poignée des catégories laissent la place aux noms', async () => {
    await ouvrir()
    expect(screen.getByText(/^Glissez-déposez/)).toBeVisible()
    expect(carte('cat-chantiers').querySelector('.md-h .md-g')).not.toBeNull()
    vi.stubGlobal('innerWidth', 390)
    fireEvent(window, new Event('resize'))
    expect(screen.queryByText(/^Glissez-déposez/)).toBeNull()
    expect(document.querySelector('.md-h .md-g')).toBeNull()
    expect(within(ligne('stats')).getByRole('button', { name: 'Monter Statistiques' })).toBeVisible()
    vi.unstubAllGlobals()
  })

  it('glisser : la liste survolée se voit, puis le module se range à l’endroit montré', async () => {
    enregistrer([rubrique('cat-pilotage', 'Pilotage', [unModule('home'), unModule('stats')]), rubrique('cat-perso', 'Atelier', [unModule('devis'), unModule('factures')])])
    await ouvrir()
    const dataTransfer = { effectAllowed: '', setData: vi.fn() }
    fireEvent.dragStart(ligne('stats'), { dataTransfer })
    // Sans texte transporté, Firefox et Safari au doigt ne lancent pas le geste.
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'Statistiques')
    fireEvent.dragOver(ligne('factures'), { dataTransfer })
    expect(carte('cat-perso').querySelector('.md-list')).toHaveClass('over')
    expect(ligne('stats')).toHaveClass('dragging')
    // Le trait montre où le module se rangerait ; au-dessus d'une autre catégorie, il ne vaut plus.
    expect(ligne('factures')).toHaveStyle({ boxShadow: 'inset 0 -2px 0 var(--yellow)' })
    fireEvent.dragOver(carte('cat-pilotage').querySelector('.md-h')!, { dataTransfer })
    expect(carte('cat-pilotage').querySelector('.md-list')).toHaveClass('over')
    expect(ligne('factures').style.boxShadow).toBe('')
    fireEvent.dragOver(ligne('stats'), { dataTransfer })
    expect(ligne('stats').style.boxShadow).toBe('')
    fireEvent.dragEnd(ligne('stats'), { dataTransfer })
    expect(document.querySelector('.md-list.over, .md-r.dragging')).toBeNull()
    fireEvent.dragStart(carte('cat-perso').querySelector('.md-h')!, { dataTransfer })
    fireEvent.dragOver(carte('cat-pilotage'), { dataTransfer })
    expect(carte('cat-pilotage').style.outline).toContain('dashed')
    expect(carte('cat-perso').style.outline).toBe('')
    fireEvent.dragEnd(carte('cat-perso').querySelector('.md-h')!, { dataTransfer })
    expect(carte('cat-pilotage').style.outline).toBe('')
    glisser(ligne('stats'), ligne('factures'), 'haute', carte('cat-perso'))
    expect(ordre('cat-perso').slice(0, 3)).toEqual(['devis', 'stats', 'factures'])
  })

  it('un module glissé qui retrouve la même place : aucun message', async () => {
    await ouvrir()
    glisser(ligne('stats'), ligne('revenus'), 'haute', carte('cat-pilotage'))
    expect(ordre('cat-pilotage')).toEqual(['home', 'gestion_comptes', 'stats', 'revenus', 'motifs'])
    expect(messages.success).not.toHaveBeenCalled()
  })

  it('lâcher un module sur lui-même, ou une catégorie sur « Compte », ne change rien', async () => {
    await ouvrir()
    glisser(ligne('stats'), ligne('stats'), 'basse', carte('cat-pilotage'))
    glisser(carte('cat-pilotage').querySelector('.md-h')!, carte('cat-compte'), 'basse', carte('cat-compte'))
    expect(contenuBrut(COMPTE)).toEqual([null, null])
    expect(document.querySelector('.md-r.dragging')).toBeNull()
    expect(messages.success).not.toHaveBeenCalled()
    expect(carte('cat-compte').querySelector('.md-h')).toHaveAttribute('draggable', 'false')
  })

  it.each([['des catégories', cleRubriques(COMPTE)], ['de la liste des modules', cleConfig(COMPTE)]])('le navigateur refuse l’enregistrement %s : l’écran le dit au lieu d’annoncer une réussite', async (_, refusee) => {
    await ouvrir()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const ecrire = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, cle: string, valeur: string) {
      if (cle === refusee) throw new Error('plein')
      ecrire.call(this, cle, valeur)
    })
    fireEvent.click(interrupteur('stats'))
    expect(messages.success).not.toHaveBeenCalled()
    expect(messages.error).toHaveBeenCalledWith(expect.stringContaining("n'a pas pu l'enregistrer"), expect.anything())
    fireEvent.click(carte('cat-pilotage').querySelector('[data-md-col]')!)
    expect(messages.error).toHaveBeenCalledTimes(2)
  })
})
