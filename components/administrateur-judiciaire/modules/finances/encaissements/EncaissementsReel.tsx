'use client'

import { useEffect, useRef, useState } from 'react'
import { AnnulationErreurModal } from '@/components/administrateur-judiciaire/modules/finances/encaissements/AnnulationErreurModal'
import { STYLE_TEXTE, eur } from '@/components/administrateur-judiciaire/modules/finances/encaissements/apercu-commun'
import { DetailEncaissementModal } from '@/components/administrateur-judiciaire/modules/finances/encaissements/DetailEncaissementModal'
import {
  LIBELLES_STATUT,
  compteQuiRecoit,
  comptesAEncaisser,
  indicateursEncaissements,
  lignesEncaissements,
  type ActionPossible,
  type CompteAEncaisser,
  type CompteQuiRecoit,
  type IndicateursEncaissements,
  type LigneEncaissementVue,
  type StatutEncaissementVu,
} from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { RejetBanqueModal } from '@/components/administrateur-judiciaire/modules/finances/encaissements/RejetBanqueModal'
import { SaisieEncaissementModal, type ChampsSaisie } from '@/components/administrateur-judiciaire/modules/finances/encaissements/SaisieEncaissementModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { DataTable } from '@/components/administrateur-judiciaire/ui/DataTable'
import { EmptyState } from '@/components/administrateur-judiciaire/ui/EmptyState'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Kpis } from '@/components/administrateur-judiciaire/ui/Kpis'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import type { DonneesEncaissementsLues } from '@/lib/administrateur-judiciaire/db/encaissements'
import { useDonneesLocales } from '@/lib/administrateur-judiciaire/db/hooks'
import { useEncaissements } from '@/lib/administrateur-judiciaire/db/use-encaissements'
import type { CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { segmentComptableSyndicat } from '@/lib/administrateur-judiciaire/domain/journal-traitements'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'
import { useCodeCoproCourant } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écran « Encaissements » en données réelles, EN BROUILLON (décision du 17/12/2026 du responsable du projet) : sur les
 * tables D2 de la base locale (db/encaissements.ts), pour le syndicat choisi en haut de page. Structure reprise de l'écran
 * « Appels de fonds » (appels/AppelsDeFondsReel.tsx) : en-tête et indicateurs, panneaux, tableau en fiches sur téléphone,
 * mêmes composants et mêmes classes, aucun style propre. Aucune règle ici : l'écran affiche ce que la vue calcule
 * (encaissements-vue.ts) et ce que la couche de données rend ou refuse, mot pour mot.
 * - « Compte qui reçoit les paiements » : le compte désigné par le mode de tenue, avec son numéro 512 et son journal, en
 *   NUMÉROTATION PROVISOIRE (qenc-04, option A : domain/journal-encaissement-provisoire.ts) ; sans compte, le motif, et
 *   aucune saisie. Le numéro est dit « proposé » tant que le compte n'a reçu aucun paiement, « définitif » ensuite : le
 *   choix par défaut enc-05 A (confirmation sur la fiche du compte bancaire avant tout paiement) n'est PAS appliqué dans
 *   le brouillon, le premier paiement validé fige le numéro. À régler avant toute fusion.
 * - « Comptes copropriétaires » : solde, dernier encaissement, et le motif de ceux que l'écriture refuserait (écart, solde
 *   repris dû : montré compte par compte, jamais additionné).
 * - « Encaissements du syndicat » : une ligne par encaissement, annulés compris, avec ses actions ; une action impossible
 *   est désactivée et sa raison est écrite en texte juste sous son bouton, reliée à lui par aria-describedby (pas en
 *   infobulle : un bouton désactivé ne prend pas le focus, et le toucher ne montre aucune infobulle). Placée sous son
 *   bouton, la raison n'en répète pas le nom : dans la colonne étroite du tableau, elle tient en moins de lignes.
 * - Focus : après un rejet ou une annulation écrits, l'action d'où l'on venait est désactivée ; le focus est rendu à
 *   « Détail » de la même ligne, jamais laissé sur la page (ui/Modal.tsx, réponses du 07/12/2026).
 * - Indicateurs « Soldes débiteurs » et « Soldes créditeurs » : hors comptes en écart et soldes repris des anciennes
 *   fiches (encaissements-vue.indicateursEncaissements), ce que leur sous-titre dit ; rien n'est additionné.
 * À valider sur captures : libellés, colonnes, indicateurs, pictogrammes. Pas de signal F112 ; « Banque & recouvrement »
 * n'est pas touché (décisions du 17/12/2026, points 4 et 5).
 */

