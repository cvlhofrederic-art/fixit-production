'use client'

import { useEffect, useRef, useState } from 'react'
import { Building2, Truck } from 'lucide-react'
import { useSegurosEcran, type ActionsSeguros } from '@/hooks/dashboard/useSegurosEcran'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import type { VueDesSeguros } from '@/lib/btp/seguros-ecran'
import type { CategorieSeguro, ContexteSeguros, SeguroEcran } from '@/lib/btp/seguros-regles'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { rendreLeFocus } from '../commun/focus'
import { Onglets } from '../commun/Onglets'
import { usePatienceEpuisee } from '../commun/useFacturation'
import Avertissements from './Avertissements'
import Entreprise from './Entreprise'
import FenetreAssurance, { type SaisieGardee } from './FenetreAssurance'
import FenetreRenouvellement from './FenetreRenouvellement'
import Indicateurs from './Indicateurs'
import SuppressionAssurance from './SuppressionAssurance'
import { messageDuRefus, nomDeLEcran, type Noms } from './textes'
import { useResponsables, type ResponsableDe } from './useResponsables'
import Vehicules from './Vehicules'

/** Écran Assurances du design final : les polices des véhicules et de la société, avec l'état de chaque renouvellement. */
export default function SegurosFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { contexte, vue, chargement, erreur, recharger, actions } = useSegurosEcran()
  const { responsableDe, enLecture } = useResponsables({ artisan, droits }, isPt)
  const patienceEpuisee = usePatienceEpuisee()
  // Les responsables complètent les cartes : passé un délai, l'écran s'affiche sans eux.
  const pret = !chargement && (patienceEpuisee || !enLecture)
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} rubrique={rubrique} aller={aller} lectureSeule={contexte?.gestion === false}
        sousTitre={isPt ? 'Apólices das viaturas e da empresa, com o estado de cada renovação.' : "Polices des véhicules et de l'entreprise, avec l'état de chaque renouvellement."}
      />
      {!pret && <EnLecture />}
      {pret && erreur && <NonLu erreur={erreur} dejaLu={contexte !== null} recharger={recharger} isPt={isPt} />}
      {pret && contexte?.disponible === false && <Message texte={messageDuRefus('migration_requise', isPt)} />}
      {pret && contexte?.disponible && vue && (
        <Contenu
          contexte={contexte} vue={vue} actions={actions} responsableDe={responsableDe} pays={paysDeLaSociete(artisan, isPt)}
          noms={{ viaturas: contexte.viaturas, societe: artisan.company_name || (isPt ? 'Empresa' : 'Entreprise'), isPt }}
        />
      )}
    </EcranFinal>
  )
}

const Message = ({ texte }: Readonly<{ texte: string }>) => <div className="card"><p className="vazio" role="status">{texte}</p></div>

interface NonLuProps {
  erreur: string
  /** Une lecture d'avant est encore à l'écran, en dessous. */
  dejaLu: boolean
  recharger: () => Promise<void>
  isPt: boolean
}

