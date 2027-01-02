import { expect, vi } from 'vitest'
import { lireNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'

/**
 * Aides des essais de l'envoi à l'IA (décision du 18/12/2026) : `fetch` espionné et contrôle « aucun nom connu de la
 * base ne figure dans le corps envoyé ». Données fictives seulement.
 */

/**
 * Vide la base d'essai en une opération. `viderBaseLocale` en ouvre une par table, et la base simulée garde et relit
 * toutes les opérations passées à chaque nouvelle : des centaines de remises à zéro prenaient des minutes.
 */
export const viderBaseEssai = () => ajDb.transaction('rw', ajDb.tables, () => Promise.all(ajDb.tables.map((table) => table.clear())))

/** Minuscules, sans accents. */
export const replier = (texte: string) => texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Mots qui ne désignent personne à eux seuls (particules, civilités, formes juridiques, mentions). */
const NEUTRES = new Set([
  'de', 'du', 'des', 'la', 'le', 'les', 'et', 'van', 'von', 'der', 'den', 'mme', 'mlle', 'monsieur', 'madame', 'maitre',
  'sci', 'sarl', 'sas', 'sasu', 'eurl', 'indivision', 'consorts', 'succession', 'societe', 'cabinet', 'fils', 'tribunal',
])

/**
 * Noms de la base retrouvés dans `corps` : nom complet (comparaison repliée) et, pour les personnes reconnues par
 * leurs parties, chaque mot distinctif écrit avec une majuscule, hors des mots d'un nom protégé (copropriété, métier,
 * ville, tribunal). Rend des libellés, à comparer à [].
 */
export async function nomsDeLaBaseDans(corps: unknown, nomsEcran: readonly string[] = []): Promise<string[]> {
  const noms = await lireNomsConnus()
  const texte = JSON.stringify(corps)
  const replie = replier(texte)
  const motsProteges = new Set(noms.proteges.flatMap((valeur) => replier(valeur).split(/[^\p{L}\p{N}]+/u)))
  const fuites: string[] = []
  const complets = [...noms.coproprietaires, ...noms.prestataires, ...noms.personnes, ...noms.complets.map(({ nom }) => nom), ...nomsEcran]
  for (const nom of complets) {
    if (!motsProteges.has(replier(nom)) && !noms.proteges.some((p) => replier(p) === replier(nom)) && replie.includes(replier(nom))) {
      fuites.push(`nom complet : ${nom}`)
    }
  }
  for (const nom of [...noms.coproprietaires, ...noms.personnes, ...nomsEcran]) {
    for (const mot of nom.split(/[^\p{L}\p{N}]+/u)) {
      const cle = replier(mot)
      if (mot.length < 3 || NEUTRES.has(cle) || motsProteges.has(cle)) continue
      const majuscule = mot[0].toUpperCase() + mot.slice(1)
      if (new RegExp(String.raw`(?<![\p{L}\p{N}-])${majuscule}(?![\p{L}\p{N}-])`, 'u').test(texte)) fuites.push(`mot « ${mot} » de ${nom}`)
    }
  }
  return fuites
}

export interface AppelEspionne {
  url: string
  corps: Record<string, unknown>
  signal: AbortSignal | null
}

/** Remplace `fetch` par un espion ; `repondre` reçoit le corps envoyé et rend le JSON de la réponse (ou un statut). */
export function espionnerFetch(repondre: (corps: Record<string, unknown>) => unknown = () => ({ text: 'ok' }), statut = 200) {
  const appels: AppelEspionne[] = []
  const espion = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const corps = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    appels.push({ url: String(url), corps, signal: init?.signal ?? null })
    return Response.json(repondre(corps), { status: statut })
  })
  vi.stubGlobal('fetch', espion)
  return { appels, espion }
}

/** Le corps envoyé porte le marqueur de protocole. */
export function attendreMarqueur(appel: AppelEspionne): void {
  expect(appel.corps.pseudonymes).toBe(1)
}
