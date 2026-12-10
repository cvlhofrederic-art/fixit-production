// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFName } from 'pdf-lib'
import { lirePdf, type Texte } from '../helpers/lecture-pdf'
import {
  CASES_CONSTAT_DDE, DECALAGE_B_CONSTAT_DDE, NOM_FICHIER_CONSTAT_DDE, ZONES_CONSTAT_DDE, ecrireOperationsConstatDde, texteEcrivableConstatDde,
  type OperationConstatDde, type SignaturesConstatDde,
} from '@/lib/vitfixsignal/constat-dde/pdf'

// Décision du 07/12/2026 : le document est le modèle d'origine rempli (trois exemplaires), sans logo, sans page de
// garde ; aucune métadonnée ni nom de fichier ne porte le jeton, le numéro du signalement ou le cabinet.

const MODELE = readFileSync(join(process.cwd(), 'public/modeles/constat-amiable-degat-des-eaux.pdf'))
/** PNG 1 × 1 transparent (signature de test). */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const texte = (cle: string, zone: string, valeur: string, dx = 0): OperationConstatDde => ({ genre: 'texte', cle, zone, texte: valeur, dx })
const kase = (groupe: string, valeur: string, dx = 0): OperationConstatDde => ({ genre: 'case', groupe, valeur, dx })
const B_TEXTE = DECALAGE_B_CONSTAT_DDE.texte
const B_CASE = DECALAGE_B_CONSTAT_DDE.cases

/** Plan écrit à la main (données fictives) : textes des deux parties, cases, dates. */
const PLAN: OperationConstatDde[] = [
  texte('adresse', 'adresse', 'Résidence Les Tilleuls, 12 rue Fictive, 75000 Paris'),
  { genre: 'date-sinistre', jour: '01', mois: '12', annee: '2026' },
  kase('type', 'copro'),
  texte('syndic', 'syndic', 'Cabinet Exemple, 1 place Fictive, 75000 Paris'),
  texte('A_nom', 'nom', 'Camille Exemple'), texte('A_proprio', 'proprio', 'Propriétaire Fictif'),
  kase('qual', 'loc'), kase('dom', 'oui'),
  texte('B_nom', 'nom', 'Voisin Fictif', B_TEXTE), kase('qual', 'prop', B_CASE), kase('occ', 'occ', B_CASE),
  kase('nat', 'canal'), kase('nat', 'autre'), kase('canal1', 'privative'),
  texte('faita', 'faita', 'Paris'),
  { genre: 'date-signature', texte: '07/12/2026' },
]
const ecrire = (operations: readonly OperationConstatDde[], signatures: SignaturesConstatDde = {}) =>
  ecrireOperationsConstatDde(operations, signatures, new Uint8Array(MODELE))

const trouver = (page: Texte[], texte: string): Texte | undefined => page.find((m) => m.str.includes(texte))

describe('constat dégât des eaux : positions sur le modèle', () => {
  it('chaque zone et chaque case du plan existe dans les tables, la partie B est décalée vers la droite', () => {
    for (const o of PLAN) {
      if (o.genre === 'texte') expect(ZONES_CONSTAT_DDE[o.zone], o.cle).toBeDefined()
      if (o.genre === 'case') expect(CASES_CONSTAT_DDE[o.groupe]?.[o.valeur], `${o.groupe}=${o.valeur}`).toBeDefined()
    }
    expect(B_TEXTE).toBe(270.5)
    expect(B_CASE).toBe(270.6)
  })
})

