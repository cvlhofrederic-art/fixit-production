/**
 * Rappels de l'agenda BTP (29/11/2026) : réunions, rendez-vous sur place et téléphoniques, fins de chantier.
 * Demande de Frédéric du 28/11/2026 : « intégrer notifications de rappel de rendez-vous téléphoniques et physiques
 * ainsi que chronogramme fin de chantier ».
 *
 * Aucune notification « push » n'existe (ni Firebase, ni Apple ; lib/btp/alerte-meteo-telephone.ts) : le serveur ne
 * peut rien déclencher. Deux canaux, tous deux sur l'appareil :
 * - dans l'appli Vitfix Pro : une notification locale programmée à l'heure du rappel (elle sonne appli fermée) ;
 * - dans le navigateur, tableau de bord ouvert : un message à l'écran à l'heure du rappel, et la notification du
 *   navigateur si elle a été autorisée.
 * Ce qui sonne : les événements prévus des agendas AFFICHÉS sur cet appareil (un agenda masqué ne sonne pas), à
 * l'heure choisie dans « Rappel » ; et la fin de chaque chantier en attente ou en cours, 7 jours avant et la veille,
 * à 8 h.
 *
 * Une notification par clé (rappel-agenda:<événement>:<instant>, fin-chantier:<chantier>:<date>:<J>) : changer
 * l'heure d'un rendez-vous change la clé, l'ancienne est annulée. L'appareil retient ce qui est programmé ou montré
 * (clés `vitfix_`, hors du miroir user_storage, qui ne copie que `fixit_`).
 */

import {
  dateDeCle,
  debutEvenement,
  iconeType,
  instantRappel,
  surUneLigne,
  libelleType,
  STATUTS_CHANTIER_CLOS,
  type AgendaEcran,
  type EvenementEcran,
  type JalonChantier,
} from '@/lib/btp/agenda-regles'

/** Jours couverts à chaque passage (le reste sera programmé au passage suivant). */
export const JOURS_RAPPELS = 8
/** Au plus autant de notifications en attente (iOS n'en garde que 64 par appli, l'alerte météo en prend aussi). */
export const MAX_RAPPELS = 30
/** Fins de chantier rappelées : 7 jours avant et la veille, à cette heure locale. */
export const JOURS_AVANT_FIN: readonly number[] = [7, 1]
export const HEURE_RAPPEL_FIN = 8
/** Un rappel du navigateur échu depuis plus longtemps n'est plus montré (tableau de bord rouvert le lendemain). */
export const FENETRE_RAPPEL_ECHU_MS = 15 * 60_000

const PREFIXE_PROGRAMME = 'vitfix_btp_rappel_agenda_'
const PREFIXE_MONTRE = 'vitfix_btp_rappel_montre_'
const PREFIXE_MASQUES = 'vitfix_btp_agendas_masques_'

export interface RappelPrevu {
  cle: string
  a: Date
  titre: string
  corps: string
}

export interface SourcesRappels {
  evenements: readonly EvenementEcran[]
  agendas: readonly AgendaEcran[]
  chantiers: readonly JalonChantier[]
  agendasMasques: ReadonlySet<string>
}

/** « 09:30 » */
export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const jjmm = (cle: string) => { const [, m, j] = cle.split('-'); return `${j}/${m}` }

function delaiTexte(minutes: number, isPt: boolean): string {
  if (minutes === 0) return isPt ? 'agora' : 'maintenant'
  if (minutes < 60) return isPt ? `dentro de ${minutes} min` : `dans ${minutes} min`
  if (minutes === 1440) return isPt ? 'amanhã' : 'demain'
  if (minutes % 60 === 0) return isPt ? `dentro de ${minutes / 60} h` : `dans ${minutes / 60} h`
  return isPt ? `dentro de ${minutes} min` : `dans ${minutes} min`
}

