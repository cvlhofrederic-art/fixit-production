'use client'

import { useEffect, useRef, useState } from 'react'
import { ApercuReimputations, confirmationAttendue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/ApercuReimputations'
import { PiedApercu, RefusAffiche, STYLE_NOTE, STYLE_TEXTE, ZoneApercu, resumeEncaissement, useApercuPuisEcriture } from '@/components/administrateur-judiciaire/modules/finances/encaissements/apercu-commun'
import { avantApres, jourManquant, joursDeLAnnulationPourErreur, type LigneEncaissementVue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { OuvrirExerciceEncaissementModal } from '@/components/administrateur-judiciaire/modules/finances/encaissements/OuvrirExerciceEncaissementModal'
import type { ChampsSaisie } from '@/components/administrateur-judiciaire/modules/finances/encaissements/SaisieEncaissementModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import {
  MOTIFS_ERREUR_DE_SAISIE,
  annulerPieceEncaissementsPourErreur,
  apercuAnnulationPourErreur,
  type ResultatAnnulationPourErreur,
  type SaisieAnnulationPourErreur,
} from '@/lib/administrateur-judiciaire/db/encaissements'
import type { EncaissementCoproprietaireEnregistre } from '@/lib/administrateur-judiciaire/db/schema'
import type { BornesExercice } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import type { ModeEncaissement, MotifErreurDeSaisie } from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * « Annulation d'encaissement pour erreur de saisie » (titre arrêté : enc-35 A) : la pièce d'encaissement saisie par
 * erreur est contre-passée ENTIÈRE par une écriture contraire datée du jour (db/encaissements.
 * annulerPieceEncaissementsPourErreur). Motifs : ceux de la couche de données, rien d'autre (enc-23) ; l'explication fait
 * la note de correction. Aperçu avant l'écriture (pièce d'annulation, correction, encaissements postérieurs réimputés
 * avec leurs avertissements à confirmer). Un refus s'affiche mot pour mot ; si le jour de la saisie est hors des
 * exercices du syndicat, « Ouvrir l'exercice » est proposé. Après l'écriture d'une erreur de montant ou de compte,
 * « Ressaisir » rouvre la saisie préremplie avec l'encaissement annulé ; rien pour un paiement saisi deux fois.
 * Après l'écriture, le pied de l'aperçu (« Valider » compris) laisse la place à « Fermer » : le focus y est porté, pour
 * ne pas tomber sur la page derrière (ui/Modal.tsx, réponses du 07/12/2026).
 */

const LIBELLES_MOTIF: Record<MotifErreurDeSaisie, string> = {
  montant: 'Montant erroné',
  compte: 'Mauvais compte copropriétaire',
  doublon: 'Paiement saisi deux fois',
}

/** Montant en centimes tel qu'il se saisit (« 270,00 »). */
const montantSaisi = (centimes: number): string => `${Math.trunc(centimes / 100)},${String(centimes % 100).padStart(2, '0')}`

export interface AnnulationErreurModalProps {
  open: boolean
  onClose: () => void
  coproprieteId: string
  mandatId: string
  ligne: LigneEncaissementVue
  /** Pièce d'encaissement à annuler, entière. */
  pieceId: string
  /** L'encaissement de la ligne, tel qu'il est écrit (ce que « Ressaisir » reprend). */
  encaissement: EncaissementCoproprietaireEnregistre
  exercices: readonly BornesExercice[]
  /** Lots du syndicat (numéro du lot de chaque poste réimputé). */
  lots: readonly { id: string; numero: string }[]
  /** Lignes du tableau de l'écran (désignation des encaissements réimputés). */
  lignes: readonly LigneEncaissementVue[]
  /** Annulation écrite : l'écran relit ; la fenêtre reste ouverte sur le résultat. */
  onEcrit: () => void
  onRessaisir: (prerempli: Partial<ChampsSaisie>) => void
  onExerciceOuvert: () => void
}

