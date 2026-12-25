'use client'

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import {
  composerFicheSociete, designationDeDepart, designationsDAdresse, estEntreprise, familleDuType, FORMULAIRE_VIDE,
  formulaireDeLaFiche, formulaireRempli, type FicheClient, type FormulaireClient,
} from '@/lib/base-clients'
import { useTranslation } from '@/lib/i18n/context'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

export type FiltreFamille = 'tous' | 'particuliers' | 'entreprises'

export interface EntreeClients {
  /** Fiche de l'artisan ou de la société ; null tant que la page ne la connaît pas. */
  artisan: Artisan | null
  /** « pro_societe » : nom et adresse saisis en plusieurs champs, composés à l'enregistrement. */
  orgRole: string
  /**
   * Vrai : les fiches du navigateur sont relues juste avant d'écrire, pour ne pas écraser celle qui serait arrivée
   * entre-temps (autre onglet, réservation confirmée, copie du compte), et `clients` ne change qu'une fois l'écriture faite.
   * Faux, comme dans l'écran actuel : la liste lue à l'ouverture est réécrite, et un changement que le stockage plein
   * refuse reste affiché.
   */
  relireAvantEcriture?: boolean
}

export interface BaseClients {
  /** Toute la base : les clients qui ont un compte (`source` « auth »), puis les fiches saisies à la main (« manual »). */
  clients: FicheClient[]
  /** Ceux que gardent `recherche` et `famille`, dans le même ordre. */
  clientsFiltres: FicheClient[]
  /** Dans toute la base, sans la recherche. */
  nombreDeParticuliers: number
  nombreDEntreprises: number
  /** Les clients qui ont un compte ne sont pas encore lus. Les fiches saisies à la main sont déjà dans `clients`. */
  chargement: boolean
  /** Le serveur n'a pas rendu les clients qui ont un compte : `clients` est sans doute incomplet. */
  echecLecture: boolean
  /** Texte cherché dans le nom, l'e-mail, le téléphone, l'adresse, le SIRET et les notes. */
  recherche: string
  setRecherche: (recherche: string) => void
  famille: FiltreFamille
  setFamille: (famille: FiltreFamille) => void
  /** Fenêtre « Nouveau client » ou « Modifier le client ». */
  fenetreOuverte: boolean
  /** Fiche en cours de modification ; null pour un nouveau client. */
  idEnModification: string | null
  formulaire: FormulaireClient
  setFormulaire: Dispatch<SetStateAction<FormulaireClient>>
  /** Le formulaire a de quoi être enregistré. */
  formulaireComplet: boolean
  /** Désignations de l'adresse principale proposées pour le type choisi, dans la langue de l'écran. */
  designations: string[]
  /** Reste vrai si l'enregistrement a levé une erreur. */
  enregistrementEnCours: boolean
  ouvrirNouveau: () => void
  /** `client` : une fiche saisie à la main (un client qui a un compte n'est pas dans le navigateur). */
  ouvrirModification: (client: FicheClient) => void
  fermerFenetre: () => void
  /** Change le type et remet la désignation de départ de sa famille. */
  changerType: (type: string) => void
  ajouterLieu: () => void
  modifierLieu: (id: string, champ: 'label' | 'address', valeur: string) => void
  retirerLieu: (id: string) => void
  /**
   * Enregistre le formulaire et ferme la fenêtre. Rend la fiche enregistrée, ou null si rien ne l'est (formulaire
   * incomplet, fiche à modifier absente). Lève l'erreur du navigateur s'il refuse l'écriture (stockage plein) : la fenêtre
   * reste ouverte, et la liste affichée porte déjà le changement, sauf avec `relireAvantEcriture`.
   */
  enregistrer: () => FicheClient | null
  /** Retire une fiche saisie à la main, sans demander confirmation ; faux si elle n'y est pas. Lève comme `enregistrer`. */
  supprimer: (id: string) => boolean
}

