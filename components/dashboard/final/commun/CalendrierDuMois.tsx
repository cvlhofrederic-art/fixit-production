'use client'

import { useLayoutEffect, useRef } from 'react'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { JOURS_SEMAINE, NOMS_JOURS_COURTS } from '@/lib/btp/calendrier-obra'
import { useLocale } from '@/lib/i18n/context'
import { classes } from './classes'
import { INSECABLE, jourCourt, jourMoisAnnee, nomDuMois, rangDansLaSemaine } from './formats'

/** Ce qu'un jour montre dans sa case. */
export interface CaseDuMois {
  /** Petit nombre sous le jour : personnes attendues, heures… */
  nombre: number
  /** En toutes lettres, au survol et pour un lecteur d'écran : les noms, le jour férié… */
  titre?: string
  /** Le jour s'écarte de l'habitude : case jaune. */
  modifie?: boolean
  /** Jour sans travail, montré comme tel tant que personne n'y est attendu. */
  repos?: 'férié' | 'semaine'
}

interface CalendrierDuMoisProps {
  /** Premier et dernier jour (« AAAA-MM-JJ ») : chaque mois qu'ils touchent est affiché en entier. */
  debut: string
  fin: string
  /** La case d'un jour ; rien pour un jour hors de la période, qui ne se choisit pas. */
  decrire: (jour: string) => CaseDuMois | undefined
  choisi: string | null
  /** Le jour choisi, ou null quand on referme celui qui l'était. */
  choisir: (jour: string | null) => void
  /** Ce que veut dire une case jaune : « Équipe modifiée ». */
  legende: string
}

/** Premier jour de chaque mois, de `debut` à `fin`. */
function moisEntre(debut: string, fin: string): Date[] {
  const dernier = dateDeCle(fin)
  const mois: Date[] = []
  for (let premier = new Date(dateDeCle(debut).getFullYear(), dateDeCle(debut).getMonth(), 1); premier <= dernier;) {
    mois.push(premier)
    premier = new Date(premier.getFullYear(), premier.getMonth() + 1, 1)
  }
  return mois
}

const dernierDuMois = (premier: Date): Date => new Date(premier.getFullYear(), premier.getMonth() + 1, 0)

const joursDuMois = (premier: Date): Date[] =>
  Array.from({ length: dernierDuMois(premier).getDate() }, (_, i) => new Date(premier.getFullYear(), premier.getMonth(), i + 1))

/** Calendrier mois par mois : un nombre par jour, les jours fériés, ceux qui sortent de l'habitude, et un jour à choisir. */
export function CalendrierDuMois({ debut, fin, decrire, choisi, choisir, legende }: Readonly<CalendrierDuMoisProps>) {
  const isPt = useLocale() === 'pt'
  const mois = useRef<HTMLDivElement>(null)
  const touche = useRef<string | null>(null)
  const basculer = (cle: string) => {
    touche.current = cle
    choisir(cle === choisi ? null : cle)
  }
  // Un jour de repos change d'élément quand il est choisi : le clavier doit rester dessus.
  useLayoutEffect(() => {
    if (touche.current) mois.current?.querySelector<HTMLElement>(`[data-jour="${touche.current}"]`)?.focus({ preventScroll: true })
    touche.current = null
  }, [choisi])

  const noms = NOMS_JOURS_COURTS[isPt ? 'pt' : 'fr']
  return (
    <>
      <div className="cal-ms" ref={mois}>
        {moisEntre(debut, fin).map((premier) => (
          <div key={cleDate(premier)} className="calm">
            <b>{nomDuMois(premier, isPt)} {premier.getFullYear()}</b>
            <div className="calg">
              {JOURS_SEMAINE.map((jour) => <span key={jour} className="ch">{noms[jour]}</span>)}
              {JOURS_SEMAINE.slice(0, rangDansLaSemaine(premier)).map((jour) => <span key={jour} className="cd vazio" />)}
              {joursDuMois(premier).map((date) => {
                const cle = cleDate(date)
                return <Case key={cle} date={date} cle={cle} jour={decrire(cle)} choisi={cle === choisi} basculer={basculer} isPt={isPt} />
              })}
              {JOURS_SEMAINE.slice(rangDansLaSemaine(dernierDuMois(premier)) + 1).map((jour) => <span key={jour} className="cd vazio" />)}
            </div>
          </div>
        ))}
      </div>
      <p className="cal-leg"><span className="lg-alt" />{legende}<span className="lg-fer">F</span>{isPt ? 'Feriado' : 'Férié'}</p>
    </>
  )
}

interface CaseProps { date: Date; cle: string; jour: CaseDuMois | undefined; choisi: boolean; basculer: (cle: string) => void; isPt: boolean }

function Case({ date, cle, jour, choisi, basculer, isPt }: Readonly<CaseProps>) {
  const numero = date.getDate()
  if (!jour) return <span className="cd fora">{numero}</span>
  const { nombre, titre, modifie, repos } = jour
  const enToutesLettres = `${jourCourt(date, isPt)} ${jourMoisAnnee(date)}`
  const deuxPoints = isPt ? ': ' : `${INSECABLE}: `
  const nom = titre ? `${enToutesLettres}${deuxPoints}${titre}` : enToutesLettres
  const commun = { 'data-jour': cle, 'aria-pressed': choisi, 'aria-label': nom }
  if (repos && !choisi && !modifie && nombre === 0) {
    const ferie = repos === 'férié'
    return (
      // Toute la case répond au doigt ; le clavier et les lecteurs d'écran passent par le bouton.
      <span className={ferie ? 'cd fer' : 'cd fds'} title={titre} role="presentation" onClick={() => basculer(cle)}>
        <button type="button" {...commun}>{numero}</button>
        {ferie && <i aria-hidden="true">F</i>}
      </span>
    )
  }
  return (
    <button type="button" {...commun} className={classes('cd', modifie && 'alt', choisi && 'sel', nombre > 0 && 'tem')} title={titre} onClick={() => basculer(cle)}>
      {numero}<i>{nombre}</i>
    </button>
  )
}