export function AnnulationErreurModal({
  open,
  onClose,
  coproprieteId,
  mandatId,
  ligne,
  pieceId,
  encaissement,
  exercices,
  lots,
  lignes,
  onEcrit,
  onRessaisir,
  onExerciceOuvert,
}: Readonly<AnnulationErreurModalProps>) {
  const { push } = useToast()
  const [champs, setChamps] = useState<{ motif: MotifErreurDeSaisie; explication: string }>({ motif: 'montant', explication: '' })
  const [exerciceOuvert, setExerciceOuvert] = useState(false)
  const [ecrit, setEcrit] = useState<ResultatAnnulationPourErreur | null>(null)
  const refFermer = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (ecrit) refFermer.current?.focus()
  }, [ecrit])
  const apercu = useApercuPuisEcriture<ResultatAnnulationPourErreur>(JSON.stringify(champs))
  const saisie = (avertissementsConfirmes: boolean): SaisieAnnulationPourErreur => ({ ...champs, mandatId, aujourdhui: AUJOURDHUI_ISO, avertissementsConfirmes })
  const reimputations = apercu.resultat ? avantApres(apercu.resultat) : []
  const valider = () =>
    apercu.ecrire(async () => {
      if (apercu.resultat === null) return
      const resultat = await annulerPieceEncaissementsPourErreur(coproprieteId, pieceId, saisie(apercu.confirme))
      push({ kind: 'success', title: 'Annulation enregistrée', desc: `Pièce n° ${resultat.annulation.numero}` })
      setEcrit(resultat)
      onEcrit()
    })
  const jour = apercu.refus === null ? null : jourManquant(joursDeLAnnulationPourErreur(AUJOURDHUI_ISO), exercices)
  const ressaisir = () =>
    onRessaisir({
      date: encaissement.date,
      compteId: encaissement.compteId,
      montant: montantSaisi(encaissement.montantCentimes),
      mode: encaissement.piece.mode as ModeEncaissement,
      numero: encaissement.piece.numero ?? '',
      banqueEmettrice: encaissement.piece.banqueEmettrice ?? '',
      libelle: encaissement.piece.libelle ?? '',
    })

  return (
    <Modal open={open} onClose={onClose} labelledBy="encaissements-erreur-titre">
      <ModalHeader id="encaissements-erreur-titre" icon="x-circle" title="Annulation d’encaissement pour erreur de saisie" onClose={onClose} />
      <ModalBody>
        <p className="muted" style={STYLE_NOTE}>
          {resumeEncaissement(ligne)}
        </p>
        {ecrit ? (
          <Alert kind="sage" icon="check" title="Annulation enregistrée">
            {`Pièce n° ${ecrit.piece.numero} annulée par la pièce n° ${ecrit.annulation.numero}.`}
          </Alert>
        ) : (
          <>
            <Field label="Motif" name="erreur-motif">
              <select value={champs.motif} onChange={(evenement) => setChamps((avant) => ({ ...avant, motif: evenement.target.value as MotifErreurDeSaisie }))}>
                {MOTIFS_ERREUR_DE_SAISIE.map((motif) => (
                  <option key={motif} value={motif}>
                    {LIBELLES_MOTIF[motif]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Explication" name="erreur-explication" hint="Ce qui est faux : elle fait la note de correction.">
              <textarea rows={3} value={champs.explication} onChange={(evenement) => setChamps((avant) => ({ ...avant, explication: evenement.target.value }))} />
            </Field>
            {/* Zone toujours présente tant que rien n'est écrit : le refus ou l'aperçu est annoncé aux lecteurs d'écran. */}
            <ZoneApercu>
              <RefusAffiche titre="Annulation refusée" refus={apercu.refus} onOuvrirExercice={jour ? () => setExerciceOuvert(true) : null} />
              {apercu.resultat && (
                <>
                  <p style={STYLE_TEXTE}>{`Pièce d’annulation n° ${apercu.resultat.annulation.numero}, si rien d’autre ne s’écrit entre-temps.`}</p>
                  {apercu.resultat.encaissements.length > 1 && (
                    <p style={STYLE_TEXTE}>{`La pièce n° ${apercu.resultat.piece.numero} porte ${apercu.resultat.encaissements.length} encaissements : tous sont annulés.`}</p>
                  )}
                  {apercu.resultat.correction && (
                    <p style={STYLE_TEXTE}>{`Pièce de correction n° ${apercu.resultat.correction.numero} : elle contre-passe les reclassements des encaissements de la pièce.`}</p>
                  )}
                  <ApercuReimputations
                    lignes={reimputations}
                    postes={apercu.resultat.postes}
                    lots={lots}
                    encaissements={lignes}
                    confirme={apercu.confirme}
                    onConfirme={apercu.setConfirme}
                  />
                </>
              )}
            </ZoneApercu>
          </>
        )}
      </ModalBody>
      {ecrit ? (
        <ModalFooter>
          <button type="button" className="btn ghost" ref={refFermer} onClick={onClose}>
            Fermer
          </button>
          {champs.motif !== 'doublon' && (
            <button type="button" className="btn gold" onClick={ressaisir}>
              <Icon name="download" />
              Ressaisir
            </button>
          )}
        </ModalFooter>
      ) : (
        <PiedApercu
          onClose={onClose}
          onVoir={() => void apercu.voir(() => apercuAnnulationPourErreur(coproprieteId, pieceId, saisie(false)))}
          onValider={() => void valider()}
          validable={apercu.resultat !== null && !confirmationAttendue(reimputations, apercu.confirme)}
          occupe={apercu.occupe}
          refVoir={apercu.refVoir}
        />
      )}
      {exerciceOuvert && jour && (
        <OuvrirExerciceEncaissementModal
          open
          onClose={() => setExerciceOuvert(false)}
          coproprieteId={coproprieteId}
          jour={jour}
          exercices={exercices}
          onOuvert={() => {
            setExerciceOuvert(false)
            apercu.oublier()
            onExerciceOuvert()
          }}
        />
      )}
    </Modal>
  )
}
