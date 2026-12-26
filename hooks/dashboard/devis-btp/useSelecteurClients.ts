'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { estClientProfessionnel } from '@/lib/devis-btp-affichage'
import { decouperAdresse } from '@/lib/devis-prerempli'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { ArtisanEditeur, LieuClient, ClientEnregistre, LanguesDevis, ClientDevis } from './types'

/** Import d'un client de la base : fenêtre, recherche, reprise de sa fiche et de ses lieux d'intervention. */
export function useSelecteurClients({ artisan, tx, langueDoc, client }: {
  artisan: ArtisanEditeur; client: ClientDevis
} & Pick<LanguesDevis, 'tx' | 'langueDoc'>) {
  const {
    setClientType, setClientName, setClientEmail, setClientPhone, setClientSiret, setClientAddress,
    setClientFirstName, setClientLastName, setClientStreet, setClientFloor, setClientApartmentNumber,
    setClientPostalCode, setClientCity, setClientCountry, setInterventionAddress, setInterventionBatiment,
    setInterventionEtage, setInterventionEspacesCommuns, setInterventionExterieur,
  } = client
  const [showClientPicker, setShowClientPicker] = useState(false)
  const [clientDb, setClientDb] = useState<ClientEnregistre[]>([])
  const [clientDbSearch, setClientDbSearch] = useState('')
  const [clientDbLoading, setClientDbLoading] = useState(false)
  const [selectedClientInterventionAddresses, setSelectedClientInterventionAddresses] = useState<LieuClient[]>([])

  // Clients saisis à la main (localStorage `fixit_manual_clients_<artisan.id>`), lus à part de l'appel réseau
  // pour rester proposés quand /api/artisan-clients échoue. Ne lève jamais : localStorage inaccessible ou JSON
  // illisible → aucun client manuel.
  const lireClientsManuels = (artisanId: string): ClientEnregistre[] => {
    try {
      const brut = localStorage.getItem(`fixit_manual_clients_${artisanId}`)
      if (!brut) return []
      const clients = JSON.parse(brut)
      if (!Array.isArray(clients)) throw new Error('liste attendue')
      return clients
    } catch (e: unknown) {
      console.warn('[DevisBTP] clients manuels illisibles :', e instanceof Error ? e.message : e)
      return []
    }
  }

  const openClientPicker = async () => {
    if (!artisan?.id) return
    setShowClientPicker(true)
    setClientDbLoading(true)
    setClientDbSearch('')
    const clientsManuels = lireClientsManuels(artisan.id)
    try {
      // Appel authentifié (Bearer) comme les autres routes du dashboard : un fetch nu recevait 401 (lot 4 Sentry
      // du 28/10/2026). Un 403 (compte sans fiche artisan) n'a pas de clients enregistrés : clients manuels seuls.
      const res = await fetchAuthentifie(`/api/artisan-clients?artisan_id=${artisan.id}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok && res.status !== 403) throw new Error(data.error || `HTTP ${res.status}`)
      const authClients = (data.clients || []).map((c: Record<string, unknown>) => ({ ...c }))
      setClientDb([...authClients, ...clientsManuels])
    } catch (e: unknown) {
      console.warn('[DevisBTP] clients non chargés :', e instanceof Error ? e.message : e)
      toast.error(tx('Impossible de charger vos clients enregistrés'))
      // Appel en échec (500, 429, réseau) : les clients saisis à la main restent proposés.
      setClientDb(clientsManuels)
    }
    setClientDbLoading(false)
  }

  const selectClient = (c: ClientEnregistre) => {
    setClientName(c.name || '')
    setClientEmail(c.email || '')
    setClientPhone(c.phone || '')
    setClientSiret(c.siret || '')
    // BTP — pré-remplir les champs détaillés s'ils existent (clients créés avec le nouveau format)
    const cAny = c as Record<string, unknown>
    // Fiche sans champs détaillés (client d'un rendez-vous, ancienne fiche) : son adresse sur une ligne y est découpée,
    // comme celle d'un document prérempli (adresseDecoupee). Ces champs, obligatoires, restaient vides à l'import, et
    // l'effet de composition vidait l'adresse du document s'ils avaient été remplis avant (09/12/2026).
    const ficheDetaillee = ['street', 'floor', 'apartmentNumber', 'postalCode', 'city']
      .some((cle) => typeof cAny[cle] === 'string' && (cAny[cle] as string).trim() !== '')
    const adresseFiche = (c.mainAddress || c.address || '').trim()
    const decoupee = !ficheDetaillee && adresseFiche ? decouperAdresse(adresseFiche) : null
    // Fiche qui donne une rue, un étage, un appartement, un code postal ou une ville : l'adresse du document est
    // composée de ces champs (effet plus haut), pays dans la langue du document. Recopiée, celle de la fiche (pays en
    // français, « Autre ») restait quand ces champs étaient déjà à l'écran : client importé deux fois (18/12/2026).
    if (!ficheDetaillee && !decoupee?.rue && !decoupee?.codePostal && !decoupee?.ville) {
      setClientAddress(c.mainAddress || c.address || '')
    }
    // Même règle que la base clients (type B2B ou SIRET) : un client pro passe en « Professionnel »,
    // avec raison sociale et SIRET ; le type restait sur « Particulier » à l'import.
    setClientType(estClientProfessionnel(cAny) ? 'professionnel' : 'particulier')
    setClientFirstName((cAny.firstName as string) || '')
    setClientLastName((cAny.lastName as string) || '')
    setClientStreet((cAny.street as string) || decoupee?.rue || '')
    setClientFloor((cAny.floor as string) || '')
    setClientApartmentNumber((cAny.apartmentNumber as string) || '')
    setClientPostalCode((cAny.postalCode as string) || decoupee?.codePostal || '')
    setClientCity((cAny.city as string) || decoupee?.ville || '')
    // Fiche sans champs détaillés : le pays de son adresse passe devant le sien, que la base clients met à « France »
    // par défaut (components/dashboard/ClientsSection.tsx) ; il retirait « Portugal » de l'adresse (09/12/2026).
    setClientCountry(decoupee?.pays || (cAny.country as string) || (langueDoc === 'pt' ? 'Portugal' : 'France'))
    // Charger la liste des lieux d'intervention enregistrés pour ce client
    setSelectedClientInterventionAddresses(c.interventionAddresses || [])
    // Réinitialiser les champs lieu d'intervention (l'artisan choisira dans le dropdown)
    setInterventionAddress('')
    setInterventionBatiment('')
    setInterventionEtage('')
    setInterventionEspacesCommuns('')
    setInterventionExterieur('')
    setShowClientPicker(false)
  }

  /** Clients qui répondent à la recherche (nom, e-mail, SIRET), 30 au plus. */
  const clientsTrouves = () => clientDb
    .filter((c) => {
      if (!clientDbSearch.trim()) return true
      const q = clientDbSearch.toLowerCase()
      return (c.name || '').toLowerCase().includes(q)
        || (c.email || '').toLowerCase().includes(q)
        || (c.siret || '').toLowerCase().includes(q)
    })
    .slice(0, 30)

  return {
    showClientPicker, setShowClientPicker, clientDb, clientDbSearch, setClientDbSearch, clientDbLoading,
    selectedClientInterventionAddresses, openClientPicker, selectClient, clientsTrouves,
  }
}
