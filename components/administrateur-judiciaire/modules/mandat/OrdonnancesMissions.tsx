'use client'

import { useState } from 'react'
import { DOCUMENT_EXPORT_DONNEES } from '@/components/administrateur-judiciaire/data/elements-communs'
import { AssistantMandatModal } from '@/components/administrateur-judiciaire/modules/mandat/composants/AssistantMandatModal'
import { naviguerVers } from '@/components/administrateur-judiciaire/shell/navigation'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { DetailModal, type ChampDetail } from '@/components/administrateur-judiciaire/ui/DetailModal'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { IndicateursMandat, teinteStatutMandat } from '@/components/administrateur-judiciaire/ui/IndicateursMandat'
import { Kpis } from '@/components/administrateur-judiciaire/ui/Kpis'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { useCoproprietesAffichees, type CoproprieteAffichee } from '@/lib/administrateur-judiciaire/db/hooks'
import { joursAvantDateFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { regimeDepuisFondement, type Regime } from '@/lib/administrateur-judiciaire/domain/fondements'
import {
  etiquetteTuileMissionsExpirees,
  situationProrogation,
  texteAlerteMissionsExpirees,
  ventilationMissionsExpirees,
} from '@/lib/administrateur-judiciaire/domain/prorogation-mission'
import { filtrerParCopro } from '@/lib/administrateur-judiciaire/domain/selection-copropriete'
import { estStatutArchive, indicateursDeLaVue } from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { DATE_DU_JOUR_ISO } from '@/lib/administrateur-judiciaire/mode'
import { useCodeCoproCourant } from '@/lib/administrateur-judiciaire/selection'

/**
 * Filtre des puces : toutes les missions, art. 46 (fondement contenant « 46 »), art. 29-1 (contenant « 29-1 »),
 * ou échéance proche / mission expirée / prorogation demandée.
 */
export type FiltreMissions = 'toutes' | 'a46' | 'a29' | 'proche'

/** Puce de filtre : identifiant, libellé et nombre de missions concernées. */
type PuceFiltre = [id: FiltreMissions, libelle: string, nombre: number]

/** Fiche « dossier » d'une mission, affichée dans la DetailModal. */
interface FicheMission {
  title: string
  icon: string
  footnote: string
  fields: ChampDetail[]
}

/** Fondement cité par la note de la fiche, selon le régime reconnu dans le libellé du fondement. */
const FONDEMENT_MISSION_PAR_REGIME: Record<Regime, string> = {
  sj: "l'article 46 du décret du 17 mars 1967 (carence de désignation)",
  ap47: "l'article 47 du décret du 17 mars 1967 (syndicat dépourvu de syndic)",
  ap291: 'les articles 29-1 et suivants de la loi du 10 juillet 1965 (copropriété en difficulté)',
}

/**
 * Note de la fiche d'une mission. Régime non reconnu (fondement vide, mandat ad hoc, administrateur ad hoc de l'art. 49) :
 * les fonctions du syndic ne sont pas citées, la note renvoie à l'ordonnance (réponse du référent métier du 28/12/2026,
 * #1089 · 7 A).
 */
const noteMission = (regime: Regime | null, fondement: string): string => {
  if (regime)
    return `Mission fondée sur ${FONDEMENT_MISSION_PAR_REGIME[regime]}. Le syndic exerce les fonctions des articles 18 à 18-2 de la loi de 1965.`
  const saisi = fondement.trim()
  const debut = saisi ? `Mission fondée sur le fondement indiqué : ${saisi}.` : 'Fondement à compléter.'
  return `${debut} Mission et pouvoirs : ceux que fixe l'ordonnance de désignation.`
}

/** Échéance dans les 90 jours à venir (jour même inclus). */
const estEcheanceProche = (copro: CoproprieteAffichee): boolean => {
  const jours = joursAvantDateFr(copro.echeance)
  return jours != null && jours >= 0 && jours <= 90
}

/**
 * Échéance dépassée : la mission a pris fin sans prorogation. Décision du 08/12/2026, vérification de droit (option C+) :
 * sans ordonnance de prorogation enregistrée, elle reste expirée même si une requête a été déposée à temps. Jour même de
 * l'échéance : non tranché (formule du juge, « au » ou « jusqu'au ») ; la règle actuelle est gardée, la mission est expirée
 * à partir du lendemain.
 */
const estMissionExpiree = (copro: CoproprieteAffichee): boolean => {
  const jours = joursAvantDateFr(copro.echeance)
  return jours != null && jours < 0
}

/**
 * Prorogation demandée : indicateur calculé depuis la demande datée du mandat, et non plus lu dans le statut (décision du
 * 30/11/2026, questions produit, F30), le même que la pastille de la ligne.
 */
const estProrogationDemandee = (copro: CoproprieteAffichee): boolean =>
  indicateursDeLaVue(copro, DATE_DU_JOUR_ISO).includes('prorogation_demandee')

/**
 * Mission suivie : tout mandat sauf « Archivé » (décision du 07/12/2026, réponses du référent métier, #960 · c2 C). Un
 * mandat archivé est terminé : il sort du filtre « Échéance / prorogation » et de son nombre, des chiffres « Échéance la
 * plus proche » et « Mission expirée » et de l'alerte, et son bouton « Convoquer l'AG » ne s'affiche plus (« Demander la
 * prorogation » est retiré de l'écran pour tous les mandats : réponses du référent métier du 14/12/2026, #986 · d1 A). Il
 * reste dans « Toutes », dans le filtre de son article et dans le nombre de mandats par article.
 * Seule la valeur « Archivé » compte : un mandat « Prospect » reste suivi.
 */
const estMissionSuivie = (copro: CoproprieteAffichee): boolean => !estStatutArchive(copro.statut)

/** Filtre « Échéance / prorogation » : mission suivie dont l'échéance est proche ou dépassée, ou la prorogation demandée. */
const estEcheanceOuProrogation = (copro: CoproprieteAffichee): boolean =>
  estMissionSuivie(copro) && (estEcheanceProche(copro) || estMissionExpiree(copro) || estProrogationDemandee(copro))

/**
 * Fiche détail d'une mission. Libellé de la notification selon le régime : art. 62-5 si 29-1, art. 59 si art. 46 ou 47,
 * aucun article si le régime n'est pas reconnu (réponses du référent métier du 18/12/2026, #1021 · c3 A).
 */
const ficheMission = (copro: CoproprieteAffichee): FicheMission => {
  const regime = regimeDepuisFondement(copro.fondement)
  const articleNotification = regime === 'ap291' ? '62-5' : '59'
  return {
    title: copro.nom,
    icon: 'scale',
    footnote: noteMission(regime, copro.fondement),
    fields: [
      {
        k: 'Tribunal',
        v: copro.tribunal,
      },
      {
        k: 'Numéro RG',
        v: copro.rg,
      },
      {
        k: "Date de l'ordonnance",
        v: copro.ordonnance,
      },
      {
        k: 'Durée de la mission',
        v: `${copro.dureeMois} mois`,
      },
      {
        k: 'Échéance',
        v: copro.echeance,
      },
      {
        k: 'Fondement',
        v: copro.fondement,
      },
      {
        k: 'Lots',
        v: `${copro.lots} lots`,
      },
      {
        k: regime === null ? 'Notification' : `Notification (art. ${articleNotification} décret)`,
        v: copro.notifOrdonnance,
      },
      {
        k: 'Motif de la désignation',
        v: copro.motif,
        full: true,
      },
      {
        k: 'Adresse',
        v: copro.adresse,
        full: true,
      },
    ],
  }
}

/**
 * Ordonnances & missions : mandats judiciaires de la base locale (repli démo selon le mode), filtrables par
 * fondement ou par urgence, avec échéances, convocation de l'AG élective, fiche dossier et assistant d'enregistrement
 * d'une ordonnance. Le bouton « Demander la prorogation », qui ne s'affichait que sur une mission expirée sans requête
 * datée, est retiré : il poussait à faire ce que l'alerte déconseille, avec un document figé, le même pour tous les
 * régimes (réponses du référent métier du 14/12/2026, #986 · d1 A). Seule la mission de la copropriété choisie est
 * affichée (puces et indicateurs comptés sur elle) ; sans sélection (écran rendu seul), toutes les missions.
 */
export function OrdonnancesMissionsModule() {
  const { push } = useToast()
  const [fiche, setFiche] = useState<FicheMission | null>(null)
  const [filtre, setFiltre] = useState<FiltreMissions>('toutes')
  const [assistantOuvert, setAssistantOuvert] = useState(false)
  const toutes = useCoproprietesAffichees()
  const copros = filtrerParCopro(toutes, useCodeCoproCourant(), (copro) => copro.code)

  const compterRegime = (regime: Regime) =>
    copros.filter((copro) => regimeDepuisFondement(copro.fondement) === regime).length
  const missionsSuivies = copros.filter(estMissionSuivie)
  const missionsExpirees = missionsSuivies.filter(estMissionExpiree)
  // Décision du 08/12/2026, vérification de droit (option C+) : où en est la requête en prorogation de chaque mission
  // expirée (déposée au greffe avant ou après le terme, ou aucune), pour la tuile et l'alerte.
  const situationsExpirees = missionsExpirees.map((copro) => ({ nom: copro.nom, situation: situationProrogation(copro) }))
  const etiquetteExpirees = etiquetteTuileMissionsExpirees(situationsExpirees.map(({ situation }) => situation))
  const ventilationExpirees = ventilationMissionsExpirees(situationsExpirees.map(({ situation }) => situation))
  const suffixeVentilation = ventilationExpirees ? ` · ${ventilationExpirees}` : ''
  const nomsExpirees = missionsExpirees.map((copro) => copro.nom.replace(/^Copropriété /, '')).join(', ')
  const pluriel = missionsExpirees.length > 1 ? 's' : ''
  const echeanceLaPlusProche: CoproprieteAffichee | undefined = missionsSuivies
    .filter((copro) => {
      const jours = joursAvantDateFr(copro.echeance)
      return jours != null && jours >= 0
    })
    // Les échéances non datées ont été écartées par le filtre : les deux écarts sont des nombres.
    .sort((a, b) => (joursAvantDateFr(a.echeance) ?? 0) - (joursAvantDateFr(b.echeance) ?? 0))[0]
  const missionsFiltrees = copros.filter((copro) =>
    filtre === 'a46'
      ? copro.fondement.includes('46')
      : filtre === 'a29'
        ? copro.fondement.includes('29-1')
        : filtre === 'proche'
          ? estEcheanceOuProrogation(copro)
          : true,
  )
  const puces: PuceFiltre[] = [
    ['toutes', 'Toutes', copros.length],
    ['a46', 'Art. 46 — carence', copros.filter((copro) => copro.fondement.includes('46')).length],
    ['a29', 'Art. 29-1 — difficulté', copros.filter((copro) => copro.fondement.includes('29-1')).length],
    ['proche', 'Échéance / prorogation', copros.filter(estEcheanceOuProrogation).length],
  ]

  return (
    <>
      <PageHead
        eyebrow="Mandat judiciaire"
        title="Ordonnances & missions"
        lede="Désignations prononcées par le Tribunal judiciaire — fondement, périmètre, durée et échéances de chaque mission."
        actions={
          <>
            <button className="btn" onClick={() => push(DOCUMENT_EXPORT_DONNEES)}>
              <Icon name="download" />
              Exporter
            </button>
            <button className="btn gold" onClick={() => setAssistantOuvert(true)}>
              <Icon name="plus" />
              Enregistrer une ordonnance
            </button>
          </>
        }
      />
      {/* Tuiles de cet écran : leur icône garde sa taille quand la mention est longue (aj-correctifs.css ; réponses du
          référent métier du 14/12/2026, #986 · d4 A). */}
      <div className="vfx-tuiles-missions">
        <Kpis
          items={[
            {
              icon: 'scale',
              num: compterRegime('sj') + compterRegime('ap47'),
              lbl: 'Mandats art. 46 et 47',
              sub: `${compterRegime('sj')} syndic judiciaire · ${compterRegime('ap47')} administrateur provisoire`,
              accent: 'sage',
            },
            {
              icon: 'shield',
              num: compterRegime('ap291'),
              lbl: `Mandat${compterRegime('ap291') > 1 ? 's' : ''} art. 29-1`,
              sub: 'Copropriété en difficulté',
              accent: 'amber',
            },
            {
              icon: 'clock',
              num: echeanceLaPlusProche ? `${joursAvantDateFr(echeanceLaPlusProche.echeance)} j` : '·',
              lbl: 'Échéance la plus proche',
              sub: echeanceLaPlusProche ? echeanceLaPlusProche.nom : 'aucune',
              accent: 'amber',
              trend:
                echeanceLaPlusProche && regimeDepuisFondement(echeanceLaPlusProche.fondement) === 'sj'
                  ? {
                      kind: 'warn',
                      label: 'AG à convoquer',
                    }
                  : undefined,
            },
            {
              icon: 'alert',
              num: missionsExpirees.length,
              lbl: `Mission${pluriel} expirée${pluriel}`,
              sub: missionsExpirees.length ? `${nomsExpirees}${suffixeVentilation}` : 'aucune',
              accent: 'rust',
              trend: etiquetteExpirees
                ? {
                    kind: 'bad',
                    label: etiquetteExpirees,
                  }
                : undefined,
            },
          ]}
        />
      </div>
      {missionsExpirees.length > 0 && (
        <Alert
          kind="warn"
          icon="scale"
          title={`Mission${missionsExpirees.length > 1 ? 's' : ''} expirée${missionsExpirees.length > 1 ? 's' : ''} : ${missionsExpirees.map((copro) => copro.nom).join(', ')}`}
        >
          {texteAlerteMissionsExpirees(situationsExpirees)}
        </Alert>
      )}
      {/* Base vide : aucune mission, donc aucune mission expirée (les deux alertes ne coexistent pas). */}
      {toutes.length === 0 && (
        <Alert kind="info" icon="scale" title="Aucun mandat dans la base">
          {"Créer un mandat depuis Fixy (ordonnance déposée) ou l'écran Copropriétés."}
        </Alert>
      )}
      <div
        style={{
          display: 'flex',
          gap: 8,
          marginBottom: 18,
          flexWrap: 'wrap',
        }}
      >
        {puces.map(([id, libelle, nombre]) => (
          <button className={`chip ${filtre === id ? 'active' : ''}`} onClick={() => setFiltre(id)} key={id}>
            {libelle}{' '}
            <span
              style={{
                opacity: 0.6,
              }}
            >
              {nombre}
            </span>
          </button>
        ))}
      </div>
      <Panel flush>
        {missionsFiltrees.map((copro) => {
          const jours = joursAvantDateFr(copro.echeance),
            expiree = jours != null && jours < 0,
            echeanceProche = jours != null && jours >= 0 && jours <= 90,
            suivie = estMissionSuivie(copro)
          return (
            <div
              style={{
                padding: '18px 22px',
                borderBottom: '1px solid var(--line)',
              }}
              key={copro.id}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginBottom: 8,
                }}
              >
                <Pill noDot>{copro.fondement}</Pill>
                <Pill kind={teinteStatutMandat(copro)} noDot>
                  {copro.statut}
                </Pill>
                <IndicateursMandat copro={copro} />
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    color: 'var(--navy-300)',
                  }}
                >
                  {'RG '}
                  {copro.rg}
                </span>
                <div
                  style={{
                    flex: 1,
                  }}
                />
                {/* « Demander la prorogation » retiré (#986 · d1 A, 14/12/2026) : voir l'en-tête du module. */}
                {echeanceProche && !expiree && suivie && (
                  <button
                    className="btn sm"
                    style={{
                      background: 'var(--gold-500)',
                      color: '#1a1a1a',
                      border: 'none',
                    }}
                    onClick={() => {
                      naviguerVers('agElective')
                    }}
                  >
                    {"Convoquer l'AG"}
                  </button>
                )}
                <button className="btn sm ghost" onClick={() => setFiche(ficheMission(copro))}>
                  Ouvrir le dossier
                </button>
              </div>
              <div
                style={{
                  fontFamily: 'Cormorant Garamond, serif',
                  fontSize: 18,
                  fontWeight: 500,
                  marginBottom: 4,
                }}
              >
                {copro.nom}
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--navy-500)',
                }}
              >
                {copro.adresse}
                {' · '}
                {copro.lots}
                {' lots'}
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  marginTop: 8,
                  fontSize: 11.5,
                  color: 'var(--navy-300)',
                  flexWrap: 'wrap',
                }}
              >
                <span>{copro.tribunal}</span>
                <span>
                  {'Ordonnance du '}
                  {copro.ordonnance}
                </span>
                <span>
                  {'Échéance '}
                  {copro.echeance}
                  {jours != null ? ` · ${expiree ? 'expirée' : jours + ' j restants'}` : ''}
                </span>
              </div>
            </div>
          )
        })}
      </Panel>
      <DetailModal
        open={!!fiche}
        onClose={() => setFiche(null)}
        title={fiche?.title}
        icon={fiche?.icon}
        fields={fiche?.fields || []}
        footnote={fiche?.footnote}
      />
      <AssistantMandatModal open={assistantOuvert} onClose={() => setAssistantOuvert(false)} />
    </>
  )
}
