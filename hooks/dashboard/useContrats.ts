'use client'

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import {
  CLES_PERIODICITES_CONTRAT, CLES_TYPES_CONTRAT, cleDuStatutContrat, cleDuTypeContrat, referenceContrat,
  type ClePeriodiciteContrat, type CleStatutContrat, type CleTypeContrat, type ContratItem,
} from '@/lib/contrats'
import { useTranslation } from '@/lib/i18n/context'
import type { ContratPdfInput } from '@/lib/pdf/contrat-generator'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import type { Artisan } from '@/lib/types'

/** Formulaire « Nouveau contrat ». Type, périodicité et statut sont des libellés, enregistrés tels quels. */
export type SaisieContrat = Omit<ContratItem, 'id' | 'createdAt'>

/** Contrat enregistré, avec la clé de son statut et de son type, absentes quand le libellé n'est pas reconnu. */
export interface ContratLu extends ContratItem {
  cleStatut?: CleStatutContrat
  cleType?: CleTypeContrat
}

export interface EntreeContrats {
  /** Fiche de la société : son identifiant donne la clé du navigateur, ses coordonnées vont sur le PDF. */
  artisan: Artisan
  /**
   * Vrai : la liste du navigateur est relue dès qu'elle a pu changer ailleurs (autre onglet, copie du serveur), puis juste
   * avant d'écrire, et le contrat créé n'entre dans `contrats` qu'une fois enregistré.
   * Faux, comme dans l'écran actuel : la liste lue à l'ouverture est réécrite, et un contrat que le stockage plein
   * refuse reste affiché.
   */
  relire?: boolean
  /** PDF en échec : la raison, technique, donnée pendant que `pdfEnCours` désigne encore le contrat. */
  annoncerEchecPdf?: (raison: string) => void
}

export interface Contrats {
  /** Tous les contrats, dans l'ordre enregistré : le dernier créé en tête. */
  contrats: ContratLu[]
  /** Types proposés, dans la langue de l'écran et l'ordre de CLES_TYPES_CONTRAT : ce sont les valeurs enregistrées. */
  types: string[]
  /** Périodicités proposées, de même (ordre de CLES_PERIODICITES_CONTRAT). */
  periodicites: string[]
  /** Saisie en cours : gardée quand la fenêtre se ferme sans créer, remise à zéro par `creer`. */
  saisie: SaisieContrat
  setSaisie: Dispatch<SetStateAction<SaisieContrat>>
  /**
   * Enregistre la saisie et rend le contrat créé ; rend null, sans rien faire, si ni le titre ni le client n'est rempli.
   * Quand le navigateur refuse d'écrire (stockage plein), l'erreur est levée et la saisie gardée.
   */
  creer: () => ContratItem | null
  /** Identifiant du contrat dont le PDF est en cours de création. */
  pdfEnCours: string | null
  /** Rend vrai quand le PDF est téléchargé, faux en cas d'échec (détail dans la console). */
  telechargerPdf: (contrat: ContratItem) => Promise<boolean>
}

/** La liste du navigateur a pu changer sans cet écran : remise par le miroir du serveur, ou écrite par un autre onglet. */
const ARRIVEES = [EVENEMENT_STOCKAGE_RESTAURE, 'storage']

/** Liste gardée dans ce navigateur, ou `repli` si elle ne se lit pas. */
function lireContrats(cle: string, repli: ContratItem[]): ContratItem[] {
  try { return JSON.parse(localStorage.getItem(cle) || '[]') } catch { return repli }
}

function societeDuPdf(artisan: Artisan): ContratPdfInput['artisan'] {
  // L'adresse est lue dans la fiche sans être décrite par le type Artisan.
  const fiche: Partial<Artisan> & { company_address?: string; address?: string } = artisan ?? {}
  return {
    logo_url: fiche.logo_url || null,
    nom: fiche.company_name || fiche.nom || fiche.full_name || '—',
    siret: fiche.siret || null,
    adresse: fiche.company_address || fiche.address || null,
    telephone: fiche.phone || null,
    email: fiche.email || null,
    insurance_name: fiche.insurance_name || null,
    insurance_number: fiche.insurance_number || null,
  }
}