/** Texte d'un rappel d'événement : ce que c'est, quand, avec qui, où ou quel numéro. */
export function texteRappelEvenement(e: EvenementEcran, agenda: AgendaEcran | null, isPt: boolean): { titre: string; corps: string } {
  const debut = debutEvenement(e)
  const quand = e.journeeEntiere ? (isPt ? 'dia todo' : 'toute la journée') : hhmm(debut)
  const titre = `${iconeType(e.type)} ${libelleType(e.type, isPt)} ${delaiTexte(e.rappelMinutes ?? 0, isPt)}`
  const c = surUneLigne
  const morceaux = [`${quand} · ${c(e.titre)}`]
  if (e.interlocuteur) morceaux.push(isPt ? `com ${c(e.interlocuteur, 60)}` : `avec ${c(e.interlocuteur, 60)}`)
  if (e.type === 'rdv_telephone' && e.telephone) morceaux.push(isPt ? `ligar ${c(e.telephone, 30)}` : `appeler le ${c(e.telephone, 30)}`)
  if (e.type !== 'rdv_telephone' && e.adresse) morceaux.push(c(e.adresse))
  if (agenda) morceaux.push(c(agenda.nom, 60))
  return { titre, corps: morceaux.join(' · ') }
}

/**
 * Empreinte courte du texte d'un rappel, mise dans sa clé : un rendez-vous modifié sans changer d'heure (type, numéro,
 * adresse, titre…) change de clé, l'ancienne notification est annulée et la nouvelle programmée (relecture du
 * 29/11/2026 : le téléphone gardait l'ancien texte).
 */
