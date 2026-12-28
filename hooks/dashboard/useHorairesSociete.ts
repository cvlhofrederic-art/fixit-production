'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import {
  DEBUT_PAR_DEFAUT, heuresInversees, lotsCoches, semaineEnregistree, tenuPourOuvert, type JourDeReservation,
} from '@/lib/agenda/horaires'
import type { useAvailability } from './useAvailability'
import { useSuiviEnregistrements } from './useSuiviEnregistrements'

type HorairesDeLaFiche = Pick<ReturnType<typeof useAvailability>,
  'availability' | 'dayServices' | 'autoAccept' | 'toggleAutoAccept' | 'toggleDayAvailability' | 'updateAvailabilityTime' | 'toggleDayService'>

export type Borne = 'debut' | 'fin'
type Heures = Partial<Record<Borne, string>>

/** Au clavier, chaque chiffre est déjà une heure (« 18 » passe par 01:00) : elle se juge une fois la frappe finie. */
const DELAI_FRAPPE_MS = 600
const CHAMPS = { debut: 'start_time', fin: 'end_time' } as const
const BORNES: readonly Borne[] = ['debut', 'fin']

const reglageDuJour = (jour: number) => `jour|${jour}`
const reglageDeLHeure = (jour: number, borne: Borne) => `heure|${jour}|${borne}`
const reglageDuLot = (jour: number, lot: string) => `lot|${jour}|${lot}`
const ACCEPTATION = 'acceptation'

/** L'interrupteur suit le geste tout de suite ; une réponse en échec le remet comme la base. */
const avecOuverture = (jour: JourDeReservation, ouvert: boolean | undefined): JourDeReservation => {
  if (ouvert === undefined) return jour
  return { ...jour, etat: ouvert ? 'ouvert' : 'fermé' }
}

/**
 * Semaine de réservation d'une société : chaque geste s'enregistre tout de suite, par useAvailability. S'y ajoutent le
 * refus d'une fin avant le début (`refuser`), un seul envoi à la fois par interrupteur, et le suivi des réponses.
 */
export function useHorairesSociete({
  availability, dayServices, autoAccept, toggleAutoAccept, toggleDayAvailability, updateAvailabilityTime, toggleDayService,
}: HorairesDeLaFiche, refuser: (jour: number) => void) {
  const enBase = semaineEnregistree(availability)
  /** Heures en cours de frappe, pas encore jugées. */
  const [frappes, setFrappes] = useState<Readonly<Record<number, Heures>>>({})

  const actuelle = (reglage: string): string | boolean | undefined => {
    if (reglage === ACCEPTATION) return autoAccept
    const [genre, numero, detail] = reglage.split('|')
    const jour = enBase.find((j) => j.jour === Number(numero))
    if (genre === 'lot') return lotsCoches(dayServices, Number(numero)).includes(detail)
    return genre === 'jour' ? jour?.etat === 'ouvert' : jour?.[detail as Borne]
  }
  const { envoyer, attendue, etat } = useSuiviEnregistrements(actuelle)

  const semaine = enBase.map((jour) => ({
    ...avecOuverture(jour, attendue(reglageDuJour(jour.jour)) as boolean | undefined), ...frappes[jour.jour],
  }))
  const accepteAuto = (attendue(ACCEPTATION) as boolean | undefined) ?? autoAccept

  const enregistrerLesHeures = useEffectEvent(() => {
    for (const jour of enBase) {
      const frappees = frappes[jour.jour]
      if (!frappees) continue
      if (heuresInversees({ ...jour, ...frappees })) {
        refuser(jour.jour)
        continue
      }
      for (const borne of BORNES) {
        const heure = frappees[borne]
        if (heure && heure !== jour[borne]) envoyer(reglageDeLHeure(jour.jour, borne), heure, () => updateAvailabilityTime(jour.jour, CHAMPS[borne], heure))
      }
    }
    setFrappes({})
  })
  const frappeEnCours = Object.keys(frappes).length > 0
  useEffect(() => {
    if (!frappeEnCours) return
    const minuteur = setTimeout(() => enregistrerLesHeures(), DELAI_FRAPPE_MS)
    return () => clearTimeout(minuteur)
  }, [frappes, frappeEnCours])
  // Écran quitté pendant la frappe : l'heure part quand même.
  useEffect(() => () => enregistrerLesHeures(), [])

  return {
    semaine, accepteAuto, enregistrement: frappeEnCours ? 'en cours' as const : etat,

    changerHeure: (jour: number, borne: Borne, heure: string) => {
      // Champ vidé : l'heure enregistrée revient, rien ne part.
      if (heure) setFrappes((avant) => ({ ...avant, [jour]: { ...avant[jour], [borne]: heure } }))
    },

    basculerJour: ({ jour, etat: avant }: JourDeReservation) => {
      const reglage = reglageDuJour(jour)
      if (attendue(reglage) !== undefined) return
      // useAvailability tient un jour de semaine jamais réglé pour déjà ouvert, et l'aurait fermé : son heure de début
      // l'ouvre, avec les heures par défaut.
      const ouvrirParLHeure = avant === 'jamais réglé' && tenuPourOuvert(jour)
      envoyer(reglage, avant !== 'ouvert', () => (ouvrirParLHeure ? updateAvailabilityTime(jour, CHAMPS.debut, DEBUT_PAR_DEFAUT) : toggleDayAvailability(jour)))
    },

    basculerLot: (jour: number, lot: string) =>
      envoyer(reglageDuLot(jour, lot), !lotsCoches(dayServices, jour).includes(lot), () => toggleDayService(jour, lot)),

    basculerAcceptation: () => {
      if (attendue(ACCEPTATION) === undefined) envoyer(ACCEPTATION, !accepteAuto, toggleAutoAccept)
    },
  }
}
