/**
 * Import d'un devis dans la fiche d'un chantier : colonnes lues, champs remplis, message sur les dates. Règles pures,
 * communes à l'écran actuel et au design final (hooks/dashboard/useFicheChantier.ts).
 */

import {
  COLONNES_DELAI_DEVIS, finSelonDelai, joursOuvresEntre, libelleJoursTravail, lireDelaiDevis, semaineParDefaut, type DelaiDevis,
} from '@/lib/btp/calendrier-obra'
import { jourValide } from '@/lib/btp/equipe-par-jour'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { COLONNES_LIEU_DEVIS, champsAdresseDuLieu, lieuDuDevis, type ChampsAdresse, type LieuDevis } from '@/lib/btp/lieu-devis'
import { SANS_POSITION, aujourdhuiLocal, dateLongue, type CalendrierDe, type SaisieChantier } from '@/lib/btp/saisie-chantier'
import { formatDelaiExecution } from '@/lib/devis-btp-libelles'

export interface DevisAImporter {
  id: string; numero: string; client_name: string; client_address: string
  total_ht_cents: number; items: Array<{ description: string; [k: string]: unknown }>; created_at: string; status: string
  /**
   * Délai d'exécution (nombre et unité) et date de prestation tirés du contenu du devis (COLONNES_DELAI_DEVIS,
   * lib/btp/calendrier-obra.ts) : la table devis n'a pas de colonne pour eux.
   */
  delai_execution?: string | number | null; unite_delai?: string | null; date_prestation?: string | null
  /** Lieu d'intervention et adresse du client tirés du contenu du devis (COLONNES_LIEU_DEVIS, lib/btp/lieu-devis.ts). */
  lieu_intervention?: string | null; adresse_client_devis?: string | null
  /** Obra à laquelle le devis est déjà rattaché (colonne devis.chantier_id), ou null. */
  chantier_id?: string | null
}

/** chantier_id : un devis déjà rattaché à une autre obra n'en est pas retiré par l'import (rattacherDevisImporte). */
const COLONNES_COMMUNES = 'id, numero, client_name, total_ht_cents, items, created_at, status, chantier_id'

/** Colonnes des devis proposés à l'import. */
export const COLONNES_DEVIS_IMPORT = `${COLONNES_COMMUNES}, ${COLONNES_LIEU_DEVIS}, ${COLONNES_DELAI_DEVIS}`
/**
 * Repli, si la base n'a pas la colonne raw_data : l'ancienne colonne client_address (que la synchronisation n'écrit plus :
 * demandée seulement là).
 */
export const COLONNES_DEVIS_IMPORT_REPLI = `${COLONNES_COMMUNES}, client_address`

interface DelaiImporte { delai: DelaiDevis | null; debut: string; fin: string | null; numero: string; joursTravail: number; parDefaut: boolean }

/**
 * Message de l'import d'un devis sur les dates de l'obra : le délai d'exécution du devis et la fin qui en découle
 * (« 7 dias úteis » comptés en jours de travail de l'obra), ou l'absence de délai.
 */
export function messageDelaiImporte(p: DelaiImporte, isPt: boolean): string {
  const dl = isPt ? 'pt-PT' : 'fr-FR'
  const ref = p.numero ? ` ${p.numero}` : ''
  if (!p.delai) {
    return isPt
      ? `O orçamento${ref} não indica prazo de execução: indique a data de fim da obra.`
      : `Le devis${ref} n’indique pas de délai d’exécution : indiquez la date de fin du chantier.`
  }
  const delai = formatDelaiExecution(p.delai.nombre, p.delai.unite, isPt ? 'pt' : 'fr')
  // Délai trop long pour le calendrier de l'obra (au-delà de quelques années) : le dire, sans fin inventée.
  if (!p.fin) {
    return isPt
      ? `Prazo do orçamento${ref}: ${delai}, longo demais para o calendário da obra: indique a data de fim.`
      : `Délai du devis${ref} : ${delai}, trop long pour le calendrier du chantier : indiquez la date de fin.`
  }
  // Un délai en jours calendaires, en semaines ou en mois se dit aussi en jours de travail de l'obra.
  const duree = p.delai.unite === 'ouvres' ? '' : ` (${libelleJoursTravail(p.joursTravail, p.parDefaut, isPt)})`
  return isPt
    ? `Prazo do orçamento${ref}: ${delai}. Início ${dateLongue(p.debut, dl)}, fim previsto ${dateLongue(p.fin, dl)}${duree}.`
    : `Délai du devis${ref} : ${delai}. Début le ${dateLongue(p.debut, dl)}, fin prévue le ${dateLongue(p.fin, dl)}${duree}.`
}

