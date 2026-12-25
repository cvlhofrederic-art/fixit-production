// Fuseau figé avant tout import de date ; base locale simulée (fake-indexeddb).
import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { chargerModules, compter, dechargerModules, m, patienter } from './aide-lots-ecran'

/**
 * Écran « Lots & copropriétaires » en démonstration (décision du 18/12/2026) : l'écran d'origine, simulé, inchangé ;
 * aucune table écrite ; aucun bouton de l'écran en données réelles.
 */

// Délai large : le chargement des modules de l'écran dépasse 10 s quand toute la suite tourne.
beforeAll(() => chargerModules('demo'), 60_000)
afterAll(() => dechargerModules())
afterEach(() => cleanup())

describe('mode démonstration', () => {
  it('affiche l’écran d’origine, n’écrit rien et ne propose aucune action de l’écran réel', async () => {
    const { ajDb, LotsCoproprietairesModule } = m()
    await ajDb.open()
    const avant = await compter()
    await act(async () => {
      render(createElement(LotsCoproprietairesModule))
    })
    await patienter()
    expect(screen.getByRole('heading', { name: 'Lots & copropriétaires' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Ajouter un copropriétaire/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Exporter/ })).toBeTruthy()
    for (const nom of ['Saisir un lot', 'Saisir une clé', 'Reprendre les fiches de toutes les copropriétés'])
      expect(screen.queryByRole('button', { name: nom })).toBeNull()
    expect(screen.queryByRole('tab', { name: /Clés de répartition/ })).toBeNull()
    expect(await compter()).toEqual(avant)
  })
})
