/** Retour du téléphone ou du navigateur dans une vue ouverte à la place d'une liste (components/dashboard/final/commun/useRetourFerme.ts). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRetourFerme } from '@/components/dashboard/final/commun/useRetourFerme'

const attendre = () => act(async () => { await new Promise((fini) => { setTimeout(fini, 30) }) })
const reculer = async () => { window.history.back(); await attendre() }

const fermer = vi.fn()
/** Une vue refermée par Retour l'est par son propriétaire, comme dans un écran. */
const monter = () => {
  const vue = renderHook(({ ouverte }) => useRetourFerme(ouverte, fermer), { initialProps: { ouverte: false } })
  fermer.mockImplementation(() => { vue.rerender({ ouverte: false }) })
  return vue
}

beforeEach(() => {
  fermer.mockReset()
  window.history.pushState({ ecran: 'accueil' }, '')
  window.history.pushState({ ecran: 'liste' }, '')
})

describe('useRetourFerme', () => {
  it('Retour referme la vue et reste sur l’écran, à la même adresse ; le suivant le quitte', async () => {
    const vue = monter()
    const adresse = window.location.href
    vue.rerender({ ouverte: true })
    expect(window.location.href).toBe(adresse)
    await reculer()
    expect(fermer).toHaveBeenCalledTimes(1)
    expect(window.history.state).toEqual({ ecran: 'liste' })
    await reculer()
    expect(window.history.state).toEqual({ ecran: 'accueil' })
    expect(fermer).toHaveBeenCalledTimes(1)
  })

  it('refermée par son bouton : l’entrée posée est retirée', async () => {
    const vue = monter()
    const recul = vi.spyOn(window.history, 'go')
    vue.rerender({ ouverte: true })
    vue.rerender({ ouverte: false })
    await attendre()
    // Une seule fois : la seconde quitterait l'écran.
    expect(recul).toHaveBeenCalledTimes(1)
    recul.mockRestore()
    expect(window.history.state).toEqual({ ecran: 'liste' })
    expect(fermer).not.toHaveBeenCalled()
  })

  it('partie vers un autre écran : son entrée reste en place', async () => {
    const vue = monter()
    vue.rerender({ ouverte: true })
    window.history.pushState({ ecran: 'autre' }, '')
    vue.unmount()
    await attendre()
    expect(window.history.state).toEqual({ ecran: 'autre' })
  })

  it('de retour depuis un autre écran, la vue n’est plus là : son entrée est sautée, et la vue rouverte se referme encore par Retour', async () => {
    const vue = monter()
    vue.rerender({ ouverte: true })
    window.history.pushState({ ecran: 'autre' }, '')
    vue.unmount()
    await reculer()
    const retrouve = monter()
    await attendre()
    expect(window.history.state).toEqual({ ecran: 'liste' })
    retrouve.rerender({ ouverte: true })
    await reculer()
    expect(fermer).toHaveBeenCalledTimes(1)
    expect(window.history.state).toEqual({ ecran: 'liste' })
    await reculer()
    expect(window.history.state).toEqual({ ecran: 'accueil' })
  })

  it('une ancre de la page, dont l’état est vide, ne referme rien', () => {
    monter().rerender({ ouverte: true })
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: null })) })
    expect(fermer).not.toHaveBeenCalled()
  })

  describe('une vue en ouvre une autre', () => {
    const monterDeux = () => {
      let profondeur = 0
      const vue = renderHook(({ ouvertes }) => useRetourFerme(ouvertes, fermer), { initialProps: { ouvertes: 0 } })
      const passerA = (ouvertes: number) => { profondeur = ouvertes; vue.rerender({ ouvertes }) }
      fermer.mockImplementation(() => passerA(profondeur - 1))
      passerA(1)
      passerA(2)
      return passerA
    }

    it('chaque Retour en referme une, le suivant quitte l’écran', async () => {
      monterDeux()
      await reculer()
      expect(fermer).toHaveBeenCalledTimes(1)
      await reculer()
      expect(fermer).toHaveBeenCalledTimes(2)
      expect(window.history.state).toEqual({ ecran: 'liste' })
      await reculer()
      expect(fermer).toHaveBeenCalledTimes(2)
      expect(window.history.state).toEqual({ ecran: 'accueil' })
    })

    it('la seconde refermée par son bouton : Retour referme la première', async () => {
      const passerA = monterDeux()
      passerA(1)
      await attendre()
      expect(fermer).not.toHaveBeenCalled()
      await reculer()
      expect(fermer).toHaveBeenCalledTimes(1)
      expect(window.history.state).toEqual({ ecran: 'liste' })
    })

    it('les deux refermées d’un coup : leurs deux entrées partent', async () => {
      const passerA = monterDeux()
      passerA(0)
      await attendre()
      expect(fermer).not.toHaveBeenCalled()
      expect(window.history.state).toEqual({ ecran: 'liste' })
    })
  })
})
