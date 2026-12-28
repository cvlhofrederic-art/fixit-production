import { positionPourAlerte } from '@/lib/btp/alerte-meteo'
import { NOMS_JOURS_COURTS, type JourSemaine } from '@/lib/btp/calendrier-obra'
import { libelleStatut, type FiltreChantiers } from '@/lib/btp/liste-chantiers'
import { DEVIS_PROPOSES_MAX, type DevisALier } from '@/lib/btp/documents-chantier'
import { travauxDe, type FacturePainel, type ObraDuPainel } from '@/lib/btp/painel'
import type { ChantierLu } from '@/lib/btp/saisie-chantier'
import { normalizeForSearch } from '@/lib/fuzzy-match'
import { caParChantier, nomNormalise } from '@/lib/rentabilite/ca-chantier'
import type { Chantier } from '../commun/chantier'
import { etatDuDocument } from '../commun/etatsDesDocuments'
import { euros, jourMoisAnnee, nomCourt } from '../commun/formats'

export type LigneChantier = Chantier<ChantierLu>

/** Ce qu'une fenêtre fait : elle s'ouvre depuis la barre d'outils, la ligne dépliée ou la recherche de la page. */
export type FenetreDemandee =
  | { genre: 'creation' }
  | { genre: 'modification' | 'prolongation' | 'suppression' | 'documentsEquipe' | 'associerDevis'; chantier: LigneChantier }

/** Valeur hors taxe du chantier ; 0 si elle n'est pas saisie, ou illisible. */
export function montantDe({ fiche }: Readonly<{ fiche: Pick<ObraDuPainel, 'budget'> }>): number {
  const montant = Number(fiche.budget)
  return Number.isFinite(montant) ? montant : 0
}

export const duFiltre = (lignes: readonly LigneChantier[], filtre: FiltreChantiers): LigneChantier[] => {
  const cherche = filtre === 'Terminés' ? 'Terminé' : filtre
  return lignes.filter(({ statut }) => cherche === 'Tous' || statut === cherche)
}

export const estLocalise = ({ fiche }: LigneChantier): boolean => positionPourAlerte(fiche.latitude, fiche.longitude)

/** Mots écrits sous le nom d'un chantier. */
export const REPERES = {
  sansGps: { pt: 'sem GPS', fr: 'sans GPS' }, meteo: { pt: 'Meteorologia', fr: 'Météo' },
} as const

/** Ce que la ligne montre d'un chantier, et son adresse : tout cela se cherche. */
export function texteDe(chantier: LigneChantier, isPt: boolean): string {
  const { numero, titre, client, adresse, chef, debut, fin, statut, fiche } = chantier
  const langue = isPt ? 'pt' : 'fr'
  const montant = montantDe(chantier)
  const dates = [debut, fin].map((date) => date && jourMoisAnnee(date))
  return normalizeForSearch([
    numero, titre, client, adresse, chef, ...dates, libelleStatut(statut, isPt),
    !estLocalise(chantier) && REPERES.sansGps[langue], fiche.alerteMeteo && REPERES.meteo[langue],
    // Un montant se cherche avec ou sans l'espace de ses milliers.
    montant > 0 && `${euros(montant)} ${montant}`,
  ].filter(Boolean).join(' '))
}

/** Chaque mot cherché figure dans le texte du chantier, sans accents ni majuscules. */
export const correspond = (texte: string, recherche: string): boolean =>
  normalizeForSearch(recherche).split(/\s+/).every((mot) => texte.includes(mot))

/** Une facture sans chantier va à celui de son client : renommer le client l'en détacherait, sans rien dire. */
export function perdSesFactures({ id, client }: LigneChantier, nouveau: string, chantiers: readonly LigneChantier[], documents: readonly FacturePainel[]): boolean {
  if (nomNormalise(nouveau) === nomNormalise(client)) return false
  const factureDe = (liste: readonly Pick<LigneChantier, 'id' | 'client'>[]) => caParChantier(documents, liste).parChantier.get(id) ?? 0
  return factureDe(chantiers) !== factureDe(chantiers.map((chantier) => (chantier.id === id ? { id, client: '' } : chantier)))
}

/** Dernière ligne d'une liste de devis à choisir, quand elle s'arrête aux plus récents. */
export function limiteDesDevis(nombre: number, isPt: boolean): string | undefined {
  if (nombre < DEVIS_PROPOSES_MAX) return undefined
  return isPt ? `Só os ${DEVIS_PROPOSES_MAX} orçamentos mais recentes` : `Seulement les ${DEVIS_PROPOSES_MAX} devis les plus récents`
}

/** Un devis dans une liste à choisir : « DEV-2030-001 · client · objet · 1 234 € · Accepté ». */
export function libelleDuDevis(devis: Omit<DevisALier, 'total_ht'> & { total_ht: number | null }, documentsDeLaPage: readonly FacturePainel[], isPt: boolean): string {
  const { id, numero, client_name: client, total_ht: montant, status } = devis
  // L'objet n'est pas dans la table des devis : il vient des documents de la page.
  const objet = nomCourt(travauxDe({ docTitle: documentsDeLaPage.find((document) => document.id === id)?.docTitle }))
  const etat = etatDuDocument({ docType: 'devis', docNumber: numero, status })
  return [numero, client, objet, montant !== null && Number.isFinite(montant) && euros(montant), etat[isPt ? 'pt' : 'fr']].filter(Boolean).join(' · ')
}

/** Semaine de travail d'un chantier : « Lun à ven », « Seg a Sáb », ou ses jours un à un s'ils ne se suivent pas depuis lundi. */
export function semaineEnMots(jours: readonly JourSemaine[], isPt: boolean): string {
  const noms = NOMS_JOURS_COURTS[isPt ? 'pt' : 'fr']
  const dernier = jours[jours.length - 1]
  const seSuivent = jours.length >= 5 && jours.length === dernier
  if (!seSuivent) return jours.map((jour) => noms[jour]).join(' ')
  return isPt ? `${noms[1]} a ${noms[dernier]}` : `${noms[1]} à ${noms[dernier].toLowerCase()}`
}
