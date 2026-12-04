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
 * l'immeuble, date de réception des travaux de construction, lots de bureaux ; et (décision du 02/12/2026, #920 · 2,
 * choix A) année de construction, lots de logements, lots de commerces. Six champs, chacun peut rester vide
 * (non renseigné). Aucune case « fonds constitué », rien n'est déduit d'un compte. Sur les composants des formulaires du
 * module (Modal, Field), comme CompteBancaireModal. Aucune règle ici : l'enregistrement (db/immeuble-fonds-travaux.ts)
 * contrôle par le domaine, et l'écran signale un refus par un toast, le formulaire restant ouvert.
 * Champs en nombre : une saisie que le navigateur ne lit pas comme un nombre (« 3e ») rend un champ vide ; elle est lue
 * sur le champ (validity.badInput) et transmise comme telle au domaine, qui la refuse, au lieu d'être enregistrée en
 * silence comme « non renseigné ».
 * Le formulaire s'ouvre depuis le bandeau (décision du 02/12/2026, #920 · 1, choix A) ; textes validés le même jour
 * (#920 · 4, choix A). Noms, ordre et aides des champs validés le 03/12/2026 (point #920 · c1 B), avec une seule aide
 * pour les trois nombres de lots.
 */

const DESTINATIONS = Object.entries(DESTINATIONS_IMMEUBLE) as [DestinationImmeuble, { libelle: string }][]

type CleNombre = 'anneeConstruction' | 'lotsLogements' | 'lotsBureaux' | 'lotsCommerces'

/**
 * Aide commune aux trois nombres de lots, écrite une seule fois, sous le dernier (décision du 03/12/2026, point #920 · c1
 * B) : elle dit que les trois servent ensemble et qu'un 0 se saisit.
 */
const AIDE_LOTS =
  'Les trois nombres de lots servent ensemble : s’il en manque un, aucun n’est pris en compte. Aucun lot de ce type : saisir 0. Vide : inconnu.'

/**
 * Champs en nombre, dans l'ordre du formulaire (les lots dans l'ordre de la loi n° 2021-1104, art. 171, VI) ; sans
 * `aide`, le champ n'en a pas.
 */
const CHAMPS_NOMBRE: readonly { cle: CleNombre; nom: string; libelle: string; aide?: string }[] = [
  {
    cle: 'anneeConstruction',
    nom: 'immeuble-annee-construction',
    libelle: 'Année de construction',
    aide: 'Prise en compte seulement si la date de réception est inconnue : réception supposée au plus tard le 31/12 de cette année, à confirmer. Vide : inconnue.',
  },
  { cle: 'lotsLogements', nom: 'immeuble-lots-logements', libelle: 'Lots de logements' },
  { cle: 'lotsBureaux', nom: 'immeuble-lots-bureaux', libelle: 'Lots de bureaux' },
  { cle: 'lotsCommerces', nom: 'immeuble-lots-commerces', libelle: 'Lots de commerces', aide: AIDE_LOTS },
]

interface Valeurs extends Record<CleNombre, string> {
  destination: DestinationImmeuble | ''
  dateReception: string
}

const texteDuNombre = (nombre: number | null): string => (nombre === null ? '' : String(nombre))

const valeursInitiales = (donnees: DonneesFondsTravauxImmeuble): Valeurs => ({
  destination: donnees.destination ?? '',
  dateReception: donnees.dateReception ?? '',
  anneeConstruction: texteDuNombre(donnees.anneeConstruction),
  lotsLogements: texteDuNombre(donnees.lotsLogements),
  lotsBureaux: texteDuNombre(donnees.lotsBureaux),
  lotsCommerces: texteDuNombre(donnees.lotsCommerces),
})

const nombreDepuis = (texte: string): number | null => (texte.trim() === '' ? null : Number(texte.replace(',', '.')))

/**
 * Saisie transmise : un champ vide vaut « non renseigné » (null) ; les nombres sont contrôlés par le domaine.
 * `illisible` : le champ porte une saisie qui n'est pas un nombre (NaN, que le domaine refuse).
 */
function saisieDepuis(valeurs: Valeurs, illisible: (cle: CleNombre) => boolean): DonneesFondsTravauxImmeuble {
  const nombre = (cle: CleNombre) => (illisible(cle) ? Number.NaN : nombreDepuis(valeurs[cle]))
  return {
    destination: valeurs.destination === '' ? null : valeurs.destination,
    dateReception: valeurs.dateReception === '' ? null : valeurs.dateReception,
    anneeConstruction: nombre('anneeConstruction'),
    lotsLogements: nombre('lotsLogements'),
    lotsBureaux: nombre('lotsBureaux'),
    lotsCommerces: nombre('lotsCommerces'),
  }
}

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
  const champsNombre = useRef<Partial<Record<CleNombre, HTMLInputElement | null>>>({})
  const changer = <K extends keyof Valeurs>(cle: K, valeur: Valeurs[K]) =>
    setValeurs((precedentes) => ({ ...precedentes, [cle]: valeur }))

  const enregistrer = async () => {
    if (enCours) return
    setEnCours(true)
    const ferme = await onEnregistrer(saisieDepuis(valeurs, (cle) => champsNombre.current[cle]?.validity.badInput === true))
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
          {CHAMPS_NOMBRE.map(({ cle, nom, libelle, aide }) => (
            <Field key={cle} label={libelle} name={nom} hint={aide} full>
              <input
                ref={(champ) => {
                  champsNombre.current[cle] = champ
                }}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={valeurs[cle]}
                onChange={(evenement) => changer(cle, evenement.target.value)}
              />
            </Field>
          ))}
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
