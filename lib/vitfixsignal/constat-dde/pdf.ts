// ── Vitfix Signal — constat amiable dégât des eaux : remplissage du modèle d'origine ─────────────────────────────
//
// Décision du 07/12/2026 : le document produit est le modèle d'origine REMPLI, sans formulaire propre ni page de garde,
// et SANS le logo du cabinet (le logo ne paraît que sur la page, à l'écran). Le modèle n'a aucun champ de formulaire :
// les réponses sont écrites à des positions relevées sur le modèle (tables ZONES et CASES, reprises de l'outil public
// existant, vitfix.fr), les mêmes sur ses trois exemplaires (A, B, gérant ou syndic). La partie B est la partie A
// décalée vers la droite.
// Tout se passe dans le navigateur : pdf-lib est chargé à la demande (import dynamique), le document n'est envoyé
// nulle part. Aucune métadonnée ne porte le jeton, le numéro du signalement ni le cabinet ; le nom du fichier non plus.
// planConstatDde (pur) dit QUOI écrire ; remplirConstatDde l'écrit. Les erreurs ne portent jamais de valeur saisie.

import {
  CHAMPS_CONSTAT_DDE, PARTIES_CONSTAT_DDE, casesConstatDde, champVisibleConstatDde, dateFrConstatDde, texteConstatDde,
  type PartieConstatDde, type ValeursConstatDde,
} from '@/lib/vitfixsignal/constat-dde/formulaire'

/** Nom du fichier remis à la personne : aucun jeton, aucun numéro, aucun nom. */
export const NOM_FICHIER_CONSTAT_DDE = 'constat-amiable-degat-des-eaux.pdf'
const TITRE_DOCUMENT = 'Constat amiable dégât des eaux'
const OUTIL = 'Vitfix Signal'

/** Hauteur de la page du modèle (points) : les positions sont relevées depuis le haut. */
const HAUTEUR = 841.89
/** Ligne d'écriture : [x de début, x de fin, distance du haut de la page au trait]. */
type Ligne = readonly [number, number, number]
type Point = readonly [number, number]

/** Zones de texte du modèle (une ou plusieurs lignes), partie A pour les rubriques des parties. */
export const ZONES_CONSTAT_DDE: Readonly<Record<string, readonly Ligne[]>> = {
  adresse: [[315.6, 553.7, 96.4], [162.2, 553.7, 109.1]], syndic: [[207.4, 553.7, 154.4], [43, 436.6, 167.6]], syndictel: [[459.9, 553.9, 167.6]],
  nom: [[106, 278.3, 224.9]], adr: [[71.3, 278.3, 237.1], [37.6, 176.7, 249.3]], bat: [[197.8, 217.4, 249.3]], etage: [[245.3, 277.9, 249.3]],
  mail: [[56.7, 278.3, 261.6], [37.6, 155.9, 273.8]], tel: [[176.1, 278.3, 273.8]], assureur: [[74.2, 176.7, 286.1]], contrat: [[220.6, 278.3, 286.1]],
  sinistre: [[75.5, 278.3, 310.5]], agent: [[93.6, 169.1, 322.1]], agenttel: [[191, 278.3, 322.1]], agentadr: [[169.1, 278.3, 334.4], [37.6, 278.3, 346.6]],
  proprio: [[108.5, 278.3, 454], [108.5, 278.3, 467.3], [108.5, 278.3, 480.6]], domdesc: [[37.6, 278.3, 570.1]],
  rechqui: [[407.5, 548.5, 624.3]], origprec: [[342, 548.5, 644.8]], autretxt: [[136.8, 548.5, 716.3]],
  entrpq: [[502.8, 548.5, 727], [37.6, 548.5, 737.4]], entrnom: [[127, 548.5, 747.2]], faita: [[68.4, 253.3, 790]],
}

