import { repoCourriers, repoModelesCourrier } from '@/lib/administrateur-judiciaire/db/repositories'
import { journaliserActivite, type OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import { ajDb, type Courrier } from '@/lib/administrateur-judiciaire/db/schema'
import {
  controlerAccuseReception,
  controlerAvisElectronique,
  controlerDepot,
  controlerPremierePresentation,
  modeNotificationCourrier,
  preparerCourrier,
} from '@/lib/administrateur-judiciaire/domain/courriers'

/** Écritures des courriers (T30). Le suivi d'envoi est saisi : aucun routeur n'est intégré. */

/**
 * Crée un courrier à partir d'un modèle : la forme d'envoi du modèle est copiée et figée ; le mode de notification choisi
 * à la création (LRAR, LRE ou prestataire qualifié) l'est aussi (décision du 30/11/2026, questions produit, F12).
 */
export async function creerCourrierDepuisModele(
  modeleId: string,
  saisie: Parameters<typeof preparerCourrier>[1],
  options?: OptionsEcriture,
): Promise<Courrier> {
  const modele = await repoModelesCourrier.get(modeleId)
  if (!modele) throw new Error(`Modèle de courrier introuvable (id=${modeleId}).`)
  return repoCourriers.create(preparerCourrier(modele, saisie), options)
}

async function lireCourrier(id: string): Promise<Courrier> {
  const courrier = await repoCourriers.get(id)
  if (!courrier) throw new Error(`Courrier introuvable (id=${id}).`)
  return courrier
}

/** Enregistre le dépôt (date AAAA-MM-JJ) et, le cas échéant, la référence chez le routeur ; statut « A Suivre ». */
export async function enregistrerDepot(
  id: string,
  { dateDepot, referenceDiffusion = null }: { dateDepot: string; referenceDiffusion?: string | null },
  options?: OptionsEcriture,
): Promise<Courrier> {
  controlerDepot(dateDepot)
  await lireCourrier(id)
  return repoCourriers.update(id, { dateDepot, referenceDiffusion, statut: 'A Suivre' }, options)
}

/**
 * Enregistre la date de PREMIÈRE présentation du pli par La Poste (J1) : elle fait courir le délai de l'art. 42,
 * que le pli soit retiré ou non. Une présentation postérieure à celle déjà saisie est refusée.
 */
export async function enregistrerPremierePresentation(
  id: string,
  datePremierePresentation: string,
  options?: OptionsEcriture,
): Promise<Courrier> {
  controlerPremierePresentation(await lireCourrier(id), datePremierePresentation)
  return repoCourriers.update(id, { datePremierePresentation }, options)
}

/** Pièce qui justifie la date de l'avis, selon le mode (décision du 30/11/2026, questions produit, F12). */
const PIECE_AVIS_ATTENDUE: Readonly<Record<'lre' | 'prestataire_qualifie', string>> = {
  lre: "preuve de l'information du destinataire (CPCE art. R. 53-3, I)",
  prestataire_qualifie: 'justificatif de transmission du prestataire qualifié (D. 1967 art. 64-5)',
}

/**
 * Motif de correction à écrire avec la date de l'avis : celui de la correction en cours quand elle est avertie
 * (`motifCorrection` donné) ; sinon rien si la date ne change pas (le motif en place la justifie toujours), et null
 * si elle change alors qu'un motif était en place (il ne justifie pas la nouvelle date).
 */
function motifDeLaDateEnPlace(
  avant: Courrier,
  dateAvisElectronique: string,
  motifCorrection: string | null | undefined,
): Pick<Courrier, 'motifCorrectionAvisElectronique'> {
  if (motifCorrection !== undefined) return { motifCorrectionAvisElectronique: motifCorrection?.trim() || null }
  const enPlace = avant.motifCorrectionAvisElectronique ?? null
  return enPlace !== null && dateAvisElectronique !== avant.dateAvisElectronique ? { motifCorrectionAvisElectronique: null } : {}
}

export interface SaisieAvisElectronique {
  /** Date de transmission de l'avis électronique par le prestataire (AAAA-MM-JJ). */
  dateAvisElectronique: string
  /** Pièce justificative, obligatoire : identifiant du document. */
  pieceId: string
  /** Motif exigé pour remplacer une date déjà saisie par une date plus tardive (controlerAvisElectronique). */
  motifCorrection?: string | null
}

/**
 * Décision du 30/11/2026 (questions produit, F12) : enregistre la date de transmission de l'avis électronique d'une LRE
 * ou d'un envoi par prestataire qualifié, seulement après le contrôle de cette date (controlerAvisElectronique) et avec
 * sa pièce justificative, obligatoire (refus sans pièce). Seul point d'écriture de cette date : le dépôt des courriers
 * la refuse. Lecture, contrôle et écriture dans une même transaction ; une erreur n'écrit rien. Renvoie le courrier et
 * l'avertissement d'une correction motivée, à montrer au collaborateur ; son motif est gardé sur le courrier, avec la
 * date qu'il justifie : une date changée ensuite sans avertissement (date antérieure) l'efface, la même date saisie de
 * nouveau (autre pièce) le garde. La pièce et le motif remplacés restent dans le journal d'activité.
 */
export function enregistrerAvisElectronique(
  id: string,
  { dateAvisElectronique, pieceId, motifCorrection = null }: SaisieAvisElectronique,
  options?: OptionsEcriture,
): Promise<{ courrier: Courrier; avertissements: string[] }> {
  return ajDb.transaction('rw', ajDb.courriers, ajDb.activityLog, async () => {
    const avant = await lireCourrier(id)
    const avertissements = controlerAvisElectronique(avant, dateAvisElectronique, { motifCorrection })
    const piece = typeof pieceId === 'string' ? pieceId.trim() : ''
    const mode = modeNotificationCourrier(avant)
    if (!piece)
      throw new Error(
        `Date de transmission de l'avis refusée : pièce justificative obligatoire : ${mode === 'lre' ? PIECE_AVIS_ATTENDUE.lre : PIECE_AVIS_ATTENDUE.prestataire_qualifie} (décision du 30/11/2026, F12).`,
      )
    const auteur = options?.actor ?? null
    const apres: Courrier = {
      ...avant,
      dateAvisElectronique,
      pieceAvisElectroniqueId: piece,
      ...motifDeLaDateEnPlace(avant, dateAvisElectronique, avertissements.length > 0 ? motifCorrection : undefined),
      updatedAt: new Date().toISOString(),
      updatedBy: auteur,
    }
    await ajDb.courriers.put(apres)
    await journaliserActivite({ entite: 'courriers', entiteId: id, action: 'update', qui: auteur, avant, apres })
    return { courrier: apres, avertissements }
  })
}

/** Enregistre l'accusé de réception (retrait du pli) d'un AR présenté (date AAAA-MM-JJ, non antérieure). */
export async function enregistrerAccuseReception(
  id: string,
  dateAccuseReception: string,
  options?: OptionsEcriture,
): Promise<Courrier> {
  controlerAccuseReception(await lireCourrier(id), dateAccuseReception)
  return repoCourriers.update(id, { dateAccuseReception }, options)
}
