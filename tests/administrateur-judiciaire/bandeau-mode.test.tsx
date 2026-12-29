import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Bandeau de mode (décision du 16/12/2026 du responsable du projet) : changer de mode n'efface plus rien ; en mode réel,
 * aucun bouton d'effacement ; une seule ligne (un texte, un bouton), comme avant.
 */

const rechargerPage = vi.fn()
vi.mock('@/lib/administrateur-judiciaire/recharger', () => ({ rechargerPage: () => rechargerPage() }))

const CLE_MODE = 'vitfix.aj.mode.v2'

async function monterBandeau(mode: 'reel' | 'demo') {
  vi.resetModules()
  localStorage.setItem(CLE_MODE, mode)
  const { ajDb } = await import('@/lib/administrateur-judiciaire/db/schema')
  await ajDb.table('lots').put({ id: `lot-${mode}` })
  const { DemoBanner } = await import('@/components/administrateur-judiciaire/shell/DemoBanner')
  render(<DemoBanner />)
  return ajDb
}

afterEach(() => {
  rechargerPage.mockClear()
  localStorage.clear()
})

describe('bandeau en démonstration', () => {
  it('un seul bouton ; deux clics : mode réel enregistré, page rechargée, rien n’est vidé', async () => {
    const ajDb = await monterBandeau('demo')
    const bandeau = screen.getByRole('status')
    expect(bandeau).toHaveClass('vfx-demo-banner')
    expect(bandeau).toHaveTextContent('MAQUETTE')
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(bandeau.querySelectorAll(':scope > span')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Passer aux données réelles' }))
    expect(rechargerPage).not.toHaveBeenCalled()
    const confirmer = screen.getByRole('button', { name: 'Confirmer : passer aux données réelles (la démonstration est conservée)' })
    expect(screen.queryByText(/vider|effacer/i)).toBeNull()
    fireEvent.click(confirmer)
    expect(localStorage.getItem(CLE_MODE)).toBe('reel')
    expect(rechargerPage).toHaveBeenCalledTimes(1)
    expect(await ajDb.table('lots').get('lot-demo')).toBeDefined()
  })

  it('quitter le bouton annule la confirmation', async () => {
    await monterBandeau('demo')
    fireEvent.click(screen.getByRole('button'))
    fireEvent.blur(screen.getByRole('button'))
    expect(screen.getByRole('button', { name: 'Passer aux données réelles' })).toBeInTheDocument()
  })
})

describe('bandeau en mode réel', () => {
  it('aucun bouton d’effacement ; « Revenir à la démonstration » ne vide rien', async () => {
    const ajDb = await monterBandeau('reel')
    const bandeau = screen.getByRole('status')
    expect(bandeau).toHaveTextContent('DONNÉES RÉELLES · date du jour, base locale de votre compte sur ce navigateur, sans donnée de démonstration')
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(bandeau.querySelectorAll(':scope > span')).toHaveLength(1)
    expect(screen.queryByText(/restaurer|effacer|vider/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à la démonstration' }))
    expect(screen.queryByText(/restaurer|effacer|vider/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer : ouvrir la démonstration (les données réelles sont conservées)' }))
    expect(localStorage.getItem(CLE_MODE)).toBe('demo')
    expect(rechargerPage).toHaveBeenCalledTimes(1)
    expect(await ajDb.table('lots').get('lot-reel')).toBeDefined()
  })
})
