import { FUSEAU_TESTS } from './fuseau-paris'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { dateVersFrOuVide } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import type { Fiche360Copropriete } from '@/lib/administrateur-judiciaire/domain/fiche-360'
import type { IntentionFixy } from '@/lib/administrateur-judiciaire/domain/fixy/intentions'
import { repondreDemandeFixy, type DonneesFixy } from '@/lib/administrateur-judiciaire/domain/fixy/reponses'
import { revivre } from './oracle'

/**
 * Réponses du référent métier du 09/12/2026, #986 · c6 A (3) : Fixy écrivait « Ordonnance du 04/11/2024 » pour
 * l'ordonnance des Tilleuls du 05/11/2024, datée ainsi sur Ordonnances & missions.
 * Cause : la base enregistre les dates à minuit, heure locale ; Fixy lisait la date en temps universel (toISOString,
 * repris de la maquette). À l'est d'UTC (Paris : minuit = 23:00 UTC la veille), c'était encore la veille. L'écran,
 * lui, lit les composantes locales (dateVersFrOuVide).
 * Le fuseau est fixé dans le test (process.env.TZ) ; les dates sont recréées à minuit dans ce fuseau, comme la base.
 */

const entrees = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'fixy-entrees.json'), 'utf8')) as {
  demo: { fichesCopro: Record<string, unknown> }
}

/** Fiche 360 de la démonstration, dates recréées à minuit dans le fuseau courant. */
const fiche = (code: string): Fiche360Copropriete => revivre(entrees.demo.fichesCopro[code]) as Fiche360Copropriete

const intention = (copro: Fiche360Copropriete): IntentionFixy => ({
  texte: copro.vue.nom,
  cible: {
    id: `copro:${copro.vue.code}`,
    type: 'copro',
    label: copro.vue.nom,
    sub: '',
    icon: 'building',
    route: 'fiche360',
    selection: { code: copro.vue.code },
  },
  detail: null,
  confiance: 'forte',
  type: 'copro',
})

const donnees = (copro: Fiche360Copropriete): DonneesFixy => ({
  reference: '2026-06-04',
  ficheCopro: (code) => (code === copro.vue.code ? copro : null),
  fichePersonne: () => null,
  copros: [{ code: copro.vue.code, nom: copro.vue.nom }],
  ordresDeService: [],
  impayes: [],
})

/** Date de l'ordonnance écrite par Fixy dans sa réponse sur la copropriété. */
const dateEcriteParFixy = (copro: Fiche360Copropriete): string | undefined =>
  /^Ordonnance du (\S+) · /.exec(repondreDemandeFixy(intention(copro), donnees(copro)).lignes[1])?.[1]

const ORDONNANCES_DEMO: [string, string][] = [
  ['TL', '05/11/2024'],
  ['LM', '12/03/2026'],
  ['CV', '22/07/2025'],
  ['VM', '28/04/2026'],
]

afterEach(() => {
  process.env.TZ = FUSEAU_TESTS
})

describe('Fixy — date de l’ordonnance : celle d’Ordonnances & missions, quel que soit le fuseau', () => {
  it('le fuseau du test est bien appliqué : à Paris, minuit du 05/11/2024 est encore le 04/11 en temps universel', () => {
    process.env.TZ = 'Europe/Paris'
    expect(new Date(2024, 10, 5).toISOString().slice(0, 10)).toBe('2024-11-04')
  })

  it('Les Tilleuls, à Paris : « Ordonnance du 05/11/2024 », plus le 04/11/2024', () => {
    process.env.TZ = 'Europe/Paris'
    const tilleuls = fiche('TL')
    expect(repondreDemandeFixy(intention(tilleuls), donnees(tilleuls)).lignes[1]).toMatch(/^Ordonnance du 05\/11\/2024 · 18 mois · /)
  })

  it.each(['Europe/Paris', 'Asia/Tokyo', 'UTC', 'America/Sao_Paulo'])('%s : même date que l’écran, pour les quatre copropriétés', (fuseau) => {
    process.env.TZ = fuseau
    for (const [code, date] of ORDONNANCES_DEMO) {
      const copro = fiche(code)
      expect(dateEcriteParFixy(copro), code).toBe(date)
      expect(dateEcriteParFixy(copro), code).toBe(dateVersFrOuVide(copro.vue.ordonnance))
    }
  })
})
