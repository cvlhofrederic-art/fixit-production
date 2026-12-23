// tests/lib/btp-documents-obra.test.ts — règles pures des documents d'obra pour l'équipe (18/12/2026) : catégories,
// chemin de rangement et sa garde, ce que l'écran reçoit, ordre et regroupement, titres. Données fictives.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CATEGORIES_DOCUMENT_OBRA,
  LIBELLES_CATEGORIE_OBRA,
  cheminDeLObra,
  cheminDocumentObra,
  comparerDocumentsObra,
  documentObraPourEcran,
  documentsParCategorie,
  estCategorieDocumentObra,
  extensionDocumentObra,
  tailleDocumentObra,
  titreParDefautObra,
  titreSaisiObra,
  type DocumentObraEcran,
  type LigneDocumentObra,
} from '@/lib/btp/documents-obra'
import { tailleLisible } from '@/lib/btp/documents-salaries'

const SOCIETE = '11111111-1111-4111-8111-111111111111'
const OBRA = '22222222-2222-4222-8222-222222222222'
const AUTRE_OBRA = '33333333-3333-4333-8333-333333333333'
const DOC = '44444444-4444-4444-8444-444444444444'

const ligne: LigneDocumentObra = {
  id: DOC, owner_id: SOCIETE, chantier_id: OBRA, categorie: 'materiais', titre: 'Lista de materiais',
  chemin: `${SOCIETE}/${OBRA}_${DOC}.pdf`, nom_fichier: 'lista.pdf', type_mime: 'application/pdf', taille: 2048,
  depose_par: SOCIETE, created_at: '2026-12-18T10:00:00.000Z',
}

const doc = (id: string, categorie: DocumentObraEcran['categorie'], creeLe: string): DocumentObraEcran =>
  ({ id, chantierId: OBRA, categorie, titre: id, nomFichier: `${id}.pdf`, typeMime: 'application/pdf', taille: 1, creeLe })

describe('catégories', () => {
  it('quatre catégories, chacune libellée en portugais et en français', () => {
    expect([...CATEGORIES_DOCUMENT_OBRA]).toEqual(['materiais', 'planeamento', 'fichas_tecnicas', 'outro'])
    for (const c of CATEGORIES_DOCUMENT_OBRA) expect(LIBELLES_CATEGORIE_OBRA[c].pt && LIBELLES_CATEGORIE_OBRA[c].fr).toBeTruthy()
    expect(LIBELLES_CATEGORIE_OBRA.materiais.pt).toBe('Materiais a comprar')
  })
  it('estCategorieDocumentObra refuse tout le reste', () => {
    expect(estCategorieDocumentObra('planeamento')).toBe(true)
    for (const v of ['fiche_paie', '', 'MATERIAIS', null, 3, '__proto__', 'toString']) expect(estCategorieDocumentObra(v)).toBe(false)
  })
})

describe('chemin de rangement', () => {
  it('{société}/{obra}_{document}.{ext}, à plat, identifiants contrôlés', () => {
    expect(cheminDocumentObra(SOCIETE, OBRA, DOC, 'pdf')).toBe(`${SOCIETE}/${OBRA}_${DOC}.pdf`)
    expect(() => cheminDocumentObra('../x', OBRA, DOC, 'pdf')).toThrow()
    expect(() => cheminDocumentObra(SOCIETE, 'obra', DOC, 'pdf')).toThrow()
    expect(() => cheminDocumentObra(SOCIETE, OBRA, DOC, 'gif')).toThrow()
  })
  it('garde : seul un chemin rangé sous cette société et cette obra passe', () => {
    expect(cheminDeLObra(ligne.chemin, SOCIETE, OBRA)).toBe(true)
    expect(cheminDeLObra(ligne.chemin, SOCIETE, AUTRE_OBRA)).toBe(false)
    expect(cheminDeLObra(ligne.chemin, AUTRE_OBRA, OBRA)).toBe(false)
    for (const chemin of [`${SOCIETE}/../${OBRA}_${DOC}.pdf`, `${SOCIETE}\\${OBRA}_${DOC}.pdf`, `${SOCIETE}/${OBRA}_${DOC}.exe`,
      `${SOCIETE}/x/${OBRA}_${DOC}.pdf`, `${SOCIETE}/${OBRA}/${DOC}.pdf`, `${SOCIETE}/${OBRA}_${DOC}_x.pdf`, `${SOCIETE}/${AUTRE_OBRA}_${DOC}.pdf`, null, 42]) {
      expect(cheminDeLObra(chemin, SOCIETE, OBRA)).toBe(false)
    }
  })
  it('extensions des seuls types admis (le GIF est refusé)', () => {
    expect(extensionDocumentObra('image/jpeg')).toBe('jpg')
    expect(extensionDocumentObra('image/gif')).toBeUndefined()
    expect(extensionDocumentObra('toString')).toBeUndefined()
  })
})