/** IBAN par groupes de quatre, pour la lecture. */
const ibanLisible = (iban: string): string => iban.replace(/(.{4})(?=.)/g, '$1 ')
/** Motif rendu en milieu de phrase par la désignation du compte : majuscule et point final pour l'afficher seul. */
const enPhrase = (motif: string): string => `${motif.charAt(0).toUpperCase()}${motif.slice(1)}${/[.!?]$/.test(motif) ? '' : '.'}`

const COULEUR_STATUT: Record<StatutEncaissementVu, string | undefined> = {
  enregistre: undefined,
  rapproche: 'sage',
  'annule-rejet': 'rust',
  'annule-erreur': 'rust',
}

const HORS_ECARTS_ET_REPRISES = 'Hors comptes en écart et soldes repris'

/** En-tête et indicateurs ; `onSaisir` null : « Saisir un encaissement » désactivé (aucun syndicat lu, aucun compte ne reçoit). */
function EnTeteEncaissements({ indicateurs, onSaisir }: Readonly<{ indicateurs: IndicateursEncaissements | null; onSaisir: (() => void) | null }>) {
  const exercice = indicateurs?.exercice ?? null
  const encaisse = indicateurs?.encaisseSurLExerciceCentimes ?? null
  return (
    <>
      <PageHead
        eyebrow="Comptabilité & finances"
        title="Encaissements"
        lede="Paiements des copropriétaires, rejets de la banque et annulations pour erreur de saisie."
        actions={
          <button className="btn gold" disabled={!onSaisir} onClick={() => onSaisir?.()}>
            <Icon name="download" />
            Saisir un encaissement
          </button>
        }
      />
      <Kpis
        items={[
          { icon: 'coin', num: encaisse === null ? '—' : eur(encaisse), lbl: 'Encaissé sur l’exercice', sub: exercice ? `Exercice ${exercice.nom}` : 'Aucun exercice ouvert pour ce jour', accent: 'sage' },
          { icon: 'alert', num: eur(indicateurs?.soldesDebiteursCentimes ?? 0), lbl: 'Soldes débiteurs', sub: HORS_ECARTS_ET_REPRISES, accent: 'amber' },
          { icon: 'check', num: eur(indicateurs?.soldesCrediteursCentimes ?? 0), lbl: 'Soldes créditeurs', sub: HORS_ECARTS_ET_REPRISES },
          { icon: 'users', num: indicateurs?.comptesEnEcart ?? 0, lbl: 'Comptes en écart' },
        ]}
      />
    </>
  )
}

function CompteQuiRecoitPanel({ recoit, libelleBanque }: Readonly<{ recoit: CompteQuiRecoit; libelleBanque: string | null }>) {
  return (
    <Panel title="Compte qui reçoit les paiements" sub="Selon le mode de tenue des comptes du mandat" icon="bank">
      {recoit.recoit ? (
        <>
          <p style={STYLE_TEXTE}>
            <b>{libelleBanque ?? recoit.compte.libelle}</b>
            {' · '}
            <span className="mono">{ibanLisible(recoit.compte.iban)}</span>
          </p>
          <p className="muted" style={STYLE_TEXTE}>
            {recoit.journalDejaUtilise
              ? `Compte 512 et journal (numérotation provisoire) : ${recoit.journal.compteEncaissement} · ${recoit.journal.code}, définitifs depuis le premier paiement enregistré.`
              : `Compte 512 et journal proposés (numérotation provisoire) : ${recoit.journal.compteEncaissement} · ${recoit.journal.code}. Ils deviennent définitifs au premier paiement enregistré.`}
          </p>
        </>
      ) : (
        <Alert kind="warn" title="Aucun compte ne reçoit les paiements">
          {enPhrase(recoit.motif)}
        </Alert>
      )}
    </Panel>
  )
}

