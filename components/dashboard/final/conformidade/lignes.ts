import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { documentsAExpirer } from '@/lib/btp/accueil'
import type { ContexteSeguros } from '@/lib/btp/seguros-regles'
import { lienPourObtenir, type DocumentDepose, type DocumentsDeposes } from '@/lib/conformite'
import type { WalletDocConfig } from '@/lib/walletConformite'
import { compte, joursEntre, jourMoisAnnee } from '../commun/formats'
import type { TonStatut } from '../commun/Etiquettes'
import { organismeDe } from './types'

export type Etat = 'valide' | 'bientot' | 'expire' | 'manquant'

/** Un document demandé à la société, déposé ou non. */
export interface LigneDocument {
  id: string
  nom: string
  /** France : « Si intervention sur installations gaz ». */
  condition?: string
  obligatoire: boolean
  organisme?: string
  /** Assureur et numéro de police, pris dans l'écran Assurances. */
  police?: string
  fichier?: { url: string; nom: string; image: boolean; deposeLe?: Date }
  /** « AAAA-MM-JJ » */
  echeance?: string
  /** Jours du calendrier jusqu'à l'échéance, négatif si elle est passée. */
  jours?: number
  etat: Etat
  /** Durée habituelle : « 4 mois ». */
  duree: string
  /** Déposé dans une case que la liste d'aujourd'hui n'a plus : sa ligne disparaît avec lui. */
  horsListe: boolean
  /** Statuts, licence IMPIC : ce type de document n'expire pas. */
  sansDuree: boolean
  /** Où le demander ; sans lien, `conseil` dit qui le délivre. */
  lien?: string
  conseil?: string
}

export const LIBELLES: Readonly<Record<Etat, { fr: string; pt: string; ton: TonStatut }>> = {
  valide: { fr: 'Valide', pt: 'Válido', ton: 'ok' },
  bientot: { fr: 'Expire bientôt', pt: 'Expira em breve', ton: 'warn' },
  expire: { fr: 'Expiré', pt: 'Expirado', ton: 'bad' },
  manquant: { fr: 'Manquant', pt: 'Em falta', ton: 'bad' },
}
export const libelleDe = (etat: Etat, isPt: boolean): string => LIBELLES[etat][isPt ? 'pt' : 'fr']

/** À traiter : il manque, ou sa date est passée. */
export const aRegler = ({ etat }: LigneDocument): boolean => etat === 'manquant' || etat === 'expire'

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')

/** Jour d'échéance enregistré, ou undefined s'il ne se lit pas : la lecture d'un PDF a pu rendre un 31 février. */
function echeanceLue(valeur: unknown): string | undefined {
  const jour = texte(valeur).slice(0, 10)
  return dateValide(jour) ? jour : undefined
}

/** Même limite et mêmes jours que les alertes du tableau de bord : un document n'y est pas « expiré » et ici « valide ». */
function etatDe(depose: boolean, echeance: string | undefined, jours: number | undefined, maintenant: Date): Etat {
  if (!depose) return 'manquant'
  if (echeance === undefined || jours === undefined) return 'valide'
  if (jours < 0) return 'expire'
  return documentsAExpirer({ document: { expiryDate: echeance } }, maintenant).length > 0 ? 'bientot' : 'valide'
}

function fichierDe(depose: DocumentDepose | undefined): LigneDocument['fichier'] {
  const url = texte(depose?.url)
  if (!url) return undefined
  const nom = texte(depose?.name)
  const deposeLe = new Date(texte(depose?.uploadedAt))
  return {
    url, nom, image: /\.(?:jpe?g|png|webp|gif)$/i.test(nom || url.split('?', 1)[0]),
    deposeLe: Number.isNaN(deposeLe.getTime()) ? undefined : deposeLe,
  }
}

