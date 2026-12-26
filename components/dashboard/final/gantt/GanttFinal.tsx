'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CalendarRange, HardHat, Layers, Plus, RefreshCw, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { usePlanningObras } from '@/hooks/dashboard/usePlanningObras'
import type { FacturePainel } from '@/lib/btp/painel'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import { BarreOutils, Filtres } from '../commun/BarreOutils'
import { couleursDesChantiers } from '../commun/couleurs-chantiers'
import { echelleDesMois, jourDecale, type Echelle } from '../commun/echelle'
import { EcranFinal, EnLecture, EnTeteEcran, LienEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { compte, INSECABLE, nomCourt, nomDuMois } from '../commun/formats'
import { couleur } from '../commun/Frise'
import { phraseDuManque, type Manque } from '../commun/manque'
import { entrerFrise } from '../commun/mouvement'
import { usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useObrasDecrites } from '../commun/useObrasDecrites'
import { usePersonnel } from '../commun/usePersonnel'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import AvancementDesTaches from './AvancementDesTaches'
import FenetreTache from './FenetreTache'
import IndicateursDuPlanning from './IndicateursDuPlanning'
import { aSesDates, chantiersDuPlanning, estDatee, nomDeLEcran, tachesDecrites, type ChantierDate, type Tache } from './lignes'
import PlanningDesChantiers from './PlanningDesChantiers'
import PlanningDUnChantier from './PlanningDUnChantier'
import { useFormulaireTache } from './useFormulaireTache'

interface GanttFinalProps extends EntreeEcran, Pick<EntreeFacturation, 'documents'> {
  /** Chantier montré seul à l'ouverture ; sans lui, tous les chantiers. */
  chantierVoulu?: string
}

/** Mois montrés au moins, tous chantiers ensemble. */
const MOIS = 7

/** Écran Planning Gantt du design final : les chantiers datés, les tâches de chacun et leur avancement. */
export default function GanttFinal({ artisan, documents, droits, rubrique, aller, ouvrirChantier, chantierVoulu }: Readonly<GanttFinalProps>) {
  const isPt = useLocale() === 'pt'
  const { chantiers, dates, taches, manque, aujourdhui, planning, personnel, pret, relire } = useDonneesDuPlanning({ artisan, droits, documents }, isPt)
  const vue = useVue(dates, chantierVoulu, pret)
  const { seul } = vue
  const { montrees, manqueDesTaches } = tachesMontrees(seul, taches, manque)
  const modifiable = droits.modifie('chantiers')
  const [fenetreOuverte, setFenetreOuverte] = useState(false)
  const formulaire = useFormulaireTache({ userId: artisan.id, isPt, devisParLeServeur: estSousCompteSociete(artisan), planning, chantiers: dates, aujourdhui })
  const planifier = modifiable && dates.length > 0 ? () => { formulaire.ouvrir(seul); setFenetreOuverte(true) } : undefined
  const gestes = useGestes(planning, modifiable, isPt)
  const echelle = echelleDeTous(dates, taches, aujourdhui)
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} sousTitre={sousTitre(seul, echelle, isPt)} rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={pret && planifier && (
          <button type="button" className="btn btn-y" onClick={planifier}><Plus className="i" aria-hidden="true" />{isPt ? 'Tarefa' : 'Tâche'}</button>
        )}
      />
      {!pret && <EnLecture />}
      {pret && chantiers.length === 0 && manque === 'non lue' && <NonLu relire={relire} isPt={isPt} />}
      {pret && (chantiers.length > 0 || manque !== 'non lue') && (
        <>
          {dates.length > 0 && <ChoixDuChantier chantiers={dates} total={manque === 'incomplète' ? undefined : dates.length} actif={seul?.id ?? ''} choisir={vue.choisir} isPt={isPt} />}
          {!manqueDesTaches && montrees.length > 0 && <IndicateursDuPlanning taches={montrees} unSeul={!!seul} aujourdhui={aujourdhui} voir={ouvrirChantier} />}
          {seul
            ? (
              <PlanningDUnChantier
                chantier={seul} taches={montrees} manque={manqueDesTaches} equipe={personnel.equipeDe(seul.id)} aujourdhui={aujourdhui} carte={vue.carte}
                tourner={dates.length > 1 ? vue.tourner : undefined} ouvrirChantier={ouvrirChantier} planifier={planifier}
              />
            )
            : <PlanningDesChantiers chantiers={dates} taches={taches} echelle={echelle} aujourdhui={aujourdhui} carte={vue.carte} choisir={vue.montrerSeul} />}
          {!seul && (dates.length === 0 || dates.length < chantiers.length) && <SansDates nombre={chantiers.length - dates.length} partiel={manque === 'incomplète'} aller={droits.ouvre('chantiers') ? aller : undefined} isPt={isPt} />}
          {(!seul || montrees.length > 0) && (
            <AvancementDesTaches taches={montrees} manque={manqueDesTaches} unSeul={!!seul} filtre={seul?.id ?? ''} metierDuNom={personnel.metierDuNom} gestes={gestes} />
          )}
        </>
      )}
      {fenetreOuverte && (
        <FenetreTache
          formulaire={formulaire} chantiers={dates} ouvrirChantier={ouvrirChantier} fermer={() => setFenetreOuverte(false)}
          surCreation={(id) => { if (seul) vue.choisir(id) }}
        />
      )}
    </EcranFinal>
  )
}

