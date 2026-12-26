// Mise en forme de la fiche Obra (version 1.1 de l'appli, 18/12/2026) : ce que rend GET /api/btp/equipa/obra.
//
// Module pur (aucune variable de build, aucun appel réseau) : couvert par tests/mobile/app-equipe-obra.test.ts. Il
// n'importe que des modules déjà embarqués par l'appli et lib/btp/documents-obra.ts (sans import, sans API absente
// d'iOS 15.0). Jamais ./api, ./supabase ni ./liens : ils lisent les constantes du build, que les tests n'ont pas.
//
// Le jour de référence est celui du serveur (fiche.aujourdhui, calculé dans le fuseau du téléphone) : « Hoje » ne
// peut donc pas différer du planning qu'il a calculé, même près de minuit. Il ne sert que tant que c'est encore le jour
// du téléphone (jourDuTelephone) : une fiche gardée d'un autre jour, faute de relecture hors réseau, montre ses dates.
import { coordonneesValides } from '@/lib/btp/pointage-geo'
import type { ObraEquipa, TachePlanning } from '@/lib/btp/documents-obra'
import { dateLisible } from './format'
import { texte, type Langue } from './textes'

const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** Midi UTC du jour « AAAA-MM-JJ » (aucun fuseau ne change le jour), ou null pour une valeur inattendue. */
function midiUtc(jour: string): Date | null {
  const m = DATE_ISO.exec(jour)
  if (m === null) return null
  const instant = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  return Number.isNaN(instant.getTime()) ? null : instant
}

/** Lendemain d'un jour « AAAA-MM-JJ », calculé en UTC ; null pour une valeur inattendue. */
export function lendemain(jour: string): string | null {
  const instant = midiUtc(jour)
  if (instant === null) return null
  instant.setUTCDate(instant.getUTCDate() + 1)
  return instant.toISOString().slice(0, 10)
}

/**
 * « Hoje », « Amanhã », sinon la date lisible (« sex., 19/12 ») ; par rapport au jour retenu par le serveur. Sans jour
 * de référence (null : la fiche n'est plus du jour du téléphone), toujours la date.
 */
export function libelleJour(jour: string, aujourdhui: string | null, langue: Langue): string {
  if (aujourdhui === null) return dateLisible(jour, langue)
  if (jour === aujourdhui) return texte('aujourdhui', langue)
  if (jour === lendemain(aujourdhui)) return texte('demain', langue)
  return dateLisible(jour, langue)
}

/** Jour « AAAA-MM-JJ » de l'horloge du téléphone, dans son fuseau (celui que l'appli envoie au serveur). */
export function jourDuTelephone(maintenant: Date = new Date()): string {
  const deuxChiffres = (n: number) => String(n).padStart(2, '0')
  return `${maintenant.getFullYear()}-${deuxChiffres(maintenant.getMonth() + 1)}-${deuxChiffres(maintenant.getDate())}`
}

/** « 19/12/2026 » ; une valeur inattendue est rendue telle quelle. */
export function dateComplete(jour: string, langue: Langue): string {
  const instant = midiUtc(jour)
  if (instant === null) return jour
  return instant.toLocaleDateString(langue === 'pt' ? 'pt-PT' : 'fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** Période de l'obra (« De 01/12/2026 a 15/01/2027 », « Início: 01/12/2026 »…), null sans aucune date. */
export function periodeObra(obra: Pick<ObraEquipa, 'dateDebut' | 'dateFin'>, langue: Langue): string | null {
  const debut = obra.dateDebut === null ? null : dateComplete(obra.dateDebut, langue)
  const fin = obra.dateFin === null ? null : dateComplete(obra.dateFin, langue)
  if (debut !== null && fin !== null) return texte('periode', langue).replace('{debut}', debut).replace('{fin}', fin)
  if (debut !== null) return texte('periodeDebut', langue).replace('{debut}', debut)
  if (fin !== null) return texte('periodeFin', langue).replace('{fin}', fin)
  return null
}

/** Horaire d'une étape, avec le séparateur de l'historique des heures (« 08:00 — 17:00 ») ; '' sans horaire. */
export function horaireEtape(etape: Pick<TachePlanning, 'heureDebut' | 'heureFin'>): string {
  if (etape.heureDebut === null || etape.heureFin === null) return ''
  return `${etape.heureDebut} — ${etape.heureFin}`
}

/** « Responsável: Carlos » : le nom, texte libre du Gantt, est repris tel quel (aucun motif « $ » interprété). */
export function responsableEtape(nom: string, langue: Langue): string {
  return texte('responsable', langue).replace('{nom}', () => nom)
}

/** Avancement d'une étape (« Avanço: 40% ») ; '' tant qu'elle n'a pas commencé. */
export function avancementEtape(etape: Pick<TachePlanning, 'avancement'>, langue: Langue): string {
  return etape.avancement > 0 ? texte('avancement', langue).replace('{n}', String(etape.avancement)) : ''
}

/** Planning sans étape : le dire sur toute la période que le serveur a regardée. */
export function planningVide(horizonJours: number, langue: Langue): string {
  return texte('planningVide', langue).replace('{n}', String(horizonJours))
}

/**
 * Lien « Abrir no mapa » vers Plans d'Apple : sur la position de l'obra si elle est valable (l'adresse en légende),
 * sinon sur l'adresse ; null sans l'une ni l'autre. Sans adresse, la position va dans `q`, qui pose un repère : `ll`
 * seul ne fait que centrer la carte. Jamais le titre de l'obra, qui porte souvent le nom du client.
 */
export function lienCarte(obra: Pick<ObraEquipa, 'adresse' | 'latitude' | 'longitude'>): string | null {
  const adresse = obra.adresse.trim()
  const position = coordonneesValides(obra.latitude, obra.longitude) ? `${String(obra.latitude)},${String(obra.longitude)}` : null
  if (adresse === '') return position === null ? null : `https://maps.apple.com/?q=${position}`
  const legende = `q=${encodeURIComponent(adresse)}`
  return position === null ? `https://maps.apple.com/?${legende}` : `https://maps.apple.com/?ll=${position}&${legende}`
}
