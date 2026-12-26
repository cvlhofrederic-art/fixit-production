'use client'

import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useInventaireOutillage, useSelectionOutils, type InventaireOutillage } from '@/hooks/dashboard/useInventaireOutillage'
import { useActionsOutillage, useOutillage, type ActionsOutillage } from '@/hooks/dashboard/useOutillage'
import {
  SAISIE_VERIFICATION_VIDE, useVerificationOutillage, type SaisieVerification, type VerificationOutillage,
} from '@/hooks/dashboard/useVerificationOutillage'
import { brouillonNeuf, type BrouillonOutil } from '@/lib/btp/outillage-ecran'
import type { PointOutillage } from '@/lib/btp/outillage-emplacements'
import type { ContexteOutillage, OutilEcran, TypeOutil } from '@/lib/btp/outillage-regles'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { ficheDuChantier } from '../commun/ficheDuChantier'
import { Onglets } from '../commun/Onglets'
import { usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useObrasDecrites } from '../commun/useObrasDecrites'
import Adresses from './Adresses'
import FenetreElement from './FenetreElement'
import FenetrePoint, { POINT_VIDE, type SaisieDuPoint } from './FenetrePoint'
import { FenetreChargement, FenetreDechargement, FenetreDeplacement } from './FenetresDeplacement'
import { SupprimerElement, SupprimerPoint } from './FenetresSuppression'
import FenetreVerification from './FenetreVerification'
import Historique from './Historique'
import Indicateurs, { type FicheDe } from './Indicateurs'
import { avecNomsCourts, lieuDisparu, messageDuRefus, nomDeLEcran, nomDuGroupe, reponsesPossibles, texteDuLieu, type Lieux } from './lignes'
import ListeDesOutils from './ListeDesOutils'
import { usePersonnel, type Personnel } from '../commun/usePersonnel'
import Vehicules from './Vehicules'
import Verifications from './Verifications'

type OutillageFinalProps = EntreeEcran & Pick<EntreeFacturation, 'documents'>

/** Écran Outils et véhicules du design final : la vérification du vendredi, et l'inventaire pour qui le tient. */
export default function OutillageFinal({ artisan, documents, droits, rubrique, aller, ouvrirChantier }: Readonly<OutillageFinalProps>) {
  const isPt = useLocale() === 'pt'
  const { contexte, chargement, erreur, recharger, envoyer } = useOutillage()
  const actions = useActionsOutillage({ envoyer, recharger })
  const { obras, numeros, chantiers, enLecture: obrasEnLecture } = useObrasDecrites({ artisan, droits, documents })
  const personnel = usePersonnel({ artisan, droits }, obras)
  const patienceEpuisee = usePatienceEpuisee()
  // Numéros, chefs et métiers complètent l'écran : passé un délai, il s'affiche sans eux.
  const pret = !chargement && (patienceEpuisee || (!obrasEnLecture && !personnel.enLecture))
  const ficheDe: FicheDe = (id) => {
    const chantier = chantiers.get(id)
    return chantier && ficheDuChantier(chantier, { isPt, voir: ouvrirChantier })
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran titre={nomDeLEcran(isPt)} rubrique={rubrique} aller={aller} />
      {!pret && <EnLecture />}
      {pret && !contexte && <NonLu erreur={erreur} recharger={recharger} isPt={isPt} />}
      {pret && contexte && !contexte.disponible && <Message texte={messageDuRefus('migration_requise', isPt)} />}
      {pret && contexte?.disponible && (
        <Contenu contexte={contexte} actions={actions} recharger={recharger} numeros={numeros} ficheDe={ficheDe} personnel={personnel} />
      )}
    </EcranFinal>
  )
}

const Message = ({ texte }: Readonly<{ texte: string }>) => <div className="card"><p className="vazio" role="status">{texte}</p></div>

interface NonLuProps {
  erreur: string | null
  recharger: () => Promise<void>
  isPt: boolean
}

function NonLu({ erreur, recharger, isPt }: Readonly<NonLuProps>) {
  // Un compte refusé le restera : inutile de lui proposer un nouvel essai.
  if (erreur === 'acces_refuse' || erreur === 'reserve_btp') return <Message texte={messageDuRefus(erreur, isPt)} />
  return (
    <div className="card">
      <p className="vazio" role="alert">{isPt ? 'Não foi possível carregar as ferramentas.' : "L'outillage n'a pas pu être chargé."}</p>
      <div className="eq-bar"><button type="button" className="btn" onClick={() => void recharger()}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </div>
  )
}

// ── Onglets ──────────────────────────────────────────────────────────────────

const ONGLETS = [
  { id: 'verification', pt: 'Verificação de sexta-feira', fr: 'Vérification du vendredi', gestion: false },
  { id: 'outils', pt: 'Ferramentas', fr: 'Outils', gestion: true },
  { id: 'vehicules', pt: 'Viaturas', fr: 'Véhicules', gestion: true },
  { id: 'adresses', pt: 'Locais', fr: 'Adresses', gestion: true },
  { id: 'historique', pt: 'Histórico', fr: 'Historique', gestion: false },
] as const
type Onglet = (typeof ONGLETS)[number]['id']

