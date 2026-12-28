/**
 * Page « Modules » actuelle de la société BTP (components/dashboard/ModulesSection.tsx, OrganisationDuMenu) : ce que chaque
 * geste enregistre sous les deux clés du compte. Ce réglage pilote le menu de tous les designs, et un compte passe de l'un
 * à l'autre : la forme et le contenu enregistrés ne changent pas.
 */
import { act, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'pt' | 'fr' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle }),
  useLocale: () => etat.locale,
}))

import ModulesSection from '@/components/dashboard/ModulesSection'
import type { ModCategory } from '@/hooks/useModuleCategories'
import { cleRubriques, configEnregistree, contenuBrut, glisser, monterLeReglage, rubriquesEnregistrees } from '../helpers/organisation-du-menu'

const COMPTE = 'fiche-1'

async function ouvrir() {
  const vue = await monterLeReglage(COMPTE, etat.locale === 'pt', ({ rubriquesLues: _lues, ...reglages }) => (
    <ModulesSection orgRole="pro_societe" reorderModuleTo={vi.fn()} {...reglages} />))
  const depart = structuredClone(vue.reglages().categories)
  const place = (rubrique: string) => vue.reglages().categories.findIndex(({ id }) => id === rubrique)
  const carte = (rubrique: string) => vue.container.querySelectorAll('.mc-cat')[place(rubrique)]
  const ligne = (rubrique: string, module: string) => {
    const rang = vue.reglages().categories[place(rubrique)].modules.findIndex(({ id }) => id === module)
    return carte(rubrique).querySelectorAll('.mc-row')[rang]
  }
  const dans = <T extends Element = HTMLButtonElement>(bloc: Element, selecteur: string) => bloc.querySelector<T>(selecteur)!
  return { ...vue, depart, carte, ligne, dans }
}

const idsDe = (rubriques: readonly ModCategory[], rubrique: string) => rubriques.find(({ id }) => id === rubrique)?.modules.map(({ id }) => id)
const modifier = (rubriques: ModCategory[], rubrique: string, changement: (avant: ModCategory) => Partial<ModCategory>) => (
  rubriques.map((avant) => (avant.id === rubrique ? { ...avant, ...changement(avant) } : avant)))
/** Les modules à plat, dans l'ordre des rubriques, tous numérotés : la copie que lit isModuleEnabled. */
const aPlat = (rubriques: ModCategory[]) => rubriques.flatMap(({ modules }) => modules).map(({ id, on }, order) => ({ id, enabled: on, order }))

beforeEach(() => { localStorage.clear() })
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  etat.locale = 'fr'
})

