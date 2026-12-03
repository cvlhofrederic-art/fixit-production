import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgElectiveModule } from '@/components/administrateur-judiciaire/modules/mandat/AgElectiveModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décision du 30/11/2026 (questions produit, F17) : la liste « Mode d'envoi » de la fenêtre « Convoquer l'AG élective »
 * propose quatre choix (LRE, prestataire qualifié, LRAR sur demande de la voie postale, remise contre émargement) ;
 * l'« accord exprès » n'y figure plus. D. 1967 art. 64, 64-1 et 64-3 relus sur Légifrance le 02/12/2026 (rédaction en
 * vigueur depuis le 25/12/2025).
 * Décision du 02/12/2026 (PR 927, point 1) : la liste s'ouvre sur une ligne vide (avant elle s'ouvrait sur la LRE, qu'on
 * pouvait donc choisir sans y penser), et le champ occupe toute la largeur de la fenêtre.
 */

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
      </ToastContext.Provider>,
    )
  })
}

const ouvrirConvocation = (): HTMLElement => {
  fireEvent.click(screen.getAllByRole('button', { name: /Convoquer l'AG/ })[0])
  return screen.getByRole('dialog')
}

const listeModeEnvoi = (boite: HTMLElement) => within(boite).getByLabelText(/Mode d'envoi/) as HTMLSelectElement

afterEach(cleanup)

describe('F17 — liste « Mode d’envoi » de la convocation de l’AG', () => {
  it('propose une ligne vide, puis les quatre choix de la décision, dans l’ordre', async () => {
    await rendre(<AgElectiveModule />)
    const boite = ouvrirConvocation()
    const options = Array.from(listeModeEnvoi(boite).options).map((o) => o.textContent)
    expect(options).toEqual([
      '',
      'Voie électronique : LRE (D. 1967 art. 64, 1°)',
      'Voie électronique : prestataire qualifié (art. 64, 2°)',
      'LRAR (voie postale demandée, art. 64-1)',
      'Remise contre émargement (art. 64-3)',
    ])
    expect(boite.textContent).not.toMatch(/accord exprès/)
  })

  it('s’ouvre sur la ligne vide, aussi après un choix et une réouverture', async () => {
    await rendre(<AgElectiveModule />)
    const boite = ouvrirConvocation()
    expect(listeModeEnvoi(boite).value).toBe('')
    expect(listeModeEnvoi(boite).selectedIndex).toBe(0)
    fireEvent.change(listeModeEnvoi(boite), { target: { value: 'Remise contre émargement (art. 64-3)' } })
    expect(listeModeEnvoi(boite).value).toBe('Remise contre émargement (art. 64-3)')
    fireEvent.click(within(boite).getByRole('button', { name: 'Annuler' }))
    expect(listeModeEnvoi(ouvrirConvocation()).value).toBe('')
  })

  it('le champ occupe toute la largeur ; « Délai de convocation » passe dessous, en demi-largeur', async () => {
    await rendre(<AgElectiveModule />)
    const boite = ouvrirConvocation()
    const champs = Array.from(boite.querySelectorAll('.field')).map((champ) => [
      champ.querySelector('label')?.textContent?.replaceAll('*', ''),
      champ.classList.contains('field-full'),
    ])
    expect(champs).toEqual([
      ['Copropriété', true],
      ["Date de l'assemblée", false],
      ['Lieu', false],
      ["Mode d'envoi", true],
      ['Délai de convocation', false],
      ['Observations', true],
    ])
  })

  it('l’en-tête de voie-notification.ts porte la décision, et plus la question', () => {
    const { texte } = enTeteDuModule('voie-notification')
    expect(texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F17\)/)
    expect(texte).toMatch(/« Voie électronique : LRE \(D\. 1967 art\. 64, 1°\) », « Voie électronique : prestataire qualifié \(art\. 64, 2°\) », « LRAR \(voie postale demandée, art\. 64-1\) », « Remise contre émargement \(art\. 64-3\) »/)
    expect(texte).not.toMatch(/est à revoir avec/)
    // La seule question encore ouverte de cet en-tête est close : plus aucune marque rouge.
    expect(texte).not.toMatch(/🔴/)
  })
})
