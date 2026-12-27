'use client'

import { useMemo } from 'react'
import { ClipboardCheck, Euro, FileText, Handshake, Lightbulb, ListChecks, Scale, Search, Sparkles, type LucideIcon } from 'lucide-react'
import { libelleTypeProjet, raisonDeLErreur, type AnalyseLue } from '@/lib/btp/analyse-dce'
import { lireResultat, type SectionDuResultat } from '@/lib/btp/resultat-dce'
import { useLocale } from '@/lib/i18n/context'
import { classes, COUPER, couperUnMotLong } from '../commun/classes'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { nomDuPays } from './statuts'

const SECTIONS: Readonly<Record<SectionDuResultat, { pt: string; fr: string; icone: LucideIcon; teinte: TeinteTuile }>> = {
  analyseMarche: { pt: 'Análise do concurso', fr: "Analyse de l'appel d'offres", icone: Search, teinte: 'b' },
  exigencesAdministratives: { pt: 'Requisitos', fr: 'Exigences', icone: ListChecks, teinte: 'a' },
  strategieReponse: { pt: 'Estratégia de resposta', fr: 'Stratégie de réponse', icone: Lightbulb, teinte: 'y' },
  memoireTechnique: { pt: 'Memória descritiva', fr: 'Mémoire technique', icone: FileText, teinte: 'v' },
  analyseFinanciere: { pt: 'Análise financeira', fr: 'Analyse financière', icone: Euro, teinte: 'g' },
  sousTraitance: { pt: 'Subempreitada', fr: 'Sous-traitance', icone: Handshake, teinte: 't' },
  checklistPreDepot: { pt: 'Lista de verificação antes da submissão', fr: 'Liste de contrôle avant dépôt', icone: ClipboardCheck, teinte: 'p' },
  scoring: { pt: 'Pontos fortes e pontos fracos', fr: 'Points forts et points faibles', icone: Scale, teinte: 'm' },
}

/** Une analyse : sa réponse, l'attente de sa réponse, ou pourquoi elle n'en a pas. */
export function ResultatAnalyse({ analyse }: Readonly<{ analyse: AnalyseLue }>) {
  const isPt = useLocale() === 'pt'
  const { titre, etat, result } = analyse
  if (etat === 'terminee') return <AnalyseTerminee analyse={analyse} />
  if (etat === 'enCours') {
    return (
      <article className="card ia-res">
        <p className="ia-wait" role="status" style={COUPER}><Sparkles className="i" aria-hidden="true" />{isPt ? `A IA está a analisar «${titre}»…` : `L'IA analyse « ${titre} »…`}</p>
      </article>
    )
  }
  const interrompue = isPt
    ? 'A análise foi interrompida: a página foi fechada antes da resposta. Inicie uma nova.'
    : "L'analyse a été interrompue : la page a été fermée avant la réponse. Lancez-en une nouvelle."
  return <SansReponse titre={titre} raison={etat === 'erreur' ? raisonDeLErreur(result, isPt) : interrompue} />
}

const SansReponse = ({ titre, raison }: Readonly<{ titre: string; raison: string }>) => (
  <article className="card ia-res">
    <h2 className="oc-h" style={couperUnMotLong(titre)}>{titre || ABSENT}</h2>
    <p className="bad">{raison}</p>
  </article>
)

function AnalyseTerminee({ analyse: { titre, pays, type, jour, result } }: Readonly<{ analyse: AnalyseLue }>) {
  const isPt = useLocale() === 'pt'
  const { note, probabilite, sections } = useMemo(() => lireResultat(result, isPt), [result, isPt])
  if (note === null && !probabilite && sections.length === 0) {
    return <SansReponse titre={titre} raison={isPt ? 'A resposta da IA está vazia. Inicie uma nova análise.' : "La réponse de l'IA est vide. Lancez une nouvelle analyse."} />
  }
  const faiteLe = jour && `${isPt ? 'analisado a' : 'analysé le'} ${jourMoisAnnee(jour)}`
  return (
    <article className="card ia-res">
      <h2 className="ia-t" style={couperUnMotLong(titre)}>{titre || ABSENT}</h2>
      <p className="cap">{[pays && nomDuPays(pays, isPt), libelleTypeProjet(type, isPt), faiteLe].filter(Boolean).join(' · ')}</p>
      {(note !== null || probabilite) && (
        <div className="ia-scs">
          {note !== null && <Note libelle={isPt ? 'Pontuação global' : 'Note globale'} texte={`${note} /100`} part={note} />}
          {probabilite && <Note libelle={isPt ? 'Probabilidade de adjudicação' : "Probabilité d'attribution"} {...probabilite} />}
        </div>
      )}
      {sections.map(({ cle, puces }) => {
        const { icone, teinte, ...nom } = SECTIONS[cle]
        return (
          <section key={cle} className={`ia-sec tom tom-${teinte} ia-2`}>
            <h3><Tuile icone={icone} teinte={teinte} />{isPt ? nom.pt : nom.fr}</h3>
            {/* La réponse est relue en entier, jamais modifiée : le rang suffit à reconnaître une puce. */}
            <ul>{puces.map((puce, i) => <li key={`${i}-${puce}`} style={couperUnMotLong(puce)}>{puce}</li>)}</ul>
          </section>
        )
      })}
    </article>
  )
}

function tonDe(part: number): string {
  if (part >= 70) return 'ok'
  return part >= 45 ? 'warn' : 'bad'
}

/** `part` : sur 100 ; null quand le texte n'a pas de nombre à dessiner. */
const Note = ({ libelle, texte, part }: Readonly<{ libelle: string; texte: string; part: number | null }>) => (
  <div className={classes('ia-sc', part !== null && tonDe(part))}>
    <small>{libelle}</small><b>{texte}</b>{part !== null && <i style={{ width: `${part}%` }} />}
  </div>
)
