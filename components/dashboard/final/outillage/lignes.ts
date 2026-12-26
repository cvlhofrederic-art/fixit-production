import {
  Construction, Drill, Hammer, Layers, Ruler, Settings, ShieldCheck, Truck, Wrench, type LucideIcon,
} from 'lucide-react'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import {
  derniereMention, estA, nomEmplacement, nomObra, type ElementsParId, type ReponseVerification,
} from '@/lib/btp/outillage-ecran'
import { DEPOT, contenuDe, emplacementDe, emplacementDuChoix, type Emplacement } from '@/lib/btp/outillage-emplacements'
import {
  decalerDate, type ContexteOutillage, type EtatOutil, type EtatVerification, type GroupeOutil, type OutilEcran, type VerificationEcran,
} from '@/lib/btp/outillage-regles'
import { dateEtHeure, libelleGroupe, messageErreurOutillage, resumeVerification } from '@/lib/btp/outillage-textes'
import type { TeinteTuile, TonStatut } from '../commun/Etiquettes'
import { ABSENT, compte, INSECABLE, jourCourt, jourMois, jourMoisAnnee, nomCourt } from '../commun/formats'

/** Nom de l'écran, dans son titre et au-dessus du titre de ses fenêtres. */
export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Ferramentas e viaturas' : 'Outils et véhicules')

// ── Catégories ───────────────────────────────────────────────────────────────

export interface Repere {
  icone: LucideIcon
  teinte: Exclude<TeinteTuile, 'r'>
}

const REPERES: Readonly<Record<GroupeOutil, Repere>> = {
  main: { icone: Hammer, teinte: 'y' },
  electroportatif: { icone: Drill, teinte: 'b' },
  echafaudage: { icone: Construction, teinte: 'a' },
  coffrage: { icone: Layers, teinte: 'v' },
  machines: { icone: Settings, teinte: 't' },
  mesure: { icone: Ruler, teinte: 'p' },
  securite: { icone: ShieldCheck, teinte: 'g' },
  autre: { icone: Wrench, teinte: 'm' },
  sans: { icone: Wrench, teinte: 'm' },
  vehicule: { icone: Truck, teinte: 'b' },
}
export const repereDuGroupe = (groupe: GroupeOutil): Repere => REPERES[groupe]
/** Au-dessus d'une liste à vérifier, les autres outils prennent le marteau. */
export const repereDeLaSection = (groupe: GroupeOutil): Repere => REPERES[groupe === 'autre' || groupe === 'sans' ? 'main' : groupe]

/** Les catégories que le design final nomme autrement que l'écran actuel ; en portugais, elles ont le même nom. */
const NOMS_FR: Readonly<Partial<Record<GroupeOutil, string>>> = {
  main: 'Outils à main', electroportatif: 'Outils électriques', machines: 'Machines et équipements',
}
export const nomDuGroupe = (groupe: GroupeOutil, isPt: boolean): string => (isPt ? undefined : NOMS_FR[groupe]) ?? libelleGroupe(groupe, isPt)

// ── Textes ───────────────────────────────────────────────────────────────────

/** Le design final écrit l'apostrophe droite ; les textes partagés avec l'écran actuel ont la courbe. */
export const apostropheDroite = (texte: string): string => texte.replaceAll('’', "'")
/** Pourquoi le serveur a refusé, dans la langue de l'écran. */
export const messageDuRefus = (code: string, isPt: boolean): string => apostropheDroite(messageErreurOutillage(code, isPt))

export const nomDeLEntrepot = (isPt: boolean): string => (isPt ? 'Armazém' : 'Entrepôt')
export const enOutils = (n: number, isPt: boolean): string => compte(n, isPt ? 'ferramenta' : 'outil', isPt ? 'ferramentas' : 'outils', isPt)
export const enElements = (n: number, isPt: boolean): string => compte(n, isPt ? 'elemento' : 'élément', isPt ? 'elementos' : 'éléments', isPt)
export const titreDuChantier = (titre: string, isPt: boolean): string => titre || (isPt ? 'Obra sem nome' : 'Chantier sans nom')
export const quantiteTotale = (outils: readonly OutilEcran[]): number => outils.reduce((total, { quantite }) => total + quantite, 0)

/** État d'un outil ou d'un véhicule, tel qu'on le choisit dans sa fiche. */
export function nomDeLEtat(etat: EtatOutil, isPt: boolean): string {
  if (etat === 'en_panne') return isPt ? 'Avariada' : 'En panne'
  return isPt ? 'Operacional' : 'Opérationnel'
}

