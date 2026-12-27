'use client'

import { useState } from 'react'
import type { EvenementAEnvoyer } from '@/lib/btp/agenda-client'
import { RAPPEL_PAR_DEFAUT, type JalonChantier, type TypeEvenement } from '@/lib/btp/agenda-regles'
import { datePlausible, minutesDe } from './lignes'

/** Durées proposées, en minutes. */
export const DUREES = [30, 60, 90, 120, 180, 240] as const
const MINUIT = 24 * 60

/** `auto` : fin inconnue ; `autre` : heure de fin écrite ; `jour` : journée entière ; sinon des minutes. */
export type Duree = 'auto' | 'autre' | 'jour' | `${number}`

export interface SaisieRendezVous {
  agendaId: string | null
  type: TypeEvenement
  titre: string
  date: string
  heure: string
  duree: Duree
  /** Lue seulement avec « Autre durée ». */
  heureFin: string
  qui: string
  telephone: string
  adresse: string
  chantierId: string
  notes: string
  rappelMinutes: number | null
  statut: EvenementAEnvoyer['statut']
}

export type ChampARevoir = 'titre' | 'date' | 'heure' | 'duree' | 'heureFin'

const heureA = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

function dureeDe({ journeeEntiere, heureDebut, heureFin }: EvenementAEnvoyer): Duree {
  if (journeeEntiere) return 'jour'
  if (!heureDebut || !heureFin) return 'auto'
  const minutes = minutesDe(heureFin) - minutesDe(heureDebut)
  return (DUREES as readonly number[]).includes(minutes) ? `${minutes}` : 'autre'
}

export function saisieDe(e: EvenementAEnvoyer): SaisieRendezVous {
  return {
    agendaId: e.agendaId, type: e.type, titre: e.titre, date: e.date, heure: e.heureDebut?.slice(0, 5) ?? '09:00', duree: dureeDe(e), heureFin: e.heureFin?.slice(0, 5) ?? '',
    qui: e.interlocuteur ?? '', telephone: e.telephone ?? '', adresse: e.adresse ?? '', chantierId: e.chantierId ?? '', notes: e.notes ?? '',
    rappelMinutes: e.rappelMinutes, statut: e.statut,
  }
}

function heureDeFin({ duree, heure, heureFin }: SaisieRendezVous): string | null {
  if (duree === 'auto' || duree === 'jour') return null
  return duree === 'autre' ? heureFin : heureA(minutesDe(heure) + Number(duree))
}

const rempli = (texte: string): string | null => texte.trim() || null

export function aEnvoyer(saisie: SaisieRendezVous): EvenementAEnvoyer {
  const { agendaId, type, titre, date, heure, duree, qui, telephone, adresse, chantierId, notes, rappelMinutes, statut } = saisie
  const journeeEntiere = duree === 'jour'
  return {
    agendaId, type, titre: titre.trim(), date, journeeEntiere, heureDebut: journeeEntiere ? null : heure, heureFin: heureDeFin(saisie),
    interlocuteur: rempli(qui), telephone: rempli(telephone), adresse: type === 'rdv_telephone' ? null : rempli(adresse),
    chantierId: chantierId || null, notes: rempli(notes), rappelMinutes, statut,
  }
}

const TEXTES: Readonly<Record<'titre' | 'date' | 'heure' | 'ordre' | 'minuit', { pt: string; fr: string }>> = {
  titre: { pt: 'Indique o assunto.', fr: "Indiquez l'objet." },
  date: { pt: 'Indique a data.', fr: 'Indiquez la date.' },
  heure: { pt: 'Indique a hora.', fr: "Indiquez l'heure." },
  ordre: { pt: 'A hora de fim deve ser depois do início.', fr: "L'heure de fin doit être après le début." },
  minuit: { pt: 'Uma marcação termina antes da meia-noite: escolha uma duração mais curta.', fr: 'Un rendez-vous se termine avant minuit : choisissez une durée plus courte.' },
}

/** Le premier champ à corriger, et pourquoi. */
export function aCorriger(saisie: SaisieRendezVous, isPt: boolean): { champ: ChampARevoir; message: string } | undefined {
  const { titre, date, heure, duree, heureFin } = saisie
  const faute = (champ: ChampARevoir, texte: keyof typeof TEXTES) => ({ champ, message: TEXTES[texte][isPt ? 'pt' : 'fr'] })
  if (!titre.trim()) return faute('titre', 'titre')
  if (!datePlausible(date)) return faute('date', 'date')
  if (duree === 'jour') return undefined
  if (!heure) return faute('heure', 'heure')
  if (duree === 'auto') return undefined
  if (duree === 'autre') return heureFin > heure ? undefined : faute('heureFin', 'ordre')
  return minutesDe(heure) + Number(duree) < MINUIT ? undefined : faute('duree', 'minuit')
}

/** Saisie d'un rendez-vous : le rappel suit le type tant qu'on n'y a pas touché, l'adresse vient du chantier tant qu'elle est vide. */
export function useSaisieRendezVous(depart: SaisieRendezVous, modification: boolean) {
  const [saisie, setSaisie] = useState(depart)
  const [rappelTouche, setRappelTouche] = useState(modification || depart.rappelMinutes !== RAPPEL_PAR_DEFAUT[depart.type])
  const saisir = (champs: Partial<SaisieRendezVous>) => setSaisie((avant) => ({ ...avant, ...champs }))
  return {
    saisie, saisir,
    choisirType: (type: TypeEvenement) => saisir({ type, ...(rappelTouche ? {} : { rappelMinutes: RAPPEL_PAR_DEFAUT[type] }) }),
    /** « Autre durée » part de la fin déjà choisie, ou d'une heure. */
    choisirDuree: (duree: Duree) => setSaisie((avant) => {
      const fin = heureDeFin(avant) ?? heureA(Math.min(MINUIT - 1, minutesDe(avant.heure || '09:00') + 60))
      return { ...avant, duree, heureFin: duree === 'autre' ? fin : avant.heureFin }
    }),
    choisirRappel: (rappelMinutes: number | null) => { setRappelTouche(true); saisir({ rappelMinutes }) },
    choisirChantier: (chantier: JalonChantier | undefined) =>
      setSaisie((avant) => ({ ...avant, chantierId: chantier?.chantierId ?? '', adresse: avant.adresse || chantier?.adresse || '' })),
  }
}
