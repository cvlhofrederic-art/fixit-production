'use client'

import { LogOut, Save } from 'lucide-react'
import { useConditionsIntervention } from '@/hooks/dashboard/useConditionsIntervention'
import { useModesDePaiement } from '@/hooks/dashboard/useModesDePaiement'
import { useZonesIntervention } from '@/hooks/dashboard/useZonesIntervention'
import type { Country } from '@/lib/config/companyTypes'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import CarteConditions from '../commun/CarteConditions'
import { conditionsRecues } from '../commun/conditions'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Statut } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { laisserSortir } from '../commun/sortieGardee'
import { usePatienceEpuisee } from '../commun/useFacturation'
import Agenda from './Agenda'
import { BoutonEnregistrer } from './Boutons'
import Design from './Design'
import Indicateurs from './Indicateurs'
import LienReservation from './LienReservation'
import { nomDeLEcran } from './messages'
import Paiement from './Paiement'
import ProfilProfessionnel from './ProfilProfessionnel'
import Securite from './Securite'
import { useFiche, type ReglagesDeLaFiche } from './useFiche'
import { useNonEnregistre } from './useNonEnregistre'
import Zones from './Zones'

interface PerfilFinalProps extends EntreeEcran {
  reglages: ReglagesDeLaFiche
  /** Change la fiche que garde la page. */
  changerLaFiche: (changer: (avant: Artisan | null) => Artisan | null) => void
  initials: string
  pays: Country
  /** Ce compte modifie la fiche de sa société. */
  ficheModifiable: boolean
  /** Le serveur n'a envoyé que le nom et le logo (salarié de terrain) : décidé à la lecture de la fiche. */
  ficheEnTeteSeulement: boolean
  designFinalPermis: boolean
  accepteAuto: boolean
  basculerAcceptation: () => unknown
}

/** Écran Mon profil du design final : ce que portent les documents, la page publique et l'agenda de la société. */
export default function PerfilFinal(props: Readonly<PerfilFinalProps>) {
  return props.ficheEnTeteSeulement ? <ProfilDuSalarie {...props} /> : <ProfilDeLaSociete {...props} />
}

const completerAvec = (changerLaFiche: PerfilFinalProps['changerLaFiche']) => (changements: Partial<Artisan>) => changerLaFiche((avant) => avant && { ...avant, ...changements })

const sousTitreEnLecture = (isPt: boolean): string => (isPt
  ? 'Informações da sua empresa: só o gerente e as contas que ele autorizar as podem alterar'
  : "Informations de votre société : seuls le gérant et les comptes qu'il autorise peuvent les modifier")

/** Salarié de terrain : son mot de passe et son design, et rien de la société qui ne lui soit envoyé. */
function ProfilDuSalarie({ artisan, reglages, changerLaFiche, initials, pays, designFinalPermis, rubrique, aller }: Readonly<PerfilFinalProps>) {
  const isPt = useLocale() === 'pt'
  const fiche = useFiche(reglages, isPt)
  const completer = completerAvec(changerLaFiche)
  return (
    <EcranFinal>
      <EnTeteEcran titre={nomDeLEcran(isPt)} sousTitre={sousTitreEnLecture(isPt)} rubrique={rubrique} aller={aller} lectureSeule />
      <div className="pf-grid">
        <div className="pf-col">
          <ProfilProfessionnel artisan={artisan} initials={initials} pays={pays} fiche={fiche} completer={completer} modifiable={false} enTeteSeulement />
          <Securite />
          <LienReservation artisan={artisan} />
        </div>
        <div className="pf-col"><Design finalPermis={designFinalPermis} /></div>
      </div>
    </EcranFinal>
  )
}

/** Zones reçues avec le tableau de bord d'un membre de l'équipe ; absentes, elles se lisent sur la fiche. */
function zonesRecues(artisan: Artisan): unknown {
  return estSousCompteSociete(artisan) && 'intervention_zones' in artisan ? artisan.intervention_zones ?? null : undefined
}

