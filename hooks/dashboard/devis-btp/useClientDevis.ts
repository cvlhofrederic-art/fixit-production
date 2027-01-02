'use client'

import { useState, useEffect, useRef } from 'react'
import { documentExistant } from '@/lib/statut-juridique-btp'
import { decouperAdresse } from '@/lib/devis-prerempli'
import type { DocumentInitial, LanguesDevis } from './types'

/** Client du document (identité, adresse détaillée ou sur une ligne) et lieu d'intervention. */
export function useClientDevis({ initialData, langueDoc, txDoc, nifFacultatif = false }: {
  initialData: DocumentInitial; langueDoc: LanguesDevis['langueDoc']; txDoc: LanguesDevis['txDoc']
  /** Faturas certifiées : un particulier peut donner son NIF, champ montré aussi pour lui et gardé au changement de type. */
  nifFacultatif?: boolean
}) {
  const [clientType, setClientType] = useState<'particulier' | 'professionnel'>(
    (initialData?.clientType as 'particulier' | 'professionnel') || 'particulier'
  )
  const [clientName, setClientName] = useState(initialData?.clientName || '')
  const [clientEmail, setClientEmail] = useState(initialData?.clientEmail || '')
  const [clientPhone, setClientPhone] = useState(initialData?.clientPhone || '')
  const [clientSiret, setClientSiret] = useState(initialData?.clientSiret || '')
  const [clientAddress, setClientAddress] = useState(initialData?.clientAddress || '')
  // BTP — identité et adresse client détaillées (pré-remplies depuis la base clients)
  // Document neuf prérempli d'une adresse sur une seule ligne (agenda, Fixy, ancienne fiche client), sans les champs
  // détaillés : elle y est découpée (rue, code postal, ville, pays ; lib/devis-prerempli.ts). Ces champs, obligatoires,
  // restaient vides (09/12/2026). Un document numéroté garde ce qu'il porte ; un brouillon enregistré à l'adresse
  // « Portugal » (le pays seul y était recopié) s'ouvre sans rue. Le pays de cette adresse passe devant celui reçu avec
  // elle (bouton « Devis » d'une fiche client), que la base clients met à « France » par défaut : il en retirait
  // « Portugal ».
  const [adresseDecoupee] = useState(() => {
    const init = initialData as Record<string, unknown> | undefined
    const detaillee = ['clientStreet', 'clientFloor', 'clientApartmentNumber', 'clientPostalCode', 'clientCity']
      .some((cle) => typeof init?.[cle] === 'string' && (init[cle] as string).trim() !== '')
    const uneLigne = typeof initialData?.clientAddress === 'string' ? initialData.clientAddress.trim() : ''
    return !detaillee && !initialData?.docNumber && uneLigne ? decouperAdresse(uneLigne) : null
  })
  const [clientFirstName, setClientFirstName] = useState((initialData as Record<string, unknown>)?.clientFirstName as string || '')
  const [clientLastName, setClientLastName] = useState((initialData as Record<string, unknown>)?.clientLastName as string || '')
  const [clientStreet, setClientStreet] = useState((initialData as Record<string, unknown>)?.clientStreet as string || adresseDecoupee?.rue || '')
  const [clientFloor, setClientFloor] = useState((initialData as Record<string, unknown>)?.clientFloor as string || '')
  const [clientApartmentNumber, setClientApartmentNumber] = useState((initialData as Record<string, unknown>)?.clientApartmentNumber as string || '')
  const [clientPostalCode, setClientPostalCode] = useState((initialData as Record<string, unknown>)?.clientPostalCode as string || adresseDecoupee?.codePostal || '')
  const [clientCity, setClientCity] = useState((initialData as Record<string, unknown>)?.clientCity as string || adresseDecoupee?.ville || '')
  const [clientCountry, setClientCountry] = useState(adresseDecoupee?.pays || ((initialData as Record<string, unknown>)?.clientCountry as string) || (langueDoc === 'pt' ? 'Portugal' : 'France'))

  // BTP — composer clientName à partir de prénom+nom (B2C uniquement)
  // Le PDF V3 utilise clientName ; les champs détaillés sont aussi persistés à part pour la base clients
  useEffect(() => {
    if (clientType !== 'particulier') return
    const composed = `${clientFirstName} ${clientLastName}`.trim()
    if (composed) setClientName(composed)
  }, [clientFirstName, clientLastName, clientType])

  // BTP — composer clientAddress à partir des champs adresse détaillés (rue, étage, app, CP, ville, pays)
  // Champs détaillés vidés : l'adresse que cet effet avait composée est vidée aussi (elle restait sur le PDF,
  // 09/12/2026). Une adresse venue d'ailleurs reste telle quelle : reçue sans champ détaillé (le pays seul), ou apportée
  // par le client importé de la base (selectClient).
  const adresseComposee = useRef<string | null>(null)
  // Document déjà enregistré (documentExistant ; un duplicata est neuf) avec ses propres champs détaillés : son adresse
  // reste celle qu'il porte tant que ces champs sont ceux qu'il a enregistrés. Composée avant le 18/12/2026, elle écrit
  // le pays en français, « Autre » compris : recomposée à l'ouverture, elle changeait (sauvegarde automatique, PDF d'un
  // document émis).
  const champsAdresse = [clientStreet, clientFloor, clientApartmentNumber, clientPostalCode, clientCity, clientCountry].join('\n')
  const [adresseEnregistree] = useState(() => {
    const adresse = initialData?.clientAddress || ''
    return documentExistant(initialData) && !adresseDecoupee && adresse.trim()
      ? { adresse, champs: champsAdresse }
      : null
  })
  useEffect(() => {
    const parts: string[] = []
    if (clientStreet.trim()) parts.push(clientStreet.trim())
    const fa = [
      clientFloor.trim() ? `Étage ${clientFloor.trim()}` : '',
      clientApartmentNumber.trim() ? `Apt ${clientApartmentNumber.trim()}` : '',
    ].filter(Boolean).join(' ')
    if (fa) parts.push(fa)
    const cityLine = [clientPostalCode.trim(), clientCity.trim()].filter(Boolean).join(' ')
    if (cityLine) parts.push(cityLine)
    // Pays dans la langue du document (txDoc) : « Suíça » sur un orçamento, « Suisse » sur un devis ; la valeur du
    // sélecteur reste française. Ni la France, omise depuis l'origine, ni « Autre », qui n'est pas un pays (18/12/2026).
    const pays = clientCountry.trim()
    if (pays && pays !== 'France' && pays !== 'Autre') parts.push(txDoc(pays))
    // Le pays seul n'est pas une adresse : sans rue, étage, appartement, code postal ni ville, l'adresse reçue reste
    // telle quelle (elle devenait « Portugal » pour une société portugaise, 09/12/2026).
    const adresseDetaillee = Boolean(clientStreet.trim() || fa || cityLine)
    if (adresseDetaillee && adresseEnregistree?.champs === champsAdresse) {
      adresseComposee.current = adresseEnregistree.adresse
      setClientAddress(adresseEnregistree.adresse)
    } else if (adresseDetaillee) {
      const composee = parts.join(', ')
      adresseComposee.current = composee
      setClientAddress(composee)
    } else if (adresseComposee.current !== null) {
      const derniere = adresseComposee.current
      adresseComposee.current = null
      setClientAddress((actuelle) => (actuelle === derniere ? '' : actuelle))
    }
  }, [clientStreet, clientFloor, clientApartmentNumber, clientPostalCode, clientCity, clientCountry, champsAdresse, adresseEnregistree, txDoc])

  const [interventionAddress, setInterventionAddress] = useState(initialData?.interventionAddress || '')
  const [interventionBatiment, setInterventionBatiment] = useState(initialData?.interventionBatiment || '')
  const [interventionEtage, setInterventionEtage] = useState(initialData?.interventionEtage || '')
  const [interventionEspacesCommuns, setInterventionEspacesCommuns] = useState(initialData?.interventionEspacesCommuns || '')
  const [interventionExterieur, setInterventionExterieur] = useState(initialData?.interventionExterieur || '')
  const [ordreDeService, setOrdreDeService] = useState(initialData?.ordreDeService || '')

  const changerTypeClient = (type: 'particulier' | 'professionnel') => {
    setClientType(type)
    // Le champ SIRET n'est visible qu'en professionnel : un SIRET resté
    // caché ferait traiter le particulier en pro (sans rétractation).
    if (type === 'particulier' && !nifFacultatif) setClientSiret('')
  }

  return {
    clientType, setClientType, clientName, setClientName, clientEmail, setClientEmail, clientPhone, setClientPhone,
    clientSiret, setClientSiret, clientAddress, setClientAddress,
    clientFirstName, setClientFirstName, clientLastName, setClientLastName, clientStreet, setClientStreet,
    clientFloor, setClientFloor, clientApartmentNumber, setClientApartmentNumber,
    clientPostalCode, setClientPostalCode, clientCity, setClientCity, clientCountry, setClientCountry,
    interventionAddress, setInterventionAddress, interventionBatiment, setInterventionBatiment,
    interventionEtage, setInterventionEtage, interventionEspacesCommuns, setInterventionEspacesCommuns,
    interventionExterieur, setInterventionExterieur, ordreDeService, setOrdreDeService, changerTypeClient, nifFacultatif,
  }
}
