/**
 * Nombres, dates, métiers et tracés du design final : écrits comme dans la maquette, en portugais et en français. Les
 * espaces attendues sont celles de la maquette : fine entre les milliers (\u202f), insécable devant « € » (\u00a0).
 */
import { describe, expect, it } from 'vitest'
import {
  compte, compteInsecable, ecartSigne, euros, eurosSignes, evolution, jourCourt, jourMois, jourMoisAnnee, joursEntre, moisCourt, moisDansUnePhrase, moisEtAnnee,
  moisSousColonne, nombre, nomCourt, nomDuMois, pourcent, rangDansLaSemaine,
} from '@/components/dashboard/final/commun/formats'
import { nomDuRole } from '@/components/dashboard/final/commun/roles'
import { courbeMonotone, echelle, graduationEnEuros, graduations, type PointDeCourbe } from '@/components/dashboard/final/commun/traces'

describe('nombres et montants', () => {
  it('espace fine entre les milliers, virgule, décimales arrondies', () => {
    expect([nombre(7), nombre(1234567), nombre(-4200.456, 2), nombre(12.05, 1)]).toEqual(['7', '1\u202f234\u202f567', '-4\u202f200,46', '12,1'])
  })

  it('un zéro n’a jamais de signe, une valeur illisible vaut zéro', () => {
    expect([nombre(-0.004, 2), nombre(Number.NaN), nombre(Infinity, 1)]).toEqual(['0,00', '0', '0,0'])
  })

  it('les décimales inutiles disparaissent, les utiles restent', () => {
    expect([euros(147250), euros(36418.75), euros(5200.5), euros(-12), euros(0.999)])
      .toEqual(['147\u202f250\u00a0€', '36\u202f418,75\u00a0€', '5\u202f200,50\u00a0€', '-12\u00a0€', '1\u00a0€'])
    expect([pourcent(41.26), pourcent(30), pourcent(99.96), pourcent(-3.21)]).toEqual(['41,3%', '30%', '100%', '-3,2%'])
    expect([pourcent(12.5, '\u00a0'), pourcent(30, ' ')]).toEqual(['12,5\u00a0%', '30 %'])
  })

  it('écart : son signe et toujours une décimale ; nul, sans signe', () => {
    expect([ecartSigne(12.46), ecartSigne(-3), ecartSigne(0), ecartSigne(-0.04), ecartSigne(1250)]).toEqual(['+12,5', '\u22123,0', '0,0', '0,0', '+1\u202f250,0'])
    expect([eurosSignes(1234.5), eurosSignes(-50)]).toEqual(['+1\u202f234,50\u00a0€', '\u221250\u00a0€'])
  })

  it('évolution en % ; rien avant, ou un mois négatif : rien à comparer', () => {
    expect([evolution(150, 100), evolution(0, 80), evolution(-20, 80)]).toEqual([50, -100, -125])
    expect([evolution(150, 0), evolution(150, -10)]).toEqual([null, null])
  })

  it('zéro prend le singulier en français, le pluriel en portugais', () => {
    expect([0, 1, 2].map(n => compte(n, 'jour', 'jours', false))).toEqual(['0 jour', '1 jour', '2 jours'])
    expect([0, 1, 2].map(n => compte(n, 'dia', 'dias', true))).toEqual(['0 dias', '1 dia', '2 dias'])
    expect([0, 1, 1200].map(n => compteInsecable(n, 'dia', 'dias', true))).toEqual(['0\u00a0dias', '1\u00a0dia', '1\u202f200\u00a0dias'])
  })
})

describe('dates', () => {
  const mercredi = new Date(2026, 11, 23, 22, 30)

  it('écrites dans les deux langues', () => {
    expect([jourMois(new Date(2027, 0, 5)), jourMoisAnnee(new Date(2027, 0, 5))]).toEqual(['05/01', '05/01/2027'])
    expect([true, false].map(pt => [nomDuMois(mercredi, pt), moisDansUnePhrase(mercredi, pt), moisCourt(mercredi, pt), jourCourt(mercredi, pt)]))
      .toEqual([['Dezembro', 'dezembro', 'Dez', 'Qua'], ['Décembre', 'décembre', 'Déc.', 'Mer']])
  })

  it('mois d’un titre et sous une colonne', () => {
    expect([moisEtAnnee(mercredi, true), moisEtAnnee(mercredi, false)]).toEqual(['Dezembro de 2026', 'Décembre 2026'])
    expect([1, 6, 11].map(m => new Date(2026, m, 1)).map(d => [moisSousColonne(d, true), moisSousColonne(d, false)])).toEqual([['Fev', 'Fév'], ['Jul', 'Juil'], ['Dez', 'Déc']])
  })

  it('jours du calendrier, sans les heures ni le changement d’heure', () => {
    expect(joursEntre(mercredi, new Date(2026, 11, 24, 0, 5))).toBe(1)
    expect(joursEntre(mercredi, new Date(2026, 11, 23, 1, 0))).toBe(0)
    expect(joursEntre(mercredi, new Date(2026, 10, 29))).toBe(-24)
    expect(joursEntre(new Date(2027, 2, 27), new Date(2027, 2, 29))).toBe(2)
  })

  it('la semaine commence le lundi', () => {
    expect([21, 23, 27].map(j => rangDansLaSemaine(new Date(2026, 11, j)))).toEqual([0, 2, 6])
  })
})

