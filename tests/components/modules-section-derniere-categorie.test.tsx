// tests/components/modules-section-derniere-categorie.test.tsx
//
// Page « Módulos » (components/dashboard/ModulesSection.tsx) : la dernière rubrique pouvait être supprimée
// (défaut constaté le 06/12/2026 sur origin/main). Sans aucune rubrique, le menu latéral de la société BTP retombait
// sur l'ancien menu figé, et les modules de la rubrique supprimée disparaissaient de la page.
// Société BTP : la dernière rubrique ne se supprime plus. Artisan : inchangé (règle n° 1 ; son menu ne lit pas les
// rubriques), défaut signalé à Frédéric.

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook } from '@testing-library/react'

vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle }),
  useLocale: () => 'pt',
}))

import ModulesSection from '@/components/dashboard/ModulesSection'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { buildDefaultCategories, type ModCategory } from '@/hooks/useModuleCategories'

afterEach(() => cleanup())

function monter(orgRole: 'pro_societe' | 'artisan', nombreDeRubriques: number) {
  const { result } = renderHook(() => useModulesConfig('artisan-test', (cle: string) => cle, true))
  const modules = result.current.ALL_MODULES
  const categories = buildDefaultCategories(modules).slice(0, nombreDeRubriques)
  const setCategories = vi.fn<(suivantes: ModCategory[]) => void>()
  const vue = render(
    <ModulesSection
      orgRole={orgRole}
      ALL_MODULES={modules}
      modulesConfig={modules.map((m, i) => ({ id: m.id, enabled: true, order: i }))}
      saveModulesConfig={vi.fn()}
      reorderModuleTo={vi.fn()}
      categories={categories}
      setCategories={setCategories}
    />,
  )
  const boutons = [...vue.container.querySelectorAll<HTMLButtonElement>('.mc-cat-del')]
  return { ...vue, categories, setCategories, boutons }
}

describe('page Módulos — dernière rubrique', () => {
  it('société BTP : la dernière rubrique ne se supprime pas, le bouton le dit', () => {
    const { boutons, setCategories } = monter('pro_societe', 1)
    expect(boutons).toHaveLength(1)
    expect(boutons[0].disabled).toBe(true)
    expect(boutons[0].title).toBe('Mantenha pelo menos uma categoria')
    fireEvent.click(boutons[0])
    expect(setCategories).not.toHaveBeenCalled()
  })

  it('société BTP : avec deux rubriques, supprimer l’une verse ses modules dans l’autre', () => {
    const { boutons, setCategories, categories } = monter('pro_societe', 2)
    expect(boutons.every(bouton => !bouton.disabled)).toBe(true)
    expect(boutons[1].title).toBe('Eliminar a categoria')
    fireEvent.click(boutons[1])
    const suivantes = setCategories.mock.calls.at(-1)?.[0]
    expect(suivantes).toHaveLength(1)
    expect(suivantes?.[0].id).toBe(categories[0].id)
    expect(suivantes?.[0].modules.map(m => m.id)).toEqual([...categories[0].modules, ...categories[1].modules].map(m => m.id))
  })

  it('artisan : inchangé (règle n° 1), la dernière rubrique se supprime encore', () => {
    const { boutons, setCategories } = monter('artisan', 1)
    expect(boutons[0].disabled).toBe(false)
    fireEvent.click(boutons[0])
    expect(setCategories).toHaveBeenLastCalledWith([])
  })
})
