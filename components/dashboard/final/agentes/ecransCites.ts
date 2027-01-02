/**
 * Écrans du logiciel qu'une réponse cite par leur nom, pour les ouvrir d'un clic. Un nom d'écran est souvent un mot
 * ordinaire (« vos chantiers ») : il ne compte que mis en avant (gras, guillemets) ou annoncé (« l'écran Chantiers »).
 */

export interface EcranDuMenu {
  /** Clé d'adresse : `chantiers`. */
  vers: string
  /** Nom du menu, le premier, et ceux que l'agent emploie encore. */
  noms: readonly string[]
}

const BOUTONS_AU_PLUS = 3

const MIS_EN_AVANT = /\*\*([^*]+)\*\*|«([^«»]+)»|“([^“”]+)”|"([^"\n]+)"/g
const ANNONCE = /(?:écran|module|ecrã|módulo)s? +/gi

const uniforme = (texte: string): string => texte.replaceAll('’', "'").replaceAll(/\s+/g, ' ').trim()

interface Citation { rang: number; ecran: EcranDuMenu }

/** L'écran dont le nom ouvre ce texte ; le plus long d'abord : « Rapports de chantier » avant un « Rapports ». */
function ecranEnTete(texte: string, ecrans: readonly EcranDuMenu[]): { ecran: EcranDuMenu; nom: string } | undefined {
  return ecrans.flatMap((ecran) => ecran.noms.map((nom) => ({ ecran, nom: uniforme(nom) })))
    .filter(({ nom }) => texte.startsWith(nom) && !/^[\p{L}\p{N}]/u.test(texte.slice(nom.length)))
    .sort((a, b) => b.nom.length - a.nom.length)[0]
}

/** « les écrans Devis, Factures et Chantiers » : chaque nom de la suite, tant qu'ils s'enchaînent. */
function ecransAnnonces(texte: string, rang: number, ecrans: readonly EcranDuMenu[]): Citation[] {
  const suite = texte.slice(rang)
  const trouve = ecranEnTete(suite, ecrans)
  if (!trouve) return []
  const lien = /^(?:, | et | ou | e )/.exec(suite.slice(trouve.nom.length))
  const autres = lien ? ecransAnnonces(texte, rang + trouve.nom.length + lien[0].length, ecrans) : []
  return [{ rang, ecran: trouve.ecran }, ...autres]
}

/** Trois au plus, dans l'ordre de la réponse, chacun une fois. */
export function ecransCites(texte: string, ecrans: readonly EcranDuMenu[]): EcranDuMenu[] {
  const lu = uniforme(texte)
  const enAvant = [...lu.matchAll(MIS_EN_AVANT)].flatMap((trouve): Citation[] => {
    const nom = uniforme(trouve.slice(1).find(Boolean) ?? '')
    const ecran = ecrans.find(({ noms }) => noms.some((connu) => uniforme(connu) === nom))
    return ecran ? [{ rang: trouve.index, ecran }] : []
  })
  const annonces = [...lu.matchAll(ANNONCE)].flatMap((trouve) => ecransAnnonces(lu, trouve.index + trouve[0].length, ecrans))
  const dansLOrdre = [...enAvant, ...annonces].sort((a, b) => a.rang - b.rang).map(({ ecran }) => ecran)
  return [...new Set(dansLOrdre)].slice(0, BOUTONS_AU_PLUS)
}
