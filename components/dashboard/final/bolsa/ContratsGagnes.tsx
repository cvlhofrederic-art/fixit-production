'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Building2, Star } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { missionsGagnees, type CandidatureLue } from '@/lib/marches/candidatures'
import type { EvaluationMarche } from '@/lib/marches/types'
import { useLocale } from '@/lib/i18n/context'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Compteur, Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, jourMoisAnnee } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'

interface ContratsGagnesProps {
  candidatures: readonly CandidatureLue[] | Manque
  /** Évaluations du donneur d'ordre déjà lues, par annonce. */
  evaluations: Readonly<Record<string, EvaluationMarche>>
  lireEvaluation: (marcheId: string) => Promise<void>
  /** Absent : ce compte ne donne pas d'avis. */
  evaluer?: (candidature: CandidatureLue) => void
}

const LECTURES_AU_PLUS = 20

/** Troisième onglet : les missions obtenues, l'évaluation reçue et celle à donner. */
export function ContratsGagnes({ candidatures, evaluations, lireEvaluation, evaluer }: Readonly<ContratsGagnesProps>) {
  const isPt = useLocale() === 'pt'
  const missions = useMemo(() => missionsGagnees(estManque(candidatures) ? [] : candidatures), [candidatures])
  // Seulement les missions qui ont un avis, une fois chacune : la route n'en rend qu'une à la fois, et trente par minute.
  const demandees = useRef(new Set<string>())
  const [repondues, setRepondues] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const aLire = missions.filter(({ avisRecu, marcheId }) => avisRecu && !evaluations[marcheId] && !demandees.current.has(marcheId))
    for (const { marcheId } of aLire.slice(0, LECTURES_AU_PLUS - demandees.current.size)) {
      demandees.current.add(marcheId)
      void lireEvaluation(marcheId).finally(() => setRepondues((autres) => new Set(autres).add(marcheId)))
    }
  }, [missions, evaluations, lireEvaluation])
  if (estManque(candidatures)) return <div className="card"><p className="vazio">{phraseDuManque(candidatures, isPt)}</p></div>
  return (
    <>
      <h2 className="bo-h">{isPt ? 'Contratos ganhos' : 'Contrats gagnés'} <Compteur>{missions.length}</Compteur></h2>
      <div className="bo-grid">
        {missions.length === 0 && <p className="vazio">{isPt ? 'Ainda não ganhou contratos na bolsa.' : "Vous n'avez pas encore gagné de contrat dans la bourse."}</p>}
        {missions.map((mission) => <Mission key={mission.id} mission={mission} evaluation={evaluations[mission.marcheId]} repondue={repondues.has(mission.marcheId)} evaluer={evaluer} isPt={isPt} />)}
      </div>
    </>
  )
}

interface MissionProps extends Pick<ContratsGagnesProps, 'evaluer'> {
  mission: CandidatureLue
  evaluation?: EvaluationMarche
  /** Le serveur a répondu sur son évaluation, même en échec. */
  repondue: boolean
  isPt: boolean
}

function Mission({ mission, evaluation, repondue, evaluer, isPt }: Readonly<MissionProps>) {
  const { titre, annonceur, ville, prix, miseAJour, avisRecu, evaluee, attribuee } = mission
  const { icone, teinte } = metierDe(titre)
  const commentaire = evaluation?.commentaire?.trim()
  return (
    <article className="card bo-c">
      <div className="bo-gh">
        <Tuile icone={icone} teinte={teinte} grande />
        <div>
          <h3 style={couperUnMotLong(titre)}>{titre || ABSENT}</h3>
          <p className="bo-m" style={couperUnMotLong(annonceur)}><Building2 className="i" aria-hidden="true" />{[annonceur, ville].filter(Boolean).join(' · ') || ABSENT}</p>
        </div>
      </div>
      <div className="bo-f">
        <span><small>{isPt ? 'Valor' : 'Montant'}</small><b>{prix === null ? ABSENT : euros(prix)}</b></span>
        <span><small>{isPt ? 'Ganho em' : 'Gagné le'}</small><b>{miseAJour ? jourMoisAnnee(dateDeCle(miseAJour)) : ABSENT}</b></span>
      </div>
      <NoteRecue note={evaluation?.note_globale} avisRecu={avisRecu} repondue={repondue} isPt={isPt} />
      {commentaire && <blockquote className="bo-q" style={COUPER}>{isPt ? `«${commentaire}»` : `«${INSECABLE}${commentaire}${INSECABLE}»`}</blockquote>}
      {/* La route ne prend un avis qu'une fois, et seulement quand le donneur d'ordre a attribué l'annonce. */}
      {evaluer && attribuee && !evaluee && (
        <div className="bo-a"><button type="button" className="btn" onClick={() => evaluer(mission)}><Star className="i" aria-hidden="true" />{isPt ? 'Avaliar este trabalho' : 'Évaluer cette mission'}</button></div>
      )}
      {evaluee && <span className="cap">{isPt ? 'Já deu a sua avaliação' : 'Vous avez donné votre avis'}</span>}
    </article>
  )
}

function NoteRecue({ note, avisRecu, repondue, isPt }: Readonly<{ note?: number | null; avisRecu: boolean; repondue: boolean; isPt: boolean }>) {
  if (!note) return <span className="cap">{sansNote(avisRecu, repondue, isPt)}</span>
  const pleines = Math.min(5, Math.max(1, Math.round(note)))
  return (
    <span className="bo-st" role="img" aria-label={isPt ? `${pleines} de 5 estrelas` : `${pleines} sur 5 étoiles`}>{'★'.repeat(pleines)}<i>{'★'.repeat(5 - pleines)}</i></span>
  )
}

function sansNote(avisRecu: boolean, repondue: boolean, isPt: boolean): string {
  if (!avisRecu) return isPt ? 'Avaliação pendente' : 'Évaluation en attente'
  if (!repondue) return isPt ? 'A carregar…' : 'Chargement…'
  return isPt ? 'Avaliação não carregada' : 'Évaluation non chargée'
}
