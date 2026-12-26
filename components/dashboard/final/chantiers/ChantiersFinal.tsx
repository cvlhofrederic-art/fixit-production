'use client'

import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactElement, type RefObject } from 'react'
import { HardHat, Plus, RefreshCw } from 'lucide-react'
import { useFicheChantier, type FicheChantier } from '@/hooks/dashboard/useFicheChantier'
import type { FiltreChantiers } from '@/lib/btp/liste-chantiers'
import type { FacturePainel } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { caParChantier } from '@/lib/rentabilite/ca-chantier'
import { BarreOutils, Filtres, Recherche } from '../commun/BarreOutils'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { compte, INSECABLE } from '../commun/formats'
import { donneeOuManque, phraseDuManque } from '../commun/manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import DetailDuChantier from './DetailDuChantier'
import FenetresDesChantiers from './FenetresDesChantiers'
import IndicateursDesChantiers from './IndicateursDesChantiers'
import { correspond, duFiltre, texteDe, type FenetreDemandee, type LigneChantier } from './lignes'
import ListeDesChantiers from './ListeDesChantiers'
import { useChantiersDecrits } from './useChantiersDecrits'

interface EntreeChantiersFinal extends EntreeEcran, Omit<EntreeFacturation, 'artisan'> {
  /** La recherche de la page demande un nouveau chantier ; `creationServie` lui dit que c'est fait. */
  creationDemandee: boolean
  creationServie: () => void
  /** Chantier qu'un autre écran demande de montrer ; `chantierServi` lui dit que c'est fait. */
  chantierDemande: string | null
  chantierServi: () => void
}

const FILTRES: readonly { id: FiltreChantiers; pt: string; fr: string }[] = [
  { id: 'Tous', pt: 'Todas', fr: 'Tous' }, { id: 'En cours', pt: 'Em curso', fr: 'En cours' },
  { id: 'En attente', pt: 'Pendentes', fr: 'En attente' }, { id: 'Terminés', pt: 'Concluídas', fr: 'Terminés' },
]

