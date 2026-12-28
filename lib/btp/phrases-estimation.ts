import { fr } from './estimation-materiaux'

/**
 * Le moteur d'estimation et sa route écrivent leurs messages en français, quelle que soit la langue de l'écran. Ils sont
 * réécrits ici à l'affichage, dans les deux langues. Un message inconnu reste tel quel : le taire cacherait un problème.
 */
interface Phrase {
  motif: RegExp
  fr: (morceaux: readonly string[]) => string
  pt: (morceaux: readonly string[]) => string
}

/** Nombre calculé par le moteur, parfois « 15.000000000000002 ». */
const chiffre = (texte: string): string => fr(Number(texte))

const GEOMETRIES: readonly Phrase[] = [
  {
    motif: /^Géométrie insuffisante pour ".*" : longueur\+largeur\+épaisseur, ou surface\+épaisseur, ou volume requis\.$/,
    fr: () => 'dimensions insuffisantes. Indiquez la longueur, la largeur et l\'épaisseur, ou la surface et l\'épaisseur, ou le volume.',
    pt: () => 'dimensões insuficientes. Indique o comprimento, a largura e a espessura, ou a superfície e a espessura, ou o volume.',
  },
  {
    motif: /^Géométrie insuffisante pour ".*" : surface ou longueur×hauteur requis\.$/,
    fr: () => 'dimensions insuffisantes. Indiquez la surface, ou la longueur et la hauteur.',
    pt: () => 'dimensões insuficientes. Indique a superfície, ou o comprimento e a altura.',
  },
  {
    motif: /^Géométrie insuffisante pour ".*" : longueur requise\.$/,
    fr: () => 'dimensions insuffisantes. Indiquez la longueur.',
    pt: () => 'dimensões insuficientes. Indique o comprimento.',
  },
  {
    motif: /^Géométrie insuffisante pour ".*" : nombre requis\.$/,
    fr: () => 'dimensions insuffisantes. Indiquez le nombre.',
    pt: () => 'dimensões insuficientes. Indique a quantidade.',
  },
  {
    motif: /^Géométrie insuffisante pour ".*"\.$/,
    fr: () => 'dimensions insuffisantes. Indiquez la surface, ou la longueur et la hauteur.',
    pt: () => 'dimensões insuficientes. Indique a superfície, ou o comprimento e a altura.',
  },
  {
    motif: /^Ouvertures \(([\d.e+-]+)m²\) ≥ surface \(([\d.e+-]+)m²\)\.$/,
    fr: ([ouvertures, surface]) => `les ouvertures (${chiffre(ouvertures)} m²) prennent toute la surface (${chiffre(surface)} m²).`,
    pt: ([ouvertures, surface]) => `as aberturas (${chiffre(ouvertures)} m²) ocupam toda a superfície (${chiffre(surface)} m²).`,
  },
]

