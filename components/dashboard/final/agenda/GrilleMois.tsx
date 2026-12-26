'use client'

import { useRef, type CSSProperties, type FocusEvent, type MouseEvent } from 'react'
import { dateDeCle } from '@/lib/agenda/dates'
import { grilleDuMois } from '@/lib/btp/agenda-regles'
import { JOURS_SEMAINE, NOMS_JOURS_COURTS } from '@/lib/btp/calendrier-obra'
import { fermeUneBulle } from '../commun/Bulle'
import { classes } from '../commun/classes'
import { rangDansLaSemaine } from '../commun/formats'
import { LARGEUR_TELEPHONE } from '../commun/largeurs'
import { VISIBLES_DANS_LE_MOIS } from './bulles'
import { AbsenceDuJour, JalonDuJour, type BullesDeLEcran, type GrilleProps } from './DuJour'
import { enUneLigne, heureEnMots, jourEnToutesLettres, type RendezVous } from './lignes'
import { BoutonABulle, surActivation } from './Ouvrable'

/** Jours affichés : les semaines que touche le mois, pas une de plus. */
function joursDuMois(reference: string): string[] {
  const premier = dateDeCle(`${reference.slice(0, 7)}-01`)
  const duree = new Date(premier.getFullYear(), premier.getMonth() + 1, 0).getDate()
  return grilleDuMois(reference).slice(0, Math.ceil((rangDansLaSemaine(premier) + duree) / 7) * 7)
}

/** Un mois : ce que chaque jour contient, ses quatre premiers rendez-vous et combien d'autres. */
export default function GrilleMois(props: Readonly<GrilleProps>) {
  const { isPt, reference } = props.donnees
  const noms = NOMS_JOURS_COURTS[isPt ? 'pt' : 'fr']
  return (
    <div className="agm">
      {JOURS_SEMAINE.map((jour) => <div key={jour} className="agm-h">{noms[jour]}</div>)}
      {joursDuMois(reference).map((jour) => <Case key={jour} {...props} jour={jour} />)}
    </div>
  )
}

/** Lignes trop petites pour le doigt : au téléphone, un appui ouvre tout le jour. */
const auTelephone = (): boolean => window.innerWidth <= LARGEUR_TELEPHONE

function Case({ donnees, bulles, creer, ouvrirLeJour, jour }: Readonly<GrilleProps & { jour: string }>) {
  const { isPt, aujourdhui, reference, absenceDe } = donnees
  const { chantiers, rendezVous } = donnees.jourDe(jour)
  const absent = !!absenceDe(jour)
  const numero = useRef<HTMLElement>(null)
  const date = dateDeCle(jour)
  const enToutesLettres = jourEnToutesLettres(date, isPt)
  const cle = `jour:${jour}`
  const vide = !absent && chantiers.length === 0 && rendezVous.length === 0

  // Capté avant les éléments de la case : au téléphone, c'est elle qui répond, sauf pour la date et une case sans rien.
  const surLaCase = (e: MouseEvent<HTMLDivElement>) => {
    const touche = e.target as Element
    if (auTelephone() && !vide && !numero.current?.contains(touche)) {
      e.stopPropagation()
      const rang = Number(touche.closest<HTMLElement>('[data-rang]')?.dataset.rang ?? 0)
      bulles.ouvrir(cle, e.currentTarget, { depart: rang })
      return
    }
    if (creer && !touche.closest('button,[role="button"]') && !fermeUneBulle()) creer(jour, null)
  }
  const avant = (absent ? 1 : 0) + chantiers.length
  const restants = rendezVous.length - VISIBLES_DANS_LE_MOIS
  return (
    <div
      className={classes('agm-c', !jour.startsWith(reference.slice(0, 7)) && 'out', jour === aujourdhui && 'today', absent && 'aus', bulles.ouverte === cle && 'ax-bo')}
      role="group" aria-label={enToutesLettres} tabIndex={-1} onClickCapture={surLaCase}
      // La bulle fermée rend le focus à la case : il va à la date, qui répond aux touches.
      onFocus={(e: FocusEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) numero.current?.focus({ preventScroll: true }) }}
    >
      <b
        ref={numero} role="button" tabIndex={0} aria-label={`${isPt ? 'Ver o dia' : 'Voir le jour'} ${enToutesLettres}`} style={{ cursor: 'pointer' }}
        onClick={() => ouvrirLeJour(jour)} onKeyDown={surActivation(() => ouvrirLeJour(jour))}
      >
        {date.getDate()}
      </b>
      <AbsenceDuJour jour={jour} donnees={donnees} bulles={bulles} />
      {chantiers.map((element, i) => <JalonDuJour key={element.cle} element={element} classe="agm-o" rang={(absent ? 1 : 0) + i} donnees={donnees} bulles={bulles} />)}
      {rendezVous.slice(0, VISIBLES_DANS_LE_MOIS).map((un, i) => <Ligne key={un.cle} rendezVous={un} rang={avant + i} bulles={bulles} isPt={isPt} />)}
      {restants > 0 && (
        <BoutonABulle
          balise="span" className="cap" ouverte={bulles.ouverte === `reste:${jour}`} aria-label={isPt ? `Mais ${restants} a ${enToutesLettres}` : `${restants} de plus le ${enToutesLettres}`}
          data-rang={avant + VISIBLES_DANS_LE_MOIS} ouvrir={(ancre) => bulles.ouvrir(`reste:${jour}`, ancre)}
        >
          {`+${restants}`}
        </BoutonABulle>
      )}
    </div>
  )
}

function Ligne({ rendezVous, rang, bulles, isPt }: Readonly<{ rendezVous: RendezVous; rang: number; bulles: BullesDeLEcran; isPt: boolean }>) {
  const { cle, etat, icone: Icone, couleur, titre, qui, heure, journeeEntiere } = rendezVous
  const ouverte = bulles.ouverte === cle
  const style: CSSProperties & { '--ac': string } = { '--ac': couleur }
  const journee = isPt ? 'Dia' : 'Jour'
  return (
    <button
      type="button" className={classes('agm-e', etat, ouverte && 'ax-bo')} style={style} title={enUneLigne(rendezVous, isPt)} data-rang={rang}
      aria-haspopup="dialog" aria-expanded={ouverte} onClick={(e) => bulles.ouvrir(cle, e.currentTarget)}
    >
      <i />{journeeEntiere ? journee : heure ?? heureEnMots(rendezVous, isPt)} {Icone && <Icone className="i" aria-hidden="true" />} {qui || titre}
    </button>
  )
}
