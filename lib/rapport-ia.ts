// ══════════════════════════════════════════════════════════════════════════════
// lib/rapport-ia.ts — Texte du rapport d'intervention de l'appli des artisans (route /api/rapport-ia)
// Ce rapport est remis au client : il ne dit que le jour, l'adresse, l'artisan et ce que celui-ci a écrit à la fin de
// l'intervention. L'IA met seulement sa note au propre, mot pour mot (Groq, Workers AI en relais : lib/ai/relais.ts).
// Si elle échoue, ou si elle ajoute, perd ou déplace un mot, la note est reprise telle quelle : ne plante jamais.
// ══════════════════════════════════════════════════════════════════════════════

import { appelerIA } from '@/lib/ai/relais'
import { dateLisible } from '@/lib/agenda/dates'
import { GROQ_MODEL_PRIMARY } from '@/lib/constants'
import { logger } from '@/lib/logger'

export type LangueRapport = 'fr' | 'pt'

export interface DonneesChantier {
  langue: LangueRapport
  /** « AAAA-MM-JJ » */
  jour: string
  // Vides quand le logiciel ne les connaît pas : le texte n'en parle pas.
  adresse?: string | null
  artisan?: string | null
  /** Ce que l'artisan a écrit à la fin de l'intervention : la seule source sur les travaux. */
  note?: string | null
}

export interface ContenuRapportIA {
  introduction: string
  travaux_realises: string
  observations: string
  conclusion: string
  source: 'groq' | 'fallback_structurel'
  genere_par_ia: boolean
}

// ── Texte sans IA ────────────────────────────────────────────────────────────

const DATE = { day: 'numeric', month: 'long', year: 'numeric' } as const
const TEXTES = {
  fr: {
    debut: (jour: string) => `Intervention réalisée le ${dateLisible(jour, 'fr-FR', { weekday: 'long', ...DATE })}`,
    adresse: ", à l'adresse suivante : ", fin: 'Intervention réalisée', artisan: ' par ',
  },
  pt: {
    debut: (jour: string) => `Intervenção realizada a ${dateLisible(jour, 'pt-PT', DATE)}`,
    adresse: ', na seguinte morada: ', fin: 'Intervenção realizada', artisan: ' por ',
  },
}

/** Une phrase, avec sa donnée si elle est connue. Un seul point final : « Exemple Lda. » en a déjà un. */
const phrase = (debut: string, liaison: string, donnee: string | null | undefined): string => {
  const connue = donnee?.trim()
  return (connue ? debut + liaison + connue : debut).replace(/\.?$/, '.')
}

/** Pas d'observations : le logiciel n'en connaît pas, l'artisan peut en écrire avant l'envoi. */
export function texteSansIA({ langue, jour, adresse, artisan, note }: DonneesChantier): ContenuRapportIA {
  const textes = TEXTES[langue]
  return {
    introduction: phrase(textes.debut(jour), textes.adresse, adresse),
    travaux_realises: note?.trim() ?? '',
    observations: '',
    conclusion: phrase(textes.fin, textes.artisan, artisan),
    source: 'fallback_structurel',
    genere_par_ia: false,
  }
}

// ── Contrôle du texte de l'IA ────────────────────────────────────────────────

/** Petits mots, en français puis en portugais : les seuls que l'IA peut ajouter ou enlever. Ni verbe, ni négation. */
const PETITS_MOTS = new Set(`a le la les l un une de du des d et en au aux dans sur avec ne
  o os as um uma uns umas do da dos das e em no na nos nas num numa ao aos com`.split(/\s+/))

/** Abrégés courants d'une note en portugais, que l'IA peut écrire en entier. */
const ABREGES: Record<string, string> = { n: 'nao', 's/': 'sem ', 'c/': 'com ', 'p/': 'para ' }

/**
 * Texte sans accents, majuscules ni lettres doubles. Un « + » en fin de phrase ou devant « de » veut dire « plus », ailleurs
 * « et » ; « dû au » est une cause, pas l'article « du » ; « j'ai changer », faute courante, se lit « j'ai changé ».
 */