/** Type d'assurance de l'écran Assurances qui correspond à chaque document. */
const ASSURANCES: Readonly<Record<string, string>> = {
  seguro_acidentes_trabalho: 'accidents_travail', rc_pro: 'responsabilite_civile', decennale: 'decennale', decennale_paysage: 'decennale',
}

/** Assureur et police d'un document, d'après le contrat de la société qui court le plus loin. */
function policeDe(id: string, seguros: ContexteSeguros | null, isPt: boolean): string | undefined {
  const [contrat] = (seguros?.seguros ?? [])
    .filter(({ typeAssurance }) => typeAssurance === ASSURANCES[id])
    .sort((a, b) => b.echeance.localeCompare(a.echeance))
  if (!contrat) return undefined
  const police = contrat.numeroPolice && (isPt ? `, apólice ${contrat.numeroPolice}` : `, police ${contrat.numeroPolice}`)
  return `${contrat.assureur}${police || ''}`
}

export interface EntreeLignes {
  demandes: readonly WalletDocConfig[]
  deposes: DocumentsDeposes
  legalForm: string | null
  /** La liste est celle du Portugal. */
  portugais: boolean
  seguros: ContexteSeguros | null
  isPt: boolean
  maintenant: Date
}

/** Les documents demandés et leur état, les obligatoires d'abord. */
export function lignesDe({ demandes, deposes, legalForm, portugais, seguros, isPt, maintenant }: EntreeLignes): LigneDocument[] {
  return demandes.map((demande): LigneDocument => {
    const { id, nom, condition, obligatoire, validite, obtenir } = demande
    const depose = deposes[id] as DocumentDepose | undefined
    const fichier = fichierDe(depose)
    const echeance = echeanceLue(depose?.expiryDate)
    const jours = echeance ? joursEntre(maintenant, dateDeCle(echeance)) : undefined
    return {
      id, nom, condition, obligatoire, fichier, echeance, jours, etat: etatDe(!!fichier, echeance, jours, maintenant),
      organisme: organismeDe(id, portugais, isPt), police: fichier && policeDe(id, seguros, isPt),
      duree: validite, sansDuree: /^(?:permanent|sem prazo|sans durée)/i.test(validite),
      // Chaque document demandé a une durée, au moins « Permanent » ; seule la case d'un document retrouvé n'en a pas.
      horsListe: !validite,
      lien: lienPourObtenir(obtenir, legalForm) ?? undefined, conseil: obtenir.note || undefined,
    }
  }).sort((a, b) => Number(b.obligatoire) - Number(a.obligatoire))
}

/** « 210 jours » */
export const enJours = (jours: number, isPt: boolean): string => (isPt ? compte(jours, 'dia', 'dias', true) : compte(jours, 'jour', 'jours', false))

/** « Valide jusqu'au 21/07/2027 · 210 jours », « Expiré le 12/01/2026 », « Validité à indiquer ». */
export function validiteEnMots({ echeance, jours = 0, sansDuree }: LigneDocument, isPt: boolean): string {
  if (!echeance) {
    if (sansDuree) return isPt ? 'Sem data de validade' : 'Sans date de validité'
    return isPt ? 'Validade por indicar' : 'Validité à indiquer'
  }
  const le = jourMoisAnnee(dateDeCle(echeance))
  if (jours < 0) return isPt ? `Expirou a ${le}` : `Expiré le ${le}`
  if (jours === 0) return isPt ? 'Expira hoje' : "Expire aujourd'hui"
  return `${isPt ? `Válido até ${le}` : `Valide jusqu'au ${le}`} · ${enJours(jours, isPt)}`
}

/** Un an remplit la barre ; elle garde un bout visible jusqu'au dernier jour, et reste pleine pour un document sans durée. */
export function remplissage({ fichier, echeance, jours = 0, sansDuree }: LigneDocument): number | undefined {
  if (!fichier) return undefined
  if (!echeance) return sansDuree ? 100 : undefined
  return Math.round(Math.max(3, Math.min(100, (jours / 365) * 100)))
}
