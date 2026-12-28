'use client'

import { useRef } from 'react'
import { safeOpen, originesSupabase } from '@/lib/security/safe-url'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { useThemeVars } from './useThemeVars'
import { useConformite } from '@/hooks/dashboard/useConformite'
import { lienPourObtenir, type DocumentDepose, type EtatDocument, type LectureDocument, type RoleConformite } from '@/lib/conformite'
import type { WalletDocConfig } from '@/lib/walletConformite'
import type { Country } from '@/lib/config/companyTypes'

// ── Bouton "Obtenir" — envoi direct selon le type de compte ──────────
function ObtainButton({ doc, legalForm, isPt }: { doc: WalletDocConfig; legalForm: string | null; isPt?: boolean }) {
  const o = doc.obtenir

  const hasLink = o.lien || o.lien_societe || o.lien_artisan || o.lien_independant || o.lien_autoentrepreneur
  if (!hasLink) return null

  const resolvedLink = lienPourObtenir(o, legalForm)
  if (!resolvedLink) return null

  return (
    <a
      href={resolvedLink}
      target="_blank"
      rel="noreferrer noopener"
      className="v22-btn v22-btn-sm"
      style={{ fontSize: 11, color: 'var(--tv-text, var(--v22-blue, #3B82F6))', border: '1px solid var(--tv-border, var(--v22-blue, #3B82F6))', background: 'transparent', textDecoration: 'none', whiteSpace: 'nowrap' }}
      title={o.note}
    >
      {isPt ? 'Obter ↗' : 'Obtenir ↗'}
    </a>
  )
}

// ── Ligne document ───────────────────────────────────────────
interface DocumentRowProps {
  docDef: WalletDocConfig
  doc: DocumentDepose | undefined
  status: EtatDocument
  isLast: boolean
  uploading: boolean
  removing: boolean
  savingExpiry: boolean
  editExpiry: boolean
  dateLocale: string
  onUploadClick: () => void
  onEditExpiry: () => void
  onSetExpiry: (date: string) => void
  onCancelExpiry: () => void
  onView: () => void
  onRemove: () => void
  fileInputRef: (el: HTMLInputElement | null) => void
  onFileChange: (f: File) => void
  t: (key: string) => string
  scanResult?: LectureDocument
  scanning?: boolean
  legalForm?: string | null
  isPt?: boolean
}

