'use client'

import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { ChevronDown, Clock, HardHat, RefreshCw } from 'lucide-react'
import { flushSync } from 'react-dom'
import { useLocale } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { EcranFinal, EnLecture, EnTeteEcran, LienEcran, type Aller } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { rendreLeFocus } from '../commun/focus'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { animer } from '../commun/mouvement'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import CarteDeChantier from './CarteDeChantier'
import Comparatif, { ancreDe } from './Comparatif'
import DetailDuChantier from './DetailDuChantier'
import FenetreCouts from './FenetreCouts'
import Graphiques from './Graphiques'
import Indicateurs from './Indicateurs'
import type { LigneRentabilite } from './lignes'
import { useCoutsHoraires } from './useCoutsHoraires'
import { useRentabilidade, type EntreeRentabilidade, type Rentabilidade } from './useRentabilidade'

/** Écran Rentabilité des chantiers du design final : ce que chaque chantier rapporte, et ce qu'il a coûté. */
export default function RentabilidadeFinal(entree: Readonly<EntreeRentabilidade>) {
  const { artisan, droits, rubrique, aller, ouvrirChantier } = entree
  const isPt = useLocale() === 'pt'
  const { couts, enregistrer } = useCoutsHoraires(artisan.id)
  const donnees = useRentabilidade(entree, couts)
  const [fenetre, setFenetre] = useState(false)
  const pret = useUneFoisVrai(donnees.pret)
  const lectureSeule = !droits.modifie('rentabilite')
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Rentabilidade das obras' : 'Rentabilité des chantiers'}
        sousTitre={isPt ? 'Orçamento previsto vs realizado' : 'Budget prévu vs réalisé'}
        rubrique={rubrique} aller={aller} lectureSeule={lectureSeule}
        actions={<button type="button" className="btn" onClick={() => setFenetre(true)}><Clock className="i" aria-hidden="true" />{isPt ? 'Custos horários' : 'Coûts horaires'}</button>}
      />
      {!pret && <EnLecture />}
      {/* Un compte sans les chantiers peut en recevoir quelques-uns, sans leurs montants : aucun compte ne serait juste. */}
      {pret && (estManque(donnees.chantiers) || donnees.lignes.length === 0
        ? <RienAMontrer {...donnees} aller={aller} isPt={isPt} />
        : <Comptes {...donnees} coutOuvrier={couts.ouvrier} voirChantier={ouvrirChantier} aller={aller} isPt={isPt} />)}
      {fenetre && <FenetreCouts couts={couts} enregistrer={enregistrer} lectureSeule={lectureSeule} fermer={() => setFenetre(false)} />}
    </EcranFinal>
  )
}

// ── Rien à montrer ───────────────────────────────────────────────────────────

const RAISONS: Readonly<Record<Manque, { pt: string; fr: string }>> = {
  ferme: { pt: 'A rentabilidade calcula-se a partir das obras, às quais a sua conta não tem acesso.', fr: "La rentabilité se calcule à partir des chantiers, auxquels votre compte n'a pas accès." },
  'non lue': { pt: 'As obras não foram carregadas.', fr: "Les chantiers n'ont pas été chargés." },
  incomplète: { pt: 'As obras não foram carregadas por inteiro.', fr: "Les chantiers n'ont pas été chargés en entier." },
}

function RienAMontrer({ chantiers, relire, aller, isPt }: Readonly<Pick<Rentabilidade, 'chantiers' | 'relire'> & { aller: Aller; isPt: boolean }>) {
  if (estManque(chantiers)) {
    return (
      <EtatVide carte icone={HardHat} titre={phraseDuManque(chantiers, isPt)} phrase={RAISONS[chantiers][isPt ? 'pt' : 'fr']}>
        {chantiers !== 'ferme' && <button type="button" className="btn btn-y" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>}
      </EtatVide>
    )
  }
  const versLesChantiers = <LienEcran vers="chantiers" aller={aller} className="btn btn-y"><HardHat className="i" aria-hidden="true" />{isPt ? 'Ver as obras' : 'Voir les chantiers'}</LienEcran>
  if (chantiers === 0) {
    return (
      <EtatVide
        carte icone={HardHat} titre={isPt ? 'Nenhuma obra' : 'Aucun chantier'}
        phrase={isPt ? 'Crie as suas obras para ver a rentabilidade de cada uma.' : 'Créez vos chantiers pour voir ce que chacun rapporte.'}
      >
        {versLesChantiers}
      </EtatVide>
    )
  }
  return (
    <EtatVide
      carte icone={HardHat} titre={isPt ? 'Nenhum valor registado' : 'Aucun montant enregistré'}
      phrase={isPt ? 'Indique o preço das suas obras, as horas ou as despesas.' : 'Renseignez le prix de vos chantiers, les heures ou les dépenses.'}
    >
      {versLesChantiers}
    </EtatVide>
  )
}

// ── Les comptes ──────────────────────────────────────────────────────────────

/** Durée du surlignage de la ligne visée. */
const SURLIGNAGE = 1600

type ComptesProps = Rentabilidade & { coutOuvrier: number; voirChantier?: (id: string) => void; aller: Aller; isPt: boolean }