describe('nomCourt', () => {
  it('garde les travaux, écrit le lieu à part ; un nom sans lieu ne change pas', () => {
    expect([nomCourt('Telhado · Rua de Cima · Braga'), nomCourt('Muro - norte'), nomCourt('')]).toEqual(['Telhado', 'Muro - norte', ''])
  })
})

describe('métiers', () => {
  it('nommés dans la langue de l’écran ; un métier inconnu est un ouvrier', () => {
    expect([nomDuRole('chef_chantier', true), nomDuRole('chef_chantier', false)]).toEqual(['Encarregado', "Chef d'équipe"])
    expect([nomDuRole('', true), nomDuRole('stagiaire', false)]).toEqual(['Operário', 'Ouvrier'])
    expect([nomDuRole('comptable', true), nomDuRole('comptable', false)]).toEqual(['Contabilista', 'Comptable'])
  })
})

describe('axes et courbes', () => {
  it('graduations rondes, cinq intervalles au plus', () => {
    expect(graduations(echelle(47300))).toEqual([0, 10000, 20000, 30000, 40000, 50000])
    for (const maximum of [0.03, 1, 7, 99, 1250, 47300, 152800, 5_000_000]) {
      const axe = echelle(maximum)
      expect(axe.maximum, String(maximum)).toBeGreaterThanOrEqual(maximum)
      expect(graduations(axe).length, String(maximum)).toBeLessThanOrEqual(6)
      // Pas d'axe deux fois trop haut : les barres resteraient écrasées en bas.
      expect(axe.maximum, String(maximum)).toBeLessThan(maximum * 2)
    }
  })

  it('rien à montrer : un axe de 0 à 1', () => {
    for (const maximum of [0, -5, Number.NaN, Infinity]) expect(echelle(maximum)).toEqual({ pas: 1, maximum: 1 })
  })

  const axeEcrit = (plusHaut: number) => {
    const { pas, maximum } = echelle(plusHaut)
    return graduations({ pas, maximum }).map((valeur) => graduationEnEuros(valeur, maximum))
  }

  it('milliers d’euros, avec les seules décimales qui comptent ; petit axe : en euros', () => {
    expect([0, 2500, 10000, 1_500_000].map((valeur) => graduationEnEuros(valeur, 1_500_000))).toEqual(['0', '2,5\u00a0k€', '10\u00a0k€', '1\u202f500\u00a0k€'])
    expect(axeEcrit(1200)).toEqual(['0', '0,25\u00a0k€', '0,5\u00a0k€', '0,75\u00a0k€', '1\u00a0k€', '1,25\u00a0k€'])
    expect(axeEcrit(230)).toEqual(['0', '50\u00a0€', '100\u00a0€', '150\u00a0€', '200\u00a0€', '250\u00a0€'])
  })

  it('jamais deux fois la même graduation, de quelques centimes à plusieurs millions', () => {
    for (let plusHaut = 0.05; plusHaut < 9_000_000; plusHaut *= 1.07) {
      const axe = axeEcrit(plusHaut)
      expect(new Set(axe).size, `${plusHaut} : ${axe.join(' · ')}`).toBe(axe.length)
    }
  })

  it('la courbe passe par chaque point sans jamais dépasser les valeurs', () => {
    const points: PointDeCourbe[] = [[0, 100], [40, 0], [80, 0], [120, 60], [160, 100]]
    const trace = courbeMonotone(points)
    const arrivees = [...trace.matchAll(/ ([\d.-]+),([\d.-]+)(?=C|$)/g)].map(m => [Number(m[1]), Number(m[2])])
    expect(arrivees).toEqual(points.slice(1).map(p => [...p]))
    const hauteurs = [...trace.matchAll(/[\d.-]+,([\d.-]+)/g)].map(m => Number(m[1]))
    expect(Math.min(...hauteurs)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...hauteurs)).toBeLessThanOrEqual(100)
  })

  it('aucun point, ou un seul : pas de courbe à calculer', () => {
    expect([courbeMonotone([]), courbeMonotone([[3, 4]])]).toEqual(['', 'M3.0,4.0'])
  })
})
