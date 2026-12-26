'use client'

import { useCallback, useLayoutEffect, useState } from 'react'
import { useEcranPointage, type DemandeDeSaisie, type OngletPointage } from '@/components/dashboard/btp/pointage/useEcranPointage'
import { useSaisiePointage } from '@/components/dashboard/btp/pointage/useSaisiePointage'
import type { ContextePointage } from '@/lib/btp/pointage-regles'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Onglets } from '../commun/Onglets'
import { usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import Affectations from './Affectations'
import EquipeDuJour from './EquipeDuJour'
import FenetreSaisie from './FenetreSaisie'
import HeuresParJour from './HeuresParJour'
import Historique from './Historique'
import Indicateurs from './Indicateurs'
import { nomDeLEcran } from './lignes'
import MainDOeuvre from './MainDOeuvre'
import Pointer from './Pointer'
import { useQuestion } from './useQuestion'
import { useSuiviDesHeures, type SuiviDesHeures } from './useSuiviDesHeures'

type Entree = EntreeEcran & Pick<EntreeFacturation, 'documents'>
type EtatEcran = ReturnType<typeof useEcranPointage>

/** Écran Pointage des heures du design final : chacun pointe les siennes ; le gérant suit celles de sa société. */
export default function PointageFinal({ saisieDemandee, saisieServie, ...entree }: Readonly<Entree & DemandeDeSaisie>) {
  const isPt = useLocale() === 'pt'
  const ecran = useEcranPointage({ saisieDemandee, saisieServie })
  const { contexte, chargement, erreur, recharger, envoyer, gerant } = ecran
  // Le suivi du gérant se lit après le contexte, qui dit si le compte y a droit.
  const [suiviPret, setSuiviPret] = useState(false)
  const signalerPret = useCallback(() => setSuiviPret(true), [])
  return (
    <EcranFinal pret={!chargement && (!gerant || suiviPret)}>
      <EnTeteEcran titre={nomDeLEcran(isPt)} rubrique={entree.rubrique} aller={entree.aller} />
      {chargement && <EnLecture />}
      {!chargement && !contexte && <NonLu reserve={erreur === 'acces'} recharger={recharger} isPt={isPt} />}
      {contexte && !gerant && <Pointer contexte={contexte} isPt={isPt} envoyer={envoyer} recharger={recharger} />}
      {contexte && gerant && <EspaceDuGerant entree={entree} ecran={ecran} contexte={contexte} signalerPret={signalerPret} isPt={isPt} />}
    </EcranFinal>
  )
}

interface NonLuProps {
  /** Le compte n'a pas droit au module : un nouvel essai n'y changerait rien. */
  reserve: boolean
  recharger: () => Promise<void>
  isPt: boolean
}

function NonLu({ reserve, recharger, isPt }: Readonly<NonLuProps>) {
  if (reserve) return <div className="card"><p className="vazio" role="status">{isPt ? 'Módulo reservado às empresas de construção.' : 'Module réservé aux sociétés du BTP.'}</p></div>
  return (
    <div className="card">
      <p className="vazio" role="alert">{isPt ? 'Não foi possível carregar o registo de horas.' : "Le pointage n'a pas pu être chargé."}</p>
      <div className="eq-bar"><button type="button" className="btn" onClick={() => { void recharger() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </div>
  )
}

const ONGLETS: readonly { id: OngletPointage; pt: string; fr: string }[] = [
  { id: 'pointer', pt: 'Registar ponto', fr: 'Pointer' },
  { id: 'affectations', pt: 'Atribuições', fr: 'Affectations' },
  { id: 'historique', pt: 'Histórico', fr: 'Historique' },
]

interface EspaceDuGerantProps {
  entree: Entree
  ecran: EtatEcran
  contexte: ContextePointage
  signalerPret: () => void
  isPt: boolean
}

/** Écran du gérant et du co-gérant. À part, pour qu'aucun autre compte ne demande les heures de la société. */
function EspaceDuGerant({ entree, ecran, contexte, signalerPret, isPt }: Readonly<EspaceDuGerantProps>) {
  const suivi = useSuiviDesHeures(entree, contexte)
  const patienceEpuisee = usePatienceEpuisee()
  const pret = !suivi.enLecture || patienceEpuisee
  useLayoutEffect(() => {
    if (pret) signalerPret()
  }, [pret, signalerPret])

  const { onglet, setOnglet, envoyer, recharger, saisieHistorique, saisieHistoriqueServie, affectationsNonEnregistrees, setAffectationsNonEnregistrees } = ecran
  // Tenue ici et non dans l'onglet : passer sur un autre ne perd pas une saisie commencée.
  const formulaire = useSaisiePointage({
    ajouter: suivi.ajouter, membres: suivi.fiches.membres, chantiers: suivi.fiches.chantiers, saisieDemandee: saisieHistorique, saisieServie: saisieHistoriqueServie,
  })
  const { demander, fenetre } = useQuestion({ titre: isPt ? 'Atribuições por guardar' : 'Affectations non enregistrées', action: isPt ? 'Sair sem guardar' : 'Quitter sans enregistrer', isPt })
  const changerOnglet = async (choisi: OngletPointage) => {
    if (choisi === onglet) return
    if (affectationsNonEnregistrees && !await demander(isPt ? 'As alterações às atribuições ainda não foram guardadas e serão perdidas.' : "Les changements d'affectations ne sont pas encore enregistrés et seront perdus.")) return
    setOnglet(choisi)
  }
  return (
    <>
      {pret ? <Indicateurs suivi={suivi} isPt={isPt} /> : <EnLecture />}
      {pret && (
        <div className="eq-tabs">
          <Onglets
            libelle={isPt ? 'Vista' : 'Vue'} genre="vue" actif={onglet} onChoisir={(id) => { void changerOnglet(id) }}
            choix={ONGLETS.map(({ id, pt, fr }) => ({ id, libelle: isPt ? pt : fr }))}
          />
        </div>
      )}
      {pret && onglet === 'pointer' && <Suivi suivi={suivi} voirChantier={entree.ouvrirChantier} isPt={isPt} />}
      <Pointer visible={pret && onglet === 'pointer'} numeros={suivi.numeros} contexte={contexte} isPt={isPt} envoyer={envoyer} recharger={recharger} />
      {pret && onglet === 'affectations' && (
        <Affectations
          artisan={entree.artisan} contexte={contexte} pays={paysDeLaSociete(entree.artisan, isPt)} numeros={suivi.numeros} envoyer={envoyer} onModifie={recharger}
          signalerNonEnregistre={setAffectationsNonEnregistrees} isPt={isPt}
        />
      )}
      {pret && onglet === 'historique' && (suivi.lue
        ? <Historique suivi={suivi} saisir={formulaire.ouvrir} isPt={isPt} />
        : <SuiviNonLu relire={suivi.relire} isPt={isPt} />)}
      {pret && onglet === 'historique' && formulaire.ouverte && <FenetreSaisie formulaire={formulaire} numeros={suivi.numeros} />}
      {fenetre}
    </>
  )
}

function SuiviNonLu({ relire, isPt }: Readonly<{ relire: () => Promise<unknown>; isPt: boolean }>) {
  return (
    <div className="card">
      <p className="vazio" role="alert">{isPt ? 'Não foi possível carregar os registos de horas.' : "Les pointages n'ont pas pu être chargés."}</p>
      <div className="eq-bar"><button type="button" className="btn" onClick={() => { void relire() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </div>
  )
}

interface SuiviProps {
  suivi: SuiviDesHeures
  voirChantier?: (id: string) => void
  isPt: boolean
}

/** Heures par jour, main-d'œuvre du mois et équipe du dernier jour : rien tant que personne n'a pointé. */
function Suivi({ suivi, voirChantier, isPt }: Readonly<SuiviProps>) {
  if (!suivi.lue) return <SuiviNonLu relire={suivi.relire} isPt={isPt} />
  if (suivi.pointages.length === 0) return null
  return (
    <>
      <div className="es-r2">
        <HeuresParJour suivi={suivi} isPt={isPt} />
        <MainDOeuvre suivi={suivi} isPt={isPt} />
      </div>
      <EquipeDuJour suivi={suivi} voirChantier={voirChantier} isPt={isPt} />
    </>
  )
}