/** Adresse que l'import pose dans la fiche, avec la position à oublier ; rien si elle ne doit pas bouger. */
function adresseApresImport(fiche: SaisieChantier, champs: ChampsAdresse | null, importee: ChampsAdresse | null): Partial<SaisieChantier> {
  if (champs) return { ...champs, ...SANS_POSITION }
  const duDevisPrecedent = !!fiche.devis_id && !!importee
    && fiche.adresse === importee.adresse && fiche.codePostal === importee.codePostal && fiche.ville === importee.ville
  return duDevisPrecedent ? { adresse: '', codePostal: '', ville: '', ...SANS_POSITION } : {}
}

/** Titre, client, budget et description repris du devis, dans la langue de l'écran. */
function champsDuDevis(devis: DevisAImporter, isPt: boolean) {
  const items: Array<{ description: string }> = typeof devis.items === 'string' ? JSON.parse(devis.items) : (devis.items || [])
  const reference = `${isPt ? 'Ref. orçamento' : 'Réf. devis'}: ${devis.numero}`
  return {
    titre: items[0]?.description || `${isPt ? 'Orçamento' : 'Devis'} ${devis.numero}`,
    client: devis.client_name || '',
    budget: String(devis.total_ht_cents / 100),
    devis_id: devis.id,
    description: `${reference}\n${items.map(it => `• ${it.description}`).join('\n')}`,
  }
}

export interface EntreeImportDevis {
  devis: DevisAImporter
  fiche: SaisieChantier
  /** Adresse posée par l'import précédent, ou null. */
  adresseImportee: ChampsAdresse | null
  paysSociete: PaysObra
  calendrierDe: CalendrierDe
  isPt: boolean
}

export interface ImportDevis {
  /** Champs à poser dans la fiche ; `dateFin` absente quand le devis n'en donne pas. */
  champs: Partial<SaisieChantier>
  adresseChangee: boolean
  /** Lieu du devis et ses champs (rue, code postal, ville), ou null s'il n'en a pas. */
  lieu: { origine: LieuDevis; champs: ChampsAdresse } | null
  /** Message sur les dates, ou null s'il n'y a rien à dire. */
  messageDates: string | null
}

/**
 * Ce que l'import d'un devis change dans la fiche.
 *
 * Adresse : le lieu d'intervention du devis (à défaut l'adresse du client), en rue, code postal et ville. Nouvelle
 * adresse : la position d'un devis importé avant ne doit pas rester. Un devis sans l'un ni l'autre laisse une adresse
 * tapée ou retouchée à la main, mais retire celle d'un devis importé avant, inchangée (et sa position) : elle n'est pas
 * celle de ce devis.
 *
 * Dates (29/11/2026) : début à la date de prestation du devis (à défaut aujourd'hui) ; fin selon son délai d'exécution,
 * compté en jours de travail de l'obra (« se o orçamento diz 7 dias tem que ser contado em dias úteis » : ni week-end
 * chômé ni férié de son pays, samedis compris s'ils sont cochés).
 */
export function importerDevis({ devis, fiche, adresseImportee, paysSociete, calendrierDe, isPt }: EntreeImportDevis): ImportDevis {
  const repris = champsDuDevis(devis, isPt)
  const origine = lieuDuDevis(devis)
  const champsLieu = origine ? champsAdresseDuLieu(origine.texte, paysSociete) : null
  const adresse = adresseApresImport(fiche, champsLieu, adresseImportee)

  const dateDebut = jourValide(devis.date_prestation) ? devis.date_prestation : aujourdhuiLocal()
  const delai = lireDelaiDevis(devis.delai_execution, devis.unite_delai)
  const ouvre = calendrierDe({ ...fiche, ...adresse })
  const fin = delai ? finSelonDelai(dateDebut, delai, ouvre) : null

  return {
    champs: {
      ...repris,
      ...adresse,
      dateDebut,
      ...(fin ? { dateFin: fin } : {}),
    },
    adresseChangee: Object.keys(adresse).length > 0,
    lieu: origine && champsLieu ? { origine, champs: champsLieu } : null,
    // Fin reprise du devis, ou délai impossible à placer : le dire. Sans délai dans le devis : le dire seulement si la
    // fiche n'a pas encore de fin.
    messageDates: delai || !fiche.dateFin
      ? messageDelaiImporte({
        delai, debut: dateDebut, fin, numero: devis.numero,
        joursTravail: fin ? joursOuvresEntre(dateDebut, fin, ouvre) : 0, parDefaut: semaineParDefaut(fiche.joursTravail),
      }, isPt)
      : null,
  }
}

/** Devis proposé pour reprendre son adresse. */
export interface ChoixAdresseDevis { devis: DevisAImporter; lieu: LieuDevis; rattache: boolean }

/** Devis qui ont un lieu, ceux rattachés à la fiche en tête (tri stable : le plus récent d'abord ensuite). */
export function choixAdresseDevis(devis: readonly DevisAImporter[], rattaches: ReadonlySet<string>): ChoixAdresseDevis[] {
  return devis
    .flatMap(d => {
      const lieu = lieuDuDevis(d)
      return lieu ? [{ devis: d, lieu, rattache: rattaches.has(d.id) }] : []
    })
    .sort((a, b) => Number(b.rattache) - Number(a.rattache))
}