function ProfilDeLaSociete({
  artisan, reglages, changerLaFiche, initials, pays, ficheModifiable: modifiable, designFinalPermis, accepteAuto, basculerAcceptation, rubrique, aller,
}: Readonly<PerfilFinalProps>) {
  const isPt = useLocale() === 'pt'
  const ficheId = idFicheDocuments(artisan)
  const fiche = useFiche(reglages, isPt)
  const paiement = useModesDePaiement(artisan.id, isPt)
  const zones = useZonesIntervention({ artisanId: ficheId, zonesDeLaSociete: zonesRecues(artisan), copieDuPoste: false, isPt })
  const conditions = useConditionsIntervention({ ficheId, conditionsDeLaSociete: conditionsRecues(artisan) })
  const { toutes, perdues, suite, rester } = useNonEnregistre({ champsNonEnregistres: reglages.champsNonEnregistres, paiement, zones, conditions }, isPt)
  const patienceEpuisee = usePatienceEpuisee()
  const completer = completerAvec(changerLaFiche)

  // L'écran s'ouvre une seule fois, avec tout ce qui se lit à part de la fiche ; une lecture trop longue ne le retient pas.
  const lu = !paiement.loading && (zones.enregistrees !== null || zones.lectureImpossible) && (conditions.pret || conditions.lectureImpossible)
  const pret = lu || patienceEpuisee
  const dites = isPt ? 'Por guardar:' : 'Non enregistré :'
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        sousTitre={modifiable ? sousTitreDuGerant(isPt) : sousTitreEnLecture(isPt)}
        suite={modifiable && toutes.length > 0 && <Statut ton="warn">{`${dites} ${toutes.join(', ')}`}</Statut>}
        actions={modifiable && pret && <BoutonEnregistrer icone={Save} form={fiche.idFormulaire} enCours={fiche.enCours} libelle={isPt ? 'Guardar' : 'Enregistrer'} />}
      />
      {pret ? (
        <>
          <Indicateurs artisan={artisan} pays={pays} paiement={paiement} zones={zones} conditions={conditions} ficheEntiere={modifiable} />
          <div className="pf-grid">
            <div className="pf-col">
              <ProfilProfessionnel artisan={artisan} initials={initials} pays={pays} fiche={fiche} completer={completer} modifiable={modifiable} enTeteSeulement={false} />
              <Securite />
              <LienReservation artisan={artisan} />
              <Paiement paiement={paiement} pays={pays} modifiable={modifiable} />
            </div>
            <div className="pf-col">
              <Agenda fiche={fiche} accepteAuto={accepteAuto} basculerAcceptation={basculerAcceptation} modifiable={modifiable} />
              <Zones zones={zones} pays={pays} modifiable={modifiable} enregistrees={(intervention_zones) => completer({ intervention_zones } as Partial<Artisan>)} />
              <CarteConditions conditions={conditions} modifiable={modifiable} />
              <Design finalPermis={designFinalPermis} />
            </div>
          </div>
        </>
      ) : <EnLecture />}
      {suite && (
        <Fenetre
          suppression avecAnnuler icone={LogOut} couleur="r" ecran={nomDeLEcran(isPt)} titre={isPt ? 'Sair sem guardar?' : 'Quitter sans enregistrer ?'}
          action={isPt ? 'Sair sem guardar' : 'Quitter sans enregistrer'} fermer={rester} valider={() => { rester(); laisserSortir(suite) }}
        >
          <p className="dlg-p">{isPt ? 'Alterações que não foram guardadas:' : "Changements qui n'ont pas été enregistrés :"} <b>{perdues.join(', ')}</b>.</p>
        </Fenetre>
      )}
    </EcranFinal>
  )
}

const sousTitreDuGerant = (isPt: boolean): string => (isPt
  ? 'Dados da empresa, menções legais, segurança e agenda'
  : "Données de l'entreprise, mentions légales, sécurité et agenda")
