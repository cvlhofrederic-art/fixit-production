'use client'

import type { ReactNode } from 'react'
import { CheckCheck, CircleCheck, ClockAlert, Flag, ListChecks } from 'lucide-react'
import { cleDate } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import type { ContenuBulle } from '../commun/Bulle'
import { COUPER } from '../commun/classes'
import { ficheDuChantier } from '../commun/ficheDuChantier'
import { compte, INSECABLE, jourCourt, jourMois, joursEntre, nombre, POINT, pourcent } from '../commun/formats'
import { jourDecale } from '../commun/echelle'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import type { DonneesMiniGraphique } from '../commun/MiniGraphique'
import { enPourcent, estDatee, repereDe, type ChantierSuivi, type Tache, type TacheDatee } from './lignes'

/** Jours montrés par « À finir sous 10 jours », aujourd'hui compris. */
const HORIZON = 10

interface IndicateursProps {
  /** Celles de tous les chantiers, ou d'un seul. */
  taches: readonly Tache[]
  unSeul: boolean
  aujourdhui: Date
  /** Montre un chantier dans l'écran Chantiers ; absent si ce compte ne l'ouvre pas. */
  voir?: (id: string) => void
}

/** Les tâches, jamais les chantiers : celles en cours, terminées, en retard et bientôt finies. */
export default function IndicateursDuPlanning({ taches, unSeul, aujourdhui, voir }: Readonly<IndicateursProps>) {
  const isPt = useLocale() === 'pt'
  const enCours = taches.filter(({ statut }) => statut === 'en_cours').sort(parFin)
  const terminees = taches.filter(({ statut }) => statut === 'terminé')
  const enRetard = taches.filter(({ statut }) => statut === 'en_retard')
  const bientot = taches.filter(estDatee).filter((tache) => finitBientot(tache, aujourdhui)).sort(parFin)
  // Sans retard, les tâches en cours prennent la place des retards, en vert.
  const surveillees = enRetard.length > 0 ? enRetard : enCours
  const jours = Array.from({ length: HORIZON }, (_, i) => jourDecale(aujourdhui, i))
  const finissentLe = (jour: Date) => bientot.filter(({ fin }) => cleDate(fin) === cleDate(jour))

  const fiches = (liste: readonly Tache[]) => chantiersDe(liste).map((chantier) => ficheDuChantier(chantier, { isPt, voir }))
  const contenu = (liste: readonly Tache[], titre: string): ContenuBulle | undefined => (liste.length > 0 ? { fiches: fiches(liste), titre } : undefined)
  const deLaTache = (liste: readonly Tache[]) => (rang: number) => (liste[rang] ? contenu([liste[rang]], liste[rang].nom) : undefined)
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={ListChecks} ton="y" libelle={isPt ? 'Tarefas em curso' : 'Tâches en cours'} fiches={fiches(enCours)} contenuDe={deLaTache(enCours)}
        {...combien(enCours, unSeul ? taches.length : undefined, isPt)}
      />
      <Indicateur icone={CheckCheck} ton="ok" libelle={isPt ? 'Concluídas' : 'Terminées'} {...partFaite(terminees.length, taches.length, isPt)} />
      <Indicateur
        icone={enRetard.length > 0 ? ClockAlert : CircleCheck} libelle={isPt ? 'Em atraso' : 'En retard'} fiches={fiches(enRetard)} contenuDe={deLaTache(surveillees)}
        {...retards(enRetard, surveillees, unSeul, isPt)}
      />
      <Indicateur
        icone={Flag} ton="warn" libelle={isPt ? 'A terminar em 10 dias' : 'À finir sous 10 jours'} fiches={fiches(bientot)}
        contenuDe={(rang) => contenu(finissentLe(jours[rang]), jourEnBref(jours[rang], isPt))}
        {...finsProches(bientot, jours.map((jour) => ({ jour, chantiers: chantiersDe(finissentLe(jour)) })), isPt)}
      />
    </RangeeIndicateurs>
  )
}

const parFin = (a: Tache, b: Tache): number => (a.fin?.getTime() ?? Infinity) - (b.fin?.getTime() ?? Infinity) || 0

