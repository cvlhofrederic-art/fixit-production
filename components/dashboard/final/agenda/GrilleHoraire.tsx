'use client'

import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { dateDeCle } from '@/lib/agenda/dates'
import { fermeUneBulle } from '../commun/Bulle'
import { classes } from '../commun/classes'
import { jourCourt, jourMois } from '../commun/formats'
import { ZoneQuiDefile } from '../commun/ZoneQuiDefile'
import { AbsenceDuJour, JalonDuJour, type BullesDeLEcran, type GrilleProps } from './DuJour'
import { enUneLigne, heureEnMots, jourEnToutesLettres, type RendezVous } from './lignes'
import { surActivation } from './Ouvrable'
import { heuresAMontrer, ranger, type Place } from './rangement'

/** Un jour, ou les sept de la semaine, heure par heure : la hauteur d'un rendez-vous est sa durée. */
export default function GrilleHoraire({ donnees, bulles, creer, ouvrirLeJour, jours }: Readonly<GrilleProps & { jours: readonly string[] }>) {
  const { isPt, aujourdhui, ouverture, absenceDe } = donnees
  const colonnes = jours.map((jour) => ({ jour, ...donnees.jourDe(jour) }))
  const heures = heuresAMontrer(colonnes.flatMap(({ rendezVous }) => rendezVous), ouverture)
  const zone = useRef<HTMLDivElement>(null)
  useOuvertureSurAujourdhui(zone, `${jours.length} ${jours[0]}`)
  const unSeul = jours.length === 1
  const nombre: CSSProperties & { '--n': number } = { '--n': jours.length }
  // Le clic qui ferme une bulle ne crée rien.
  const toucher = (jour: string, heure: string) => { if (creer && !fermeUneBulle()) creer(jour, heure) }
  return (
    <ZoneQuiDefile classe="agg-sc" libelle={isPt ? 'Horas da agenda' : "Heures de l'agenda"} zone={zone}>
      <div className={classes('agg', unSeul && 'um')} style={nombre}>
        <div className="agg-hd">
          <span />
          {colonnes.map(({ jour, chantiers }) => (
            <span key={jour} className={jour === aujourdhui ? 'today' : undefined}>
              {`${jourCourt(dateDeCle(jour), isPt)} `}
              {unSeul ? <b>{jourMois(dateDeCle(jour))}</b> : <NomDuJour jour={jour} ouvrir={() => ouvrirLeJour(jour)} isPt={isPt} />}
              {chantiers.map((element) => <JalonDuJour key={element.cle} element={element} classe="ag-ob" donnees={donnees} bulles={bulles} />)}
            </span>
          ))}
        </div>
        <div className="agg-b">
          <div className="agg-hr">{heures.map((heure) => <span key={heure}>{heure}</span>)}</div>
          {colonnes.map(({ jour, rendezVous }) => {
            const places = ranger(rendezVous, Number(heures[0].slice(0, 2)))
            return (
              <div key={jour} className={classes('agg-col', !!absenceDe(jour) && 'aus', jour === aujourdhui && 'today')}>
                <AbsenceDuJour jour={jour} donnees={donnees} bulles={bulles} />
                {/* À la souris ou au doigt ; au clavier, « Nouveau rendez-vous » fait la même chose. */}
                {heures.map((heure) => <div key={heure} className="agg-s" role="presentation" onClick={() => toucher(jour, heure)} />)}
                {rendezVous.map((un, rang) => <Bloc key={un.cle} rendezVous={un} place={places[rang]} bulles={bulles} isPt={isPt} />)}
              </div>
            )
          })}
        </div>
      </div>
    </ZoneQuiDefile>
  )
}

/** La date en tête de colonne ouvre ce jour seul. */
function NomDuJour({ jour, ouvrir, isPt }: Readonly<{ jour: string; ouvrir: () => void; isPt: boolean }>) {
  const date = dateDeCle(jour)
  return (
    <b role="button" tabIndex={0} aria-label={`${isPt ? 'Ver o dia' : 'Voir le jour'} ${jourEnToutesLettres(date, isPt)}`} onClick={ouvrir} onKeyDown={surActivation(ouvrir)} style={{ cursor: 'pointer' }}>
      {jourMois(date)}
    </b>
  )
}

function Bloc({ rendezVous, place, bulles, isPt }: Readonly<{ rendezVous: RendezVous; place: Place; bulles: BullesDeLEcran; isPt: boolean }>) {
  const { cle, etat, icone: Icone, couleur, titre, qui } = rendezVous
  const { haut, hauteur, gauche, droite, lignes } = place
  const ouverte = bulles.ouverte === cle
  const style: CSSProperties & { '--ac': string; '--ln'?: number } = {
    '--ac': couleur, top: haut, height: hauteur, width: 'auto', left: gauche, right: droite, '--ln': lignes,
  }
  return (
    <button
      type="button" className={classes('ag-ev', etat, ...place.classes, ouverte && 'ax-bo')} style={style} title={enUneLigne(rendezVous, isPt)}
      aria-haspopup="dialog" aria-expanded={ouverte} onClick={(e) => bulles.ouvrir(cle, e.currentTarget)}
    >
      <b>{heureEnMots(rendezVous, isPt)} {Icone && <Icone className="i" aria-hidden="true" />}</b>
      <span className="ev-s">{` ${titre}`}</span>
      {qui && <small>{qui}</small>}
    </button>
  )
}

/** Au téléphone, la semaine déborde : elle s'ouvre sur aujourd'hui. L'élément reste en place, et sa position avec lui, quand un rendez-vous change. */
function useOuvertureSurAujourdhui(zone: RefObject<HTMLDivElement | null>, periode: string) {
  useLayoutEffect(() => {
    const element = zone.current
    if (!element) return
    const jour = element.querySelector('.agg-hd .today')
    const heures = element.querySelector<HTMLElement>('.agg-hr')?.offsetWidth ?? 0
    element.scrollLeft = jour ? Math.max(0, element.scrollLeft + jour.getBoundingClientRect().left - element.getBoundingClientRect().left - heures) : 0
  }, [zone, periode])
}
