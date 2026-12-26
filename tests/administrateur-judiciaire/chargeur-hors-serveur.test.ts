// @vitest-environment node
import { readFileSync } from 'node:fs'
import { minifySync, transformWithOxc } from 'vite'
import { expect, it } from 'vitest'

/**
 * L'application judiciaire ne tourne que dans le navigateur. Si son import() survit au build du serveur, tous ses écrans
 * partent dans le Worker Cloudflare (+3,3 Mio le 22/12/2026, pour 64 Mio au plus). Ce test refait ce que fait Next :
 * « typeof window » remplacé par sa valeur, puis code mort retiré.
 */

const CHARGEUR = 'components/administrateur-judiciaire/ChargeurApplication.tsx'

async function importsRestants(typeofWindow: 'undefined' | 'object'): Promise<string[]> {
  const define = { 'typeof window': JSON.stringify(typeofWindow) }
  const { code } = await transformWithOxc(readFileSync(CHARGEUR, 'utf8'), CHARGEUR, { define })
  // unused: false : comme Turbopack, garder les import() d'une fonction que plus rien n'appelle.
  const reduit = minifySync('chargeur.js', code, { mangle: false, compress: { unused: false } }).code
  return [...reduit.matchAll(/\bimport\(\s*[`"']([^`"']+)/g)].map((trouve) => trouve[1])
}

it('build du serveur : aucun import() de l’application ne reste', async () => {
  expect(await importsRestants('undefined')).toEqual([])
})

it('navigateur : l’application et sa base sont importées', async () => {
  expect(await importsRestants('object')).toEqual([
    './AdministrateurJudiciaireApp',
    '@/lib/administrateur-judiciaire/db/schema',
  ])
})
