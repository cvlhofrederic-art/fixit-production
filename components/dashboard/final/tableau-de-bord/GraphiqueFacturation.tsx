'use client'

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import type { SeriesDuPainel } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { classes } from '../commun/classes'
import { euros, moisCourt, moisDansUnePhrase, nombre, nomDuMois } from '../commun/formats'
import { adoucir, animer, derouler, RESSORT, SYMETRIQUE } from '../commun/mouvement'
import { mouvementReduit } from '../commun/pastille'
import { Onglets } from '../commun/Onglets'
import { useSurvol } from '../commun/survol'
import { courbeMonotone, echelle, graduationEnEuros, graduations } from '../commun/traces'
import { useEntree } from '../commun/useEntree'

const MOTS = {
  pt: {
    titre: 'Faturação e recebimentos', depuis: 'Valores s/ IVA por mês, desde', de: ' de ', fin: 'Fim de', mois: 'Mês', enCours: 'Mês em curso',
    facture: 'Faturado', encaisse: 'Recebido', affichage: 'Vista do gráfico', mensuel: 'Mensal', cumule: 'Acumulado',
    lecture: 'Gráfico de faturação e recebimentos. Setas esquerda e direita para percorrer os meses.', tableau: 'Faturado e recebido por mês, s/ IVA',
  },
  fr: {
    titre: 'Facturation et encaissements', depuis: 'Montants HT par mois, depuis', de: ' ', fin: 'Fin', mois: 'Mois', enCours: 'Mois en cours',
    facture: 'Facturé', encaisse: 'Encaissé', affichage: 'Affichage du graphique', mensuel: 'Mensuel', cumule: 'Cumulé',
    lecture: 'Graphique facturé et encaissé. Flèches gauche et droite pour parcourir les mois.', tableau: 'Facturé et encaissé par mois, HT',
  },
} as const
const motsDe = (isPt: boolean) => MOTS[isPt ? 'pt' : 'fr']
export const titreDuGraphique = (isPt: boolean): string => motsDe(isPt).titre

type Vue = 'mensuel' | 'cumule'

/** Ce qui est dessiné : les deux séries et le haut de l'axe. */
interface Trace {
  facture: readonly number[]
  encaisse: readonly number[]
  maximum: number
}

const cumuler = (valeurs: readonly number[]): number[] => {
  let total = 0
  return valeurs.map((valeur) => (total += valeur))
}

const plusHaut = (facture: readonly number[], encaisse: readonly number[]): number => Math.max(0, ...facture, ...encaisse)

/** Entre deux tracés, à la part `k` du passage (0 à 1). */
const entre = (de: Trace, vers: Trace, k: number): Trace => {
  const melanger = (a: readonly number[], b: readonly number[]) => b.map((valeur, i) => (a[i] ?? 0) + (valeur - (a[i] ?? 0)) * k)
  return {
    facture: melanger(de.facture, vers.facture), encaisse: melanger(de.encaisse, vers.encaisse),
    maximum: de.maximum + (vers.maximum - de.maximum) * k,
  }
}

/** Taille d'un élément en pixels, suivie quand la fenêtre, le menu ou la carte voisine changent. */
function useTaille(element: RefObject<HTMLElement | null>): { largeur: number; hauteur: number } {
  const [taille, setTaille] = useState({ largeur: 0, hauteur: 0 })
  useLayoutEffect(() => {
    const e = element.current
    if (!e) return
    const mesurer = () => setTaille((t) => (
      t.largeur === e.clientWidth && t.hauteur === e.clientHeight ? t : { largeur: e.clientWidth, hauteur: e.clientHeight }
    ))
    mesurer()
    if (typeof ResizeObserver !== 'function') return
    const observateur = new ResizeObserver(mesurer)
    observateur.observe(e)
    return () => observateur.disconnect()
  }, [element])
  return taille
}