function Comptes({ lignes, totaux, chantiersCoupes, aRattacher, objectif, pays, coutOuvrier, voirChantier, aller, relire, isPt }: Readonly<ComptesProps>) {
  const detail = useDetail()
  const { vise, viser } = useLigneVisee()
  const ouverte = lignes.find(({ chantier }) => chantier.id === detail.ouvert)
  const nonLue = lignes.some(({ resultat }) => resultat === 'non lue')
  return (
    <>
      <Indicateurs totaux={totaux} nombre={lignes.length} objectif={objectif} isPt={isPt} />
      {nonLue && (
        <p className="vazio">
          {isPt ? 'Alguns dados não foram carregados.' : "Certaines données n'ont pas été chargées."}{' '}
          <button type="button" className="btn" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
        </p>
      )}
      {ouverte && (
        // Une clé par chantier : les hypothèses de l'un ne passent pas à l'autre.
        <DetailDuChantier key={ouverte.chantier.id} ligne={ouverte} coutOuvrier={coutOuvrier} pays={pays} carte={detail.carte} demande={detail.demande} fermer={detail.fermer} isPt={isPt} />
      )}
      <Graphiques lignes={lignes} voirChantier={voirChantier} isPt={isPt} />
      <Comparatif
        lignes={lignes} coupee={chantiersCoupes} aRattacher={aRattacher} objectif={objectif} vise={vise} ouvrir={detail.ouvrir} aller={aller} isPt={isPt}
      />
      <Cartes lignes={lignes} ouvrir={detail.ouvrir} comparer={viser} isPt={isPt} />
    </>
  )
}

/**
 * Fait défiler l'écran, et lui seul : scrollIntoView ferait aussi glisser la page derrière lui. Ce n'est pas `montrerLeDetail`
 * (commun) : celui-là suppose un détail posé après sa liste et ne bouge pas s'il se voit ; ici la fiche s'ouvre au-dessus de tout
 * ce qui l'appelle, et le même geste centre aussi une ligne du tableau.
 */
function defilerVers(element: HTMLElement | null, auMilieu: boolean): void {
  const zone = element?.closest('.v5-ct')
  if (!element || !zone) return
  const cadre = zone.getBoundingClientRect()
  const { top, height } = element.getBoundingClientRect()
  zone.scrollTop += top - cadre.top - (auMilieu ? Math.max(0, (cadre.height - height) / 2) : 0)
}

/** Le chantier dont le détail est ouvert. L'écran s'y rend ; à la fermeture, le clavier repart de ce qui l'avait ouvert. */
function useDetail(): { ouvert?: string; demande: string; carte: RefObject<HTMLElement | null>; ouvrir: (id: string) => void; fermer: () => void } {
  const [demande, setDemande] = useState<{ id: string; fois: number }>()
  const carte = useRef<HTMLElement>(null)
  const depart = useRef<Element | null>(null)
  useEffect(() => {
    if (!demande) return
    defilerVers(carte.current, false)
    carte.current?.focus({ preventScroll: true })
  }, [demande])
  return {
    ouvert: demande?.id, demande: `${demande?.id} ${demande?.fois}`, carte,
    ouvrir: (id) => {
      depart.current = document.activeElement
      setDemande((avant) => ({ id, fois: (avant?.fois ?? 0) + 1 }))
    },
    fermer: () => {
      flushSync(() => setDemande(undefined))
      rendreLeFocus(depart.current)
    },
  }
}

/** Ligne du tableau que montre le lien d'une carte : l'écran s'y rend, puis la ligne reste surlignée un instant. */
function useLigneVisee() {
  const [vise, setVise] = useState<{ id: string; surligne: boolean } | null>(null)
  const eteindre = useEffectEvent(() => setVise((avant) => avant && { ...avant, surligne: false }))
  useEffect(() => {
    if (!vise?.surligne) return
    const ligne = document.getElementById(ancreDe(vise.id))
    defilerVers(ligne, true)
    ligne?.focus({ preventScroll: true })
    const minuteur = setTimeout(eteindre, SURLIGNAGE)
    return () => clearTimeout(minuteur)
  }, [vise])
  return { vise, viser: (id: string) => setVise({ id, surligne: true }) }
}

/** Au téléphone, cinq cartes d'abord s'il y en a plus de six. */
const CARTES_DU_TELEPHONE = 5
const ASSEZ_POUR_TOUTES = 6

interface CartesProps { lignes: readonly LigneRentabilite[]; ouvrir: (id: string) => void; comparer: (id: string) => void; isPt: boolean }

function Cartes({ lignes, ouvrir, comparer, isPt }: Readonly<CartesProps>) {
  const [toutes, setToutes] = useState(false)
  const grille = useRef<HTMLDivElement>(null)
  const courte = !toutes && lignes.length > ASSEZ_POUR_TOUTES
  const reste = lignes.length - CARTES_DU_TELEPHONE
  const montrerTout = () => {
    flushSync(() => setToutes(true))
    const ajoutees = Array.from(grille.current?.children ?? []).slice(CARTES_DU_TELEPHONE)
    ajoutees.slice(0, 8).forEach((carte, i) => animer(carte, [{ opacity: 0, transform: 'translate(0,14px)' }, { opacity: 1, transform: 'none' }], { delay: i * 45, duration: 520 }))
    // Le bouton a disparu : la lecture reprend à la première carte ajoutée.
    ajoutees[0]?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true })
  }
  return (
    <>
      <div className={classes('rn-grid', courte && 'curta')} ref={grille}>
        {lignes.map((ligne) => (
          <CarteDeChantier key={ligne.chantier.id} ligne={ligne} ouvrir={() => ouvrir(ligne.chantier.id)} comparer={() => comparer(ligne.chantier.id)} isPt={isPt} />
        ))}
      </div>
      {courte && (
        <button type="button" className="btn tc-bt" onClick={montrerTout}>
          <ChevronDown className="i" aria-hidden="true" /><span>{isPt ? `Mostrar mais ${reste}` : `Afficher ${reste} de plus`}</span>
        </button>
      )}
    </>
  )
}
