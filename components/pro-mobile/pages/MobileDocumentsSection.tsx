'use client'

import { RefObject } from 'react'
import Image from 'next/image'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { formatPrice } from '@/lib/utils'
import { cleDate } from '@/lib/agenda/dates'
import { COMPLIANCE_TYPES, getComplianceStatus, type ComplianceDoc, type InterventionProof } from '@/components/pro-mobile/conformite'
import RapportIABandeau from '@/components/pro-mobile/RapportIABandeau'
import { lireRapport, texteDuRapport, type DonneesDuTelephone } from '@/components/pro-mobile/rapport-enregistre'
import type { ContenuRapportIA } from '@/lib/rapport-fin-intervention'
import ExportComptable from '@/components/pro-mobile/ExportComptable'
import type { LectureDesFactures } from '@/components/pro-mobile/useRecettesDesFactures'
import { localeTva, tauxTvaParDefaut } from '@/lib/tva-calculator'
import { mentionTaxe, tauxTvaCatalogue } from '@/lib/prix-client'
import { remplir } from '@/lib/i18n/remplir'
import { deuxDecimales } from '@/lib/documents/devis-rapide'

// API base : '' en web (Workers SSR) comme dans l'appli Vitfix Pro, qui affiche le site
// (capacitor.config.ts) : fetch relatif. NEXT_PUBLIC_API_URL ne servait qu'à l'ancien
// export statique Capacitor (abandonné le 12/11/2026).
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? ''

