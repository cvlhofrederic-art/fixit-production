// Règles de l'écran Météo des chantiers : jours montrés, alertes, consignes et compteurs. Mesures et dates fictives.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourPrevu } from '@/lib/btp/alerte-meteo'
import { alertesDe, compterLesAlertes, consignesDe, dateDeDebut, iconeDuTemps, parDebut, prochainsJours } from '@/lib/btp/meteo-obras'

// Lundi 14 juin 2032, 23 h 30 à l'heure universelle.
const MAINTENANT = new Date('2032-06-14T23:30:00Z')
const JOURS = ['2032-06-13', '2032-06-14', '2032-06-15', '2032-06-16', '2032-06-17', '2032-06-18', '2032-06-19', '2032-06-20']
const CALME = { tempMax: 20, tempMin: 10, rain: 0, windMax: 15, weatherCode: 1 }
const jour = (date: string, mesures: Partial<JourPrevu> = {}): JourPrevu => ({ date, ...CALME, ...mesures })
/** Une carte dont la première journée est aujourd'hui, puis une mesure par jour. */
const carte = (...mesures: Partial<JourPrevu>[]) => prochainsJours({ jours: JOURS.slice(1).map((date, i) => jour(date, mesures[i])), decalage: 0 }, MAINTENANT)
const dates = (decalage: number | null) => prochainsJours({ jours: JOURS.map((date) => jour(date)), decalage }, MAINTENANT).map(({ date }) => date)

beforeEach(() => { vi.stubEnv('TZ', 'UTC') })
afterEach(() => { vi.unstubAllEnvs() })

describe('jours montrés', () => {
  it('les cinq premiers à partir d’aujourd’hui, à l’heure du chantier', () => {
    expect(dates(0)).toEqual(JOURS.slice(1, 6))
    // Une heure plus à l'est, il y est déjà mardi.
    expect(dates(3600)).toEqual(JOURS.slice(2, 7))
  })

  it('décalage inconnu : le jour de l’appareil', () => {
    expect(dates(null)).toEqual(JOURS.slice(1, 6))
    vi.stubEnv('TZ', 'Europe/Lisbon')
    expect(dates(null)).toEqual(JOURS.slice(2, 7))
  })

  it('un jour manquant laisse sa place au suivant, sans décaler aujourd’hui ni demain', () => {
    const jours = prochainsJours({ jours: [JOURS[2], JOURS[4]].map((date) => jour(date)), decalage: 0 }, MAINTENANT)
    expect(jours.map(({ rang }) => rang)).toEqual([1, 3])
  })

  it('prévisions toutes passées : aucun jour', () => {
    expect(prochainsJours({ jours: [jour(JOURS[0])], decalage: 0 }, MAINTENANT)).toEqual([])
  })
})

describe('alertes', () => {
  it.each([
    ['vent', { windMax: 60 }, { windMax: 60.1 }], ['pluie', { rain: 5 }, { rain: 5.1 }],
    ['gel', { tempMin: 0 }, { tempMin: -0.1 }], ['chaleur', { tempMax: 33 }, { tempMax: 33.1 }],
  ])('%s : au seuil, rien ; juste après, une alerte', (type, auSeuil, apres) => {
    expect(alertesDe(carte(auSeuil))).toEqual([])
    expect(alertesDe(carte(apres))).toEqual([type])
  })

  it('le cinquième jour compte, le sixième non', () => {
    expect(alertesDe(carte({}, {}, {}, {}, { rain: 9 }))).toEqual(['pluie'])
    expect(alertesDe(carte({}, {}, {}, {}, {}, { rain: 9 }))).toEqual([])
  })

  it('vent, pluie, gel, chaleur : toujours dans cet ordre, une fois chacune', () => {
    expect(alertesDe(carte({ tempMax: 40 }, { tempMin: -3 }, { rain: 9 }, { windMax: 80, rain: 9 }))).toEqual(['vent', 'pluie', 'gel', 'chaleur'])
  })

  it('compteurs : sans prévisions, un chantier n’est ni bon ni en alerte ; le vent compte aussi comme avertissement', () => {
    const cartes = [carte(), carte({ windMax: 70 }), carte({ tempMin: -1 }, { rain: 6 }), [], undefined]
    expect(compterLesAlertes(cartes)).toEqual({ ok: 1, avertissements: 2, vent: 1, gel: 1, sansPrevisions: 2 })
  })
})

