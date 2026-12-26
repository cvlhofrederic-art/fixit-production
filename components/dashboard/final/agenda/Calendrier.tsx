'use client'

import { useEffect, useRef, type RefObject } from 'react'
import { CalendarClock, ChevronLeft, ChevronRight, Flag, HardHat, MapPin, Phone, Users } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { decalerPeriode, joursDeLaSemaine, type VueAgenda } from '@/lib/btp/agenda-regles'
import { NOMS_JOURS } from '@/lib/btp/calendrier-obra'
import { Carte } from '../commun/Carte'
import { INSECABLE, jourMois, jourMoisAnnee, moisEtAnnee, rangDansLaSemaine } from '../commun/formats'
import { animer, entrerAgenda } from '../commun/mouvement'
import type { GrilleProps } from './DuJour'
import GrilleHoraire from './GrilleHoraire'
import GrilleMois from './GrilleMois'

/** Attente avant que la grille d'une autre période se dessine : son contenu vient d'arriver. */
const ARRIVEE = 60

/** Le calendrier : un jour, une semaine ou un mois, et sa légende. */
export default function Calendrier({ donnees, bulles, creer }: Readonly<Omit<GrilleProps, 'ouvrirLeJour'>>) {
  const { isPt, vue, reference, aujourdhui, setReference, setVue, periodeLue, erreur, invite, voitLesChantiers, pret } = donnees
  const carte = useRef<HTMLElement>(null)
  useArriveeDeLaGrille(carte, `${vue} ${periode(vue, reference)}`, pret && periodeLue)
  const ouvrirLeJour = (jour: string) => { setReference(jour); setVue('day') }
  const grille = { donnees, bulles, creer, ouvrirLeJour }
  return (
    <Carte
      ref={carte} className="ag-card" fort titre={titreDeLaPeriode(vue, reference, isPt)}
      droite={(
        <div className="cal-nav">
          {!periodeLue && !erreur && <span className="cap" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</span>}
          <button type="button" className="icon-btn sm" aria-label={isPt ? 'Anterior' : 'Précédent'} onClick={() => setReference(decalerPeriode(vue, reference, -1))}>
            <ChevronLeft className="i" aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setReference(aujourdhui)}>{isPt ? 'Hoje' : "Aujourd'hui"}</button>
          <button type="button" className="icon-btn sm" aria-label={isPt ? 'Seguinte' : 'Suivant'} onClick={() => setReference(decalerPeriode(vue, reference, 1))}>
            <ChevronRight className="i" aria-hidden="true" />
          </button>
        </div>
      )}
    >
      {/* Une période qui n'a pas pu être lue ne se dessine pas vide : on la croirait libre. */}
      {!periodeLue && erreur && <p className="vazio">{isPt ? 'Este período não foi carregado.' : "Cette période n'a pas été chargée."}</p>}
      {(periodeLue || !erreur) && (vue === 'month' ? <GrilleMois {...grille} /> : <GrilleHoraire {...grille} jours={vue === 'week' ? joursDeLaSemaine(reference) : [reference]} />)}
      <Legende isPt={isPt} reservations={!invite} chantiers={voitLesChantiers} />
    </Carte>
  )
}

const periode = (vue: VueAgenda, reference: string): string => {
  if (vue === 'month') return reference.slice(0, 7)
  return vue === 'week' ? joursDeLaSemaine(reference)[0] : reference
}

/** « Semaine du 21/12 au 27/12/2026 », « Mercredi, 23/12/2026 », « Décembre 2026 ». */
function titreDeLaPeriode(vue: VueAgenda, reference: string, isPt: boolean): string {
  const date = dateDeCle(reference)
  if (vue === 'month') return moisEtAnnee(date, isPt)
  if (vue === 'day') {
    const nom = NOMS_JOURS[isPt ? 'pt' : 'fr'][(rangDansLaSemaine(date) + 1) as keyof typeof NOMS_JOURS.fr]
    return `${nom.charAt(0).toUpperCase()}${nom.slice(1)}, ${jourMoisAnnee(date)}`
  }
  const jours = joursDeLaSemaine(reference)
  const [debut, fin] = [jourMois(dateDeCle(jours[0])), jourMoisAnnee(dateDeCle(jours[6]))]
  return isPt ? `Semana de ${debut} a ${fin}` : `Semaine du ${debut} au ${fin}`
}

/** Le calendrier revient avec sa grille quand il montre une autre période, une fois lue ; à l'ouverture, l'entrée de l'écran s'en charge. */
function useArriveeDeLaGrille(carte: RefObject<HTMLElement | null>, montre: string, pret: boolean) {
  const montree = useRef<string>(undefined)
  useEffect(() => {
    if (!pret) return
    if (montree.current !== undefined && montree.current !== montre && carte.current) {
      animer(carte.current, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 460 })
      entrerAgenda(carte.current, ARRIVEE)
    }
    montree.current = montre
  }, [carte, montre, pret])
}

function Legende({ isPt, reservations, chantiers }: Readonly<{ isPt: boolean; reservations: boolean; chantiers: boolean }>) {
  return (
    <div className="legend ag-leg">
      <span><Users className="i" aria-hidden="true" />{isPt ? 'Reunião' : 'Réunion'}</span>
      <span><MapPin className="i" aria-hidden="true" />{isPt ? 'Reunião presencial' : 'Réunion sur place'}</span>
      <span><Phone className="i" aria-hidden="true" />{isPt ? 'Chamada telefónica' : 'Appel téléphonique'}</span>
      <span><i className="lg ag-l term" />{isPt ? 'Outro' : 'Autre'}</span>
      {reservations && <span><CalendarClock className="i" aria-hidden="true" />{isPt ? 'Marcação de cliente' : 'Réservation client'}</span>}
      {chantiers && (
        <>
          <span><HardHat className="i" aria-hidden="true" />{isPt ? 'Início de obra' : 'Début de chantier'}</span>
          <span><Flag className="i" aria-hidden="true" />{isPt ? 'Fim de obra' : 'Fin de chantier'}</span>
        </>
      )}
      <span className="ag-lt">
        {isPt ? 'Estado: Previsto · Feito (esbatido) · Anulado (riscado) · Por validar (tracejado)' : `Statut${INSECABLE}: Prévu · Fait (estompé) · Annulé (barré) · À valider (pointillés)`}
      </span>
      <span><i className="lg ag-l aus" />{isPt ? 'Ausência' : 'Absence'}</span>
    </div>
  )
}