const AVERTISSEMENTS: readonly Phrase[] = [
  ...GEOMETRIES,
  {
    motif: /^Ouvertures = (\d+)% de la surface — vérifier\.$/,
    fr: ([part]) => `les ouvertures font ${part} % de la surface, à vérifier.`,
    pt: ([part]) => `as aberturas ocupam ${part} % da superfície, a verificar.`,
  },
  {
    motif: /^⚠️ ÉPAISSEUR MANQUANTE pour "(.*)" — quantité non calculable\. Renseignez l'épaisseur \(en cm\) pour obtenir un résultat fiable\.$/,
    fr: ([materiau]) => `quantité de "${materiau}" non calculable. Indiquez l'épaisseur.`,
    pt: ([materiau]) => `quantidade de "${materiau}" não calculável. Indique a espessura.`,
  },
  {
    motif: /^⚠️ HAUTEUR MANQUANTE pour "(.*)" — quantité non calculable\.$/,
    fr: ([materiau]) => `quantité de "${materiau}" non calculable. Indiquez la hauteur.`,
    pt: ([materiau]) => `quantidade de "${materiau}" não calculável. Indique a altura.`,
  },
  {
    motif: /^⚠️ PÉRIMÈTRE NON CALCULABLE pour "(.*)" — fournissez longueur\+largeur ou périmètre\.$/,
    fr: ([materiau]) => `quantité de "${materiau}" non calculable. Indiquez la longueur et la largeur, ou le périmètre.`,
    pt: ([materiau]) => `quantidade de "${materiau}" não calculável. Indique o comprimento e a largura, ou o perímetro.`,
  },
  {
    motif: /^ℹ️ "(.*)" : 2 couches par défaut \(DTU 59\.1 classe B\)\. Précisez si monocouche opacifiante ou 3 couches finition soignée\.$/,
    fr: ([materiau]) => `"${materiau}" compté pour 2 couches (DTU 59.1, classe B). Indiquez le nombre de couches s'il est différent.`,
    pt: ([materiau]) => `"${materiau}" contado para 2 demãos (DTU 59.1, classe B). Indique o número de demãos se for diferente.`,
  },
  {
    motif: /^Épaisseur ([\d.e+-]+)cm < minimum ([\d.e+-]+)cm pour ".*"\.$/,
    fr: ([epaisseur, minimum]) => `épaisseur de ${chiffre(epaisseur)} cm, sous le minimum de ${chiffre(minimum)} cm.`,
    pt: ([epaisseur, minimum]) => `espessura de ${chiffre(epaisseur)} cm, abaixo do mínimo de ${chiffre(minimum)} cm.`,
  },
  {
    motif: /^Épaisseur ([\d.e+-]+)cm > maximum ([\d.e+-]+)cm — ouvrage atypique\.$/,
    fr: ([epaisseur, maximum]) => `épaisseur de ${chiffre(epaisseur)} cm, au-dessus du maximum de ${chiffre(maximum)} cm. Ouvrage inhabituel.`,
    pt: ([epaisseur, maximum]) => `espessura de ${chiffre(epaisseur)} cm, acima do máximo de ${chiffre(maximum)} cm. Trabalho fora do habitual.`,
  },
  {
    motif: /^Surface ([\d.e+-]+)m² < minimum ([\d.e+-]+)m² — ratios moins fiables\.$/,
    fr: ([surface, minimum]) => `surface de ${chiffre(surface)} m², sous le minimum de ${chiffre(minimum)} m². Quantités moins fiables.`,
    pt: ([surface, minimum]) => `superfície de ${chiffre(surface)} m², abaixo do mínimo de ${chiffre(minimum)} m². Quantidades menos fiáveis.`,
  },
  {
    motif: /^Hauteur ([\d.e+-]+)m > max ([\d.e+-]+)m — ouvrage hors standard\.$/,
    fr: ([hauteur, maximum]) => `hauteur de ${chiffre(hauteur)} m, au-dessus du maximum de ${chiffre(maximum)} m. Ouvrage hors standard.`,
    pt: ([hauteur, maximum]) => `altura de ${chiffre(hauteur)} m, acima do máximo de ${chiffre(maximum)} m. Trabalho fora do padrão.`,
  },
  {
    motif: /^Recette introuvable : "(.*)" — item ignoré\.$/,
    fr: ([ouvrage]) => `Ouvrage absent du catalogue, non calculé : ${ouvrage}.`,
    pt: ([ouvrage]) => `Trabalho ausente do catálogo, não calculado: ${ouvrage}.`,
  },
  {
    motif: /^Recettes hors scope pays (?:FR|PT) ignorées : (.*)$/,
    fr: ([ouvrages]) => `Ouvrages du catalogue d'un autre pays, écartés : ${ouvrages}.`,
    pt: ([ouvrages]) => `Trabalhos do catálogo de outro país, excluídos: ${ouvrages}.`,
  },
]

