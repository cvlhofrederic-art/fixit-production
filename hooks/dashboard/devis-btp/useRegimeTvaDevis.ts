'use client'

import { useState, useMemo, useCallback } from 'react'
import { toast } from 'sonner'
import { validateRegime, REGIME_ERROR_MESSAGES, type TvaRegime } from '@/lib/tva-calculator'
import type { DocumentInitial, LanguesDevis } from './types'

/** Régime de TVA du document, références de la sous-traitance, garde-fous avant émission. */
export function useRegimeTvaDevis({ initialData, clientType, clientSiret, tvaNumber, tx }: {
  initialData: DocumentInitial; clientType: 'particulier' | 'professionnel'; clientSiret: string; tvaNumber: string
  tx: LanguesDevis['tx']
}) {
  const [tvaEnabled] = useState(true) // Sociétés pro : TVA obligatoire
  // Régime TVA appliqué au document — source unique de vérité.
  //   classique           : assujetti normal, TVA collectée par taux
  //   autoliquidation_btp : sous-traitance BTP (CGI art. 283, 2 nonies)
  //                         La TVA est due par le donneur d'ordre. Mention obligatoire,
  //                         lignes forcées à 0 %, total = HT.
  //   franchise_293b      : franchise en base (CGI art. 293 B). Non exposé côté BTP
  //                         pour V1 (rare pour BTP pros, CA > seuil), mais supporté
  //                         par le module si jamais activé via initialData.
  // Migration douce : si initialData a l'ancien flag boolean `autoliquidationBTP`,
  // on convertit en régime.
  const [regimeTva, setRegimeTva] = useState<TvaRegime>(() => {
    const initData = initialData as { regimeTva?: TvaRegime; autoliquidationBTP?: boolean }
    if (initData?.regimeTva && ['classique', 'franchise_293b', 'autoliquidation_btp'].includes(initData.regimeTva)) {
      return initData.regimeTva
    }
    if (initData?.autoliquidationBTP) return 'autoliquidation_btp'
    return 'classique'
  })
  // Dérivé pour rétro-compat avec le PDF V3 (lib/pdf/devis-pdf-v3.ts utilise
  // `autoliquidationBTP` comme flag, on garde ce nom dans le payload).
  const autoliquidationBTP = regimeTva === 'autoliquidation_btp'

  // Caractérisation sous-traitance — affichés uniquement en autoliquidation BTP
  // (loi n° 75-1334 du 31/12/1975). Facultatifs mais recommandés pour
  // sécuriser le devis en cas de contrôle fiscal.
  const [marchePrincipalRef, setMarchePrincipalRef] = useState<string>(
    ((initialData as { marchePrincipalRef?: string })?.marchePrincipalRef) || '',
  )
  const [maitreOuvrageFinal, setMaitreOuvrageFinal] = useState<string>(
    ((initialData as { maitreOuvrageFinal?: string })?.maitreOuvrageFinal) || '',
  )

  /* ──────── Validation régime TVA (garde-fous légaux) ──────── */
  // Hard blocks avant émission : empêche les configurations interdites
  // qui exposeraient à une redevabilité indue (art. 283-3 CGI).
  const regimeValidationErrors = useMemo(() => {
    return validateRegime({
      regime: regimeTva,
      // Inferred — pour V1 BTP on traite comme assujetti normal. Si jamais le
      // settings_btp.regime_tva = franchise est fetched plus tard, on l'aligne.
      issuerRegime: 'assujetti_normal',
      clientType,
      clientSiren: (clientSiret || '').replace(/\s/g, '').slice(0, 9),
      emitterTvaIntra: tvaNumber,
    })
  }, [regimeTva, clientType, clientSiret, tvaNumber])

  const blockSaveOnRegimeErrors = useCallback((): boolean => {
    if (regimeValidationErrors.length === 0) return false
    // On affiche TOUTES les erreurs pour que l'utilisateur corrige en une fois.
    regimeValidationErrors.forEach(err => {
      toast.error(tx(REGIME_ERROR_MESSAGES[err]))
    })
    return true
  }, [regimeValidationErrors, tx])

  return {
    tvaEnabled, regimeTva, setRegimeTva, autoliquidationBTP, marchePrincipalRef, setMarchePrincipalRef,
    maitreOuvrageFinal, setMaitreOuvrageFinal, regimeValidationErrors, blockSaveOnRegimeErrors,
  }
}
