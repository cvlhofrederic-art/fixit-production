'use client'

import { useEffect, useRef } from 'react'
import type { DemandesDePrix } from '@/hooks/dashboard/useDemandesDePrix'
import { seDecide, type DemandeLue, type EtatDemande, type OffreLue } from '@/lib/btp/bilan-demandes-de-prix'
import type { Decision } from '@/lib/btp/demandes-de-prix'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Carte } from '../commun/Carte'
import { couperUnMotLong } from '../commun/classes'
import { Categorie, Statut } from '../commun/Etiquettes'
import { rendreLeFocus } from '../commun/focus'
import { ABSENT, euros } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { dire, STATUTS_OFFRE } from './textes'

export interface OffresProps extends Pick<DemandesDePrix, 'enDecision'> {
  demande: DemandeLue
  modifiable: boolean
  decider: (offre: OffreLue, decision: Decision) => void
}

/** Les fournisseurs consultés, ceux qui ont répondu d'abord. Accepter une offre refuse les autres et clôt la demande. */
export function TableauDesOffres({ demande, modifiable, enDecision, decider }: Readonly<OffresProps>) {
  const isPt = useLocale() === 'pt'
  const { offres, recues, etat } = demande
  const viserApres = useFocusApresLaDecision(enDecision)
  const titre = isPt ? 'Propostas recebidas' : 'Offres reçues'
  const colonnes: readonly Colonne<OffreLue>[] = [
    {
      id: 'fournisseur', titre: isPt ? 'Fornecedor' : 'Fournisseur', telephone: ['titre'],
      cellule: (offre) => <Fournisseur nom={offre.fournisseur} meilleur={recues.length > 1 && offre.prix === recues[0].prix && seDecide(demande, offre)} isPt={isPt} />,
    },
    {
      id: 'prix', titre: isPt ? 'Preço s/ IVA' : 'Prix HT', classe: 'num', telephone: ['moitie', 4],
      cellule: ({ prix }) => (prix === null ? <span className="cap">{isPt ? 'Sem resposta' : 'Sans réponse'}</span> : euros(prix)),
    },
    { id: 'delai', titre: isPt ? 'Prazo (dias)' : 'Délai (jours)', classe: 'num', telephone: ['moitie', 5], cellule: ({ delai }) => delai ?? ABSENT },
    { id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'], cellule: ({ statut }) => <Statut ton={STATUTS_OFFRE[statut].ton}>{dire(STATUTS_OFFRE[statut], isPt)}</Statut> },
    // Le serveur ne garde pas le jour de la réponse : celui de l'offre est le jour de l'envoi.
    { id: 'recue', titre: isPt ? 'Recebida em' : 'Reçue le', telephone: ['reference'], cellule: () => ABSENT },
    {
      id: 'action', titre: isPt ? 'Ação' : 'Action', classe: 'r', telephone: ['actions'],
      cellule: (offre) => modifiable && seDecide(demande, offre) && <Choix offre={offre} bloque={enDecision !== null} decider={decider} presser={viserApres} isPt={isPt} />,
    },
  ]
  return (
    <Carte
      titre={titre} fort className="tcard mt"
      droite={offres.length > 0 && <span className="cap">{isPt ? `${recues.length} de ${offres.length} com preço` : `${recues.length} sur ${offres.length} avec prix`}</span>}
    >
      <TableauAdaptatif
        libelle={titre} className="tbl cf-tbl" colonnes={colonnes} lignes={offres} cleDe={({ id }) => id}
        vide={aucuneOffre(etat, isPt)}
      />
    </Carte>
  )
}

/**
 * Pendant l'envoi, les boutons grisés perdent le focus, et ceux d'une offre décidée disparaissent. La réponse arrivée, le
 * clavier reprend au bouton pressé, sinon à la prochaine offre à décider, sinon à l'écran. Rend de quoi noter le bouton pressé.
 */
function useFocusApresLaDecision(enDecision: OffresProps['enDecision']): (bouton: HTMLElement) => void {
  const presse = useRef<HTMLElement>(null)
  useEffect(() => {
    if (enDecision !== null || !presse.current) return
    const depart = presse.current.isConnected ? presse.current : document.querySelector('.oc-acts button')
    presse.current = null
    if (document.activeElement === document.body) rendreLeFocus(depart, { preventScroll: true })
  }, [enDecision])
  return (bouton) => { presse.current = bouton }
}

function aucuneOffre(etat: EtatDemande, isPt: boolean): string {
  if (etat !== 'non envoyée') return isPt ? 'Sem propostas' : 'Aucune offre'
  return isPt ? 'Nenhuma proposta recebida: este pedido não foi enviado a nenhum fornecedor.' : "Aucune offre reçue : cette demande n'a été envoyée à aucun fournisseur."
}

function Fournisseur({ nom, meilleur, isPt }: Readonly<{ nom: string; meilleur: boolean; isPt: boolean }>) {
  return (
    <span className="who">
      <Avatar nom={nom} />
      <b style={couperUnMotLong(nom)}>{nom || ABSENT}</b>
      {meilleur && <>{' '}<Categorie teinte="green">{isPt ? 'Melhor preço' : 'Meilleur prix'}</Categorie></>}
    </span>
  )
}

function Choix({ offre, bloque, decider, presser, isPt }: Readonly<Pick<OffresProps, 'decider'> & { offre: OffreLue; bloque: boolean; presser: (bouton: HTMLElement) => void; isPt: boolean }>) {
  const rienNePart = isPt ? 'O fornecedor não é avisado' : "Le fournisseur n'est pas prévenu"
  const bouton = (decision: Decision, classe: string, libelle: string) => (
    <button type="button" className={classe} title={rienNePart} disabled={bloque} onClick={(e) => { presser(e.currentTarget); decider(offre, decision) }}>
      {libelle} <span className="ax-sr">{offre.fournisseur}</span>
    </button>
  )
  return (
    <div className="oc-acts">
      {bouton('accepted', 'btn btn-sm btn-y', isPt ? 'Aceitar' : 'Accepter')}
      {bouton('rejected', 'btn btn-sm', isPt ? 'Recusar' : 'Refuser')}
    </div>
  )
}