describe('constat dégât des eaux : document produit', () => {
  it('le modèle rempli garde ses trois exemplaires et porte les réponses sur chacun, aux positions du modèle', async () => {
    const { octets, coupes } = await ecrire(PLAN, { A: PNG })
    expect(coupes).toEqual([])
    const pages = await lirePdf(octets)
    const vierges = await lirePdf(new Uint8Array(MODELE))
    expect(pages).toHaveLength(3)
    for (const [i, page] of pages.entries()) {
      const nomA = trouver(page, 'Camille Exemple')
      const nomB = trouver(page, 'Voisin Fictif')
      expect(nomA?.x).toBeCloseTo(108, 0)
      expect(nomB?.x).toBeCloseTo(378.5, 0)
      expect(nomA?.y).toBeCloseTo(nomB?.y ?? 0, 1)
      expect(trouver(page, 'Cabinet Exemple')).toBeDefined()
      expect(trouver(page, '07/12/2026')).toBeDefined()
      expect(trouver(page, 'Propriétaire Fictif')).toBeDefined()
      // Le texte du modèle est toujours là, en entier.
      expect(page.length).toBeGreaterThan(vierges[i].length)
      for (const m of vierges[i].slice(0, 40)) expect(page.some((x) => x.str === m.str && Math.abs(x.x - m.x) < 0.01 && Math.abs(x.y - m.y) < 0.01)).toBe(true)
    }
  }, 60_000)

  it('ni logo ni image ajoutée sans signature ; une image par signature tracée', async () => {
    const nbImages = async (octets: Uint8Array): Promise<number> => {
      const doc = await PDFDocument.load(octets)
      return doc.context.enumerateIndirectObjects().filter(([, objet]) => String(objet).includes('/Subtype /Image')).length
    }
    const base = await nbImages(new Uint8Array(MODELE))
    expect(await nbImages((await ecrire(PLAN)).octets)).toBe(base)
    expect(await nbImages((await ecrire(PLAN, { A: PNG, B: null })).octets)).toBeGreaterThan(base)
  })

  it('métadonnées neutres : ni jeton, ni numéro, ni cabinet, ni nom ; sujet et bloc XMP du modèle retirés', async () => {
    const doc = await PDFDocument.load((await ecrire(PLAN)).octets, { updateMetadata: false })
    expect(doc.getTitle()).toBe('Constat amiable dégât des eaux')
    expect(doc.getAuthor() ?? '').toBe('')
    expect(doc.getSubject() ?? '').toBe('')
    expect(doc.getKeywords() ?? '').toBe('')
    expect(doc.getCreator()).toBe('Vitfix Signal')
    expect(doc.getProducer()).toBe('Vitfix Signal')
    expect(doc.catalog.get(PDFName.of('Metadata'))).toBeUndefined()
    expect(NOM_FICHIER_CONSTAT_DDE).toBe('constat-amiable-degat-des-eaux.pdf')
  })

  it('texte trop long ou caractères inconnus de la police : le document est créé quand même', async () => {
    const { octets } = await ecrire([
      texte('adresse', 'adresse', `${'Résidence très longue '.repeat(30)} 😀 œuvre`), texte('A_nom', 'nom', 'Имя 名前 Exemple'), texte('syndic', 'syndic', 'x'.repeat(300)),
    ])
    const [page] = await lirePdf(octets)
    expect(trouver(page, 'Exemple')).toBeDefined()
    expect(trouver(page, 'Résidence très longue')).toBeDefined()
  }, 60_000)

  it('lettres que la police du modèle ne connaît pas : écrites sans leur signe, jamais retirées en silence', async () => {
    // Noms fictifs, avec des lettres turques, roumaines, polonaises, vietnamiennes, croates.
    const { octets } = await ecrire([
      texte('A_nom', 'nom', 'Şahin Yağız Işık'), texte('A_assureur', 'assureur', 'Țăranu Ștefan'),
      texte('B_nom', 'nom', 'Łukasz Wałęsa', B_TEXTE), texte('B_assureur', 'assureur', 'Nguyễn Đặng', B_TEXTE), texte('faita', 'faita', 'Đakovo'),
    ])
    const [page] = await lirePdf(octets)
    const ecrit = page.map((m) => m.str).join(' | ')
    for (const attendu of ['Sahin Yagiz Isik', 'Taranu Stefan', 'Lukasz Walesa', 'Nguyen Dang', 'Dakovo']) expect(ecrit).toContain(attendu)
  }, 60_000)

  it('la police écrit déjà œ, les tirets longs, l’apostrophe courbe et les points de suspension : ils restent tels quels', () => {
    const sait = (c: string) => c !== 'ş' && c !== 'ı' && c !== '😀' && c !== '名'
    expect(texteEcrivableConstatDde('Cœur – l’été… à  Noël', sait)).toBe('Cœur – l’été… à Noël')
    // Repli : signe retiré, puis petite table ; en dernier recours seulement, le caractère est retiré.
    expect(texteEcrivableConstatDde('ışık 😀 名 fin', sait)).toBe('isik fin')
  })

  it('réponse trop longue pour sa case : le document est créé, et les champs coupés sont rendus', async () => {
    const long = 'Compagnie Fictive d’Assurances Mutuelles du Grand Ouest et du Centre'
    const { octets, coupes } = await ecrire([
      texte('A_nom', 'nom', 'Camille Exemple'), texte('A_assureur', 'assureur', long),
      texte('A_agent', 'agent', 'Cabinet de courtage fictif Exemple et Associés'),
      texte('B_contrat', 'contrat', 'CONTRAT-0000-1111-2222-3333-4444-5555', B_TEXTE), texte('rechqui', 'rechqui', 'x'.repeat(100)),
      // Zone de plusieurs lignes, texte court : rien n'est coupé.
      texte('adresse', 'adresse', '12 rue Fictive, 75000 Paris'),
    ])
    expect(coupes).toEqual(['A_assureur', 'A_agent', 'B_contrat', 'rechqui'])
    const [page] = await lirePdf(octets)
    expect(trouver(page, 'Compagnie Fictive')).toBeDefined()
    expect(trouver(page, long)).toBeUndefined()
  }, 60_000)

  it('modèle illisible ou signature illisible : un code, jamais la valeur saisie', async () => {
    await expect(ecrireOperationsConstatDde(PLAN, {}, new Uint8Array([1, 2, 3]))).rejects.toThrow(/^constat_non_cree$/)
    await expect(ecrire(PLAN, { A: 'data:image/png;base64,AAAA' })).rejects.toThrow(/^constat_non_cree$/)
  })
})

