'use client'

import type { MouseEvent } from 'react'
import { libelleStatut } from '@/lib/btp/liste-chantiers'
import { classes, couperUnMotLong } from '../commun/classes'
import { ABSENT, euros, INSECABLE, nombre, nomCourt, pourcent } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import { BarreDesPostes, montantEnMots, type Poste } from '../commun/Postes'
import { ancreDe } from './Comparatif'
import { noteDite } from './Indicateurs'
import type { LigneRentabilite } from './lignes'
import { apresLeNumero, joursDites, nomDuPoste, NOTES, postesDe, tonDeLaMarge } from './mots'

interface CarteDeChantierProps {
  ligne: LigneRentabilite
  /** Ouvre le détail du chantier. */
  ouvrir: () => void
  /** Montre sa ligne dans le tableau. */
  comparer: () => void
  isPt: boolean
}

/** Lien vers un autre endroit de l'écran : c'est l'écran qui défile, pas la page. */
const suivre = (geste: () => void) => (e: MouseEvent) => {
  e.preventDefault()
  geste()
}

/** Ce qu'un chantier rapporte, et ce qu'il a coûté poste par poste. */
export default function CarteDeChantier({ ligne, ouvrir, comparer, isPt }: Readonly<CarteDeChantierProps>) {
  const { chantier, ca, resultat, margePrevue } = ligne
  const postes = postesDe(ligne, isPt)
  const marge = estManque(resultat) ? null : resultat.marge
  const nom = nomCourt(chantier.titre)
  return (
    <article className="card rn-c">
      <div className="rn-ct">
        <span className={classes('rn-nota', !estManque(resultat) && NOTES[resultat.badge].ton)}>{estManque(resultat) ? ABSENT : noteDite(resultat.score)}<small>/10</small></span>
        <span className="c2">
          <b style={couperUnMotLong(nom)}>{nom}</b>
          <small>{apresLeNumero(chantier, libelleStatut(chantier.statut, isPt), dureeDe(ligne, isPt))}</small>
        </span>
        <Etiquette ligne={ligne} isPt={isPt} />
      </div>
      <Rapport ligne={ligne} isPt={isPt} />
      {!estManque(resultat) && !estManque(ca) && <BarreDesPostes postes={postes} reference={Math.max(1, ca)} benefice={resultat.benefice} />}
      <dl className="rn-cd">
        <div><dt><i className="rn-pt tom tom-y" />{isPt ? 'Volume de negócios' : "Chiffre d'affaires"}</dt><dd>{estManque(ca) ? ABSENT : euros(ca)}</dd></div>
        {postes.map((poste) => (
          <div key={poste.cle}>
            <dt><i className={classes(`rn-pt tom tom-${poste.teinte}`, poste.cout === 0 && 'z')} />{nomDuPoste(poste, isPt)}{poste.cle === 'fixes' && partDite(ligne, isPt)}</dt>
            <dd>{enMoins(poste, isPt)}</dd>
          </div>
        ))}
        <div className="rn-cdt"><dt>{isPt ? 'Margem líquida' : 'Marge nette'}</dt><dd className={tonDeLaMarge(marge, margePrevue)}>{marge === null ? ABSENT : pourcent(marge)}</dd></div>
      </dl>
      <div className="rn-links">
        <a href="#rn-det" onClick={suivre(ouvrir)}>{isPt ? 'Ver detalhe dos encargos →' : 'Voir le détail des charges →'}<span className="ax-sr">{nom}</span></a>
        <a href={`#${ancreDe(chantier.id)}`} onClick={suivre(comparer)}>{isPt ? 'Desvio orçamento vs real →' : 'Écart budget vs réel →'}<span className="ax-sr">{nom}</span></a>
      </div>
    </article>
  )
}

/** Rentable, moyen ou à risque ; ou pourquoi le bénéfice ne se calcule pas. */
export function Etiquette({ ligne: { resultat }, isPt }: Readonly<{ ligne: LigneRentabilite; isPt: boolean }>) {
  if (estManque(resultat)) return <span className="st mute">{phraseDuManque(resultat, isPt)}</span>
  const note = NOTES[resultat.badge]
  return <span className={`st ${note.ton}`}>{isPt ? note.pt : note.fr}</span>
}

/** Jours travaillés jusqu'ici ; un chantier à venir n'en a pas, un chantier sans dates ne se compte pas. */
function dureeDe({ durees: { prevus, reels }, chantier }: LigneRentabilite, isPt: boolean): string {
  if (reels > 0) return joursDites(reels, chantier, isPt)
  if (prevus === 0) return isPt ? 'sem datas' : 'sans dates'
  return isPt ? 'por começar' : 'à commencer'
}

/** « Ce chantier vous a rapporté 1 234 € (12,5% de 9 876 €) » */
function Rapport({ ligne: { ca, resultat }, isPt }: Readonly<{ ligne: LigneRentabilite; isPt: boolean }>) {
  if (estManque(resultat) || estManque(ca)) {
    return <p className="rn-rend">{isPt ? 'Lucro desta obra' : 'Bénéfice de ce chantier'} <b>{ABSENT}</b></p>
  }
  const { benefice, marge } = resultat
  const perte = benefice < 0
  const [pt, fr] = perte ? ['Esta obra custou-lhe', 'Ce chantier vous a fait perdre'] : ['Esta obra rendeu-lhe', 'Ce chantier vous a rapporté']
  return (
    <p className="rn-rend">
      {isPt ? pt : fr} <b className={perte ? 'bad' : undefined}>{euros(Math.abs(benefice))}</b>
      {marge !== null && <>{' '}<small>({pourcent(marge)} de {euros(ca)})</small></>}
    </p>
  )
}

/** « (10,9 % du chiffre d'affaires) » */
function partDite({ tauxFixes }: LigneRentabilite, isPt: boolean): string | null {
  if (estManque(tauxFixes)) return null
  const taux = nombre(tauxFixes, 1)
  return isPt ? ` (${taux} % da faturação)` : ` (${taux}${INSECABLE}% du chiffre d'affaires)`
}

/** Un coût, retiré du chiffre d'affaires : « −1 234 € » ; un remboursement s'y ajoute. */
function enMoins({ cout, partiel = false }: Poste, isPt: boolean): string {
  if (estManque(cout) || cout === 0 || partiel) return montantEnMots(cout, partiel, isPt)
  return `${cout > 0 ? '−' : '+'}${euros(Math.abs(cout))}`
}