function DocumentRow({
  docDef, doc, status, isLast, uploading, removing, savingExpiry, editExpiry, dateLocale,
  onUploadClick, onEditExpiry, onSetExpiry, onCancelExpiry, onView, onRemove,
  fileInputRef, onFileChange, t, scanResult, scanning, legalForm, isPt,
}: DocumentRowProps) {
  const tv = useThemeVars(false)
  const statusTagClass = {
    missing: 'v22-tag v22-tag-gray',
    valid: 'v22-tag v22-tag-green',
    expiring: 'v22-tag v22-tag-amber',
    expired: 'v22-tag v22-tag-red',
  }[status]

  const statusLabel = {
    missing: t('proDash.wallet.manquant'),
    valid: t('proDash.wallet.valide'),
    expiring: t('proDash.wallet.expireBientot'),
    expired: t('proDash.wallet.expire'),
  }[status]

  return (
    <div style={{
      padding: '12px 14px',
      borderBottom: isLast ? 'none' : `1px solid ${tv.border}`,
    }}>
      {/* Ligne principale */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {/* Icône */}
        <span style={{ fontSize: 18, flexShrink: 0 }}>{docDef.icon || '📄'}</span>

        {/* Nom + badges */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, color: tv.text, fontSize: 13 }}>{docDef.nom}</span>
            {docDef.obligatoire && (
              <span className="wallet-etiquette oblig" style={{ fontSize: 10, fontWeight: 700, padding: '1px 5px', borderRadius: 3, background: '#FEE2E2', color: '#DC2626', letterSpacing: 0.3 }}>
                {isPt ? 'OBRIGATÓRIO' : 'OBLIGATOIRE'}
              </span>
            )}
            {!docDef.obligatoire && docDef.recommande && (
              <span className="wallet-etiquette reco" style={{ fontSize: 10, fontWeight: 700, padding: '1px 5px', borderRadius: 3, background: '#FEF3C7', color: '#D97706', letterSpacing: 0.3 }}>
                {isPt ? 'RECOMENDADO' : 'RECOMMANDÉ'}
              </span>
            )}
          </div>

          {/* Description */}
          <div style={{ fontSize: 11, color: tv.textMuted, marginTop: 2 }}>{docDef.description}</div>

          {/* Condition + validité */}
          {docDef.condition ? (
            <div style={{ fontSize: 11, color: '#D97706', marginTop: 2 }}>
              {isPt ? `⚠ ${docDef.condition}, validade: ${docDef.validite}` : <>⚠ {docDef.condition} — validité : {docDef.validite}</>}
            </div>
          ) : (
            <div style={{ fontSize: 11, color: tv.textMuted, marginTop: 2 }}>
              {isPt ? 'Validade:' : 'Validité :'} {docDef.validite}
            </div>
          )}

          {/* Date d'expiration si définie */}
          {doc?.expiryDate && (
            <div className="v22-mono" style={{ fontSize: 11, color: tv.textMuted, marginTop: 2 }}>
              {t('proDash.wallet.expireLe')} {new Date(doc.expiryDate).toLocaleDateString(dateLocale)}
            </div>
          )}

          {/* Scan en cours */}
          {scanning && (
            <div style={{ fontSize: 11, color: '#3B82F6', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>🔍</span>
              {isPt ? 'Verificação do documento em curso...' : 'Vérification du document en cours...'}
            </div>
          )}

          {/* Résultat scan anti-fraude */}
          {scanResult && !scanning && (
            <div style={{ marginTop: 4, padding: '6px 8px', borderRadius: 6, fontSize: 11, lineHeight: 1.4,
              background: scanResult.antiFraud?.suspicious ? '#FEF2F2' : '#F0FDF4',
              border: `1px solid ${scanResult.antiFraud?.suspicious ? '#FECACA' : '#BBF7D0'}`,
            }}>
              {scanResult.antiFraud?.suspicious ? (
                <>
                  <div style={{ fontWeight: 700, color: '#DC2626', marginBottom: 2 }}>{isPt ? '⚠️ Documento suspeito' : '⚠️ Document suspect'}</div>
                  {(scanResult.antiFraud.reasons ?? []).map((r: string, i: number) => (
                    <div key={i} style={{ color: '#991B1B' }}>• {r}</div>
                  ))}
                </>
              ) : (
                <>
                  <div style={{ fontWeight: 700, color: '#16A34A', marginBottom: 2 }}>{isPt ? '✅ Documento verificado' : '✅ Document vérifié'}</div>
                  {scanResult.antiFraud?.nameMatch && (
                    <div style={{ color: '#166534' }}>• {isPt ? 'Nome correspondente:' : 'Nom correspondant :'} {scanResult.antiFraud.nameOnDoc}</div>
                  )}
                  {scanResult.extractedData?.insurerName && (
                    <div style={{ color: '#166534' }}>• {isPt ? 'Seguradora:' : 'Assureur :'} {scanResult.extractedData.insurerName}</div>
                  )}
                  {scanResult.extractedData?.contractNumber && (
                    <div style={{ color: '#166534' }}>• {isPt ? 'Apólice n.º' : 'Contrat n°'} {scanResult.extractedData.contractNumber}</div>
                  )}
                  {scanResult.extractedData?.validTo && (
                    <div style={{ color: '#166534' }}>• {isPt ? 'Válido até' : 'Valide jusqu\'au'} {new Date(scanResult.extractedData.validTo).toLocaleDateString(dateLocale)}</div>
                  )}
                  {scanResult.antiFraud?.siretMatch === true && (
                    <div style={{ color: '#166534' }}>• {isPt ? 'NIF/NIPC verificado ✓' : 'SIRET vérifié ✓'}</div>
                  )}
                </>
              )}
              <div style={{ fontSize: 10, color: tv.textMuted, marginTop: 2 }}>
                {isPt
                  ? `Tipo detetado: ${scanResult.docType}, confiança: ${Math.round((scanResult.confidence ?? 0) * 100)}%`
                  : <>Type détecté : {scanResult.docType} — confiance : {Math.round((scanResult.confidence ?? 0) * 100)}%</>}
              </div>
            </div>
          )}
        </div>

        {/* Statut */}
        <span className={statusTagClass}>{statusLabel}</span>

        {/* Actions */}
        <div style={{ display: 'flex', gap: 4, flexShrink: 0, alignItems: 'center' }}>
          {doc?.url && (
            <>
              <button onClick={onView} className="v22-btn v22-btn-sm" title={isPt ? 'Ver' : 'Voir'}>👁️</button>
              <button
                onClick={onRemove}
                disabled={removing}
                className="v22-btn v22-btn-sm"
                title={isPt ? 'Eliminar' : 'Supprimer'}
                style={{ opacity: removing ? 0.5 : 1 }}
              >
                {removing ? '⏳' : '🗑️'}
              </button>
            </>
          )}

          {/* Upload */}
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            style={{ display: 'none' }}
            ref={fileInputRef}
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) onFileChange(f)
              e.target.value = ''
            }}
          />
          <button
            onClick={onUploadClick}
            disabled={uploading}
            className="v22-btn v22-btn-primary v22-btn-sm"
            style={{ opacity: uploading ? 0.5 : 1 }}
          >
            {uploading ? '⏳' : doc?.url ? '🔄' : '📎'}
          </button>

          {/* Date d'expiration */}
          {editExpiry ? (
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input
                type="date"
                className="v22-form-input"
                style={{ padding: '3px 6px', fontSize: 11, width: 130 }}
                defaultValue={doc?.expiryDate || ''}
                disabled={savingExpiry}
                onBlur={e => onSetExpiry(e.target.value)}
                autoFocus
              />
              <button onClick={onCancelExpiry} disabled={savingExpiry} className="v22-btn v22-btn-sm">✕</button>
            </div>
          ) : (
            <button
              onClick={onEditExpiry}
              disabled={savingExpiry}
              className="v22-btn v22-btn-sm"
              title={doc?.expiryDate ? t('proDash.wallet.echeance') : t('proDash.wallet.ajouterEcheance')}
              style={{ opacity: savingExpiry ? 0.5 : 1 }}
            >
              {savingExpiry ? '⏳' : '📅'}
            </button>
          )}

          {/* Bouton Obtenir */}
          <ObtainButton doc={docDef} legalForm={legalForm || null} />
        </div>
      </div>
    </div>
  )
}

