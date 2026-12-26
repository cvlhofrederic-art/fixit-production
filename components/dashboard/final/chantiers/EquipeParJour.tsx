'use client'

import { useId, useState } from 'react'
import { CalendarDays, RotateCcw } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { reprendreEquipeHabituelle, type EquipeParJour as Retouches } from '@/lib/btp/equipe-par-jour'
import { basculerPresence, choixDuJour, journeeDeLEquipe, joursRetouches, nomsCourts, type JourneeEquipe, type PlanningParJour } from '@/lib/btp/journee-equipe'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { CalendrierDuMois, type CaseDuMois } from '../commun/CalendrierDuMois'
import { nomDeLEmploye } from '../commun/chantier'
import { Tuile } from '../commun/Etiquettes'
import { compte, jourCourt, jourMoisAnnee, POINT } from '../commun/formats'

interface EquipeParJourProps {
  planning: PlanningParJour
  changer: (retouches: Retouches) => void
}

/** L'équipe habituelle, jour par jour : un jour choisi se retouche, ou se remet comme les autres. */
export function EquipeParJour({ planning, changer }: Readonly<EquipeParJourProps>) {
  const isPt = useLocale() === 'pt'
  const id = useId()
  const [choisi, choisir] = useState<string | null>(null)
  const { jours, tronque } = planning
  const dates = new Set(jours)
  const nomDe = nomsDesEmployes(planning, isPt)
  const retouches = joursRetouches(planning)
  return (
    <div className="fld" role="group" aria-labelledby={id}>
      <span className="lbl jn-h" id={id}>
        <Tuile icone={CalendarDays} teinte="b" />{isPt ? 'Equipa por dia' : 'Équipe par jour'}
        {retouches > 0 && <span className="ax-sr">{POINT}{compte(retouches, isPt ? 'dia alterado' : 'jour modifié', isPt ? 'dias alterados' : 'jours modifiés', isPt)}</span>}
      </span>
      {jours.length === 0 ? (
        <p className="cap">
          {isPt ? 'Indique as datas de início e de fim para ajustar a equipa dia a dia.' : "Indiquez les dates de début et de fin pour ajuster l'équipe jour par jour."}
        </p>
      ) : (
        <div className="ob-cal">
          <CalendrierDuMois
            debut={jours[0]} fin={jours[jours.length - 1]} choisi={choisi} choisir={choisir} legende={isPt ? 'Equipa alterada' : 'Équipe modifiée'}
            decrire={(jour) => (dates.has(jour) ? caseDe(journeeDeLEquipe(jour, planning), nomDe, isPt) : undefined)}
          />
          {tronque && (
            <p className="cap">
              {isPt ? 'Obra muito longa: só são mostrados os primeiros dias. Verifique as datas.' : 'Chantier très long : seuls les premiers jours sont affichés. Vérifiez les dates.'}
            </p>
          )}
          {choisi && dates.has(choisi) && <JourChoisi jour={choisi} planning={planning} changer={changer} nomDe={nomDe} isPt={isPt} />}
        </div>
      )}
    </div>
  )
}

/** Nom entier d'un employé ; à défaut de fiche, celui de son pointage. */
function nomsDesEmployes(planning: PlanningParJour, isPt: boolean): (id: string) => string {
  const parId = new Map(planning.membresTous.map((membre) => [membre.id.toLowerCase(), nomDeLEmploye(membre)]))
  const sansFiche = nomsCourts(planning, isPt)
  return (id) => parId.get(id.toLowerCase()) || sansFiche(id)
}

/** Une journée pointée compte ceux qui ont pointé et ceux qui étaient prévus ; les autres, ceux qui sont attendus. */
function caseDe({ pointe, presents, retouche, ouvre, ferie }: JourneeEquipe, nomDe: (id: string) => string, isPt: boolean): CaseDuMois {
  const personnes = pointe ? [...pointe.pointes.map(({ id }) => id), ...pointe.prevus] : presents
  const personne = isPt ? 'Ninguém' : 'Personne'
  const titre = [
    ferie && `${isPt ? 'Feriado' : 'Férié'} · ${ferie}`,
    // Un jour de repos n'attend personne : le dire serait répéter le calendrier.
    (personnes.length > 0 || ouvre) && (personnes.map(nomDe).join(', ') || personne),
  ].filter(Boolean).join(' · ')
  const repos = ferie ? 'férié' : 'semaine'
  return { nombre: personnes.length, titre: titre || undefined, modifie: retouche, repos: ouvre ? undefined : repos }
}

interface JourChoisiProps extends EquipeParJourProps { jour: string; nomDe: (id: string) => string; isPt: boolean }

function JourChoisi({ jour, planning, changer, nomDe, isPt }: Readonly<JourChoisiProps>) {
  const id = useId()
  const journee = journeeDeLEquipe(jour, planning)
  const { presents, retouche, ferie } = journee
  const choix = choixDuJour(planning.membres, presents, nomDe)
  const date = `${jourCourt(dateDeCle(jour), isPt)} ${jourMoisAnnee(dateDeCle(jour))}`
  return (
    <div className="cal-ed" role="group" aria-labelledby={id}>
      <b id={id}>{isPt ? 'Equipa de' : 'Équipe du'} {date}{ferie && ` · ${ferie}`}</b>
      <Pointage journee={journee} nomDe={nomDe} isPt={isPt} />
      {choix.length === 0 && <p className="cap">{isPt ? 'Nenhum colaborador. Adicione-os em «Equipas».' : 'Aucun employé. Ajoutez-en dans « Équipes ».'}</p>}
      <div className="ck-l">
        {choix.map((membre) => {
          const nom = nomDeLEmploye(membre)
          return (
            <label key={membre.id} className="ck-c jn-pe">
              <Avatar nom={nom} className="mg-av" />
              <input type="checkbox" checked={presents.includes(membre.id.toLowerCase())} onChange={() => changer(basculerPresence(jour, membre.id, planning))} />
              <span><b>{nom}</b></span>
            </label>
          )
        })}
      </div>
      {retouche && (
        <button
          type="button" className="btn btn-sm" aria-label={isPt ? `Repor a equipa habitual em ${date}` : `Rétablir l'équipe habituelle le ${date}`}
          onClick={() => changer(reprendreEquipeHabituelle(planning.equipeParJour, jour))}
        >
          <RotateCcw className="i" aria-hidden="true" />{isPt ? 'Repor' : 'Rétablir'}
        </button>
      )}
    </div>
  )
}

/** Qui a pointé ce jour-là : ces heures comptent, et se corrigent dans Pointage. */
function Pointage({ journee: { pointe }, nomDe, isPt }: Readonly<{ journee: JourneeEquipe; nomDe: (id: string) => string; isPt: boolean }>) {
  if (!pointe) return null
  const journeeEntiere = isPt ? 'dia' : 'journée'
  const pointes = pointe.pointes.map(({ id, heures }) => `${nomDe(id)} ${heures === null ? journeeEntiere : heuresEcrites(heures)}`).join(' · ')
  const prevus = pointe.prevus.map(nomDe).join(', ')
  return (
    <p className="cap">
      {pointes}{prevus && ` + ${prevus} ${isPt ? '(previsto, sem ponto)' : '(prévu, sans pointage)'}`}
      {' — '}{isPt ? 'registo de ponto (corrige-se em Registo de horas)' : 'pointage (se corrige dans Pointage)'}
    </p>
  )
}

/** « 7,5 h », « 8 h » */
const heuresEcrites = (heures: number): string => `${String(Math.round(heures * 100) / 100).replace('.', ',')} h`
