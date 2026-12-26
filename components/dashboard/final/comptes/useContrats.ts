'use client'

import { useMemo } from 'react'
import { useListeLue } from '@/hooks/dashboard/useListeLue'
import { contratPermis, type Membre } from '@/lib/btp/equipes'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { EntreeEcran } from '../commun/EcranFinal'
import type { TypeDeContrat } from '../commun/Etiquettes'
import { donneeOuManque, type Manque } from '../commun/manque'

/** Contrat de chaque personne, par adresse e-mail. */
export type Contrats = ReadonlyMap<string, TypeDeContrat>

/**
 * Contrats des fiches de l'écran Équipes. Un compte et une fiche ne sont liés que par l'adresse e-mail : sans fiche à
 * cette adresse, le contrat d'un compte est inconnu.
 */
export function useContrats({ artisan, droits }: Pick<EntreeEcran, 'artisan' | 'droits'>): { contrats: Contrats | Manque; enLecture: boolean } {
  const compte = artisan.user_id || artisan.id
  // Sans droit sur les équipes, la liste manque : ce n'est pas une panne à annoncer.
  const lecture = useBTPData<Membre>({ table: 'membres', artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false, annoncerEchecs: false })
  const { items, loading, coupee } = lecture
  const lue = useListeLue(lecture)
  const parAdresse = useMemo(() => {
    const contrats = new Map<string, TypeDeContrat>()
    // Deux fiches à la même adresse : celle d'une personne encore active l'emporte.
    const fiches = items.filter(Boolean).sort((a, b) => Number(b.actif !== false) - Number(a.actif !== false))
    for (const { email, typeCompte, type_contrat: contrat } of fiches) {
      const adresse = typeof email === 'string' ? email.trim().toLowerCase() : ''
      if (adresse && !contrats.has(adresse)) contrats.set(adresse, contratPermis(typeCompte, contrat))
    }
    return contrats
  }, [items])
  return { contrats: donneeOuManque(droits.modifie('equipes'), lue, parAdresse, coupee), enLecture: loading }
}
