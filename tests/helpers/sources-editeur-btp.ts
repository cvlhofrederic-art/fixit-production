// Texte de l'éditeur de devis et de factures BTP, pour les essais qui contrôlent le code lui-même : l'écran et sa
// logique (hooks/dashboard/devis-btp/), où qu'une règle soit rangée.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const HOOKS = 'hooks/dashboard/devis-btp'

/** Fichiers de l'éditeur : un nouveau hook y entre de lui-même. */
export const FICHIERS_EDITEUR_BTP: string[] = [
  'components/DevisFactureFormBTP.tsx',
  'lib/btp/editeur-devis.ts',
  ...(existsSync(join(process.cwd(), HOOKS)) ? readdirSync(join(process.cwd(), HOOKS)).map((f) => `${HOOKS}/${f}`) : []),
]

/** Leur texte bout à bout, l'écran d'abord. */
export const sourceEditeurBtp = (): string => FICHIERS_EDITEUR_BTP.map((f) => readFileSync(join(process.cwd(), f), 'utf8')).join('\n')