describe('page Modules : ce qui est enregistré', () => {
  it('ouvrir la page n’écrit rien', async () => {
    await ouvrir()
    expect(contenuBrut(COMPTE)).toEqual([null, null])
  })

  it('éteindre un module : les deux clés, le reste inchangé', async () => {
    const { depart, ligne, dans } = await ouvrir()
    fireEvent.click(dans(ligne('cat-commercial', 'devis'), 'input[type=checkbox]'))
    const attendu = modifier(depart, 'cat-commercial', ({ modules }) => ({ modules: modules.map((m) => (m.id === 'devis' ? { ...m, on: false } : m)) }))
    expect(contenuBrut(COMPTE)).toEqual([JSON.stringify(attendu), JSON.stringify(aPlat(attendu))])
    expect(configEnregistree(COMPTE).find(({ id }) => id === 'devis')?.enabled).toBe(false)
  })

  it('éteindre « Tableau de bord » : éteint au menu, toujours permis dans la seconde clé', async () => {
    const { ligne, dans } = await ouvrir()
    fireEvent.click(dans(ligne('cat-pilotage', 'home'), 'input[type=checkbox]'))
    expect(rubriquesEnregistrees(COMPTE)[0].modules[0]).toMatchObject({ id: 'home', on: false })
    expect(configEnregistree(COMPTE)[0]).toEqual({ id: 'home', enabled: true, order: 0 })
  })

  it('monter et descendre d’une place ; le premier ne monte pas, le dernier ne descend pas', async () => {
    const { depart, ligne, dans } = await ouvrir()
    const [premier, deuxieme, ...suite] = idsDe(depart, 'cat-pilotage')!
    const fleches = (module: string) => [...ligne('cat-pilotage', module).querySelectorAll<HTMLButtonElement>('.mc-arrow')]
    expect(fleches(premier)[0]).toBeDisabled()
    expect(fleches(suite[suite.length - 1])[1]).toBeDisabled()
    fireEvent.click(fleches(deuxieme)[0])
    expect(idsDe(rubriquesEnregistrees(COMPTE), 'cat-pilotage')).toEqual([deuxieme, premier, ...suite])
    fireEvent.click(fleches(deuxieme)[1])
    expect(rubriquesEnregistrees(COMPTE)).toEqual(depart)
    expect(dans(ligne('cat-pilotage', premier), '.mc-arrow').title).toBe('Monter')
  })

  it.each([['4', 3], ['99', 4], ['0', 0]])('numéro de place %s : le module y va, sans dépasser les bouts', async (saisie, rang) => {
    const { depart, ligne, dans } = await ouvrir()
    const champ = dans<HTMLInputElement>(ligne('cat-pilotage', 'gestion_comptes'), '.mc-pos')
    fireEvent.change(champ, { target: { value: saisie } })
    fireEvent.blur(champ)
    const attendu = idsDe(depart, 'cat-pilotage')!.filter((id) => id !== 'gestion_comptes')
    attendu.splice(rang, 0, 'gestion_comptes')
    expect(idsDe(rubriquesEnregistrees(COMPTE), 'cat-pilotage')).toEqual(attendu)
  })

  it('numéro de place vide ou inchangé : rien n’est enregistré', async () => {
    const { ligne, dans } = await ouvrir()
    for (const value of ['', '2']) {
      const champ = dans<HTMLInputElement>(ligne('cat-pilotage', 'gestion_comptes'), '.mc-pos')
      fireEvent.change(champ, { target: { value } })
      fireEvent.blur(champ)
    }
    expect(contenuBrut(COMPTE)).toEqual([null, null])
  })

  it('réduire une rubrique : elle le reste à la prochaine ouverture', async () => {
    const { carte, dans, unmount } = await ouvrir()
    fireEvent.click(dans(carte('cat-finances'), '.mc-cat-toggle'))
    expect(rubriquesEnregistrees(COMPTE).filter(({ open }) => !open).map(({ id }) => id)).toEqual(['cat-finances'])
    unmount()
    const retour = await ouvrir()
    expect(retour.carte('cat-finances').querySelector('.mc-mod-list')).toBeNull()
  })

  it('renommer : Entrée valide ; le nom enregistré ne change pas de rubrique', async () => {
    const { depart, carte, dans } = await ouvrir()
    const champ = dans<HTMLInputElement>(carte('cat-vitrine'), '.mc-cat-name')
    champ.focus()
    fireEvent.change(champ, { target: { value: '  Mon image ' } })
    fireEvent.keyDown(champ, { key: 'Enter' })
    expect(rubriquesEnregistrees(COMPTE)).toEqual(modifier(depart, 'cat-vitrine', () => ({ name: 'Mon image' })))
  })

  it.each([['fr', 'Nouvelle catégorie'], ['pt', 'Nova categoria']] as const)('ajouter une rubrique (%s) : vide, à la fin, son nom prêt à être changé', async (langue, nom) => {
    etat.locale = langue
    const { depart, container } = await ouvrir()
    vi.useFakeTimers({ now: 1_900_000_000_000 })
    fireEvent.click(container.querySelector('.v5-btn-p')!)
    expect(rubriquesEnregistrees(COMPTE)).toEqual([...depart, { id: 'cat-1900000000000', name: nom, open: true, modules: [] }])
    act(() => { vi.advanceTimersByTime(60) })
    const champs = container.querySelectorAll('.mc-cat-name')
    expect(document.activeElement).toBe(champs[champs.length - 1])
  })

  it('supprimer une rubrique : ses modules passent à la fin de la première', async () => {
    const { depart, carte, dans } = await ouvrir()
    fireEvent.click(dans(carte('cat-vitrine'), '.mc-cat-del'))
    const enregistrees = rubriquesEnregistrees(COMPTE)
    expect(enregistrees.map(({ id }) => id)).toEqual(depart.map(({ id }) => id).filter((id) => id !== 'cat-vitrine'))
    expect(idsDe(enregistrees, 'cat-pilotage')).toEqual([...idsDe(depart, 'cat-pilotage')!, ...idsDe(depart, 'cat-vitrine')!])
    expect(configEnregistree(COMPTE)).toEqual(aPlat(enregistrees))
  })

  it('réinitialiser : l’organisation d’un compte neuf, tout allumé', async () => {
    const { depart, container, carte, ligne, dans } = await ouvrir()
    fireEvent.click(dans(ligne('cat-commercial', 'devis'), 'input[type=checkbox]'))
    fireEvent.click(dans(carte('cat-vitrine'), '.mc-cat-del'))
    fireEvent.click(container.querySelector('.v5-btn-sm:not(.v5-btn-p)')!)
    expect(contenuBrut(COMPTE)).toEqual([JSON.stringify(depart), JSON.stringify(aPlat(depart))])
  })
})

