'use client'

/**
 * « Mon espace » d'un salarié (A minha área) : ce que le serveur rend de sa fiche, les documents qu'il n'a pas encore ouverts, ce
 * qu'il envoie ou retire, les règles du pays de sa société. Partagé par l'écran actuel et par celui du design final. Données
 * personnelles : rien n'en va dans la console.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { chargerEspaceSalarie, retirerDocument } from '@/components/dashboard/btp/espace-salarie/api-documents'
import { useContextePointage } from '@/components/dashboard/btp/pointage/useContextePointage'
import { comparerDocuments, type DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { droitsDuPays } from '@/lib/btp/droits-salaries'
import { messageDocumentsSalaries, type EspaceSalarie } from '@/lib/btp/espace-salarie'
import type { PointageEcran } from '@/lib/btp/pointage-regles'

/** `onNouveauxChange` : le menu reprend le nombre de documents que le salarié n'a pas encore ouverts. */
export function useMinhaArea(isPt: boolean, onNouveauxChange?: (nouveaux: number) => void) {
  const [espace, setEspace] = useState<EspaceSalarie | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  const appliquer = useCallback((resultat: Awaited<ReturnType<typeof chargerEspaceSalarie>>) => {
    if (!resultat.ok) { setErreur(resultat.code); return }
    setErreur(null)
    setEspace(resultat.espace)
  }, [])
  const charger = useCallback(() => chargerEspaceSalarie().then(appliquer), [appliquer])

  // Chargement à l'ouverture ; une réponse arrivée après la fermeture de l'écran est ignorée.
  useEffect(() => {
    let actif = true
    void chargerEspaceSalarie().then(resultat => { if (actif) appliquer(resultat) })
    return () => { actif = false }
  }, [appliquer])

  const documents = espace?.documents ?? []
  const nouveaux = documents.filter(d => !d.deposeParSalarie && !d.consulteLe).length
  useEffect(() => { if (espace) onNouveauxChange?.(nouveaux) }, [espace, nouveaux, onNouveauxChange])

  // La première ouverture marque le document comme lu côté serveur : l'écran le suit sans tout recharger.
  const marquerOuvert = (document: DocumentSalarieEcran) => {
    if (document.consulteLe || document.deposeParSalarie || document.membreId === null) return
    const maintenant = new Date().toISOString()
    setEspace(e => e && { ...e, documents: e.documents.map(d => (d.id === document.id ? { ...d, consulteLe: maintenant } : d)) })
  }
  // « Tout télécharger » : le serveur a noté comme reçus tous les documents de sa fiche.
  const marquerToutOuvert = () => {
    const maintenant = new Date().toISOString()
    setEspace(e => e && { ...e, documents: e.documents.map(d => (d.consulteLe || d.deposeParSalarie ? d : { ...d, consulteLe: maintenant })) })
  }

  /** Sans confirmation : à l'écran de la demander. */
  const retirer = async (document: DocumentSalarieEcran) => {
    const resultat = await retirerDocument(document.id)
    if (!resultat.ok) { toast.error(messageDocumentsSalaries(resultat.code, isPt)); return }
    toast.success(isPt ? 'Justificativo removido.' : 'Justificatif retiré.')
    setEspace(e => e && { ...e, documents: e.documents.filter(d => d.id !== document.id) })
  }
  /** Range le justificatif qui vient d'être envoyé. */
  const ajouter = (document: DocumentSalarieEcran) => setEspace(e => e && { ...e, documents: [document, ...e.documents].sort(comparerDocuments) })

  const pays = espace?.societe.pays ?? (isPt ? 'PT' : 'FR')
  const droits = useMemo(() => droitsDuPays(pays), [pays])

  return { espace, erreur, charger, documents, nouveaux, marquerOuvert, marquerToutOuvert, retirer, ajouter, droits }
}

export interface MesPointagesLus {
  /** null tant que rien n'est lu. */
  pointages: readonly PointageEcran[] | null
  enEchec: boolean
  relire: () => Promise<void>
}

/**
 * Ses pointages récents, par la route de l'écran Pointage. Une lecture, rien de plus : ni pointage automatique ni suivi en
 * arrière-plan ne partent d'ici, le téléphone du salarié ne donne pas sa position en ouvrant « Mon espace ».
 */
export function useMesPointages(): MesPointagesLus {
  const { contexte, erreur, recharger } = useContextePointage()
  return { pointages: contexte?.historique ?? null, enEchec: erreur !== null && !contexte, relire: recharger }
}