function NonLu({ erreur, dejaLu, recharger, isPt }: Readonly<NonLuProps>) {
  // Un compte refusé le restera : inutile de lui proposer un nouvel essai.
  if (erreur === 'acces_refuse' || erreur === 'reserve_btp') return <Message texte={messageDuRefus(erreur, isPt)} />
  const perimee = isPt ? 'Não foi possível atualizar a lista: pode estar desatualizada.' : "La liste n'a pas pu être actualisée : elle peut être périmée."
  const nonLue = isPt ? 'Não foi possível carregar os seguros.' : "Les assurances n'ont pas pu être chargées."
  return (
    <div className="card">
      <p className="vazio" role="alert">{dejaLu ? perimee : nonLue}</p>
      <div className="eq-bar"><button type="button" className="btn" onClick={() => { void recharger() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </div>
  )
}

/** Fenêtre ouverte, et son assurance par son identifiant : la liste peut changer dessous. */
type FenetreOuverte =
  | { genre: 'ajout'; categorie: CategorieSeguro; viaturaId?: string }
  | { genre: 'modification' | 'renouvellement' | 'suppression'; id: string }

interface ContenuProps {
  contexte: ContexteSeguros
  vue: VueDesSeguros
  actions: ActionsSeguros
  noms: Noms
  pays: Country
  responsableDe: ResponsableDe
}

function Contenu({ contexte, vue, actions, noms, pays, responsableDe }: Readonly<ContenuProps>) {
  const { isPt } = noms
  const { aujourdhui, gestion, seguros, viaturas } = contexte
  const [onglet, setOnglet] = useState<CategorieSeguro>('vehicule')
  const [fenetre, setFenetre] = useState<FenetreOuverte>()
  const liste = useRef(seguros)
  useEffect(() => {
    if (liste.current === seguros) return
    liste.current = seguros
    // Une assurance supprimée emporte son bouton, qui avait repris le focus à la fermeture de la fenêtre.
    if (document.activeElement === document.body) rendreLeFocus(null)
  }, [seguros])
  // Le serveur rend une liste vide quand il n'a pas pu lire les véhicules : une assurance qui en cite un le trahit.
  const repertoireLu = viaturas.length > 0 || !seguros.some(({ viaturaId }) => viaturaId)
  const ouvrir = (genre: 'modification' | 'renouvellement' | 'suppression') => ({ id }: SeguroEcran) => setFenetre({ genre, id })
  const gestes = gestion ? { renouveler: ouvrir('renouvellement'), modifier: ouvrir('modification'), supprimer: ouvrir('suppression') } : undefined
  const commun = { aujourdhui, noms, gestes }
  return (
    <>
      <Indicateurs contexte={contexte} vue={vue} repertoireLu={repertoireLu} isPt={isPt} />
      <Avertissements contexte={contexte} vue={vue} noms={noms} />
      <Onglets
        genre="boutons" libelle={isPt ? 'Seguros' : 'Assurances'} actif={onglet} onChoisir={setOnglet}
        choix={[
          { id: 'vehicule', libelle: <><Truck className="i" aria-hidden="true" />{isPt ? 'Viaturas' : 'Véhicules'} {repertoireLu && <Alertes nombre={vue.alertes.vehicule} isPt={isPt} />}</> },
          { id: 'societe', libelle: <><Building2 className="i" aria-hidden="true" />{isPt ? 'Empresa' : 'Entreprise'} <Alertes nombre={vue.alertes.societe} isPt={isPt} /></> },
        ]}
      />
      {onglet === 'vehicule' ? (
        <Vehicules
          {...commun} vue={vue} repertoireLu={repertoireLu} responsableDe={responsableDe}
          ajouter={gestion ? (viaturaId) => setFenetre({ genre: 'ajout', categorie: 'vehicule', viaturaId }) : undefined}
        />
      ) : <Entreprise {...commun} seguros={vue.societe} ajouter={gestion ? () => setFenetre({ genre: 'ajout', categorie: 'societe' }) : undefined} />}
      <p className="cap mt">
        {isPt
          ? 'Lembretes por e-mail 30 dias antes, 7 dias antes e no próprio dia da renovação, só para o endereço da conta da empresa.'
          : "Rappels par e-mail 30 jours avant, 7 jours avant et le jour du renouvellement, à la seule adresse du compte de l'entreprise."}
      </p>
      {gestion && <Fenetres fenetre={fenetre} fermer={() => setFenetre(undefined)} contexte={contexte} actions={actions} noms={noms} pays={pays} />}
    </>
  )
}

/** Nombre d'assurances et de véhicules à régler, à côté du nom de l'onglet. */
const Alertes = ({ nombre, isPt }: Readonly<{ nombre: number; isPt: boolean }>) => (
  <span className="sg-n">{nombre}<span className="ax-sr">{isPt ? ' a tratar' : ' à traiter'}</span></span>
)

interface FenetresProps extends Pick<ContenuProps, 'contexte' | 'actions' | 'noms' | 'pays'> {
  fenetre?: FenetreOuverte
  fermer: () => void
}

/** La fenêtre ouverte. Fermée sans enregistrer, elle garde ce qui y a été changé, fiche par fiche. */
function Fenetres({ fenetre, fermer, contexte, actions, noms, pays }: Readonly<FenetresProps>) {
  const [saisies, setSaisies] = useState<Readonly<Record<string, SaisieGardee>>>({})
  if (!fenetre) return null
  const deLaFiche = (cle: string) => ({
    saisie: saisies[cle] ?? {},
    changer: (champs: SaisieGardee) => setSaisies((avant) => ({ ...avant, [cle]: { ...avant[cle], ...champs } })),
    fermer,
  })
  // Une assurance changée rend fausses toutes les saisies commencées sur elle.
  const finir = (...cles: string[]) => () => {
    setSaisies((avant) => Object.fromEntries(Object.entries(avant).filter(([cle]) => !cles.includes(cle))))
    fermer()
  }

  if (fenetre.genre === 'ajout') {
    const { categorie, viaturaId } = fenetre
    const cle = `ajout-${viaturaId ?? categorie}`
    return <FenetreAssurance {...deLaFiche(cle)} categorie={categorie} viaturaId={viaturaId} noms={noms} pays={pays} enregistrer={actions.enregistrer} fini={finir(cle)} />
  }
  const seguro = contexte.seguros.find(({ id }) => id === fenetre.id)
  if (!seguro) return null
  const [cleDeLaFiche, cleDuRenouvellement] = [seguro.id, `renouvellement-${seguro.id}`]
  const commun = { seguro, noms, fini: finir(cleDeLaFiche, cleDuRenouvellement) }
  switch (fenetre.genre) {
    case 'modification':
      return <FenetreAssurance {...commun} {...deLaFiche(cleDeLaFiche)} categorie={seguro.categorie} pays={pays} enregistrer={actions.enregistrer} />
    case 'renouvellement':
      return <FenetreRenouvellement {...commun} {...deLaFiche(cleDuRenouvellement)} aujourdhui={contexte.aujourdhui} renouveler={actions.renouveler} />
    case 'suppression':
      return <SuppressionAssurance {...commun} supprimer={actions.supprimer} fermer={fermer} />
  }
}
