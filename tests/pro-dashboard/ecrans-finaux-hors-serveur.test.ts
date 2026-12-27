// @vitest-environment node
/**
 * Le code des écrans du design final ne part pas dans le Worker Cloudflare (64 Mio au plus). Mesuré le 26/12/2026 avec
 * dix-huit écrans : 2,6 Mio de trop, et trente restaient à faire. Ils ne s'affichent qu'une fois le compte connu, dans le
 * navigateur : le serveur n'a pas à les connaître, ni par `page.tsx`, ni par la carte de préchargement du menu.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { estUnEcranFinal, PRECHARGEMENT_FINAL } from '@/components/dashboard/final/ecrans'
import { PRECHARGEMENT_SOCIETE } from '@/components/dashboard/menu-pro/prechargement'

describe('design final : rien dans le paquet du serveur', () => {
  it('le tableau de bord charge chaque écran final sans rendu serveur', () => {
    const source = readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/page.tsx'), 'utf8')
    const chargements = source.split('\n').filter((ligne) => ligne.includes("import('@/components/dashboard/final/"))
    expect(chargements.length).toBeGreaterThan(0)
    expect(chargements.filter((ligne) => !ligne.includes('ssr: false'))).toEqual([])
  })

  it('la carte de préchargement du menu ne nomme aucun écran final côté serveur', () => {
    expect(PRECHARGEMENT_FINAL).toEqual(PRECHARGEMENT_SOCIETE)
    expect(estUnEcranFinal('home')).toBe(false)
  })
})