/** Écran Chantiers du design final : où en est chaque chantier, ce qu'il rapporte et ce qui s'y rattache. */
export default function ChantiersFinal(entree: Readonly<EntreeChantiersFinal>) {
  const { artisan, droits, rubrique, aller, creationDemandee, creationServie, chantierDemande, chantierServi, ...page } = entree
  const isPt = useLocale() === 'pt'
  const documents = page.documents as FacturePainel[]
  const { ecran, chantiers, toutes, aujourdhui, depenses, coutsDe, autresEmployesDe } = useChantiersDecrits({ artisan, droits, documents, isPt })
  const patienceEpuisee = usePatienceEpuisee()
  const { lues, repondu } = useFacturation({ artisan, ...page }, patienceEpuisee)
  const { documentsLies, lus, enChargement } = ecran.documents
  const liste = useListe(chantiers, (chantier) => texteDe(chantier, isPt))
  const { filtre, recherche, visibles, carte, ouverts, basculer, vise, montrer } = liste

  const modifiable = droits.modifie('chantiers')
  // Tenue par l'écran : une fenêtre refermée garde sa saisie.
  const fiche = useFicheChantier({ isPt, chantiers: ecran, garderSaisies: true, surCreation: montrer })
  const { fenetre, ouvrir, fermer } = useFenetre(fiche)
  const servirLaCreation = useEffectEvent(() => {
    // Une fenêtre déjà ouverte reste : la vider perdrait ce qui n'y est pas enregistré.
    if (modifiable && !fenetre) ouvrir({ genre: 'creation' })
    creationServie()
  })
  useEffect(() => { if (creationDemandee) servirLaCreation() }, [creationDemandee])
  const pret = useUneFoisVrai(patienceEpuisee || (repondu && !ecran.enLecture && !enChargement))
  const factures = useMemo(
    () => donneeOuManque(droits.ouvre('factures'), lues, caParChantier(documents, chantiers)), [droits, lues, documents, chantiers],
  )
  const documentsDe = (id: string) => {
    const lies = documentsLies[id] ?? []
    // Les devis sans les factures, ou l'inverse : ceux qui sont là se montrent, mais « aucun » serait faux.
    const permis = [droits.ouvre('devis'), droits.ouvre('factures')]
    return donneeOuManque(lies.length > 0 ? permis.some(Boolean) : permis.every(Boolean), lus.documents, lies)
  }

  const servirLeChantier = useEffectEvent((id: string) => {
    // Un chantier supprimé entre-temps, ou que ce compte ne reçoit pas : la liste reste comme elle est.
    if (chantiers.some((chantier) => chantier.id === id)) montrer(id)
    chantierServi()
  })
  useEffect(() => { if (chantierDemande && pret) servirLeChantier(chantierDemande) }, [chantierDemande, pret])

  const actifs = chantiers.filter(({ actif }) => actif).length
  const nouveau = modifiable && (
    <button type="button" className="btn btn-y" onClick={() => ouvrir({ genre: 'creation' })}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova obra' : 'Nouveau chantier'}</button>
  )
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Obras' : 'Chantiers'} sousTitre={sousTitre(pret && ecran.lue && !ecran.coupee ? actifs : undefined, modifiable, isPt)}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
      />
      {!pret && <EnLecture />}
      {pret && chantiers.length === 0 && <AucunChantier lue={ecran.lue} relire={() => { void ecran.relire() }} modifiable={modifiable} nouveau={nouveau} isPt={isPt} />}
      {pret && chantiers.length > 0 && (
        <>
          {modifiable && actifs > 0 && <IndicateursDesChantiers chantiers={toutes === true ? chantiers : toutes} facture={factures} aujourdhui={aujourdhui} voir={montrer} />}
          <div className="card list" ref={carte}>
            <BarreOutils>
              <Recherche
                libelle={isPt ? 'Pesquisar uma obra' : 'Rechercher un chantier'} invite={isPt ? 'Pesquisar uma obra…' : 'Rechercher un chantier…'}
                valeur={recherche} onChanger={liste.rechercher}
              />
              <Filtres
                libelle={isPt ? 'Filtrar obras' : 'Filtrer les chantiers'} actif={filtre} onChoisir={liste.filtrer}
                choix={FILTRES.map(({ id, pt, fr }) => ({ id, libelle: isPt ? pt : fr, nombre: ecran.coupee ? undefined : duFiltre(chantiers, id).length }))}
              />
              {nouveau}
            </BarreOutils>
            <ListeDesChantiers
              chantiers={visibles} filtre={`${filtre}|${recherche}`} ouverts={ouverts} vise={vise}
              gestes={modifiable ? {
                basculer, changerStatut: ecran.changerStatut,
                detailDe: (chantier) => (
                  <DetailDuChantier
                    chantier={chantier} couts={coutsDe(chantier)} autresEmployes={autresEmployesDe(chantier)} ouvrirFenetre={ouvrir}
                    documents={documentsDe(chantier.id)} documentsDeLaPage={documents} associable={droits.modifie('devis')}
                  />
                ),
              } : undefined}
            />
            {visibles.length === 0 && <EtatVide />}
            {ecran.coupee && <p className="vazio">{phraseDuManque('incomplète', isPt)}</p>}
          </div>
        </>
      )}
      <FenetresDesChantiers
        demande={fenetre} ecran={ecran} chantiers={chantiers} fiche={fiche} depenses={depenses} documentsDeLaPage={documents} artisan={artisan} droits={droits}
        fermer={fermer}
      />
    </EcranFinal>
  )
}

/** « Gestion de vos chantiers : 9 actifs » ; sans la liste entière, le nombre ne se dit pas. */
function sousTitre(actifs: number | undefined, modifiable: boolean, isPt: boolean): string {
  const [pt, fr] = modifiable ? ['Gestão das suas obras', 'Gestion de vos chantiers'] : ['As suas obras', 'Vos chantiers']
  if (actifs === undefined) return isPt ? pt : fr
  return isPt ? `${pt}: ${compte(actifs, 'ativa', 'ativas', true)}` : `${fr}${INSECABLE}: ${compte(actifs, 'actif', 'actifs', false)}`
}

interface AucunChantierProps { lue: boolean; relire: () => void; modifiable: boolean; nouveau: false | ReactElement; isPt: boolean }