// ── Données ──────────────────────────────────────────────────────────────────

/** Chantiers en cours ou en attente et leurs tâches, tels que ce compte peut les voir ; `manque` : ce qui n'a pas été lu. */
function useDonneesDuPlanning({ artisan, droits, documents }: Pick<GanttFinalProps, 'artisan' | 'droits' | 'documents'>, isPt: boolean) {
  const lues = useObrasDecrites({ artisan, droits, documents: documents as FacturePainel[] })
  const { obras, toutesLesObras, aujourdhui } = lues
  const planning = usePlanningObras({ userId: artisan.id, authUserId: artisan.user_id })
  const personnel = usePersonnel({ artisan, droits }, obras)
  const patienceEpuisee = usePatienceEpuisee()
  const pret = useUneFoisVrai(patienceEpuisee || !(lues.enLecture || planning.loading || personnel.enLecture))

  const chantiers = useMemo(
    () => chantiersDuPlanning(lues.chantiers.values(), { couleurs: couleursDesChantiers(obras), pays: paysDeLaSociete(artisan, isPt) }),
    [lues.chantiers, obras, artisan, isPt],
  )
  const dates = chantiers.filter(aSesDates)
  // Un compte qui ne gère pas les chantiers les reçoit sans leurs tâches : la copie de ce navigateur ne vaut pas mieux.
  const taches = toutesLesObras === 'ferme' ? [] : tachesDecrites(planning.sousTaches, chantiers, new Date())
  const manque = toutesLesObras === true ? undefined : toutesLesObras
  const relire = () => { void Promise.all([lues.relire(), planning.relire()]) }
  return { chantiers, dates, taches, manque, aujourdhui, planning, personnel, pret, relire }
}

/** Du premier mois commencé au dernier, aujourd'hui compris. */
function echelleDeTous(chantiers: readonly ChantierDate[], taches: readonly Tache[], aujourdhui: Date) {
  const bornes = [aujourdhui, ...[...chantiers, ...taches.filter(estDatee)].flatMap(({ debut, fin }) => [debut, fin])].map(Number)
  return echelleDesMois(new Date(Math.min(...bornes)), new Date(Math.max(...bornes)), MOIS)
}

function sousTitre(seul: ChantierDate | undefined, { debut, jours }: Echelle, isPt: boolean): ReactNode {
  if (seul) return isPt ? 'Uma obra de cada vez, semana a semana' : 'Un chantier à la fois, semaine par semaine'
  const fin = jourDecale(debut, jours - 1)
  const debutDePhrase = isPt ? 'Vista geral das obras: ' : `Vue d'ensemble des chantiers${INSECABLE}: `
  return <>{debutDePhrase}<span>{nomDuMois(debut, isPt)}</span>{' → '}<span>{nomDuMois(fin, isPt)}</span>{` ${fin.getFullYear()}`}</>
}

/** Tâches de la vue, et pourquoi il en manquerait : une liste coupée rend entiers les chantiers qu'elle garde, un seul a donc toutes les siennes. */
function tachesMontrees(seul: ChantierDate | undefined, taches: readonly Tache[], manque: Manque | undefined) {
  if (!seul) return { montrees: taches, manqueDesTaches: manque }
  return { montrees: taches.filter(({ chantier }) => chantier.id === seul.id), manqueDesTaches: manque === 'incomplète' ? undefined : manque }
}

// ── Vue ──────────────────────────────────────────────────────────────────────

/** Attente avant que la frise d'un autre chantier se dessine : son contenu vient d'arriver. */
const ARRIVEE = 40
/** Espace gardé au-dessus des chantiers quand on en choisit un depuis la frise. */
const MARGE_DU_HAUT = 84

/** Tous les chantiers, ou un seul ; un chantier qui quitte le planning rend la vue de tous. */
function useVue(chantiers: readonly ChantierDate[], voulu: string | undefined, pret: boolean) {
  const [choisi, setChoisi] = useState(voulu ?? '')
  const [demande, setDemande] = useState<{ id: string }>()
  const carte = useRef<HTMLElement>(null)
  const rang = chantiers.findIndex(({ id }) => id === choisi)
  const seul = rang < 0 ? undefined : chantiers[rang]
  useArriveeDeLaFrise(carte, seul?.id ?? '', pret)
  useRetourEnHaut(carte, demande)
  return {
    seul, carte, choisir: setChoisi,
    /** Depuis la frise, loin sous les choix : l'écran y remonte et le clavier suit. */
    montrerSeul: (id: string) => {
      setChoisi(id)
      setDemande({ id })
    },
    tourner: (sens: number) => setChoisi(chantiers[(rang + sens + chantiers.length) % chantiers.length].id),
  }
}

