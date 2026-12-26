'use client'

import { Pencil, Plus } from 'lucide-react'
import { CALQUE_CHANTIERS, CALQUE_RESERVATIONS } from '@/hooks/dashboard/useAgendaBtp'
import { COUPER } from '../commun/classes'
import type { DonneesAgenda } from './useDonneesAgenda'

interface BarreAgendasProps {
  donnees: DonneesAgenda
  /** Absents si ce compte ne modifie pas l'agenda. */
  creer?: () => void
  modifier?: () => void
}

/** Agendas et calques montrés sur cet appareil. Un agenda décoché ne sonne plus ici non plus. */
export default function BarreAgendas({ donnees, creer, modifier }: Readonly<BarreAgendasProps>) {
  const { isPt, agendas, masques, basculer, contexte, ecriture, invite, voitLesChantiers } = donnees
  const aide = isPt ? 'Uma agenda desmarcada não aparece nem dá lembretes neste aparelho.' : 'Un agenda décoché ne se montre plus et ne sonne plus sur cet appareil.'
  const premier = isPt ? 'A primeira marcação cria a Agenda da empresa.' : "Le premier rendez-vous crée l'Agenda de la société."
  const modification = isPt ? 'Editar uma agenda' : 'Modifier un agenda'
  const calque = (id: string, nom: string) => (
    <label className="ag-cal"><input type="checkbox" checked={!masques.has(id)} onChange={() => basculer(id)} />{nom}</label>
  )
  return (
    <div className="ag-bar">
      <span className="cap">Agendas</span>
      {agendas.map(({ id, nom, couleur }) => (
        <label key={id} className="ag-cal" title={aide} style={COUPER}>
          <input type="checkbox" checked={!masques.has(id)} onChange={() => basculer(id)} /><i style={{ background: couleur, flexShrink: 0 }} />{nom}
        </label>
      ))}
      {contexte?.disponible && ecriture && agendas.length === 0 && <span className="cap">{premier}</span>}
      {creer && <button type="button" className="btn btn-sm" onClick={creer}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova agenda' : 'Nouvel agenda'}</button>}
      {/* Une icône seule : la barre tient sur une ligne, comme dans la maquette. */}
      {modifier && agendas.length > 0 && (
        <button type="button" className="icon-btn sm" title={modification} aria-label={modification} onClick={modifier}><Pencil className="i" aria-hidden="true" /></button>
      )}
      {voitLesChantiers && calque(CALQUE_CHANTIERS, isPt ? 'Início e fim das obras' : 'Début et fin des chantiers')}
      {!invite && calque(CALQUE_RESERVATIONS, isPt ? 'Reservas de clientes' : 'Réservations clients')}
    </div>
  )
}
