'use client'

import { useRef, useState } from 'react'
import { STYLE_NOTE, messageErreur } from '@/components/administrateur-judiciaire/modules/finances/encaissements/apercu-commun'
import { avertissementBornesChangees, avertissementDureeExercice, exerciceProposePour } from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { ouvrirExercice, type DateEncaissementACouvrir } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { dateIsoVersFr, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import type { BornesExercice } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'

/**
 * « Ouvrir l'exercice » depuis l'écran « Encaissements » : même fenêtre que celle de l'écran « Appels de fonds »
 * (appels/AppelsModals.tsx, laissé tel quel), pour un jour qu'un encaissement fait contrôler (sa date, le jour de la
 * saisie, le débit de la banque). Bornes proposées sur douze mois, calées sur la clôture des exercices du syndicat (choix
 * par défaut enc-41 C : encaissements-vue.exerciceProposePour) ; modifiables, avec un avertissement si la durée s'écarte
 * de douze mois ou si les bornes proposées sont changées. Rien n'est bloqué ici : la couche de données refuse un
 * chevauchement ou un exercice qui ne comprend pas le jour. Ce n'est pas un avis juridique.
 * Seul écart de mise en page avec cette fenêtre : les deux dates sont l'une sous l'autre (classe field-full). Côte à côte,
 * elles rendaient la fenêtre plus large qu'un écran de 320 px (332 px), le bouton de fermeture hors de l'écran.
 */

const QUOI: Record<DateEncaissementACouvrir['jour'], (date: string) => string> = {
  encaissement: (date) => `L’encaissement daté du ${date} doit y être compris : sa date est contrôlée sur les exercices du syndicat.`,
  saisie: (date) => `Le jour de la saisie, le ${date}, doit y être compris : la pièce d’annulation ou de correction datée de ce jour est contrôlée sur les exercices du syndicat.`,
  debit: (date) => `Le débit de la banque daté du ${date} doit y être compris : sa date est contrôlée sur les exercices du syndicat.`,
}

export interface OuvrirExerciceEncaissementModalProps {
  open: boolean
  onClose: () => void
  coproprieteId: string
  /** Jour à couvrir (premier jour hors des exercices du syndicat). */
  jour: DateEncaissementACouvrir
  exercices: readonly BornesExercice[]
  onOuvert: () => void
}

export function OuvrirExerciceEncaissementModal({ open, onClose, coproprieteId, jour, exercices, onOuvert }: Readonly<OuvrirExerciceEncaissementModalProps>) {
  const { push } = useToast()
  const [propose] = useState(() => exerciceProposePour(jour.date, exercices))
  const [bornes, setBornes] = useState(() => propose ?? { ouverture: '', cloture: '' })
  const [refus, setRefus] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const enCours = useRef(false)
  const completes = estDateIsoValide(bornes.ouverture) && estDateIsoValide(bornes.cloture)
  const avertissements = completes ? [avertissementDureeExercice(bornes), avertissementBornesChangees(propose, bornes)].filter((a) => a !== null) : []
  const enregistrer = async () => {
    if (enCours.current) return
    enCours.current = true
    setOccupe(true)
    try {
      const exercice = await ouvrirExercice(coproprieteId, { ...bornes, encaissement: jour })
      push({ kind: 'success', title: 'Exercice ouvert', desc: `Exercice ${exercice.nom}, du ${dateIsoVersFr(bornes.ouverture)} au ${dateIsoVersFr(bornes.cloture)}` })
      onOuvert()
    } catch (erreur) {
      setRefus(messageErreur(erreur))
      enCours.current = false
      setOccupe(false)
    }
  }
  const changer = (borne: 'ouverture' | 'cloture', valeur: string) => {
    setBornes((avant) => ({ ...avant, [borne]: valeur }))
    setRefus(null)
  }
  return (
    <Modal open={open} onClose={onClose} labelledBy="encaissements-exercice-titre">
      <ModalHeader id="encaissements-exercice-titre" icon="calendar" title="Ouvrir l’exercice" onClose={onClose} />
      <ModalBody>
        <p className="muted" style={STYLE_NOTE}>{`${QUOI[jour.jour](dateIsoVersFr(jour.date))} L’exercice est créé « en préparation », sans budget voté.`}</p>
        <FieldRow>
          <Field label="Ouverture" name="encaissements-exercice-ouverture" full>
            <input type="date" value={bornes.ouverture} onChange={(evenement) => changer('ouverture', evenement.target.value)} />
          </Field>
          <Field label="Clôture" name="encaissements-exercice-cloture" full>
            <input type="date" value={bornes.cloture} onChange={(evenement) => changer('cloture', evenement.target.value)} />
          </Field>
        </FieldRow>
        {avertissements.map((avertissement) => (
          <Alert key={avertissement} kind="warn" title="À vérifier">
            {avertissement}
          </Alert>
        ))}
        {refus !== null && (
          <Alert kind="rust" title="Exercice non ouvert">
            {refus}
          </Alert>
        )}
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="btn gold" onClick={() => void enregistrer()} disabled={occupe}>
          <Icon name="check" />
          Enregistrer
        </button>
      </ModalFooter>
    </Modal>
  )
}
