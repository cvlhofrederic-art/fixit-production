import { useState } from 'react'
import { ChevronRight, Info, MessageCircle } from 'lucide-react'
import { Avatar } from '../commun/Avatar'
import { Recherche } from '../commun/BarreOutils'
import { Categorie } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { correspond } from './recherche'
import type { ClientVitfix, useClientsVitfix } from './useClientsVitfix'

interface FenetreNouvelleProps {
  /** `undefined` : ce compte n'ouvre pas les clients de la société. */
  source: ReturnType<typeof useClientsVitfix> | undefined
  /** Donneur d'ordre : c'est sa conversation professionnelle qui s'ouvre. */
  estPro: (client: ClientVitfix) => boolean
  choisir: (client: ClientVitfix) => void
  fermer: () => void
  isPt: boolean
}

/** Choisir à qui écrire. La conversation ne naît qu'avec le premier message. */
export function FenetreNouvelle({ source, estPro, choisir, fermer, isPt }: Readonly<FenetreNouvelleProps>) {
  const [cherche, setCherche] = useState('')
  const trouves = source?.clients.filter(({ nom, ville }) => correspond(`${nom} ${ville}`, cherche)) ?? []
  const invite = isPt ? 'Pesquisar um cliente…' : 'Rechercher un client…'
  return (
    <Fenetre ecran={isPt ? 'Mensagens' : 'Messages'} titre={isPt ? 'Nova conversa · Clientes' : 'Nouvelle conversation · Clients'} icone={MessageCircle} couleur="b" fermer={fermer}>
      <Recherche libelle={invite} invite={invite} valeur={cherche} onChanger={setCherche} />
      <div className="nc-l" id="nc-l">
        {trouves.map((client) => (
          <button key={client.id} type="button" className="ia-h" onClick={() => choisir(client)}>
            <Avatar nom={client.nom} />
            <span className="c2"><b>{client.nom}</b><small>{client.ville}</small></span>
            <GenreDuClient pro={estPro(client)} isPt={isPt} />
            <ChevronRight className="i" aria-hidden="true" />
          </button>
        ))}
        {trouves.length === 0 && <SansClient source={source} isPt={isPt} />}
      </div>
      <p className="jn-nt">
        <Info className="i" aria-hidden="true" />
        <span>{isPt ? 'Só aparecem os clientes com conta Vitfix que já têm uma marcação com a sua empresa.' : 'Seuls apparaissent les clients qui ont un compte Vitfix et un rendez-vous avec votre société.'}</span>
      </p>
    </Fenetre>
  )
}

function GenreDuClient({ pro, isPt }: Readonly<{ pro: boolean; isPt: boolean }>) {
  if (pro) return <Categorie teinte="blue">Pro</Categorie>
  return <Categorie teinte="yellow">{isPt ? 'Particular' : 'Particulier'}</Categorie>
}

function SansClient({ source, isPt }: Readonly<Pick<FenetreNouvelleProps, 'source' | 'isPt'>>) {
  if (!source) return <p className="vazio">{isPt ? 'Sem acesso aos clientes da empresa.' : "Pas d'accès aux clients de la société."}</p>
  if (source.lecture === 'en cours') return <p className="vazio" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  if (source.lecture === 'en échec') {
    return (
      <p className="vazio" role="status">
        {isPt ? 'Clientes não carregados.' : 'Clients non chargés.'}{' '}
        <button type="button" className="btn btn-sm" onClick={() => void source.relire()}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      </p>
    )
  }
  const aucun = isPt ? 'Nenhum cliente por agora' : "Aucun client pour l'instant"
  const rien = isPt ? 'Nenhum resultado.' : 'Aucun résultat.'
  return <p className="vazio" role="status">{source.clients.length === 0 ? aucun : rien}</p>
}
