import { describe, expect, it } from 'vitest'
import { ECRANS_PAR_ROUTE, statutEcran } from '@/components/administrateur-judiciaire/modules/registry'
import { LIBELLES_ROUTES, SECTIONS_NAVIGATION } from '@/components/administrateur-judiciaire/shell/nav-config'
import { comprendreDemandeFixy } from '@/lib/administrateur-judiciaire/domain/fixy/intentions'
import { porteeRoute } from '@/lib/administrateur-judiciaire/domain/selection-copropriete'

/**
 * Écran « Encaissements » enregistré dans le module (décision du 17/12/2026 du responsable du projet, point 6) : dans
 * « Comptabilité & finances », juste après « Banque & recouvrement » ; données réelles en mode réel, écran expliqué en
 * démonstration ; propre à une copropriété ; ouvert par Fixy sur demande explicite, sans changer les réponses existantes.
 */
describe('Encaissements — menu, registre et Fixy', () => {
  it('dans « Comptabilité & finances », juste après « Banque & recouvrement »', () => {
    const section = SECTIONS_NAVIGATION.find((s) => s.title === 'Comptabilité & finances')
    expect(section?.items.map(([route]) => route)).toEqual(['tresorerie', 'encaissements', 'compta', 'appels', 'impayes', 'fondsTravaux', 'openBanking', 'budget'])
    expect(section?.items[1]).toEqual(['encaissements', 'Encaissements', 'download'])
  })

  it('libellé de la route ; 78 routes', () => {
    expect(LIBELLES_ROUTES.encaissements).toBe('Encaissements')
    expect(Object.keys(LIBELLES_ROUTES)).toHaveLength(78)
  })

  it('écran au registre : données réelles en mode réel, démonstration expliquée en mode démonstration', () => {
    expect(Object.hasOwn(ECRANS_PAR_ROUTE, 'encaissements')).toBe(true)
    expect(statutEcran('encaissements', 'reel')).toBe('reel')
    expect(statutEcran('encaissements', 'demo')).toBe('demo')
  })

  // Contrôle de non-régression : « copro » est la portée de toute route hors cabinet, celle-ci ne doit pas en sortir.
  it('écran propre à une copropriété (portée par défaut, non-régression)', () => {
    expect(porteeRoute('encaissements')).toBe('copro')
  })

  it('Fixy ouvre l’écran sur demande ; les demandes voisines ne changent pas', () => {
    expect(comprendreDemandeFixy('ouvre les encaissements', [])).toMatchObject({ type: 'navigation', detail: 'encaissements' })
    expect(comprendreDemandeFixy('ouvre la banque', [])).toMatchObject({ type: 'navigation', detail: 'tresorerie' })
    expect(comprendreDemandeFixy('encaissements', [])).toMatchObject({ type: 'comptes', detail: null })
  })
})