/** Cases à cocher du modèle : groupe → réponse → coin de la case (x, distance du haut). */
export const CASES_CONSTAT_DDE: Readonly<Record<string, Readonly<Record<string, Point>>>> = {
  type: { maison: [202.1, 118.2], copro: [312.6, 118.2], locatif: [441.9, 118.2] }, neuf: { oui: [255.4, 133.5], non: [285.9, 133.5] },
  hab: { oui: [210.9, 371.3], non: [240.5, 371.3] }, resil: { oui: [226.1, 382.8], non: [255.7, 382.8] }, meuble: { oui: [226.1, 394.2], non: [255.7, 394.2] },
  qual: { loc: [98.7, 415.9], prop: [98.7, 488.9], syndic: [98.7, 516.5], gerant: [152.2, 516.5] }, occ: { occ: [109.3, 499.4], nonocc: [165.5, 499.4] },
  dom: { oui: [180.9, 551.8], non: [210.8, 551.8] },
  rech: { non: [315.7, 618.8], oui: [348.9, 618.8] }, ident: { oui: [135.3, 628.9], non: [165.2, 628.9] }, repar: { oui: [329.6, 628.9], non: [359.5, 628.9] },
  orig: { A: [213.2, 638.5], B: [238.3, 638.5], ailleurs: [263.2, 638.5] },
  nat: { canal: [37.7, 658.9], appareil: [37.7, 669], cheneau: [37.7, 679.1], infil: [37.7, 689.3], gel: [37.7, 699.4], autre: [37.7, 709.5] },
  canal1: { commune: [172.5, 658.9], privative: [227.6, 658.9] }, canal2: { alim: [283.4, 658.9], evac: [345.9, 658.9] },
  canal3: { acc: [411.4, 658.9], nonacc: [467.9, 658.9] },
  infil: { toiture: [114.7, 689.8], terrasse: [155.9, 689.8], facade: [203.9, 689.8], fenetre: [246.5, 689.8], joint: [350.6, 689.8] },
  entr: { non: [371.4, 720.8], oui: [404.6, 720.8] },
}

/** Décalage de la partie B par rapport à la partie A : textes, cases. */
const DECALAGE_B = { texte: 270.5, cases: 270.6 } as const
/** Date du dégât : trois cellules (jour, mois, année), [x de début, x de fin]. */
const CELLULES_DATE: readonly Point[] = [[93.2, 105.7], [105.7, 118.2], [118.2, 143.3]]
/** Signatures : bord gauche de la boîte de chaque partie. */
const SIGNATURES_X: Readonly<Record<PartieConstatDde, number>> = { A: 272, B: 418 }

export type OperationConstatDde =
  | { genre: 'texte'; zone: string; texte: string; dx: number }
  | { genre: 'case'; groupe: string; valeur: string; dx: number }
  | { genre: 'date-sinistre'; jour: string; mois: string; annee: string }
  | { genre: 'date-signature'; texte: string }

/** Zone ou groupe de cases d'un champ : la clé sans la partie ; l'adresse d'une partie a sa propre zone. */
export function positionChampConstatDde(cle: string): { nom: string; partie: PartieConstatDde | null } {
  const partie = PARTIES_CONSTAT_DDE.find((p) => cle.startsWith(`${p}_`)) ?? null
  if (!partie) return { nom: cle, partie: null }
  const nom = cle.slice(2)
  return { nom: nom === 'adresse' ? 'adr' : nom, partie }
}

/**
 * Ce qui s'écrit sur le modèle pour ces réponses, dans l'ordre des questions. Un champ dont la condition n'est pas
 * remplie n'est pas écrit, même s'il garde une ancienne réponse (ex. « propriétaire » après être passé de locataire à
 * propriétaire) ; une question sans réponse n'écrit rien.
 */
