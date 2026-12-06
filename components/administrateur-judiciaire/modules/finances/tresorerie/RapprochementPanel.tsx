'use client'

import { useState, type ReactNode } from 'react'
import { AbandonArreteModal } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/AbandonArreteModal'
import { arreteCourant, controlerSaisieArrete, eurosArrete, type ValeursArrete } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import {
  AUCUN_COMPTE_ACTIF_NOUVEL_ARRETE,
  ChoixCompteBancaire,
  comptesActifs,
  comptesClotures,
  type EtatComptes,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/ChoixCompteBancaire'
import { nomDuCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/CompteBancaireModal'
import type { CompteAffiche, EcritureSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { NouvelArreteModal } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/NouvelArreteModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import {
  abandonnerArreteCompte,
  avecSoldeComptaCourant,
  cloturerArreteCompte,
  decloturerArreteCompte,
  ouvrirArreteCompte,
} from '@/lib/administrateur-judiciaire/db/rapprochements'
import { useArretesRapprochement, type ArretesLusEcran } from '@/lib/administrateur-judiciaire/db/use-arretes'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { etatArrete, refusArretesIllisibles, type ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Panneau « Rapprochement » de l'écran « Banque et recouvrement », d'après la maquette du 27/10/2026
 * (MaquetteRapprochementPanel, entre « Comptes bancaires du mandat » et « Importer un relevé »), sur un compte réel :
 * arrêtés du compte choisi lus et écrits dans la table locale « rapprochements » (db/rapprochements.ts, règles du domaine
 * rapprochement-bancaire.ts), en démonstration aussi, comme le reste de l'écran. Chaque écriture est confirmée ou
 * refusée par un toast.
 * - Arrêté affiché : celui en cours, sinon le dernier ; soldes, écart et taux du domaine (etatArrete), comme la maquette.
 * - « Nouvel arrêté » (formulaire absent de la maquette) quand aucun arrêté n'est en cours ; « Clôturer » sinon, refusé
 *   hors équilibre par le domaine ; « Déclôturer » sur le dernier arrêté clôturé.
 * - Décision du 26/11/2026 (PR 799, rb-01 A) : « Abandonner l'arrêté » sur l'arrêté en cours, à la place qu'occupe
 *   « Déclôturer » sur un arrêté clôturé, avec confirmation (AbandonArreteModal). L'arrêté abandonné reste en base et
 *   n'est plus l'arrêté affiché : « Nouvel arrêté » redevient possible.
 * - Réponse du référent métier du 28/11/2026 (corrections de la PR 799, cr-01 A) : les arrêtés abandonnés sont affichés
 *   dans « Arrêtés du compte », à leur date, statut « Abandonné » : la trace reste à l'écran. Ils n'entrent dans aucun
 *   calcul (arrêté affiché, dernier arrêté, solde, période arrêtée) : leur ligne montre la date et le solde banque
 *   saisi, sans solde compta ni écart (le solde compta enregistré d'un arrêté resté en cours n'est que celui de son
 *   ouverture). La liste est montrée dès qu'un arrêté abandonné existe, même seul. Un arrêté clôturé puis déclôturé
 *   s'abandonne comme tout arrêté en cours ; la confirmation dit alors qu'il perd sa période arrêtée. Quand il ne reste
 *   que des arrêtés abandonnés, la phrase du panneau dit « Aucun arrêté en cours ni clôturé pour ce compte. » : « Aucun
 *   arrêté pour ce compte. » contredirait la liste affichée juste en dessous (relecture du 28/11/2026 ; libellé à
 *   valider par le référent métier).
 * - Décision du 26/11/2026 (rb-01 C et rb-03 A) : le solde compta et l'écart d'un arrêté en cours sont ceux de l'instant,
 *   recalculés sur les écritures affichées (avecSoldeComptaCourant), dans le panneau comme dans la liste ; la clôture
 *   enregistre ce solde et le fige. Même mise en page.
 * - Décision du 26/11/2026 (PR 799, point 18) : les comptes clôturés sont proposés après les actifs, marqués
 *   « (clôturé) » ; leurs arrêtés (panneau et « Arrêtés du compte ») s'affichent en lecture seule, sans « Nouvel
 *   arrêté », « Clôturer », « Déclôturer » ni « Abandonner », avec une phrase qui le dit. L'écriture les refuse aussi
 *   (db/rapprochements.ts). Un arrêté encore en cours sur un compte clôturé s'affiche de même, sans action possible.
 * - Réponse du référent métier du 28/11/2026 (PR 857, point 1, choix A) : la clôture d'un compte est refusée tant qu'un
 *   arrêté y est en cours (cloturerCompteBancaire : le clôturer ou l'abandonner d'abord). Un arrêté « En cours » sur un
 *   compte clôturé ne peut donc plus venir que d'un compte clôturé avant cette règle ; il reste affiché en lecture seule,
 *   son écart recalculé à l'écran.
 * - Réponse du référent métier du 28/11/2026 (PR 857, point 2, choix A) : sans compte actif, la phrase sous « Compte
 *   rapproché » dit qu'elle vaut pour un nouvel arrêté (AUCUN_COMPTE_ACTIF_NOUVEL_ARRETE) : un compte clôturé peut être
 *   affiché juste au-dessus.
 * - Aucun élément à pointer : les écritures du compte viennent toutes du relevé importé, le côté compta indépendant
 *   (règlements, remises) n'est pas branché ; les cases « Auto / Pointé / En suspens » de la maquette n'ont donc rien à
 *   montrer, et le panneau le dit. Décision du 26/11/2026 (rb-13 B) : les taux « Rapproché auto » et « manuel », toujours
 *   à 0 % sans pointage, sont masqués tant qu'aucun élément n'est pointé ; ils reviendront avec le pointage.
 * - Décision du 26/11/2026 (rb-c02 A) : montants avec un séparateur des milliers visible (eurosArrete).
 * - Décision du 26/11/2026 (rb-03 C) : « Nouvel arrêté » propose comme solde banque le solde de clôture du dernier relevé
 *   importé du compte à la date de l'arrêté (relevés gardés reçus de l'écran), modifiable.
 * - Sur téléphone : statut et actions secondaires dans le corps (l'en-tête ne garde qu'un bouton), indicateurs en une
 *   colonne (card-grid cols-4), liste des arrêtés en une fiche par arrêté (rb-c04 A : classe vfx-fiches, étiquette de
 *   chaque valeur dans data-label, règles de aj-correctifs.css).
 */

const euros = eurosArrete
const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))

const STYLE_MONTANT = { textAlign: 'right', whiteSpace: 'nowrap' } as const

/** Écritures du panneau : chacune confirmée ou refusée par un toast, puis les arrêtés sont relus. */
function useEcrituresArretes(relire: () => void, fermer: () => void) {
  const { push } = useToast()
  const refuser = (titre: string, erreur: unknown) => push({ kind: 'warn', title: titre, desc: messageErreur(erreur) })
  return {
    ouvrir: async (compte: CompteAffiche, valeurs: ValeursArrete): Promise<boolean> => {
      const controle = controlerSaisieArrete(valeurs, AUJOURDHUI_ISO)
      if ('erreur' in controle) {
        push({ kind: 'warn', title: 'Saisie à corriger', desc: controle.erreur })
        return false
      }
      try {
        const arrete = await ouvrirArreteCompte(compte.id, controle.saisie)
        push({
          kind: 'success',
          title: 'Arrêté ouvert',
          desc: `${nomDuCompte(compte)} : arrêté au ${dateIsoVersFr(arrete.dateArrete)}, écart ${euros(etatArrete(arrete).ecartCentimes)}.`,
        })
        fermer()
        relire()
        return true
      } catch (erreur) {
        refuser('Ouverture refusée', erreur)
        return false
      }
    },
    cloturer: async (arrete: ArreteRapprochement) => {
      // Règle du domaine (etatArrete), dite en euros comme le panneau ; l'écriture la contrôle encore (cloturerArrete).
      const { equilibre, ecartCentimes } = etatArrete(arrete)
      if (!equilibre) {
        push({
          kind: 'warn',
          title: 'Clôture refusée',
          desc: `Arrêté non équilibré : écart de ${euros(ecartCentimes)}. Clôture possible seulement à l’équilibre.`,
        })
        return
      }
      try {
        await cloturerArreteCompte(arrete.id)
        push({ kind: 'success', title: 'Arrêté clôturé', desc: `Arrêté au ${dateIsoVersFr(arrete.dateArrete)} : clôturé à l’équilibre.` })
        relire()
      } catch (erreur) {
        refuser('Clôture refusée', erreur)
      }
    },
    decloturer: async (arrete: ArreteRapprochement) => {
      try {
        await decloturerArreteCompte(arrete.id)
        push({ kind: 'success', title: 'Arrêté déclôturé', desc: `Arrêté au ${dateIsoVersFr(arrete.dateArrete)} : de nouveau en cours.` })
        relire()
      } catch (erreur) {
        refuser('Déclôture refusée', erreur)
      }
    },
    abandonner: async (arrete: ArreteRapprochement): Promise<boolean> => {
      try {
        await abandonnerArreteCompte(arrete.id)
        push({
          kind: 'success',
          title: 'Arrêté abandonné',
          desc: `Arrêté au ${dateIsoVersFr(arrete.dateArrete)} : gardé dans la base, marqué « Abandonné ». Un nouvel arrêté peut être ouvert sur ce compte.`,
        })
        fermer()
        relire()
        return true
      } catch (erreur) {
        refuser('Abandon refusé', erreur)
        return false
      }
    },
  }
}

/** Actions sur l'arrêté affiché, hors de l'en-tête : « Déclôturer » (clôturé), « Abandonner l'arrêté » (en cours). */
interface ActionsArrete {
  /** Compte clôturé : arrêtés en lecture seule, aucune action. */
  lectureSeule: boolean
  decloturer: (arrete: ArreteRapprochement) => void
  abandonner: () => void
  /** Une écriture est en cours, ou le compte n'est pas prêt (lecture, arrêté illisible). */
  occupe: boolean
}

/** Arrêté affiché : statut, soldes, écart et taux du domaine (disposition de la maquette), note et règle d'équilibre. */
function ArreteAffiche({ arrete, decloturer, abandonner, occupe, lectureSeule }: Readonly<{ arrete: ArreteRapprochement } & ActionsArrete>) {
  const etat = etatArrete(arrete)
  const cloture = arrete.statut === 'Clôturé'
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Pill kind={cloture ? 'sage' : 'gold'}>{arrete.statut}</Pill>
        {!lectureSeule &&
          (cloture ? (
            <button
              type="button"
              className="btn ghost sm"
              aria-label={`Déclôturer l’arrêté du ${dateIsoVersFr(arrete.dateArrete)}`}
              disabled={occupe}
              onClick={() => decloturer(arrete)}
            >
              <Icon name="history" />
              Déclôturer
            </button>
          ) : (
            <button
              type="button"
              className="btn ghost sm"
              aria-label={`Abandonner l’arrêté du ${dateIsoVersFr(arrete.dateArrete)}`}
              disabled={occupe}
              onClick={abandonner}
            >
              <Icon name="ban" />
              Abandonner l’arrêté
            </button>
          ))}
      </div>
      <div className="card-grid cols-4" style={{ fontSize: 13, marginBottom: 12 }}>
        <div>
          {'Solde banque '}
          <b>{euros(arrete.soldeBanqueCentimes)}</b>
        </div>
        <div>
          {'Solde compta '}
          <b>{euros(arrete.soldeComptaCentimes)}</b>
        </div>
        <div>
          {'Écart '}
          <b style={{ color: etat.equilibre ? 'var(--sage-700)' : 'var(--rust-500)' }}>{euros(etat.ecartCentimes)}</b>
        </div>
        {arrete.elements.length > 0 && (
          <div>
            Rapproché auto {etat.tauxAutoPct} % · manuel {etat.tauxManuelPct} %
          </div>
        )}
      </div>
      {arrete.elements.length === 0 && (
        <p className="muted" style={{ fontSize: 12.5, margin: '0 0 8px' }}>
          Aucun élément à pointer : les écritures du compte viennent toutes du relevé importé ; le côté compta indépendant
          (règlements, remises de chèques) n’est pas encore branché.
        </p>
      )}
      <div style={{ fontSize: 11.5, color: 'var(--navy-300)' }}>
        Équilibre : solde banque − suspens banque = solde compta − suspens compta.{!lectureSeule && ' Clôture possible seulement à l’équilibre.'}
      </div>
    </>
  )
}

