'use client'

import { useCallback } from 'react'
import { NumerotationIndisponibleError } from '@/lib/emission-hors-serveur'
import { refusDeNumerotation } from '@/lib/doc-number'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { supabase } from '@/lib/supabase'
import type { ArtisanEditeur, FactureSubType, DocumentDevis } from './types'

/**
 * Numéro légal : du serveur seulement (route /api/doc-number, puis fonction next_doc_number). Le compteur du navigateur
 * (localFallbackDocNumber), que le serveur ignore, n'est plus utilisé ici : il pouvait donner le même numéro à deux
 * factures (audit du 11/11/2026, constat documents-cycle-1). Sans numéro du serveur, le document reste un brouillon
 * (lib/emission-hors-serveur.ts).
 */
export function useNumeroDevis({ artisan, docType, factureSubType, docNumberRef, setDocNumber }: {
  artisan: ArtisanEditeur; factureSubType: FactureSubType
} & Pick<DocumentDevis, 'docType' | 'docNumberRef' | 'setDocNumber'>) {
  /**
   * Récupère le prochain numéro de document via la séquence atomique serveur
   * (art. 242 nonies A I 2° CGI : numérotation continue, sans rupture).
   *
   * Deux sources, toutes deux sur le serveur :
   * 1. API HTTP /api/doc-number (avec rate limit + auth Bearer)
   * 2. RPC Supabase `next_doc_number` (SECURITY DEFINER)
   * Sans numéro de l'une ou de l'autre : NumerotationIndisponibleError. Plus de compteur du navigateur (il pouvait
   * diverger entre appareils et donner le même numéro à deux factures) : le document reste un brouillon.
   *
   * Préfixes selon docType : DEV-/FACT-/AV-. La séquence est PAR docType,
   * pas partagée — devis et factures ont leur compteur indépendant.
   */
  const fetchDocNumber = useCallback(async (): Promise<string> => {
    if (docNumberRef.current) return docNumberRef.current
    const year = new Date().getFullYear()
    // Sous-type 'avoir' (méthode pro BTP 2026) → préfixe AV-YYYY-NNN même si
    // docType reste 'facture' côté form. Sinon préfixe FACT-/DEV- selon docType.
    // Série de numérotation dédiée selon le sous-type (méthode pro) :
    //   facture + avoir   → 'avoir'   (AV-)
    //   facture + acompte → 'acompte' (AC-)  ← ne consomme plus la séquence FACT-
    //   sinon             → docType   (DEV-/FACT-)
    const rpcDocType: 'devis' | 'facture' | 'avoir' | 'acompte' =
      docType === 'facture' && factureSubType === 'avoir' ? 'avoir'
      : docType === 'facture' && factureSubType === 'acompte' ? 'acompte'
      : docType

    // 1) API HTTP avec Bearer token. Un refus de la route (rôle, société non résolue, droits momentanément illisibles)
    // est définitif pour ce document, comme dans lib/doc-number.ts : retenu ici et relancé après le `try`, sans RPC
    // (une exception levée dedans serait avalée par son `catch`).
    let refuseParLeServeur = false
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const authHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch('/api/doc-number', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ docType: rpcDocType, year }),
      })
      if (res.ok) {
        const { number } = await res.json()
        if (number) {
          docNumberRef.current = String(number)
          setDocNumber(String(number))
          return String(number)
        }
      }
      refuseParLeServeur = await refusDeNumerotation(res)
      console.warn(refuseParLeServeur
        ? '[DevisBTP] /api/doc-number a refusé le numéro : le document reste un brouillon'
        : '[DevisBTP] /api/doc-number sans numéro, appel direct de next_doc_number', res.status)
    } catch (err) {
      console.warn('[DevisBTP] /api/doc-number injoignable, appel direct de next_doc_number', err)
    }
    if (refuseParLeServeur) throw new NumerotationIndisponibleError()

    // 2) RPC Supabase direct
    // ⚠️ next_doc_number exige auth.uid() = p_artisan_user_id → UID D'AUTH
    // (artisan.user_id), pas l'id PROFIL (artisan.id, réservé au fallback local).
    // Ancien bug : artisan.id ici → 'unauthorized' → fallback → collisions
    // cross-device. Cf. lib/doc-number.ts + DevisFactureForm.tsx (alignés).
    //
    // JAMAIS pour un salarié invité : la fonction SQL accepte tout membre actif de la société SANS regarder son
    // rôle. Un conducteur de travaux (factures en lecture) ou un comptable (devis en lecture) y obtiendrait un
    // numéro refusé par la route juste au-dessus, et le compteur de la société serait incrémenté pour rien.
    try {
      if (artisan?.user_id && !estSousCompteSociete(artisan)) {
        const { data, error } = await supabase.rpc('next_doc_number', {
          p_artisan_user_id: artisan.user_id,
          p_doc_type: rpcDocType,
          p_year: year,
        })
        if (!error && data) {
          const number = String(data)
          docNumberRef.current = number
          setDocNumber(number)
          return number
        }
        console.warn('[DevisBTP] next_doc_number sans numéro', error?.message)
      }
    } catch (err) {
      console.warn('[DevisBTP] next_doc_number injoignable', err)
    }

    // 3) Aucun numéro du serveur : pas de numéro tiré du navigateur, le document reste un brouillon (saveAndSend).
    throw new NumerotationIndisponibleError()
  }, [artisan, docType, factureSubType, docNumberRef, setDocNumber])

  return {
    fetchDocNumber,
  }
}