export function planConstatDde(valeurs: ValeursConstatDde): OperationConstatDde[] {
  const plan: OperationConstatDde[] = []
  for (const champ of CHAMPS_CONSTAT_DDE) {
    if (!champVisibleConstatDde(champ, valeurs)) continue
    const { nom, partie } = positionChampConstatDde(champ.cle)
    if (champ.type === 'choix' || champ.type === 'cases') {
      const cochees = champ.type === 'cases' ? casesConstatDde(valeurs, champ.cle) : [texteConstatDde(valeurs, champ.cle)]
      for (const valeur of cochees) {
        if (valeur && CASES_CONSTAT_DDE[nom]?.[valeur]) plan.push({ genre: 'case', groupe: nom, valeur, dx: partie === 'B' ? DECALAGE_B.cases : 0 })
      }
      continue
    }
    const texte = texteConstatDde(valeurs, champ.cle).trim()
    if (!texte) continue
    if (champ.cle === 'date') {
      const [annee, mois, jour] = dateFrConstatDde(texte) ? texte.split('-') : []
      if (annee && mois && jour) plan.push({ genre: 'date-sinistre', jour, mois, annee })
    } else if (champ.cle === 'le') {
      const date = dateFrConstatDde(texte)
      if (date) plan.push({ genre: 'date-signature', texte: date })
    } else if (ZONES_CONSTAT_DDE[nom]) {
      plan.push({ genre: 'texte', zone: nom, texte, dx: partie === 'B' ? DECALAGE_B.texte : 0 })
    }
  }
  return plan
}

/** Signatures tracées à l'écran : image PNG (« data:image/png;base64,… ») par partie ; absente : la case reste vide. */
export type SignaturesConstatDde = Partial<Record<PartieConstatDde, string | null>>

/** Écriture de secours d'un caractère que la police du modèle ne saurait pas écrire ; les autres sont retirés. */
const REMPLACEMENTS: Readonly<Record<string, string>> = { 'œ': 'oe', 'Œ': 'OE', '–': '-', '—': '-', '’': '\'', '‘': '\'', '…': '...' }

/**
 * Remplit le modèle (ses trois exemplaires) avec les réponses et les signatures, dans le navigateur. Rend les octets du
 * PDF. Lève « constat_non_cree » (code seul) si le modèle ou une signature est illisible.
 */
