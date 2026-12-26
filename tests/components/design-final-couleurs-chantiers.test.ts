// Couleur d'un chantier (design final, lot 2) : la même au planning, au pointage et dans l'agenda, tant que le chantier existe.
import { describe, expect, it } from 'vitest'
import { COULEURS_DES_CHANTIERS, couleursDesChantiers } from '@/components/dashboard/final/commun/couleurs-chantiers'

const obra = (rang: number) => ({ id: `obra-${rang}`, created_at: new Date(Date.UTC(2026, 0, rang)).toISOString() })
const valeurs = COULEURS_DES_CHANTIERS.map(({ valeur }) => valeur)

describe('couleursDesChantiers', () => {
  it('donne les dix couleurs dans l’ordre de création, quel que soit l’ordre de la liste, puis recommence', () => {
    const obras = Array.from({ length: 12 }, (_, i) => obra(i + 1))
    const couleurs = couleursDesChantiers([...obras].reverse())
    expect(obras.map(({ id }) => couleurs.get(id))).toEqual([...valeurs, valeurs[0], valeurs[1]])
  })

  it('un chantier garde sa couleur quand un nouveau s’ajoute', () => {
    const avant = couleursDesChantiers([obra(1), obra(2)])
    const apres = couleursDesChantiers([obra(3), obra(2), obra(1)])
    expect([apres.get('obra-1'), apres.get('obra-2')]).toEqual([avant.get('obra-1'), avant.get('obra-2')])
    expect(new Set(apres.values()).size).toBe(3)
  })

  it('dix couleurs toutes différentes, nommées dans les deux langues', () => {
    expect(new Set(valeurs).size).toBe(10)
    expect(new Set(COULEURS_DES_CHANTIERS.map(({ pt }) => pt)).size).toBe(10)
    expect(new Set(COULEURS_DES_CHANTIERS.map(({ fr }) => fr)).size).toBe(10)
  })
})
