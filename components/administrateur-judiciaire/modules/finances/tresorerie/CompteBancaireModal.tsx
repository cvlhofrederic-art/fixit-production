'use client'

import { useState } from 'react'
import type { AvertissementCompteRecree, EntreeCompteRecree } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/compte-recree'
import {
  consigneClotureCompte,
  ibanGroupe,
  type CompteAffiche,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type {
  EntreePropositionSoldeOuverture,
  PropositionSoldeOuverture,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/solde-ouverture-propose'
import { CaseModifiable } from '@/components/administrateur-judiciaire/modules/technique/sinistres/ChampsFiche'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import type { SaisieCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { arretesConnus, useArretesRapprochement } from '@/lib/administrateur-judiciaire/db/use-arretes'
import { NATURES_COMPTE_BANCAIRE, type NatureCompteBancaire } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Formulaires du panneau « Comptes bancaires du mandat » (absents de la maquette, sur les composants des formulaires du
 * module : Modal, Field, case à cocher de la fiche sinistre) : « Nouveau compte » et « Modifier » (une seule modale), et
 * la confirmation « Clôturer ». Aucune règle ici : l'écriture (db/comptes-bancaires.ts) contrôle par le domaine, et
 * l'écran signale un refus par un toast, la modale restant ouverte.
 * Décision du 26/11/2026 (PR 799, point 2, choix A) : deux champs facultatifs de plus, « Solde d'ouverture » (montant
 * signé en euros) et « au » (date, jamais après aujourd'hui), transmis tels que saisis ; vides : aucun solde d'ouverture.
 * Réponses du référent métier du 28/11/2026 (PR 848) : le solde vaut à la fin du jour saisi, l'aide du champ « au » le
 * dit (point 2, choix B) ; ce champ garde son libellé « au » et porte le nom accessible « Solde d'ouverture au » (point 7,
 * choix A).
 * Décision du 02/12/2026 (q858b-01, #858 · b1, choix A) : IBAN d'un compte clôturé, un avertissement dit de saisir le solde
 * d'ouverture (compte-recree.ts), tant que l'un de ces deux champs est vide ; il ne bloque pas l'enregistrement.
 * Relecture du 02/12/2026 : il n'est dit que si ce solde serait admis ; « Modifier » lit donc les arrêtés du compte à son
 * ouverture.
 * Décision du 03/12/2026, point #934 · c2 A : montant et date saisis, mais datés avant le dernier jour connu du compte
 * clôturé, un second avertissement dit de remplacer ce solde, à la même place ; il ne bloque pas l'enregistrement.
 * Décision du 03/12/2026, point #934 · c1 B : textes gardés ; l'avertissement est juste sous le champ « IBAN » (il vient
 * de l'IBAN), visible dès l'ouverture de la fenêtre, et non plus sous « Solde d'ouverture » et « au ».
 * Décision du 28/11/2026, #858 · 8, choix A : « Modifier » d'un compte sans solde d'ouverture lisible propose l'ancien
 * solde du premier relevé importé et sa date (solde-ouverture-propose.ts, qui dit quand), dans un bandeau juste sous
 * « Solde d'ouverture » et « au ». Une proposition, pas une saisie : les deux champs restent tels quels ; le bouton
 * « Reprendre ce solde » les remplit, et rien n'est gardé avant « Enregistrer ».
 * Réponses du référent métier du 07/12/2026, #958 · c3 B : sous un arrêté clôturé daté du jour de l'ancien solde ou
 * d'après, le bandeau reste, sans bouton, et dit de déclôturer d'abord cet arrêté.
 */

const NATURES = Object.entries(NATURES_COMPTE_BANCAIRE) as [NatureCompteBancaire, { libelle: string }][]

/** Case de la grille des champs (FieldRow) qui porte « IBAN » et l'avertissement du compte recréé : toute la largeur. */
const STYLE_LIGNE_IBAN = { gridColumn: '1 / -1' } as const
/**
 * Avertissement sous « IBAN » : 14 px de plus que la marge du champ, soit l'écart qui sépare deux lignes de champs (marge
 * du champ et écart de la grille), comme dans la simulation de l'option validée (point #934 · c1 B).
 */
const STYLE_AVERTISSEMENT = { paddingTop: 14 } as const
/** Bouton « Reprendre ce solde » du bandeau de la proposition : sur sa propre ligne, sous le texte. */
const STYLE_BOUTON_PROPOSITION = { display: 'block', marginTop: 8 } as const

/** Nom affiché d'un compte : son libellé, sinon le libellé de sa nature. */
export const nomDuCompte = (compte: Pick<CompteAffiche, 'libelle' | 'nature'>): string =>
  compte.libelle || NATURES_COMPTE_BANCAIRE[compte.nature].libelle

interface ValeursCompte {
  nature: NatureCompteBancaire
  libelle: string
  intitule: string
  iban: string
  bic: string
  etablissement: string
  tenaitFondsTravaux: boolean
  reserveAuFondsTravaux: boolean
  /** Solde d'ouverture en euros, tel que saisi ; vide : aucun. */
  soldeOuverture: string
  /** Date du solde d'ouverture (AAAA-MM-JJ du champ date) ; vide : aucune. */
  soldeOuvertureAu: string
}

/** Solde d'ouverture enregistré, tel que le champ le reprend : euros à deux décimales, sans séparateur de milliers (« -200,50 »). */
const eurosSaisis = (centimes: number): string => (centimes / 100).toFixed(2).replace('.', ',')

const valeursInitiales = (compte: CompteAffiche | null): ValeursCompte => ({
  nature: compte?.nature ?? 'courant',
  libelle: compte?.libelle ?? '',
  intitule: compte?.intitule ?? '',
  iban: compte?.iban ? ibanGroupe(compte.iban) : '',
  bic: compte?.bic ?? '',
  etablissement: compte?.etablissement ?? '',
  tenaitFondsTravaux: compte?.tenaitFondsTravaux ?? false,
  reserveAuFondsTravaux: compte?.reserveAuFondsTravaux ?? false,
  soldeOuverture: compte?.soldeOuverture ? eurosSaisis(compte.soldeOuverture.centimes) : '',
  soldeOuvertureAu: compte?.soldeOuverture?.au ?? '',
})

/** Saisie transmise : seule la marque du fonds propre à la nature choisie est envoyée. */
const saisieDepuis = (valeurs: ValeursCompte): SaisieCompteBancaire => ({
  nature: valeurs.nature,
  libelle: valeurs.libelle,
  intitule: valeurs.intitule,
  iban: valeurs.iban,
  bic: valeurs.bic,
  etablissement: valeurs.etablissement,
  tenaitFondsTravaux: valeurs.nature === 'repris_ancien_gestionnaire' && valeurs.tenaitFondsTravaux,
  reserveAuFondsTravaux: valeurs.nature === 'placement' && valeurs.reserveAuFondsTravaux,
  soldeOuverture: { montant: valeurs.soldeOuverture, au: valeurs.soldeOuvertureAu },
})

export interface CompteBancaireModalProps {
  /** Compte à modifier ; null : nouveau compte. */
  compte: CompteAffiche | null
  /** Avertissement d'un compte clôturé du même IBAN que celui saisi, d'après le solde d'ouverture saisi ; null : aucun. */
  avertirCompteRecree: (saisie: Pick<EntreeCompteRecree, 'compteId' | 'iban' | 'arretes' | 'ouvertureAu'>) => AvertissementCompteRecree | null
  /** Solde d'ouverture proposé depuis le premier relevé importé du compte ; null : aucun (#858 · 8 A). */
  proposerSoldeOuverture: (saisie: Pick<EntreePropositionSoldeOuverture, 'compte' | 'iban' | 'arretes'>) => PropositionSoldeOuverture | null
  onClose: () => void
  /** Enregistre ; renvoie vrai si la modale peut se fermer. Ne rejette jamais (l'écran signale l'échec). */
  onEnregistrer: (saisie: SaisieCompteBancaire) => Promise<boolean>
}

/** « Nouveau compte » et « Modifier ». La modale est remontée pour chaque compte (clé = id) : son état repart du compte. */
export function CompteBancaireModal({ compte, avertirCompteRecree, proposerSoldeOuverture, onClose, onEnregistrer }: Readonly<CompteBancaireModalProps>) {
  const [valeurs, setValeurs] = useState<ValeursCompte>(() => valeursInitiales(compte))
  const [enCours, setEnCours] = useState(false)
  const changer = <K extends keyof ValeursCompte>(cle: K, valeur: ValeursCompte[K]) =>
    setValeurs((precedentes) => ({ ...precedentes, [cle]: valeur }))

  const ouvertureIncomplete = valeurs.soldeOuverture.trim() === '' || valeurs.soldeOuvertureAu === ''
  // Un échec de lecture ne retire que l'avertissement : pas de toast ici, l'enregistrement relit les arrêtés et dit son refus.
  const arretesLus = useArretesRapprochement(compte?.id ?? null, null)
  const arretes = compte ? arretesConnus(arretesLus) : []
  // Montant ou date manquant : dit de saisir le solde d'ouverture ; les deux saisis, mais datés avant le dernier jour connu
  // du compte clôturé : dit de le remplacer (décision du 03/12/2026, point #934 · c2 A).
  const recree = avertirCompteRecree({
    compteId: compte?.id ?? null,
    iban: valeurs.iban,
    arretes,
    ouvertureAu: ouvertureIncomplete ? null : valeurs.soldeOuvertureAu,
  })
  // Solde d'ouverture proposé (décision du 28/11/2026, #858 · 8 A) : repris dans les deux champs au clic, jamais d'office.
  const propose = proposerSoldeOuverture({ compte, iban: valeurs.iban, arretes })
  const reprendre = (proposition: PropositionSoldeOuverture) =>
    setValeurs((precedentes) => ({ ...precedentes, soldeOuverture: eurosSaisis(proposition.centimes), soldeOuvertureAu: proposition.au }))

  const enregistrer = async () => {
    if (enCours) return
    setEnCours(true)
    const ferme = await onEnregistrer(saisieDepuis(valeurs))
    if (!ferme) setEnCours(false)
  }

  return (
    <Modal open onClose={onClose} labelledBy="compte-bancaire-titre">
      <ModalHeader
        id="compte-bancaire-titre"
        icon="bank"
        title={compte ? `Modifier le compte — ${nomDuCompte(compte)}` : 'Nouveau compte bancaire'}
        onClose={onClose}
      />
      <ModalBody>
        <FieldRow>
          <Field label="Nature" name="compte-nature" full>
            <select value={valeurs.nature} onChange={(evenement) => changer('nature', evenement.target.value as NatureCompteBancaire)}>
              {NATURES.map(([cle, nature]) => (
                <option key={cle} value={cle}>
                  {nature.libelle}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Libellé" name="compte-libelle" full>
            <input value={valeurs.libelle} onChange={(evenement) => changer('libelle', evenement.target.value)} />
          </Field>
          <Field
            label="Intitulé exact du compte"
            name="compte-intitule"
            hint="Tel que la banque le porte (nom du bénéficiaire d'un virement). Vide : non renseigné."
            full
          >
            <input
              value={valeurs.intitule}
              autoComplete="off"
              onChange={(evenement) => changer('intitule', evenement.target.value)}
            />
          </Field>
          {/* Champ « IBAN » et, juste dessous, l'avertissement du compte recréé (point #934 · c1 B) : une seule case de la
              grille, sur toute sa largeur, pour qu'une zone vide n'y ajoute aucun écart. */}
          <div style={STYLE_LIGNE_IBAN}>
            <Field label="IBAN" name="compte-iban" hint="Vide : compte sans IBAN propre." full>
              <input
                value={valeurs.iban}
                autoComplete="off"
                spellCheck={false}
                onChange={(evenement) => changer('iban', evenement.target.value)}
              />
            </Field>
            {/* Zone toujours présente : l'avertissement, qui paraît pendant la saisie, est annoncé aux lecteurs d'écran. */}
            <div aria-live="polite">
              {recree && (
                <div style={STYLE_AVERTISSEMENT}>
                  <Alert kind="warn" icon="alert" title={recree.titre}>
                    {recree.conseil}
                  </Alert>
                </div>
              )}
            </div>
          </div>
          <Field label="BIC" name="compte-bic">
            <input value={valeurs.bic} autoComplete="off" onChange={(evenement) => changer('bic', evenement.target.value)} />
          </Field>
          <Field label="Établissement" name="compte-etablissement">
            <input value={valeurs.etablissement} onChange={(evenement) => changer('etablissement', evenement.target.value)} />
          </Field>
          <Field label="Solde d’ouverture" name="compte-solde-ouverture" hint="Vide : le compte part de zéro ; négatif : découvert." suffix="€">
            <input
              value={valeurs.soldeOuverture}
              inputMode="decimal"
              autoComplete="off"
              onChange={(evenement) => changer('soldeOuverture', evenement.target.value)}
            />
          </Field>
          <Field label="au" name="compte-solde-ouverture-au" hint="Solde à la fin de ce jour, ses mouvements compris.">
            <input
              type="date"
              aria-label="Solde d’ouverture au"
              max={AUJOURDHUI_ISO}
              value={valeurs.soldeOuvertureAu}
              onChange={(evenement) => changer('soldeOuvertureAu', evenement.target.value)}
            />
          </Field>
        </FieldRow>
        {/* Hors de la grille des champs, juste sous « Solde d'ouverture » et « au ». Pas de zone annoncée ici : celle de
            l'avertissement du compte recréé reste la seule de la fenêtre (point #934 · c1 B). */}
        {propose && (
          <Alert kind="" icon="info" title={propose.titre}>
            {propose.texte}
            {/* Sans bouton sous un arrêté clôturé qui couvre sa date : le texte dit de le déclôturer d'abord (#958 · c3 B). */}
            {propose.reprenable && (
              <span style={STYLE_BOUTON_PROPOSITION}>
                <button type="button" className="btn ghost sm" onClick={() => reprendre(propose)}>
                  Reprendre ce solde
                </button>
              </span>
            )}
          </Alert>
        )}
        {valeurs.nature === 'repris_ancien_gestionnaire' && (
          <CaseModifiable
            libelle="Tenait le fonds de travaux"
            cochee={valeurs.tenaitFondsTravaux}
            onChange={(cochee) => changer('tenaitFondsTravaux', cochee)}
          />
        )}
        {valeurs.nature === 'placement' && (
          <CaseModifiable
            libelle="Réservé au fonds de travaux"
            cochee={valeurs.reserveAuFondsTravaux}
            onChange={(cochee) => changer('reserveAuFondsTravaux', cochee)}
          />
        )}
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

/**
 * Signes doubles (« : », « ; », « ! », « ? » et les guillemets) collés au mot voisin par une espace insécable (U+00A0) :
 * sur un petit téléphone, aucun ne reste seul en bout de ligne. Réponses du référent métier du 07/12/2026, #959 · c4 (3),
 * proposition validée (à 320 px, le « : » de « sans blocage : » commençait une ligne, et le guillemet ouvrant avant
 * « Clôturé » finissait la ligne d'avant). Pour la consigne de l'avertissement, écrite par le domaine et la vue avec des
 * espaces simples (la même phrase sert au rappel du panneau) ; les textes propres à la confirmation écrivent l'espace
 * insécable eux-mêmes.
 */
const avecSignesColles = (texte: string): string =>
  texte.replaceAll(/ ([:;!?»])/g, '\u00A0$1').replaceAll('« ', '«\u00A0')

export interface ClotureCompteModalProps {
  compte: CompteAffiche
  onClose: () => void
  /** Clôture ; renvoie vrai si la modale peut se fermer. Ne rejette jamais (l'écran signale l'échec). */
  onConfirmer: () => Promise<boolean>
}

/**
 * Confirmation « Clôturer » : le compte reste en base, inactif. Aucune action ne le rouvre depuis l'écran (le tableau
 * n'en propose que pour les comptes actifs) : la confirmation le dit avant le clic.
 * Réponse du référent métier du 28/11/2026 (PR 857, point 5, choix A) : pour un compte au solde non nul, un
 * avertissement donne ce solde, sans bloquer la clôture. Le solde est celui du tableau des comptes
 * (CompteAffiche.soldeCentimes, calculé par comptes-bancaires-vue.ts), affiché de la même façon ; solde inconnu
 * (null : aucune ligne de relevé importée) : pas d'avertissement. Un arrêté en cours sur le compte (point 1, choix A)
 * est refusé avant cette confirmation, dès le clic sur « Clôturer » (ComptesBancairesPanel.tsx), puis encore par
 * l'écriture.
 * Décision du 02/12/2026 (page « Suites du 01/12 », #912 · 6, réponse A du référent métier) : pour un compte repris de
 * l'ancien syndic ou administrateur, l'avertissement rappelle de virer le solde avant de clôturer (consigne du domaine,
 * lue par la vue : consigneClotureCompte), toujours sans blocage ; les autres comptes gardent « Vérifier qu’aucun relevé
 * ne manque ». Relecture du 06/12/2026 : comme le rappel de #912, la consigne de virer ou de régulariser ne vaut que pour
 * un compte repris au solde d'ouverture saisi et lisible ; sans lui, l'avertissement dit que le solde d'ouverture est
 * absent ou illisible et que le solde affiché ne reprend que les relevés importés (réponses du référent métier du
 * 07/12/2026, #959 · c3, choix C).
 * Réponses du référent métier du 07/12/2026, #959 · c4 (2) et (3), propositions validées : apostrophes courbes dans
 * toutes les consignes (domain/comptes-bancaires.ts) ; signes doubles collés au mot voisin (titre de l'avertissement,
 * « sans blocage : », « Clôturé », consigne : avecSignesColles). L'espace des milliers du titre est bien visible depuis
 * la décision du 02/12/2026 (#909 · 5 : U+00A0 de formatEurosCentimes, et non l'espace fine U+202F).
 */
export function ClotureCompteModal({ compte, onClose, onConfirmer }: Readonly<ClotureCompteModalProps>) {
  const [enCours, setEnCours] = useState(false)
  const confirmer = async () => {
    if (enCours) return
    setEnCours(true)
    if (!(await onConfirmer())) setEnCours(false)
  }
  // Solde du tableau des comptes ; null : inconnu (aucune ligne importée), distinct d'un solde nul.
  const solde = compte.soldeCentimes
  const consigne = consigneClotureCompte(compte) ?? 'Vérifier qu’aucun relevé ne manque.'
  return (
    <Modal open onClose={onClose} labelledBy="cloture-compte-titre">
      <ModalHeader id="cloture-compte-titre" icon="archive" title="Clôturer le compte" onClose={onClose} />
      <ModalBody>
        <p style={{ margin: 0, fontSize: 13 }}>
          <b>{nomDuCompte(compte)}</b>
          {compte.iban ? ` · ${ibanGroupe(compte.iban)}` : ''}
        </p>
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>
          Le compte reste dans la liste, marqué {'«\u00A0Clôturé\u00A0»'}. Il ne compte plus dans les contrôles du mandat. Sans retour
          depuis cet écran.
        </p>
        {solde !== null && solde !== 0 && (
          <div style={{ marginTop: 12 }}>
            <Alert kind="warn" icon="alert" title={`Solde du compte non nul\u00A0: ${formatEurosCentimes(solde / 100)}`}>
              {`Avertissement, sans blocage\u00A0: la clôture reste possible. ${avecSignesColles(consigne)}`}
            </Alert>
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="btn gold" onClick={() => void confirmer()} disabled={enCours}>
          <Icon name="archive" />
          Clôturer le compte
        </button>
      </ModalFooter>
    </Modal>
  )
}
