'use client'

import { useMemo } from 'react'
import type { LanguesDevis, EntrepriseDevis, LignesDevis } from './types'

/** Conformité légale du document (liste de contrôle à côté du formulaire). */
export function useConformiteDevis({ langueDoc, entreprise, clientName, lignes }: {
  langueDoc: LanguesDevis['langueDoc']; entreprise: EntrepriseDevis; clientName: string; lignes: LignesDevis
}) {
  const { companySiret, companyRCS, insuranceName, insuranceNumber, mediatorName, mediatorUrl } = entreprise
  const { lines, materialLines, fraisLines, customTables, materialLinesEnabled, fraisLinesEnabled } = lignes
  const conformite = useMemo(() => {
    return {
      // Sur /pt, le champ s'appelle NIF (9 chiffres) : accepté, comme le SIRET d'une société française (14)
      siret: langueDoc === 'pt' ? [9, 14].includes(companySiret.replace(/\s/g, '').length) : companySiret.replace(/\s/g, '').length === 14,
      rcs: companyRCS.trim().length > 0,
      assurance: insuranceName.trim().length > 0 && insuranceNumber.trim().length > 0,
      mediateur: mediatorName.trim().length > 0 && mediatorUrl.trim().length > 0,
      client: clientName.trim().length > 0,
      prestations: [
        ...lines,
        ...(materialLinesEnabled ? materialLines : []),
        ...(fraisLinesEnabled ? fraisLines : []),
        ...customTables.flatMap(t => t.lines || []),
      ].some((l) => (l.description || '').trim().length > 0 && l.priceHT > 0),
      penalites: true, // mention auto dans bloc légal
      escompte: true,  // mention auto dans bloc légal
    }
  }, [companySiret, companyRCS, insuranceName, insuranceNumber, mediatorName, mediatorUrl, clientName, lines, materialLines, fraisLines, langueDoc])

  return {
    conformite,
  }
}
