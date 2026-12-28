'use client'

import { useMemo } from 'react'
import { User } from 'lucide-react'
import { useClients } from '@/hooks/dashboard/useClients'
import { libelleDuType, type FicheClient } from '@/lib/base-clients'
import { decouperAdresse } from '@/lib/devis-prerempli'
import { useTranslation } from '@/lib/i18n/context'
import { Avatar } from '../../commun/Avatar'
import { Champ } from '../../commun/Champ'
import { couperUnMotLong } from '../../commun/classes'
import { euros, nombre, POINT } from '../../commun/formats'
import { useObras } from '../../commun/useObras'
import { useCadre } from '../cadre'
import { chantiersDuClient, CLIENTS_RECENTS, clientsDesDocuments, factureAuClient, ficheNommee } from './clientsConnus'
import { useTextes } from './textes'

/** Clients de la base et des documents, et celui du document en cours s'il en fait partie. La base ne se lit que pour un compte qui ouvre l'écran Clients. */
export function useClientsConnus() {
  const { ed, artisan, droits, documents } = useCadre()
  const { clients: base } = useClients({ artisan: droits.ouvre('clients') ? artisan : null, orgRole: 'pro_societe' })
  const recents = useMemo(() => clientsDesDocuments(documents, base, ed.docId), [documents, base, ed.docId])
  return { base, recents, choisi: ficheNommee(ed.clientName, base, recents) }
}

type ClientsConnus = ReturnType<typeof useClientsConnus>

/** Le client du document : ses chantiers et ce qui lui a été facturé, si ce compte peut les lire en entier. */
function CarteDuClient({ fiche }: Readonly<{ fiche: FicheClient }>) {
  const { artisan, droits, documents } = useCadre()
  const { isPt } = useTextes()
  const { t } = useTranslation()
  const { obras, toutesLesObras } = useObras({ artisan, droits, annoncerEchecs: false })
  const ville = fiche.city?.trim() || decouperAdresse(fiche.mainAddress || fiche.address || '').ville
  const facture = useMemo(() => (droits.modifie('factures') && documents.length > 0 ? factureAuClient(documents, fiche.name) : undefined), [droits, documents, fiche.name])
  return (
    <div className="oc-clf">
      <Avatar nom={fiche.name} className="mg-av" />
      <span className="c2">
        <b style={couperUnMotLong(fiche.name)}>{fiche.name}</b>
        <small style={couperUnMotLong(ville)}><span>{libelleDuType(fiche, isPt, t)}</span>{ville && `${POINT}${ville}`}</small>
      </span>
      <dl>
        {toutesLesObras === true && <div><dt>{isPt ? 'Obras' : 'Chantiers'}</dt><dd>{nombre(chantiersDuClient(obras, fiche.name))}</dd></div>}
        {facture !== undefined && <div title={isPt ? 'Sem IVA' : 'Hors taxes'}><dt>{isPt ? 'Faturação' : 'CA cumulé'}</dt><dd>{euros(facture)}</dd></div>}
      </dl>
    </div>
  )
}

/** Sous le type de client : ceux des derniers documents, ou la carte de celui qui est choisi. */
export function RaccourcisDuClient({ recents, choisi }: Readonly<ClientsConnus>) {
  const { ed } = useCadre()
  const { isPt } = useTextes()
  if (choisi) return <CarteDuClient fiche={choisi} />
  if (recents.length === 0) return null
  return (
    <div className="oc-rap">
      <small>{isPt ? 'Clientes recentes' : 'Clients récents'}</small>
      {recents.slice(0, CLIENTS_RECENTS).map((fiche) => (
        <button type="button" className="oc-rc" key={fiche.id} title={fiche.name} onClick={() => ed.selectClient(fiche)}>
          <Avatar nom={fiche.name} className="mg-av" /><span>{fiche.name}</span>
        </button>
      ))}
    </div>
  )
}

const RECHERCHE = '__base__'
const NOUVEAU: FicheClient = { id: '', name: '' }

/** Client de la base, choisi dans la liste ou cherché dans la fenêtre. « Nouveau client » vide les champs. */
export function ChoixDuClient({ base, recents, choisi }: Readonly<ClientsConnus>) {
  const { ed } = useCadre()
  const { isPt, tx } = useTextes()
  const proposes = useMemo(() => {
    const fiches = [...base, ...recents.filter(({ id }) => !base.some((fiche) => fiche.id === id))].filter(({ name }) => name?.trim())
    return fiches.sort((a, b) => a.name.localeCompare(b.name, isPt ? 'pt' : 'fr'))
  }, [base, recents, isPt])
  return (
    <Champ
      genre="liste" libelle={isPt ? 'Cliente' : 'Client'} icone={User} couleur="v" value={choisi?.id ?? ''}
      onChange={({ target: { value } }) => {
        if (value === RECHERCHE) void ed.openClientPicker()
        else ed.selectClient(proposes.find(({ id }) => id === value) ?? NOUVEAU)
      }}
    >
      <option value="">{isPt ? 'Novo cliente' : 'Nouveau client'}</option>
      <option value={RECHERCHE}>{tx('+ Importer depuis la base client')}</option>
      {proposes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </Champ>
  )
}