describe('documentObraPourEcran', () => {
  it('ni chemin de stockage, ni société, ni auteur du dépôt', () => {
    const ecran = documentObraPourEcran(ligne)
    expect(ecran).toEqual({
      id: DOC, chantierId: OBRA, categorie: 'materiais', titre: 'Lista de materiais', nomFichier: 'lista.pdf',
      typeMime: 'application/pdf', taille: 2048, creeLe: '2026-12-18T10:00:00.000Z',
    })
    expect(JSON.stringify(ecran)).not.toContain(SOCIETE)
  })
  it('catégorie inconnue en base : « outro »', () => {
    expect(documentObraPourEcran({ ...ligne, categorie: 'autre' }).categorie).toBe('outro')
  })
})

describe('ordre et regroupement', () => {
  it('catégories dans leur ordre, puis le plus récent d’abord ; catégorie vide absente', () => {
    const documents = [
      doc('fiche', 'fichas_tecnicas', '2026-12-10'),
      doc('mat-ancien', 'materiais', '2026-12-01'),
      doc('mat-recent', 'materiais', '2026-12-15'),
      doc('autre', 'outro', '2026-12-17'),
    ]
    expect(documents.slice().sort(comparerDocumentsObra).map(d => d.id)).toEqual(['mat-recent', 'mat-ancien', 'fiche', 'autre'])
    expect(documentsParCategorie(documents).map(g => [g.categorie, g.documents.map(d => d.id)])).toEqual([
      ['materiais', ['mat-recent', 'mat-ancien']],
      ['fichas_tecnicas', ['fiche']],
      ['outro', ['autre']],
    ])
  })
})

describe('titres', () => {
  it('titre saisi : nettoyé, refusé s’il est trop long ou porte un caractère invisible', () => {
    expect(titreSaisiObra('  Planta   do  piso 1 ')).toBe('Planta do piso 1')
    expect(titreSaisiObra(undefined)).toBe('')
    expect(titreSaisiObra('x'.repeat(121))).toBeNull()
    expect(titreSaisiObra('Fatura\u202Efdp.exe')).toBeNull()
    expect(titreSaisiObra(12)).toBeNull()
  })
  it('sans titre : le nom du fichier sans son extension, sinon la catégorie', () => {
    expect(titreParDefautObra('Ficha_tecnica_cimento.pdf', 'fichas_tecnicas', true)).toBe('Ficha tecnica cimento')
    expect(titreParDefautObra('.pdf', 'materiais', true)).toBe('Materiais a comprar')
    expect(titreParDefautObra('', 'planeamento', false)).toBe('Planning')
  })
})

describe('taille lisible', () => {
  it('même texte que les documents des salariés (o, Ko, Mo en français ; B, KB, MB en portugais ; virgule)', () => {
    for (const octets of [0, 1, 1023, 1024, 1536, 2048, 1024 * 1024 - 1, 1024 * 1024, 2.5 * 1024 * 1024, 10 * 1024 * 1024]) {
      for (const isPt of [true, false]) expect(tailleDocumentObra(octets, isPt), `${octets} ${isPt}`).toBe(tailleLisible(octets, isPt))
    }
    expect(tailleDocumentObra(2.5 * 1024 * 1024, true)).toBe('2,5 MB')
    expect(tailleDocumentObra(2048, false)).toBe('2 Ko')
  })
})

describe('module pur, importable par l’appli Vitfix Equipa (iOS 15.0, ES2020)', () => {
  const source = readFileSync(join(process.cwd(), 'lib/btp/documents-obra.ts'), 'utf8')
  it('aucun import ni réexport (ni zod, ni next, ni supabase) et aucune API arrivée après Safari 15.0', () => {
    expect(source).not.toMatch(/^\s*import\s/m)
    expect(source).not.toMatch(/^\s*export\s[^\n]*\sfrom\s/m)
    for (const api of ['.at(', 'Object.hasOwn', 'structuredClone', 'findLast', 'replaceAll', 'toSorted', 'toReversed', 'toSpliced', 'Object.groupBy']) {
      expect(source, api).not.toContain(api)
    }
    // Regex à rebours : erreur de syntaxe avant Safari 16.4, le paquet entier de l'appli ne se chargerait plus.
    expect(source).not.toMatch(/\(\?<[=!]/)
  })
})
