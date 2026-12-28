'use client'

import { useRef, useState } from 'react'
import { CircleCheck, ClockAlert, Info, Landmark, Lock, TrendingUp, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../commun/classes'
import type { Aller } from '../commun/EcranFinal'
import { Compteur, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { rendreLeFocus } from '../commun/focus'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { montrerLeDetail } from '../commun/montrerLeDetail'
import Fiscalite from './Fiscalite'
import IndicateursDuBilan from './IndicateursDuBilan'
import { Lea } from './Lea'
import type { LigneCompta } from './lignes'
import { listesNonLues, NonLu } from './Manques'
import { alertesDe, conseilsDe, type Sujet } from './mots'
import Repartition from './Repartition'
import Simulateur from './Simulateur'
import type { Contabilidade } from './useContabilidade'

/** Onglet d'arrivée : ce que les chantiers ont rapporté et coûté, et ce qu'il en reste à la société. */
export default function TableauDeBord({ donnees, aller }: Readonly<{ donnees: Contabilidade; aller: Aller }>) {
  const [choisi, setChoisi] = useState<string>()
  // Le simulateur s'ouvre juste après elle, plus haut que le tableau.
  const fiscalite = useRef<HTMLDivElement>(null)
  const { chantiers } = donnees
  const lignes = estManque(chantiers) ? [] : chantiers
  const ouverte = lignes.find(({ id }) => id === choisi)
  const choisir = (id: string): void => {
    setChoisi(id === choisi ? undefined : id)
    if (id !== choisi) requestAnimationFrame(() => { montrerLeDetail(fiscalite.current) })
  }
  const fermer = (): void => {
    setChoisi(undefined)
    // Le bouton de fermeture part avec le simulateur : Tab repart du chantier simulé.
    rendreLeFocus(document.querySelector('.co-row.sel'))
  }
  return (
    <>
      <IndicateursDuBilan donnees={donnees} />
      <section className="cia-top cia-n2">
        <Alertes donnees={donnees} lignes={lignes} />
        <ConseilsDeLea donnees={donnees} lignes={lignes} />
      </section>
      <div className="cia-top so" ref={fiscalite}><Fiscalite donnees={donnees} /></div>
      {/* Un autre chantier repart de zéro jour de retard et d'aucun ouvrier de plus. */}
      {ouverte && <Simulateur key={ouverte.id} ligne={ouverte} reglages={donnees.settings} regle={donnees.reglagesEnregistres} objectif={donnees.objectif} fermer={fermer} />}
      <Repartition donnees={donnees} lignes={lignes} choisi={choisi} choisir={choisir} aller={aller} />
    </>
  )
}

interface PartieProps { donnees: Contabilidade; lignes: readonly LigneCompta[] }

function Alertes({ donnees, lignes }: Readonly<PartieProps>) {
  const isPt = useLocale() === 'pt'
  const { chantiers, chantiersConnus, lectures, resultat, relire } = donnees
  const nonLues = estManque(chantiers) ? undefined : listesNonLues(lectures, isPt)
  const alertes = alertesDe(lignes, donnees, chantiersConnus === true, isPt)
  return (
    <div className="cia-al card">
      <div className="card-h"><h2 className="card-t strong">{isPt ? 'Alertas' : 'Alertes'}</h2>{alertes.length > 0 && <Compteur>{alertes.length}</Compteur>}</div>
      {alertes.map(({ cle, ton, texte }) => {
        const Icone = ton === 'info' ? Info : TriangleAlert
        return <p key={cle} className={`cia-a ${ton}`} style={COUPER}><Icone className="i" aria-hidden="true" />{texte}</p>
      })}
      {estManque(chantiers) && <NonLu manque={chantiers} relire={relire} />}
      {nonLues && <NonLu manque="non lue" relire={relire}>{nonLues}</NonLu>}
      {!estManque(chantiers) && !nonLues && alertes.length === 0 && <RienASignaler manque={estManque(resultat) ? resultat : undefined} controles={lignes.length} />}
      {!estManque(chantiers) && estManque(chantiersConnus) && chantiersConnus !== 'non lue' && <p className="cap">{sansRetards(chantiersConnus, isPt)}</p>}
    </div>
  )
}

/** Une marge et des pertes qui n'ont pas pu se calculer ne permettent pas de dire que tout va bien. */
function RienASignaler({ manque, controles }: Readonly<{ manque?: Manque; controles: number }>) {
  const isPt = useLocale() === 'pt'
  if (controles === 0) return <EtatVide titre={isPt ? 'Nenhuma obra a verificar' : 'Aucun chantier à vérifier'} />
  if (manque) return <EtatVide titre={isPt ? 'Margem e perdas não verificadas' : 'Marge et pertes non vérifiées'} phrase={phraseDuManque(manque, isPt)} />
  return <EtatVide icone={CircleCheck} titre={isPt ? 'Sem alertas' : 'Aucune alerte'} />
}

function sansRetards(manque: Manque, isPt: boolean): string {
  if (manque === 'ferme') return isPt ? 'Atrasos não verificados: esta conta não vê as fichas das obras.' : 'Retards non vérifiés : ce compte ne voit pas les fiches des chantiers.'
  return isPt ? 'Atrasos não verificados: lista das obras incompleta.' : 'Retards non vérifiés : liste des chantiers incomplète.'
}

const TUILES: Readonly<Record<Sujet, readonly [LucideIcon, TeinteTuile]>> = {
  rentable: [TrendingUp, 'g'], objectif: [TriangleAlert, 'a'], retard: [ClockAlert, 'p'], charges: [Lock, 'b'], impot: [Landmark, 'v'],
}

const sansConseil = (isPt: boolean): string => (isPt ? 'Registe horas e despesas nas suas obras: a análise aparece aqui.' : "Enregistrez des heures et des dépenses sur vos chantiers : l'analyse s'affiche ici.")

function ConseilsDeLea({ donnees, lignes }: Readonly<PartieProps>) {
  const isPt = useLocale() === 'pt'
  const { chantiers, chantiersConnus, resultat } = donnees
  const conseils = conseilsDe(lignes, donnees, chantiersConnus === true, isPt)
  const manque = [chantiers, resultat].find(estManque)
  return (
    <aside className="card cia-lea">
      <h2 className="oc-h"><Lea />Léa</h2>
      {conseils.map(({ sujet, texte }) => {
        const [icone, teinte] = TUILES[sujet]
        return <p key={sujet} style={COUPER}><Tuile icone={icone} teinte={teinte} /><span>{texte}</span></p>
      })}
      {conseils.length === 0 && <p><span>{manque ? phraseDuManque(manque, isPt) : sansConseil(isPt)}</span></p>}
    </aside>
  )
}
