'use client'

import { Check, MessagesSquare, X } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { Carte } from '../commun/Carte'
import { classes, COUPER } from '../commun/classes'
import { jourCourt, jourMoisAnnee, nombre, rangDansLaSemaine } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import type { GestesDesBulles } from './bulles'
import type { BullesDeLEcran } from './DuJour'
import type { RendezVous } from './lignes'
import { LigneABulle } from './Ouvrable'
import type { DonneesAgenda } from './useDonneesAgenda'

interface EnAttenteProps {
  donnees: DonneesAgenda
  bulles: BullesDeLEcran
  gestes: Pick<GestesDesBulles, 'ecrire' | 'repondre'>
}

/** Demandes des clients qui attendent une réponse. */
export default function EnAttente({ donnees, bulles, gestes }: Readonly<EnAttenteProps>) {
  const { isPt, enAttente, aujourdhui } = donnees
  const liste = estManque(enAttente) ? [] : enAttente
  const vide = isPt ? 'Nenhum pedido por validar.' : 'Aucune demande à valider.'
  return (
    <Carte className="mt" titre={isPt ? 'Marcações pendentes de validação' : 'Rendez-vous en attente de validation'} droite={!estManque(enAttente) && <span className="cap">{nombre(liste.length)}</span>}>
      {liste.length === 0 && <p className="vazio">{estManque(enAttente) ? phraseDuManque(enAttente, isPt) : vide}</p>}
      {liste.length > 0 && (
        <ul className="ag-pend">
          {liste.map((demande) => {
            const cle = `attente:${demande.id}`
            return (
              <LigneABulle key={cle} ouverte={bulles.ouverte === cle} ouvrir={(ancre, pointe) => bulles.ouvrir(cle, ancre, { pointe })}>
                {(ligne) => (
                  <>
                    <div className="ag-pd">
                      <JourDeLaDemande date={demande.date} aujourdhui={aujourdhui} isPt={isPt} />
                      <div style={COUPER}><b {...ligne}>{demande.titre}</b><small>{coordonnees(demande, isPt)}</small></div>
                    </div>
                    <Reponses demande={demande} gestes={gestes} isPt={isPt} />
                  </>
                )}
              </LigneABulle>
            )
          })}
        </ul>
      )}
    </Carte>
  )
}

function JourDeLaDemande({ date, aujourdhui, isPt }: Readonly<{ date: string; aujourdhui: string; isPt: boolean }>) {
  if (!date) return <span className="dp">—</span>
  const jour = dateDeCle(date)
  return <span className={classes('dp', `d${rangDansLaSemaine(jour)}`, date === aujourdhui && 'hoje')}>{jourCourt(jour, isPt)}</span>
}

function coordonnees({ qui, date, heure, adresse }: RendezVous, isPt: boolean): string {
  const sansDate = isPt ? 'data por definir' : 'date à fixer'
  const jour = date ? jourMoisAnnee(dateDeCle(date)) : sansDate
  const aHeure = heure && `${isPt ? 'às' : 'à'} ${heure}`
  return [qui, [jour, aHeure].filter(Boolean).join(' '), adresse].filter(Boolean).join(' · ')
}

function Reponses({ demande: { id, titre }, gestes: { ecrire, repondre }, isPt }: Readonly<{ demande: RendezVous; gestes: EnAttenteProps['gestes']; isPt: boolean }>) {
  const [messages, accepter, refuser] = isPt ? ['Mensagens', 'Aceitar', 'Recusar'] : ['Messages', 'Accepter', 'Refuser']
  return (
    <div className="ag-pb">
      <button type="button" className="btn btn-sm" aria-label={`${messages} ${titre}`} onClick={() => ecrire(id)}><MessagesSquare className="i" aria-hidden="true" />{messages}</button>
      {repondre && (
        <>
          <button type="button" className="btn btn-sm btn-ok" aria-label={`${accepter} ${titre}`} onClick={() => repondre(id, true)}><Check className="i" aria-hidden="true" />{accepter}</button>
          <button type="button" className="btn btn-sm del" aria-label={`${refuser} ${titre}`} onClick={() => repondre(id, false)}><X className="i" aria-hidden="true" />{refuser}</button>
        </>
      )}
    </div>
  )
}
