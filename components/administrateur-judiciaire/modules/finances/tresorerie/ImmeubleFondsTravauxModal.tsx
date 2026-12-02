'use client'

import { useRef, useState } from 'react'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import {
  DESTINATIONS_IMMEUBLE,
  type DestinationImmeuble,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'

/**
 * Formulaire « Immeuble — données du fonds de travaux » (décision du 30/11/2026, point 6 de la PR 758) : destination de
 * l'immeuble, date de réception des travaux de construction, lots de bureaux. Trois champs, chacun peut rester vide
 * (non renseigné). Aucune case « fonds constitué », rien n'est déduit d'un compte. Sur les composants des formulaires du
 * module (Modal, Field), comme CompteBancaireModal. Aucune règle ici : l'enregistrement (db/immeuble-fonds-travaux.ts)
 * contrôle par le domaine, et l'écran signale un refus par un toast, le formulaire restant ouvert.
 * Lots de bureaux : une saisie que le navigateur ne lit pas comme un nombre (« 3e ») rend un champ vide ; elle est lue
 * sur le champ (validity.badInput) et transmise comme telle au domaine, qui la refuse, au lieu d'être enregistrée en
 * silence comme « non renseigné ».
 * L'emplacement de cette saisie reste au choix du référent métier (proposition soumise en captures).
 */

const DESTINATIONS = Object.entries(DESTINATIONS_IMMEUBLE) as [DestinationImmeuble, { libelle: string }][]

interface Valeurs {
  destination: DestinationImmeuble | ''
  dateReception: string
  lotsBureaux: string
}

const valeursInitiales = (donnees: DonneesFondsTravauxImmeuble): Valeurs => ({
  destination: donnees.destination ?? '',
  dateReception: donnees.dateReception ?? '',
  lotsBureaux: donnees.lotsBureaux === null ? '' : String(donnees.lotsBureaux),
})

const lotsDepuis = (texte: string): number | null => (texte.trim() === '' ? null : Number(texte.replace(',', '.')))

/**
 * Saisie transmise : un champ vide vaut « non renseigné » (null) ; le nombre de lots est contrôlé par le domaine.
 * `lotsIllisibles` : le champ des lots porte une saisie qui n'est pas un nombre (NaN, que le domaine refuse).
 */
const saisieDepuis = (valeurs: Valeurs, lotsIllisibles: boolean): DonneesFondsTravauxImmeuble => ({
  destination: valeurs.destination === '' ? null : valeurs.destination,
  dateReception: valeurs.dateReception === '' ? null : valeurs.dateReception,
  lotsBureaux: lotsIllisibles ? Number.NaN : lotsDepuis(valeurs.lotsBureaux),
})

export interface ImmeubleFondsTravauxModalProps {
  /** Données enregistrées, qui pré-remplissent le formulaire. */
  donnees: DonneesFondsTravauxImmeuble
  onClose: () => void
  /** Enregistre ; renvoie vrai si le formulaire peut se fermer. Ne rejette jamais (l'écran signale l'échec). */
  onEnregistrer: (saisie: DonneesFondsTravauxImmeuble) => Promise<boolean>
}

export function ImmeubleFondsTravauxModal({ donnees, onClose, onEnregistrer }: Readonly<ImmeubleFondsTravauxModalProps>) {
  const [valeurs, setValeurs] = useState<Valeurs>(() => valeursInitiales(donnees))
  const [enCours, setEnCours] = useState(false)
  const champLots = useRef<HTMLInputElement>(null)
  const changer = <K extends keyof Valeurs>(cle: K, valeur: Valeurs[K]) =>
    setValeurs((precedentes) => ({ ...precedentes, [cle]: valeur }))

  const enregistrer = async () => {
    if (enCours) return
    setEnCours(true)
    const ferme = await onEnregistrer(saisieDepuis(valeurs, champLots.current?.validity.badInput === true))
    if (!ferme) setEnCours(false)
  }

  return (
    <Modal open onClose={onClose} labelledBy="immeuble-fonds-travaux-titre">
      <ModalHeader
        id="immeuble-fonds-travaux-titre"
        icon="building"
        title="Immeuble — données du fonds de travaux"
        onClose={onClose}
      />
      <ModalBody>
        <FieldRow>
          <Field
            label="Destination de l’immeuble"
            name="immeuble-destination"
            hint="Destination de l’immeuble selon le règlement de copropriété, pas l’usage de fait des lots. Le fonds de travaux n’est obligatoire que si elle est d’habitation, en totalité ou en partie."
            full
          >
            <select
              value={valeurs.destination}
              onChange={(evenement) => changer('destination', evenement.target.value as Valeurs['destination'])}
            >
              <option value="">— À renseigner —</option>
              {DESTINATIONS.map(([cle, destination]) => (
                <option key={cle} value={cle}>
                  {destination.libelle}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Réception des travaux de construction"
            name="immeuble-date-reception"
            hint="Le fonds devient obligatoire dix ans après. Vide : inconnue."
            full
          >
            <input
              type="date"
              value={valeurs.dateReception}
              onChange={(evenement) => changer('dateReception', evenement.target.value)}
            />
          </Field>
          <Field
            label="Lots de bureaux"
            name="immeuble-lots-bureaux"
            hint="Enregistrés, pas encore pris en compte : les lots de logements et de commerces ne sont pas saisis. Vide : inconnu."
            full
          >
            <input
              ref={champLots}
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={valeurs.lotsBureaux}
              onChange={(evenement) => changer('lotsBureaux', evenement.target.value)}
            />
          </Field>
        </FieldRow>
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="btn gold" onClick={() => void enregistrer()} disabled={enCours}>
          <Icon name="check" />
          Enregistrer
        </button>
      </ModalFooter>
    </Modal>
  )
}
