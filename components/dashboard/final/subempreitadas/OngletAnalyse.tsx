'use client'

import { useRef } from 'react'
import { Sparkles } from 'lucide-react'
import type { AnalysesDce } from '@/hooks/dashboard/useAnalyseDce'
import type { AnalyseLue } from '@/lib/btp/analyse-dce'
import { useLocale } from '@/lib/i18n/context'
import { classes, couperUnMotLong } from '../commun/classes'
import { EtatVide } from '../commun/EtatVide'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { donneeOuManque, estManque, phraseDuManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { montrerLeDetail } from '../commun/montrerLeDetail'
import { FormulaireAnalyse } from './FormulaireAnalyse'
import { ResultatAnalyse } from './ResultatAnalyse'
import { ETATS, nomDuPays } from './statuts'
import type { ChoixDAnalyse } from './useChoixDAnalyse'

interface OngletAnalyseProps {
  /** Ce compte a droit aux appels d'offres. */
  ouvert: boolean
  analyses: AnalysesDce
  choix: ChoixDAnalyse
}

/** Un dossier à analyser et les analyses passées à gauche, celle qu'on lit à droite. */
export function OngletAnalyse({ ouvert, analyses, choix }: Readonly<OngletAnalyseProps>) {
  const isPt = useLocale() === 'pt'
  const colonne = useRef<HTMLDivElement>(null)
  if (!ouvert) return <div className="card"><p className="vazio">{phraseDuManque('ferme', isPt)}</p></div>

  const montrer = (id: string) => {
    choix.ouvrir(id)
    // Une fois le résultat rendu.
    requestAnimationFrame(() => { montrerLeDetail(colonne.current) })
  }
  const { ouverte } = choix
  return (
    <div className="ia-wrap">
      <div ref={colonne}>
        <FormulaireAnalyse {...analyses} creee={montrer} recue={choix.garder} />
        <article className="card se-hist">
          <h2 className="oc-h">{isPt ? 'Análises anteriores' : 'Analyses précédentes'}</h2>
          <Historique lue={analyses.lue} coupee={analyses.coupee} choix={choix} onOuvrir={montrer} />
        </article>
      </div>
      <div>
        {ouverte ? <ResultatAnalyse key={ouverte.id} analyse={ouverte} /> : (
          <EtatVide
            carte icone={Sparkles}
            titre={isPt ? 'Preencha o formulário e inicie a análise, ou abra uma análise anterior.' : "Remplissez le formulaire et lancez l'analyse, ou ouvrez une analyse précédente."}
          />
        )}
      </div>
    </div>
  )
}

interface HistoriqueProps extends Pick<AnalysesDce, 'lue' | 'coupee'> {
  choix: ChoixDAnalyse
  onOuvrir: (id: string) => void
}

function Historique({ lue, coupee, choix: { liste, ouverte }, onOuvrir }: Readonly<HistoriqueProps>) {
  const isPt = useLocale() === 'pt'
  const analyses = donneeOuManque(true, lue, liste)
  if (estManque(analyses)) return <p className="vazio">{phraseDuManque(analyses, isPt)}</p>
  if (analyses.length === 0) return <p className="vazio">{isPt ? 'Sem análises' : 'Aucune analyse'}</p>
  return (
    <>
      {analyses.map((analyse) => {
        const { id, titre, etat } = analyse
        const { icone, teinte } = metierDe(titre)
        const choisie = id === ouverte?.id
        return (
          <button key={id} type="button" className={classes('ia-h', choisie && 'on')} aria-pressed={choisie} onClick={() => onOuvrir(id)}>
            <Tuile icone={icone} teinte={teinte} />
            <span><b style={couperUnMotLong(titre)}>{titre || ABSENT}</b><small>{originesDe(analyse, isPt)}</small></span>
            <Statut ton={ETATS[etat].ton}>{ETATS[etat][isPt ? 'pt' : 'fr']}</Statut>
          </button>
        )
      })}
      {coupee && <p className="vazio">{phraseDuManque('incomplète', isPt)}</p>}
    </>
  )
}

const originesDe = ({ pays, jour }: AnalyseLue, isPt: boolean): string =>
  [pays && nomDuPays(pays, isPt), jour && jourMoisAnnee(jour)].filter(Boolean).join(' · ') || ABSENT
