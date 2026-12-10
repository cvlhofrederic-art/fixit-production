import './fuseau-paris'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlanningModule } from '@/components/administrateur-judiciaire/modules/gestion/PlanningModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Réponses du référent métier du 09/12/2026, #986 · c6 A (2) : dans la grille du planning, les heures de gauche se
 * décalaient à partir de 12:00 et finissaient dans les colonnes des jours.
 * Cause : les événements ont une ligne et une colonne fixées ; les heures et les cases vides étaient placées
 * automatiquement par le navigateur. Une grille CSS place d'abord les éléments fixés, puis chaque élément automatique
 * dans la première case libre après le précédent : chaque événement repoussait d'une case toutes les heures et cases
 * suivantes (11:00 le jeudi : la case du jeudi passe au vendredi, celle du vendredi sous les heures, « 12:00 » sous lundi).
 * jsdom ne calcule pas la mise en page : placerCommeLeNavigateur rejoue le placement automatique des grilles CSS
 * (sens des lignes, sans « dense », éléments d'une case) sur les styles écrits par l'écran.
 */

interface Case {
  ligne: number
  colonne: number
}

/** Lignes d'un style « grid-row » : « 4 » → [4] ; « 4 / 6 » → [4, 5]. Vide : placement automatique. */
function lignesFixees(valeur: string): number[] {
  if (!valeur) return []
  const [debut, fin] = valeur.split('/').map((partie) => Number.parseInt(partie.trim(), 10))
  const derniere = Number.isNaN(fin) || fin === undefined ? debut + 1 : fin
  return Array.from({ length: derniere - debut }, (_, index) => debut + index)
}

/** Case de chaque enfant de la grille, telle que le navigateur la choisit. */
function placerCommeLeNavigateur(grille: HTMLElement, colonnes: number): Map<Element, Case> {
  const places = new Map<Element, Case>()
  const occupees = new Set<string>()
  const enfants = Array.from(grille.children) as HTMLElement[]
  const fixes = enfants.filter((enfant) => enfant.style.gridRow && enfant.style.gridColumn)
  for (const enfant of fixes) {
    const colonne = Number.parseInt(enfant.style.gridColumn, 10)
    const lignes = lignesFixees(enfant.style.gridRow)
    for (const ligne of lignes) occupees.add(`${ligne}:${colonne}`)
    places.set(enfant, { ligne: lignes[0], colonne })
  }
  let ligne = 1
  let colonne = 1
  for (const enfant of enfants.filter((candidat) => !fixes.includes(candidat))) {
    while (occupees.has(`${ligne}:${colonne}`)) {
      colonne += 1
      if (colonne > colonnes) {
        colonne = 1
        ligne += 1
      }
    }
    occupees.add(`${ligne}:${colonne}`)
    places.set(enfant, { ligne, colonne })
    colonne += 1
    if (colonne > colonnes) {
      colonne = 1
      ligne += 1
    }
  }
  return places
}

function rendrePlanning() {
  const push = vi.fn<ToastApi['push']>(() => undefined)
  render(
    <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
      <PlanningModule />
    </ToastContext.Provider>,
  )
  const grille = document.querySelector<HTMLElement>('.week-grid') as HTMLElement
  const jours = grille.querySelectorAll('.week-day-head').length
  return { grille, jours, places: placerCommeLeNavigateur(grille, jours + 1) }
}

describe('Planning — grille de la semaine : chaque heure reste sur sa ligne, dans la colonne des heures', () => {
  afterEach(() => useSelectionDossier.setState({ code: null, coproprietaireId: null }))

  it.each([
    ['sans copropriété choisie', null],
    ['Les Tilleuls choisies (capture 986-8)', 'TL'],
  ])('%s : les événements ne déplacent ni les heures ni les cases vides', (_cas, code) => {
    useSelectionDossier.setState({ code, coproprietaireId: null })
    const { grille, jours, places } = rendrePlanning()
    const heures = Array.from(grille.querySelectorAll('.week-hour'))
    expect(heures.map((heure) => heure.textContent)).toEqual([
      '08:00',
      '09:00',
      '10:00',
      '11:00',
      '12:00',
      '13:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
    ])
    expect(grille.querySelectorAll('.week-event').length).toBeGreaterThan(0)
    heures.forEach((heure, index) => {
      expect(places.get(heure), heure.textContent ?? '').toEqual({ ligne: index + 2, colonne: 1 })
    })
    const cases = Array.from(grille.querySelectorAll('.week-cell'))
    expect(cases).toHaveLength(heures.length * jours)
    cases.forEach((caseVide, index) => {
      expect(places.get(caseVide)).toEqual({ ligne: Math.floor(index / jours) + 2, colonne: (index % jours) + 2 })
    })
  })

  it('en-têtes des jours sur la première ligne ; aucun élément sous la dernière heure', () => {
    const { grille, jours, places } = rendrePlanning()
    expect(places.get(grille.querySelector('.week-corner') as Element)).toEqual({ ligne: 1, colonne: 1 })
    Array.from(grille.querySelectorAll('.week-day-head')).forEach((entete, index) => {
      expect(places.get(entete)).toEqual({ ligne: 1, colonne: index + 2 })
    })
    const derniereLigne = grille.querySelectorAll('.week-hour').length + 1
    expect(Math.max(...Array.from(places.values(), (place) => place.ligne))).toBeLessThanOrEqual(derniereLigne)
    expect(jours).toBe(5)
  })
})
