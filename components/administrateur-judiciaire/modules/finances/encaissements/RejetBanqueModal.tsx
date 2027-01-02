'use client'

import { useState } from 'react'
import { ApercuReimputations, confirmationAttendue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/ApercuReimputations'
import {
  PiedApercu,
  RefusAffiche,
  STYLE_NOTE,
  STYLE_TEXTE,
  ZoneApercu,
  dateDejaPassee,
  libelleEncaissement,
  resumeEncaissement,
  useApercuPuisEcriture,
} from '@/components/administrateur-judiciaire/modules/finances/encaissements/apercu-commun'
import { avantApres, jourManquant, joursDuRejet, type LigneEncaissementVue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { OuvrirExerciceEncaissementModal } from '@/components/administrateur-judiciaire/modules/finances/encaissements/OuvrirExerciceEncaissementModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Modal, ModalBody, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import {
  annulerEncaissementEcrit,
  apercuRejetDeLaBanque,
  type DonneesEncaissementsLues,
  type ResultatAnnulationEncaissement,
  type SaisieAnnulationEncaissementEcrit,
} from '@/lib/administrateur-judiciaire/db/encaissements'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * « Rejet de la banque » : la banque a débité le compte (chèque impayé, virement retourné), l'encaissement est annulé par
 * une écriture contraire. Aperçu avant l'écriture (db/encaissements.apercuRejetDeLaBanque, qui n'écrit rien) : numéro de
 * la pièce d'annulation, pièce de correction s'il y en a une, encaissements suivants du compte réimputés d'office (avant
 * et après, avertissements à confirmer), et ceux qui ne peuvent pas l'être (le rejet s'écrit quand même : le relevé porte
 * ce débit). Un refus s'affiche mot pour mot ; si la date du débit ou le jour de la saisie sont hors des exercices du
 * syndicat (choix par défaut enc-43 B pour le débit), « Ouvrir l'exercice » est proposé.
 */

export interface RejetBanqueModalProps {
  open: boolean
  onClose: () => void
  coproprieteId: string
  mandatId: string
  ligne: LigneEncaissementVue
  donnees: DonneesEncaissementsLues
  /** Lignes du tableau de l'écran (désignation des encaissements suivants). */
  lignes: readonly LigneEncaissementVue[]
  onEcrit: () => void
  onExerciceOuvert: () => void
}

function ApercuDuRejet({ resultat, lignes }: Readonly<{ resultat: ResultatAnnulationEncaissement; lignes: readonly LigneEncaissementVue[] }>) {
  const { suivantsNonReimputes: nonReimputes } = resultat
  return (
    <>
      <p style={STYLE_TEXTE}>{`Pièce d’annulation n° ${resultat.piece.numero}, si rien d’autre ne s’écrit entre-temps.`}</p>
      {resultat.correction && <p style={STYLE_TEXTE}>{`Pièce de correction n° ${resultat.correction.numero} : elle contre-passe les reclassements de cet encaissement.`}</p>}
      {nonReimputes && (
        <Alert kind="warn" title="Encaissements suivants non réimputés">
          {`${nonReimputes.motif} Le rejet s’écrit quand même ; ces encaissements gardent leur imputation : ${nonReimputes.encaissementIds.map((id) => libelleEncaissement(lignes, id)).join(' ; ')}.`}
        </Alert>
      )}
    </>
  )
}

export function RejetBanqueModal({ open, onClose, coproprieteId, mandatId, ligne, donnees, lignes, onEcrit, onExerciceOuvert }: Readonly<RejetBanqueModalProps>) {
  const { push } = useToast()
  const [champs, setChamps] = useState({ date: AUJOURDHUI_ISO, motif: '', piece: '' })
  const [exerciceOuvert, setExerciceOuvert] = useState(false)
  const apercu = useApercuPuisEcriture<ResultatAnnulationEncaissement>(JSON.stringify(champs))
  const champ = (nom: keyof typeof champs) => ({
    value: champs[nom],
    onChange: (evenement: { target: { value: string } }) => setChamps((avant) => ({ ...avant, [nom]: evenement.target.value })),
  })
  const saisie = (avertissementsConfirmes: boolean): SaisieAnnulationEncaissementEcrit => ({ ...champs, mandatId, aujourdhui: AUJOURDHUI_ISO, avertissementsConfirmes })
  const reimputations = apercu.resultat ? avantApres(apercu.resultat) : []
  const valider = () =>
    apercu.ecrire(async () => {
      if (apercu.resultat === null) return
      const ecrit = await annulerEncaissementEcrit(coproprieteId, ligne.id, saisie(apercu.confirme))
      push({ kind: 'success', title: 'Rejet de la banque enregistré', desc: `Pièce n° ${ecrit.piece.numero}` })
      onEcrit()
    })
  // Un débit à venir reste refusé quel que soit l'exercice : rien n'est alors proposé.
  const jour =
    apercu.refus !== null && dateDejaPassee(champs.date) ? jourManquant([{ date: champs.date, jour: 'debit' }, ...joursDuRejet(donnees, ligne.id, AUJOURDHUI_ISO)], donnees.exercices) : null

  return (
    <Modal open={open} onClose={onClose} labelledBy="encaissements-rejet-titre">
      <ModalHeader id="encaissements-rejet-titre" icon="refresh" title="Rejet de la banque" onClose={onClose} />
      <ModalBody>
        <p className="muted" style={STYLE_NOTE}>
          {resumeEncaissement(ligne)}
        </p>
        <FieldRow>
          <Field label="Date du débit de la banque" name="rejet-date">
            <input type="date" {...champ('date')} />
          </Field>
          <Field label="Motif" name="rejet-motif">
            <input type="text" placeholder="Chèque impayé" {...champ('motif')} />
          </Field>
        </FieldRow>
        <Field label="Référence de l’avis de la banque" name="rejet-reference">
          <input type="text" {...champ('piece')} />
        </Field>
        {/* Zone toujours présente : le refus ou l'aperçu, qui paraît après « Voir l'aperçu », est annoncé aux lecteurs d'écran. */}
        <ZoneApercu>
          {/* « Annulation refusée » : le mot des refus de la couche de données pour le rejet (l'encaissement est annulé par une écriture contraire). */}
          <RefusAffiche titre="Annulation refusée" refus={apercu.refus} onOuvrirExercice={jour ? () => setExerciceOuvert(true) : null} />
          {apercu.resultat && (
            <>
              <ApercuDuRejet resultat={apercu.resultat} lignes={lignes} />
              <ApercuReimputations
                lignes={reimputations}
                postes={apercu.resultat.postes}
                lots={donnees.lots}
                encaissements={lignes}
                confirme={apercu.confirme}
                onConfirme={apercu.setConfirme}
              />
            </>
          )}
        </ZoneApercu>
      </ModalBody>
      <PiedApercu
        onClose={onClose}
        onVoir={() => void apercu.voir(() => apercuRejetDeLaBanque(coproprieteId, ligne.id, saisie(false)))}
        onValider={() => void valider()}
        validable={apercu.resultat !== null && !confirmationAttendue(reimputations, apercu.confirme)}
        occupe={apercu.occupe}
        refVoir={apercu.refVoir}
      />
      {exerciceOuvert && jour && (
        <OuvrirExerciceEncaissementModal
          open
          onClose={() => setExerciceOuvert(false)}
          coproprieteId={coproprieteId}
          jour={jour}
          exercices={donnees.exercices}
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
