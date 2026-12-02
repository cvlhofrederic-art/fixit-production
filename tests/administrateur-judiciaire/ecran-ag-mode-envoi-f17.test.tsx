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

afterEach(cleanup)

describe('F17 — liste « Mode d’envoi » de la convocation de l’AG', () => {
  it('propose les quatre choix de la décision, dans l’ordre', async () => {
    await rendre(<AgElectiveModule />)
    fireEvent.click(screen.getAllByRole('button', { name: /Convoquer l'AG/ })[0])
    const boite = screen.getByRole('dialog')
    const liste = within(boite).getByLabelText(/Mode d'envoi/) as HTMLSelectElement
    const options = Array.from(liste.options).map((o) => o.textContent)
    expect(options).toEqual([
      'Voie électronique : LRE (D. 1967 art. 64, 1°)',
      'Voie électronique : prestataire qualifié (art. 64, 2°)',
      'LRAR (voie postale demandée, art. 64-1)',
      'Remise contre émargement (art. 64-3)',
    ])
    expect(boite.textContent).not.toMatch(/accord exprès/)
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
