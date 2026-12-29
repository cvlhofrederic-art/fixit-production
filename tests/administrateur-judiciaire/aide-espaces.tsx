import 'fake-indexeddb/auto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import ts from 'typescript'
import { afterEach, beforeEach, vi } from 'vitest'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/** Aides communes aux tests des espaces (milliers, avant l'unité) : balayage des textes du code et écrans de démonstration. */

export const RACINE = resolve(__dirname, '../..')
export const DOSSIERS = ['components/administrateur-judiciaire', 'lib/administrateur-judiciaire']

/** Rend visibles les espaces d'un texte : « ⍽ » pour U+00A0, « ⎵ » pour U+202F, « · » pour l'espace ordinaire. */
export const espaces = (texte: string | null | undefined) =>
  (texte ?? '').replaceAll(' ', '⍽').replaceAll(' ', '⎵').replaceAll(' ', '·')

export function fichiersDuModule(dossier: string, trouves: string[] = []): string[] {
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) fichiersDuModule(chemin, trouves)
    else if (/\.tsx?$/.test(entree.name)) trouves.push(chemin)
  }
  return trouves
}

/** Textes affichables du code (chaînes, gabarits, texte JSX), commentaires exclus, avec leur ligne. */
export function textesDuCode(chemin: string): { ligne: number; texte: string }[] {
  const source = ts.createSourceFile(
    chemin,
    readFileSync(chemin, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    chemin.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const textes: { ligne: number; texte: string }[] = []
  const visiter = (noeud: ts.Node) => {
    if (
      ts.isStringLiteral(noeud) ||
      ts.isNoSubstitutionTemplateLiteral(noeud) ||
      ts.isTemplateHead(noeud) ||
      ts.isTemplateMiddle(noeud) ||
      ts.isTemplateTail(noeud) ||
      ts.isJsxText(noeud)
    )
      textes.push({ ligne: source.getLineAndCharacterOfPosition(noeud.getStart(source)).line + 1, texte: noeud.text })
    ts.forEachChild(noeud, visiter)
  }
  visiter(source)
  return textes
}

/** « fichier:ligne « extrait » » de chaque extrait de texte du code du module que `retenir` renvoie. */
export function extraitsDuCode(retenir: (texte: string) => string[]): string[] {
  const trouves: string[] = []
  for (const dossier of DOSSIERS)
    for (const chemin of fichiersDuModule(join(RACINE, dossier)))
      for (const { ligne, texte } of textesDuCode(chemin))
        for (const extrait of retenir(texte))
          trouves.push(`${relative(RACINE, chemin).split('\\').join('/')}:${ligne} « ${espaces(extrait)} »`)
  return trouves
}

/** Base de démonstration remplie avant chaque test, nettoyée après (à appeler au niveau du fichier de test). */
export function preparerBaseDemo() {
  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
    useSelectionDossier.setState({ code: null, coproprietaireId: null })
  })
  afterEach(() => {
    cleanup()
    useSelectionDossier.setState({ code: null, coproprietaireId: null })
  })
}

export function rendre(element: ReactElement) {
  render(
    <ToastContext.Provider value={{ push: vi.fn<ToastApi['push']>(() => undefined), dismiss: vi.fn() }}>
      {element}
    </ToastContext.Provider>,
  )
}