/** Barres, courbe, point du mois en cours et évolution : dans cet ordre, avec la carte. */
function entrer(carte: HTMLElement, retard: number): void {
  carte.querySelectorAll('.ax-bar').forEach((barre, i) =>
    animer(barre, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.04)', offset: 0.72 }, { transform: 'scaleY(1)' }], { delay: retard + i * 65, duration: 760 }))
  // La courbe compte pour une longueur de 1 (`pathLength`) : son tracé, qui attend la largeur de la carte, arrive juste après.
  animer(carte.querySelector('.ax-svg .ln'), [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], {
    delay: retard + 420, duration: 1100, easing: SYMETRIQUE,
  })
  animer(carte.querySelector('.ax-dot.last'), [{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, transform: 'scale(1)' }], { delay: retard + 1420, duration: 420, easing: RESSORT })
  animer(carte.querySelector('.ax-pill'), [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { delay: retard + 1250, duration: 460, easing: RESSORT })
}

const DEBORD = { gauche: 50, droite: 16 }
/** Largeur d'un mois, en pixels, sous laquelle les noms se touchent : un sur deux s'écrit alors. */
const MOIS_ETROIT = 32

/** Mois où mène une touche : le voisin de celui qui est montré, sinon le premier venu de ce côté, ou l'un des deux bouts. */
function moisVise(touche: string, montre: number | null, dernier: number): number | null {
  switch (touche) {
    case 'ArrowRight': return montre === null ? 0 : Math.min(dernier, montre + 1)
    case 'ArrowLeft': return montre === null ? dernier : Math.max(0, montre - 1)
    case 'Home': return 0
    case 'End': return dernier
    default: return null
  }
}

/** Facturé du mois en cours, comparé au mois d'avant ; rien si le mois d'avant est vide. */
function Evolution({ series: { mois, facture }, isPt }: Readonly<{ series: SeriesDuPainel; isPt: boolean }>) {
  const [avant = 0, ceMois = 0] = facture.slice(-2)
  if (avant <= 0) return null
  const part = Math.round(((ceMois - avant) / avant) * 100)
  const Tendance = part < 0 ? TrendingDown : TrendingUp
  return (
    <span className={classes('ax-pill', part < 0 && 'down')}>
      <Tendance className="i" aria-hidden="true" />
      {`${motsDe(isPt).facture} ${part > 0 ? '+' : ''}${nombre(part)} % vs ${moisDansUnePhrase(mois[mois.length - 2], isPt)}`}
    </span>
  )
}

/** Les mêmes chiffres, pour un lecteur d'écran. */
function TableauLu({ series, isPt }: Readonly<{ series: SeriesDuPainel; isPt: boolean }>) {
  const mots = motsDe(isPt)
  return (
    <div className="ax-sr">
      <table>
        <caption>{mots.tableau}</caption>
        <thead><tr><th>{mots.mois}</th><th>{mots.facture}</th><th>{mots.encaisse}</th></tr></thead>
        <tbody>
          {series.mois.map((m, i) => (
            <tr key={m.getTime()}><td>{nomDuMois(m, isPt)} {m.getFullYear()}</td><td>{euros(series.facture[i])}</td><td>{euros(series.encaisse[i])}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Facturé (barres) et encaissé (courbe) par mois, sur le même axe en euros. */
export default function GraphiqueFacturation({ series }: Readonly<{ series: SeriesDuPainel }>) {
  const isPt = useLocale() === 'pt'
  const mots = motsDe(isPt)
  const { mois } = series
  const [vue, setVue] = useState<Vue>('mensuel')
  const [passage, setPassage] = useState<Trace | null>(null)
  const carte = useRef<HTMLElement>(null)
  const zone = useRef<HTMLDivElement>(null)
  const infobulle = useRef<HTMLDivElement>(null)
  const infobulleVisible = useRef(false)
  const dernierPassage = useRef(0)
  const { largeur, hauteur } = useTaille(zone)

  const vues = useMemo(() => {
    const traceDe = (facture: readonly number[], encaisse: readonly number[]): Trace => ({
      facture, encaisse, maximum: echelle(plusHaut(facture, encaisse)).maximum,
    })
    return { mensuel: traceDe(series.facture, series.encaisse), cumule: traceDe(cumuler(series.facture), cumuler(series.encaisse)) }
  }, [series])
  const affichee = vues[vue]
  // Les factures de la base peuvent ajouter des mois pendant le passage d'une vue à l'autre.
  const trace = passage?.facture.length === mois.length ? passage : affichee

  const choisir = (vers: Vue) => {
    if (vers === vue) return
    setVue(vers)
    if (mouvementReduit()) return
    const [de, a] = [trace, vues[vers]]
    const numero = ++dernierPassage.current
    setPassage(de)
    derouler(800, (part) => setPassage(part < 1 ? entre(de, a, adoucir(part)) : null), () => numero === dernierPassage.current && zone.current !== null)
  }

  useEntree(carte, entrer)

  // Mois en cours : le dernier.
  const dernier = mois.length - 1
  const { rang, visible, montrer, cacher, gestes } = useSurvol(mois.length, (e) => {
    const bords = e.currentTarget.getBoundingClientRect()
    return Math.min(dernier, Math.max(0, Math.floor(((e.clientX - bords.left) / bords.width) * mois.length)))
  })
  const auClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') cacher()
    const vise = moisVise(e.key, visible ? rang : null, dernier)
    if (vise === null || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    montrer(vise)
  }

  const colonne = largeur / mois.length
  // L'infobulle se place à droite du mois montré, à gauche s'il n'y a plus la place ; elle glisse d'un mois à l'autre.
  useLayoutEffect(() => {
    const bulle = infobulle.current
    const apparait = !infobulleVisible.current
    infobulleVisible.current = visible
    if (!bulle || !visible || !largeur) return
    const [aDroite, aGauche] = [(rang + 1) * colonne + 2, rang * colonne - bulle.offsetWidth - 2]
    const tientADroite = aDroite + bulle.offsetWidth <= largeur + DEBORD.droite
    const voulue = tientADroite || aGauche < -DEBORD.gauche ? aDroite : aGauche
    const place = Math.min(largeur + DEBORD.droite - bulle.offsetWidth, Math.max(-DEBORD.gauche, voulue))
    if (apparait) bulle.style.transition = 'opacity .14s'
    bulle.style.transform = `translate(${place.toFixed(1)}px, 8px)`
    if (!apparait) return
    bulle.getBoundingClientRect()
    bulle.style.transition = ''
  }, [rang, visible, largeur, colonne, vue])

  const hauteurDe = (valeur: number): number => (Math.max(0, valeur) / trace.maximum) * hauteur
  const points = trace.encaisse.map((valeur, i) => [(i + 0.5) * colonne, hauteur - hauteurDe(valeur)] as const)
  const montre = (i: number) => visible && rang === i
  const moisMontre = mois[rang] as Date | undefined
  // Pour un lecteur d'écran, le graphique est un curseur : le mois montré, sinon le mois en cours.
  const lu = moisMontre ? rang : dernier
  const enTitre = (m: Date) => {
    const nom = vue === 'mensuel' ? nomDuMois(m, isPt) : `${mots.fin} ${moisDansUnePhrase(m, isPt)}`
    return `${nom}${mots.de}${m.getFullYear()}`
  }
  const haut = plusHaut(affichee.facture, affichee.encaisse)
  const axe = (haut > 0 ? graduations(echelle(haut)) : [0]).map((valeur) => {
    const place = (valeur / trace.maximum) * 100
    return { valeur, style: { bottom: `${place}%`, opacity: place > 101 ? 0 : 1 } }
  })
  const sansPlace = (i: number) => largeur > 0 && colonne < MOIS_ETROIT && (dernier - i) % 2 === 1

  return (
    <Carte
      titre={mots.titre} fort sousTitre={`${mots.depuis} ${moisDansUnePhrase(mois[0], isPt)}${mots.de}${mois[0].getFullYear()}`}
      className="ax-chart" ref={carte}
      droite={(
        <Onglets<Vue>
          genre="affichage" libelle={mots.affichage} actif={vue} onChoisir={choisir}
          choix={[{ id: 'mensuel', libelle: mots.mensuel }, { id: 'cumule', libelle: mots.cumule }]}
        />
      )}
    >
      <div className="ax-plot">
        <div className="ax-y" aria-hidden="true">{axe.map(({ valeur, style }) => <span key={valeur} style={style}>{graduationEnEuros(valeur, affichee.maximum)}</span>)}</div>
        <div
          className="ax-area" tabIndex={0} role="slider" aria-label={mots.lecture} ref={zone}
          aria-valuemin={1} aria-valuemax={mois.length} aria-valuenow={lu + 1}
          aria-valuetext={`${enTitre(mois[lu])}, ${mots.facture} ${euros(affichee.facture[lu])}, ${mots.encaisse} ${euros(affichee.encaisse[lu])}`}
          {...gestes} onBlur={cacher} onKeyDown={auClavier}
        >
          <div className="ax-grid" aria-hidden="true">{axe.map(({ valeur, style }) => <i key={valeur} style={style} />)}</div>
          <div className={classes('ax-cols', visible && 'hov')} aria-hidden="true">
            {mois.map((m, i) => (
              <div key={m.getTime()} className={classes('ax-col', i === dernier && 'cur', montre(i) && 'on')}>
                <span className="ax-band" />
                <i className="ax-bar" style={{ height: `${Math.max(trace.facture[i] > 0 ? 3 : 0, hauteurDe(trace.facture[i])).toFixed(1)}px` }} />
              </div>
            ))}
          </div>
          <svg className="ax-svg" viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden="true"><path className="ln" pathLength={1} d={largeur ? courbeMonotone(points) : ''} /></svg>
          {mois.map((m, i) => (
            <i
              key={m.getTime()} className={classes('ax-dot', i === dernier && 'last', montre(i) && 'on')} aria-hidden="true"
              style={{ left: `${points[i][0].toFixed(1)}px`, top: `${points[i][1].toFixed(1)}px` }}
            />
          ))}
          <div className={classes('ax-tip', visible && 'on')} aria-hidden="true" ref={infobulle}>
            {moisMontre && (
              <>
                <b className="m">{enTitre(moisMontre)}</b>
                <p><i className="ax-sw" />{mots.facture}<b>{euros(affichee.facture[rang])}</b></p>
                <p><i className="ax-sw l" />{mots.encaisse}<b>{euros(affichee.encaisse[rang])}</b></p>
              </>
            )}
          </div>
        </div>
        <div className="ax-x" aria-hidden="true">
          {mois.map((m, i) => (
            <span key={m.getTime()} className={montre(i) ? 'on' : undefined} style={sansPlace(i) ? { visibility: 'hidden' } : undefined}>{moisCourt(m, isPt)}</span>
          ))}
        </div>
      </div>
      <div className="ax-ft">
        <div className="legend">
          <span><i className="ax-sw" />{mots.facture}</span>
          <span><i className="ax-sw l" />{mots.encaisse}</span>
          <span><i className="ax-sw h" />{mots.enCours}</span>
        </div>
        <Evolution series={series} isPt={isPt} />
      </div>
      <TableauLu series={series} isPt={isPt} />
    </Carte>
  )
}
