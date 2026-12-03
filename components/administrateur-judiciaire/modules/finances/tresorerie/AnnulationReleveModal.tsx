'use client'

import { useRef, useState } from 'react'
import { textePourEcran } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import type { TextesAnnulation } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { PRECISION_ANNULATION_MAX, type SaisieAnnulation } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { MOTIFS_ANNULATION_RELEVE, type MotifAnnulationReleve } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'

/**
 * Confirmation « Annuler le relevé » du panneau « Importer un relevé » (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A), sur le modèle de « Abandonner l'arrêté » (AbandonArreteModal.tsx). Elle dit ce que fait
 * l'annulation avant le clic (écritures contraires, relevé gardé et marqué « Annulé », sans retour depuis l'écran) et
 * demande son motif. Aucune règle ici : le constat vient du domaine, l'écriture (db/annulation-releve.ts) le refait et
 * fait foi ; un refus est signalé par un message, la fenêtre restant ouverte.
 * « Retour », et non « Annuler », ferme sans rien faire : deux boutons « Annuler… » côte à côte se confondraient.
 * Décision du 02/12/2026 (point 913 · 4, choix A) : la même fenêtre, avec ses propres textes, confirme « Annuler tout
 * l'import » (textesAnnulationImport) ; un seul motif et une seule précision pour tous ses relevés.
 * Retours de la relecture du 02/12/2026 : pendant l'écriture, rien ne ferme la fenêtre (« Retour », Échap, la croix, le
 * fond) : elle se fermait sans arrêter l'annulation. Le bouton qui confirme est alors dit inactif (aria-disabled, clic
 * gardé) et non désactivé : Chrome retirerait le focus d'un bouton désactivé, et il serait perdu après un refus.
 * Décision du 03/12/2026 (point 913 · b5, choix A) : « …7849 » ne se coupe plus dans la fenêtre.
 * 🔵 Textes, motifs et précision obligatoire pour « Autre erreur » : à valider.
 */

export interface AnnulationReleveModalProps {
  /** Textes d'un relevé ou de tout un import, d'après le constat fait au clic. */
  textes: TextesAnnulation
  onClose: () => void
  /** Annule ; renvoie vrai si la fenêtre peut se fermer. Ne rejette jamais (l'écran signale l'échec). */
  onConfirmer: (saisie: SaisieAnnulation) => Promise<boolean>
}

/** Aspect d'un bouton inactif qui garde le focus : celui de .btn:disabled (aj-correctifs.css). */
export const STYLE_INACTIF = { opacity: 0.45, cursor: 'not-allowed' } as const

const estMotif = (valeur: string): valeur is MotifAnnulationReleve => Object.hasOwn(MOTIFS_ANNULATION_RELEVE, valeur)

export function AnnulationReleveModal({ textes, onClose, onConfirmer }: Readonly<AnnulationReleveModalProps>) {
  const [motif, setMotif] = useState('')
  const [precision, setPrecision] = useState('')
  const [enCours, setEnCours] = useState(false)
  // Lu au clic : un second clic peut arriver avant le rendu qui suit le premier.
  const refEnCours = useRef(false)
  const precisionExigee = motif === 'autre'
  const complet = estMotif(motif) && (!precisionExigee || precision.trim() !== '')
  const marquerEnCours = (valeur: boolean) => {
    refEnCours.current = valeur
    setEnCours(valeur)
  }
  const confirmer = async () => {
    if (refEnCours.current || !estMotif(motif)) return
    marquerEnCours(true)
    if (!(await onConfirmer({ motif, precision }))) marquerEnCours(false)
  }
  const fermer = () => {
    if (!refEnCours.current) onClose()
  }
  return (
    <Modal open onClose={fermer} labelledBy="annulation-releve-titre">
      <ModalHeader id="annulation-releve-titre" icon="ban" title={textes.titre} onClose={fermer} />
      <ModalBody>
        <p style={{ margin: 0, fontSize: 13 }}>
          <b>{textes.objet}</b>
          {/* « … » et la fin de l'IBAN restent sur la même ligne (joint insécable, comme dans la liste). */}
          {` · ${textePourEcran(textes.comptes)}`}
        </p>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
          {textes.resume}
        </p>
        {textes.phrases.map((phrase) => (
          <p key={phrase} className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>
            {phrase}
          </p>
        ))}
        <div style={{ marginTop: 14 }}>
          <FieldRow>
            <Field label="Motif" name="annulation-releve-motif" required full>
              <select value={motif} onChange={(evenement) => setMotif(evenement.target.value)}>
                <option value="">Choisir le motif…</option>
                {Object.entries(MOTIFS_ANNULATION_RELEVE).map(([code, libelle]) => (
                  <option key={code} value={code}>
                    {libelle}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Précision"
              name="annulation-releve-precision"
              required={precisionExigee}
              hint={precisionExigee ? 'Dire quelle erreur.' : 'Facultative.'}
              full
            >
              <input value={precision} maxLength={PRECISION_ANNULATION_MAX} onChange={(evenement) => setPrecision(evenement.target.value)} />
            </Field>
          </FieldRow>
        </div>
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn ghost" onClick={fermer} disabled={enCours}>
          Retour
        </button>
        <button
          type="button"
          className="btn gold"
          style={enCours ? STYLE_INACTIF : undefined}
          onClick={() => void confirmer()}
          disabled={!complet}
          aria-disabled={enCours}
        >
          <Icon name="ban" />
          {textes.titre}
        </button>
      </ModalFooter>
    </Modal>
  )
}
