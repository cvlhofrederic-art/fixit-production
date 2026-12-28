/**
 * Une réponse d'agent, découpée en ce que l'écran présente à part : un e-mail et un document à copier, et la ligne
 * « À vérifier » de Max. Le reste est du texte. Rien de reconnu : la réponse entière est du texte.
 */

export type Morceau =
  | { genre: 'texte'; texte: string }
  /** `objet` avec son mot, dans la langue où il est écrit : « Objet : Relance ». */
  | { genre: 'e-mail'; objet: string; corps: string }
  | { genre: 'document'; titre: string; corps: string }
  | { genre: 'à vérifier'; mot: string; texte: string }

/** Un texte à copier part dans un e-mail ou un courrier, où les marques de mise en forme n'ont pas de sens. */
export const sansMarques = (texte: string): string => texte
  .split('\n')
  .map((ligne) => ligne.replace(/^#{1,6} +/, '').replaceAll(/\*\*([^*]+)\*\*/g, '$1').replaceAll(/`([^`]+)`/g, '$1'))
  .join('\n')
  .trim()

const estVide = (ligne: string): boolean => ligne.trim() === ''
const CLOTURE = /^ *`{3}/
const SEPARATION = /^ *(?:-{3,}|\*{3,}|_{3,}) *$/
const OBJET = /^(objet|assunto) ?: ?(\S.*)$/i
const A_VERIFIER = /^«? ?([àa] vérifier|a verificar) ?»?(?: ?[:.·–—-] ?(.*))?$/i

const objetDe = (ligne: string): string | undefined => {
  const [, mot, objet] = OBJET.exec(sansMarques(ligne).replaceAll('**', '').replaceAll('\u00a0', ' ')) ?? []
  if (!mot) return undefined
  return `${mot.toLowerCase() === 'objet' ? 'Objet :' : 'Assunto:'} ${objet.trim()}`
}

const texteDe = (lignes: readonly string[]): Morceau[] => {
  const texte = lignes.join('\n').trim()
  return texte ? [{ genre: 'texte', texte }] : []
}

/** De la ligne d'objet jusqu'à un trait de séparation, à l'objet suivant ou à la fin. Sans corps, ce n'est pas un e-mail. */
function lireEmails(lignes: readonly string[]): Morceau[] {
  const debut = lignes.findIndex((ligne) => objetDe(ligne) !== undefined)
  if (debut < 0) return texteDe(lignes)
  const suite = lignes.slice(debut + 1)
  const longueur = suite.findIndex((ligne) => SEPARATION.test(ligne) || objetDe(ligne) !== undefined)
  const corps = sansMarques((longueur < 0 ? suite : suite.slice(0, longueur)).join('\n'))
  const avant = sansSeparation(lignes.slice(0, debut))
  const apres = longueur < 0 ? [] : sansSeparation(suite.slice(longueur))
  if (!corps) return [...texteDe(lignes.slice(0, debut + 1)), ...lireEmails(suite)]
  return [...texteDe(avant), { genre: 'e-mail', objet: objetDe(lignes[debut]) ?? '', corps }, ...lireEmails(apres)]
}

/** Les traits qui encadrent un e-mail le séparent du texte ; sa carte le fait déjà. */
function sansSeparation(lignes: readonly string[]): string[] {
  const utiles = [...lignes]
  const inutile = (ligne: string | undefined): boolean => ligne !== undefined && (estVide(ligne) || SEPARATION.test(ligne))
  while (inutile(utiles[0])) utiles.shift()
  while (inutile(utiles[utiles.length - 1])) utiles.pop()
  return utiles
}

/** Blocs entre ``` : un document, sauf s'il contient un e-mail. Un bloc jamais fermé va jusqu'à la fin. */
function lireBlocs(lignes: readonly string[]): Morceau[] {
  const debut = lignes.findIndex((ligne) => CLOTURE.test(ligne))
  if (debut < 0) return lireEmails(lignes)
  const suite = lignes.slice(debut + 1)
  const longueur = suite.findIndex((ligne) => CLOTURE.test(ligne))
  const contenu = longueur < 0 ? suite : suite.slice(0, longueur)
  const emails = lireEmails(contenu)
  const document: Morceau[] = estVide(contenu.join('')) ? [] : [{ genre: 'document', titre: '', corps: contenu.join('\n').trim() }]
  return [
    ...lireEmails(lignes.slice(0, debut)),
    ...(emails.some(({ genre }) => genre === 'e-mail') ? emails : document),
    ...(longueur < 0 ? [] : lireBlocs(suite.slice(longueur + 1))),
  ]
}

/** Un seul titre, puis au moins ceci de texte suivi : un courrier ou un compte rendu, pas une réponse mise en forme. */
const LETTRES_D_UN_DOCUMENT = 600

const titreDe = (ligne: string): string | undefined => (/^#{1,6} +(\S.*)$/.exec(ligne) ?? /^\*\*([^*]+)\*\*$/.exec(ligne.trim()))?.[1]
const estUneLigneDeListe = (ligne: string): boolean => /^ *(?:[-*•|]|\d+[.)]) ?/.test(ligne)

function lireDocument(lignes: readonly string[]): Morceau[] {
  const titres = lignes.filter((ligne) => titreDe(ligne) !== undefined)
  const debut = lignes.findIndex((ligne) => titreDe(ligne) !== undefined)
  const suite = lignes.slice(debut + 1)
  const ecrites = suite.filter((ligne) => !estVide(ligne))
  const suivi = ecrites.filter((ligne) => !estUneLigneDeListe(ligne)).length * 2 > ecrites.length
  const corps = sansMarques(suite.join('\n'))
  if (titres.length !== 1 || !suivi || corps.length < LETTRES_D_UN_DOCUMENT) return texteDe(lignes)
  return [...texteDe(lignes.slice(0, debut)), { genre: 'document', titre: sansMarques(titreDe(lignes[debut]) ?? ''), corps }]
}

/** La dernière ligne « À vérifier », avec ce qui la suit. Dans une liste, ou suivie d'une autre partie, ce n'est qu'un point parmi d'autres. */
function lireAVerifier(lignes: readonly string[]): Morceau[] | undefined {
  const lues = lignes.map((ligne) => A_VERIFIER.exec(sansMarques(ligne).replaceAll('**', '').replaceAll('\u00a0', ' ')))
  const rang = Math.max(...lues.map((lue, i) => (lue ? i : -1)))
  const lue = lues[rang]
  if (!lue || lignes.slice(rang + 1).some((ligne) => titreDe(ligne) !== undefined)) return undefined
  const texte = sansMarques([lue[2] ?? '', ...lignes.slice(rang + 1)].join('\n'))
  return texte ? [...lireBlocs(lignes.slice(0, rang)), { genre: 'à vérifier', mot: lue[1], texte }] : undefined
}

/** `juridique` : Max finit ses réponses par « À vérifier », et ses titres ne font pas un document. */
export function lireReponse(texte: string, juridique: boolean): Morceau[] {
  const lignes = texte.replaceAll('\r', '').split('\n')
  const speciale = juridique ? lireAVerifier(lignes) : undefined
  if (speciale) return speciale
  const morceaux = lireBlocs(lignes)
  const seulementDuTexte = morceaux.every(({ genre }) => genre === 'texte')
  return seulementDuTexte && !juridique ? lireDocument(lignes) : morceaux
}

/** Tout ce qui se copie de la réponse, dans l'ordre. */
export const texteACopier = (morceau: Morceau): string => {
  switch (morceau.genre) {
    case 'texte': return sansMarques(morceau.texte)
    case 'e-mail': return `${morceau.objet}\n\n${morceau.corps}`
    case 'document': return morceau.titre ? `${morceau.titre}\n\n${morceau.corps}` : morceau.corps
    case 'à vérifier': return `${morceau.mot}${morceau.mot.toLowerCase() === 'a verificar' ? ':' : ' :'} ${morceau.texte}`
  }
}
