'use client'

import { useRef, type CSSProperties } from 'react'
import type { Facturation, FactureOuverte } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { classes } from '../commun/classes'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { Echeance, urgenceDe } from '../commun/Etiquettes'
import { compte, euros, jourMois, joursEntre, pourcent } from '../commun/formats'
import { animer, compter, RESSORT } from '../commun/mouvement'
import { COULEURS, ETEINT } from '../commun/traces'
import { useEntree } from '../commun/useEntree'

export const titreDeLaJauge = (isPt: boolean): string => (isPt ? 'Taxa de cobrança' : "Taux d'encaissement")

/** Demi-cercle de 41 traits, de gauche à droite. */
const TRAITS = Array.from({ length: 41 }, (_, i) => {
  const angle = Math.PI * (1 - i / 40)
  const [x, y] = [Math.cos(angle), Math.sin(angle)]
  return {
    x1: (120 + 84 * x).toFixed(1), y1: (112 - 84 * y).toFixed(1), x2: (120 + 106 * x).toFixed(1), y2: (112 - 106 * y).toFixed(1),
  }
})
const SEGMENTS = Array.from({ length: 12 }, (_, i) => i)
const FACTURES_AFFICHEES = 4

const COULEURS_DES_URGENCES = { late: COULEURS.r, soon: COULEURS.a, mid: COULEURS.y, ok: COULEURS.g }

/** Ce que vaut un taux d'encaissement : la couleur de l'arc, le mot de la pastille et son fond, vert (`ax-pill`) ou rouge (`down`). */
interface Niveau {
  couleur: string
  mot: [pt: string, fr: string]
  bon: boolean
}

function niveauDe(taux: number): Niveau {
  if (taux >= 80) return { couleur: COULEURS.g, mot: ['Bom', 'Bon'], bon: true }
  if (taux >= 60) return { couleur: COULEURS.a, mot: ['Médio', 'Moyen'], bon: false }
  return { couleur: COULEURS.r, mot: ['Baixo', 'Faible'], bon: false }
}

/** Les traits s'allument l'un après l'autre, les montants comptent, puis les factures arrivent. */
function entrer(carte: HTMLElement, retard: number): void {
  const allumes = carte.querySelectorAll('.tk.on')
  const couleurDe = (element: Element | null, nom: string) => (element instanceof HTMLElement ? element.style.getPropertyValue(nom).trim() : '')
  const couleur = couleurDe(carte, '--gz')
  allumes.forEach((trait, i) => animer(trait, [{ stroke: ETEINT }, { stroke: COULEURS.y, offset: 0.55 }, { stroke: couleur }], { delay: retard + i * 28, duration: 420 }))
  compter(carte.querySelector('.ax-gv b'), retard, 28 * allumes.length + 300)
  compter(carte.querySelector('.ax-rest b'), retard + 500, 900)
  carte.querySelectorAll('.ax-li').forEach((ligne, i) => {
    const depart = retard + 620 + i * 90
    animer(ligne, [{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { delay: depart, duration: 460 })
    const pleine = couleurDe(ligne.querySelector('.ax-seg'), '--sg')
    ligne.querySelectorAll('.ax-seg i.on').forEach((segment, j) =>
      animer(segment, [{ background: ETEINT }, { background: pleine }], { delay: depart + 200 + j * 40, duration: 180 }))
    animer(ligne.querySelector('.due b'), [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], { delay: depart + 320, duration: 400, easing: RESSORT })
  })
}

function echeanceEnMots(jours: number, isPt: boolean): string {
  if (jours === 0) return isPt ? 'Vence hoje' : "Échéance aujourd'hui"
  const duree = compte(Math.abs(jours), isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)
  if (jours < 0) return isPt ? `Vencida há ${duree}` : `Échue depuis ${duree}`
  return isPt ? `Vence daqui a ${duree}` : `Échéance dans ${duree}`
}

interface JaugeEncaissementProps {
  facturation: Facturation
  aujourdhui: Date
  /** Écran ouvert par une facture à encaisser. */
  vers: string
  aller: Aller
}

/** Part encaissée de ce qui est facturé, reste à encaisser et plus grosses factures ouvertes. */
export default function JaugeEncaissement({ facturation, aujourdhui, vers, aller }: Readonly<JaugeEncaissementProps>) {
  const isPt = useLocale() === 'pt'
  const carte = useRef<HTMLElement>(null)
  useEntree(carte, entrer)

  const taux = facturation.taux ?? 0
  const { couleur, mot, bon } = niveauDe(taux)
  const allumes = Math.round((taux / 100) * TRAITS.length)
  const style: CSSProperties & { '--gz': string } = { '--gz': couleur }

  const ligne = ({ facture, client, reste, echeance }: FactureOuverte, i: number) => {
    const jours = echeance ? joursEntre(aujourdhui, echeance) : null
    const part = Math.min(SEGMENTS.length, Math.max(1, Math.round((reste / (facturation.reste || 1)) * SEGMENTS.length)))
    const teinte: CSSProperties & { '--sg': string } = { '--sg': jours === null ? COULEURS.y : COULEURS_DES_URGENCES[urgenceDe(jours)] }
    return (
      <LienEcran key={facture.id ?? i} className="ax-li" vers={vers} aller={aller}>
        <span>{client}</span>
        <span className="ax-seg" style={teinte} aria-hidden="true">{SEGMENTS.map((s) => <i key={s} className={s < part ? 'on' : undefined} />)}</span>
        <b>{euros(reste)}</b>
        {echeance && jours !== null && <Echeance jours={jours} titre={echeanceEnMots(jours, isPt)}>{jourMois(echeance)}</Echeance>}
      </LienEcran>
    )
  }

  return (
    <Carte
      titre={titreDeLaJauge(isPt)} fort sousTitre={isPt ? 'Todas as faturas emitidas' : 'Toutes les factures émises'}
      droite={<span className={classes('ax-pill', !bon && 'down')}>{isPt ? mot[0] : mot[1]}</span>}
      className="ax-gauge" style={style} ref={carte}
    >
      <div className="ax-gz">
        <svg viewBox="0 0 240 118" aria-hidden="true">{TRAITS.map((trait, i) => <line key={trait.x1} className={classes('tk', i < allumes && 'on')} {...trait} />)}</svg>
        <div className="ax-gv">
          <b>{pourcent(taux)}</b>
          <span>{euros(facturation.encaisse)} {isPt ? 'de' : 'sur'} {euros(facturation.facture)}</span>
        </div>
      </div>
      <div className="ax-rest"><span>{isPt ? 'Por receber' : 'Reste à encaisser'}</span><b>{euros(facturation.reste)}</b></div>
      <div className="ax-ls">{facturation.ouvertes.slice(0, FACTURES_AFFICHEES).map((ouverte, i) => ligne(ouverte, i))}</div>
    </Carte>
  )
}
