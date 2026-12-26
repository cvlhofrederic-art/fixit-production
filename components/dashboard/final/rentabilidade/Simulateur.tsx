'use client'

import { useId, useState, type CSSProperties } from 'react'
import { Gauge, RotateCcw } from 'lucide-react'
import { simuler, type BeneficeDuChantier, type Durees } from '@/lib/rentabilite/benefice-chantier'
import type { Chantier } from '../commun/chantier'
import { classes } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { ABSENT, compte, euros, pourcent } from '../commun/formats'
import { noteDite } from './Indicateurs'
import { deuxPoints, joursDites, unJour } from './mots'

interface SimulateurProps {
  chantier: Chantier
  ca: number
  durees: Durees
  resultat: BeneficeDuChantier
  margePrevue: number | null
  coutOuvrier: number
  isPt: boolean
}

const JOURS_MAX = 30
const OUVRIERS_MAX = 10
const RIEN = { jours: 0, ouvriers: 0, surcout: '' }

/** Montant tapé ; vide, à moitié écrit ou négatif, il ne compte pas. */
function lireSurcout(texte: string): number {
  const lu = Number.parseFloat(texte)
  return Number.isFinite(lu) && lu > 0 ? lu : 0
}

/** « Et si… » : ce que des jours, des ouvriers ou des dépenses en plus coûteraient. Rien n'est enregistré. */
export default function Simulateur({ chantier, ca, durees, resultat, margePrevue, coutOuvrier, isPt }: Readonly<SimulateurProps>) {
  const [hypotheses, setHypotheses] = useState(RIEN)
  const changer = (champ: Partial<typeof RIEN>) => setHypotheses((avant) => ({ ...avant, ...champ }))
  const { jours, ouvriers, surcout } = hypotheses
  const simule = simuler({ ca, durees, resultat }, { jours, ouvriers, surcout: lireSurcout(surcout) }, coutOuvrier)
  const sansJours = resultat.coutParJour === null
  const aideJours = isPt ? 'Obra sem datas: o custo de um dia não se conhece' : "Chantier sans dates : le coût d'un jour n'est pas connu"
  return (
    <div className="rn-sim">
      <h3 className="fc-h"><Tuile icone={Gauge} teinte="b" /><span>{isPt ? 'Simulador «E se...»' : 'Simulateur « Et si... »'}</span></h3>
      <div className="cia-sim">
        <Curseur
          libelle={isPt ? 'Dias adicionais' : 'Jours supplémentaires'} maximum={JOURS_MAX} valeur={jours} desactive={sansJours}
          aide={sansJours ? aideJours : undefined} enMots={joursDites(jours, chantier, isPt)} changer={(valeur) => changer({ jours: valeur })}
        />
        <Curseur
          libelle={isPt ? 'Operários adicionais' : 'Ouvriers supplémentaires'} maximum={OUVRIERS_MAX} valeur={ouvriers} desactive={sansJours}
          aide={sansJours ? aideJours : aideOuvriers(coutOuvrier, isPt)}
          enMots={compte(ouvriers, isPt ? 'operário' : 'ouvrier', isPt ? 'operários' : 'ouvriers', isPt)} changer={(valeur) => changer({ ouvriers: valeur })}
        />
        <label>
          {isPt ? 'Custo extra (€)' : 'Surcoût (€)'}
          <input type="number" min="0" step="any" className="rn-x" value={surcout} onChange={(e) => changer({ surcout: e.target.value })} />
        </label>
      </div>
      <div className="cia-res rn-res" aria-live="polite">
        <div><small>{isPt ? 'Novo lucro' : 'Nouveau bénéfice'}</small><b className={classes(simule.benefice < 0 && 'bad')} title={avant(euros(resultat.benefice), isPt)}>{euros(simule.benefice)}</b></div>
        <div>
          <small>{isPt ? 'Nova margem' : 'Nouvelle marge'}</small>
          <b className={classes(simule.marge !== null && simule.marge < (margePrevue ?? 0) && 'bad')} title={resultat.marge === null ? undefined : avant(pourcent(resultat.marge), isPt)}>
            {simule.marge === null ? ABSENT : pourcent(simule.marge)}
          </b>
        </div>
        <div><small>Impact{isPt && 'o'}</small><b>{simule.impact > 0 ? `-${euros(simule.impact)}` : euros(0)}</b></div>
        <button type="button" className="btn" onClick={() => setHypotheses(RIEN)}><RotateCcw className="i" aria-hidden="true" />{isPt ? 'Reiniciar' : 'Réinitialiser'}</button>
        {/* Au repos, ces deux chiffres sont déjà sur la fiche. */}
        {simule.impact > 0 && (
          <>
            <div><small>{isPt ? 'Nova nota' : 'Nouvelle note'}</small><b title={avant(`${noteDite(resultat.score)}/10`, isPt)}>{noteDite(simule.score)}/10</b></div>
            <div>
              <small>{`${isPt ? 'Lucro' : 'Bénéfice'} / ${unJour(chantier, isPt)}`}</small>
              <b className={classes(simule.benefice < 0 && 'bad')} title={resultat.parJour === null ? undefined : avant(euros(resultat.parJour), isPt)}>{simule.parJour === null ? ABSENT : euros(simule.parJour)}</b>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** Valeur d'aujourd'hui, au survol de la nouvelle. */
const avant = (valeur: string, isPt: boolean): string => `${isPt ? 'Hoje' : "Aujourd'hui"}${deuxPoints(isPt)}${valeur}`

const aideOuvriers = (cout: number, isPt: boolean): string => (isPt
  ? `Durante toda a obra, 8 horas por dia, a ${euros(cout)} por hora`
  : `Pendant tout le chantier, 8 heures par jour, à ${euros(cout)} de l'heure`)

interface CurseurProps {
  libelle: string
  maximum: number
  valeur: number
  /** La valeur et son unité, pour un lecteur d'écran : « 3 jours ouvrés ». */
  enMots: string
  aide?: string
  desactive: boolean
  changer: (valeur: number) => void
}

function Curseur({ libelle, maximum, valeur, enMots, aide, desactive, changer }: Readonly<CurseurProps>) {
  const id = useId()
  const rempli: CSSProperties & { '--p': string } = { '--p': `${((valeur / maximum) * 100).toFixed(1)}%` }
  return (
    <label htmlFor={id} title={aide}>
      {libelle} <b>{valeur}</b>
      <input
        id={id} type="range" min="0" max={maximum} step="1" value={valeur} style={rempli} aria-label={libelle} aria-valuetext={enMots} disabled={desactive}
        onChange={(e) => changer(Number(e.target.value))}
      />
    </label>
  )
}
