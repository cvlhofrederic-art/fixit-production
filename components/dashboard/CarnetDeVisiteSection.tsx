'use client'

import { useState, useRef } from 'react'
import Image from 'next/image'
import { supabase } from '@/lib/supabase'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { getProfilePath } from '@/lib/utils'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { useLiensFrais } from '@/hooks/useLiensFrais'

function safeBlobUrl(file: File): string {
  const url = URL.createObjectURL(file)
  return url.startsWith('blob:') ? url : ''
}

type OrgRole = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

// Catégories de la vue V5 : la valeur française reste celle qui est enregistrée et comparée ;
// seul l'affichage en portugais passe par cette table.
const CATEGORIES_V5_PT: Record<string, string> = {
  'VRD / Terrassement': 'Infraestruturas / Terraplanagem',
  'Gros œuvre / Maçonnerie': 'Estrutura / Alvenaria',
  'Charpente / Couverture': 'Estruturas de madeira / Coberturas',
  'Second œuvre': 'Acabamentos',
  'Menuiserie / Serrurerie': 'Carpintaria / Serralharia',
  'Électricité CFO/CFA': 'Eletricidade / Telecomunicações',
  'Plomberie / CVC': 'Canalização / AVAC',
  'Façade / ITE': 'Fachadas / Capoto',
  'Aménagement intérieur': 'Remodelação de interiores',
  'Réhabilitation': 'Reabilitação',
  'Neuf': 'Construção nova',
  'Autre': 'Outro',
}