describe('consignes', () => {
  const vent = carte({ windMax: 61.4 }, {}, { windMax: 72.6 })
  const chaleur = carte({}, { tempMax: 34.6 })
  const espaces = (consignes: string[]) => consignes.map((consigne) => consigne.replaceAll('\u00a0', ' '))
  const fr = (jours: typeof vent, pays: 'FR' | 'PT' = 'PT') => espaces(consignesDe(jours, pays, false))
  const pt = (jours: typeof vent, pays: 'FR' | 'PT' = 'PT') => espaces(consignesDe(jours, pays, true))

  it('chaque alerte dit tous ses jours', () => {
    expect(fr(vent)).toEqual(["Vent jusqu'à 73 km/h aujourd'hui, mer. 16/06 : suspendre les travaux en hauteur, échafaudages et toitures."])
    expect(pt(vent)).toEqual(['Vento até 73 km/h hoje, qua. 16/06: suspender trabalhos em altura, andaimes e coberturas.'])
    const pluie = carte({}, { rain: 7.4 }, {}, { rain: 12 })
    expect(fr(pluie)).toEqual(['Pluie de 7,4 mm demain, 12,0 mm jeu. 17/06 : reporter peintures extérieures, étanchéités et bétonnages.'])
    expect(pt(pluie)).toEqual(['Chuva de 7,4 mm amanhã, 12,0 mm qui. 17/06: adiar pinturas exteriores, impermeabilizações e betonagens.'])
    const gel = carte({ tempMin: -2.2 }, { tempMin: -4 })
    expect(fr(gel)).toEqual(["Gel prévu aujourd'hui (min. -2 °C), demain (min. -4 °C) : protéger bétonnages et mortiers, ne pas poser d'ITE ni de peinture le matin."])
    expect(pt(gel)).toEqual(['Gelo previsto hoje (mín. -2 °C), amanhã (mín. -4 °C): proteger betonagens e argamassas, não aplicar capoto nem tintas de manhã.'])
    expect(fr(chaleur)).toEqual(["Chaleur jusqu'à 35 °C demain : hydrater l'équipe, éviter les heures les plus chaudes et faire la cure du béton."])
    expect(pt(chaleur)).toEqual(['Calor até 35 °C amanhã: hidratar a equipa, evitar as horas de maior calor e curar o betão.'])
  })

  it('dimanche a son nom', () => {
    const [dimanche] = prochainsJours({ jours: [jour(JOURS[7], { rain: 9 })], decalage: 0 }, MAINTENANT)
    expect(fr([dimanche])[0]).toContain('Pluie de 9,0 mm dim. 20/06')
    expect(pt([dimanche])[0]).toContain('Chuva de 9,0 mm dom. 20/06')
  })

  it('société française : sa loi, dans les deux langues ; portugaise : des conseils seuls', () => {
    expect(fr(vent, 'FR')[0]).toContain('échafaudage et grue interdits (réglementation), seuls les lots intérieurs sont autorisés')
    expect(pt(vent, 'FR')[0]).toContain('proibido trabalhar em andaimes e com grua (regulamentação francesa), só são autorizados trabalhos interiores')
    expect(fr(chaleur, 'FR')[0]).toContain('horaires aménagés obligatoires (Code du travail)')
    expect(pt(chaleur, 'FR')[0]).toContain('horários de trabalho adaptados obrigatórios (Code du travail francês)')
    for (const consigne of [...fr(vent), ...pt(vent), ...fr(chaleur), ...pt(chaleur)]) expect(consigne).not.toMatch(/interdit|proibid|obligatoire|obrigatóri|Code du travail/i)
  })

  it('un arrondi qui cacherait le dépassement garde sa décimale', () => {
    expect(fr(carte({ windMax: 60.4, tempMin: -0.4, tempMax: 33.2 }))).toEqual([
      expect.stringContaining("Vent jusqu'à 60,4 km/h"), expect.stringContaining('(min. -0,4 °C)'), expect.stringContaining("Chaleur jusqu'à 33,2 °C"),
    ])
  })

  it('sans alerte : aucun impact, sur les seuls jours connus', () => {
    expect(fr(carte())).toEqual(['Aucun impact météo prévu cette semaine'])
    expect(pt(carte())).toEqual(['Sem impacto meteorológico previsto esta semana'])
    expect(fr(carte().slice(0, 3))).toEqual(['Aucun impact météo prévu sur les 3 jours connus'])
    expect(pt(carte().slice(0, 1))).toEqual(['Sem impacto meteorológico previsto no único dia conhecido'])
  })
})

it('icône du temps, selon le code du service', () => {
  const codes = { sun: [0], 'cloud-sun': [1, 2], cloud: [3], 'cloud-fog': [45, 48], 'cloud-drizzle': [51, 57], 'cloud-rain': [61, 67, 80, 82], 'cloud-snow': [71, 77, 85, 86], 'cloud-lightning': [95, 99] }
  for (const [icone, liste] of Object.entries(codes)) expect(liste.map(iconeDuTemps)).toEqual(liste.map(() => icone))
})

it('ordre des cartes : par début, sans date ou date illisible à la fin, dans leur ordre d’arrivée', () => {
  const chantiers = [{ id: 'a' }, { id: 'b', dateDebut: '2032-07-01' }, { id: 'c', dateDebut: 'bientôt' }, { id: 'd', dateDebut: '2031-01-05T00:00:00' }]
  expect(chantiers.sort(parDebut).map(({ id }) => id)).toEqual(['d', 'b', 'a', 'c'])
  expect(dateDeDebut({ dateDebut: 12 })).toBe('')
})