function contratDuPdf(contrat: ContratItem, statutEnregistre: string | undefined): ContratPdfInput['contrat'] {
  return {
    numero: referenceContrat(contrat),
    titre: contrat.titre || `Contrat de ${contrat.type || 'prestation'}`,
    type: contrat.type || 'Prestation',
    date_debut: contrat.dateDebut,
    date_fin: contrat.dateFin,
    montant: contrat.montant || '',
    periodicite: contrat.periodicite || '',
    statut: statutEnregistre || 'Actif',
    description: contrat.description || '',
    date_emission: contrat.createdAt ? new Date(contrat.createdAt) : new Date(),
  }
}

/** Contrats de la société : liste, création, PDF. Partagé par l'écran actuel et par le design final. */
export function useContrats({ artisan, relire = false, annoncerEchecPdf }: EntreeContrats): Contrats {
  const { t } = useTranslation()
  const libelle = (cle: CleTypeContrat | ClePeriodiciteContrat | CleStatutContrat) =>
    t(`proDash.gestionnaire.contrats.${cle}`)
  const saisieVide = (): SaisieContrat => ({
    titre: '', client: '', type: libelle('maintenance'), dateDebut: '', dateFin: '', montant: '',
    periodicite: libelle('annuel'), statut: libelle('actif'), description: '',
  })

  const cleStockage = `fixit_contrats_${artisan?.id}`
  const [enregistres, setEnregistres] = useState<ContratItem[]>(() => lireContrats(cleStockage, []))
  const [saisie, setSaisie] = useState<SaisieContrat>(saisieVide)
  const [pdfEnCours, setPdfEnCours] = useState<string | null>(null)
  useEffect(() => {
    if (!relire) return
    const relecture = () => setEnregistres(actuels => lireContrats(cleStockage, actuels))
    ARRIVEES.forEach(arrivee => globalThis.addEventListener(arrivee, relecture))
    return () => ARRIVEES.forEach(arrivee => globalThis.removeEventListener(arrivee, relecture))
  }, [relire, cleStockage])
  // Liste à part : les clés ne sont jamais écrites dans le navigateur. Un type abîmé (pas du texte) reste sans clé, pour
  // que l'écran s'ouvre comme avant : seul le filtre « Sous-traitance » le lisait.
  const contrats = useMemo(
    () => enregistres.map(c => ({
      ...c,
      cleStatut: cleDuStatutContrat(c.statut),
      cleType: typeof c.type === 'string' ? cleDuTypeContrat(c.type) : undefined,
    })),
    [enregistres],
  )

  const creer = () => {
    if (!saisie.titre.trim() && !saisie.client.trim()) return null
    const contrat: ContratItem = { id: Date.now().toString(), ...saisie, createdAt: new Date().toISOString() }
    const liste = [contrat, ...(relire ? lireContrats(cleStockage, enregistres) : enregistres)]
    // L'écran actuel montre le contrat même si le navigateur refuse ensuite de l'écrire.
    if (!relire) setEnregistres(liste)
    localStorage.setItem(cleStockage, JSON.stringify(liste))
    setEnregistres(liste)
    setSaisie(saisieVide())
    return contrat
  }

  const telechargerPdf = async (contrat: ContratItem) => {
    setPdfEnCours(contrat.id)
    try {
      const { generateContratPdf } = await import('@/lib/pdf/contrat-generator')
      const pdf = await generateContratPdf({
        artisan: societeDuPdf(artisan),
        client: {
          nom: contrat.client || contrat.titre || '—',
          adresse: null, telephone: null, email: null, siret: null,
        },
        // Statut enregistré : le PDF n'existe qu'en français, le libellé de l'écran n'est qu'un affichage.
        contrat: contratDuPdf(contrat, enregistres.find(c => c.id === contrat.id)?.statut),
      })
      pdf.save(`contrat-${contrat.id.slice(-6)}.pdf`)
      return true
    } catch (err) {
      console.error('Contrat PDF error:', err)
      annoncerEchecPdf?.(err instanceof Error ? err.message : String(err))
      return false
    } finally {
      setPdfEnCours(null)
    }
  }

  return {
    contrats,
    types: CLES_TYPES_CONTRAT.map(libelle),
    periodicites: CLES_PERIODICITES_CONTRAT.map(libelle),
    saisie, setSaisie, creer, pdfEnCours, telechargerPdf,
  }
}