function finitBientot({ statut, fin }: TacheDatee, aujourdhui: Date): boolean {
  const jours = joursEntre(aujourdhui, fin)
  return statut !== 'terminé' && statut !== 'en_retard' && jours >= 0 && jours < HORIZON
}

/** Les chantiers de ces tâches, chacun une fois. */
const chantiersDe = (taches: readonly Tache[]): ChantierSuivi[] => [...new Map(taches.map(({ chantier }) => [chantier.id, chantier])).values()]
const reperes = (chantiers: readonly ChantierSuivi[]): string => chantiers.map(repereDe).join(', ')

const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>
/** « Lun 28/12 » */
const jourEnBref = (jour: Date, isPt: boolean): string => `${jourCourt(jour, isPt)}${INSECABLE}${jourMois(jour)}`

/** Une pastille par tâche, qui ouvre son chantier. `ton` : celui du retard ; sinon, la couleur du chantier. */
const pastilles = (taches: readonly Tache[], ton?: 'r' | 'g'): DonneesMiniGraphique => ({
  type: 'pastilles',
  elements: taches.map(({ nom, chantier, avancement }) => {
    const detail = `${repereDe(chantier)} · ${enPourcent(avancement)}`
    return { ...(ton ? { couleur: ton } : { teinte: chantier.couleur }), bulle: bulle(nom, detail), ouvre: `${nom} · ${detail}` }
  }),
})

/** `total` : dans un seul chantier, ses tâches, au lieu du nombre de chantiers. */
function combien(enCours: readonly Tache[], total: number | undefined, isPt: boolean): Chiffres {
  const [tache, chantier] = isPt ? ['tarefa', 'obra'] : ['tâche', 'chantier']
  const mot = total === undefined ? chantier : tache
  const legende = compte(total ?? chantiersDe(enCours).length, mot, `${mot}s`, isPt)
  return { valeur: nombre(enCours.length), legende: `${isPt ? 'em' : 'sur'} ${legende}`, graphique: pastilles(enCours) }
}

function partFaite(terminees: number, total: number, isPt: boolean): Chiffres {
  const pourcentage = total > 0 ? (terminees / total) * 100 : 0
  return {
    valeur: nombre(terminees), complement: <small className="kpi-de">{`/${nombre(total)}`}</small>,
    legende: `${pourcent(pourcentage)} ${isPt ? 'do planeamento' : 'du planning'}`,
    graphique: { type: 'graduations', pourcentage, couleur: 'g', bulle: <><b>{terminees}</b> {isPt ? 'de' : 'sur'} <b>{total}</b></> },
  }
}

/** Dans un seul chantier, son numéro se lit déjà partout : la légende nomme la première tâche en retard. */
function retards(enRetard: readonly Tache[], surveillees: readonly Tache[], unSeul: boolean, isPt: boolean): Chiffres {
  if (enRetard.length === 0) {
    return { ton: 'ok', valeur: nombre(0), legende: isPt ? 'tudo dentro do prazo' : 'tout est dans les temps', graphique: pastilles(surveillees, 'g') }
  }
  return {
    ton: 'bad', valeur: nombre(enRetard.length), legende: unSeul ? <span style={COUPER}>{enRetard[0].nom}</span> : reperes(chantiersDe(enRetard)),
    graphique: pastilles(surveillees, 'r'),
  }
}

function finsProches(bientot: readonly TacheDatee[], jours: readonly { jour: Date; chantiers: readonly ChantierSuivi[] }[], isPt: boolean): Chiffres {
  const prochaine = bientot[0]
  const [annonce, aucune] = isPt ? ['próxima a', 'nenhuma por agora'] : ['prochaine le', 'aucune pour le moment']
  return {
    valeur: nombre(bientot.length), legende: prochaine ? `${annonce} ${jourMois(prochaine.fin)}` : aucune,
    graphique: {
      type: 'cases',
      elements: jours.map(({ jour, chantiers }) => {
        const nom = jourEnBref(jour, isPt)
        const texte = jourCourt(jour, isPt).charAt(0)
        if (chantiers.length === 0) return { texte, bulle: bulle(nom, isPt ? 'nada previsto' : 'rien de prévu') }
        return { texte, couleur: 'a', bulle: bulle(nom, reperes(chantiers)), ouvre: `${nom} · ${reperes(chantiers)}` }
      }),
    },
  }
}
