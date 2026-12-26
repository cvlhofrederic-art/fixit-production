import type { HistoryItem } from '@/hooks/dashboard/useParrainage'
import type { TonStatut } from '../commun/Etiquettes'
import { accorder } from '../commun/formats'

/** Entreprises que le serveur rend au plus, les dernières invitées (app/api/referral/history). */
export const PLAFOND = 50

export type Etat = 'attente' | 'verification' | 'validee' | 'inactive'

/** Une entreprise inscrite avec le lien. */
export interface Invitee {
  cle: string
  nom: string
  inscrite?: Date
  etat: Etat
  /** Jours avant la fin de la vérification. */
  joursRestants?: number
  /** Mois gagnés grâce à elle. */
  mois: number
}

interface NomDeLEtat {
  pt: string
  fr: string
  /** Étiquette du tableau. */
  ton: TonStatut
  /** Pastille de l'indicateur. */
  pastille: string
}

export const ETATS: Readonly<Record<Etat, NomDeLEtat>> = {
  attente: { pt: 'A aguardar subscrição', fr: "En attente d'abonnement", ton: 'warn', pastille: 'a' },
  verification: { pt: 'Em verificação', fr: 'En vérification', ton: 'info', pastille: 'b' },
  validee: { pt: 'Validada', fr: 'Validée', ton: 'ok', pastille: 'g' },
  inactive: { pt: 'Inativa', fr: 'Inactive', ton: 'mute', pastille: 'n' },
}

/** Le serveur n'envoie que des mots français : c'est la couleur de l'étiquette qui dit l'état dans les deux langues. */
const ETAT_DE_LA_COULEUR: Readonly<Record<string, Etat>> = { yellow: 'attente', blue: 'verification', green: 'validee' }

/** Nom que met le serveur quand la fiche de l'invitée n'en a pas. */
const SANS_NOM = 'Artisan'

/** Champs d'une ligne reçue, sans rien supposer de leur contenu. */
type LigneRecue = { readonly [champ in keyof HistoryItem]?: unknown }

const estUneLigne = (recue: unknown): recue is LigneRecue => typeof recue === 'object' && recue !== null

/** Entreprises invitées, dans l'ordre du serveur : la dernière inscrite d'abord. */
export function inviteesDe(history: unknown, isPt: boolean): Invitee[] {
  return Array.isArray(history) ? history.filter(estUneLigne).map((recue, rang) => lire(recue, rang, isPt)) : []
}

function lire({ id, filleul_name: nom, date_inscription: date, statut, mois_offerts: mois }: LigneRecue, rang: number, isPt: boolean): Invitee {
  const { color, detail } = (estUneLigne(statut) ? statut : {}) as { color?: unknown; detail?: unknown }
  const etat = (typeof color === 'string' && ETAT_DE_LA_COULEUR[color]) || 'inactive'
  const connu = typeof nom === 'string' && nom.trim() !== '' && nom !== SANS_NOM
  const inscrite = typeof date === 'string' ? new Date(date) : undefined
  return {
    cle: typeof id === 'string' ? id : `ligne-${rang}`,
    nom: connu ? nom.trim() : nomGenerique(isPt),
    inscrite: inscrite && Number.isFinite(inscrite.getTime()) ? inscrite : undefined,
    etat,
    joursRestants: etat === 'verification' ? joursDuDetail(detail) : undefined,
    mois: etat === 'validee' ? nombreRecu(mois) ?? 0 : 0,
  }
}

const nomGenerique = (isPt: boolean): string => (isPt ? 'Empresa' : 'Entreprise')

/** Le serveur donne les jours dans une phrase française : « Récompense confirmée dans 2j ». */
function joursDuDetail(detail: unknown): number | undefined {
  const chiffres = typeof detail === 'string' ? /\d+/.exec(detail) : null
  return chiffres ? Number(chiffres[0]) : undefined
}

/** Compteur reçu du serveur ; rien s'il est absent ou abîmé, plutôt qu'un faux zéro. */
export function nombreRecu(valeur: unknown): number | undefined {
  return typeof valeur === 'number' && Number.isFinite(valeur) && valeur >= 0 ? valeur : undefined
}

/** Au bout du délai, la confirmation peut encore se faire attendre : on ne l'annonce pas, et « 0 jour restant » ne dirait rien. */
const delaiFini = (isPt: boolean): string => (isPt ? 'prazo terminado' : 'délai terminé')

export function joursRestants(jours: number, isPt: boolean): string {
  if (jours === 0) return delaiFini(isPt)
  return `${jours} ${isPt ? accorder(jours, 'dia restante', 'dias restantes', isPt) : accorder(jours, 'jour restant', 'jours restants', isPt)}`
}

/** Le même dans une infobulle : la maquette y écrit « faltam 2 dias » en portugais. */
export const joursQuiManquent = (jours: number, isPt: boolean): string => (isPt && jours > 0
  ? `${accorder(jours, 'falta', 'faltam', isPt)} ${jours} ${accorder(jours, 'dia', 'dias', isPt)}`
  : joursRestants(jours, isPt))

export const moisGagnes = (mois: number, isPt: boolean): string => `+${mois} ${isPt ? accorder(mois, 'mês', 'meses', isPt) : 'mois'}`