export function empreinte(texte: string): string {
  let h = 5381
  for (let i = 0; i < texte.length; i++) h = ((h << 5) + h + texte.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/** Un rappel, à son heure : celui d'un événement, ou de la fin d'un chantier (`jours` avant). */
export type RappelAgenda =
  | { a: Date; genre: 'evenement'; evenement: EvenementEcran }
  | { a: Date; genre: 'fin-chantier'; chantier: JalonChantier; jours: number }

/**
 * Tous les rappels des sources, passés et à venir : événements prévus des agendas affichés, puis fins des chantiers
 * encore ouverts. Les notifications et le Tableau de bord final partent d'ici.
 */
export function tousLesRappels(s: SourcesRappels): RappelAgenda[] {
  const connus = new Set(s.agendas.map(a => a.id))
  const rappels: RappelAgenda[] = []
  for (const evenement of s.evenements) {
    if (s.agendasMasques.has(evenement.agendaId) || !connus.has(evenement.agendaId)) continue
    const a = instantRappel(evenement)
    if (a) rappels.push({ a, genre: 'evenement', evenement })
  }
  for (const chantier of s.chantiers) {
    if (!chantier.dateFin || STATUTS_CHANTIER_CLOS.has(chantier.statut ?? '')) continue
    for (const jours of JOURS_AVANT_FIN) {
      const a = dateDeCle(chantier.dateFin)
      a.setDate(a.getDate() - jours)
      a.setHours(HEURE_RAPPEL_FIN, 0, 0, 0)
      rappels.push({ a, genre: 'fin-chantier', chantier, jours })
    }
  }
  return rappels
}

/** Rappels d'aujourd'hui, dans l'ordre des heures, y compris ceux qui ont déjà sonné. */
export function rappelsDuJour(s: SourcesRappels, maintenant: Date): RappelAgenda[] {
  const jour = maintenant.toDateString()
  return tousLesRappels(s).filter(r => r.a.toDateString() === jour).sort((x, y) => x.a.getTime() - y.a.getTime())
}

/**
 * Rappels à venir sur cet appareil, du plus proche au plus lointain, dans les JOURS_RAPPELS prochains jours (au plus
 * MAX_RAPPELS). Un rappel dont l'heure est antérieure à `depuis` (par défaut : maintenant) n'y figure pas ; le
 * navigateur passe `depuis` = maintenant - FENETRE_RAPPEL_ECHU_MS pour montrer un rappel qui vient d'échoir. Une fin de
 * chantier déjà passée ne sonne plus : le chronogramme la montre en retard.
 */
export function rappelsAVenir(s: SourcesRappels, maintenant: Date, isPt: boolean, depuis: Date = maintenant): RappelPrevu[] {
  const limite = maintenant.getTime() + JOURS_RAPPELS * 86_400_000
  const plancher = depuis.getTime()
  const parId = new Map(s.agendas.map(a => [a.id, a]))
  const rappels = tousLesRappels(s)
    .filter(({ a }) => a.getTime() > plancher && a.getTime() <= limite)
    .map((r): RappelPrevu => {
      if (r.genre === 'evenement') {
        const e = r.evenement
        const texte = texteRappelEvenement(e, parId.get(e.agendaId) ?? null, isPt)
        return { cle: `rappel-agenda:${e.id}:${r.a.toISOString().slice(0, 16)}:${empreinte(texte.titre + texte.corps)}`, a: r.a, ...texte }
      }
      const { chantier: c, jours: j } = r
      const titre = j === 1
        ? (isPt ? '🏁 Fim da obra amanhã' : '🏁 Fin de chantier demain')
        : (isPt ? `🏁 Fim da obra dentro de ${j} dias` : `🏁 Fin de chantier dans ${j} jours`)
      const client = c.client ? ` · ${surUneLigne(c.client, 60)}` : ''
      const corps = `${surUneLigne(c.titre)}${client} · ${isPt ? 'fim prevista a' : 'fin prévue le'} ${jjmm(c.dateFin ?? '')}`
      return { cle: `fin-chantier:${c.chantierId}:${c.dateFin}:${j}:${empreinte(titre + corps)}`, a: r.a, titre, corps }
    })
  return rappels.sort((x, y) => x.a.getTime() - y.a.getTime()).slice(0, MAX_RAPPELS)
}

/**
 * Rappels échus à montrer dans le navigateur : l'heure est passée depuis moins de FENETRE_RAPPEL_ECHU_MS. Calculés
 * sur la liste COMPLÈTE (y compris ceux dont l'heure vient de passer), d'où `toutes` : la liste de rappelsAVenir
 * prise à un instant antérieur.
 */
export function rappelsEchus(toutes: readonly RappelPrevu[], maintenant: Date): RappelPrevu[] {
  const t = maintenant.getTime()
  return toutes.filter(r => r.a.getTime() <= t && t - r.a.getTime() <= FENETRE_RAPPEL_ECHU_MS)
}

// ── Mémoire de l'appareil ───────────────────────────────────────────────────

function memoire<R>(action: (stockage: Storage) => R, parDefaut: R): R {
  try {
    return action(localStorage)
  } catch (err) {
    console.warn('[rappels-agenda] mémoire de l’appareil indisponible :', err instanceof Error ? err.message : err)
    return parDefaut
  }
}

function clesAvecPrefixe(prefixe: string): string[] {
  return memoire(s => {
    const cles: string[] = []
    for (let i = 0; i < s.length; i++) {
      const nom = s.key(i)
      if (nom?.startsWith(prefixe)) cles.push(nom.slice(prefixe.length))
    }
    return cles
  }, [])
}

/** Agendas masqués sur cet appareil pour cette société (case décochée à l'écran). */
export function lireAgendasMasques(societeOuFiche: string): Set<string> {
  return memoire(s => {
    try {
      const brut = JSON.parse(s.getItem(PREFIXE_MASQUES + societeOuFiche) || '[]')
      return new Set(Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      return new Set<string>()
    }
  }, new Set<string>())
}

export function ecrireAgendasMasques(societeOuFiche: string, masques: ReadonlySet<string>): void {
  memoire(s => s.setItem(PREFIXE_MASQUES + societeOuFiche, JSON.stringify([...masques])), undefined)
}

/** Ce rappel a-t-il déjà été montré dans ce navigateur ? Le retient sinon. Les traces de plus de 2 jours sont retirées. */
export function marquerMontre(cle: string, maintenant: Date): boolean {
  const deja = memoire(s => s.getItem(PREFIXE_MONTRE + cle) !== null, false)
  if (deja) return false
  memoire(s => s.setItem(PREFIXE_MONTRE + cle, String(maintenant.getTime())), undefined)
  for (const ancienne of clesAvecPrefixe(PREFIXE_MONTRE)) {
    const quand = Number(memoire(s => s.getItem(PREFIXE_MONTRE + ancienne), null))
    if (!Number.isFinite(quand) || maintenant.getTime() - quand > 2 * 86_400_000) memoire(s => s.removeItem(PREFIXE_MONTRE + ancienne), undefined)
  }
  return true
}

// ── Notifications de l'appli ────────────────────────────────────────────────

export interface OutilsRappel {
  programmer: (p: { cle: string; titre: string; corps: string; a?: Date; extra?: Record<string, unknown> }) => Promise<boolean>
  annuler: (cle: string) => Promise<boolean>
  autorisation: () => Promise<boolean>
}

export interface BilanRappels {
  programmes: number
  annules: number
  inchanges: number
}

/**
 * Augmente à chaque déconnexion (annulerRappelsTelephone) : un passage lancé avant ne programme plus rien après, même
 * s'il finit après l'annulation (relecture du 29/11/2026), comme l'alerte météo (generationAlertes).
 */
let generation = 0
export const generationRappels = (): number => generation

/**
 * Accorde les notifications programmées sur le téléphone à la liste voulue : annule celles qui n'y sont plus
 * (rendez-vous supprimé, déplacé, annulé, agenda masqué, rappel retiré), programme les nouvelles. L'autorisation n'est
 * demandée qu'une fois, et seulement s'il y a quelque chose à programmer. Une annulation en échec garde sa trace
 * pour être refaite au passage suivant.
 */
export async function synchroniserRappelsTelephone(
  voulus: readonly RappelPrevu[], outils: OutilsRappel, generationDuPassage: number = generation,
): Promise<BilanRappels> {
  const bilan: BilanRappels = { programmes: 0, annules: 0, inchanges: 0 }
  if (generationDuPassage !== generation) return bilan
  const voulusParCle = new Map(voulus.map(r => [r.cle, r]))
  const retenues = clesAvecPrefixe(PREFIXE_PROGRAMME)
  for (const cle of retenues) {
    if (voulusParCle.has(cle)) continue
    if (await outils.annuler(cle)) {
      memoire(s => s.removeItem(PREFIXE_PROGRAMME + cle), undefined)
      bilan.annules++
    }
  }
  const dejaProgrammes = new Set(retenues)
  const aProgrammer = voulus.filter(r => !dejaProgrammes.has(r.cle))
  bilan.inchanges = voulus.length - aProgrammer.length
  if (aProgrammer.length === 0) return bilan
  if (!(await outils.autorisation())) return bilan
  for (const r of aProgrammer) {
    if (generationDuPassage !== generation) break
    if (await outils.programmer({ cle: r.cle, titre: r.titre, corps: r.corps, a: r.a, extra: { page: 'calendar' } })) {
      memoire(s => s.setItem(PREFIXE_PROGRAMME + r.cle, r.a.toISOString()), undefined)
      bilan.programmes++
    }
  }
  return bilan
}

/** À la déconnexion : annule toutes les notifications de l'agenda programmées sur ce téléphone. */
export async function annulerRappelsTelephone(annuler: (cle: string) => Promise<boolean>): Promise<void> {
  generation++
  for (const cle of clesAvecPrefixe(PREFIXE_PROGRAMME)) {
    if (await annuler(cle)) memoire(s => s.removeItem(PREFIXE_PROGRAMME + cle), undefined)
  }
}
