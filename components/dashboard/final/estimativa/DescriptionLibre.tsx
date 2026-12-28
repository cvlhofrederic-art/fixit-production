'use client'

import { CircleCheck, CircleHelp, Info, Lightbulb, Sparkles, type LucideIcon } from 'lucide-react'
import { traduireAvertissement } from '@/lib/btp/phrases-estimation'
import type { Trade } from '@/lib/btp/estimation-materiaux'
import type { EstimationMateriaux } from '@/hooks/dashboard/useEstimationMateriaux'
import { couperUnMotLong } from '../commun/classes'
import { compteInsecable } from '../commun/formats'
import type { Recettes } from './calcul'
import { FiltreDesMetiers } from './FiltreDesMetiers'
import { OUVRAGES } from './textes'
import { OuvragesTrouves, type GestesDOuvrage } from './TravauxDuChantier'

/** Plus longue description que la route accepte. */
const LONGUEUR_MAXIMALE = 5000

interface DescriptionLibreProps extends GestesDOuvrage {
  estimation: EstimationMateriaux
  metiers: readonly Trade[]
  recettes: Recettes
  /** Ouvrages trouvés par la dernière analyse ; absent si aucune n'a abouti. */
  trouves?: number
  /** La dernière analyse n'a trouvé aucun ouvrage. */
  sansRien: boolean
  analyser: () => void
  exemple: () => void
}

/** Travaux décrits en toutes lettres : l'analyse en tire les ouvrages et leurs dimensions. */
export function DescriptionLibre({ estimation, metiers, recettes, trouves = 0, sansRien, analyser, exemple, ...gestes }: Readonly<DescriptionLibreProps>) {
  const { isPt, iaText, setIaText, iaAnalyzing, items, iaAssumptions, iaQuestions, selectedTrades, toggleTrade, clearTrades } = estimation
  const analyse = isPt ? 'Analisar e calcular' : 'Analyser et calculer'
  const enCours = isPt ? 'A analisar…' : 'Analyse en cours…'
  return (
    <article className="card es-livre">
      <label className="lbl" htmlFor="es-txt">{isPt ? 'Descreva os trabalhos' : 'Décrivez les travaux'}</label>
      <textarea id="es-txt" rows={6} maxLength={LONGUEUR_MAXIMALE} placeholder={`${isPt ? 'Ex.: ' : 'Ex. : '}${exempleDeDescription(isPt)}`} value={iaText} onChange={(e) => setIaText(e.target.value)} />
      <div className="es-la">
        <button type="button" className="btn" onClick={exemple}><Lightbulb className="i" aria-hidden="true" />{isPt ? 'Usar um exemplo' : 'Utiliser un exemple'}</button>
        {/* Grisé, le bouton perdrait le focus le temps de l'analyse. */}
        <button type="button" className="btn btn-y" aria-disabled={iaAnalyzing} onClick={analyser}><Sparkles className="i" aria-hidden="true" />{iaAnalyzing ? enCours : analyse}</button>
      </div>
      <FiltreDesMetiers metiers={metiers} choisis={selectedTrades} basculer={toggleTrade} toutEffacer={clearTrades} />
      {trouves > 0 && items.length > 0 && (
        <section className="dm-bx tom-g">
          <h4 aria-level={2}><CircleCheck className="i" aria-hidden="true" /><span>{titreDesOuvrages(items.length, items.every(({ parAnalyse }) => parAnalyse), isPt)}</span></h4>
          <OuvragesTrouves ouvrages={items} recettes={recettes} {...gestes} />
        </section>
      )}
      {trouves + iaAssumptions.length > 0 && (
        <Remarques
          teinte="b" icone={Sparkles} puce={Info} titre={isPt ? 'Hipóteses da IA' : "Hypothèses de l'IA"}
          phrases={iaAssumptions.length > 0 ? iaAssumptions.map((phrase) => traduireAvertissement(phrase, isPt)) : [isPt ? 'Todas as dimensões foram indicadas na descrição.' : 'Toutes les dimensions ont été indiquées dans la description.']}
        />
      )}
      {(sansRien || iaQuestions.length > 0) && (
        <Remarques teinte="a" icone={CircleHelp} puce={CircleHelp} titre={sansRien ? besoinDePlus(isPt) : questions(isPt)} phrases={iaQuestions.length > 0 ? iaQuestions : [quoiPreciser(isPt)]} />
      )}
    </article>
  )
}

/** Une liste retouchée à la main n'est plus tout à fait celle de l'analyse. */
function titreDesOuvrages(nombre: number, tousTrouves: boolean, isPt: boolean): string {
  const [un, plusieurs] = OUVRAGES[isPt ? 'pt' : 'fr']
  if (!tousTrouves) return `${compteInsecable(nombre, un, plusieurs, isPt)} ${isPt ? 'na obra' : 'au chantier'}`
  return isPt ? compteInsecable(nombre, 'trabalho encontrado', 'trabalhos encontrados', isPt) : compteInsecable(nombre, 'ouvrage trouvé', 'ouvrages trouvés', isPt)
}

export const besoinDePlus = (isPt: boolean): string => (isPt ? 'A IA precisa de mais informação' : "L'IA a besoin de plus d'informations")
const questions = (isPt: boolean): string => (isPt ? 'A IA tem perguntas' : "L'IA a des questions")
const quoiPreciser = (isPt: boolean): string => (isPt ? 'Indique cada trabalho e as suas dimensões: comprimento, largura, altura ou superfície.' : 'Indiquez chaque ouvrage et ses dimensions : longueur, largeur, hauteur ou surface.')

/** Description d'exemple, dans la langue de l'écran. */
export const exempleDeDescription = (isPt: boolean): string => (isPt
  ? 'Preciso de fazer uma laje de betão de 8 m × 5 m com 12 cm para uma garagem, depois levantar uma parede em tijolo de 20 m com 2,5 m de altura e uma porta. Seguidamente, azulejo 45×45 em 40 m².'
  : 'Je dois faire une dalle béton de 8 m × 5 m en 12 cm pour un garage, puis monter un mur en parpaing de 20 m sur 2,5 m de haut avec une porte. Ensuite, carrelage 45×45 sur 40 m².')

interface RemarquesProps {
  teinte: 'a' | 'b'
  icone: LucideIcon
  puce: LucideIcon
  titre: string
  phrases: readonly string[]
}

function Remarques({ teinte, icone: Icone, puce: Puce, titre, phrases }: Readonly<RemarquesProps>) {
  return (
    <section className={`dm-bx tom-${teinte}`}>
      <h4 aria-level={2}><Icone className="i" aria-hidden="true" /><span>{titre}</span></h4>
      <ul>{[...new Set(phrases)].map((phrase) => <li key={phrase}><Puce className="i" aria-hidden="true" /><span style={couperUnMotLong(phrase)}>{phrase}</span></li>)}</ul>
    </section>
  )
}
