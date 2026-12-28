/**
 * Fuseau de la machine pendant les tests d'un bloc, remis ensuite. À appeler dans le `describe` : posé en `beforeAll`, il
 * l'est avant l'horloge figée des `beforeEach` et des tests. Le fuseau de départ est remis par son nom : sous Windows,
 * retirer TZ ne le rend pas.
 */
import { afterAll, beforeAll } from 'vitest'

export function dansLeFuseau(fuseau: string): void {
  const depart = Intl.DateTimeFormat().resolvedOptions().timeZone
  beforeAll(() => { process.env.TZ = fuseau })
  afterAll(() => { process.env.TZ = depart })
}