/** « ven. 01/02 », pour un vendredi écrit AAAA-MM-JJ. */
export const vendrediCourt = (vendredi: string, isPt: boolean): string => `${isPt ? 'sex.' : 'ven.'} ${jourMois(dateDeCle(vendredi))}`

/** « 01/02/2030 », ou un tiret si la date enregistrée est illisible. */
export const jourEcrit = (jour: string): string => (dateValide(jour) ? jourMoisAnnee(dateDeCle(jour)) : ABSENT)

// ── Vérifications ────────────────────────────────────────────────────────────

const sansOutilEnregistre = (isPt: boolean): string => (isPt ? 'Sem ferramentas registadas' : 'Aucun outil enregistré')

/** Où en est la vérification d'un chantier ; en retard dès le lendemain du vendredi. */
export function etatAffiche(etat: EtatVerification, vendredi: string, isPt: boolean): { texte: string; ton: TonStatut } {
  switch (etat) {
    case 'faite': return { texte: isPt ? 'Verificada' : 'Vérifiée', ton: 'ok' }
    case 'a_faire': return { texte: isPt ? 'A verificar hoje' : "À vérifier aujourd'hui", ton: 'warn' }
    case 'en_retard': return { texte: isPt ? 'Em atraso' : 'En retard', ton: 'bad' }
    case 'sans_outils': return { texte: sansOutilEnregistre(isPt), ton: 'mute' }
    case 'prochaine': {
      const prochain = vendrediCourt(decalerDate(vendredi, 7), isPt)
      return { texte: isPt ? `Próxima: ${prochain}` : `Prochaine${INSECABLE}: ${prochain}`, ton: 'info' }
    }
  }
}

interface Bilan extends Pick<VerificationEcran, 'manquants' | 'enPanne'> {
  lignes: readonly unknown[]
}
export const aUnProbleme = ({ manquants, enPanne }: Omit<Bilan, 'lignes'>): boolean => manquants > 0 || enPanne > 0

/** « Tout est présent », ou « 1 manquant · 2 en panne ». Sans aucun outil à vérifier, dire que tout est présent serait faux. */
export function bilanDe(bilan: Bilan, isPt: boolean): string {
  if (aUnProbleme(bilan)) return resumeVerification(bilan.manquants, bilan.enPanne, isPt)
  if (bilan.lignes.length === 0) return sansOutilEnregistre(isPt)
  return isPt ? resumeVerification(0, 0, true) : 'Tout est présent'
}
export function tonDuBilan(bilan: Bilan): TonStatut {
  if (aUnProbleme(bilan)) return 'bad'
  return bilan.lignes.length === 0 ? 'mute' : 'ok'
}

/** Le serveur ne rend pas plus de vérifications ; au-delà, les plus anciennes manquent. */
export const VERIFICATIONS_LUES_AU_PLUS = 300

/**
 * Les réponses gardées d'une fenêtre fermée, encore possibles : si la quantité d'un outil a baissé entre-temps, il se marque de
 * nouveau (le serveur refuse plus de présents que d'attendus).
 */
export const reponsesPossibles = (reponses: Readonly<Record<string, ReponseVerification>>, outils: readonly OutilEcran[]): Record<string, ReponseVerification> =>
  Object.fromEntries(outils.filter(({ id }) => id in reponses).map(({ id, quantite }) => {
    const reponse = reponses[id]
    return [id, (reponse.presents ?? 0) > quantite ? { ...reponse, presents: null } : reponse]
  }))

/** Jour où une vérification a été faite, d'après son instant : « Ven 01/02 » ; vide s'il est illisible. */
export function jourDeLaVerification(instant: string, isPt: boolean): string {
  const jour = new Date(instant)
  return Number.isNaN(jour.getTime()) ? '' : `${jourCourt(jour, isPt)} ${jourMois(jour)}`
}

/** Jour et heure d'une vérification : « 01/02 à 17:05 », ou un tiret. */
export const quandVerifiee = (instant: string, isPt: boolean): string => (Number.isNaN(Date.parse(instant)) ? ABSENT : dateEtHeure(instant, isPt))

/** Vérification la plus récente d'un chantier, sur les douze semaines lues (elles arrivent de la plus récente). */
export const derniereVerificationDe = (chantierId: string, { verifications, chantiers }: ContexteOutillage): VerificationEcran | undefined =>
  chantiers.find(({ id }) => id === chantierId)?.derniere ?? verifications.find((v) => v.chantierId === chantierId)

// ── Emplacements ─────────────────────────────────────────────────────────────

/**
 * Les mêmes données, avec le nom court des chantiers : « Client · Travaux » dit déjà lequel c'est. Un chantier garde son nom
 * entier sans client, ou quand le nom court en désignerait deux.
 */