const RAISONS_DES_PERTES: readonly Phrase[] = [
  { motif: /^\+5% chantier difficile \(accès, exiguïté\)$/, fr: () => '+5 % chantier difficile (accès, manque de place)', pt: () => '+5 % obra difícil (acessos, falta de espaço)' },
  {
    motif: /^\+5% petit chantier \(<10 m², arrondis conditionnement\)$/,
    fr: () => '+5 % petit chantier (moins de 10 m², arrondi des conditionnements)', pt: () => '+5 % obra pequena (menos de 10 m², arredondamento das embalagens)',
  },
  { motif: /^\+5% équipe peu expérimentée$/, fr: () => '+5 % équipe peu expérimentée', pt: () => '+5 % equipa pouco experiente' },
  {
    motif: /^\+3% formes complexes \(angles, ouvertures multiples\)$/,
    fr: () => '+3 % formes complexes (angles, nombreuses ouvertures)', pt: () => '+3 % formas complexas (ângulos, muitas aberturas)',
  },
  { motif: /^\+10% application au pistolet \(brume, rebonds\)$/, fr: () => '+10 % application au pistolet (brume, rebonds)', pt: () => '+10 % aplicação à pistola (névoa, ressaltos)' },
]

/** La phrase réécrite, ou rien si elle n'est pas dans la liste. */
function reecrire(phrases: readonly Phrase[], texte: string, isPt: boolean): string | undefined {
  for (const phrase of phrases) {
    const trouvee = phrase.motif.exec(texte)
    if (trouvee) return (isPt ? phrase.pt : phrase.fr)(trouvee.slice(1))
  }
  return undefined
}

/** Avertissement du calcul, ou hypothèse ajoutée par la route d'analyse. « [Ouvrage] … » dit d'abord l'ouvrage. */
export function traduireAvertissement(texte: string, isPt: boolean): string {
  // L'étiquette d'un ouvrage est libre : elle peut contenir un crochet.
  const fin = texte.startsWith('[') ? texte.lastIndexOf('] ') : -1
  const suite = fin > 0 ? reecrire(GEOMETRIES, texte.slice(fin + 2), isPt) : undefined
  if (suite) return `${texte.slice(1, fin)}${isPt ? ': ' : ' : '}${suite}`
  return reecrire(AVERTISSEMENTS, texte, isPt) ?? texte
}

/** Raisons des pertes ajoutées par les réglages du chantier. */
export const traduireRaisonDesPertes = (raisons: string, isPt: boolean): string =>
  raisons.split(' · ').map((raison) => reecrire(RAISONS_DES_PERTES, raison, isPt) ?? raison).join(' · ')

const REFUS_PAR_STATUT: Readonly<Record<number, { fr: string; pt: string }>> = {
  400: { fr: 'Ces données ont été refusées. Vérifiez les dimensions ou la description.', pt: 'Estes dados foram recusados. Verifique as dimensões ou a descrição.' },
  401: { fr: 'Votre session a expiré. Reconnectez-vous.', pt: 'A sua sessão expirou. Inicie sessão novamente.' },
  403: { fr: "Votre compte n'a pas accès à cette analyse.", pt: 'A sua conta não tem acesso a esta análise.' },
  422: { fr: "Un ouvrage vient du catalogue d'un autre pays. Retirez-le et recommencez.", pt: 'Um trabalho vem do catálogo de outro país. Retire-o e tente novamente.' },
  429: { fr: 'Trop de demandes à la suite. Attendez une minute et réessayez.', pt: 'Demasiados pedidos seguidos. Aguarde um minuto e tente novamente.' },
}
const PANNE = { fr: "Le calcul n'a pas abouti. Réessayez dans un instant.", pt: 'O cálculo não foi concluído. Tente novamente dentro de instantes.' }
const SANS_REPONSE = { fr: 'Pas de réponse du serveur. Vérifiez votre connexion et réessayez.', pt: 'Sem resposta do servidor. Verifique a ligação e tente novamente.' }

/** Messages que la route d'analyse écrit déjà dans la langue de l'écran : quota, panne, analyse indisponible. */
const DEJA_DANS_LA_LANGUE = /\bIA\b/

export interface RefusDuServeur {
  message: string
  statut?: number
}

/** Ce que l'écran dit d'un calcul ou d'une analyse en échec. */
export function phraseDuRefus({ message, statut }: RefusDuServeur, isPt: boolean): string {
  const langue = isPt ? 'pt' : 'fr'
  if (statut === undefined) return SANS_REPONSE[langue]
  if (DEJA_DANS_LA_LANGUE.test(message)) return message.replaceAll('’', "'")
  return (REFUS_PAR_STATUT[statut] ?? PANNE)[langue]
}
