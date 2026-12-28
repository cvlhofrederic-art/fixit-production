'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { RapportEnregistre, RapportsDuCompte, SaisieRapport } from '@/hooks/dashboard/useRapports'
import { dateValide } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import type { RapportIntervention } from '@/lib/rapports-intervention'
import { sansPuces } from './lignes'

/** Sans eux, un rapport ne s'enregistre pas ; dans l'ordre de la fenêtre. */
const OBLIGATOIRES = ['clientName', 'interventionDate', 'motif'] as const
export type ChampObligatoire = (typeof OBLIGATOIRES)[number]

/** Ce qui se saisit dans la fenêtre. Le numéro, la création et l'envoi restent ceux du rapport. */
const SAISIS = [
  ...OBLIGATOIRES, 'clientPhone', 'clientEmail', 'clientAddress', 'startTime', 'endTime', 'siteAddress', 'travaux', 'materiaux', 'observations',
  'recommendations', 'status', 'refDevisFact', 'linkedBookingId',
] as const satisfies readonly (keyof SaisieRapport)[]

const NOUVEAU = ''

/** Une date que l'assistant a écrite autrement s'affiche vide dans son champ : elle manque aussi. */
const estRempli = (champ: ChampObligatoire, valeur = ''): boolean => (champ === 'interventionDate' ? dateValide(valeur) : valeur.trim() !== '')

/**
 * Ouvre et ferme la fenêtre d'un rapport sans perdre ce qui s'y écrivait : fermée avant d'enregistrer, elle retrouve la
 * saisie à la prochaine ouverture du même rapport, tant que l'écran reste ouvert.
 */
export function useFenetreDuRapport(compte: RapportsDuCompte) {
  const isPt = useLocale() === 'pt'
  const brouillons = useRef(new Map<string, SaisieRapport>())
  const [reprise, setReprise] = useState(false)

  const ouvrir = (rapport?: RapportIntervention) => {
    const cle = rapport?.id ?? NOUVEAU
    const brouillon = brouillons.current.get(cle)
    // Retiré dès sa reprise : une fois enregistré, il ne doit pas revenir et créer un second rapport.
    brouillons.current.delete(cle)
    setReprise(Boolean(brouillon))
    // Sans ce message, un changement abandonné à la fermeture précédente s'enregistrerait sans qu'on le voie.
    if (brouillon) toast.info(isPt ? 'Alterações não guardadas retomadas' : 'Modifications non enregistrées reprises')
    if (rapport) {
      compte.ouvrirRapport({ ...rapport, ...brouillon })
      return
    }
    compte.ouvrirNouveau()
    if (!brouillon) return
    compte.saisir(brouillon)
    for (const photo of brouillon.linkedPhotoIds ?? []) compte.basculerPhoto(photo)
  }

  const fermer = (aGarder: boolean) => {
    const { idModifie, formulaire, photosLiees } = compte
    if (aGarder) {
      const saisie: SaisieRapport = Object.fromEntries(SAISIS.map((champ) => [champ, formulaire[champ]]))
      brouillons.current.set(idModifie ?? NOUVEAU, { ...saisie, linkedPhotoIds: photosLiees })
    }
    compte.fermerFormulaire()
  }

  return { reprise, ouvrir, fermer }
}

/** Saisie de la fenêtre ouverte. `reprise` : elle retrouve ce qui n'avait pas été enregistré. */
export function useSaisieDuRapport(compte: RapportsDuCompte, reprise: boolean) {
  // Un objet neuf à chaque refus : le curseur revient au champ, même si c'est le même qui manque.
  const [manquant, setManquant] = useState<{ champ: ChampObligatoire }>()
  /** La saisie porte un changement qui n'est pas enregistré. */
  const modifiee = useRef(reprise)
  const envoiEnCours = useRef(false)

  const toucher = () => {
    modifiee.current = true
    setManquant(undefined)
  }
  const saisir = (champs: SaisieRapport) => {
    toucher()
    compte.saisir(champs)
  }
  /**
   * Enregistre la saisie. Rien s'il manque un champ obligatoire, que la fenêtre montre ; rien non plus pendant un envoi : un
   * rapport neuf ne doit pas être créé deux fois.
   */
  const enregistrer = async (): Promise<RapportEnregistre | undefined> => {
    if (envoiEnCours.current) return undefined
    const { formulaire } = compte
    const champ = OBLIGATOIRES.find((obligatoire) => !estRempli(obligatoire, formulaire[obligatoire]))
    setManquant(champ && { champ })
    if (champ) return undefined

    envoiEnCours.current = true
    // Avant l'envoi : ce qui s'écrit pendant qu'il part reste à enregistrer.
    modifiee.current = false
    let enregistre: RapportEnregistre | undefined
    try {
      enregistre = await compte.enregistrer({ travaux: sansPuces(formulaire.travaux), materiaux: sansPuces(formulaire.materiaux) })
      return enregistre
    } finally {
      envoiEnCours.current = false
      if (!enregistre?.reussi) modifiee.current = true
    }
  }

  return { manquant, modifiee, envoiEnCours, toucher, saisir, enregistrer }
}