describe('constat dégât des eaux : écriture d’une liste d’opérations', () => {
  it('le plan écrit sur les trois exemplaires, avec la signature : mêmes textes sur chacun, une coupe signalée par sa clé', async () => {
    const plan = [...PLAN, texte('A_assureur', 'assureur', 'Compagnie Fictive d’Assurances Mutuelles du Grand Ouest et du Centre')]
    const ecrit = await ecrire(plan, { A: PNG, B: PNG })
    expect(ecrit.coupes).toEqual(['A_assureur'])
    const pages = await lirePdf(ecrit.octets)
    expect(pages).toHaveLength(3)
    for (const page of pages) expect(trouver(page, 'Camille Exemple')).toBeDefined()
  }, 60_000)

  it('aucune opération : aucun texte ajouté au modèle', async () => {
    const { octets, coupes } = await ecrireOperationsConstatDde([], {}, new Uint8Array(MODELE))
    expect(coupes).toEqual([])
    expect(await lirePdf(octets)).toEqual(await lirePdf(new Uint8Array(MODELE)))
  }, 60_000)

  it('date des signatures reçue telle quelle : réduite à ce que la police sait écrire, comme les autres textes', async () => {
    const { octets } = await ecrireOperationsConstatDde([{ genre: 'date-signature', texte: 'Le 9 décembre 😀' }], {}, new Uint8Array(MODELE))
    const [page] = await lirePdf(octets)
    expect(trouver(page, 'Le 9 décembre')?.x).toBeCloseTo(56, 0)
  }, 60_000)
})