export function avecNomsCourts(contexte: ContexteOutillage): ContexteOutillage {
  const courts = contexte.lieux.map((lieu) => (lieu.client.trim() ? { ...lieu, titre: nomCourt(lieu.titre) } : lieu))
  const vus = new Map<string, number>()
  for (const lieu of courts) vus.set(nomObra(lieu), (vus.get(nomObra(lieu)) ?? 0) + 1)
  return { ...contexte, lieux: courts.map((lieu, i) => (vus.get(nomObra(lieu)) === 1 ? lieu : contexte.lieux[i])) }
}

export interface Lieux {
  contexte: ContexteOutillage
  parId: ElementsParId
  isPt: boolean
}
export const nomDuLieu = (e: Emplacement, { contexte, parId, isPt }: Lieux): string => nomEmplacement(e, contexte, isPt, parId, nomDeLEntrepot(isPt))

/** Un lieu choisi avant la dernière lecture peut avoir été supprimé depuis. */
export function lieuExiste(e: Emplacement, { contexte, parId }: Lieux): boolean {
  if (e.type === 'chantier') return contexte.lieux.some(({ id }) => id === e.id)
  if (e.type === 'point') return contexte.points.some(({ id }) => id === e.id)
  return e.type === 'depot' || parId.has(e.id)
}

/** Lieu d'une liste déroulante qui n'existe plus ; rien si la valeur est vide ou encore proposée. */
export function lieuDisparu(valeur: string, lieux: Lieux): Emplacement | undefined {
  const lieu = emplacementDuChoix(valeur)
  return lieu && !lieuExiste(lieu, lieux) ? lieu : undefined
}

/** Où est un outil ; rangé dans un véhicule, le nom du véhicule et le lieu où se trouve celui-ci. */
export function lieuDeLOutil(outil: OutilEcran, lieux: Lieux): { nom: string; vehiculeA?: string } {
  const emplacement = emplacementDe(outil)
  const vehicule = emplacement.type === 'viatura' ? lieux.parId.get(emplacement.id) : undefined
  return { nom: nomDuLieu(emplacement, lieux), vehiculeA: vehicule && nomDuLieu(emplacementDe(vehicule), lieux) }
}

/** Ce que dit la colonne « Localisation » : la recherche le trouve. */
export function texteDuLieu(outil: OutilEcran, lieux: Lieux): string {
  const { nom, vehiculeA } = lieuDeLOutil(outil, lieux)
  return precisions([nom, vehiculeA])
}

export const contenuTrie = (outils: readonly OutilEcran[], viaturaId: string): OutilEcran[] =>
  contenuDe(outils, viaturaId).sort((a, b) => a.nom.localeCompare(b.nom, 'pt'))

/** Ce qui se trouve à un endroit, véhicules garés là et leur contenu compris : les outils en unités, et les véhicules. */
export function presentsA(e: Emplacement, { contexte: { outils }, parId }: Lieux): { unites: number; vehicules: number } {
  const presents = outils.filter((outil) => estA(outil, e, parId))
  const vehicules = presents.filter(({ type }) => type === 'vehicule').length
  return { unites: quantiteTotale(presents) - vehicules, vehicules }
}

/** Où sont rangés les outils, en unités, pour l'indicateur. */
export function repartitionParLieu(outils: readonly OutilEcran[]): ReadonlyMap<Emplacement['type'], number> {
  const parType = new Map<Emplacement['type'], number>([['chantier', 0], [DEPOT.type, 0], ['viatura', 0], ['point', 0]])
  for (const outil of outils) {
    const { type } = emplacementDe(outil)
    parType.set(type, (parType.get(type) ?? 0) + outil.quantite)
  }
  return parType
}

// ── À réparer ────────────────────────────────────────────────────────────────

export interface AReparer {
  element: OutilEcran
  /** Vendredi où la panne a été signalée ; absent si elle n'est que marquée sur la fiche. */
  signalee?: string
}

/** Ce qui est marqué en panne, et ce que la dernière vérification a signalé en panne : la fiche, elle, ne change pas. */
export const aReparer = ({ outils, verifications }: ContexteOutillage): AReparer[] => outils.flatMap((element) => {
  const mention = derniereMention(element.id, verifications)
  if (element.etat !== 'en_panne' && !mention?.enPanne) return []
  return [{ element, signalee: mention?.enPanne ? mention.vendredi : undefined }]
})

/** Texte sous un nom : les précisions connues, séparées par un point. */
export const precisions = (morceaux: ReadonlyArray<string | false | null | undefined>): string => morceaux.filter(Boolean).join(' · ')
export const ouAbsent = (texte: string | null | undefined): string => texte?.trim() || ABSENT