function ComptesPanel({
  comptes,
  soldes,
  onEncaisser,
}: Readonly<{ comptes: readonly CompteAEncaisser[]; soldes: DonneesEncaissementsLues['etat']['soldes']; onEncaisser: ((compteId: string) => void) | null }>) {
  const soldeDe = (compteId: string): string => {
    const solde = soldes.find((s) => s.compteId === compteId)
    return solde ? eur(solde.soldeCentimes) : '—'
  }
  return (
    <Panel title="Comptes copropriétaires" sub="Solde sur les appels écrits, et ce qui empêche un encaissement" icon="users" flush>
      {comptes.length > 0 ? (
        <DataTable<CompteAEncaisser>
          fiches="Comptes copropriétaires"
          rowKey="compteId"
          rows={comptes}
          columns={[
            { h: 'Compte', render: (c) => <span className="mono">{c.serie}</span> },
            { h: 'Copropriétaire', render: (c) => <b>{c.libelle}</b> },
            { h: 'Solde', render: (c) => <span className="mono">{soldeDe(c.compteId)}</span> },
            { h: 'Dernier encaissement', render: (c) => <span className="mono">{c.dernierEncaissementLe ? dateIsoVersFr(c.dernierEncaissementLe) : '—'}</span> },
            {
              h: 'Encaissement',
              pleineLargeur: true,
              // span.vfx-fiche-valeur : sur la fiche du téléphone, la pastille garde sa largeur (comme tresorerie/ResultatAnalyseReleve.tsx).
              render: (c) => (
                <span className="vfx-fiche-valeur">
                  {c.motifRefus ? (
                    <>
                      <Pill kind="rust" noDot>
                        Refusé
                      </Pill>{' '}
                      {c.motifRefus}
                    </>
                  ) : (
                    <Pill kind="sage" noDot>
                      Possible
                    </Pill>
                  )}
                </span>
              ),
            },
            {
              h: 'Actions',
              render: (c) => (
                <button type="button" className="btn ghost sm" disabled={!onEncaisser || c.motifRefus !== null} onClick={() => onEncaisser?.(c.compteId)}>
                  Encaisser
                </button>
              ),
            },
          ]}
        />
      ) : (
        <EmptyState icon="users" title="Aucun compte copropriétaire" desc="Les comptes du syndicat viennent de la reprise des fiches, sur l’écran « Appels de fonds »." />
      )}
    </Panel>
  )
}

/** Fenêtre ouverte depuis une ligne du tableau. */
export type ActionDeLigne = 'detail' | 'rejet' | 'erreur'

const LIBELLE_REJET = 'Rejet de la banque'
const LIBELLE_ERREUR = 'Annuler la pièce pour erreur de saisie'

/** Espace entre la raison d'une action impossible et le bouton suivant (la classe field-hint n'a de marge qu'au-dessus). */
const STYLE_RAISON = { marginBottom: 6 } as const

/**
 * Bouton d'une action de ligne. Impossible : désactivé, sa raison en texte juste dessous (classe field-hint, celle des
 * indications sous un champ), lisible au clavier, au lecteur d'écran et au toucher, et reliée au bouton par aria-describedby.
 */
function BoutonAction({ libelle, action, idRaison, onClick }: Readonly<{ libelle: string; action: ActionPossible; idRaison: string; onClick: () => void }>) {
  const raison = action.possible ? null : action.raison
  return (
    <>
      <button type="button" className="btn ghost sm" disabled={!action.possible} aria-describedby={raison ? idRaison : undefined} onClick={onClick}>
        {libelle}
      </button>
      {raison && (
        <p id={idRaison} className="field-hint" style={STYLE_RAISON}>
          {raison}
        </p>
      )}
    </>
  )
}

