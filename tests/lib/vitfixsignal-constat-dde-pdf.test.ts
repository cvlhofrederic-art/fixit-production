// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFName } from 'pdf-lib'
import { lirePdf, type Texte } from '../helpers/lecture-pdf'
import { CHAMPS_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/formulaire'
import {
  CASES_CONSTAT_DDE, NOM_FICHIER_CONSTAT_DDE, ZONES_CONSTAT_DDE, ecrireOperationsConstatDde, planConstatDde, positionChampConstatDde,
  remplirConstatDde, texteEcrivableConstatDde,
} from '@/lib/vitfixsignal/constat-dde/pdf'

// Décision du 07/12/2026 : le document est le modèle d'origine rempli (trois exemplaires), sans logo, sans page de
// garde ; aucune métadonnée ni nom de fichier ne porte le jeton, le numéro du signalement ou le cabinet.

const MODELE = readFileSync(join(process.cwd(), 'public/modeles/constat-amiable-degat-des-eaux.pdf'))
/** PNG 1 × 1 transparent (signature de test). */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const VALEURS = {
  adresse: 'Résidence Les Tilleuls, 12 rue Fictive, 75000 Paris', date: '2026-12-01', type: 'copro',
  syndic: 'Cabinet Exemple, 1 place Fictive, 75000 Paris',
  A_nom: 'Camille Exemple', A_mail: 'camille@exemple.test', A_qual: 'loc', A_proprio: 'Propriétaire Fictif', A_dom: 'oui', A_domdesc: 'Plafond taché',
  B_nom: 'Voisin Fictif', B_qual: 'prop', B_occ: 'occ',
  rech: 'oui', rechqui: 'Entreprise Fictive', nat: ['canal', 'autre'], canal1: 'privative', autretxt: 'Joint usé',
  faita: 'Paris', le: '2026-12-07',
}

const trouver = (page: Texte[], texte: string): Texte | undefined => page.find((m) => m.str.includes(texte))

describe('constat dégât des eaux : positions sur le modèle', () => {
  it('chaque champ de texte a sa zone, chaque option sa case', () => {
    for (const champ of CHAMPS_CONSTAT_DDE) {
      const { nom } = positionChampConstatDde(champ.cle)
      if (champ.type === 'choix' || champ.type === 'cases') {
        for (const option of champ.options) expect(CASES_CONSTAT_DDE[nom]?.[option.valeur], `${champ.cle}=${option.valeur}`).toBeDefined()
      } else if (champ.cle !== 'date' && champ.cle !== 'le') {
        expect(ZONES_CONSTAT_DDE[nom], champ.cle).toBeDefined()
      }
    }
  })

  it('aucune zone ni case sans question (rien d’écrit hors des rubriques du formulaire)', () => {
    const noms = new Set(CHAMPS_CONSTAT_DDE.map((c) => positionChampConstatDde(c.cle).nom))
    for (const nom of [...Object.keys(ZONES_CONSTAT_DDE), ...Object.keys(CASES_CONSTAT_DDE)]) expect(noms.has(nom), nom).toBe(true)
  })
})

describe('constat dégât des eaux : plan du document', () => {
  it('aucune réponse : rien n’est écrit', () => {
    expect(planConstatDde({})).toEqual([])
  })

  it('textes, cases, dates ; la partie B est décalée', () => {
    const plan = planConstatDde(VALEURS)
    expect(plan).toContainEqual({ genre: 'texte', cle: 'adresse', zone: 'adresse', texte: VALEURS.adresse, dx: 0 })
    expect(plan).toContainEqual({ genre: 'date-sinistre', jour: '01', mois: '12', annee: '2026' })
    expect(plan).toContainEqual({ genre: 'case', groupe: 'type', valeur: 'copro', dx: 0 })
    expect(plan).toContainEqual({ genre: 'texte', cle: 'A_nom', zone: 'nom', texte: 'Camille Exemple', dx: 0 })
    expect(plan).toContainEqual({ genre: 'texte', cle: 'B_nom', zone: 'nom', texte: 'Voisin Fictif', dx: 270.5 })
    expect(plan).toContainEqual({ genre: 'case', groupe: 'qual', valeur: 'prop', dx: 270.6 })
    expect(plan).toContainEqual({ genre: 'case', groupe: 'occ', valeur: 'occ', dx: 270.6 })
    expect(plan).toContainEqual({ genre: 'case', groupe: 'nat', valeur: 'canal', dx: 0 })
    expect(plan).toContainEqual({ genre: 'case', groupe: 'nat', valeur: 'autre', dx: 0 })
    expect(plan).toContainEqual({ genre: 'date-signature', texte: '07/12/2026' })
  })

  it('une réponse dont la condition n’est plus remplie n’est pas écrite', () => {
    const plan = planConstatDde({ ...VALEURS, A_qual: 'prop', A_dom: 'non', rech: 'non', nat: ['gel'], entr: 'non', entrnom: 'Entreprise Fictive' })
    const zones = plan.flatMap((o) => (o.genre === 'texte' && o.dx === 0 ? [o.zone] : []))
    for (const zone of ['proprio', 'domdesc', 'rechqui', 'autretxt', 'entrnom']) expect(zones).not.toContain(zone)
    expect(plan.some((o) => o.genre === 'case' && o.groupe === 'canal1')).toBe(false)
  })

  it('sans réponse sur la cause : aucune case de la rubrique « cause » n’est cochée', () => {
    const plan = planConstatDde({ adresse: 'Résidence Les Tilleuls', type: 'copro', syndic: 'Cabinet Exemple' })
    expect(plan.filter((o) => o.genre === 'case')).toEqual([{ genre: 'case', groupe: 'type', valeur: 'copro', dx: 0 }])
  })
})

describe('constat dégât des eaux : document produit', () => {
  it('le modèle rempli garde ses trois exemplaires et porte les réponses sur chacun, aux positions du modèle', async () => {
    const { octets, coupes } = await remplirConstatDde(MODELE, VALEURS, { A: PNG })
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
    expect(await nbImages((await remplirConstatDde(MODELE, VALEURS)).octets)).toBe(base)
    expect(await nbImages((await remplirConstatDde(MODELE, VALEURS, { A: PNG, B: null })).octets)).toBeGreaterThan(base)
  })

  it('métadonnées neutres : ni jeton, ni numéro, ni cabinet, ni nom ; sujet et bloc XMP du modèle retirés', async () => {
    const doc = await PDFDocument.load((await remplirConstatDde(MODELE, VALEURS)).octets, { updateMetadata: false })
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
    const { octets } = await remplirConstatDde(MODELE, { adresse: `${'Résidence très longue '.repeat(30)} 😀 œuvre`, A_nom: 'Имя 名前 Exemple', syndic: 'x'.repeat(300) })
    const [page] = await lirePdf(octets)
    expect(trouver(page, 'Exemple')).toBeDefined()
    expect(trouver(page, 'Résidence très longue')).toBeDefined()
  }, 60_000)

  it('lettres que la police du modèle ne connaît pas : écrites sans leur signe, jamais retirées en silence', async () => {
    // Noms fictifs, avec des lettres turques, roumaines, polonaises, vietnamiennes, croates.
    const { octets } = await remplirConstatDde(MODELE, {
      A_nom: 'Şahin Yağız Işık', A_assureur: 'Țăranu Ștefan', B_nom: 'Łukasz Wałęsa', B_assureur: 'Nguyễn Đặng', faita: 'Đakovo',
    })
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
    const { octets, coupes } = await remplirConstatDde(MODELE, {
      A_nom: 'Camille Exemple', A_assureur: long, A_agent: 'Cabinet de courtage fictif Exemple et Associés', B_contrat: 'CONTRAT-0000-1111-2222-3333-4444-5555', rech: 'oui', rechqui: 'x'.repeat(100),
      // Zone de plusieurs lignes, texte court : rien n'est coupé.
      adresse: '12 rue Fictive, 75000 Paris',
    })
    expect(coupes).toEqual(['A_assureur', 'A_agent', 'B_contrat', 'rechqui'])
    const [page] = await lirePdf(octets)
    expect(trouver(page, 'Compagnie Fictive')).toBeDefined()
    expect(trouver(page, long)).toBeUndefined()
  }, 60_000)

  it('modèle illisible ou signature illisible : un code, jamais la valeur saisie', async () => {
    await expect(remplirConstatDde(new Uint8Array([1, 2, 3]), VALEURS)).rejects.toThrow(/^constat_non_cree$/)
    await expect(remplirConstatDde(MODELE, VALEURS, { A: 'data:image/png;base64,AAAA' })).rejects.toThrow(/^constat_non_cree$/)
  })
})

describe('constat dégât des eaux : écriture d’une liste d’opérations', () => {
  it('remplirConstatDde = son plan écrit par ecrireOperationsConstatDde : même document lu, mêmes coupes', async () => {
    const valeurs = { ...VALEURS, A_assureur: 'Compagnie Fictive d’Assurances Mutuelles du Grand Ouest et du Centre' }
    const direct = await remplirConstatDde(MODELE, valeurs, { A: PNG })
    const ecrit = await ecrireOperationsConstatDde(planConstatDde(valeurs), { A: PNG }, new Uint8Array(MODELE))
    expect(ecrit.coupes).toEqual(['A_assureur'])
    expect(ecrit.coupes).toEqual(direct.coupes)
    expect(await lirePdf(ecrit.octets)).toEqual(await lirePdf(direct.octets))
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
