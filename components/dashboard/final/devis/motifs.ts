/** Motifs proposés, écrits dans la langue de l'écran ; relus, ils se traduisent dans les deux sens. */
export const MOTIFS_DE_REFUS = [
  { fr: 'Prix', pt: 'Preço' },
  { fr: "Délai d'exécution", pt: 'Prazo de execução' },
  { fr: 'A choisi une autre entreprise', pt: 'Escolheu outra empresa' },
  { fr: 'Projet reporté', pt: 'Projeto adiado' },
  { fr: 'Sans réponse pendant la validité', pt: 'Sem resposta dentro da validade' },
  { fr: 'Autre', pt: 'Outro' },
] as const

/** Entre le motif de la liste et le détail écrit à la main. */
const SEPARATEUR = ' — '
/** Le serveur n'accepte un motif que de cette longueur. */
const LONGUEUR = { minimum: 5, maximum: 500 } as const
const DEVANT_UN_MOTIF_COURT = 'Motif : '

/**
 * Place laissée au détail, la même pour tous les motifs : l'utilisateur peut en choisir un plus long après l'avoir écrit, et
 * le serveur refuse un texte trop long en entier.
 */
export const LONGUEUR_DU_DETAIL = LONGUEUR.maximum - SEPARATEUR.length - Math.max(...MOTIFS_DE_REFUS.flatMap(({ fr, pt }) => [fr.length, pt.length]))

/** Texte enregistré avec le refus : « Prix — trop cher », « Motif : Prix ». */
export function motifAEnvoyer(motif: string, detail: string): string {
  const texte = [motif, detail.trim()].filter(Boolean).join(SEPARATEUR)
  return texte.length < LONGUEUR.minimum ? `${DEVANT_UN_MOTIF_COURT}${texte}` : texte
}

/** Motif relu, dans la langue de l'écran. `famille` regroupe : le motif de la liste, ou le texte entier s'il a été écrit librement. */
export function lireMotif(enregistre: string, isPt: boolean): { famille: string; texte: string } {
  const texte = (enregistre.startsWith(DEVANT_UN_MOTIF_COURT) ? enregistre.slice(DEVANT_UN_MOTIF_COURT.length) : enregistre).trim()
  const [debut = '', ...suite] = texte.split(SEPARATEUR)
  const connu = MOTIFS_DE_REFUS.find(({ fr, pt }) => debut === fr || debut === pt)
  if (!connu) return { famille: texte, texte }
  const famille = isPt ? connu.pt : connu.fr
  return { famille, texte: [famille, ...suite].join(SEPARATEUR) }
}
