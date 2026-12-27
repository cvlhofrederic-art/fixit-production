import { describe, expect, it } from 'vitest'
import { REGISTRE_ECRANS, statutEcran } from '@/components/administrateur-judiciaire/modules/registry'
import { LIBELLES_ROUTES, SECTIONS_NAVIGATION } from '@/components/administrateur-judiciaire/shell/nav-config'

/**
 * Entrée « Sauvegarde » du groupe « Compte » (décision du 16/12/2026 du responsable du projet) : entre « Mes modules »
 * et « Paramètres » ; pastille « Données réelles » en mode réel, « Démonstration » en démonstration (l'écran n'y
 * exporte ni n'importe rien).
 */
describe('écran « Sauvegarde » dans le menu', () => {
  it('groupe « Compte » : Mes modules, Sauvegarde, Paramètres, Déconnexion', () => {
    const compte = SECTIONS_NAVIGATION.find((section) => section.title === 'Compte')
    expect(compte?.items.map((entree) => [entree[0], entree[1], entree[2]])).toEqual([
      ['modules', 'Mes modules', 'puzzle'],
      ['sauvegarde', 'Sauvegarde', 'download'],
      ['parametres', 'Paramètres', 'cog'],
      ['logout', 'Déconnexion', 'logout'],
    ])
    expect(LIBELLES_ROUTES.sauvegarde).toBe('Sauvegarde')
    expect(Object.keys(LIBELLES_ROUTES)).toHaveLength(77)
  })

  it('écran enregistré ; statut « reel » en données réelles, « demo » en démonstration', () => {
    expect(REGISTRE_ECRANS.sauvegarde).toBeDefined()
    expect(statutEcran('sauvegarde', 'reel')).toBe('reel')
    expect(statutEcran('sauvegarde', 'demo')).toBe('demo')
  })
})
