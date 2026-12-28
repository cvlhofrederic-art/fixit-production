// Règles de l'écran Météo des chantiers (design final) : jours montrés, alertes d'une carte, consignes et compteurs.
// Mêmes seuils et mêmes mesures, non arrondies, que la notification et l'e-mail de la veille (lib/btp/alerte-meteo.ts).

import { dateDeCle, joursEntre } from '@/lib/agenda/dates'
import {
  dateLocale, debutDuChantier, momentAuChantier, motifsDuJour, SEUILS_ALERTE_METEO, type JourPrevu, type TypeMotifAlerte,
} from '@/lib/btp/alerte-meteo'
import { NOMS_JOURS_COURTS, type JourSemaine } from '@/lib/btp/calendrier-obra'
import type { Pays } from '@/lib/btp/geocodage'
import type { CarteMeteo } from '@/lib/btp/meteo-previsions'

/** Jours montrés sur une carte, et seuls comptés dans ses alertes. */
export const JOURS_MONTRES = 5

export interface JourMontre extends JourPrevu {
  /** 0 aujourd'hui, 1 demain… au chantier. */
  rang: number
  alertes: TypeMotifAlerte[]
}

/** Jours à venir dont toutes les mesures sont connues, aujourd'hui compris ; aucun : la carte n'a pas de prévisions. */
export function prochainsJours({ jours, decalage }: Pick<CarteMeteo, 'jours' | 'decalage'>, maintenant: Date): JourMontre[] {
  const aujourdhui = decalage === null ? dateLocale(maintenant) : momentAuChantier(maintenant.getTime(), decalage).date
  return jours.filter(({ date }) => date >= aujourdhui).slice(0, JOURS_MONTRES)
    .map((jour) => ({ ...jour, rang: joursEntre(aujourdhui, jour.date), alertes: motifsDuJour(jour).map(({ type }) => type) }))
}

/** La première donne son étiquette à la carte. */
const ORDRE_DES_ALERTES: readonly TypeMotifAlerte[] = ['vent', 'pluie', 'gel', 'chaleur']

export const alertesDe = (jours: readonly JourMontre[]): TypeMotifAlerte[] =>
  ORDRE_DES_ALERTES.filter((type) => jours.some(({ alertes }) => alertes.includes(type)))

/** Chantiers par état ; sans prévisions, un chantier n'est ni bon ni en alerte. */
export function compterLesAlertes(cartes: readonly (readonly JourMontre[] | undefined)[]) {
  const lues = cartes.filter((jours) => jours !== undefined && jours.length > 0).map((jours) => alertesDe(jours ?? []))
  const avec = (type: TypeMotifAlerte) => lues.filter((alertes) => alertes.includes(type)).length
  const avertissements = lues.filter((alertes) => alertes.length > 0).length
  return { ok: lues.length - avertissements, avertissements, vent: avec('vent'), gel: avec('gel'), sansPrevisions: cartes.length - lues.length }
}

const DEPASSE: Readonly<Record<TypeMotifAlerte, (valeur: number) => boolean>> = {
  vent: (v) => v > SEUILS_ALERTE_METEO.ventKmh, pluie: (v) => v > SEUILS_ALERTE_METEO.pluieMm,
  gel: (v) => v < SEUILS_ALERTE_METEO.gelC, chaleur: (v) => v > SEUILS_ALERTE_METEO.chaleurC,
}

const avecVirgule = (valeur: number, decimales: number): string => valeur.toFixed(decimales).replace('.', ',')

/** Mesure à l'unité ; au dixième quand l'arrondi cacherait le dépassement : « 60 km/h » ne dépasse pas 60. */
const mesure = (type: TypeMotifAlerte, valeur: number): string => avecVirgule(valeur, DEPASSE[type](Math.round(valeur)) ? 0 : 1)

/** « demain », « ven. 25/12 ». */
function quand({ date, rang }: JourMontre, isPt: boolean): string {
  if (rang === 0) return isPt ? 'hoje' : "aujourd'hui"
  if (rang === 1) return isPt ? 'amanhã' : 'demain'
  const nom = NOMS_JOURS_COURTS[isPt ? 'pt' : 'fr'][(dateDeCle(date).getDay() || 7) as JourSemaine]
  return `${nom.toLowerCase()}. ${date.slice(8, 10)}/${date.slice(5, 7)}`
}

type Langues = Readonly<Record<'fr' | 'pt', string>>
const partout = (textes: Langues): Readonly<Record<Pays, Langues>> => ({ FR: textes, PT: textes })

/**
 * Ce qu'une alerte change au chantier. Le pays de la société décide, la langue donne les mots : la réglementation et le
 * Code du travail français ne valent qu'en France ; aucun texte de loi portugais n'a été vérifié, donc des conseils seuls.
 */
