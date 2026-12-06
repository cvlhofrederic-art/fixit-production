/** Attentes de 1 ms au plus avant de conclure que l'horloge est figée (Date simulée par vi.useFakeTimers). */
const ESSAIS_MAX = 1000

/**
 * Attend que l'horloge passe à la milliseconde suivante.
 *
 * Les comptes bancaires sont rangés dans l'ordre de création (listerComptesBancaires, db/comptes-bancaires.ts), lu sur
 * leur createdAt : une date ISO à la milliseconde. Deux comptes créés par un test coup sur coup peuvent tomber dans la
 * même milliseconde (CI rapide) : ils sont alors ex aequo, et leur identifiant aléatoire les départage (ordre de la clé
 * dans IndexedDB). Le tableau des comptes, le compte rapproché choisi d'abord et les bandeaux qui nomment plusieurs
 * comptes suivent cet ordre : un test qui en dépend échouait une fois sur deux dans ce cas (CI de la PR #945, 06/12/2026).
 *
 * Appelée avant une création, elle donne au compte créé un createdAt strictement plus grand que celui des comptes déjà
 * créés (tant que l'horloge du système ne recule pas), comme pour deux comptes saisis l'un après l'autre à l'écran. Elle
 * ne lit que l'avancée de l'horloge, jamais sa valeur. Pas sous des minuteurs simulés (vi.useFakeTimers) : setTimeout
 * simulé, l'attente ne finit pas ; Date seule figée, elle lève une erreur après ESSAIS_MAX attentes.
 */
export async function millisecondeSuivante(): Promise<void> {
  const depart = Date.now()
  for (let essai = 0; Date.now() <= depart; essai += 1) {
    if (essai >= ESSAIS_MAX) throw new Error('millisecondeSuivante : l’horloge ne bouge plus (Date figée par vi.useFakeTimers ?).')
    await new Promise((resoudre) => setTimeout(resoudre, 1))
  }
}