describe('page Modules : glisser-déposer', () => {
  it('une rubrique prend la place de celle où elle est lâchée', async () => {
    const { depart, carte, dans } = await ouvrir()
    const ids = depart.map(({ id }) => id)
    glisser(dans(carte('cat-vitrine'), '.mc-cat-hdr'), carte('cat-chantiers'), 'basse', carte('cat-chantiers'))
    expect(rubriquesEnregistrees(COMPTE).map(({ id }) => id)).toEqual([ids[0], 'cat-vitrine', ...ids.slice(1).filter((id) => id !== 'cat-vitrine')])
  })

  it.each([['haute', ['factures', 'devis', 'situations', 'garanties']], ['basse', ['factures', 'situations', 'devis', 'garanties']]] as const)(
    'un module lâché sur la moitié %s d’une ligne se range juste avant ou juste après', async (moitie, attendu) => {
      const { carte, ligne } = await ouvrir()
      glisser(ligne('cat-commercial', 'devis'), ligne('cat-facturation', 'situations'), moitie, carte('cat-facturation'))
      const enregistrees = rubriquesEnregistrees(COMPTE)
      expect(idsDe(enregistrees, 'cat-facturation')).toEqual(attendu)
      expect(idsDe(enregistrees, 'cat-commercial')).not.toContain('devis')
    })

  it('un module lâché sur l’en-tête d’une rubrique se range à la fin', async () => {
    const { carte, ligne, dans } = await ouvrir()
    glisser(ligne('cat-commercial', 'devis'), dans(carte('cat-facturation'), '.mc-cat-hdr'), 'haute', carte('cat-facturation'))
    expect(idsDe(rubriquesEnregistrees(COMPTE), 'cat-facturation')).toEqual(['factures', 'situations', 'garanties', 'devis'])
  })

  it('lâché ailleurs : rien n’est enregistré, plus aucun repère', async () => {
    const { container, ligne } = await ouvrir()
    const depart = ligne('cat-commercial', 'devis')
    const dataTransfer = { effectAllowed: '' }
    fireEvent.dragStart(depart, { dataTransfer })
    fireEvent.dragOver(ligne('cat-facturation', 'situations'), { dataTransfer })
    expect(depart).toHaveClass('dragging')
    expect(ligne('cat-facturation', 'situations').className).toMatch(/drag-(?:above|below)/)
    fireEvent.dragEnd(depart, { dataTransfer })
    expect(container.querySelector('.dragging, .drag-above, .drag-below, .drag-over')).toBeNull()
    expect(contenuBrut(COMPTE)).toEqual([null, null])
  })
})

it('module absent de cette langue (dictionnaire éteint en portugais) : gardé à sa place et éteint par un geste fait en français', async () => {
  etat.locale = 'pt'
  const portugais = await ouvrir()
  fireEvent.click(portugais.dans(portugais.ligne('cat-chantiers', 'dictionnaire_materiaux'), 'input[type=checkbox]'))
  const rang = idsDe(rubriquesEnregistrees(COMPTE), 'cat-chantiers')!.indexOf('dictionnaire_materiaux')
  portugais.unmount()

  etat.locale = 'fr'
  const { ligne, dans } = await ouvrir()
  fireEvent.click(dans(ligne('cat-commercial', 'devis'), 'input[type=checkbox]'))
  const chantiers = rubriquesEnregistrees(COMPTE).find(({ id }) => id === 'cat-chantiers')!.modules
  expect(chantiers[rang]).toMatchObject({ id: 'dictionnaire_materiaux', on: false })
  expect(configEnregistree(COMPTE).find(({ id }) => id === 'dictionnaire_materiaux')?.enabled).toBe(false)
  expect(localStorage.getItem(cleRubriques(COMPTE))).toContain('"devis"')
})
