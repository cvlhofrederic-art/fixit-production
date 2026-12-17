'use client'

import { useEffect, useState } from 'react'
import { centimesDepuisSaisie } from '@/components/administrateur-judiciaire/modules/finances/appels/appels-vue'
import { ApercuReimputations, confirmationAttendue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/ApercuReimputations'
import {
  PiedApercu,
  RefusAffiche,
  STYLE_NOTE,
  STYLE_TEXTE,
  ZoneApercu,
  dateDejaPassee,
  eur,
  libellePoste,
  messageErreur,
  useApercuPuisEcriture,
} from '@/components/administrateur-judiciaire/modules/finances/encaissements/apercu-commun'
import {
  avantApres,
  jourManquant,
  joursDeLaSaisie,
  type CompteAEncaisser,
  type LigneEncaissementVue,
} from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { OuvrirExerciceEncaissementModal } from '@/components/administrateur-judiciaire/modules/finances/encaissements/OuvrirExerciceEncaissementModal'
import { CaseModifiable, RangeeCases } from '@/components/administrateur-judiciaire/modules/technique/sinistres/ChampsFiche'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { DataTable } from '@/components/administrateur-judiciaire/ui/DataTable'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Modal, ModalBody, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import {
  apercuEncaissements,
  ecrireEncaissements,
  lirePostesDuCompte,
  type OptionsEncaissements,
  type ResultatEncaissements,
  type SaisieEncaissement,
} from '@/lib/administrateur-judiciaire/db/encaissements'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { BornesExercice } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import type { JournalEncaissement, ModeEncaissement } from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'
import type { PosteDette } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * « Saisir un encaissement » : paiement d'un copropriétaire sur son compte, avec un aperçu avant l'écriture.
 * - « Voir l'aperçu » rend ce que l'écriture ferait (db/encaissements.apercuEncaissements, qui n'écrit rien) : imputation
 *   proposée, reste à imputer, numéro de pièce, compte 512 et journal (numérotation provisoire, qenc-04 option A ; au
 *   premier paiement d'un compte bancaire, l'aperçu prévient que « Valider » rend ce numéro définitif : enc-05 A, la
 *   confirmation sur la fiche du compte, n'est pas appliqué dans le brouillon), et
 *   les encaissements postérieurs du compte que ce paiement ferait réimputer (paiement saisi en retard : la réimputation
 *   dans l'ordre des dates est toujours demandée ici, puisque l'avant et l'après sont montrés ; enc-22 B).
 * - « Appels désignés par le copropriétaire » : les postes non soldés du compte choisi, à cocher quand le copropriétaire
 *   a dit ce qu'il paie (seul le débiteur désigne) ; « Paiement partiel des appels désignés accepté » quand le paiement ne
 *   les solde pas. L'écran ne décide rien : la couche de données applique la désignation ou l'écarte, et l'aperçu le dit.
 *   Le reliquat sur les appels à venir ne s'impute, lui aussi, qu'à la demande du copropriétaire (le terme profite au
 *   débiteur : domain/imputation-encaissements.ts) : le libellé de la case le dit. Ce n'est pas un avis juridique.
 * - « Date » : celle de l'opération sur le relevé, ou de la remise pour un chèque (décision du 20/11/2026, F111), rappelée
 *   sous le champ.
 * - Un refus de la couche de données s'affiche mot pour mot. Si un jour contrôlé est hors des exercices du syndicat (la
 *   date du paiement ; le jour de la saisie pour un paiement en retard), « Ouvrir l'exercice » est proposé, seulement
 *   après un refus de l'aperçu ou de l'écriture (choix par défaut enc-40 A), pas après un refus de la fenêtre elle-même
 *   (montant illisible).
 * - « Valider » n'écrit que ce qui a été montré : aperçu accepté, champs inchangés depuis, avertissements confirmés.
 *   Le message de succès donne le numéro de pièce rendu par l'écriture, pas celui de l'aperçu.
 * Modes proposés : ceux qu'un encaissement admet (ni espèces, ni « pas de règlement » : encaissements-pieces).
 */

const MODES: readonly ModeEncaissement[] = ['Chèque', 'Virement', 'Prélèvement', 'TIP']
const MONTANT_ILLISIBLE = 'Montant illisible : en euros, au centime près (ex. 1\u00A0250,00).'

export interface ChampsSaisie {
  date: string
  compteId: string
  montant: string
  mode: ModeEncaissement
  numero: string
  banqueEmettrice: string
  libelle: string
  payeur: string
  imputerSurAVenir: boolean
}

const CHAMPS_VIDES: ChampsSaisie = { date: AUJOURDHUI_ISO, compteId: '', montant: '', mode: 'Chèque', numero: '', banqueEmettrice: '', libelle: '', payeur: '', imputerSurAVenir: false }

/** Postes que le copropriétaire a désignés en payant, dans l'ordre où ils sont cochés. */
interface Designation {
  postes: string[]
  partielleAcceptee: boolean
}
const SANS_DESIGNATION: Designation = { postes: [], partielleAcceptee: false }

export interface SaisieEncaissementModalProps {
  open: boolean
  onClose: () => void
  coproprieteId: string
  mandatId: string
  /** Journal du compte qui reçoit les paiements (encaissements-vue.compteQuiRecoit). */
  journal: JournalEncaissement
  /** Ce compte bancaire a déjà reçu un paiement : son numéro 512 et son journal sont figés (sinon ce paiement les fige). */
  journalDejaUtilise: boolean
  comptes: readonly CompteAEncaisser[]
  /** Lots du syndicat (numéro du lot de chaque poste). */
  lots: readonly { id: string; numero: string }[]
  exercices: readonly BornesExercice[]
  /** Lignes du tableau de l'écran (désignation des encaissements réimputés). */
  lignes: readonly LigneEncaissementVue[]
  prerempli?: Partial<ChampsSaisie>
  /** Encaissement écrit : l'écran relit et ferme la fenêtre. */
  onEcrit: () => void
  /** Exercice ouvert : l'écran relit (les exercices changent), la fenêtre reste ouverte. */
  onExerciceOuvert: () => void
}

function ImputationProposee({
  resultat,
  journal,
  journalDejaUtilise,
  lots,
}: Readonly<{ resultat: ResultatEncaissements; journal: JournalEncaissement; journalDejaUtilise: boolean; lots: readonly { id: string; numero: string }[] }>) {
  const libelle = (posteId: string): string => {
    const poste = resultat.postes.find((p) => p.id === posteId)
    return poste ? libellePoste(poste, lots) : 'Poste introuvable'
  }
  const [encaissement] = resultat.encaissements
  const lignes = encaissement.imputation.lignes.map((l) => ({ ...l, poste: resultat.postes.find((p) => p.id === l.posteId) }))
  return (
    <>
      <DataTable<(typeof lignes)[number]>
        fiches="Imputation proposée"
        rowKey="posteId"
        rows={lignes}
        columns={[
          { h: 'Poste', render: (l) => libelle(l.posteId) },
          { h: 'Exigibilité', render: (l) => <span className="mono">{l.poste ? dateIsoVersFr(l.poste.exigibilite) : '—'}</span> },
          { h: 'Montant imputé', render: (l) => <span className="mono">{eur(l.montantCentimes)}</span> },
        ]}
      />
      {encaissement.imputation.designationPartielleRefusee && <Alert kind="warn" title="Désignation partielle refusée : imputation légale à la place" />}
      {encaissement.imputation.designationsIgnorees.length > 0 && (
        <p className="muted" style={STYLE_TEXTE}>{`Appels désignés déjà soldés, laissés de côté : ${encaissement.imputation.designationsIgnorees.map(libelle).join(', ')}`}</p>
      )}
      <p style={STYLE_TEXTE}>{`Reste à imputer : ${eur(encaissement.imputation.resteAImputerCentimes)}`}</p>
      <p style={STYLE_TEXTE}>{`Pièce n° ${resultat.piece.numero}, si rien d’autre ne s’écrit entre-temps.`}</p>
      <p className="muted" style={STYLE_TEXTE}>
        {`Compte 512 et journal (numérotation provisoire) : ${journal.compteEncaissement} · ${journal.code}${
          journalDejaUtilise ? '' : '. Premier paiement reçu sur ce compte bancaire : « Valider » rend ce numéro et ce journal définitifs.'
        }`}
      </p>
    </>
  )
}

export function SaisieEncaissementModal({
  open,
  onClose,
  coproprieteId,
  mandatId,
  journal,
  journalDejaUtilise,
  comptes,
  lots,
  exercices,
  lignes,
  prerempli,
  onEcrit,
  onExerciceOuvert,
}: Readonly<SaisieEncaissementModalProps>) {
  const { push } = useToast()
  const [champs, setChamps] = useState<ChampsSaisie>({ ...CHAMPS_VIDES, ...prerempli })
  const [designation, setDesignation] = useState<Designation>(SANS_DESIGNATION)
  const [postesLus, setPostesLus] = useState<{ compteId: string; postes: PosteDette[] } | null>(null)
  const [exerciceOuvert, setExerciceOuvert] = useState(false)
  const apercu = useApercuPuisEcriture<ResultatEncaissements>(JSON.stringify([champs, designation]))
  const changer = (patch: Partial<ChampsSaisie>) => setChamps((avant) => ({ ...avant, ...patch }))
  const { compteId } = champs
  useEffect(() => {
    if (!compteId) return
    let abandonnee = false
    lirePostesDuCompte(coproprieteId, compteId).then(
      (postes) => {
        if (!abandonnee) setPostesLus({ compteId, postes })
      },
      (erreur: unknown) => {
        if (!abandonnee) push({ kind: 'warn', title: 'Appels du compte illisibles', desc: messageErreur(erreur) })
      },
    )
    return () => {
      abandonnee = true
    }
  }, [coproprieteId, compteId, push])
  const aDesigner = postesLus?.compteId === compteId ? postesLus.postes.filter((p) => p.regleCentimes < p.montantCentimes) : []
  const designer = (posteId: string, designe: boolean) =>
    setDesignation((avant) => ({ ...avant, postes: designe ? [...avant.postes, posteId] : avant.postes.filter((id) => id !== posteId) }))
  const texte = (champ: 'date' | 'montant' | 'numero' | 'banqueEmettrice' | 'libelle' | 'payeur') => ({
    value: champs[champ],
    onChange: (evenement: { target: { value: string } }) => changer({ [champ]: evenement.target.value }),
  })

  /** Ce que la couche de données reçoit ; null : montant illisible. */
  const saisie = (): SaisieEncaissement | null => {
    const montantCentimes = centimesDepuisSaisie(champs.montant)
    if (montantCentimes === null) return null
    return {
      compteId: champs.compteId,
      montantCentimes,
      piece: { mode: champs.mode, numero: champs.numero, banqueEmettrice: champs.banqueEmettrice, libelle: champs.libelle },
      imputerSurAVenir: champs.imputerSurAVenir,
      ...(designation.postes.length > 0 ? { postesDesignes: designation.postes, designationPartielleAcceptee: designation.partielleAcceptee } : {}),
      payeur: champs.payeur.trim() || null,
    }
  }
  const options = (avertissementsConfirmes: boolean): OptionsEncaissements => ({
    date: champs.date,
    mandatId,
    journal,
    aujourdhui: AUJOURDHUI_ISO,
    reimputerDansLOrdreDesDates: true,
    avertissementsConfirmes,
  })
  const voir = () => {
    const aEcrire = saisie()
    if (aEcrire === null) return apercu.refuser(MONTANT_ILLISIBLE)
    return apercu.voir(() => apercuEncaissements(coproprieteId, [aEcrire], options(false)))
  }
  const reimputations = apercu.resultat ? avantApres(apercu.resultat) : []
  const valider = () =>
    apercu.ecrire(async () => {
      const aEcrire = saisie()
      if (aEcrire === null || apercu.resultat === null) return
      const ecrit = await ecrireEncaissements(coproprieteId, [aEcrire], options(apercu.confirme))
      push({ kind: 'success', title: 'Encaissement enregistré', desc: `Pièce n° ${ecrit.piece.numero}` })
      onEcrit()
    })

  // « Ouvrir l'exercice » : seulement après un refus de la couche de données (enc-40 A), pour un jour hors des exercices ;
  // une date à venir reste refusée quel que soit l'exercice (la date est à corriger), rien n'est alors proposé.
  const dernierEncaissementLe = comptes.find((c) => c.compteId === champs.compteId)?.dernierEncaissementLe ?? null
  const jour =
    apercu.refusDesDonnees && dateDejaPassee(champs.date) ? jourManquant(joursDeLaSaisie(champs.date, { aujourdhui: AUJOURDHUI_ISO, dernierEncaissementLe, reimputer: true }), exercices) : null

  return (
    <Modal open={open} onClose={onClose} labelledBy="encaissements-saisie-titre">
      <ModalHeader id="encaissements-saisie-titre" icon="download" title="Saisir un encaissement" onClose={onClose} />
      <ModalBody>
        {/* « Date » et « Compte copropriétaire » sur toute la largeur (comme la fenêtre « Nouvel appel de fonds ») : à 375 px, la liste du compte, sur une demi-largeur, coupait le nom du copropriétaire. */}
        <FieldRow>
          <Field label="Date" name="encaissement-date" hint="Date de l’opération sur le relevé ; pour un chèque, date de la remise" full>
            <input type="date" {...texte('date')} />
          </Field>
          <Field label="Compte copropriétaire" name="encaissement-compte" full>
            <select
              value={champs.compteId}
              onChange={(evenement) => {
                changer({ compteId: evenement.target.value })
                setDesignation(SANS_DESIGNATION)
              }}
            >
              <option value="">Choisir un compte</option>
              {comptes.map((c) => (
                <option key={c.compteId} value={c.compteId} disabled={c.motifRefus !== null}>
                  {`${c.serie} · ${c.libelle}${c.motifRefus === null ? '' : ` — ${c.motifRefus}`}`}
                </option>
              ))}
            </select>
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label="Montant" name="encaissement-montant" suffix="€">
            <input type="text" inputMode="decimal" {...texte('montant')} />
          </Field>
          <Field label="Mode" name="encaissement-mode">
            <select value={champs.mode} onChange={(evenement) => changer({ mode: evenement.target.value as ModeEncaissement })}>
              {MODES.map((mode) => (
                <option key={mode}>{mode}</option>
              ))}
            </select>
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label="N°" name="encaissement-numero" hint="Numéro du chèque, ou référence du paiement">
            <input type="text" {...texte('numero')} />
          </Field>
          <Field label="Banque émettrice" name="encaissement-banque">
            <input type="text" {...texte('banqueEmettrice')} />
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label="Libellé" name="encaissement-libelle">
            <input type="text" {...texte('libelle')} />
          </Field>
          <Field label="Payeur" name="encaissement-payeur" hint="S’il n’est pas le copropriétaire">
            <input type="text" {...texte('payeur')} />
          </Field>
        </FieldRow>
        <RangeeCases>
          <CaseModifiable libelle="Reliquat sur les appels à venir, à la demande du copropriétaire" cochee={champs.imputerSurAVenir} onChange={(imputerSurAVenir) => changer({ imputerSurAVenir })} />
        </RangeeCases>
        {aDesigner.length > 0 && (
          <div role="group" aria-label="Appels désignés par le copropriétaire">
            <p className="muted" style={STYLE_NOTE}>
              Appels désignés par le copropriétaire
            </p>
            <RangeeCases>
              {aDesigner.map((p) => (
                <CaseModifiable key={p.id} libelle={`${libellePoste(p, lots)} · ${dateIsoVersFr(p.exigibilite)}`} cochee={designation.postes.includes(p.id)} onChange={(designe) => designer(p.id, designe)} />
              ))}
            </RangeeCases>
            {designation.postes.length > 0 && (
              <RangeeCases>
                <CaseModifiable
                  libelle="Paiement partiel des appels désignés accepté"
                  cochee={designation.partielleAcceptee}
                  onChange={(partielleAcceptee) => setDesignation((avant) => ({ ...avant, partielleAcceptee }))}
                />
              </RangeeCases>
            )}
          </div>
        )}
        {/* Zone toujours présente : le refus ou l'aperçu, qui paraît après « Voir l'aperçu », est annoncé aux lecteurs d'écran. */}
        <ZoneApercu>
          <RefusAffiche titre="Encaissement refusé" refus={apercu.refus} onOuvrirExercice={jour ? () => setExerciceOuvert(true) : null} />
          {apercu.resultat && (
            <>
              <ImputationProposee resultat={apercu.resultat} journal={journal} journalDejaUtilise={journalDejaUtilise} lots={lots} />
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
      </ModalBody>
      <PiedApercu
        onClose={onClose}
        onVoir={() => void voir()}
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