/** La fenêtre ouverte, une seule à la fois : la fiche d'un véhicule laisse la place à celle qu'elle ouvre. */
type FenetreOuverte =
  | { genre: 'verification'; chantierId: string }
  | { genre: 'element'; type: TypeOutil; element?: OutilEcran }
  | { genre: 'deplacement'; ids: readonly string[] }
  | { genre: 'chargement' | 'dechargement' | 'suppression'; element: OutilEcran }
  | { genre: 'point' | 'suppressionPoint'; point?: PointOutillage }

/** Ce qui a été saisi puis fermé sans enregistrer : la fenêtre rouverte le rend. */
interface Saisies {
  verifications: Readonly<Record<string, SaisieVerification>>
  elements: Readonly<Partial<Record<TypeOutil, BrouillonOutil>>>
  point: SaisieDuPoint
}
const AUCUNE_SAISIE: Saisies = { verifications: {}, elements: {}, point: POINT_VIDE }

interface ContenuProps {
  contexte: ContexteOutillage
  actions: ActionsOutillage
  recharger: () => Promise<void>
  numeros: ReadonlyMap<string, string>
  ficheDe: FicheDe
  personnel: Personnel
}

function Contenu({ contexte: lu, actions, recharger, numeros, ficheDe, personnel }: Readonly<ContenuProps>) {
  const isPt = useLocale() === 'pt'
  const contexte = useMemo(() => avecNomsCourts(lu), [lu])
  const inventaire = useInventaireOutillage(contexte, isPt, { nomDuGroupe, texteDuLieu })
  const verification = useVerificationOutillage(contexte)
  const selection = useSelectionOutils(inventaire.filtres)
  const [choisi, setOnglet] = useState<Onglet>('verification')
  const [fenetre, setFenetre] = useState<FenetreOuverte>()
  const [saisies, setSaisies] = useState(AUCUNE_SAISIE)
  const lieux: Lieux = { contexte, parId: inventaire.parId, isPt }
  // Le lieu filtré a été supprimé, ici ou par un autre : la liste resterait vide sans dire pourquoi.
  if (lieuDisparu(inventaire.filtreLieu, lieux)) inventaire.setFiltreLieu('')
  const onglets = ONGLETS.filter(({ gestion }) => contexte.gestion || !gestion)
  // Un compte qui perd la gestion pendant qu'il regarde l'inventaire revient à la vérification.
  const onglet = onglets.find(({ id }) => id === choisi)?.id ?? 'verification'

  const nouveau = (type: TypeOutil) => setFenetre({ genre: 'element', type })
  const modifier = (element: OutilEcran) => setFenetre({ genre: 'element', type: element.type, element })
  return (
    <>
      <Indicateurs lieux={lieux} verification={verification} numeros={numeros} ficheDe={ficheDe} />
      <div className="eq-tabs">
        <Onglets
          libelle={isPt ? 'Vista' : 'Vue'} genre="vue" actif={onglet} onChoisir={setOnglet}
          choix={onglets.map(({ id, pt, fr }) => ({ id, libelle: isPt ? pt : fr }))}
        />
      </div>
      {onglet === 'verification' && (
        <Verifications
          contexte={contexte} verification={verification} numeros={numeros} chefDe={personnel.chefDe} isPt={isPt}
          verifier={(chantierId) => setFenetre({ genre: 'verification', chantierId })}
        />
      )}
      {onglet === 'outils' && (
        <ListeDesOutils
          lieux={lieux} inventaire={inventaire} selection={selection} ajouter={() => nouveau('outil')} modifier={modifier}
          deplacer={() => setFenetre({ genre: 'deplacement', ids: selection.ids })} supprimer={(element) => setFenetre({ genre: 'suppression', element })}
        />
      )}
      {onglet === 'vehicules' && (
        <Vehicules
          lieux={lieux} viaturas={inventaire.viaturas} metierDe={personnel.metierDe} ajouter={() => nouveau('vehicule')} modifier={modifier}
          charger={(element) => setFenetre({ genre: 'chargement', element })}
        />
      )}
      {onglet === 'adresses' && (
        <Adresses
          lieux={lieux} ajouter={() => setFenetre({ genre: 'point' })} modifier={(point) => setFenetre({ genre: 'point', point })}
          supprimer={(point) => setFenetre({ genre: 'suppressionPoint', point })}
        />
      )}
      {onglet === 'historique' && <Historique verifications={contexte.verifications} numeros={numeros} isPt={isPt} />}
      {fenetre && (
        <Fenetres
          fenetre={fenetre} setFenetre={setFenetre} saisies={saisies} setSaisies={setSaisies} lieux={lieux} inventaire={inventaire}
          verification={verification} numeros={numeros} actions={actions} recharger={recharger} deplaces={selection.vider} montrerVehicules={() => setOnglet('vehicules')}
        />
      )}
    </>
  )
}