function EncaissementsPanel({
  lignes,
  onAction,
  refDetail,
}: Readonly<{
  lignes: readonly LigneEncaissementVue[]
  onAction: (action: ActionDeLigne, ligne: LigneEncaissementVue) => void
  /** Bouton « Détail » de chaque ligne (retour du focus après une écriture). */
  refDetail: (id: string, bouton: HTMLButtonElement | null) => void
}>) {
  return (
    <Panel title="Encaissements du syndicat" sub="Annulés compris, dans l’ordre des dates" icon="download" flush>
      {lignes.length > 0 ? (
        <DataTable<LigneEncaissementVue>
          fiches="Encaissements du syndicat"
          rowKey="id"
          rows={lignes}
          columns={[
            { h: 'Date', render: (l) => <span className="mono">{dateIsoVersFr(l.date)}</span> },
            { h: 'Pièce n°', render: (l) => <span className="mono">{l.pieceNumero ?? '—'}</span> },
            { h: 'Compte', render: (l) => `${l.serie} · ${l.libelleCompte}` },
            { h: 'Mode et n°', render: (l) => (l.numero ? `${l.mode} · ${l.numero}` : l.mode) },
            { h: 'Montant', render: (l) => <span className="mono">{eur(l.montantCentimes)}</span> },
            { h: 'Imputé', render: (l) => <span className="mono">{eur(l.imputeCentimes)}</span> },
            { h: 'Reste à imputer', render: (l) => <span className="mono">{eur(l.resteAImputerCentimes)}</span> },
            {
              h: 'Statut',
              render: (l) => (
                <Pill kind={COULEUR_STATUT[l.statut]} noDot>
                  {LIBELLES_STATUT[l.statut]}
                </Pill>
              ),
            },
            { h: 'Réimputé', render: (l) => (l.reimputations.length > 0 ? `${l.reimputations.length} fois` : '—') },
            {
              h: 'Actions',
              pleineLargeur: true,
              render: (l) => (
                <>
                  <button type="button" className="btn ghost sm" ref={(bouton) => refDetail(l.id, bouton)} onClick={() => onAction('detail', l)}>
                    Détail
                  </button>{' '}
                  <BoutonAction libelle={LIBELLE_REJET} action={l.rejet} idRaison={`encaissement-${l.id}-raison-rejet`} onClick={() => onAction('rejet', l)} />{' '}
                  <BoutonAction libelle={LIBELLE_ERREUR} action={l.erreurDeSaisie} idRaison={`encaissement-${l.id}-raison-erreur`} onClick={() => onAction('erreur', l)} />
                </>
              ),
            },
          ]}
        />
      ) : (
        <EmptyState icon="download" title="Aucun encaissement" desc="Aucun encaissement saisi pour ce syndicat." />
      )}
    </Panel>
  )
}

/** Fenêtre ouverte : la saisie (compte prérempli), ou une action sur une ligne. */
type Fenetre = { type: 'saisie'; prerempli: Partial<ChampsSaisie> } | { type: ActionDeLigne; ligne: LigneEncaissementVue }

