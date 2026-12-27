// tests/helpers/regras-falsas-obras-pt.ts — règles de droit fausses retirées des outils portugais le 23/12/2026.
//
// Les assistants IA et l'analyse des orçamentos les répétaient aux professionnels et aux syndics. La règle juste et ses
// textes officiels sont dans lib/droit-travaux-pt.ts. Sert à la garde sur les fichiers (tests/lib/droit-travaux-pt.test.ts)
// et aux tests des textes réellement envoyés à l'IA.

/** Expressions fausses seulement à propos de l'IVA : cherchées sur la même ligne qu'un de ces mots. */
const IVA = /6%|\bIVA\b|verba|taxa reduzida/i

/** Règles fausses, avec les phrases qu'elles doivent reconnaître : celles des outils, et leurs variantes probables. */
export const REGRAS_FALSAS_OBRAS_PT: ReadonlyArray<readonly [nom: string, regle: RegExp, frases: readonly string[], contexte?: RegExp]> = [
  ['âge minimal du logement', /(?:mais de|superior a|>)[\s*]*(?:2|dois|30|trinta) anos|\b(?:2|dois|30|trinta) (?:ou mais anos|anos ou mais)/i,
    ['imóveis com **mais de 2 anos** (lista I CIVA, verba 2.23)', '6% em prédios > 30 anos', 'Taxa reduzida em imóveis com 30 ou mais anos'], IVA],
  ['résidence principale exigée', /habitação (?:própria (?:e )?)?permanente/i,
    ['IVA reabilitação (habitação permanente): 6%', 'taxa reduzida só na habitação própria e permanente'], /^(?!.*2\.42).*(?:6%|\bIVA\b|verba|taxa reduzida)/i],
  ['résidence secondaire exclue', /não se aplica.*(?:habitaç(?:ão|ões) secundárias?|segundas? habitaç)/i,
    ['A taxa 6% NÃO se aplica a: habitações secundárias', 'não se aplica a segundas habitações']],
  ['6 % réservé à la réhabilitation urbaine ou à des travaux « certifiés »', /6% (?:reabilitação urbana|obras certificadas)|obras reabilitação 6%/i,
    ['IVA: 23% standard, 6% reabilitação urbana', '23% normal, 6% obras certificadas', 'IVA obras reabilitação 6%'], /^(?!.*(?:2\.23|\bARU\b))/i],
  ['rénovation d’un logement donnée à 23 %', /construção\/(?:renovação|remodelação).*23%|23%.*construção\/(?:renovação|remodelação)/i,
    ['IVA construção/renovação: 23% (taxa normal)', '23% (maioria dos serviços de construção/remodelação)']],
  ['taux réduit des équipements d’énergie', /verba 2\.26|IVA eficiência energética/i,
    ['bombas de calor, painéis solares (verba 2.26)', 'IVA eficiência energética: 6%'], /energ|solar|caldeira/i],
  ['hébergement ou entretien à 13 %', /13%[^.;:\n]*(?:alojamento|manutenção)/i,
    ['**13%** taxa intermédia (restauração, alojamento)', 'IVA português (23% normal, 13% manutenção)'], /\bIVA\b|\btaxa\b/i],
  ['titre exigé à partir de 16 750 €', /16[\s.]?750/,
    ['Alvará obrigatório para obras > 16.750 €', 'montante < 16 750 € e obra simples', 'montantHt >= 16750 ? alvara : mm'], /alvar|empreiteir|IMPIC|\bobra/i],
  ['alvará exigé dès le premier euro, certificado oublié', /alvará (?:do )?IMPIC ?:? obrigatório/i,
    ['Empreiteiros: alvará IMPIC obrigatório', 'Alvará do IMPIC obrigatório']],
  ['indépendant dispensé de titre', /não precisa de alvará (?:se|até|abaixo|para)\b/i, ['NÃO precisa de alvará se a obra for simples']],
  ['organisme disparu', /\bInCI\b/, ['alvará InCI/IMPIC']],
  ['classes d’alvará d’avant 2022', /166 ?k€|332 ?k€|664 ?k€|1[.,]328 ?M€/, ['Classes: 1 (≤166k€)', '4 (≤1.328M€)']],
  ['autoliquidação réservée aux sous-traitances', /subempreitadas (?:de construção )?B2B|autoliquidação.*(?:só|apenas) (?:n?as|em|para) subempreitadas/i,
    ['Autoliquidação IVA: subempreitadas B2B', 'nas subempreitadas de construção B2B', 'autoliquidação só nas subempreitadas']],
  ['IVA sur toutes les factures, autoliquidação oubliée', /liquidado em todas as faturas(?!, salvo)/i, ['IVA : liquidado em todas as faturas']],
  ['mention de facture fausse', /menção "IVA autoliquidado pelo adquirente"/i, ['sem IVA com a menção "IVA autoliquidado pelo adquirente"']],
  ['case de la déclaration périodique fausse', /campo 13 \(dedutível\)/i, ['no campo 3 (entregue) e campo 13 (dedutível)']],
]

/** Noms des règles fausses présentes dans un texte ; vide quand il n'y en a aucune. */
export const regrasFalsasEm = (texto: string): string[] =>
  REGRAS_FALSAS_OBRAS_PT
    .filter(([, regle, , contexte]) => regle.test(texto) && (!contexte || texto.split('\n').some(ligne => regle.test(ligne) && contexte.test(ligne))))
    .map(([nom]) => nom)
