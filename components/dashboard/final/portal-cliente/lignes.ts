import { libelleDuType, type FicheClient } from '@/lib/base-clients'
import type { ClientDesObras } from '@/lib/btp/portail-client'
import type { Country } from '@/lib/config/companyTypes'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import { montantDe } from '../chantiers/lignes'
import { adresseDe, designationDe, estActif, familleDe, type Famille, type Traduire } from '../clients/lignes'
import type { Chantier } from '../commun/chantier'
import type { Manque } from '../commun/manque'
import type { Obra } from '../commun/useObras'

/** Un client et ses chantiers non annulés. */
export interface LigneClient {
  /** Nom normalisé : le seul lien entre une fiche et ses chantiers. */
  cle: string
  nom: string
  famille: Famille
  /** Type de sa fiche, en toutes lettres ; sans fiche, deviné sur son nom. */
  type: string
  telephone: string
  email: string
  adresse: string
  /** « Domicile », « Siège social » ; vide si la fiche ne le dit pas. */
  designation: string
  chantiers: readonly Chantier[]
  enCours: readonly Chantier[]
  /** Valeur de ses chantiers, hors taxe ; 0 si aucune n'est saisie. */
  montant: number
}

/** Fiches de la Base clients que ce compte peut lire. */
export interface Contacts {
  fiches: readonly FicheClient[]
  /** Pourquoi il peut en manquer. */
  manque?: Manque
}

interface Contexte {
  chantiers: ReadonlyMap<string, Chantier>
  fiches: Contacts['fiches']
  paysSociete: Country
  isPt: boolean
  t: Traduire
}

/** Clients des chantiers non annulés, par ordre alphabétique. */
export function lignesDesClients(clients: readonly ClientDesObras<Obra>[], { chantiers, fiches, paysSociete, isPt, t }: Contexte): LigneClient[] {
  const lignes = clients.flatMap((client): LigneClient[] => {
    const siens = client.chantiers.filter(estActif).flatMap(({ id }) => chantiers.get(id) ?? [])
    if (siens.length === 0) return []
    const cle = nomNormalise(client.name)
    // Un client peut avoir une fiche saisie à la main et un compte Vitfix : ce que l'une ne dit pas, l'autre le complète.
    const siennes = fiches.filter(({ name }) => nomNormalise(name) === cle)
    const typee: FicheClient = siennes.find(({ type, siret }) => type || siret) ?? { id: '', name: client.name, type: client.type }
    const situee = siennes.find((fiche) => adresseDe(fiche, paysSociete, isPt))
    return [{
      cle, nom: client.name.trim(), famille: familleDe(typee), type: libelleDuType(typee, isPt, t),
      telephone: siennes.find(({ phone }) => phone)?.phone ?? client.phone, email: siennes.find(({ email }) => email)?.email ?? client.email,
      adresse: situee ? adresseDe(situee, paysSociete, isPt) : '', designation: situee ? designationDe(situee, isPt) : '',
      chantiers: siens, enCours: siens.filter(({ statut }) => statut === 'En cours'),
      montant: siens.reduce((somme, chantier) => somme + montantDe(chantier), 0),
    }]
  })
  return lignes.sort((a, b) => a.nom.localeCompare(b.nom, isPt ? 'pt' : 'fr'))
}