/** Clients des rendez-vous de la fiche : ceux qui ont un compte. Lève si le serveur refuse. */
function lireLesComptes(idArtisan: string, jeton: string | undefined): Promise<{ clients?: unknown } | null> {
  return fetch(`/api/artisan-clients?artisan_id=${idArtisan}`, {
    headers: jeton ? { Authorization: `Bearer ${jeton}` } : {},
  }).then(reponse => {
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`)
    return reponse.json()
  })
}

function repondALaRecherche(client: FicheClient, recherche: string): boolean {
  if (!recherche) return true
  return [client.name, client.email, client.phone, client.mainAddress || client.address, client.siret, client.notes]
    .filter(Boolean)
    .some(valeur => String(valeur).toLowerCase().includes(recherche.toLowerCase()))
}

const estDeLaFamille = (client: FicheClient, famille: FiltreFamille): boolean =>
  famille === 'tous' || estEntreprise(client) === (famille === 'entreprises')

/**
 * Base clients (?p=clients) : lecture, recherche et fenêtre d'une fiche, partagées par l'écran actuel (artisan, société
 * BTP, autres rôles) et par le design final de la société BTP. Règles et calculs sur une fiche : lib/base-clients.ts.
 */
export function useClients({ artisan, orgRole, relireAvantEcriture = false }: EntreeClients): BaseClients {
  const { t } = useTranslation()
  const societe = orgRole === 'pro_societe'
  const cleDesFiches = `fixit_manual_clients_${artisan?.id}`

  const [comptes, setComptes] = useState<FicheClient[]>([])
  // Fiches saisies à la main : lues dans un effet dès que la fiche de l'artisan est connue, pas au premier rendu, où
  // artisan peut être null (la clé deviendrait « …_undefined » et la liste resterait vide, incident du 25/05/2026).
  const [fiches, setFiches] = useState<FicheClient[]>([])
  const [chargement, setChargement] = useState(true)
  const [echecLecture, setEchecLecture] = useState(false)
  const [recherche, setRecherche] = useState('')
  const [famille, setFamille] = useState<FiltreFamille>('tous')
  const [fenetreOuverte, setFenetreOuverte] = useState(false)
  const [idEnModification, setIdEnModification] = useState<string | null>(null)
  const [formulaire, setFormulaire] = useState<FormulaireClient>({ ...FORMULAIRE_VIDE })
  const [enregistrementEnCours, setEnregistrementEnCours] = useState(false)

  useEffect(() => {
    if (!artisan?.id) return
    try {
      const lues: unknown = JSON.parse(localStorage.getItem(`fixit_manual_clients_${artisan.id}`) || '[]')
      setFiches(Array.isArray(lues) ? lues : [])
    } catch {
      // Navigation privée ou texte abîmé : la liste déjà affichée reste, au lieu d'être vidée.
    }
  }, [artisan?.id])

  useEffect(() => {
    if (!artisan?.id) return
    setChargement(true)
    const terminer = (echec: boolean) => {
      setEchecLecture(echec)
      setChargement(false)
    }
    void supabase.auth.getSession().then(({ data: sess }) => {
      void lireLesComptes(artisan.id, sess.session?.access_token)
        .then(reponse => {
          // Une liste vide est une vraie réponse ; sans liste, la réponse est anormale et les clients affichés restent.
          const lus = reponse?.clients
          const listeRecue = Array.isArray(lus)
          if (listeRecue) setComptes(lus)
          terminer(!listeRecue)
        })
        .catch(e => {
          // Échec passager (session expirée, réseau) : les clients déjà affichés restent, au lieu d'une liste vide.
          console.error('Clients fetch failed (state preserved):', e)
          terminer(true)
        })
    }).catch(() => terminer(true))
  }, [artisan?.id])

  const clients = useMemo<FicheClient[]>(() => [...comptes, ...fiches.map(c => ({ ...c, source: 'manual' }))], [comptes, fiches])
  const clientsFiltres = useMemo(
    () => clients.filter(c => repondALaRecherche(c, recherche) && estDeLaFamille(c, famille)),
    [clients, recherche, famille],
  )
  const nombreDEntreprises = useMemo(() => clients.filter(estEntreprise).length, [clients])

  /** Fiches à réécrire : celles du navigateur à cet instant, ou celles de l'écran si elles ne se lisent pas ou plus (données effacées). */
  const fichesActuelles = (): FicheClient[] => {
    if (!relireAvantEcriture) return fiches
    try {
      const lues: unknown = JSON.parse(localStorage.getItem(cleDesFiches) ?? 'null')
      return Array.isArray(lues) ? lues : fiches
    } catch {
      return fiches
    }
  }

  const enregistrerLesFiches = (liste: FicheClient[]) => {
    // L'écran actuel montre le changement même si le navigateur refuse ensuite de l'écrire.
    if (!relireAvantEcriture) setFiches(liste)
    localStorage.setItem(cleDesFiches, JSON.stringify(liste))
    setFiches(liste)
  }

  const ouvrirNouveau = () => {
    setIdEnModification(null)
    setFormulaire({ ...FORMULAIRE_VIDE })
    setFenetreOuverte(true)
  }

  const ouvrirModification = (client: FicheClient) => {
    setIdEnModification(client.id)
    setFormulaire(formulaireDeLaFiche(client, t))
    setFenetreOuverte(true)
  }

  const changerType = (type: string) => {
    const mainAddressLabel = designationDeDepart(familleDuType(type) === 'b2b', t)
    setFormulaire(avant => ({ ...avant, type, mainAddressLabel }))
  }

  const ajouterLieu = () => {
    setFormulaire(avant => ({
      ...avant,
      interventionAddresses: [...avant.interventionAddresses, { id: Date.now().toString(), label: '', address: '' }],
    }))
  }

  const modifierLieu = (id: string, champ: 'label' | 'address', valeur: string) => {
    setFormulaire(avant => ({
      ...avant,
      interventionAddresses: avant.interventionAddresses.map(lieu => lieu.id === id ? { ...lieu, [champ]: valeur } : lieu),
    }))
  }

  const retirerLieu = (id: string) => {
    setFormulaire(avant => ({ ...avant, interventionAddresses: avant.interventionAddresses.filter(lieu => lieu.id !== id) }))
  }

  const formulaireComplet = formulaireRempli(formulaire, societe)

  const enregistrer = (): FicheClient | null => {
    if (!formulaireComplet) return null
    setEnregistrementEnCours(true)
    const actuelles = fichesActuelles()
    const saisie = societe ? composerFicheSociete(formulaire, actuelles.find(c => c.id === idEnModification)) : formulaire
    let liste: FicheClient[]
    let enregistree: FicheClient | undefined
    if (idEnModification) {
      liste = actuelles.map(c => c.id === idEnModification ? { ...c, ...saisie } : c)
      enregistree = liste.find(c => c.id === idEnModification)
    } else {
      enregistree = { ...saisie, id: `manual_${Date.now()}`, bookings: [] }
      liste = [enregistree, ...actuelles]
    }
    enregistrerLesFiches(liste)
    setFenetreOuverte(false)
    setEnregistrementEnCours(false)
    return enregistree ?? null
  }

  const supprimer = (id: string): boolean => {
    const actuelles = fichesActuelles()
    const restantes = actuelles.filter(c => c.id !== id)
    enregistrerLesFiches(restantes)
    return restantes.length < actuelles.length
  }

  return {
    clients, clientsFiltres, nombreDeParticuliers: clients.length - nombreDEntreprises, nombreDEntreprises,
    chargement, echecLecture: echecLecture && !chargement,
    recherche, setRecherche, famille, setFamille,
    fenetreOuverte, idEnModification, formulaire, setFormulaire, formulaireComplet,
    designations: designationsDAdresse(formulaire.type, societe, t), enregistrementEnCours,
    ouvrirNouveau, ouvrirModification, fermerFenetre: () => setFenetreOuverte(false), changerType,
    ajouterLieu, modifierLieu, retirerLieu, enregistrer, supprimer,
  }
}