function AucunChantier({ lue, relire, modifiable, nouveau, isPt }: Readonly<AucunChantierProps>) {
  if (!lue) {
    return (
      <EtatVide carte icone={HardHat} titre={phraseDuManque('non lue', isPt)}>
        <button type="button" className="btn btn-y" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      </EtatVide>
    )
  }
  if (!modifiable) {
    return (
      <EtatVide
        carte icone={HardHat} titre={isPt ? 'Nenhuma obra atribuída' : 'Aucun chantier attribué'}
        phrase={isPt ? 'Se achar que é um erro, avise o seu responsável.' : "Si vous pensez que c'est une erreur, prévenez votre responsable."}
      />
    )
  }
  return <EtatVide carte icone={HardHat} titre={isPt ? 'Nenhuma obra' : 'Aucun chantier'} phrase={isPt ? 'Registe a sua primeira obra' : 'Créez votre premier chantier'}>{nouveau}</EtatVide>
}

/** Vrai dès la première fois : une relecture (ouvrir une fenêtre relit devis et employés) n'efface pas l'écran déjà montré. */
function useUneFoisVrai(valeur: boolean): boolean {
  const [vrai, setVrai] = useState(valeur)
  if (valeur && !vrai) setVrai(true)
  return vrai || valeur
}

/** La fenêtre ouverte ; celles qui montrent la fiche d'un chantier l'ouvrent avec elles. */
function useFenetre(fiche: FicheChantier) {
  const [fenetre, setFenetre] = useState<FenetreDemandee>()
  return {
    fenetre,
    ouvrir: (demande: FenetreDemandee) => {
      if (demande.genre === 'creation') fiche.ouvrirCreation()
      if (demande.genre === 'modification') fiche.ouvrirModification(demande.chantier.fiche)
      setFenetre(demande)
    },
    fermer: () => setFenetre(undefined),
  }
}

/** Espace gardé au-dessus d'une ligne trop haute pour tenir au milieu. */
const MARGE_DU_HAUT = 16

/** Amène au milieu de l'écran le chantier demandé, sa ligne dépliée ; le clavier repart de sa flèche. */
function useDefilementVers(carte: RefObject<HTMLElement | null>, vise: { id: string } | undefined) {
  useEffect(() => {
    if (!vise) return
    const detail = carte.current?.querySelector(`tr[data-for="${CSS.escape(vise.id)}"]`)
    const ligne = detail?.previousElementSibling
    const zone = carte.current?.closest('.v5-ct')
    if (!detail || !ligne || !zone) return
    const { top: haut } = ligne.getBoundingClientRect()
    const cadre = zone.getBoundingClientRect()
    const reste = cadre.height - (detail.getBoundingClientRect().bottom - haut)
    // Seule la zone de l'écran défile : scrollIntoView ferait aussi glisser la page derrière elle.
    zone.scrollTop += haut - cadre.top - Math.max(MARGE_DU_HAUT, reste / 2)
    ligne.querySelector<HTMLElement>('.exp')?.focus({ preventScroll: true })
  }, [carte, vise])
}

/** Ce que la liste montre : le filtre, la recherche, les lignes dépliées et le chantier qu'on vient de demander. */
function useListe(chantiers: readonly LigneChantier[], texteDuChantier: (chantier: LigneChantier) => string) {
  const [filtre, filtrer] = useState<FiltreChantiers>('Tous')
  const [recherche, rechercher] = useState('')
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(new Set())
  const [vise, setVise] = useState<{ id: string }>()
  const carte = useRef<HTMLDivElement>(null)
  useDefilementVers(carte, vise)
  const duStatut = duFiltre(chantiers, filtre)
  const visibles = recherche.trim() ? duStatut.filter((chantier) => correspond(texteDuChantier(chantier), recherche)) : duStatut
  return {
    filtre, filtrer, recherche, rechercher, ouverts, visibles, carte, vise: vise?.id,
    basculer: (id: string) => setOuverts((avant) => new Set(avant.has(id) ? [...avant].filter((autre) => autre !== id) : [...avant, id])),
    montrer: (id: string) => {
      filtrer('Tous')
      rechercher('')
      setOuverts((avant) => new Set([...avant, id]))
      setVise({ id })
    },
  }
}