export default function CarnetDeVisiteSection({ artisan, orgRole }: { artisan: import('@/lib/types').Artisan; orgRole?: OrgRole }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const isPt = locale === 'pt'
  // Titre réservé au BTP en portugais (« Referências de obra », comme son menu) ; « Referências » côté artisan.
  const isBtp = orgRole === 'pro_societe'
  const libelleCategorie = (c: string) => (isPt ? (CATEGORIES_V5_PT[c] ?? c) : c)
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const storageKey = `fixit_portfolio_${artisan?.id}`
  const isSociete = orgRole === 'pro_societe' || orgRole === 'artisan'

  const PORTFOLIO_CATEGORIES = isSociete ? [
    'VRD / Terrassement',
    'Gros œuvre / Maçonnerie',
    'Charpente / Couverture',
    'Second œuvre',
    'Menuiserie / Serrurerie',
    'Électricité CFO/CFA',
    'Plomberie / CVC',
    'Façade / ITE',
    'Aménagement intérieur',
    'Réhabilitation',
    'Neuf',
    'Autre',
  ] : [
    t('proDash.carnet.plomberie'),
    t('proDash.carnet.electricite'),
    t('proDash.carnet.peinture'),
    t('proDash.carnet.maconnerie'),
    t('proDash.carnet.menuiserie'),
    t('proDash.carnet.carrelage'),
    t('proDash.carnet.chauffage'),
    t('proDash.carnet.toiture'),
    t('proDash.carnet.autre'),
  ]

  interface PortfolioPhoto {
    id: string
    url: string
    title: string
    category: string
    uploadedAt: string
    maitreOuvrage?: string
    montantHT?: string
    corps?: string
  }

  const [photos, setPhotos] = useState<PortfolioPhoto[]>(() => {
    if (typeof window === 'undefined') return []
    try { return JSON.parse(localStorage.getItem(storageKey) || '[]') } catch { return [] }
  })
  const [uploading, setUploading] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState(isSociete ? 'Gros œuvre / Maçonnerie' : t('proDash.carnet.autre'))
  const [newMaitreOuvrage, setNewMaitreOuvrage] = useState('')
  const [newMontantHT, setNewMontantHT] = useState('')
  const [newCorps, setNewCorps] = useState('')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<PortfolioPhoto | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const saveToStorage = (updated: PortfolioPhoto[]) => {
    setPhotos(updated)
    localStorage.setItem(storageKey, JSON.stringify(updated))
  }

  // Société BTP : miniatures et agrandissement par un lien frais (le lien gardé au dépôt cesse de s'afficher au bout
  // de 7 jours) ; la valeur enregistrée n'est pas réécrite. Côté artisan, rien ne change.
  const lienPhoto = useLiensFrais(orgRole === 'pro_societe', photos.map(p => p.url))

  const handleFileSelect = (file: File) => {
    setPendingFile(file)
    setNewTitle(file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '))
    setShowForm(true)
  }

  const handleUpload = async () => {
    if (!pendingFile || !artisan?.id) return
    setUploading(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const authHeaders: Record<string, string> = session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : {}
      const fd = new FormData()
      fd.append('file', pendingFile)
      fd.append('bucket', 'artisan-documents')
      fd.append('folder', `portfolio/${artisan.id}`)
      const res = await fetch('/api/upload', { method: 'POST', headers: authHeaders, body: fd })
      const data = await res.json()
      if (data.url) {
        const newPhoto: PortfolioPhoto = {
          id: Date.now().toString(),
          url: data.url,
          title: newTitle || t('proDash.carnet.realisations'),
          category: newCategory,
          uploadedAt: new Date().toISOString(),
          ...(isSociete && newMaitreOuvrage ? { maitreOuvrage: newMaitreOuvrage } : {}),
          ...(isSociete && newMontantHT ? { montantHT: newMontantHT } : {}),
          ...(isSociete && newCorps ? { corps: newCorps } : {}),
        }
        const updated = [newPhoto, ...photos]
        saveToStorage(updated)

        // Also save to profiles_artisan.portfolio_photos if possible
        try {
          await fetch('/api/upload', {
            method: 'POST',
            headers: authHeaders,
            body: (() => {
              const fd2 = new FormData()
              fd2.append('artisan_id', artisan.id)
              fd2.append('field', 'portfolio_photo')
              fd2.append('photo_url', data.url)
              fd2.append('photo_meta', JSON.stringify({ title: newTitle, category: newCategory }))
              return fd2
            })(),
          })
        } catch { /* best effort */ }
      }
      setShowForm(false)
      setPendingFile(null)
      setNewTitle('')
      setNewCategory(isSociete ? 'Gros œuvre / Maçonnerie' : t('proDash.carnet.autre'))
      setNewMaitreOuvrage('')
      setNewMontantHT('')
      setNewCorps('')
    } catch (e) {
      console.error('Portfolio upload error:', e)
    } finally {
      setUploading(false)
    }
  }

  const removePhoto = (id: string) => {
    saveToStorage(photos.filter(p => p.id !== id))
  }

  const categories = [t('proDash.carnet.toutes'), ...PORTFOLIO_CATEGORIES.filter(c => photos.some(p => p.category === c))]
  const [activeCategory, setActiveCategory] = useState(t('proDash.carnet.toutes'))
  const filtered = activeCategory === t('proDash.carnet.toutes') ? photos : photos.filter(p => p.category === activeCategory)

  // ═══════════════════════════════════════════════════════
  // V5 RENDER — pro_societe uses the v5 design system
  // ═══════════════════════════════════════════════════════
  if (isSociete) {
    return (
      <div className="v5-fade">
        {/* Page title + add button (right aligned) */}
        <div className="v5-pg-t" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1>{isPt ? (isBtp ? 'Referências de obra' : 'Referências') : <>R&eacute;f&eacute;rences chantiers</>}</h1>
            <p>{isPt ? 'Portefólio de trabalhos realizados' : <>Portfolio de r&eacute;alisations</>} {artisan?.company_name || ''}</p>
          </div>
          <button className="v5-btn v5-btn-p" onClick={() => fileInputRef.current?.click()} disabled={uploading} style={{ flexShrink: 0 }}>
            {isPt ? '+ Adicionar projeto' : '+ Ajouter un projet'}
          </button>
        </div>

        {/* Hidden file input */}
        <input
          type="file" accept="image/*" style={{ display: 'none' }} disabled={uploading}
          ref={fileInputRef}
          onChange={e => { const f = e.target.files?.[0]; if (f) handleFileSelect(f); e.target.value = '' }}
        />

        {/* Upload form modal */}
        {showForm && (
          <div className="v22-modal-overlay">
            <div className="v22-modal" style={{ maxWidth: 440 }}>
              <div className="v22-modal-head">
                <span className="fen-rapide-titre" style={{ fontWeight: 600, fontSize: 13 }}><span className="emoji-retro emoji-titre">🏗️</span> {isPt ? 'Nova obra de referência' : <>Nouveau chantier de r&eacute;f&eacute;rence</>}</span>
                <button className="v5-btn v5-btn-sm" onClick={() => { setShowForm(false); setPendingFile(null) }}>✕</button>
              </div>
              <div style={{ padding: '16px' }}>
                {pendingFile && (
                  <div className="encadre-doux" style={{ marginBottom: 12, borderRadius: 6, overflow: 'hidden', background: 'var(--tv-bg, #F5F5F5)', height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <img src={safeBlobUrl(pendingFile)} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                )}
                <div className="v5-fg">
                  <label className="v5-fl">{isPt ? 'Designação da obra' : <>Intitul&eacute; du chantier</>}</label>
                  <input type="text" value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder={isPt ? 'Ex.: Edifício de 4 pisos, estrutura (Porto)' : 'Ex : Immeuble R+3 — Gros œuvre Marseille 13e'} className="v5-fi" />
                </div>
                <div className="v5-fg">
                  <label className="v5-fl">{t('proDash.carnet.categorie')}</label>
                  <select value={newCategory} onChange={e => setNewCategory(e.target.value)} className="v5-fi">
                    {PORTFOLIO_CATEGORIES.map(c => <option key={c} value={c}>{libelleCategorie(c)}</option>)}
                  </select>
                </div>
                <div className="v5-fg">
                  <label className="v5-fl">{isPt ? 'Dono de obra' : <>Ma&icirc;tre d&apos;ouvrage</>} <span style={{ fontWeight: 400, color: 'var(--tv-text-mid, #999)' }}>{isPt ? '(opcional)' : '(optionnel)'}</span></label>
                  <input type="text" value={newMaitreOuvrage} onChange={e => setNewMaitreOuvrage(e.target.value)} placeholder={isPt ? 'Ex.: promotor imobiliário, Câmara Municipal do Porto...' : 'Ex : Promoteur Bouygues, Mairie de Marseille...'} className="v5-fi" />
                </div>
                <div className="v5-fr">
                  <div className="v5-fg">
                    <label className="v5-fl">{isPt ? 'Valor s/ IVA (€)' : 'Montant HT (€)'} <span style={{ fontWeight: 400, color: 'var(--tv-text-mid, #999)' }}>{isPt ? '(opcional)' : '(optionnel)'}</span></label>
                    <input type="number" value={newMontantHT} onChange={e => setNewMontantHT(e.target.value)} placeholder="850000" className="v5-fi" />
                  </div>
                  <div className="v5-fg">
                    <label className="v5-fl">{isPt ? 'Especialidade' : <>Corps de m&eacute;tier</>} <span style={{ fontWeight: 400, color: 'var(--tv-text-mid, #999)' }}>{isPt ? '(opcional)' : '(optionnel)'}</span></label>
                    <input type="text" value={newCorps} onChange={e => setNewCorps(e.target.value)} placeholder={isPt ? 'Alvenaria, carpintaria...' : 'Maçonnerie, Charpente...'} className="v5-fi" />
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', padding: '12px 16px', borderTop: '1px solid #E8E8E8' }}>
                <button className="v5-btn" onClick={() => { setShowForm(false); setPendingFile(null) }} disabled={uploading}>{t('proDash.carnet.annuler')}</button>
                <button className="v5-btn v5-btn-p" onClick={handleUpload} disabled={uploading || !newTitle.trim()} style={{ opacity: (uploading || !newTitle.trim()) ? 0.5 : 1 }}>
                  {isPt ? (uploading ? '⏳ A carregar...' : '✅ Adicionar esta obra') : (uploading ? '⏳ Upload...' : '✅ Ajouter ce chantier')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Photo lightbox */}
        {preview && (
          <div className="dn-sombre" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16 }} onClick={() => setPreview(null)}>
            <div style={{ position: 'relative', maxWidth: 768, width: '100%' }} onClick={e => e.stopPropagation()}>
              <Image src={lienPhoto(preview.url) ?? preview.url} alt={preview.title} width={800} height={600} style={{ width: '100%', borderRadius: 6 }} sizes="(max-width: 768px) 100vw, 768px" />
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,.6)', borderRadius: '0 0 6px 6px', padding: 12 }}>
                <div style={{ fontWeight: 600, color: '#fff', fontSize: 13 }}>{preview.title}</div>
                <div style={{ fontSize: 11, color: '#ccc' }}>
                  {libelleCategorie(preview.category)} · {new Date(preview.uploadedAt).toLocaleDateString(dateLocale)}
                  {preview.montantHT && (() => {
                    const n = Number(String(preview.montantHT).replace(/[^\d.-]/g, ''))
                    return Number.isFinite(n) && n > 0 ? <> · {n.toLocaleString(dateLocale)} {isPt ? '€ s/ IVA' : '€ HT'}</> : null
                  })()}
                  {preview.maitreOuvrage && <> · {preview.maitreOuvrage}</>}
                </div>
              </div>
              <button onClick={() => setPreview(null)} style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,.5)', color: '#fff', border: 'none', borderRadius: '50%', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: 14 }}>✕</button>
            </div>
          </div>
        )}

        {/* Category filter tabs */}
        {photos.length > 0 && (
          <div className="v5-tabs" style={{ marginBottom: '1rem' }}>
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`v5-tab-b ${activeCategory === cat ? 'active' : ''}`}
              >
                {libelleCategorie(cat)}
              </button>
            ))}
          </div>
        )}

        {/* Empty state */}
        {filtered.length === 0 && (
          <div className="etat-vide" style={{ textAlign: 'center', padding: '48px 0' }}>
            <div className="etat-vide-ic" style={{ fontSize: 40, marginBottom: 12 }}>🏗️</div>
            <div className="etat-vide-t" style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a', marginBottom: 4 }}>{isPt ? 'Nenhuma obra de referência' : <>Aucun chantier de r&eacute;f&eacute;rence</>}</div>
            <div style={{ fontSize: 12, color: '#999', marginBottom: 16 }}>{isPt ? 'Adicione as obras realizadas para reforçar a sua credibilidade' : <>Ajoutez vos chantiers r&eacute;alis&eacute;s pour renforcer votre cr&eacute;dibilit&eacute;</>}</div>
            <button className="v5-btn v5-btn-p" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              {isPt ? '🏗️ Adicionar a primeira obra' : '🏗️ Ajouter un premier chantier'}
            </button>
          </div>
        )}

        {/* Gallery grid */}
        {filtered.length > 0 && (
          <div className="v5-gal">
            {filtered.map(photo => (
              <div key={photo.id} className="v5-gal-card" style={{ cursor: 'pointer', position: 'relative' }} onClick={() => setPreview(photo)}>
                <div className="v5-gal-thumb" style={{ backgroundImage: `url(${lienPhoto(photo.url)})`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
                  {!photo.url && '🏗️'}
                </div>
                <div className="v5-gal-inf">
                  <div className="v5-gal-ttl">{photo.title}</div>
                  <div className="v5-gal-dt">
                    {new Date(photo.uploadedAt).getFullYear()} • {libelleCategorie(photo.category)}
                    {photo.montantHT && (() => {
                      const n = Number(String(photo.montantHT).replace(/[^\d.-]/g, ''))
                      return Number.isFinite(n) && n > 0 ? <> • {n.toLocaleString(dateLocale)} {isPt ? '€ s/ IVA' : '€ HT'}</> : null
                    })()}
                  </div>
                  {photo.maitreOuvrage && (
                    <div className="v5-gal-dt" style={{ color: 'var(--tv-primary, #F57C00)' }}>{photo.maitreOuvrage}</div>
                  )}
                </div>
                <button
                  onClick={e => { e.stopPropagation(); removePhoto(photo.id) }}
                  className="v5-btn v5-btn-sm v5-btn-d"
                  style={{ position: 'absolute', top: 4, right: 4, opacity: 0, transition: 'opacity .2s' }}
                  onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
                  onMouseLeave={e => (e.currentTarget.style.opacity = '0')}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Tip */}
        {photos.length > 0 && (
          <div className="v5-al info" style={{ marginTop: '1rem' }}>
            {isPt ? '💡 Estas referências ficam no seu espaço profissional: não aparecem no seu' : <>💡 Ces r&eacute;f&eacute;rences restent dans votre espace pro : elles n&apos;apparaissent pas sur votre</>} <a href={artisan ? getProfilePath({ slug: artisan.slug, id: idFicheDocuments(artisan) ?? artisan.id, legal_form: artisan.legal_form }, locale) : '#'} target="_blank" rel="noreferrer noopener" style={{ fontWeight: 600, textDecoration: 'underline', color: 'inherit' }}>{isPt ? 'perfil de empresa' : 'profil entreprise'}</a>.
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      {/* Header */}
      <div className="v22-page-header">
        <div style={{ flex: 1 }}>
          <div className="v22-page-title">
            {`📸 ${t('proDash.carnet.title')}`}
          </div>
          <div className="v22-page-sub">
            {t('proDash.carnet.subtitle')}
          </div>
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="v22-btn v22-btn-primary"
        >
          {'➕'} {t('proDash.carnet.ajouterPhoto')}
        </button>
      </div>

      {/* Hidden file input */}
      <input
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        disabled={uploading}
        ref={fileInputRef}
        onChange={e => {
          const f = e.target.files?.[0]
          if (f) handleFileSelect(f)
          e.target.value = ''
        }}
      />

      {/* Upload form modal */}
      {showForm && (
        <div className="v22-modal-overlay">
          <div className="v22-modal" style={{ maxWidth: 440 }}>
            <div className="v22-modal-head">
              <span style={{ fontWeight: 600, fontSize: 13 }}>{`📸 ${t('proDash.carnet.nouvelleRealisation')}`}</span>
              <button className="v22-btn v22-btn-sm" onClick={() => { setShowForm(false); setPendingFile(null) }}>✕</button>
            </div>
            <div style={{ padding: 16 }}>
              {pendingFile && (
                <div style={{ marginBottom: 12, borderRadius: 6, overflow: 'hidden', background: '#F5F5F5', height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <img src={safeBlobUrl(pendingFile)} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
              )}
              <div className="v22-form-group">
                <label className="v22-form-label">{t('proDash.carnet.titreRealisation')}</label>
                <input type="text" value={newTitle} onChange={e => setNewTitle(e.target.value)}
                  placeholder={t('proDash.carnet.titrePlaceholder')} className="v22-input" />
              </div>
              <div className="v22-form-group">
                <label className="v22-form-label">{t('proDash.carnet.categorie')}</label>
                <select value={newCategory} onChange={e => setNewCategory(e.target.value)} className="v22-input">
                  {PORTFOLIO_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', padding: '12px 16px', borderTop: '1px solid #E8E8E8' }}>
              <button className="v22-btn" onClick={() => { setShowForm(false); setPendingFile(null) }} disabled={uploading}>{t('proDash.carnet.annuler')}</button>
              <button className="v22-btn v22-btn-primary" onClick={handleUpload} disabled={uploading || !newTitle.trim()} style={{ opacity: (uploading || !newTitle.trim()) ? 0.5 : 1 }}>
                {uploading ? `⏳ ${t('proDash.carnet.uploadEnCours')}` : `✅ ${t('proDash.carnet.publierRealisation')}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo lightbox */}
      {preview && (
        <div
          className="dn-sombre"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16 }}
          onClick={() => setPreview(null)}
        >
          <div style={{ position: 'relative', maxWidth: 768, width: '100%' }} onClick={e => e.stopPropagation()}>
            <Image src={preview.url} alt={preview.title} width={800} height={600} style={{ width: '100%', borderRadius: 6 }} sizes="(max-width: 768px) 100vw, 768px" />
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,.6)', borderRadius: '0 0 6px 6px', padding: 12 }}>
              <div style={{ fontWeight: 600, color: '#fff', fontSize: 13 }}>{preview.title}</div>
              <div style={{ fontSize: 11, color: '#ccc' }}>{preview.category} · {new Date(preview.uploadedAt).toLocaleDateString(dateLocale)}</div>
            </div>
            <button onClick={() => setPreview(null)} style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,.5)', color: '#fff', border: 'none', borderRadius: '50%', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: 14 }}>✕</button>
          </div>
        </div>
      )}

      {/* Category filter tabs */}
      {photos.length > 0 && (
        <div className="v22-tabs" style={{ marginBottom: '1rem' }}>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`v22-tab ${activeCategory === cat ? 'active' : ''}`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Photo grid */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 0' }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📷</div>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a', marginBottom: 4 }}>
            {t('proDash.carnet.aucuneRealisation')}
          </div>
          <div style={{ fontSize: 12, color: '#999', marginBottom: 16 }}>
            {t('proDash.carnet.ajouterPhotosConvaincre')}
          </div>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="v22-btn v22-btn-primary"
          >
            {`📸 ${t('proDash.carnet.ajouterPremiereRealisation')}`}
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
          {filtered.map(photo => (
            <div key={photo.id} className="v22-card" style={{ overflow: 'hidden', padding: 0, cursor: 'pointer', position: 'relative' }} onClick={() => setPreview(photo)}>
              <div style={{ position: 'relative', height: 120 }}>
                <Image src={photo.url} alt={photo.title} fill style={{ objectFit: 'cover' }} sizes="(max-width: 768px) 50vw, 25vw" />
              </div>
              <div style={{ padding: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{photo.title}</div>
                <div style={{ fontSize: 11, color: '#999' }}>{photo.category}</div>
              </div>
              <button
                onClick={e => { e.stopPropagation(); removePhoto(photo.id) }}
                className="v22-btn v22-btn-sm"
                style={{ position: 'absolute', top: 4, right: 4, opacity: 0.7, fontSize: 10, color: '#C62828' }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {photos.length > 0 && (
        <div className="v22-alert v22-alert-blue" style={{ marginTop: '1rem' }}>
          {'💡'}{' '}
          {t('proDash.carnet.photosVisibles')}{' '}<a href={artisan ? getProfilePath({ slug: artisan.slug, id: artisan.id, legal_form: artisan.legal_form }, locale) : '#'} target="_blank" rel="noreferrer noopener" style={{ fontWeight: 600, textDecoration: 'underline', color: 'inherit' }}>{t('proDash.carnet.profilPublic')} →</a>
        </div>
      )}
    </div>
  )
}