export async function remplirConstatDde(
  modele: ArrayBuffer | Uint8Array, valeurs: ValeursConstatDde, signatures: Readonly<SignaturesConstatDde> = {},
): Promise<Uint8Array> {
  try {
    const { PDFDocument, PDFName, StandardFonts, rgb } = await import('pdf-lib')
    const doc = await PDFDocument.load(modele, { updateMetadata: false })
    const police = await doc.embedFont(StandardFonts.Helvetica)
    const encre = rgb(0.04, 0.16, 0.45)

    /** Texte réduit à ce que la police du modèle sait écrire, sur une ligne. */
    const propre = (texte: string): string => Array.from(texte.replace(/\s+/g, ' ')).map((c) => {
      try {
        police.encodeText(c)
        return c
      } catch {
        // Caractère absent de la police (émoji, alphabet non latin) : remplacé ou retiré, jamais d'échec du document.
        return REMPLACEMENTS[c] ?? ''
      }
    }).join('').replace(/\s+/g, ' ').trim()
    const largeur = (texte: string, taille: number): number => police.widthOfTextAtSize(texte, taille)

    const images: Partial<Record<PartieConstatDde, Awaited<ReturnType<typeof doc.embedPng>>>> = {}
    for (const partie of PARTIES_CONSTAT_DDE) {
      const image = signatures[partie]
      if (image) images[partie] = await doc.embedPng(image)
    }
    const plan = planConstatDde(valeurs)

    for (const page of doc.getPages()) {
      const ecrire = (lignes: readonly Ligne[], brut: string, dx: number): void => {
        let reste = propre(brut)
        for (let i = 0; i < lignes.length && reste; i++) {
          const [x1, x2, haut] = lignes[i]
          const place = x2 - x1 - 3
          let taille = 8.5
          let morceau = reste
          if (largeur(reste, taille) > place) {
            if (i === lignes.length - 1) {
              // Dernière ligne : le texte est réduit, puis coupé s'il ne tient toujours pas.
              while (taille > 5 && largeur(reste, taille) > place) taille -= 0.25
              while (morceau && largeur(morceau, taille) > place) morceau = morceau.slice(0, -1)
            } else {
              // Coupe entre deux mots ; un mot plus long que la ligne est coupé.
              morceau = ''
              for (const mot of reste.split(' ')) {
                const essai = morceau ? `${morceau} ${mot}` : mot
                if (largeur(essai, taille) > place) break
                morceau = essai
              }
              if (!morceau) {
                morceau = reste
                while (morceau && largeur(morceau, taille) > place) morceau = morceau.slice(0, -1)
              }
            }
          }
          if (!morceau) return
          page.drawText(morceau, { x: x1 + dx + 2, y: HAUTEUR - haut + 2, size: taille, font: police, color: encre })
          reste = reste.slice(morceau.length).trim()
        }
      }
      const cocher = ([cx, haut]: Point, dx: number): void => {
        const x = cx + dx
        const y = HAUTEUR - haut - 6.8
        page.drawLine({ start: { x: x + 1.2, y: y + 1.2 }, end: { x: x + 5.6, y: y + 5.6 }, thickness: 1.2, color: encre })
        page.drawLine({ start: { x: x + 1.2, y: y + 5.6 }, end: { x: x + 5.6, y: y + 1.2 }, thickness: 1.2, color: encre })
      }

      for (const operation of plan) {
        if (operation.genre === 'texte') {
          ecrire(ZONES_CONSTAT_DDE[operation.zone], operation.texte, operation.dx)
        } else if (operation.genre === 'case') {
          cocher(CASES_CONSTAT_DDE[operation.groupe][operation.valeur], operation.dx)
        } else if (operation.genre === 'date-sinistre') {
          const parties = [operation.jour, operation.mois, operation.annee]
          CELLULES_DATE.forEach(([debut, fin], i) => {
            const l = largeur(parties[i], 7.5)
            page.drawText(parties[i], { x: (debut + fin) / 2 - l / 2, y: HAUTEUR - 115.6, size: 7.5, font: police, color: encre })
          })
        } else {
          // Le modèle porte des pointillés à cet endroit : ils sont couverts avant d'écrire la date.
          page.drawRectangle({ x: 53, y: HAUTEUR - 814.5, width: 66, height: 13, color: rgb(1, 1, 1) })
          page.drawText(operation.texte, { x: 56, y: HAUTEUR - 810.5, size: 8.5, font: police, color: encre })
        }
      }
      for (const partie of PARTIES_CONSTAT_DDE) {
        const image = images[partie]
        if (!image) continue
        const boite = { largeur: 128, hauteur: 28 }
        const echelle = Math.min(boite.largeur / image.width, boite.hauteur / image.height)
        const l = image.width * echelle
        const h = image.height * echelle
        page.drawImage(image, { x: SIGNATURES_X[partie] + (boite.largeur - l) / 2, y: HAUTEUR - 819 + (boite.hauteur - h) / 2, width: l, height: h })
      }
    }

    // Métadonnées neutres : ni jeton, ni numéro, ni cabinet, ni nom ; celles du modèle (sujet, bloc XMP) sont retirées.
    doc.setTitle(TITRE_DOCUMENT)
    doc.setAuthor('')
    doc.setSubject('')
    doc.setKeywords([])
    doc.setCreator(OUTIL)
    doc.setProducer(OUTIL)
    doc.catalog.delete(PDFName.of('Metadata'))
    return await doc.save()
  } catch {
    // Jamais l'erreur d'origine : son message peut citer une valeur saisie (caractère refusé, image illisible).
    throw new Error('constat_non_cree')
  }
}
