/**
 * Calendrier du mois et question posée sur place, pièces communes du design final : jours choisis, modifiés, fériés, au clavier et à la
 * souris ; la question avant une suppression, sans double envoi.
 */
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))

import { CalendrierDuMois, type CaseDuMois } from '@/components/dashboard/final/commun/CalendrierDuMois'
import { Confirmation } from '@/components/dashboard/final/commun/Confirmation'
import { propre } from '../helpers/ecran-final'

beforeEach(() => { etat.locale = 'fr' })
afterEach(cleanup)

const JOURS: Record<string, CaseDuMois> = {
  '2027-01-29': { nombre: 3, titre: 'Ana, Rui, Zé' },
  '2027-01-30': { nombre: 0, repos: 'semaine' },
  '2027-02-01': { nombre: 0, repos: 'férié', titre: 'Férié' },
  '2027-02-02': { nombre: 0, modifie: true, repos: 'semaine' },
}

function Calendrier() {
  const [choisi, choisir] = useState<string | null>(null)
  return <CalendrierDuMois debut="2027-01-29" fin="2027-02-02" decrire={(jour) => JOURS[jour]} choisi={choisi} choisir={choisir} legende="Modifié" />
}

const jour = (cle: string) => document.querySelector(`[data-jour="${cle}"]`) as HTMLElement
const caseEntiere = (cle: string) => (jour(cle).closest('span.cd') ?? jour(cle)) as HTMLElement

describe('calendrier du mois', () => {
  it('chaque mois touché, en semaines entières qui commencent le lundi', () => {
    render(<Calendrier />)
    const mois = [...document.querySelectorAll('.calm')]
    expect(mois.map((e) => e.querySelector('b')?.textContent)).toEqual(['Janvier 2027', 'Février 2027'])
    for (const unMois of mois) expect(unMois.querySelectorAll('.cd').length % 7).toBe(0)
    expect(mois[0].querySelectorAll('.cd')[4].textContent).toBe('1')
    expect(document.querySelectorAll('[data-jour]')).toHaveLength(4)
  })

  it('un mois qui finit en milieu de semaine garde sa dernière ligne entière', () => {
    render(<CalendrierDuMois debut="2026-12-01" fin="2026-12-01" decrire={() => undefined} choisi={null} choisir={vi.fn()} legende="" />)
    expect(document.querySelectorAll('.cd')).toHaveLength(35)
    expect(document.querySelectorAll('.cd.vazio')).toHaveLength(4)
  })

  it('chaque jour a son aspect : attendu, repos, férié, modifié, hors période', () => {
    render(<Calendrier />)
    expect(Object.keys(JOURS).map((cle) => [caseEntiere(cle).className, propre(caseEntiere(cle).textContent)])).toEqual([
      ['cd tem', '293'], ['cd fds', '30'], ['cd fer', '1F'], ['cd alt', '20'],
    ])
    expect(document.querySelectorAll('.cd.fora')).toHaveLength(31 + 28 - 4)
  })

  it.each([['pt', 'Sex 29/01/2027: Ana, Rui, Zé'], ['fr', 'Ven 29/01/2027 : Ana, Rui, Zé']] as const)('en %s, le jour se lit en toutes lettres', (langue, attendu) => {
    etat.locale = langue
    render(<Calendrier />)
    expect(propre(jour('2027-01-29').getAttribute('aria-label'))).toBe(attendu)
  })

  it('toucher la case d’un jour de repos, ailleurs que sur son chiffre, le choisit ; retoucher le referme ; le clavier y reste', () => {
    render(<Calendrier />)
    fireEvent.click(caseEntiere('2027-01-30'))
    expect(jour('2027-01-30')).toHaveAttribute('aria-pressed', 'true')
    expect(jour('2027-01-30')).toHaveFocus()
    fireEvent.click(jour('2027-01-30'))
    expect(jour('2027-01-30')).toHaveAttribute('aria-pressed', 'false')
    expect(jour('2027-01-30')).toHaveFocus()
  })

  it('le bouton d’un jour de repos ne bascule qu’une fois', () => {
    render(<Calendrier />)
    fireEvent.click(jour('2027-01-30'))
    expect(jour('2027-01-30')).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('question avant une suppression', () => {
  const poser = (confirmer: () => Promise<unknown>) => {
    const annuler = vi.fn()
    render(<Confirmation question="Supprimer la ligne ?" action="Supprimer" confirmer={confirmer} annuler={annuler} />)
    return annuler
  }

  it('le clavier arrive sur le bouton rouge ; Échap ferme la question seule', () => {
    const fermerLaFenetre = vi.fn((e: KeyboardEvent) => e.defaultPrevented)
    window.addEventListener('keydown', fermerLaFenetre)
    const annuler = poser(vi.fn())
    expect(screen.getByRole('button', { name: 'Supprimer' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' })
    expect(annuler).toHaveBeenCalledTimes(1)
    expect(fermerLaFenetre).toHaveReturnedWith(true)
    window.removeEventListener('keydown', fermerLaFenetre)
  })

  it('pendant l’envoi : ni second envoi, ni annulation', async () => {
    let finir = () => undefined as void
    const confirmer = vi.fn(() => new Promise<void>((resolve) => { finir = resolve }))
    const annuler = poser(confirmer)
    const valider = screen.getByRole('button', { name: 'Supprimer' })
    fireEvent.click(valider)
    fireEvent.click(valider)
    fireEvent.keyDown(valider, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(annuler).not.toHaveBeenCalled()
    await act(async () => { finir() })
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled()
  })
})