// ── Composant principal ──────────────────────────────────────
/** `pays` : pays de la fiche d'une société BTP, dont il donne les documents ; absent pour l'artisan, qui suit la langue. */
export default function WalletConformiteSection({ artisan, orgRole = 'artisan', pays }: { artisan: import('@/lib/types').Artisan; orgRole?: RoleConformite; pays?: Country }) {
  const isSociete = orgRole === 'pro_societe' || orgRole === 'artisan'
  const isV5 = isSociete
  const tv = useThemeVars(isV5)
  const { t } = useTranslation()
  const locale = useLocale()
  const isPt = locale === 'pt'
  const dateLocale = isPt ? 'pt-PT' : 'fr-FR'
  const {
    docs, WALLET_DOCS, metierLabel, fallback, legalForm, getStatus, lienDocument, handleUpload, uploading, scanning, scanResults,
    setExpiry, savingExpiry, editExpiry, setEditExpiry, removeDoc, removing, sendEmail, setSendEmail, handleSendDossier,
    showUploadModal, setShowUploadModal,
  } = useConformite({ artisan, orgRole, pays })
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Compteurs
  const obligatoryDocs = WALLET_DOCS.filter(d => d.obligatoire)
  const validCount = WALLET_DOCS.filter(d => getStatus(docs[d.id]) === 'valid').length
  const expiringCount = WALLET_DOCS.filter(d => getStatus(docs[d.id]) === 'expiring').length
  const expiredCount = WALLET_DOCS.filter(d => getStatus(docs[d.id]) === 'expired').length
  const missingCount = WALLET_DOCS.filter(d => getStatus(docs[d.id]) === 'missing').length
  const actionsRequired = expiringCount + expiredCount + missingCount
  const pct = Math.round((validCount / WALLET_DOCS.length) * 100)
  const obligatoryMissing = obligatoryDocs.filter(d => getStatus(docs[d.id]) !== 'valid' && getStatus(docs[d.id]) !== 'expiring').length

  // ═══════════════════════════════════════════════════════
  // V5 RENDER — pro_societe uses the v5 design system
  // ═══════════════════════════════════════════════════════
  if (isSociete) {
    return (
      <div className="v5-fade">
        <div className="v5-pg-t">
          <h1>{isPt ? 'Conformidade regulamentar' : 'Conformité réglementaire'}</h1>
          <p>{isPt ? 'Documentos da empresa' : 'Documents entreprise'}</p>
        </div>

        {/* Score card with progress bar */}
        <div className="v5-card" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.75rem' }}>
            <div className="v5-st" style={{ margin: 0 }}>{isPt ? 'Pontuação de conformidade' : 'Score de conformité'}</div>
            <div className="v5-w-pct">{pct}%</div>
          </div>
          <div className="v5-w-prog">
            <div className="v5-w-bar-bg">
              <div className="v5-w-bar-f" style={{ width: `${pct}%`, background: validCount === WALLET_DOCS.length ? 'var(--tv-green, #4CAF50)' : undefined }} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 11 }}>
            <span><span className="v5-badge v5-badge-green">{validCount}</span> {t('proDash.wallet.valide')}</span>
            <span><span className="v5-badge v5-badge-orange">{expiringCount}</span> {t('proDash.wallet.expireBientot')}</span>
            <span><span className="v5-badge v5-badge-red">{expiredCount}</span> {t('proDash.wallet.expire')}</span>
            <span><span className="v5-badge v5-badge-gray">{missingCount}</span> {t('proDash.wallet.manquant')}</span>
          </div>
          {obligatoryMissing > 0 && (
            <div style={{ marginTop: 8, fontSize: 11, color: 'var(--tv-red, #C62828)' }}>
              {isPt
                ? `${obligatoryMissing} obrigatório${obligatoryMissing > 1 ? 's' : ''} em falta`
                : `${obligatoryMissing} obligatoire${obligatoryMissing > 1 ? 's' : ''} manquant${obligatoryMissing > 1 ? 's' : ''}`}
            </div>
          )}
        </div>

        {/* Fallback message */}
        {fallback && (
          <div className="v5-al warn" style={{ marginBottom: 12 }}>
            <span>&#x26A0;&#xFE0F;</span>
            <span>{isPt ? 'Complete o seu perfil para ver os documentos necessários para a sua profissão.' : 'Complétez votre profil pour voir les documents requis pour votre métier.'}</span>
          </div>
        )}

        {/* Document list */}
        <div className="v5-w-docs">
          {WALLET_DOCS.map((docDef) => {
            const doc = docs[docDef.id]
            const status = getStatus(doc)
            const badgeClass = {
              missing: 'v5-badge v5-badge-gray',
              valid: 'v5-badge v5-badge-green',
              expiring: 'v5-badge v5-badge-orange',
              expired: 'v5-badge v5-badge-red',
            }[status]
            const badgeLabel = {
              missing: t('proDash.wallet.manquant'),
              valid: t('proDash.wallet.valide'),
              expiring: t('proDash.wallet.expireBientot'),
              expired: t('proDash.wallet.expire'),
            }[status]
            return (
              <div key={docDef.id} className="v5-w-doc">
                <span className="v5-w-doc-i">{docDef.icon || '📄'}</span>
                <div className="v5-w-doc-inf">
                  <div className="v5-w-doc-nm">
                    {docDef.nom}
                    {docDef.obligatoire && <span className="wallet-etiquette oblig" style={{ marginLeft: 6, fontSize: 9, fontWeight: 700, color: '#C62828' }}>{isPt ? 'OBRIGATÓRIO' : 'OBLIGATOIRE'}</span>}
                  </div>
                  <div className="v5-w-doc-exp">
                    {doc?.expiryDate
                      ? `${t('proDash.wallet.expireLe')} ${new Date(doc.expiryDate).toLocaleDateString(dateLocale)}`
                      : docDef.validite ? `${isPt ? 'Validade:' : 'Validité :'} ${docDef.validite}` : docDef.description
                    }
                  </div>
                  {/* Scan result inline */}
                  {scanning[docDef.id] && (
                    <div style={{ fontSize: 11, color: 'var(--tv-text-secondary, #1565C0)', marginTop: 4 }}>
                      🔍 {isPt ? 'Verificação em curso...' : 'Vérification en cours...'}
                    </div>
                  )}
                  {scanResults[docDef.id] && !scanning[docDef.id] && (
                    <div className="conformite-verif" style={{ fontSize: 10, marginTop: 4, color: scanResults[docDef.id]?.antiFraud?.suspicious ? 'var(--tv-red, #C62828)' : 'var(--tv-green, #2E7D32)' }}>
                      {scanResults[docDef.id]?.antiFraud?.suspicious ? (isPt ? '⚠️ Documento suspeito' : '⚠️ Document suspect') : (isPt ? '✅ Documento verificado' : '✅ Document vérifié')}
                    </div>
                  )}
                </div>
                <span className={badgeClass}>{badgeLabel}</span>
                <div className="v5-w-doc-acts">
                  {doc?.url && (
                    <>
                      <button onClick={() => safeOpen(lienDocument(doc.url), { allowedOrigins: originesSupabase() })} className="v5-btn v5-btn-sm" title={isPt ? 'Ver' : 'Voir'}>👁️</button>
                      <button onClick={() => removeDoc(docDef.id)} disabled={!!removing[docDef.id]} className="v5-btn v5-btn-sm" title={isPt ? 'Eliminar' : 'Supprimer'} style={{ opacity: removing[docDef.id] ? 0.5 : 1 }}>
                        {removing[docDef.id] ? '⏳' : '🗑️'}
                      </button>
                    </>
                  )}
                  <input
                    type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" style={{ display: 'none' }}
                    ref={el => { fileInputRefs.current[docDef.id] = el }}
                    onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(docDef.id, f); e.target.value = '' }}
                  />
                  <button
                    onClick={() => fileInputRefs.current[docDef.id]?.click()}
                    disabled={!!uploading[docDef.id]}
                    className="v5-btn v5-btn-p v5-btn-sm"
                    style={{ opacity: uploading[docDef.id] ? 0.5 : 1 }}
                  >
                    {uploading[docDef.id] ? '⏳' : doc?.url ? '🔄' : '📎'}
                  </button>
                  {/* Expiry date */}
                  {editExpiry === docDef.id ? (
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <input
                        type="date" className="v5-fi" style={{ padding: '3px 6px', fontSize: 11, width: 130 }}
                        defaultValue={doc?.expiryDate || ''} disabled={!!savingExpiry[docDef.id]}
                        onBlur={e => setExpiry(docDef.id, e.target.value)} autoFocus
                      />
                      <button onClick={() => setEditExpiry(null)} disabled={!!savingExpiry[docDef.id]} className="v5-btn v5-btn-sm">✕</button>
                    </div>
                  ) : (
                    <button onClick={() => setEditExpiry(docDef.id)} disabled={!!savingExpiry[docDef.id]} className="v5-btn v5-btn-sm" title={doc?.expiryDate ? t('proDash.wallet.echeance') : t('proDash.wallet.ajouterEcheance')} style={{ opacity: savingExpiry[docDef.id] ? 0.5 : 1 }}>
                      {savingExpiry[docDef.id] ? '⏳' : '📅'}
                    </button>
                  )}
                  <ObtainButton doc={docDef} legalForm={legalForm} isPt={isPt} />
                </div>
              </div>
            )
          })}
        </div>

        {/* Send dossier */}
        <div className="v5-card" style={{ marginTop: '1.25rem' }}>
          <div className="v5-st"><span className="emoji-retro emoji-titre">📤</span> {t('proDash.wallet.envoyerDossier')}</div>
          <div style={{ fontSize: 12, color: 'var(--tv-text-mid, #999)', marginBottom: 10 }}>{t('proDash.wallet.envoyerDossierDesc')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="email" placeholder={t('proDash.wallet.emailDestinataire')}
              value={sendEmail} onChange={e => setSendEmail(e.target.value)}
              className="v5-search-in" style={{ flex: 1 }}
            />
            <button
              onClick={handleSendDossier}
              disabled={WALLET_DOCS.filter(d => docs[d.id]?.url).length === 0}
              className="v5-btn v5-btn-p"
              style={{ opacity: WALLET_DOCS.filter(d => docs[d.id]?.url).length === 0 ? 0.5 : 1, whiteSpace: 'nowrap' }}
            >
              📧 {t('proDash.wallet.envoyerLeDossier')}
            </button>
          </div>
        </div>

        {/* Upload picker modal */}
        {showUploadModal === '_pick' && (
          <div className="v5-modal-ov show" onClick={() => setShowUploadModal(null)}>
            <div className="v5-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
              <div className="v5-modal-h">
                <span style={{ fontWeight: 600, fontSize: 13 }}>+ {t('proDash.wallet.ajouter')}</span>
                <button className="v5-btn v5-btn-sm" onClick={() => setShowUploadModal(null)}>✕</button>
              </div>
              <div style={{ padding: 0 }}>
                {WALLET_DOCS.map((docDef, i) => {
                  const status = getStatus(docs[docDef.id])
                  const badgeClass = { missing: 'v5-badge v5-badge-gray', valid: 'v5-badge v5-badge-green', expiring: 'v5-badge v5-badge-orange', expired: 'v5-badge v5-badge-red' }[status]
                  const badgeLabel = { missing: t('proDash.wallet.manquant'), valid: t('proDash.wallet.valide'), expiring: t('proDash.wallet.expireBientot'), expired: t('proDash.wallet.expire') }[status]
                  return (
                    <button
                      key={docDef.id}
                      onClick={() => { setShowUploadModal(null); fileInputRefs.current[docDef.id]?.click() }}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 16px', border: 'none', borderBottom: i < WALLET_DOCS.length - 1 ? '1px solid #E8E8E8' : 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: 13, fontFamily: 'inherit' }}
                    >
                      <span style={{ fontSize: 18 }}>{docDef.icon || '📄'}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 500, color: '#1a1a1a' }}>{docDef.nom}</span>
                        {docDef.obligatoire && <span className="wallet-etiquette oblig" style={{ marginLeft: 6, fontSize: 10, color: '#C62828', fontWeight: 700 }}>{isPt ? 'OBRIGATÓRIO' : 'OBLIGATOIRE'}</span>}
                      </span>
                      <span className={badgeClass}>{badgeLabel}</span>
                    </button>
                  )
                })}
              </div>
              <div style={{ padding: '10px 16px', borderTop: '1px solid #E8E8E8', textAlign: 'right' }}>
                <button className="v5-btn" onClick={() => setShowUploadModal(null)}>
                  {isPt ? 'Cancelar' : 'Annuler'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ padding: '16px', maxWidth: '960px', margin: '0 auto' }}>
      {/* Header */}
      <div className="v22-page-header">
        <div>
          <div className="v22-page-title">
            <span className="emoji-retro emoji-titre">{isSociete ? '🏢' : '🗂️'}</span> {isSociete ? (isPt ? 'Conformidade Empresa' : 'Conformité Entreprise') : t('proDash.wallet.title')}
          </div>
          <div className="v22-page-sub">
            {metierLabel
              ? `${metierLabel} — ${actionsRequired > 0 ? `${actionsRequired} ${isPt ? (actionsRequired > 1 ? 'ações necessárias' : 'ação necessária') : `action${actionsRequired > 1 ? 's' : ''} requise${actionsRequired > 1 ? 's' : ''}`}` : t('proDash.wallet.subtitle')}`
              : actionsRequired > 0 ? `${actionsRequired} ${isPt ? 'ações necessárias' : 'actions requises'}` : t('proDash.wallet.subtitle')
            }
            {isSociete && <span style={{ marginLeft: 8, fontSize: 11, color: tv.textMuted }}>· Kbis, RC Pro, Décennale + documents métier + Statuts + Attestation fiscale</span>}
          </div>
        </div>
        <button className="v22-btn v22-btn-primary v22-btn-sm" onClick={() => setShowUploadModal('_pick')}>
          + {t('proDash.wallet.ajouter')}
        </button>
      </div>

      {/* Message fallback si métier inconnu */}
      {fallback && (
        <div className="v22-alert v22-alert-amber" style={{ marginBottom: 12 }}>
          <span>⚠️</span>
          <span style={{ fontSize: 12 }}>
            {isPt
              ? 'Complete o seu perfil para ver os documentos necessários para a sua profissão. Os 3 documentos comuns são apresentados por defeito.'
              : 'Complétez votre profil pour voir les documents requis pour votre métier. Les 3 documents communs sont affichés par défaut.'}
          </span>
        </div>
      )}

      {/* Barre de progression */}
      <div className="v22-card" style={{ marginBottom: 16 }}>
        <div className="v22-card-body">
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 22, fontWeight: 700 }}>{pct}%</span>
            <span className="v22-mono" style={{ fontSize: 11, color: tv.textMuted }}>
              {validCount}/{WALLET_DOCS.length} {isPt ? 'documentos' : 'documents'}
              {obligatoryMissing > 0 && (
                <span style={{ color: 'var(--tv-red, #DC2626)', marginLeft: 8 }}>· {isPt
                  ? `${obligatoryMissing} obrigatório${obligatoryMissing > 1 ? 's' : ''} em falta`
                  : `${obligatoryMissing} obligatoire${obligatoryMissing > 1 ? 's' : ''} manquant${obligatoryMissing > 1 ? 's' : ''}`}</span>
              )}
            </span>
          </div>
          <div className="v22-prog-bar">
            <div className="v22-prog-fill" style={{ width: `${pct}%`, background: validCount === WALLET_DOCS.length ? tv.green : undefined }} />
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 10, fontSize: 11 }}>
            <span><span className="v22-tag v22-tag-green">{validCount}</span> {t('proDash.wallet.valide')}</span>
            <span><span className="v22-tag v22-tag-amber">{expiringCount}</span> {t('proDash.wallet.expireBientot')}</span>
            <span><span className="v22-tag v22-tag-red">{expiredCount}</span> {t('proDash.wallet.expire')}</span>
            <span><span className="v22-tag v22-tag-gray">{missingCount}</span> {t('proDash.wallet.manquant')}</span>
          </div>
        </div>
      </div>

      {/* Liste documents */}
      <div className="v22-card" style={{ marginBottom: 16 }}>
        <div className="v22-card-head">
          <span className="v22-card-title">{isPt ? 'Documentos' : 'Documents'}{metierLabel ? ` — ${metierLabel}` : ''}</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="v22-card-meta">{obligatoryDocs.length} {isPt ? 'obrigatórios' : 'requis'}</span>
            {WALLET_DOCS.filter(d => !d.obligatoire && d.recommande).length > 0 && (
              <span className="v22-card-meta" style={{ color: '#D97706' }}>
                + {WALLET_DOCS.filter(d => !d.obligatoire && d.recommande).length} {isPt ? 'recomendados' : 'recommandés'}
              </span>
            )}
          </div>
        </div>
        <div className="v22-card-body" style={{ padding: 0 }}>
          {WALLET_DOCS.map((docDef, i) => (
            <DocumentRow
              key={docDef.id}
              docDef={docDef}
              doc={docs[docDef.id]}
              status={getStatus(docs[docDef.id])}
              isLast={i === WALLET_DOCS.length - 1}
              uploading={!!uploading[docDef.id]}
              removing={!!removing[docDef.id]}
              savingExpiry={!!savingExpiry[docDef.id]}
              editExpiry={editExpiry === docDef.id}
              dateLocale={dateLocale}
              onUploadClick={() => fileInputRefs.current[docDef.id]?.click()}
              onEditExpiry={() => setEditExpiry(docDef.id)}
              onSetExpiry={(date) => setExpiry(docDef.id, date)}
              onCancelExpiry={() => setEditExpiry(null)}
              onView={() => safeOpen(docs[docDef.id]?.url, { allowedOrigins: originesSupabase() })}
              onRemove={() => removeDoc(docDef.id)}
              fileInputRef={el => { fileInputRefs.current[docDef.id] = el }}
              onFileChange={(f) => handleUpload(docDef.id, f)}
              t={t}
              scanResult={scanResults[docDef.id]}
              scanning={!!scanning[docDef.id]}
              legalForm={((artisan as unknown as { legal_form?: string })?.legal_form) || null}
              isPt={isPt}
            />
          ))}
        </div>
      </div>

      {/* Envoyer le dossier */}
      <div className="v22-card">
        <div className="v22-card-head">
          <span className="v22-card-title">📤 {t('proDash.wallet.envoyerDossier')}</span>
        </div>
        <div className="v22-card-body">
          <div style={{ fontSize: 12, color: tv.textMuted, marginBottom: 10 }}>{t('proDash.wallet.envoyerDossierDesc')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="email"
              placeholder={t('proDash.wallet.emailDestinataire')}
              value={sendEmail}
              onChange={e => setSendEmail(e.target.value)}
              className="v22-form-input"
              style={{ flex: 1 }}
            />
            <button
              onClick={handleSendDossier}
              disabled={WALLET_DOCS.filter(d => docs[d.id]?.url).length === 0}
              className="v22-btn v22-btn-primary"
              style={{ opacity: WALLET_DOCS.filter(d => docs[d.id]?.url).length === 0 ? 0.5 : 1, whiteSpace: 'nowrap' }}
            >
              📧 {t('proDash.wallet.envoyerLeDossier')}
            </button>
          </div>
          {WALLET_DOCS.filter(d => docs[d.id]?.url).length === 0 && (
            <div style={{ fontSize: 11, color: tv.textMuted, marginTop: 6 }}>⚠️ {t('proDash.wallet.uploadAuMoinsUn')}</div>
          )}
        </div>
      </div>

      {/* Modal sélection document */}
      {showUploadModal === '_pick' && (
        <div className="v22-modal-overlay" onClick={() => setShowUploadModal(null)}>
          <div className="v22-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="v22-modal-head">
              <span className="v22-card-title">+ {t('proDash.wallet.ajouter')}</span>
              <button className="v22-modal-close" onClick={() => setShowUploadModal(null)}>✕</button>
            </div>
            <div className="v22-modal-body" style={{ padding: 0 }}>
              {WALLET_DOCS.map((docDef, i) => {
                const status = getStatus(docs[docDef.id])
                const statusTagClass = { missing: 'v22-tag v22-tag-gray', valid: 'v22-tag v22-tag-green', expiring: 'v22-tag v22-tag-amber', expired: 'v22-tag v22-tag-red' }[status]
                const statusLabel = { missing: t('proDash.wallet.manquant'), valid: t('proDash.wallet.valide'), expiring: t('proDash.wallet.expireBientot'), expired: t('proDash.wallet.expire') }[status]
                return (
                  <button
                    key={docDef.id}
                    onClick={() => { setShowUploadModal(null); fileInputRefs.current[docDef.id]?.click() }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, width: '100%',
                      padding: '10px 16px', border: 'none',
                      borderBottom: i < WALLET_DOCS.length - 1 ? `1px solid ${tv.border}` : 'none',
                      background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: 13,
                    }}
                  >
                    <span style={{ fontSize: 18 }}>{docDef.icon || '📄'}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontWeight: 500, color: tv.text }}>{docDef.nom}</span>
                      {docDef.obligatoire && <span style={{ marginLeft: 6, fontSize: 10, color: '#DC2626', fontWeight: 700 }}>{isPt ? 'OBRIGATÓRIO' : 'OBLIGATOIRE'}</span>}
                    </span>
                    <span className={statusTagClass}>{statusLabel}</span>
                  </button>
                )
              })}
            </div>
            <div className="v22-modal-foot">
              <button className="v22-btn" onClick={() => setShowUploadModal(null)}>
                {locale === 'pt' ? 'Cancelar' : 'Annuler'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
