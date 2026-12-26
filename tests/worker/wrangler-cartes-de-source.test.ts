// Garde de wrangler.toml. Depuis wrangler 4.150 (4.160.1 dans ce dépôt depuis le 22/12/2026), wrangler produit et
// envoie les cartes de source du Worker tant que upload_source_maps n'est pas à false. La nôtre fait 67 MiB (mesuré le
// 04/11/2026) : le déploiement échouerait, et tous les suivants avec lui.
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

const RACINE = join(__dirname, '..', '..')

describe('wrangler.toml : aucune carte de source envoyée', () => {
  it('upload_source_maps = false, au niveau racine (avant la première section)', () => {
    const toml = readFileSync(join(RACINE, 'wrangler.toml'), 'utf8')
    const niveauRacine = toml.split(/^\[/m)[0]
    expect(niveauRacine).toMatch(/^upload_source_maps = false\s*$/m)
  })
})
