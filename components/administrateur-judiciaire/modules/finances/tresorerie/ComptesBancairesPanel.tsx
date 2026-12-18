'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BandeauObligationFonds } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/BandeauObligationFonds'
import {
  ClotureCompteModal,
  CompteBancaireModal,
  nomDuCompte,
  type CompteBancaireModalProps,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/CompteBancaireModal'
import { textePourEcran } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { eurosArrete } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import { libelleCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/ChoixCompteBancaire'
import { avertissementCompteRecree } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/compte-recree'
import {
  ibanGroupe,
  vueComptesBancaires,
  type CompteAffiche,
  type EcritureSolde,
  type VueComptesBancaires,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { propositionSoldeOuverture } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/solde-ouverture-propose'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import {
  cloturerCompteBancaire,
  enregistrerCompteBancaire,
  enregistrerModeComptesCabinet,
  enregistrerModeComptesMandat,
  type SaisieCompteBancaire,
} from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { controlerClotureCompteBancaire } from '@/lib/administrateur-judiciaire/db/rapprochements'
import type { ComptesBancairesLus } from '@/lib/administrateur-judiciaire/db/use-comptes-bancaires'
import { useImmeubleFondsTravaux, type ImmeubleFondsTravauxLu } from '@/lib/administrateur-judiciaire/db/use-immeuble-fonds-travaux'
import type { CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import {
  MODES_TENUE_COMPTES,
  NATURES_COMPTE_BANCAIRE,
  type ModeTenueComptes,
} from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { saisieObligationDepuisImmeuble } from '@/lib/administrateur-judiciaire/domain/fonds-travaux'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import type { ImportGarde } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { refusDeclotureUnParUn } from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Panneau « Comptes bancaires du mandat » de l'écran « Banque et recouvrement » (maquette du 27/10/2026, sans son
 * sélecteur d'exemples) : réglage du cabinet et choix du mandat (D-BANQUE), mode appliqué et son origine, comptes de la
 * copropriété choisie, contrôles et informations du domaine (comptes-bancaires-vue.ts). Comptes, réglage et choix s'enregistrent
 * dans la base locale (db/comptes-bancaires.ts), comme le reste de l'écran, en démonstration aussi. Chaque écriture est
 * confirmée ou refusée par un toast. Les comptes sont lus par l'écran (useComptesBancaires), qui les partage avec l'import
 * du relevé et le rapprochement ; le solde de chaque compte est celui de son sous-compte 512 (lignes de relevé importées
 * sur ce compte), avec son solde d'ouverture quand il est saisi (décision du 26/11/2026, PR 799, point 2, choix A :
 * champs « Solde d'ouverture » et « au » des formulaires ; lignes datées avant ce solde signalées, hors du solde).
 * Réponses du référent métier du 28/11/2026 (PR 848) : solde d'ouverture de fin de journée (point 2, choix B), les lignes
 * datées de son jour ou d'avant sont signalées, hors du solde (point 3, choix A) ; sous le solde du tableau, une ligne
 * grise « dont ouverture … au … » pour un compte au solde d'ouverture (point 7, choix A) ; un solde d'ouverture écrit
 * hors de l'écran sans date ou mal formé est signalé par un bandeau, comme les arrêtés illisibles (point 8, choix A).
 * Décisions du 02/12/2026 : les deux refus du solde d'ouverture qui disent comment déclôturer plusieurs arrêtés restent
 * affichés jusqu'au clic sur « × » (q858b-02, #848 · b2, choix A) ; formulaires, IBAN d'un compte clôturé : avertissement
 * du solde d'ouverture à saisir (q858b-01, #858 · b1, choix A ; compte-recree.ts).
 * Relecture du 02/12/2026 : un seul de ces refus est affiché à la fois ; il nomme le compte, et il est fermé quand on quitte
 * l'écran ou quand on change de copropriété. Décision du 03/12/2026, point #934 · c3 A : il est aussi fermé au clic suivant
 * sur « Enregistrer », dans la fenêtre d'un compte.
 * Décision du 28/11/2026, #858 · 8, choix A : « Modifier » propose le solde d'ouverture depuis l'ancien solde du premier
 * relevé importé du compte (solde-ouverture-propose.ts) ; le panneau reçoit pour cela les relevés importés de l'écran.
 */

const MODES = Object.entries(MODES_TENUE_COMPTES) as [ModeTenueComptes, (typeof MODES_TENUE_COMPTES)[ModeTenueComptes]][]

/** Formulaire ouvert : aucun, nouveau compte, modification ou clôture d'un compte. */
type Edition = null | { type: 'nouveau' } | { type: 'modifier'; compte: CompteAffiche } | { type: 'cloturer'; compte: CompteAffiche }

const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))

/** Indication sous « Ce mandat » : aucun mandat enregistré, ou pratique du cabinet pour un administrateur provisoire (J37). */
function indicationMandat(aUnMandat: boolean, pratique: ModeTenueComptes | null): string | undefined {
  if (!aUnMandat) return 'Aucun mandat enregistré pour cette copropriété.'
  if (!pratique) return undefined
  return `Pratique du cabinet pour un administrateur provisoire : ${MODES_TENUE_COMPTES[pratique].libelle}. Proposée, jamais imposée.`
}

const STYLE_SECONDAIRE = { display: 'block', fontSize: 11.5 } as const
/** IBAN jamais renvoyé à la ligne : il se relit chiffre à chiffre (sur téléphone, la fiche le coupe entre ses groupes de chiffres : règle de aj-correctifs.css). */
const STYLE_IBAN = { whiteSpace: 'nowrap' } as const

/**
 * Tableau des comptes, repris de la maquette (Nature, IBAN, Solde ; styles de la table dans aj-correctifs.css), complété du libellé, du BIC
 * et de l'établissement, des pastilles (fonds de travaux, clôture) et des actions. Dans un cadre .tbl-wrap : sur
 * ordinateur, largeur minimale de 640 px (classe vfx-comptes, aj-correctifs.css) ; sous 769 px, une fiche par compte (classe
 * vfx-fiches, étiquette de chaque valeur dans data-label, rôles ARIA de tableau conservés), sans défilement de côté ;
 * Modifier et Clôturer restent dans la cellule « Actions ». Chaque valeur est dans un seul bloc (vfx-fiche-valeur) :
 * la cellule de la fiche est une ligne flex, qui rangerait sinon le texte, le libellé et les pastilles côte à côte.
 */
function TableauComptes({ comptes, ouvrir }: Readonly<{ comptes: readonly CompteAffiche[]; ouvrir: (edition: Edition) => void }>) {
  return (
    <div className="tbl-wrap" style={{ marginBottom: 12 }}>
      <table className="vfx-comptes vfx-fiches" aria-label="Comptes bancaires du mandat" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" style={{ textAlign: 'left' }}>
              Nature
            </th>
            <th role="columnheader" style={{ textAlign: 'left' }}>
              IBAN
            </th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Solde
            </th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {comptes.map((compte) => (
            <tr key={compte.id} role="row">
              <td role="cell" data-label="Nature">
                <div className="vfx-fiche-valeur">
                  {NATURES_COMPTE_BANCAIRE[compte.nature].libelle}
                  {compte.libelle && (
                    <span className="muted" style={STYLE_SECONDAIRE}>
                      {compte.libelle}
                    </span>
                  )}
                  {compte.intitule && (
                    <span className="muted" style={STYLE_SECONDAIRE}>
                      {`Intitulé : ${compte.intitule}`}
                    </span>
                  )}
                  {(compte.tientLeFonds || !compte.actif) && (
                    <span className="vfx-fiche-pastilles" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {compte.tientLeFonds && (
                        <Pill kind="sage" noDot>
                          Tient le fonds de travaux
                        </Pill>
                      )}
                      {!compte.actif && (
                        <Pill kind="navy" noDot>
                          Clôturé
                        </Pill>
                      )}
                    </span>
                  )}
                </div>
              </td>
              <td role="cell" data-label="IBAN">
                <div className="vfx-fiche-valeur vfx-fiche-iban">
                  <span className="mono" style={STYLE_IBAN}>
                    {compte.iban ? ibanGroupe(compte.iban) : '—'}
                  </span>
                  {(compte.bic || compte.etablissement) && (
                    <span className="muted" style={STYLE_SECONDAIRE}>
                      {[compte.bic, compte.etablissement].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
              </td>
              {/* Sous le solde, la part du solde d'ouverture du compte, quand il en a un (PR 848, point 7 ; voir l'en-tête). */}
              <td role="cell" data-label="Solde" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                <div className="vfx-fiche-valeur">
                  <span className="mono">{compte.soldeCentimes === null ? '—' : formatEurosCentimes(compte.soldeCentimes / 100)}</span>
                  {compte.soldeOuverture && (
                    <span className="muted" style={STYLE_SECONDAIRE}>
                      {/* Séparateur des milliers visible dans la police du texte, comme les montants des arrêtés (rb-c02 A). */}
                      {`dont ouverture ${eurosArrete(compte.soldeOuverture.centimes)} au ${dateIsoVersFr(compte.soldeOuverture.au)}`}
                    </span>
                  )}
                </div>
              </td>
              <td role="cell" data-label="Actions">
                {compte.actif && (
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn ghost sm"
                      aria-label={`Modifier ${nomDuCompte(compte)}`}
                      onClick={() => ouvrir({ type: 'modifier', compte })}
                    >
                      <Icon name="pencil" />
                      Modifier
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm"
                      aria-label={`Clôturer ${nomDuCompte(compte)}`}
                      onClick={() => ouvrir({ type: 'cloturer', compte })}
                    >
                      <Icon name="archive" />
                      Clôturer
                    </button>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Alertes du panneau : celles du domaine (AlertesComptes) et, sauf données de l'immeuble illisibles (l'écran le signale
 * à part), le bandeau de l'obligation du fonds de travaux, qui ouvre la saisie de ces données (décision du 30/11/2026,
 * point 6 de la PR 758 : BandeauObligationFonds).
 */
interface AlertesComptesProps {
  vue: VueComptesBancaires
  copro: CoproprieteVue
  immeuble: ImmeubleFondsTravauxLu
}

/**
 * Avertissement d'un compte dont des lignes de relevé sont datées du jour de son solde d'ouverture ou d'avant (décision
 * du 26/11/2026, PR 799, point 2 ; réponses du référent métier du 28/11/2026, PR 848, points 2 et 3 : solde de fin de
 * journée, « Garder ainsi ») : elles restent dans « Lignes de relevé », mais n'entrent pas dans le solde du compte.
 * Compte clôturé (réponse du référent métier du 01/12/2026, PR 848, page de validation, point 7, choix B) : sa ligne n'a
 * pas de bouton « Modifier » et son solde d'ouverture ne se modifie plus ; la seconde phrase, toujours sous la condition
 * « Si ce n'est pas le cas », renvoie donc à la base locale au lieu de conseiller de corriger.
 */
function AlerteLignesAvantOuverture({ compte, au }: Readonly<{ compte: CompteAffiche; au: string }>) {
  const plusieurs = compte.lignesAvantOuverture > 1
  const lignes = plusieurs ? `${compte.lignesAvantOuverture} lignes de relevé datées` : '1 ligne de relevé datée'
  return (
    <Alert kind="warn" icon="alert" title={`${nomDuCompte(compte)} : ${lignes} au plus tard du ${dateIsoVersFr(au)}, date du solde d’ouverture.`}>
      {plusieurs
        ? 'Tenues pour déjà comprises dans ce solde, elles n’entrent pas dans le solde du compte.'
        : 'Tenue pour déjà comprise dans ce solde, elle n’entre pas dans le solde du compte.'}
      {compte.actif
        ? ' Si ce n’est pas le cas, corriger la date ou le montant du solde d’ouverture.'
        : ' Si ce n’est pas le cas : compte clôturé, solde d’ouverture à reprendre dans la base locale.'}
    </Alert>
  )
}

/**
 * Conseil du bandeau des soldes d'ouverture illisibles. « Modifier » n'existe que sur la ligne d'un compte actif
 * (TableauComptes), et le solde d'ouverture d'un compte clôturé ne se modifie plus (domain/solde-ouverture-compte.ts) :
 * pour un compte clôturé, seule la base locale permet de corriger (retour de relecture du 28/11/2026, texte validé le
 * 01/12/2026, page de validation, point 3). Comptes tous clôturés : déjà nommés en tête du bandeau ; sinon, les
 * comptes clôturés sont nommés à part.
 * Réponses du référent métier du 07/12/2026, #958 · c2 B : juste après le conseil des comptes actifs, une phrase dit que
 * « Enregistrer » dans « Modifier » retire le solde illisible quand les deux champs restent vides (décision du 28/11/2026,
 * #848 · 9 B) ; texte de la simulation validée, espaces insécables dans les guillemets ; « les retire » quand plusieurs
 * comptes actifs en portent un. Elle vient avant la phrase des comptes clôturés : elle ne vaut que pour les comptes actifs.
 */
function conseilSoldesOuvertureIllisibles(illisibles: readonly CompteAffiche[]): string {
  const clotures = illisibles.filter((compte) => !compte.actif)
  const actifs = illisibles.length - clotures.length
  const retrait =
    ` « Enregistrer » dans « Modifier » ${actifs > 1 ? 'les' : 'le'} retire` +
    ' si « Solde d’ouverture » et « au » restent vides.'
  const pourActifs = actifs > 0 ? ` À saisir de nouveau (« Modifier »), ou à reprendre dans la base locale.${retrait}` : ''
  if (clotures.length === 0) return pourActifs
  const sujet = clotures.length > 1 ? 'Comptes clôturés' : 'Compte clôturé'
  const nommes = pourActifs === '' ? '' : ` (${clotures.map(nomDuCompte).join(', ')})`
  return `${pourActifs} ${sujet}${nommes} : à reprendre dans la base locale.`
}

/**
 * Bandeau des soldes d'ouverture illisibles (réponse du référent métier du 28/11/2026, PR 848, point 8, choix A : « Un
 * bandeau, comme pour les arrêtés illisibles ») : écrits hors de l'écran sans date ou mal formés, ils n'entrent dans
 * aucun solde. Même forme que le bandeau des arrêtés illisibles (RapprochementPanel.tsx) ; les comptes sont nommés.
 */
function AlerteSoldesOuvertureIllisibles({ comptes }: Readonly<{ comptes: readonly CompteAffiche[] }>) {
  const illisibles = comptes.filter((compte) => compte.soldeOuvertureIllisible)
  if (illisibles.length === 0) return null
  const plusieurs = illisibles.length > 1
  return (
    <Alert kind="rust" title={`${illisibles.length} solde${plusieurs ? 's' : ''} d’ouverture de la base non pris en compte`}>
      {`${illisibles.map(nomDuCompte).join(', ')} : `}
      {plusieurs
        ? 'sans date ou mal formés, ils n’entrent ni dans le solde de ces comptes ni dans leurs arrêtés.'
        : 'sans date ou mal formé, il n’entre ni dans le solde du compte ni dans ses arrêtés.'}
      {conseilSoldesOuvertureIllisibles(illisibles)}
    </Alert>
  )
}

/**
 * Alertes du domaine : anomalies (ou comptes conformes), seulement quand le mode se résout ; information Caisse des
 * dépôts et entrées non connues, qui ne dépendent pas du mode ; lignes de relevé déjà comprises dans un solde
 * d'ouverture ; soldes d'ouverture illisibles ; comptes repris actifs pour lesquels le rappel « solder puis clôturer »
 * n'est pas lancé. Décision du référent métier du 28/11/2026 (PR 848, point 6, choix A) : ce rappel est une des anomalies
 * du domaine, lancé pour un compte repris actif au solde d'ouverture saisi, solde nul compris : il reste alors à clôturer
 * (décision du 02/12/2026, #912 point 8 ; comptes-bancaires-vue.ts) ;
 * le bandeau « solde inconnu ici » reste pour un compte repris sans solde d'ouverture, et le bandeau « rappel non
 * lancé » pour le seul cas où aucun contrôle ne tourne (mode appliqué non établi). Ce dernier dit « un compte repris
 * encore ouvert » : il couvre aussi un compte repris à 0 € (décision du 03/12/2026, #912 point b2, choix A).
 */
function AlertesComptes({ vue, copro, immeuble }: Readonly<AlertesComptesProps>) {
  return (
    <>
      {vue.controle &&
        (vue.controle.anomalies.length === 0 ? (
          <Alert kind="info" icon="check" title="Comptes conformes au mode appliqué." />
        ) : (
          // Clé avec l'index : deux comptes de même nature peuvent donner le même message (IBAN invalide).
          vue.controle.anomalies.map((anomalie, index) => (
            <Alert
              key={`${index}-${anomalie.code}`}
              kind={anomalie.gravite === 'bloquant' ? 'rust' : 'warn'}
              icon="alert"
              title={anomalie.message}
            >
              {anomalie.fondement && <span style={{ fontSize: 12 }}>Fondement : {anomalie.fondement}</span>}
            </Alert>
          ))
        ))}
      {vue.informations.map((information) => (
        <Alert key={information.code} kind="" icon="info" title="Information, sans blocage">
          {information.message}
        </Alert>
      ))}
      {!immeuble.erreur && (
        <BandeauObligationFonds coproprieteId={copro.id} obligation={vue.obligationFonds} donnees={immeuble.donnees} relire={immeuble.relire} />
      )}
      {vue.comptes.map(
        (compte) =>
          compte.soldeOuverture !== null &&
          compte.lignesAvantOuverture > 0 && (
            <AlerteLignesAvantOuverture key={compte.id} compte={compte} au={compte.soldeOuverture.au} />
          ),
      )}
      <AlerteSoldesOuvertureIllisibles comptes={vue.comptes} />
      {vue.reprisSansSoldeConnu > 0 && (
        <Alert kind="" icon="info" title={`${NATURES_COMPTE_BANCAIRE.repris_ancien_gestionnaire.libelle} : solde inconnu ici.`}>
          Le rappel « solder puis clôturer » n’est pas lancé : sans solde d’ouverture saisi, le solde affiché ne reprend pas
          le solde du compte avant le premier relevé importé.
        </Alert>
      )}
      {vue.reprisRappelNonLance > 0 && (
        <Alert
          kind=""
          icon="info"
          title={`${NATURES_COMPTE_BANCAIRE.repris_ancien_gestionnaire.libelle} : rappel « solder puis clôturer » non lancé.`}
        >
          Les contrôles des comptes ne sont pas lancés tant que le mode appliqué n’est pas établi : un compte repris
          encore ouvert n’est pas signalé ici.
        </Alert>
      )}
      {vue.illisibles > 0 && (
        <Alert kind="rust" title={`${vue.illisibles} compte${vue.illisibles > 1 ? 's' : ''} de la base non affiché${vue.illisibles > 1 ? 's' : ''}`}>
          Nature absente ou inconnue : compte à reprendre dans la base locale.
        </Alert>
      )}
    </>
  )
}

/**
 * Refus à relire : celui qui dit comment déclôturer plusieurs arrêtés (décision du 02/12/2026, q858b-02 A : affiché jusqu'au
 * clic sur « × », durée 0). Relecture du même jour : il nomme le compte, comme les listes de comptes de l'écran ; un seul à
 * la fois, le nouveau remplace l'ancien ; il est fermé quand l'écran est quitté ou quand la copropriété change. Un refus
 * arrivé après (enregistrement encore en cours à ce moment) n'a plus d'écran qui le fermerait : il garde une durée ordinaire.
 * Décision du 03/12/2026, point #934 · c3 A : il est aussi fermé au clic suivant sur « Enregistrer », dans la fenêtre d'un
 * compte (`fermer`) ; si l'écran refuse encore, un nouveau refus s'affiche. Il ne reste donc pas au-dessus d'un succès.
 */
function useRefusARelire(coproId: string | undefined) {
  const { push, dismiss } = useToast()
  /** Numéro du toast du refus encore affiché, s'il y en a un. */
  const affiche = useRef<number | undefined>(undefined)
  /** Copropriété de l'écran ; indéfinie une fois l'écran quitté. */
  const coproAffichee = useRef<string | undefined>(undefined)

  const fermerRefus = useCallback(() => {
    if (affiche.current !== undefined) dismiss(affiche.current)
    affiche.current = undefined
  }, [dismiss])

  useEffect(() => {
    coproAffichee.current = coproId
    return () => {
      coproAffichee.current = undefined
      fermerRefus()
    }
  }, [coproId, fermerRefus])

  return {
    afficher: (compte: CompteAffiche, desc: string) => {
      // « … » et les quatre chiffres de l'IBAN restent ensemble en bout de ligne (décision du 03/12/2026, point #934 · c4 A).
      const title = `Enregistrement impossible : ${textePourEcran(libelleCompte(compte))}`
      if (coproAffichee.current !== coproId) {
        push({ kind: 'warn', title, desc })
        return
      }
      fermerRefus()
      affiche.current = push({ kind: 'warn', title, desc, duration: 0 })
    },
    fermer: fermerRefus,
  }
}

/** Écritures du panneau : chacune confirmée ou refusée par un toast, puis la base est relue. */
function useEcrituresComptes(copro: CoproprieteVue | undefined, relire: () => void, fermer: () => void) {
  const { push } = useToast()
  const refuser = (titre: string, erreur: unknown) => push({ kind: 'warn', title: titre, desc: messageErreur(erreur) })
  const refusARelire = useRefusARelire(copro?.id)
  /** Refus d'enregistrement : à relire (useRefusARelire), ou de durée ordinaire. `compte` : le compte modifié, s'il existe. */
  const refuserEnregistrement = (compte: CompteAffiche | null, erreur: unknown) => {
    const desc = messageErreur(erreur)
    if (compte && refusDeclotureUnParUn(desc)) refusARelire.afficher(compte, desc)
    else refuser('Enregistrement impossible', erreur)
  }
  return {
    /** « Enregistrer » de la fenêtre d'un compte. `modifie` : compte à modifier ; null : nouveau compte. */
    enregistrer: async (saisie: SaisieCompteBancaire, modifie: CompteAffiche | null): Promise<boolean> => {
      // Le refus à relire encore affiché se ferme à ce clic (décision du 03/12/2026, point #934 · c3 A).
      refusARelire.fermer()
      if (!copro) return false
      try {
        const compte = await enregistrerCompteBancaire(copro.id, saisie, { id: modifie?.id ?? null })
        push({
          kind: 'success',
          title: modifie ? 'Compte modifié' : 'Compte enregistré',
          desc: `${nomDuCompte({ libelle: compte.libelle ?? '', nature: saisie.nature })} : enregistré dans la base locale.`,
        })
        fermer()
        relire()
        return true
      } catch (erreur) {
        refuserEnregistrement(modifie, erreur)
        return false
      }
    },
    /**
     * « Clôturer » d'une ligne (réponse du référent métier du 28/11/2026, PR 857, point 1, choix A) : la clôture d'un
     * compte est refusée tant qu'un arrêté de rapprochement y est en cours. Le contrôle (db/rapprochements.ts) est fait
     * avant la confirmation : refus dit dès le clic par un toast, avec ce qu'il faut faire, sans confirmation à valider
     * pour rien (un toast émis sous une fenêtre ouverte se lit mal) ; sinon `confirmer` ouvre la confirmation, qui
     * avertit si le solde n'est pas nul (point 5, CompteBancaireModal.tsx). L'écriture contrôle encore.
     */
    demanderCloture: async (compte: CompteAffiche, confirmer: () => void) => {
      try {
        await controlerClotureCompteBancaire(compte.id)
        confirmer()
      } catch (erreur) {
        refuser('Clôture impossible', erreur)
      }
    },
    cloturer: async (compte: CompteAffiche): Promise<boolean> => {
      try {
        await cloturerCompteBancaire(compte.id)
        push({ kind: 'success', title: 'Compte clôturé', desc: `${nomDuCompte(compte)} : retiré des contrôles du mandat.` })
        fermer()
        relire()
        return true
      } catch (erreur) {
        refuser('Clôture impossible', erreur)
        return false
      }
    },
    choisirModeMandat: async (mode: ModeTenueComptes | null) => {
      if (!copro?.mandatId) return
      try {
        await enregistrerModeComptesMandat(copro.mandatId, mode)
        push({
          kind: 'success',
          title: 'Mode du mandat enregistré',
          desc: mode ? MODES_TENUE_COMPTES[mode].libelle : 'Comme le cabinet.',
        })
      } catch (erreur) {
        refuser('Enregistrement impossible', erreur)
      }
    },
    reglerCabinet: async (mode: ModeTenueComptes) => {
      try {
        await enregistrerModeComptesCabinet(mode)
        push({
          kind: 'success',
          title: 'Réglage du cabinet enregistré',
          desc: `${MODES_TENUE_COMPTES[mode].libelle} : s'applique aux mandats sans choix propre.`,
        })
        relire()
      } catch (erreur) {
        refuser('Enregistrement impossible', erreur)
      }
    },
  }
}

export interface ComptesBancairesPanelProps {
  copro: CoproprieteVue | undefined
  /** Comptes et réglage du cabinet lus par l'écran (useComptesBancaires). */
  lus: ComptesBancairesLus
  /** Écritures du journal de banque de la copropriété : solde de chaque compte. */
  ecrituresBanque: readonly EcritureSolde[]
  /** Relevés et imports CSV gardés de la copropriété : solde d'ouverture proposé dans « Modifier » (#858 · 8 A). */
  relevesImportes: readonly ImportGarde[]
}

export function ComptesBancairesPanel({ copro, lus, ecrituresBanque, relevesImportes }: Readonly<ComptesBancairesPanelProps>) {
  const [edition, setEdition] = useState<Edition>(null)
  const { push } = useToast()
  // Données de l'immeuble lues par l'obligation du fonds de travaux (destination, réception ou construction, lots).
  const immeuble = useImmeubleFondsTravaux(copro?.id ?? null, (message) =>
    push({ kind: 'warn', title: 'Données de l’immeuble illisibles', desc: message }),
  )
  const mandat = useDonneesStore((etat) => etat.mandats.find((candidat) => candidat.id === copro?.mandatId))
  const ecritures = useEcrituresComptes(copro, lus.relire, () => setEdition(null))
  // « Clôturer » : la confirmation ne s'ouvre qu'une fois la clôture contrôlée (arrêté en cours : refus par toast).
  const ouvrir = (demande: Edition) => {
    if (demande?.type === 'cloturer') void ecritures.demanderCloture(demande.compte, () => setEdition(demande))
    else setEdition(demande)
  }
  const vue = vueComptesBancaires({
    comptes: lus.comptes,
    ecritures: ecrituresBanque,
    reglagesCabinet: lus.reglagesCabinet,
    choixMandat: mandat?.modeComptesBancaires,
    fondement: copro?.fondement ?? '',
    aujourdhui: AUJOURDHUI_ISO,
    immeuble: saisieObligationDepuisImmeuble(immeuble.donnees),
  })
  const avertirCompteRecree: CompteBancaireModalProps['avertirCompteRecree'] = (saisie) =>
    avertissementCompteRecree({ ...saisie, comptes: vue.comptes, ecritures: ecrituresBanque, aujourdhui: AUJOURDHUI_ISO })
  const proposerSoldeOuverture: CompteBancaireModalProps['proposerSoldeOuverture'] = (saisie) =>
    propositionSoldeOuverture({ ...saisie, comptes: vue.comptes, ecritures: ecrituresBanque, releves: relevesImportes, aujourdhui: AUJOURDHUI_ISO })
  const pret = !!copro && !lus.chargement && !lus.erreur
  const choixMandat: string = mandat?.modeComptesBancaires ?? ''
  const choixInconnu = choixMandat !== '' && !Object.hasOwn(MODES_TENUE_COMPTES, choixMandat)

  return (
    <Panel
      title="Comptes bancaires du mandat"
      sub="Choix du cabinet, remplaçable mandat par mandat"
      icon="bank"
      controlesALaLigne
      right={
        <button type="button" className="btn gold sm" disabled={!pret} onClick={() => setEdition({ type: 'nouveau' })}>
          <Icon name="plus" />
          Nouveau compte
        </button>
      }
    >
      {!copro ? (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Aucune copropriété choisie.
        </p>
      ) : (
        <>
          <div className="card-grid cols-2">
            <Field label="Réglage du cabinet (mode par défaut)" name="mode-comptes-cabinet">
              <select
                value={lus.reglagesCabinet?.modeParDefaut ?? ''}
                disabled={!pret}
                onChange={(evenement) => void ecritures.reglerCabinet(evenement.target.value as ModeTenueComptes)}
              >
                {/* Réglage non lu (lecture en cours ou impossible) : « — », jamais le défaut du domaine présenté comme lu. */}
                {!lus.reglagesCabinet && (
                  <option value="" disabled>
                    —
                  </option>
                )}
                {MODES.map(([cle, mode]) => (
                  <option key={cle} value={cle}>
                    {mode.libelle}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Ce mandat"
              name="mode-comptes-mandat"
              hint={indicationMandat(!!mandat, vue.pratiqueAdministrateurProvisoire)}
            >
              <select
                value={choixMandat}
                disabled={!pret || !mandat}
                onChange={(evenement) =>
                  void ecritures.choisirModeMandat((evenement.target.value || null) as ModeTenueComptes | null)
                }
              >
                {/* Mode enregistré inconnu : montré tel quel (sinon la liste afficherait « Comme le cabinet »), à remplacer. */}
                {choixInconnu && (
                  <option value={choixMandat} disabled>
                    {`Mode illisible : « ${choixMandat} »`}
                  </option>
                )}
                <option value="">Comme le cabinet</option>
                {MODES.map(([cle, mode]) => (
                  <option key={cle} value={cle}>
                    {mode.libelle}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {lus.erreur && (
            <Alert kind="warn" icon="alert" title="Comptes bancaires illisibles">
              {lus.erreur}
            </Alert>
          )}
          {immeuble.erreur && (
            <Alert kind="warn" icon="alert" title="Données de l’immeuble illisibles">
              {immeuble.erreur}
            </Alert>
          )}
          {vue.erreurMode && (
            <Alert kind="rust" icon="alert" title="Mode du mandat illisible">
              {vue.erreurMode}
            </Alert>
          )}
          {/* Mode non résolu (réglage non lu, choix du mandat illisible) : ni mode appliqué ni contrôles. */}
          {vue.controle && (
            <div style={{ fontSize: 13, marginBottom: 10 }}>
              Mode appliqué : <b>{MODES_TENUE_COMPTES[vue.controle.resolu.mode].libelle}</b>{' '}
              <Pill kind={vue.controle.resolu.origine === 'mandat' ? 'gold' : 'navy'}>
                {vue.controle.resolu.origine === 'mandat' ? 'Choix du mandat' : 'Réglage du cabinet'}
              </Pill>
            </div>
          )}
          {lus.chargement || immeuble.chargement ? (
            <p className="muted" style={{ fontSize: 13 }}>
              Chargement…
            </p>
          ) : (
            !lus.erreur && (
              <>
                {/* Comptes affichés même quand le mode ne se résout pas : un compte créé reste visible. */}
                {vue.comptes.length > 0 && (
                  <>
                    <TableauComptes comptes={vue.comptes} ouvrir={ouvrir} />
                    <p className="muted" style={{ fontSize: 12, margin: '0 0 14px' }}>
                      Solde par compte : solde d’ouverture saisi sur le compte, plus les lignes de relevé importées sur
                      son sous-compte 512 datées après le jour de ce solde ; sans solde d’ouverture, somme des lignes
                      importées (sans le solde d’avant le premier relevé importé) ; « — » : ni solde d’ouverture ni ligne
                      importée.
                    </p>
                  </>
                )}
                {/* Lignes illisibles seulement : le bandeau d'erreur les signale, sans « aucun compte ». */}
                {vue.comptes.length === 0 && vue.illisibles === 0 && (
                  <p className="muted" style={{ fontSize: 13 }}>
                    Aucun compte enregistré pour cette copropriété.
                  </p>
                )}
                <AlertesComptes vue={vue} copro={copro} immeuble={immeuble} />
              </>
            )
          )}
        </>
      )}
      {edition?.type === 'nouveau' && (
        <CompteBancaireModal
          key="nouveau"
          compte={null}
          avertirCompteRecree={avertirCompteRecree}
          proposerSoldeOuverture={proposerSoldeOuverture}
          onClose={() => setEdition(null)}
          onEnregistrer={(saisie) => ecritures.enregistrer(saisie, null)}
        />
      )}
      {edition?.type === 'modifier' && (
        <CompteBancaireModal
          key={edition.compte.id}
          compte={edition.compte}
          avertirCompteRecree={avertirCompteRecree}
          proposerSoldeOuverture={proposerSoldeOuverture}
          onClose={() => setEdition(null)}
          onEnregistrer={(saisie) => ecritures.enregistrer(saisie, edition.compte)}
        />
      )}
      {edition?.type === 'cloturer' && (
        <ClotureCompteModal
          compte={edition.compte}
          onClose={() => setEdition(null)}
          onConfirmer={() => ecritures.cloturer(edition.compte)}
        />
      )}
    </Panel>
  )
}
