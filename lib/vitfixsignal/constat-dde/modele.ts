// ── Vitfix Signal — constat amiable dégât des eaux : chargement du modèle ────────────────────────────────────────
//
// Le modèle (public/modeles/constat-amiable-degat-des-eaux.pdf, copie exacte du fichier de l'outil public existant) est
// un fichier statique. C'est la SEULE requête de l'outil : un GET sans corps, sans paramètre, sans cookie et sans
// adresse d'origine (l'adresse de la page porte le jeton de l'immeuble). Elle part dès que la proposition s'affiche, que
// la personne clique ou non (relecture du 07/12/2026, condition 14 : le chargement ne doit pas révéler l'ouverture de
// l'outil), et le résultat est gardé en mémoire : ensuite, l'outil n'émet plus aucune requête.

/** Adresse du modèle : fichier statique du site, sans aucun paramètre. */
export const CHEMIN_MODELE_CONSTAT_DDE = '/modeles/constat-amiable-degat-des-eaux.pdf'

let memoire: Promise<ArrayBuffer> | null = null

async function charger(): Promise<ArrayBuffer> {
  const reponse = await fetch(CHEMIN_MODELE_CONSTAT_DDE, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!reponse.ok) throw new Error('modele_indisponible')
  return reponse.arrayBuffer()
}

/**
 * Modèle du constat, chargé une seule fois par page. Un échec n'est pas gardé : l'appel suivant réessaie. L'erreur ne
 * porte qu'un code (« modele_indisponible »), jamais une donnée.
 */
export function chargerModeleConstatDde(): Promise<ArrayBuffer> {
  memoire ??= charger().catch((): never => {
    memoire = null
    throw new Error('modele_indisponible')
  })
  return memoire
}

/**
 * Oublie le modèle gardé en mémoire. Pour les tests seulement : « Effacer mes réponses » ne l'appelle PAS. Le modèle est
 * un fichier public, sans aucune donnée de la personne, et le garder évite toute requête après l'effacement.
 */
export function oublierModeleConstatDde(): void {
  memoire = null
}
