import { describe, expect, it } from 'vitest'
import { statutEcran, STATUTS_ECRANS } from '@/components/administrateur-judiciaire/modules/registry'
import { SECTIONS_NAVIGATION } from '@/components/administrateur-judiciaire/shell/nav-config'
import { porteeRoute } from '@/lib/administrateur-judiciaire/domain/selection-copropriete'

/**
 * Écran « Lots & copropriétaires » au registre (décision du 18/12/2026) : « Données réelles » dans ce mode, simulé en
 * démonstration ; son entrée de menu et sa portée ne changent pas. Aucun nombre total de routes n'est contrôlé ici.
 */
describe('écran Lots & copropriétaires : registre et navigation', () => {
  it('statut « reel » en données réelles, « demo » en démonstration', () => {
    expect(statutEcran('lots', 'reel')).toBe('reel')
    expect(statutEcran('lots', 'demo')).toBe('demo')
    expect(STATUTS_ECRANS.simulesEnDemonstration).toContain('lots')
  })

  it('les écrans déjà branchés gardent leur statut', () => {
    for (const route of ['sinistres', 'appels']) {
      expect(statutEcran(route, 'reel')).toBe('reel')
      expect(statutEcran(route, 'demo')).toBe('demo')
    }
    expect(statutEcran('copros', 'demo')).toBe('reel')
  })

  it('entrée de menu inchangée dans « Patrimoine », portée « copro »', () => {
    const patrimoine = SECTIONS_NAVIGATION.find((section) => section.title === 'Patrimoine')
    expect(patrimoine?.items.find(([route]) => route === 'lots')).toEqual(['lots', 'Lots & copropriétaires', 'users'])
    expect(porteeRoute('lots')).toBe('copro')
  })
})
