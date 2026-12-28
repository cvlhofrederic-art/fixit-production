'use client'

import type { ReactNode } from 'react'
import { Check, CircleCheck, CircleHelp, Info, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { Tour } from '@/hooks/dashboard/useDictionnaireMateriaux'
import { resoudreEtapes } from '@/lib/dictionnaire-materiaux'
import { etapesPourAffichage } from '@/lib/dictionnaire-materiaux/ia/analyse'
import { Tuile } from '../commun/Etiquettes'
import { COUPER } from '../commun/classes'
import { POINT } from '../commun/formats'
import type { Teinte } from './apparences'
import { useDicionario } from './contexte'
import { BoutonCopier } from './FicheDeSituation'
import { Etapes, LigneDeSituation } from './Lignes'
import { combien } from './textes'

interface ReponseDeLIAProps {
  tour: Tour
  onQuestion: (question: string) => void
}

/** Réponse de l'IA. Situations et matériaux viennent du dictionnaire : un identifiant qui n'y est pas n'est pas montré. */
export function ReponseDeLIA({ tour: { analyse, photos }, onQuestion }: Readonly<ReponseDeLIAProps>) {
  const { isPt, dico, libelles } = useDicionario()
  const etapes = resoudreEtapes(dico, etapesPourAffichage(analyse))
  // Dans l'ordre de la réponse : la plus proche d'abord.
  const situations = analyse.situations.flatMap((id) => dico.situations.find((situation) => situation.id === id) ?? [])
  const materiaux = new Set(etapes.flatMap(({ lignes }) => lignes.map(({ materiau }) => materiau.id))).size
  const { resume, conseils, attention, questions, horsCatalogue } = analyse
  return (
    <div className="dm-rp">
      <EnTeteDeLaReponse situations={situations.length} materiaux={materiaux} photos={photos.length} />
      {resume && <p style={COUPER}>{resume}</p>}
      {etapes.length > 0 && (
        <section className="dm-st">
          <div className="dm-h"><h3>{libelles.materiauxAUtiliser}</h3><BoutonCopier titre={libelles.materiauxAUtiliser} etapes={etapes} /></div>
          <Etapes etapes={etapes} classe="dm-sm" />
        </section>
      )}
      {situations.length > 0 && (
        <section className="dm-st" aria-label={libelles.fichesProches}>
          <ul className="dm-l">{situations.map((situation) => <li key={situation.id}><LigneDeSituation situation={situation} avecDomaine /></li>)}</ul>
        </section>
      )}
      <Bloc teinte="g" icone={CircleCheck} titre={libelles.conseils} lignes={conseils} />
      <Bloc teinte="a" icone={TriangleAlert} titre={libelles.attention} lignes={attention} />
      {questions.length > 0 && (
        <CadreDuBloc teinte="b" icone={CircleHelp} titre={libelles.questions}>
          <div className="dm-chips">
            {questions.map((question, i) => <button key={`${i}-${question}`} type="button" className="chip tom tom-b" style={COUPER} onClick={() => onQuestion(question)}>{question}</button>)}
          </div>
        </CadreDuBloc>
      )}
      <Bloc teinte="m" icone={Info} titre={isPt ? libelles.horsCatalogue : 'Hors dictionnaire'} lignes={horsCatalogue} />
    </div>
  )
}

/** Ce que l'IA a trouvé, en deux lignes ; sinon, qu'il lui faut un détail de plus. */
function EnTeteDeLaReponse({ situations, materiaux, photos }: Readonly<{ situations: number; materiaux: number; photos: number }>) {
  const { isPt } = useDicionario()
  const lues = photos > 0 && combien(photos, 'photo', isPt)
  const titre = () => {
    if (situations > 0) return combien(situations, 'reconnue', isPt)
    if (materiaux > 0) return combien(materiaux, 'propose', isPt)
    return isPt ? 'Preciso de mais um detalhe' : 'Il me faut un détail de plus'
  }
  const aucune = isPt ? 'Não encontrei uma situação do dicionário com esta descrição.' : "Je n'ai pas trouvé de situation du dictionnaire avec cette description."
  const trouve = [situations > 0 && materiaux > 0 && combien(materiaux, 'materiau', isPt), lues].filter(Boolean).join(POINT)
  return (
    <div className="dm-rh">
      <Tuile icone={Sparkles} teinte="y" />
      <div><b>{titre()}</b>{situations + materiaux > 0 ? trouve && <small>{trouve}</small> : <small>{aucune}</small>}</div>
    </div>
  )
}

interface CadreDuBlocProps { teinte: Teinte; icone: LucideIcon; titre: string; children: ReactNode }

function CadreDuBloc({ teinte, icone: Icone, titre, children }: Readonly<CadreDuBlocProps>) {
  return <section className={`dm-bx tom-${teinte}`}><h4><Icone className="i" aria-hidden="true" /><span>{titre}</span></h4>{children}</section>
}

function Bloc({ lignes, ...cadre }: Readonly<Omit<CadreDuBlocProps, 'children'> & { lignes: readonly string[] }>) {
  if (lignes.length === 0) return null
  return (
    <CadreDuBloc {...cadre}>
      <ul>{lignes.map((ligne, i) => <li key={`${i}-${ligne}`}><Check className="i" aria-hidden="true" /><span style={COUPER}>{ligne}</span></li>)}</ul>
    </CadreDuBloc>
  )
}