/** La frise se redessine quand elle montre autre chose ; à l'ouverture, l'entrée de l'écran s'en charge. */
function useArriveeDeLaFrise(carte: RefObject<HTMLElement | null>, vue: string, pret: boolean) {
  const montree = useRef<string>(undefined)
  useEffect(() => {
    if (!pret) return
    if (montree.current !== undefined && montree.current !== vue && carte.current) entrerFrise(carte.current, ARRIVEE)
    montree.current = vue
  }, [carte, vue, pret])
}

function useRetourEnHaut(carte: RefObject<HTMLElement | null>, demande: { id: string } | undefined) {
  useEffect(() => {
    const ecran = demande && carte.current?.closest('.view')
    const choix = ecran?.querySelector('.pg-esc')
    const zone = ecran?.closest('.v5-ct')
    // Seule la zone de l'écran défile : scrollIntoView ferait aussi glisser la page derrière elle.
    if (choix && zone) zone.scrollTop += choix.getBoundingClientRect().top - zone.getBoundingClientRect().top - MARGE_DU_HAUT
    choix?.querySelector<HTMLElement>('.on')?.focus({ preventScroll: true })
  }, [carte, demande])
}

interface ChoixProps { chantiers: readonly ChantierDate[]; total?: number; actif: string; choisir: (id: string) => void; isPt: boolean }

/** Tous les chantiers, ou un seul ; un triangle marque ceux dont la fin est passée. */
function ChoixDuChantier({ chantiers, total, actif, choisir, isPt }: Readonly<ChoixProps>) {
  const tous = { id: '', libelle: <><Layers className="i" aria-hidden="true" />{isPt ? 'Todas as obras' : 'Tous les chantiers'}</>, nombre: total }
  const choix = chantiers.map(({ id, numero, titre, couleur: teinte, enRetard }) => ({
    id, titre,
    libelle: (
      <>
        <i className="pg-dot" style={couleur(teinte)} />{numero && <b>{numero}</b>}<em>{nomCourt(titre)}</em>
        {/* Nommé, plutôt qu'un texte caché : posé hors de la rangée qui défile, il élargirait la page au téléphone. */}
        {enRetard && <TriangleAlert className="i pg-al" role="img" aria-label={isPt ? 'fora do prazo' : 'hors délai'} />}
      </>
    ),
  }))
  return <BarreOutils classe="pg-esc"><Filtres classe="pg-cs" libelle={isPt ? 'Obras a mostrar' : 'Chantiers à afficher'} choix={[tous, ...choix]} actif={actif} onChoisir={choisir} /></BarreOutils>
}

// ── Gestes ───────────────────────────────────────────────────────────────────

/** Avancer et supprimer une tâche ; rien pour un compte qui ne gère pas les chantiers. */
function useGestes({ avancer, supprimer }: Pick<ReturnType<typeof usePlanningObras>, 'avancer' | 'supprimer'>, modifiable: boolean, isPt: boolean) {
  if (!modifiable) return undefined
  return {
    avancer,
    supprimer: ({ id, nom }: Tache) => {
      supprimer(id)
      toast.success(`${isPt ? 'Tarefa eliminada:' : 'Tâche supprimée :'} ${nom}`)
    },
  }
}

// ── Ce qui manque ────────────────────────────────────────────────────────────

function NonLu({ relire, isPt }: Readonly<{ relire: () => void; isPt: boolean }>) {
  return (
    <EtatVide carte icone={CalendarRange} titre={phraseDuManque('non lue', isPt)}>
      <button type="button" className="btn btn-y" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
    </EtatVide>
  )
}

/**
 * Un chantier sans dates ne se dessine pas : le dire, et mener là où elles se remplissent. `nombre` : 0 si aucun chantier
 * n'attend ; `partiel` : la liste est coupée, il y en a peut-être d'autres.
 */
function SansDates({ nombre, partiel, aller, isPt }: Readonly<{ nombre: number; partiel: boolean; aller?: EntreeEcran['aller']; isPt: boolean }>) {
  const auMoins = isPt ? 'Pelo menos ' : 'Au moins '
  const chantiers = `${partiel ? auMoins : ''}${compte(nombre, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt)}`
  const absents = isPt ? `${chantiers} sem data de início ou de fim, fora deste planeamento.` : `${chantiers} sans date de début ou de fin, hors de ce planning.`
  const aucun = isPt ? 'O planeamento mostra as obras com data de início e de fim.' : 'Le planning montre les chantiers qui ont une date de début et de fin.'
  return (
    <div className="mt">
      <EtatVide carte titre={nombre > 0 ? absents : aucun}>
        {aller && <LienEcran className="btn btn-sm" vers="chantiers" aller={aller}><HardHat className="i" aria-hidden="true" />{isPt ? 'Abrir Obras' : 'Ouvrir Chantiers'}</LienEcran>}
      </EtatVide>
    </div>
  )
}