// ── Fenêtres ─────────────────────────────────────────────────────────────────

interface FenetresProps extends Pick<ContenuProps, 'actions' | 'recharger' | 'numeros'> {
  fenetre: FenetreOuverte
  setFenetre: (fenetre?: FenetreOuverte) => void
  saisies: Saisies
  setSaisies: Dispatch<SetStateAction<Saisies>>
  lieux: Lieux
  inventaire: InventaireOutillage
  verification: VerificationOutillage
  /** La sélection est partie : plus rien n'est coché. */
  deplaces: () => void
  montrerVehicules: () => void
}

function Fenetres({ fenetre, ...ecran }: Readonly<FenetresProps>) {
  const { setFenetre, saisies, setSaisies, lieux, inventaire, actions } = ecran
  const { enregistrer, retirer, deplacer, enregistrerPoint, supprimerPoint } = actions
  const fermer = () => setFenetre(undefined)
  const garderElement = (elements: Saisies['elements']) => setSaisies((s) => ({ ...s, elements: { ...s.elements, ...elements } }))
  switch (fenetre.genre) {
    case 'verification': return <VerificationDuChantier chantierId={fenetre.chantierId} {...ecran} />
    case 'element': {
      const { type, element } = fenetre
      const neuf = type === 'outil' ? inventaire.brouillonDesFiltres() : brouillonNeuf()
      return (
        <FenetreElement
          type={type} element={element} nouveau={saisies.elements[type] ?? neuf} lieux={lieux} enregistrer={enregistrer} fermer={fermer}
          setNouveau={(brouillon) => garderElement({ [type]: brouillon })}
          ajoute={() => {
            garderElement({ [type]: undefined })
            // Ajouté depuis les outils par sa catégorie, un véhicule n'y paraît pas : l'écran passe où il se trouve.
            if (type === 'vehicule') ecran.montrerVehicules()
          }}
          changerDeType={(autre, brouillon) => {
            garderElement({ [type]: undefined, [autre]: brouillon })
            setFenetre({ genre: 'element', type: autre })
          }}
          decharger={(viatura) => setFenetre({ genre: 'dechargement', element: viatura })}
          supprimer={(viatura) => setFenetre({ genre: 'suppression', element: viatura })}
        />
      )
    }
    case 'deplacement': return <FenetreDeplacement ids={fenetre.ids} deplaces={ecran.deplaces} lieux={lieux} deplacer={deplacer} fermer={fermer} />
    case 'chargement': return <FenetreChargement viatura={fenetre.element} lieux={lieux} deplacer={deplacer} fermer={fermer} />
    case 'dechargement': return <FenetreDechargement viatura={fenetre.element} lieux={lieux} deplacer={deplacer} fermer={fermer} />
    case 'suppression': return <SupprimerElement element={fenetre.element} lieux={lieux} retirer={retirer} fermer={fermer} />
    case 'point': return (
      <FenetrePoint
        point={fenetre.point} nouveau={saisies.point} setNouveau={(point) => setSaisies((s) => ({ ...s, point }))}
        enregistrerPoint={enregistrerPoint} fermer={fermer}
      />
    )
    case 'suppressionPoint': return fenetre.point && <SupprimerPoint point={fenetre.point} lieux={lieux} supprimerPoint={supprimerPoint} fermer={fermer} />
  }
}

function VerificationDuChantier({
  chantierId, setFenetre, saisies, setSaisies, lieux: { contexte }, verification, numeros, actions, recharger,
}: Readonly<Omit<FenetresProps, 'fenetre'> & { chantierId: string }>) {
  const chantier = contexte.chantiers.find(({ id }) => id === chantierId)
  // La liste relue ne contient plus ce chantier : il est terminé, ou affecté à un autre.
  if (!chantier) return null
  const garder = (suite: SetStateAction<SaisieVerification>) => setSaisies((s) => {
    const avant = s.verifications[chantierId] ?? SAISIE_VERIFICATION_VIDE
    return { ...s, verifications: { ...s.verifications, [chantierId]: typeof suite === 'function' ? suite(avant) : suite } }
  })
  const outils = verification.outilsDuChantier(chantierId)
  const gardee = saisies.verifications[chantierId] ?? SAISIE_VERIFICATION_VIDE
  return (
    <FenetreVerification
      chantier={chantier} outils={outils} nomViatura={verification.nomViatura} numero={numeros.get(chantierId)}
      vendredi={contexte.vendredi} saisie={{ ...gardee, reponses: reponsesPossibles(gardee.reponses, outils) }} setSaisie={garder} valider={actions.valider}
      terminer={(enregistree) => {
        if (enregistree) garder(SAISIE_VERIFICATION_VIDE)
        setFenetre(undefined)
      }}
      fermer={() => {
        setFenetre(undefined)
        // Entre-temps, un autre a pu déplacer un outil ou vérifier ce chantier.
        void recharger()
      }}
    />
  )
}
