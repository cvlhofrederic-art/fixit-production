'use client'

import { useState } from 'react'
import { libelleJoursTravail } from '@/lib/btp/calendrier-obra'
import { Carte } from '../commun/Carte'
import type { Chantier } from '../commun/chantier'
import { COUPER } from '../commun/classes'
import { Echeance } from '../commun/Etiquettes'
import { compte, nomCourt } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import type { BullesDeLEcran } from './DuJour'
import { jourEnToutesLettres } from './lignes'
import { LigneABulle } from './Ouvrable'
import type { DonneesAgenda } from './useDonneesAgenda'

/** Chantiers montrés d'abord, et ajoutés par « Afficher plus ». */
const PAR_PAGE = 12

/** Chantiers actifs, de la fin la plus dépassée à la plus lointaine. Début, avancement et statut sont dans la bulle de chacun. */
export default function FinsDesChantiers({ donnees, bulles }: Readonly<{ donnees: DonneesAgenda; bulles: BullesDeLEcran }>) {
  const { isPt, fins, finsCoupees } = donnees
  const [montrees, setMontrees] = useState(PAR_PAGE)
  const total = estManque(fins) ? 0 : fins.length
  const auMoins = isPt ? 'Pelo menos ' : 'Au moins '
  return (
    <Carte
      titre={isPt ? 'Cronograma de fim das obras' : 'Calendrier de fin des chantiers'}
      droite={!estManque(fins) && (
        <span className="cap">{`${finsCoupees ? auMoins : ''}${compte(total, isPt ? 'obra ativa' : 'chantier actif', isPt ? 'obras ativas' : 'chantiers actifs', isPt)}`}</span>
      )}
    >
      {estManque(fins) && <p className="vazio">{phraseDuManque(fins, isPt)}</p>}
      {!estManque(fins) && total === 0 && <p className="vazio">{isPt ? 'Sem obras ativas com data de fim.' : 'Aucun chantier actif avec une date de fin.'}</p>}
      {!estManque(fins) && total > 0 && (
        <ul className="ag-cron">{fins.slice(0, montrees).map((chantier) => <Ligne key={chantier.id} chantier={chantier} bulles={bulles} isPt={isPt} />)}</ul>
      )}
      {total > montrees && (
        <button type="button" className="btn btn-sm" onClick={() => setMontrees(montrees + PAR_PAGE)}>
          {isPt ? `Mostrar mais (${total - montrees})` : `Afficher plus (${total - montrees})`}
        </button>
      )}
    </Carte>
  )
}

function Ligne({ chantier, bulles, isPt }: Readonly<{ chantier: Chantier; bulles: BullesDeLEcran; isPt: boolean }>) {
  const { id, numero, titre, client, fin, joursRestants, enRetard } = chantier
  const cle = `fin:${id}`
  if (!fin) return null
  return (
    <LigneABulle ouverte={bulles.ouverte === cle} ouvrir={(ancre, pointe) => bulles.ouvrir(cle, ancre, { pointe })}>
      {(ligne) => (
        <>
          <span className="c2" style={COUPER}>
            <b {...ligne}>{[client, nomCourt(titre)].filter(Boolean).join(' · ')}</b>
            <small>{[numero, `${isPt ? 'fim' : 'fin'} ${jourEnToutesLettres(fin, isPt)}`].filter(Boolean).join(' · ')}</small>
          </span>
          <Echeance jours={joursRestants} retard={enRetard}>{delai(chantier, isPt)}</Echeance>
        </>
      )}
    </LigneABulle>
  )
}

/** Délai passé sans retard : chantier pas commencé, ou aucun jour de travail perdu depuis. */
function delaiPasse(statut: Chantier['statut'], isPt: boolean): string {
  if (statut === 'En attente') return isPt ? 'Prazo terminado' : 'Délai dépassé'
  return isPt ? 'Prazo terminado, sem dia de trabalho perdido' : 'Délai terminé, sans jour de travail perdu'
}

/** « En retard de 3 jours ouvrés », « Encore 5 jours ». */
function delai({ enRetard, joursPerdus, joursOuvres, joursRestants: jours, statut }: Chantier, isPt: boolean): string {
  if (enRetard) return `${isPt ? 'Atrasada' : 'En retard de'} ${libelleJoursTravail(joursPerdus, joursOuvres, isPt)}`
  if (jours < 0) return delaiPasse(statut, isPt)
  if (jours === 0) return isPt ? 'Termina hoje' : "Finit aujourd'hui"
  if (jours === 1) return isPt ? 'Falta 1 dia' : 'Encore 1 jour'
  return isPt ? `Faltam ${jours} dias` : `Encore ${jours} jours`
}
