'use client'

import { useState } from 'react'
import { titleCaseAddress } from '@/lib/devis-utils'
import { couvertureAssuranceBtp, statutJuridiqueInitialBtp, statutPortugais } from '@/lib/statut-juridique-btp'
import type { ArtisanEditeur, DocumentInitial, LanguesDevis } from './types'

/** Entreprise émettrice, assurance et médiateur : le document ouvert, sinon la fiche, sinon les derniers documents. */
export function useEntrepriseDevis({ artisan, initialData, langueDoc }: {
  artisan: ArtisanEditeur; initialData: DocumentInitial; langueDoc: LanguesDevis['langueDoc']
}) {
  // Entreprise
  // Champ verrouillé, « défini à l'inscription » : forme du profil, sauf document déjà enregistré (figée avec lui ;
  // une société portugaise ne garde jamais l'EI de ses premiers documents : statutJuridiqueDocumentBtp)
  const [statutJuridique] = useState(() =>
    statutJuridiqueInitialBtp(initialData, artisan?.legal_form))
  const [companyName] = useState(initialData?.companyName || artisan?.company_name || '')
  const [companySiret] = useState(initialData?.companySiret || artisan?.siret || '')
  // L'adresse arrive parfois en MAJ depuis le Kbis (KINNOVA GROUP 115 RUE …).
  // titleCaseAddress no-op si déjà en casse mixte → safe pour les saisies utilisateur.
  const [companyAddress, setCompanyAddress] = useState(
    titleCaseAddress(initialData?.companyAddress || (artisan as { company_address?: string })?.company_address || artisan?.address || '')
  )
  // BTP — champs légaux : priorité initialData → DB (artisan) → localStorage → ''
  // Saisis une fois dans Mon profil, persistés en DB, repris ici sans re-saisie.
  const [companyRCS, setCompanyRCS] = useState(() => {
    if (initialData?.companyRCS) return initialData.companyRCS
    if ((artisan as { rcs_number?: string })?.rcs_number) return (artisan as { rcs_number?: string }).rcs_number!
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { companyRCS?: string }) => d.companyRCS)
      if (last?.companyRCS) return last.companyRCS
    } catch { /* ignore */ }
    return ''
  })
  const [companyPhone, setCompanyPhone] = useState(initialData?.companyPhone || artisan?.phone || '')
  const [companyEmail, setCompanyEmail] = useState(initialData?.companyEmail || artisan?.email || '')
  const [tvaNumber, setTvaNumber] = useState(() => {
    if (initialData?.tvaNumber) return initialData.tvaNumber
    if ((artisan as { tva_intra?: string })?.tva_intra) return (artisan as { tva_intra?: string }).tva_intra!
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { tvaNumber?: string }) => d.tvaNumber)
      if (last?.tvaNumber) return last.tvaNumber
    } catch { /* ignore */ }
    return ''
  })
  const [companyAPE, setCompanyAPE] = useState(() => {
    if ((initialData as { companyAPE?: string })?.companyAPE) return (initialData as { companyAPE?: string }).companyAPE!
    if ((artisan as { ape_code?: string })?.ape_code) return (artisan as { ape_code?: string }).ape_code!
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { companyAPE?: string }) => d.companyAPE)
      if (last?.companyAPE) return last.companyAPE
    } catch { /* ignore */ }
    return ''
  })
  const [companyCapital, setCompanyCapital] = useState(() => {
    if (initialData?.companyCapital) return initialData.companyCapital
    if ((artisan as { share_capital?: string })?.share_capital) return (artisan as { share_capital?: string }).share_capital!
    // Cherche le capital dans les derniers documents créés
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { companyCapital?: string }) => d.companyCapital)
      if (last?.companyCapital) return last.companyCapital
    } catch { /* ignore */ }
    return ''
  })

  // Assurance & Médiation — fallback depuis derniers documents
  const [insuranceType, setInsuranceType] = useState<'rc_pro' | 'decennale' | 'both'>(() => {
    if (initialData?.insuranceType) return initialData.insuranceType
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceType?: string }) => d.insuranceType)
      if (last?.insuranceType) return last.insuranceType as 'rc_pro' | 'decennale' | 'both'
    } catch { /* ignore */ }
    const artisanType = (artisan as unknown as { insurance_type?: string })?.insurance_type
    if (artisanType === 'rc_pro' || artisanType === 'decennale' || artisanType === 'both') {
      return artisanType
    }
    return 'rc_pro'
  })
  // BTP — Assurance & Médiateur : priorité initialData → artisan (DB) → localStorage → default.
  // Profil = source de vérité ; localStorage reste un dernier filet de secours pour les anciens devis.
  const _artA = artisan as unknown as Record<string, string | undefined>
  const [insuranceName, setInsuranceName] = useState(() => {
    if (initialData?.insuranceName) return initialData.insuranceName
    if (_artA?.insurance_name) return _artA.insurance_name
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceName?: string }) => d.insuranceName)
      if (last?.insuranceName) return last.insuranceName
    } catch { /* ignore */ }
    return ''
  })
  const [insuranceNumber, setInsuranceNumber] = useState(() => {
    if (initialData?.insuranceNumber) return initialData.insuranceNumber
    if (_artA?.insurance_number) return _artA.insurance_number
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceNumber?: string }) => d.insuranceNumber)
      if (last?.insuranceNumber) return last.insuranceNumber
    } catch { /* ignore */ }
    return ''
  })
  const [insuranceCoverage, setInsuranceCoverage] = useState(() => {
    // Société portugaise : « France métropolitaine » (défaut de la fiche, recopié dans ses documents) n'est jamais
    // sa couverture, la source suivante est lue (couvertureAssuranceBtp) ; société française : comme avant.
    const couverture = (saisie?: string | null) => couvertureAssuranceBtp(saisie, artisan?.legal_form)
    if (couverture(initialData?.insuranceCoverage)) return couverture(initialData?.insuranceCoverage)
    if (couverture(_artA?.insurance_coverage)) return couverture(_artA?.insurance_coverage)
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceCoverage?: string }) => couverture(d.insuranceCoverage))
      if (last?.insuranceCoverage) return last.insuranceCoverage
    } catch { /* ignore */ }
    return langueDoc === 'pt' || statutPortugais(artisan?.legal_form) ? 'Portugal continental' : 'France métropolitaine'
  })
  const [mediatorName, setMediatorName] = useState(() => {
    if (initialData?.mediatorName) return initialData.mediatorName
    if (_artA?.mediator_name) return _artA.mediator_name
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { mediatorName?: string }) => d.mediatorName)
      if (last?.mediatorName) return last.mediatorName
    } catch { /* ignore */ }
    return ''
  })
  const [mediatorUrl, setMediatorUrl] = useState(() => {
    if (initialData?.mediatorUrl) return initialData.mediatorUrl
    if (_artA?.mediator_url) return _artA.mediator_url
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { mediatorUrl?: string }) => d.mediatorUrl)
      if (last?.mediatorUrl) return last.mediatorUrl
    } catch { /* ignore */ }
    return ''
  })

  return {
    // Champs verrouillés, définis à l'inscription
    statutJuridique, companyName, companySiret,
    companyAddress, setCompanyAddress, companyRCS, setCompanyRCS, companyPhone, setCompanyPhone,
    companyEmail, setCompanyEmail, tvaNumber, setTvaNumber, companyAPE, setCompanyAPE, companyCapital, setCompanyCapital,
    insuranceType, setInsuranceType, insuranceName, setInsuranceName, insuranceNumber, setInsuranceNumber,
    insuranceCoverage, setInsuranceCoverage, mediatorName, setMediatorName, mediatorUrl, setMediatorUrl,
  }
}
