'use client'

import { User } from 'lucide-react'
import { Recherche } from '../../commun/BarreOutils'
import { COUPER } from '../../commun/classes'
import { Fenetre } from '../../commun/Fenetre'
import { ABSENT } from '../../commun/formats'
import { useCadre } from '../cadre'
import { useTextes } from './textes'

/** Clients qui répondent à la recherche, un bouton chacun. */
function ListeDesClients() {
  const { ed } = useCadre()
  const { isPt, tx } = useTextes()
  const trouves = ed.clientsTrouves()
  if (ed.clientDbLoading) return <p className="vazio" role="status">{tx('Chargement…')}</p>
  if (ed.clientDb.length === 0) return <p className="vazio" role="status">{tx("Aucun client trouvé. Créez vos clients depuis l'onglet Clients.")}</p>
  if (trouves.length === 0) return <p className="vazio" role="status">{isPt ? 'Nenhum resultado.' : 'Aucun résultat.'}</p>
  return (
    <div className="oc-catl">
      {trouves.map((client) => (
        <button type="button" className="oc-ci" key={client.id} style={COUPER} onClick={() => ed.selectClient(client)}>
          <b>{client.name || ABSENT}</b>
          <small>{[client.email, client.phone, client.siret].filter(Boolean).join(' · ') || ABSENT}</small>
        </button>
      ))}
    </div>
  )
}

/** Base clients : en choisir un remplit ses coordonnées et propose ses lieux enregistrés. */
export function FenetreClients() {
  const { ed } = useCadre()
  const { isPt, tx } = useTextes()
  if (!ed.showClientPicker) return null
  return (
    <Fenetre titre={tx('Importer depuis la base client')} ecran={isPt ? 'Cliente' : 'Client'} icone={User} couleur="v" fermer={() => ed.setShowClientPicker(false)}>
      <div className="toolbar">
        <Recherche libelle={isPt ? 'Pesquisar um cliente' : 'Rechercher un client'} invite={tx('Rechercher (nom, email, SIRET…)')} valeur={ed.clientDbSearch} onChanger={ed.setClientDbSearch} />
      </div>
      <ListeDesClients />
    </Fenetre>
  )
}