/** Valeur absente d'une ligne de la liste, comme dans « Comptes bancaires du mandat ». */
const SANS_VALEUR = '—'

/** Arrêté abandonné, tel que l'écran le lit : à afficher seulement. */
type ArreteAbandonneLu = ArretesLusEcran['abandonnes'][number]

/** Ligne de « Arrêtés du compte » : les textes affichés. */
interface LigneArrete {
  id: string
  /** AAAA-MM-JJ. */
  dateArrete: string
  soldeBanque: string
  soldeCompta: string
  ecart: string
  statut: string
}

/** Arrêté qui compte : ses soldes et son écart (etatArrete). */
const ligneArrete = (arrete: ArreteRapprochement): LigneArrete => ({
  id: arrete.id,
  dateArrete: arrete.dateArrete,
  soldeBanque: euros(arrete.soldeBanqueCentimes),
  soldeCompta: euros(arrete.soldeComptaCentimes),
  ecart: euros(etatArrete(arrete).ecartCentimes),
  statut: arrete.statut,
})

/**
 * Arrêté abandonné : sa date, son solde banque saisi et son statut, rien de calculé. Ni solde compta ni écart : celui
 * enregistré d'un arrêté resté en cours n'est que le solde compta de son ouverture, jamais recalculé depuis.
 */