// ─── Props ────────────────────────────────────────────────────────────────────
interface MobileDocumentsSectionProps {
  artisan: any
  bookings: any[]
  services: any[]
  serviceRanges: Record<string, { priceMin: number; priceMax: number; durationEstimate?: string; pricingUnit?: string }>
  complianceDocs: ComplianceDoc[]
  locale: string
  dateFmtLocale: string
  t: (key: string, fallback?: string) => string
  isModuleEnabled: (key: string) => boolean
  setMotifModal: (v: boolean) => void
  setShowDevisModal: (v: boolean) => void
  setShowComplianceModal: (v: boolean) => void
  deleteComplianceDoc: (id: string) => void
  copyComplianceProfile: () => void
  complianceCopied: boolean
  // Additional state setters used in the documents section
  setDevisForm: (v: { client: string; service: string; description: string; montantHT: string; tva: string; validite: string }) => void
  setDevisGenere: (v: null) => void
  setOcrResult: (v: null) => void
  setComplianceForm: (fn: (f: any) => any) => void
  ocrInputRef: RefObject<HTMLInputElement | null>
  expiringCount: number
  /** Factures émises, celles de l'accueil : sous l'export comptable. */
  nombreFactures?: number
  lectureFactures?: LectureDesFactures
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function MobileDocumentsSection({
  artisan,
  bookings,
  services,
  serviceRanges,
  complianceDocs,
  locale,
  dateFmtLocale,
  t,
  isModuleEnabled,
  setMotifModal,
  setShowDevisModal,
  setShowComplianceModal,
  deleteComplianceDoc,
  copyComplianceProfile,
  complianceCopied,
  setDevisForm,
  setDevisGenere,
  setOcrResult,
  setComplianceForm,
  ocrInputRef,
  expiringCount,
  nombreFactures = 0,
  lectureFactures = 'faite',
}: MobileDocumentsSectionProps) {
  // Devis rapide : sans TVA, 0 % ; sinon le taux normal du pays de l'écran.
  const tvaProposee = tauxTvaCatalogue(artisan) === 0 ? '0' : String(tauxTvaParDefaut(localeTva(locale)))
  /** Unité de prix d'une prestation : la valeur gardée (« forfait », « heure », « m2 ») ne change pas, seul son nom est traduit. */
  const uniteLisible = (unite: string) => t(`mob.services.units.${unite}`, unite)
  /** Jours avant l'échéance d'un document, au singulier quand il n'en reste qu'un ; null sans échéance. */
  const joursRestants = (jours: number | null) => {
    if (jours === null) return null
    return remplir(t(jours === 1 ? 'mob.wallet.dayLeft' : 'mob.wallet.daysLeft'), { n: jours })
  }
  /** Ligne du rapport de fin de chantier : son texte, avec sa valeur. */
  const ligneRapport = (cle: string, valeur: string | number) => remplir(t(`mob.report.${cle}`), { valeur })
  /** Pour le texte du rapport d'une intervention ; null sans jour de fin. */
  const donneesRapport = ({ completedAt, description }: InterventionProof): DonneesDuTelephone | null => completedAt
    ? { langue: locale === 'pt' ? 'pt' : 'fr', jour: cleDate(new Date(completedAt)), artisan: artisan?.company_name, note: description }
    : null
  return (
    <div>
      <div className="bg-white px-4 pt-12 pb-4 safe-area-pt border-b border-gray-100">
        <div className="text-lg font-bold text-gray-900">📄 {t('mob.docsAndProofs')}</div>
      </div>

      <div className="p-4 space-y-4">
        {/* Proof of work section */}
        <div>
          <div className="text-sm font-bold text-gray-700 mb-3">📸 {t('mob.interventionProofs')}</div>
          {(() => {
            const proofs = JSON.parse(localStorage.getItem('fixit_proofs') || '[]') as InterventionProof[]
            if (proofs.length === 0) {
              return (
                <div className="bg-white rounded-2xl p-6 text-center border border-gray-100 shadow-sm">
                  <div className="text-4xl mb-2">📸</div>
                  <div className="text-sm text-gray-500">{t('mob.noArchivedProof')}</div>
                  <div className="text-xs text-gray-300 mt-1">{t('mob.proofsAppearAfter')}</div>
                </div>
              )
            }
            return proofs.reverse().map((p, i) => {
              const booking = bookings.find(b => b.id === p.bookingId)
              return (
                <div key={i} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm mb-3">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center text-lg">✅</div>
                    <div>
                      <div className="font-semibold text-sm text-gray-900">{booking?.services?.name || t('proDash.ordres.intervention')}</div>
                      <div className="text-xs text-gray-500">{p.completedAt ? new Date(p.completedAt).toLocaleDateString(dateFmtLocale) : ''}</div>
                    </div>
                    <div className="ml-auto">
                      <span className="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">{t('mob.docs.archived')}</span>
                    </div>
                  </div>
                  <div className="flex gap-2 text-xs text-gray-500 flex-wrap">
                    <span>📸 {p.beforePhotos.length}{` ${t('mob.docs.before')}`}</span>
                    <span>📸 {p.afterPhotos.length}{` ${t('mob.docs.after')}`}</span>
                    {p.gpsLat && <span>📍 GPS</span>}
                    {p.signature && <span>{`✍️ ${t('mob.docs.signed')}`}</span>}
                  </div>
                  {p.beforePhotos.length > 0 && (
                    <div className="flex gap-1.5 mt-2 overflow-x-auto">
                      {[...p.beforePhotos, ...p.afterPhotos].slice(0, 4).map((ph, j) => (
                        <Image key={j} src={ph.dataUrl} alt="" width={56} height={56} className="w-14 h-14 object-cover rounded-xl flex-shrink-0" unoptimized />
                      ))}
                    </div>
                  )}
                  {/* Indicateur IA + Rapport fin de chantier PDF */}
                  {isModuleEnabled('rapport_pdf') && <RapportIABandeau bookingId={p.bookingId} donnees={donneesRapport(p)} />}
                  {isModuleEnabled('rapport_pdf') && (
                  <button
                    onClick={async () => {
                      // Charger le texte IA depuis la DB si disponible
                      const bk = bookings.find(b => b.id === p.bookingId)
                      let contenuIA: Partial<ContenuRapportIA> | null = null
                      if (bk?.id) {
                        try {
                          contenuIA = texteDuRapport(await lireRapport(bk.id), donneesRapport(p))
                        } catch { /* pas de texte IA — on continue avec le texte manuel */ }
                      }

                      import('jspdf').then(({ default: jsPDF }) => {
                        const doc = new jsPDF()
                        const nom = artisan?.company_name || 'Artisan'
                        // Header
                        doc.setFillColor(255, 193, 7)
                        doc.rect(0, 0, 210, 30, 'F')
                        doc.setFontSize(18)
                        doc.setTextColor(33, 33, 33)
                        doc.text(t('mob.report.title'), 15, 20)
                        // Artisan info
                        doc.setFontSize(10)
                        doc.setTextColor(100, 100, 100)
                        doc.text(ligneRapport('artisan', nom), 15, 40)
                        doc.text(ligneRapport('date', p.completedAt ? new Date(p.completedAt).toLocaleDateString(dateFmtLocale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : t('mob.report.unknown')), 15, 47)
                        doc.text(ligneRapport('service', bk?.services?.name || t('proDash.ordres.intervention')), 15, 54)
                        doc.text(ligneRapport('address', bk?.address || t('mob.report.unknown')), 15, 61)
                        if (p.gpsLat && p.gpsLng) doc.text(ligneRapport('gps', `${p.gpsLat.toFixed(5)}, ${p.gpsLng.toFixed(5)}`), 15, 68)
                        if (bk?.price_ttc) doc.text(ligneRapport('amount', deuxDecimales(bk.price_ttc, locale)), 15, 75)

                        let y = 88

                        // Contenu IA structuré (si disponible)
                        if (contenuIA?.introduction) {
                          // Introduction
                          doc.setFontSize(11)
                          doc.setTextColor(33, 33, 33)
                          doc.text(t('mob.report.context'), 15, y); y += 6
                          doc.setFontSize(10)
                          doc.setTextColor(60, 60, 60)
                          const introLines = doc.splitTextToSize(contenuIA.introduction, 180)
                          doc.text(introLines, 15, y)
                          y += introLines.length * 5 + 6

                          // Travaux réalisés
                          if (contenuIA.travaux_realises) {
                            doc.setFontSize(11)
                            doc.setTextColor(33, 33, 33)
                            doc.text(t('mob.report.works'), 15, y); y += 6
                            doc.setFontSize(10)
                            doc.setTextColor(60, 60, 60)
                            const trLines = doc.splitTextToSize(contenuIA.travaux_realises, 180)
                            doc.text(trLines, 15, y)
                            y += trLines.length * 5 + 6
                          }

                          // Observations
                          if (contenuIA.observations) {
                            doc.setFontSize(11)
                            doc.setTextColor(33, 33, 33)
                            doc.text(t('mob.report.observations'), 15, y); y += 6
                            doc.setFontSize(10)
                            doc.setTextColor(60, 60, 60)
                            const obsLines = doc.splitTextToSize(contenuIA.observations, 180)
                            doc.text(obsLines, 15, y)
                            y += obsLines.length * 5 + 6
                          }

                          // Conclusion
                          if (contenuIA.conclusion) {
                            doc.setFontSize(11)
                            doc.setTextColor(33, 33, 33)
                            doc.text(t('mob.report.conclusion'), 15, y); y += 6
                            doc.setFontSize(10)
                            doc.setTextColor(60, 60, 60)
                            const concLines = doc.splitTextToSize(contenuIA.conclusion, 180)
                            doc.text(concLines, 15, y)
                            y += concLines.length * 5 + 8
                          }
                        } else if (p.description) {
                          // Fallback : description manuelle (comportement d'avant)
                          doc.setFontSize(12)
                          doc.setTextColor(33, 33, 33)
                          doc.text(t('mob.report.description'), 15, y)
                          y += 8
                          doc.setFontSize(10)
                          const lines = doc.splitTextToSize(p.description, 180)
                          doc.text(lines, 15, y)
                          y += lines.length * 5 + 8
                        }

                        // Photos résumé
                        doc.setFontSize(12)
                        doc.setTextColor(33, 33, 33)
                        doc.text(t('mob.report.photos'), 15, y)
                        y += 8
                        doc.setFontSize(10)
                        doc.setTextColor(80, 80, 80)
                        doc.text(ligneRapport('photosBefore', p.beforePhotos.length), 20, y); y += 6
                        if (p.duringPhotos?.length) { doc.text(ligneRapport('photosDuring', p.duringPhotos.length), 20, y); y += 6 }
                        doc.text(ligneRapport('photosAfter', p.afterPhotos.length), 20, y); y += 10
                        // Embed photos
                        const allPhotos = [...p.beforePhotos.slice(0, 2), ...p.afterPhotos.slice(0, 2)]
                        for (const photo of allPhotos) {
                          if (y > 230) { doc.addPage(); y = 20 }
                          try {
                            doc.addImage(photo.dataUrl, 'JPEG', 15, y, 80, 60)
                            doc.setFontSize(8)
                            doc.setTextColor(120, 120, 120)
                            doc.text(`${photo.label}${t('mob.docs.separator')}${new Date(photo.timestamp).toLocaleString(dateFmtLocale)}`, 15, y + 63)
                            y += 70
                          } catch { /* image format non supporté */ }
                        }
                        // Signature
                        if (p.signature) {
                          if (y > 240) { doc.addPage(); y = 20 }
                          doc.setFontSize(12)
                          doc.setTextColor(33, 33, 33)
                          doc.text(t('mob.report.signature'), 15, y + 5)
                          doc.setFontSize(8)
                          doc.setTextColor(100, 100, 100)
                          doc.text(t('mob.report.signatureKept'), 15, y + 12)
                          y += 20
                        }
                        // Footer
                        doc.setFontSize(8)
                        doc.setTextColor(150, 150, 150)
                        doc.text(ligneRapport('generatedBy', new Date().toLocaleString(dateFmtLocale)), 15, 285)
                        doc.text(contenuIA?.source === 'groq' ? ligneRapport('automatic', new Date().toLocaleDateString(dateFmtLocale)) : t('mob.report.proof'), 15, 290)
                        doc.save(remplir(t('mob.report.file'), {
                          service: bk?.services?.name?.replace(/\s+/g, '_') || t('mob.report.fileService'),
                          date: p.completedAt ? cleDate(new Date(p.completedAt)) : t('mob.report.fileDate'),
                        }))
                      }).catch(() => toast.error(t('mob.docs.reportFailed')))
                    }}
                    className="mt-2 w-full bg-blue-50 border border-blue-200 text-blue-700 py-2 rounded-xl text-xs font-bold active:scale-95 transition"
                  >
                    {`📄 ${t('mob.docs.report')}`}
                  </button>
                  )}
                </div>
              )
            })
          })()}
        </div>

        {/* Motifs section */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-bold text-gray-700">{`🔧 ${remplir(t('mob.services.mine'), { n: services.length })}`}</div>
            <button onClick={() => setMotifModal(true)} className="bg-[#FFC107] text-gray-900 text-xs font-bold px-3 py-1.5 rounded-xl">
              {t('mob.services.add')}
            </button>
          </div>
          {services.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 text-center border border-gray-100 shadow-sm">
              <div className="text-4xl mb-2">🔧</div>
              <div className="text-sm text-gray-500">{t('mob.services.none')}</div>
              <button onClick={() => setMotifModal(true)} className="mt-3 text-[#FFC107] text-sm font-semibold">{t('proDash.motifs.creerMotif')}</button>
            </div>
          ) : (
            <div className="space-y-2">
              {services.map(s => (
                <div key={s.id} className="bg-white rounded-2xl px-4 py-3 border border-gray-100 shadow-sm flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-gray-900">{s.name}</div>
                    <div className="text-xs text-gray-500">{serviceRanges[s.id]?.durationEstimate ? `⏱️ ${serviceRanges[s.id].durationEstimate}` : ''}{serviceRanges[s.id]?.durationEstimate && serviceRanges[s.id]?.pricingUnit ? ' · ' : ''}{uniteLisible(serviceRanges[s.id]?.pricingUnit || 'forfait')}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-sm text-green-600">
                      {serviceRanges[s.id] ? `${serviceRanges[s.id].priceMin}€ - ${serviceRanges[s.id].priceMax}€` : formatPrice(s.price_ttc)}{mentionTaxe(artisan, 'ht', locale)}
                    </div>
                    <div className={`text-[10px] font-medium ${s.active ? 'text-green-500' : 'text-gray-500'}`}>
                      {t(s.active ? 'proDash.motifs.actif' : 'proDash.motifs.inactif')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {/* ── Devis Rapide ── */}
        {isModuleEnabled('devis_rapide') && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-bold text-gray-700">{`📝 ${t('mob.modules.devisRapide')}`}</div>
            <button
              onClick={() => { setDevisForm({ client: '', service: '', description: '', montantHT: '', tva: tvaProposee, validite: '30' }); setDevisGenere(null); setShowDevisModal(true) }}
              className="bg-[#FFC107] text-gray-900 text-xs font-bold px-3 py-1.5 rounded-xl"
            >
              {t('mob.quickQuote.create')}
            </button>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
            <div className="text-sm font-semibold text-amber-800 mb-1">{`📋 ${t('mob.quickQuote.promise')}`}</div>
            <div className="text-xs text-amber-700 mb-3">{t('mob.quickQuote.intro')}</div>
            <button
              onClick={() => { setDevisForm({ client: '', service: '', description: '', montantHT: '', tva: tvaProposee, validite: '30' }); setDevisGenere(null); setShowDevisModal(true) }}
              className="w-full bg-[#FFC107] text-gray-900 font-bold py-2.5 rounded-xl text-sm active:scale-95 transition"
            >
              {`📝 ${t('proDash.devis.nouveauDevis')}`}
            </button>
          </div>
        </div>
        )}

        {/* ── Export FEC comptable ── */}
        {isModuleEnabled('export_fec') && (
          <ExportComptable fiche={artisan} nombreFactures={nombreFactures} lectureFactures={lectureFactures} locale={locale} t={t} />
        )}

        {/* ── Photos Chantier (banque photos géolocalisées) ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-bold text-gray-700">{`📸 ${t('proDash.photos.title')}`}</div>
            <label className="cursor-pointer bg-[#FFC107] text-gray-900 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
              {`📷 ${t('mob.sitePhotos.take')}`}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file || !artisan) return
                  e.target.value = ''
                  // GPS obligatoire
                  try {
                    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
                      navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 })
                    })
                    const lat = pos.coords.latitude
                    const lng = pos.coords.longitude
                    const takenAt = new Date().toISOString()
                    // Demander association booking optionnelle
                    const activeBookings = bookings.filter(b => b.status === 'confirmed' || b.status === 'pending')
                    let selectedBookingId: string | null = null
                    if (activeBookings.length > 0) {
                      const choices = activeBookings.map((b, i) => `${i + 1}. ${b.services?.name || t('mob.sitePhotos.booking')}${t('mob.docs.separator')}${b.booking_date}`).join('\n')
                      const answer = prompt(remplir(t('mob.sitePhotos.link'), { liste: choices }))
                      if (answer && parseInt(answer) > 0 && parseInt(answer) <= activeBookings.length) {
                        selectedBookingId = activeBookings[parseInt(answer) - 1].id
                      }
                    }
                    // Upload
                    const formData = new FormData()
                    formData.append('file', file)
                    formData.append('artisan_id', artisan.id)
                    formData.append('lat', String(lat))
                    formData.append('lng', String(lng))
                    formData.append('taken_at', takenAt)
                    formData.append('source', 'mobile')
                    if (selectedBookingId) formData.append('booking_id', selectedBookingId)
                    const session = await supabase.auth.getSession()
                    const token = session.data.session?.access_token
                    const res = await fetch(`${API_BASE}/api/artisan-photos`, {
                      method: 'POST',
                      headers: { 'Authorization': `Bearer ${token}` },
                      body: formData,
                    })
                    if (res.ok) {
                      toast.success(t('mob.sitePhotos.saved'))
                    } else {
                      const err = await res.json()
                      // La route répond en français : ailleurs, le texte de l'écran.
                      const refus = t(res.status === 400 ? 'mob.sitePhotos.refused' : 'mob.sitePhotos.failed')
                      toast.error((locale !== 'pt' && err.error) || refus)
                    }
                  } catch (gpsErr) {
                    toast.error(t('mob.sitePhotos.gpsNeeded'))
                  }
                }}
              />
            </label>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
            <div className="text-xs text-gray-500 mb-2">
              {`📍 ${t('mob.sitePhotos.intro')}`}
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <span>{`📱 ${t('mob.sitePhotos.fromApp')}`}</span>
              <span>•</span>
              <span>{`📍 ${t('mob.sitePhotos.gpsRequired')}`}</span>
              <span>•</span>
              <span>{`🕐 ${t('mob.sitePhotos.timestamped')}`}</span>
            </div>
          </div>
        </div>

        {/* ── Compliance Wallet OCR ── */}
        {isModuleEnabled('compliance_wallet') && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="text-sm font-bold text-gray-700">🪪 {t('mob.wallet.heading')}</div>
              {expiringCount > 0 && (
                <span className="bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">{expiringCount} {t('mob.wallet.alert')}{expiringCount > 1 ? 's' : ''}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => { setOcrResult(null); setShowComplianceModal(true); ocrInputRef.current?.click() }}
                className="bg-blue-500 text-white text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1"
              >
                {`📷 ${t('mob.wallet.scan')}`}
              </button>
              <button onClick={() => { setOcrResult(null); setShowComplianceModal(true) }} className="bg-[#FFC107] text-gray-900 text-xs font-bold px-3 py-1.5 rounded-xl">
                {t('mob.wallet.add')}
              </button>
            </div>
          </div>

          {/* Compliance Health Score */}
          {complianceDocs.length > 0 && (() => {
            const requiredTypes = COMPLIANCE_TYPES.filter(ct => ct.key !== 'autre')
            const validCount = requiredTypes.filter(ct => {
              const doc = complianceDocs.find(d => d.type === ct.key)
              return doc && getComplianceStatus(doc) === 'valid'
            }).length
            const healthScore = Math.round((validCount / requiredTypes.length) * 100)
            const healthColor = healthScore >= 80 ? 'text-green-600' : healthScore >= 50 ? 'text-amber-600' : 'text-red-600'
            const healthBg = healthScore >= 80 ? 'bg-green-500' : healthScore >= 50 ? 'bg-amber-500' : 'bg-red-500'
            return (
              <div className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-sm mb-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-gray-600">{t('mob.wallet.score')}</span>
                  <span className={`text-lg font-black ${healthColor}`}>{healthScore}%</span>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-2">
                  <div className={`${healthBg} h-2 rounded-full transition-all duration-500`} style={{ width: `${healthScore}%` }} />
                </div>
                <div className="text-[10px] text-gray-500 mt-1.5">{validCount}/{requiredTypes.length} {t('mob.wallet.validCount')}</div>
              </div>
            )
          })()}

          {/* Passeport Prevention Alert Banner */}
          {!complianceDocs.find(d => d.type === 'passeport_prev') && (
            <div className="bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 rounded-2xl p-3.5 mb-3">
              <div className="flex items-start gap-2">
                <span className="text-lg">🎓</span>
                <div className="flex-1">
                  <div className="text-xs font-bold text-purple-800">{t('mob.wallet.passportTitle')}</div>
                  <div className="text-[10px] text-purple-600 mt-0.5">{t('mob.wallet.passportText')}</div>
                  <button
                    onClick={() => { setOcrResult(null); setComplianceForm(f => ({ ...f, type: 'passeport_prev' })); setShowComplianceModal(true) }}
                    className="mt-2 bg-purple-600 text-white text-[10px] font-bold px-3 py-1 rounded-lg"
                  >
                    {t('mob.wallet.passportAdd')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {complianceDocs.length === 0 ? (
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm text-center">
              <div className="text-3xl mb-2">🪪</div>
              <div className="text-sm font-semibold text-gray-700 mb-1">{t('mob.wallet.empty')}</div>
              <div className="text-xs text-gray-500 mb-3">{t('mob.wallet.emptyText')}</div>
              <div className="flex gap-2 justify-center">
                <button onClick={() => { setOcrResult(null); setShowComplianceModal(true); setTimeout(() => ocrInputRef.current?.click(), 300) }} className="bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1">
                  {`📷 ${t('mob.wallet.scanDocument')}`}
                </button>
                <button onClick={() => { setOcrResult(null); setShowComplianceModal(true) }} className="text-[#FFC107] text-xs font-bold px-4 py-2 border border-amber-200 rounded-xl">{t('mob.wallet.manual')}</button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {COMPLIANCE_TYPES.map(ct => {
                const doc = complianceDocs.find(d => d.type === ct.key)
                if (!doc) return null
                const status = getComplianceStatus(doc)
                const days = doc.dateExpiration ? Math.ceil((new Date(doc.dateExpiration).getTime() - Date.now()) / 86400000) : null
                const statusCfg = {
                  valid:    { bg: 'bg-green-50 border-green-200', text: 'text-green-700', badge: 'bg-green-100 text-green-700', label: joursRestants(days) ?? t('proDash.wallet.valide') },
                  expiring: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700', badge: 'bg-amber-100 text-amber-700', label: joursRestants(days) ?? t('mob.wallet.soon') },
                  expired:  { bg: 'bg-red-50 border-red-200',     text: 'text-red-700',   badge: 'bg-red-100 text-red-700',   label: t('mob.wallet.expired') },
                  nodoc:    { bg: 'bg-gray-50 border-gray-200',   text: 'text-gray-600',  badge: 'bg-gray-100 text-gray-600', label: t('mob.wallet.noDate') },
                }[status]
                const statusIcon = status === 'valid' ? '✅' : status === 'expiring' ? '⚠️' : status === 'expired' ? '❌' : '📄'
                return (
                  <div key={ct.key} className={`rounded-2xl p-3.5 border ${statusCfg.bg} flex items-center gap-3`}>
                    {doc.photoDataUrl ? (
                      <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 border border-gray-200">
                        <Image src={doc.photoDataUrl} alt="" width={40} height={40} className="w-full h-full object-cover" unoptimized />
                      </div>
                    ) : (
                      <span className="text-xl flex-shrink-0">{ct.icon}</span>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-gray-800 flex items-center gap-1">
                        {t(ct.labelKey, ct.label)}
                        {doc.ocrData && (
                          <span className="text-[9px] bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded-full font-bold">OCR</span>
                        )}
                      </div>
                      {doc.dateExpiration && (
                        <div className="text-xs text-gray-500 mt-0.5">
                          {`${t('mob.wallet.until')} `}{new Date(doc.dateExpiration).toLocaleDateString(dateFmtLocale)}
                        </div>
                      )}
                      {doc.verificationStatus && (
                        <div className={`text-[10px] mt-0.5 ${
                          doc.verificationStatus === 'verified' ? 'text-green-600' :
                          doc.verificationStatus === 'rejected' ? 'text-red-600' : 'text-amber-600'
                        }`}>
                          {doc.verificationStatus === 'verified' ? `✓ ${t('mob.wallet.verified')}` :
                           doc.verificationStatus === 'rejected' ? `✕ ${t('mob.wallet.rejected')}` : `⏳ ${t('mob.pending')}`}
                        </div>
                      )}
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-full flex-shrink-0 ${statusCfg.badge}`}>{statusIcon} {statusCfg.label}</span>
                    <button onClick={() => deleteComplianceDoc(doc.id)} className="text-gray-300 hover:text-red-400 text-sm flex-shrink-0">✕</button>
                  </div>
                )
              })}

              {/* Partager */}
              <button
                onClick={copyComplianceProfile}
                className={`w-full py-2.5 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                  complianceCopied ? 'bg-green-50 border-green-200 text-green-700' : 'bg-white border-gray-200 text-gray-700'
                }`}
              >
                {complianceCopied ? `✅ ${t('mob.wallet.shared')}` : `📤 ${t('mob.wallet.share')}`}
              </button>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  )
}