const CONSIGNES: Readonly<Record<TypeMotifAlerte, Readonly<Record<Pays, Langues>>>> = {
  vent: {
    FR: {
      fr: 'échafaudage et grue interdits (réglementation), seuls les lots intérieurs sont autorisés.',
      pt: 'proibido trabalhar em andaimes e com grua (regulamentação francesa), só são autorizados trabalhos interiores.',
    },
    PT: { fr: 'suspendre les travaux en hauteur, échafaudages et toitures.', pt: 'suspender trabalhos em altura, andaimes e coberturas.' },
  },
  pluie: partout({ fr: 'reporter peintures extérieures, étanchéités et bétonnages.', pt: 'adiar pinturas exteriores, impermeabilizações e betonagens.' }),
  gel: partout({
    fr: "protéger bétonnages et mortiers, ne pas poser d'ITE ni de peinture le matin.",
    pt: 'proteger betonagens e argamassas, não aplicar capoto nem tintas de manhã.',
  }),
  chaleur: {
    FR: {
      fr: "horaires aménagés obligatoires (Code du travail), hydrater l'équipe et faire la cure du béton.",
      pt: 'horários de trabalho adaptados obrigatórios (Code du travail francês), hidratar a equipa e curar o betão.',
    },
    PT: {
      fr: "hydrater l'équipe, éviter les heures les plus chaudes et faire la cure du béton.",
      pt: 'hidratar a equipa, evitar as horas de maior calor e curar o betão.',
    },
  },
}

/** Ce qui est prévu, avec tous les jours touchés. */
function constat(type: TypeMotifAlerte, touches: readonly JourMontre[], isPt: boolean): string {
  const jours = touches.map((jour) => quand(jour, isPt)).join(', ')
  if (type === 'vent') return `${isPt ? 'Vento até' : "Vent jusqu'à"} ${mesure(type, Math.max(...touches.map(({ windMax }) => windMax)))} km/h ${jours}`
  if (type === 'chaleur') return `${isPt ? 'Calor até' : "Chaleur jusqu'à"} ${mesure(type, Math.max(...touches.map(({ tempMax }) => tempMax)))} °C ${jours}`
  if (type === 'pluie') return `${isPt ? 'Chuva de' : 'Pluie de'} ${touches.map((jour) => `${avecVirgule(jour.rain, 1)} mm ${quand(jour, isPt)}`).join(', ')}`
  return `${isPt ? 'Gelo previsto' : 'Gel prévu'} ${touches.map((jour) => `${quand(jour, isPt)} (${isPt ? 'mín.' : 'min.'} ${mesure(type, jour.tempMin)} °C)`).join(', ')}`
}

function aucunImpact(jours: number, isPt: boolean): string {
  const debut = isPt ? 'Sem impacto meteorológico previsto' : 'Aucun impact météo prévu'
  if (jours >= JOURS_MONTRES) return `${debut} ${isPt ? 'esta semana' : 'cette semaine'}`
  if (jours === 1) return `${debut} ${isPt ? 'no único dia conhecido' : 'le seul jour connu'}`
  return `${debut} ${isPt ? `nos ${jours} dias conhecidos` : `sur les ${jours} jours connus`}`
}

/** Une phrase par alerte de la carte ; sans alerte, une seule qui le dit. */
export function consignesDe(jours: readonly JourMontre[], pays: Pays, isPt: boolean): string[] {
  const alertes = alertesDe(jours)
  if (alertes.length === 0) return [aucunImpact(jours.length, isPt)]
  return alertes.map((type) => {
    const touches = jours.filter((jour) => jour.alertes.includes(type))
    // Espace insécable : une ligne ne commence pas par « : ».
    return `${constat(type, touches, isPt)}${isPt ? '' : '\u00a0'}: ${CONSIGNES[type][pays][isPt ? 'pt' : 'fr']}`
  })
}

/** Icônes de Lucide, par code du temps (WMO) croissant : jusqu'à ce code compris. */
const ICONES_DU_TEMPS = [
  [0, 'sun'], [2, 'cloud-sun'], [3, 'cloud'], [48, 'cloud-fog'], [57, 'cloud-drizzle'], [67, 'cloud-rain'], [77, 'cloud-snow'],
  [82, 'cloud-rain'], [86, 'cloud-snow'],
] as const
export type IconeDuTemps = (typeof ICONES_DU_TEMPS)[number][1] | 'cloud-lightning'

export const iconeDuTemps = (code: number): IconeDuTemps => ICONES_DU_TEMPS.find(([jusqua]) => code <= jusqua)?.[1] ?? 'cloud-lightning'

interface ChantierDate { dateDebut?: unknown }

/** AAAA-MM-JJ, ou vide. */
export const dateDeDebut = (chantier: ChantierDate): string => debutDuChantier(chantier) ?? ''

/** Du premier commencé au dernier, puis ceux dont la date manque. */
export function parDebut(a: ChantierDate, b: ChantierDate): number {
  const [debutA, debutB] = [dateDeDebut(a), dateDeDebut(b)]
  if (!debutA || !debutB) return Number(!debutA) - Number(!debutB)
  return debutA.localeCompare(debutB)
}