const simplifier = (texte: string): string => texte.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('œ', 'oe')
  .replace(/\bn['’]/g, 'ne ').replace(/(?<![\w'’])(?:n(?![\w.°])|[cps]\/)/g, (abrege) => ABREGES[abrege])
  .replace(/\+(?= *(?:de\b|d['’])|(?! *[\p{L}\d]))/gu, ' plus ').replaceAll('+', ',')
  .replace(/\bdue?s?(?= aux? | a )/g, 'cause').replace(/([a-z])\1(?=[a-z])/g, '$1')
  .replace(/\b(ai|ont|ete|est|sont) ([a-z]+)er\b/g, '$1 $2e')

/** Les mots, les nombres et les signes (« ? », « % », « € »…) d'un texte simplifié, sans marque de genre ni de pluriel. */
const suite = (texte: string): string[] => (texte.match(/-?\d+(?:[.,]\d+)?|\p{L}+|[^\s\p{L}\d.,;:!'’"«»“”()/–—-]/gu) ?? [])
  .filter((mot) => !PETITS_MOTS.has(mot))
  .map((mot) => mot.replace(',', '.').replace(/(?<=[a-z]{2})[sx]$/, '').replace(/(?<=[a-z]{4})e?e$|(?<=[ai]d)[ao]$/, ''))

/**
 * Vrai si l'IA a gardé la note : chaque morceau, entre deux signes de ponctuation, se retrouve en entier et à son rang dans les
 * travaux ou dans les observations, et rien d'autre. L'ordre compte : « joint changé, siphon usé » a les mêmes mots que
 * « joint et siphon usé changés ».
 */
export function ditLaNote(travaux: string, observations: string, note: string): boolean {
  const restes = [travaux, observations].map((texte) => suite(simplifier(texte)))
  const morceaux = simplifier(note).split(/[,;:.](?!\d)|[!\n]|(?<=\?)|\s[–—-]\s/).map(suite)
  return morceaux.every((morceau) => {
    const reste = restes.find((mots) => morceau.every((mot, rang) => mots[rang] === mot))
    reste?.splice(0, morceau.length)
    return reste !== undefined
  }) && restes.every((reste) => reste.length === 0)
}

// ── Note mise au propre par l'IA ─────────────────────────────────────────────

const consigneFr = (note: string): string => `Tu mets au propre la note d'un artisan, pour le rapport d'intervention remis à son client.

NOTE DE L'ARTISAN :
"""
${note}
"""

RÈGLES :
- Corrige les accents, les majuscules, les accords et la ponctuation, en français.
- Garde tous les mots de la note, dans le même ordre : pas de synonyme, pas d'abréviation développée, les nombres comme ils sont écrits.
- N'ajoute que les petits mots qui manquent (le, de, à, en, dans, sur, avec, et), jamais un verbe : ni « j'ai », ni « était ».
- N'ajoute aucune information : ni cause, ni résultat, ni contrôle, ni nettoyage, ni matériau, ni durée, ni conseil, ni qualité du travail, ni accord du client.
- Répartis la note entre les deux champs du JSON sans couper ce qui est écrit entre deux signes de ponctuation.
- Texte brut : ni titre, ni liste, ni mise en forme.

Exemple : la note « joint evier cuisine changé, 2 colliers posés, siphon a changer » devient « Joint de l'évier de la cuisine changé, 2 colliers posés. » et « Siphon à changer. »

Réponds seulement avec ce JSON :
{"travaux_realises": "ce que l'artisan a fait", "observations": "le reste de la note : constats, choses à faire ; une chaîne vide s'il n'y en a pas"}`

const consignePt = (note: string): string => `Passas a limpo a nota de um profissional, para o relatório de intervenção entregue ao seu cliente.

NOTA DO PROFISSIONAL:
"""
${note}
"""

REGRAS:
- Corrige os acentos, as maiúsculas, as concordâncias e a pontuação, em português de Portugal.
- Mantém todas as palavras da nota, pela mesma ordem: sem sinónimos, com os números tal como estão escritos. Só estas abreviaturas se escrevem por extenso: «n» (não), «s/» (sem), «c/» (com), «p/» (para).
- Acrescenta só as palavras pequenas em falta (o, de, a, em, com, e), nunca um verbo: nem «foi», nem «estava».
- Não acrescentes nenhuma informação: nem causa, nem resultado, nem verificação, nem limpeza, nem material, nem duração, nem conselho, nem qualidade do trabalho, nem acordo do cliente.
- Reparte a nota pelos dois campos do JSON sem cortar o que está escrito entre dois sinais de pontuação.
- Texto simples: sem títulos, sem listas, sem formatação.

Exemplo: a nota «vedante torneira cozinha trocado, 2 abraçadeiras colocadas, falta trocar sifao» passa a «Vedante da torneira da cozinha trocado, 2 abraçadeiras colocadas.» e «Falta trocar o sifão.»

Responde apenas com este JSON:
{"travaux_realises": "o que o profissional fez", "observations": "o resto da nota: constatações, o que falta fazer; uma cadeia vazia se não houver"}`

/** Sans le message de JSON.parse, qui cite la réponse et finirait dans les journaux. */
function lireReponse(contenu: string | null | undefined): Record<string, unknown> | null {
  try { return JSON.parse(contenu ?? '') } catch { throw new Error('réponse illisible') }
}

async function mettreAuPropre(note: string, langue: LangueRapport) {
  const reponse = await appelerIA({
    messages: [{ role: 'user', content: langue === 'pt' ? consignePt(note) : consigneFr(note) }],
    temperature: 0.2,
    max_tokens: 900,
    response_format: { type: 'json_object' },
    // En portugais, pas de repli sur le petit modèle de Groq, moins sûr en portugais du Portugal (comme les agents de /pt).
  }, { contexte: 'rapport-ia', ...(langue === 'pt' ? { fallbackModel: GROQ_MODEL_PRIMARY } : {}) })

  const contenu = lireReponse(reponse.choices[0]?.message?.content)
  const lire = (champ: 'travaux_realises' | 'observations') => {
    const texte = contenu?.[champ]
    // Espaces fines, traits insécables et signe moins des modèles : le PDF ne sait pas les écrire, la ligne serait illisible.
    return typeof texte === 'string' ? texte.replace(/\s+/g, ' ').replace(/[\u2010\u2011\u2212]/g, '-').trim() : ''
  }
  const travaux_realises = lire('travaux_realises')
  const observations = lire('observations')
  if (!(travaux_realises || observations)) throw new Error('réponse vide')
  if (!ditLaNote(travaux_realises, observations, note)) throw new Error("texte de l'IA différent de la note")
  return { travaux_realises, observations }
}

// ── Fonction principale ──────────────────────────────────────────────────────

export async function genererTexteRapport(donnees: DonneesChantier): Promise<ContenuRapportIA> {
  const contenu = texteSansIA(donnees)
  const note = contenu.travaux_realises
  // Sans note, l'IA n'a rien à mettre au propre : elle ne pourrait qu'inventer.
  if (!note || process.env.RAPPORT_IA_ACTIF !== 'true') return contenu
  try {
    return { ...contenu, ...(await mettreAuPropre(note, donnees.langue)), source: 'groq', genere_par_ia: true }
  } catch (err) {
    logger.warn('[rapport-ia] note de l’artisan reprise telle quelle', { cause: err instanceof Error ? err.message : String(err) })
    return contenu
  }
}
