'use client'

import { useState } from 'react'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import type { RattachementAnnulable } from '@/lib/administrateur-judiciaire/db/lots'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'

/**
 * Confirmation « Annuler le rattachement » de l'écran « Lots & copropriétaires » en données réelles (décision du
 * 22/12/2026, point 1043 · Q26, choix A) : dit, avant le clic, ce qui sera retiré (la position ; le compte ou non) et ce
 * qui reste. Aucune règle ici : l'écriture (db/lots.annulerRattachement) relit la base et fait foi. « Retour », et non
 * « Annuler », ferme sans rien faire, comme à l'annulation d'un relevé (AnnulationReleveModal.tsx).
 */

/** Ce que l'annulation ferait de la position et de son compte. */
function phraseDuRetrait(lot: string, { serie, compteCree, compteRetire }: RattachementAnnulable): string {
  if (compteRetire) return `Sa position sur le ${lot} et le compte ${serie}, créé par ce rattachement, seront retirés. Le numéro ${serie} ne sera pas redonné.`
  const motif = compteCree ? 'il sert aussi à un autre lot' : 'il existait avant ce rattachement'
  return `Sa position sur le ${lot} sera retirée. Le compte ${serie} reste\u00A0: ${motif}.`
}

export interface AnnulationRattachementModalProps {
  rattachement: RattachementAnnulable
  /** Numéro du lot. */
  numero: string
  /** Nom de la personne rattachée. */
  nom: string
  onClose: () => void
  /** Annule, puis ferme la fenêtre dans tous les cas (réussite ou refus, dits par un message). */
  onAnnuler: () => Promise<void>
}

export function AnnulationRattachementModal({ rattachement, numero, nom, onClose, onAnnuler }: Readonly<AnnulationRattachementModalProps>) {
  const [enCours, setEnCours] = useState(false)
  const lot = lotDansUnePhrase(numero.trim())
  const annuler = () => {
    setEnCours(true)
    void onAnnuler()
  }
  return (
    <Modal open onClose={onClose} labelledBy="annulation-rattachement-titre">
      <ModalHeader id="annulation-rattachement-titre" icon="ban" title={`Annuler le rattachement du ${lot}`} onClose={onClose} />
      <ModalBody>
        <p style={{ margin: 0, fontSize: 13 }}>
          <b>{nom}</b>
          {`, ${lot}, à compter du ${dateIsoVersFr(rattachement.dateEntree)}.`}
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 13 }}>{phraseDuRetrait(lot, rattachement)}</p>
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>
          {`La personne reste enregistrée\u00A0; le ${lot} n’aura plus de copropriétaire.`}
        </p>
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn ghost" onClick={onClose}>
          Retour
        </button>
        <button type="button" className="btn gold" onClick={annuler} disabled={enCours}>
          <Icon name="ban" />
          Annuler le rattachement
        </button>
      </ModalFooter>
    </Modal>
  )
}