/** Écran du syndicat choisi : lecture de ses tables, panneaux. */
function EncaissementsDuSyndicat({ copro }: Readonly<{ copro: CoproprieteVue }>) {
  const { push } = useToast()
  const lus = useEncaissements(copro.id, copro.mandatId, (message) => push({ kind: 'warn', title: 'Encaissements illisibles', desc: message }))
  const [fenetre, setFenetre] = useState<Fenetre | null>(null)
  const boutonsDetail = useRef(new Map<string, HTMLButtonElement>())
  // Ligne dont un rejet ou une annulation vient d'être écrit : son action d'origine est désactivée, le focus ira sur « Détail ».
  const ligneEcrite = useRef<string | null>(null)
  // Après les effets de fermeture de la fenêtre (qui rend le focus au bouton d'origine, maintenant ou bientôt désactivé).
  useEffect(() => {
    if (fenetre !== null || ligneEcrite.current === null) return
    boutonsDetail.current.get(ligneEcrite.current)?.focus()
    ligneEcrite.current = null
  }, [fenetre])
  const donnees = lus.donnees
  const recoit = donnees
    ? compteQuiRecoit({ modeComptes: donnees.modeComptes, banques: donnees.banques, journauxEcrits: donnees.etat.encaissements.map((e) => e.journal) }, segmentComptableSyndicat(copro.code))
    : null
  const comptes = donnees ? comptesAEncaisser(donnees) : []
  const saisiePossible = recoit?.recoit === true && comptes.some((c) => c.motifRefus === null)
  const lignes = donnees ? lignesEncaissements(donnees) : []
  const fermer = () => setFenetre(null)
  const aAnnuler = fenetre?.type === 'erreur' ? donnees?.etat.encaissements.find((e) => e.id === fenetre.ligne.id) : undefined
  const ecrit = () => {
    lus.relire()
    fermer()
  }
  const ecritSurLaLigne = (ligne: LigneEncaissementVue) => {
    ligneEcrite.current = ligne.id
    lus.relire()
  }
  return (
    <>
      <EnTeteEncaissements indicateurs={donnees ? indicateursEncaissements(donnees, AUJOURDHUI_ISO) : null} onSaisir={saisiePossible ? () => setFenetre({ type: 'saisie', prerempli: {} }) : null} />
      {lus.chargement && (
        <p className="muted" style={STYLE_TEXTE}>
          Chargement…
        </p>
      )}
      {lus.erreur && (
        <Panel title="Encaissements du syndicat" icon="download">
          <p className="muted" style={STYLE_TEXTE}>{`Données illisibles : ${lus.erreur}`}</p>
        </Panel>
      )}
      {donnees && recoit && (
        <>
          <CompteQuiRecoitPanel recoit={recoit} libelleBanque={recoit.recoit ? (donnees.banques.find((b) => b.id === recoit.compte.banqueId)?.libelle ?? null) : null} />
          <ComptesPanel comptes={comptes} soldes={donnees.etat.soldes} onEncaisser={recoit.recoit ? (compteId) => setFenetre({ type: 'saisie', prerempli: { compteId } }) : null} />
          <EncaissementsPanel
            lignes={lignes}
            onAction={(type, ligne) => setFenetre({ type, ligne })}
            refDetail={(id, bouton) => {
              if (bouton) boutonsDetail.current.set(id, bouton)
              else boutonsDetail.current.delete(id)
            }}
          />
        </>
      )}
      {donnees && recoit?.recoit && fenetre?.type === 'saisie' && (
        <SaisieEncaissementModal
          open
          onClose={fermer}
          coproprieteId={copro.id}
          mandatId={copro.mandatId}
          journal={recoit.journal}
          journalDejaUtilise={recoit.journalDejaUtilise}
          comptes={comptes}
          lots={donnees.lots}
          exercices={donnees.exercices}
          lignes={lignes}
          prerempli={fenetre.prerempli}
          onEcrit={ecrit}
          onExerciceOuvert={lus.relire}
        />
      )}
      {donnees && fenetre?.type === 'rejet' && (
        <RejetBanqueModal
          open
          onClose={fermer}
          coproprieteId={copro.id}
          mandatId={copro.mandatId}
          ligne={fenetre.ligne}
          donnees={donnees}
          lignes={lignes}
          onEcrit={() => {
            ecritSurLaLigne(fenetre.ligne)
            fermer()
          }}
          onExerciceOuvert={lus.relire}
        />
      )}
      {donnees && fenetre?.type === 'erreur' && aAnnuler?.traitementId && (
        <AnnulationErreurModal
          open
          onClose={fermer}
          coproprieteId={copro.id}
          mandatId={copro.mandatId}
          ligne={fenetre.ligne}
          pieceId={aAnnuler.traitementId}
          encaissement={aAnnuler}
          exercices={donnees.exercices}
          lots={donnees.lots}
          lignes={lignes}
          onEcrit={() => ecritSurLaLigne(fenetre.ligne)}
          onRessaisir={(prerempli) => setFenetre({ type: 'saisie', prerempli })}
          onExerciceOuvert={lus.relire}
        />
      )}
      <DetailEncaissementModal open={fenetre?.type === 'detail'} onClose={fermer} ligne={fenetre?.type === 'detail' ? fenetre.ligne : null} />
    </>
  )
}

export function EncaissementsReel() {
  const code = useCodeCoproCourant()
  const { copros } = useDonneesLocales()
  const copro = copros.find((candidate) => candidate.code === code)
  if (copro) return <EncaissementsDuSyndicat key={copro.id} copro={copro} />
  return (
    <>
      <EnTeteEncaissements indicateurs={null} onSaisir={null} />
      <Panel title="Encaissements du syndicat" icon="download">
        <p className="muted" style={STYLE_TEXTE}>
          Aucune copropriété choisie.
        </p>
      </Panel>
    </>
  )
}
