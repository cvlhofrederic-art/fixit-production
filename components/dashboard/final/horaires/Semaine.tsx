'use client'

import type { ReactNode } from 'react'
import type { Borne } from '@/hooks/dashboard/useHorairesSociete'
import { heuresInversees, lotsCoches, type JourDeReservation, type LotsParJour } from '@/lib/agenda/horaires'
import { useTranslation } from '@/lib/i18n/context'
import type { Service } from '@/lib/types'
import { classes } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { compte } from '../commun/formats'
import { estManque, type Manque } from '../commun/manque'
import { jourAbrege, lotsRetires, nomDuJour, type Lot } from './lignes'
import LotsDuJour from './LotsDuJour'

export interface GestesDeLaSemaine {
  changerHeure: (jour: number, borne: Borne, heure: string) => void
  basculerJour: (jour: JourDeReservation) => void
  basculerLot: (jour: number, lot: string) => void
}

interface SemaineProps extends GestesDeLaSemaine {
  semaine: readonly JourDeReservation[]
  lots: readonly Lot[] | Manque
  services: readonly Service[]
  parJour: LotsParJour
  modifiable: boolean
  isPt: boolean
}

/** Carte « Horaires d'intervention » : un jour par ligne, ses heures et ses lots. */
export default function Semaine({ semaine, lots, services, parJour, isPt, ...reste }: Readonly<SemaineProps>) {
  const ouverts = semaine.filter(({ etat }) => etat === 'ouvert').length
  return (
    <article className="card hr-card">
      <h2 className="oc-h">{isPt ? 'Horários de intervenção' : "Horaires d'intervention"}</h2>
      <div className="hr-top oc-act">
        <Statut ton={ouverts ? 'ok' : 'warn'}>{compte(ouverts, isPt ? 'dia ativo' : 'jour actif', isPt ? 'dias ativos' : 'jours actifs', isPt)}</Statut>
      </div>
      {semaine.map((jour, rang) => {
        const coches = [...new Set(lotsCoches(parJour, jour.jour))]
        // Sans lot actif, comme dans le design actuel : ni liste, ni étiquette.
        const duJour = estManque(lots) || lots.length === 0 ? undefined : [...lots, ...lotsRetires(coches, services, isPt)]
        return <Jour key={jour.jour} jour={jour} rang={rang} lots={duJour} coches={coches} isPt={isPt} {...reste} />
      })}
    </article>
  )
}

interface JourProps extends GestesDeLaSemaine {
  jour: JourDeReservation
  /** Place dans la semaine, lundi = 0 : la couleur du jour. */
  rang: number
  lots?: readonly Lot[]
  coches: readonly string[]
  modifiable: boolean
  isPt: boolean
}

function Jour({ jour, rang, lots, coches, modifiable, isPt, changerHeure, basculerJour, basculerLot }: Readonly<JourProps>) {
  const { t } = useTranslation()
  const nom = nomDuJour(jour.jour, t)
  const ouvert = jour.etat === 'ouvert'
  return (
    <div className={classes('hr-dia', !ouvert && 'off')}>
      <div className="hr-row">
        <b className="hr-n"><span className={`dp d${rang}`}>{jourAbrege(jour.jour, isPt)}</span>{nom}</b>
        {ouvert ? <Heures jour={jour} nom={nom} modifiable={modifiable} isPt={isPt} changer={changerHeure} /> : <span className="hr-h fe">{motDuJourFerme(jour, isPt)}</span>}
        {ouvert && lots ? <span className="hr-pill">{lotsChoisis(coches.length, isPt)}</span> : <span />}
        <label className="sw" title={titreDeLInterrupteur(nom, ouvert, isPt)}>
          <input type="checkbox" checked={ouvert} disabled={!modifiable} onChange={() => basculerJour(jour)} aria-label={`${nom} ${isPt ? 'ativo' : 'actif'}`} /><i />
        </label>
      </div>
      {ouvert && heuresInversees(jour) && (
        <Remarque>{isPt ? 'A hora de fim é anterior à de início: os clientes não encontram horários neste dia.' : "L'heure de fin précède celle du début : les clients ne trouvent aucun créneau ce jour-là."}</Remarque>
      )}
      {ouvert && lots && <LotsDuJour jour={nom} lots={lots} coches={coches} basculer={(lot) => basculerLot(jour.jour, lot)} modifiable={modifiable} isPt={isPt} />}
    </div>
  )
}

const Remarque = ({ children }: Readonly<{ children: ReactNode }>) => <div className="hr-lt"><small className="cap">{children}</small></div>

interface HeuresProps {
  jour: JourDeReservation
  nom: string
  modifiable: boolean
  isPt: boolean
  changer: GestesDeLaSemaine['changerHeure']
}

function Heures({ jour, nom, modifiable, isPt, changer }: Readonly<HeuresProps>) {
  const champ = (borne: Borne, libelle: string) => (
    <input type="time" value={jour[borne]} disabled={!modifiable} aria-label={`${libelle} ${nom}`} onChange={(e) => changer(jour.jour, borne, e.target.value)} />
  )
  return <span className="hr-h">{champ('debut', isPt ? 'Início' : 'Début')} {isPt ? 'às' : 'à'} {champ('fin', isPt ? 'Fim' : 'Fin')}</span>
}

function motDuJourFerme({ etat }: JourDeReservation, isPt: boolean): string {
  if (etat === 'jamais réglé') return isPt ? 'Por definir' : 'Pas encore réglé'
  return isPt ? 'Fechado' : 'Fermé'
}

function lotsChoisis(combien: number, isPt: boolean): string {
  if (combien === 0) return isPt ? 'Todos os lotes' : 'Tous les lots'
  return compte(combien, isPt ? 'lote' : 'lot', isPt ? 'lotes' : 'lots', isPt)
}

/** Mots de la maquette, majuscules comprises. */
function titreDeLInterrupteur(nom: string, ouvert: boolean, isPt: boolean): string {
  if (isPt) return `${ouvert ? 'Desativar' : 'Ativar'} ${nom}`
  return ouvert ? `Désactiver ${nom}` : `Activer ${nom.toLowerCase()}`
}