const ligneAbandonnee = (arrete: ArreteAbandonneLu): LigneArrete => ({
  id: arrete.id,
  dateArrete: arrete.dateArrete,
  soldeBanque: euros(arrete.soldeBanqueCentimes),
  soldeCompta: SANS_VALEUR,
  ecart: SANS_VALEUR,
  statut: arrete.statut,
})

/**
 * Arrêtés du compte, du plus récent au plus ancien (montrés à partir de deux, ou dès qu'un arrêté abandonné existe).
 * Réponse du référent métier du 28/11/2026 (cr-01 A) : les arrêtés abandonnés y sont à leur date, statut « Abandonné »,
 * après l'arrêté qui compte de la même date.
 */
function ListeArretes({ arretes, abandonnes }: Readonly<{ arretes: readonly ArreteRapprochement[]; abandonnes: readonly ArreteAbandonneLu[] }>) {
  const lignes = [...arretes].sort((a, b) => b.dateArrete.localeCompare(a.dateArrete)).map(ligneArrete)
  // Chaque arrêté abandonné, lu du plus ancien au plus récent, se place avant la première ligne plus ancienne que lui.
  for (const abandonne of abandonnes) {
    const suivante = lignes.findIndex((ligne) => ligne.dateArrete < abandonne.dateArrete)
    lignes.splice(suivante === -1 ? lignes.length : suivante, 0, ligneAbandonnee(abandonne))
  }
  return (
    <div className="tbl-wrap" style={{ marginTop: 14 }}>
      <table className="tbl vfx-fiches" aria-label="Arrêtés du compte" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader">Date</th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Solde banque
            </th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Solde compta
            </th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Écart
            </th>
            <th role="columnheader">Statut</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {lignes.map((ligne) => (
            <tr key={ligne.id} role="row">
              <td role="cell" className="num-cell" data-label="Date">
                {dateIsoVersFr(ligne.dateArrete)}
              </td>
              <td role="cell" className="num-cell" style={STYLE_MONTANT} data-label="Solde banque">
                {ligne.soldeBanque}
              </td>
              <td role="cell" className="num-cell" style={STYLE_MONTANT} data-label="Solde compta">
                {ligne.soldeCompta}
              </td>
              <td role="cell" className="num-cell" style={STYLE_MONTANT} data-label="Écart">
                {ligne.ecart}
              </td>
              <td role="cell" data-label="Statut">{ligne.statut}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Corps du panneau une fois le compte choisi : lecture, arrêtés illisibles, arrêté affiché, liste. `arretes` : arrêtés
 * lus, au solde compta de l'instant pour celui en cours.
 */
function ContenuArretes({
  lus,
  arretes,
  courant,
  actions,
}: Readonly<{ lus: ArretesLusEcran; arretes: readonly ArreteRapprochement[]; courant: ArreteRapprochement | null; actions: ActionsArrete }>) {
  if (lus.chargement)
    return (
      <p className="muted" style={{ fontSize: 13 }}>
        Chargement…
      </p>
    )
  if (lus.erreur)
    return (
      <Alert kind="warn" icon="alert" title="Arrêtés illisibles">
        {lus.erreur}
      </Alert>
    )
  const s = lus.illisibles > 1 ? 's' : ''
  return (
    <>
      {actions.lectureSeule && (
        <p className="muted" style={{ fontSize: 12.5, margin: '0 0 8px' }}>
          Compte clôturé : ses arrêtés sont consultables en lecture seule.
        </p>
      )}
      {lus.illisibles > 0 && (
        <Alert kind="rust" title={`${lus.illisibles} arrêté${s} de la base non affiché${s}`}>
          Sans la forme d’un arrêté : à reprendre dans la base locale.{!actions.lectureSeule && ' Ni ouverture, ni clôture, ni déclôture tant qu’il en reste.'}
        </Alert>
      )}
      {courant ? (
        <ArreteAffiche arrete={courant} {...actions} />
      ) : (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          {lus.abandonnes.length > 0 ? 'Aucun arrêté en cours ni clôturé pour ce compte.' : 'Aucun arrêté pour ce compte.'}
        </p>
      )}
      {(arretes.length > 1 || lus.abandonnes.length > 0) && <ListeArretes arretes={arretes} abandonnes={lus.abandonnes} />}
    </>
  )
}

export interface RapprochementPanelProps {
  /** Comptes lisibles de la copropriété, actifs et clôturés : les actifs d'abord, puis les clôturés en lecture seule. */
  comptes: readonly CompteAffiche[]
  etatComptes: EtatComptes
  /** Écritures du journal de banque de la copropriété : solde compta montré dans « Nouvel arrêté ». */
  ecrituresBanque: readonly EcritureSolde[]
  /** Relevés importés gardés de la copropriété : solde banque proposé dans « Nouvel arrêté ». */
  relevesImportes: readonly ReleveImporte[]
}

export function RapprochementPanel({ comptes, etatComptes, ecrituresBanque, relevesImportes }: Readonly<RapprochementPanelProps>) {
  const { push } = useToast()
  const [choix, setChoix] = useState('')
  const [modale, setModale] = useState<null | 'nouvel-arrete' | 'abandon'>(null)
  const [occupe, setOccupe] = useState(false)
  const actifs = comptesActifs(comptes, etatComptes)
  const clotures = comptesClotures(comptes, etatComptes)
  const proposes = [...actifs, ...clotures]
  const compte = proposes.find((candidat) => candidat.id === choix) ?? proposes[0] ?? null
  // Compte clôturé : arrêtés en lecture seule (aucune action, l'écriture les refuse aussi).
  const lectureSeule = compte !== null && !compte.actif
  const lus = useArretesRapprochement(compte?.id ?? null, (message) => push({ kind: 'warn', title: 'Arrêtés illisibles', desc: message }))
  const fermer = () => setModale(null)
  const ecritures = useEcrituresArretes(lus.relire, fermer)
  // Arrêté en cours : solde compta de l'instant, recalculé sur les écritures affichées ; arrêté clôturé : solde figé.
  // Les arrêtés lus sont ceux du compte choisi : son solde d'ouverture entre dans leur solde compta (PR 799, point 2).
  const arretes = lus.arretes.map((arrete) => avecSoldeComptaCourant(arrete, ecrituresBanque, compte?.soldeOuverture ?? null))
  const courant = arreteCourant(arretes)
  // Arrêté illisible sur le compte : toute écriture refusée, règle commune du domaine (refusArretesIllisibles, rb-16 A).
  const pret = compte !== null && !lus.chargement && !lus.erreur && refusArretesIllisibles(lus.illisibles) === null
  // Une écriture à la fois (double clic) ; les écritures signalent elles-mêmes leur échec (toast).
  const lancer = async (action: () => Promise<void>) => {
    if (occupe) return
    setOccupe(true)
    try {
      await action()
    } finally {
      setOccupe(false)
    }
  }

  // Bouton d'en-tête : aucun en lecture seule (compte clôturé), « Clôturer » sur l'arrêté en cours, sinon « Nouvel arrêté ».
  let boutonEntete: ReactNode = null
  if (!lectureSeule && courant?.statut === 'En cours') {
    boutonEntete = (
      <button
        type="button"
        className="btn gold sm"
        aria-label={`Clôturer l’arrêté du ${dateIsoVersFr(courant.dateArrete)}`}
        disabled={!pret || occupe}
        onClick={() => void lancer(() => ecritures.cloturer(courant))}
      >
        <Icon name="check" />
        Clôturer
      </button>
    )
  } else if (!lectureSeule) {
    boutonEntete = (
      <button type="button" className="btn gold sm" disabled={!pret} onClick={() => setModale('nouvel-arrete')}>
        <Icon name="plus" />
        Nouvel arrêté
      </button>
    )
  }

  return (
    <Panel
      title={courant ? `Rapprochement au ${dateIsoVersFr(courant.dateArrete)}` : 'Rapprochement bancaire'}
      sub="Arrêtés successifs par compte : un seul en cours, clôture à l’équilibre"
      icon="check"
      controlesALaLigne
      titreUneLigne
      right={boutonEntete}
    >
      <ChoixCompteBancaire
        label="Compte rapproché"
        name="rapprochement-compte"
        etat={etatComptes}
        actifs={actifs}
        clotures={clotures}
        choisi={compte}
        choisir={setChoix}
        sansCompteActif={AUCUN_COMPTE_ACTIF_NOUVEL_ARRETE}
      />
      {compte && (
        <ContenuArretes
          lus={lus}
          arretes={arretes}
          courant={courant}
          actions={{
            decloturer: (arrete) => void lancer(() => ecritures.decloturer(arrete)),
            abandonner: () => setModale('abandon'),
            occupe: occupe || !pret,
            lectureSeule,
          }}
        />
      )}
      {modale === 'nouvel-arrete' && compte && (
        <NouvelArreteModal
          key={compte.id}
          compte={compte}
          ecrituresBanque={ecrituresBanque}
          relevesImportes={relevesImportes}
          onClose={fermer}
          onEnregistrer={(valeurs) => ecritures.ouvrir(compte, valeurs)}
        />
      )}
      {modale === 'abandon' && compte && courant?.statut === 'En cours' && (
        <AbandonArreteModal
          compte={compte}
          arrete={courant}
          dejaCloture={lus.enCoursDejaCloture}
          onClose={fermer}
          onConfirmer={() => ecritures.abandonner(courant)}
        />
      )}
    </Panel>
  )
}
