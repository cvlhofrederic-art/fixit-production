'use client'

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import { supabase } from '@/lib/supabase'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { useThemeVars } from './useThemeVars'
import { toast } from 'sonner'
import { idFicheDocuments } from '@/lib/documents/identite-documents'

/* ========== PHOTOS CHANTIER ========== */

interface PhotoItem {
  id: string; url?: string; storage_path?: string; booking_id?: string | null; created_at?: string
  label?: string; lat?: number; lng?: number; source?: string; taken_at?: string
}
interface RapportItem { id: string; titre?: string; rapportNumber?: string; clientName?: string; interventionDate?: string; linkedPhotoIds?: string[] }

// Rapport présent en base : son identifiant est celui de la base (les identifiants locaux ne sont pas des UUID).
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MESSAGE_PHOTOS_NON_ENREGISTREES = 'Modification gardée sur cet appareil : la copie en ligne du rapport n\'a pas pu être mise à jour.'

/** BTP pro : photos liées d'un rapport en base, enregistrées par /api/btp (le serveur vérifie le propriétaire). */
async function enregistrerPhotosDuRapport(id: string, photos: string[]): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/btp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ table: 'rapports_btp', action: 'update', id, data: { photos } }),
    })
    if (res.ok) return true
    console.error(`[btp] photos du rapport refusées (${res.status})`)
  } catch (err) {
    console.error('[btp] photos du rapport : écriture en ligne impossible :', err)
  }
  return false
}

/**
 * BTP pro : chaque rapport en base dont la liste de photos change (le rapport choisi, et celui que la photo quitte) est
 * enregistré, et un échec est annoncé (constat donnees-btp-13, relecture adverse du 16/11/2026). Avant, seul le rapport
 * choisi était écrit, directement et sans lire la réponse : cet écran, qui relit la base, pouvait montrer la photo encore
 * liée à l'ancien rapport. Un rapport encore seulement sur l'appareil (identifiant local) n'est pas envoyé.
 */
async function enregistrerPhotosLiees(avant: RapportItem[], apres: RapportItem[]): Promise<void> {
  const photosAvant = new Map(avant.map(r => [r.id, JSON.stringify(r.linkedPhotoIds || [])]))
  const modifies = apres.filter(r => FORMAT_UUID.test(r.id) && photosAvant.get(r.id) !== JSON.stringify(r.linkedPhotoIds || []))
  const resultats = await Promise.all(modifies.map(r => enregistrerPhotosDuRapport(r.id, r.linkedPhotoIds || [])))
  if (resultats.includes(false)) toast.error(MESSAGE_PHOTOS_NON_ENREGISTREES, { id: 'btp-ecriture-rapports' })
}

export default function PhotosChantierSection({ artisan, bookings, orgRole }: { artisan: import('@/lib/types').Artisan; bookings: import('@/lib/types').Booking[]; orgRole?: string }) {
  // BTP pro : la liaison d'une photo à un rapport s'enregistre par /api/btp (enregistrerPhotosLiees). L'artisan garde
  // l'écriture d'avant.
  const enregistrementBTP = orgRole === 'pro_societe'
  const tv = useThemeVars(true)
  const { t } = useTranslation()
  const locale = useLocale()
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'

  const [photos, setPhotos] = useState<PhotoItem[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'unassigned' | string>('all')
  const [assigning, setAssigning] = useState<string | null>(null) // photo_id
  const [assigningRapport, setAssigningRapport] = useState<string | null>(null) // photo_id for rapport
  const [fullscreen, setFullscreen] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Load rapports: localStorage immediately, then merge with Supabase (Supabase wins)
  const [rapports, setRapports] = useState<RapportItem[]>([])
  useEffect(() => {
    if (typeof window === 'undefined' || !artisan?.id) return
    const lsKey = `fixit_rapports_${artisan.id}`
    // Seed from localStorage immediately
    try {
      const r = JSON.parse(localStorage.getItem(lsKey) || '[]')
      setRapports(r)
    } catch { setRapports([]) }
    // Fetch from Supabase and merge
    ;(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) return
        const res = await fetch('/api/btp?table=rapports', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (!res.ok) return
        const json = await res.json()
        const fromSupabase: RapportItem[] = (json.rapports || []).map((r: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          const contenu = typeof r.contenu === 'object' && r.contenu !== null ? r.contenu : {}
          return {
            id: r.id,
            titre: r.titre || contenu.titre || '',
            rapportNumber: r.titre || contenu.rapportNumber || '',
            clientName: contenu.clientName || '',
            interventionDate: r.date || contenu.interventionDate || '',
            linkedPhotoIds: Array.isArray(r.photos) ? r.photos : [],
          } as RapportItem
        })
        if (fromSupabase.length > 0) {
          setRapports(prev => {
            const sbIds = new Set(fromSupabase.map(r => r.id))
            const localOnly = prev.filter(r => !sbIds.has(r.id))
            return [...fromSupabase, ...localOnly]
          })
        }
      } catch { /* network error — localStorage data already shown */ }
    })()
  }, [artisan?.id])

  // Link photo to rapport — localStorage + fire-and-forget Supabase
  const linkPhotoToRapport = (photoId: string, rapportId: string | null) => {
    if (!artisan?.id) return
    try {
      const storageKey = `fixit_rapports_${artisan.id}`
      const allRapports = JSON.parse(localStorage.getItem(storageKey) || '[]')
      const updated = allRapports.map((r: RapportItem) => {
        const linkedPhotos = r.linkedPhotoIds || []
        if (rapportId === r.id) {
          if (!linkedPhotos.includes(photoId)) {
            return { ...r, linkedPhotoIds: [...linkedPhotos, photoId] }
          }
        } else {
          return { ...r, linkedPhotoIds: linkedPhotos.filter((id: string) => id !== photoId) }
        }
        return r
      })
      localStorage.setItem(storageKey, JSON.stringify(updated))
      setRapports(updated)
      setAssigningRapport(null)
      if (enregistrementBTP) {
        void enregistrerPhotosLiees(allRapports, updated)
        return
      }
      // Fire-and-forget Supabase update for the affected rapport (artisan)
      if (rapportId && !rapportId.startsWith('rap_')) {
        const target = updated.find((r: RapportItem) => r.id === rapportId)
        if (target) {
          supabase.from('rapports_btp')
            .update({ photos: target.linkedPhotoIds || [] })
            .eq('id', rapportId)
            .then(() => {})
        }
      }
    } catch (e) {
      console.error('Error linking photo to rapport:', e)
    }
  }

  // Get which rapport a photo is linked to
  const getPhotoRapport = (photoId: string) => {
    return rapports.find((r: RapportItem) => (r.linkedPhotoIds || []).includes(photoId))
  }

  const loadPhotos = async () => {
    if (!artisan) return
    setLoading(true)
    try {
      const session = await supabase.auth.getSession()
      const token = session.data.session?.access_token
      // Compte invité dans une société : les photos sont rangées sous la fiche de la société, pas sous son compte.
      let url = `/api/artisan-photos?artisan_id=${idFicheDocuments(artisan)}`
      if (filter === 'unassigned') url += '&unassigned=true'
      else if (filter !== 'all') url += `&booking_id=${filter}`
      const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } })
      // BTP : une lecture refusée (compte en lecture seule, fiche de la société illisible) n'est pas « aucune photo ».
      // Règle n° 1 : l'artisan garde l'écran d'avant.
      if (!res.ok && enregistrementBTP) { toast.error(t('proDash.photos.erreurChargementPhotos')); return }
      const json = await res.json()
      if (json.data) setPhotos(json.data)
    } catch (e) { console.error('Error loading photos:', e); toast.error(t('proDash.photos.erreurChargementPhotos')) }
    finally { setLoading(false) }
  }

  useEffect(() => { loadPhotos() }, [artisan, filter])

  const assignPhoto = async (photoId: string, bookingId: string | null) => {
    try {
      const session = await supabase.auth.getSession()
      const token = session.data.session?.access_token
      const res = await fetch('/api/artisan-photos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ photo_id: photoId, booking_id: bookingId }),
      })
      // BTP : un refus (compte en lecture seule, fiche de la société illisible) n'est pas une réussite : la liste relue
      // ne changeait pas, sans aucun message. L'artisan garde l'écran d'avant (règle n° 1).
      if (!res.ok && enregistrementBTP) toast.error(t('proDash.photos.erreurAttributionPhoto'))
      setAssigning(null)
      loadPhotos()
    } catch (e) { console.error('Error assigning photo:', e); toast.error(t('proDash.photos.erreurAttributionPhoto')) }
  }

  const deletePhoto = async (photoId: string) => {
    if (!confirm(t('proDash.photos.supprimerPhoto'))) return
    try {
      const session = await supabase.auth.getSession()
      const token = session.data.session?.access_token
      const res = await fetch(`/api/artisan-photos?id=${photoId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      })
      if (!res.ok && enregistrementBTP) toast.error(t('proDash.photos.erreurSuppression'))
      loadPhotos()
    } catch (e) { console.error('Error deleting photo:', e); toast.error(t('proDash.photos.erreurSuppression')) }
  }

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0 || !artisan) return
    setUploading(true)
    try {
      const session = await supabase.auth.getSession()
      const token = session.data.session?.access_token
      if (!token) { toast.error(t('proDash.photos.sessionExpiree')); setUploading(false); return }
      let successCount = 0
      for (const file of Array.from(files)) {
        // Validation MIME côté client
        if (!file.type.startsWith('image/')) { toast.error(`${file.name} : ${t('proDash.photos.typeNonSupporte')}`); continue }
        const formData = new FormData()
        formData.append('file', file)
        formData.append('artisan_id', idFicheDocuments(artisan) ?? artisan.id)
        formData.append('source', 'desktop')
        formData.append('taken_at', new Date().toISOString())
        const res = await fetch('/api/artisan-photos', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData,
        })
        if (res.ok) successCount++
      }
      if (successCount > 0) {
        toast.success(`${successCount} ${t('proDash.photos.photosAjoutees')}`)
        loadPhotos()
      }
      if (successCount < files.length) {
        toast.error(`${files.length - successCount} ${t('proDash.photos.photosEnErreur')}`)
      }
    } catch (e) {
      console.error('Upload error:', e)
      toast.error(t('proDash.photos.erreurUpload'))
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const activeBookings = bookings.filter(b => b.status === 'confirmed' || b.status === 'pending' || b.status === 'completed')

  return (
    <div className="photos-chantier">
      {/* Page header */}
      <div className="v5-pg-t" style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
        <div style={{ flex: 1 }}>
          <h1><span className="emoji-retro emoji-titre">{'📸'}</span> {t('proDash.photos.title')}</h1>
          <p>{photos.length} photos · {activeBookings.length} {t('proDash.photos.chantier')}</p>
        </div>
        <button className="v5-btn v5-btn-p" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
          {uploading ? '...' : '+'} {t('proDash.photos.ajouterPhotos') || 'Ajouter photos'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: 'none' }}
          onChange={e => handleUploadPhotos(e.target.files)}
        />
      </div>

      {/* Fullscreen lightbox */}
      {fullscreen && (
        <div
          className="dn-sombre"
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)',
            zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16
          }}
          onClick={() => setFullscreen(null)}
        >
          <Image src={fullscreen} alt="Photo" width={1200} height={800} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 4 }} sizes="100vw" />
          <button
            onClick={() => setFullscreen(null)}
            style={{
              position: 'absolute', top: 16, right: 16, color: '#fff', fontSize: 20,
              background: 'rgba(0,0,0,0.5)', borderRadius: '50%', width: 36, height: 36,
              display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer'
            }}
          aria-label={t('proDash.photos.fermerPhoto')}>✕</button>
        </div>
      )}

      <div>
        {/* Filter buttons */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
          <button
            onClick={() => setFilter('all')}
            className={`v5-btn v5-btn-sm ${filter === 'all' ? 'v5-btn-p' : ''}`}
          >
            {t('proDash.photos.toutes')}
          </button>
          <button
            onClick={() => setFilter('unassigned')}
            className={`v5-btn v5-btn-sm ${filter === 'unassigned' ? 'v5-btn-p' : ''}`}
          >
            {'📌'} {t('proDash.photos.nonAssociees')}
          </button>
          {activeBookings.slice(0, 5).map(b => (
            <button
              key={b.id}
              onClick={() => setFilter(b.id)}
              className={`v5-btn v5-btn-sm ${filter === b.id ? 'v5-btn-p' : ''}`}
            >
              {b.services?.name || 'RDV'} — {b.booking_date}
            </button>
          ))}
        </div>

        {/* Info alert */}
        <div className="v5-al warn" style={{ marginBottom: 16 }}>
          <span className="emoji-retro emoji-titre"><span style={{ fontSize: 14 }}>{'ℹ️'}</span></span>
          <div className="aide-texte" style={{ fontSize: 11 }}>
            <strong style={{ display: 'block', marginBottom: 4 }}>{t('proDash.photos.commentCaMarche')}</strong>
            <span>1. {t('proDash.photos.etape1')}</span><br/>
            <span>2. {t('proDash.photos.etape2')}</span><br/>
            <span>3. {t('proDash.photos.etape3')}</span><br/>
            <span>4. {t('proDash.photos.etape4')}</span>
          </div>
        </div>

        {/* Photos grid */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px 0', color: tv.textMuted, fontSize: 12 }}>
            {t('proDash.photos.chargement')}
          </div>
        ) : photos.length === 0 ? (
          <div className="etat-vide" style={{ textAlign: 'center', padding: '48px 24px' }}>
            <div className="etat-vide-ic" style={{ fontSize: 44, marginBottom: 12, opacity: 0.4 }}>{'📸'}</div>
            <div className="etat-vide-t" style={{ fontWeight: 600, fontSize: 15, marginBottom: 6, color: 'var(--v5-text-primary, #1a1a1a)' }}>{t('proDash.photos.aucunePhoto')}</div>
            <div style={{ color: '#999', fontSize: 12, marginBottom: 20 }}>{t('proDash.photos.prendrePhotos')}</div>
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            gap: 12
          }}>
            {photos.map((photo: PhotoItem) => {
              const booking = bookings.find(b => b.id === photo.booking_id)
              return (
                <div key={photo.id} className="v5-card" style={{ overflow: 'hidden', padding: 0 }}>
                  {/* Thumbnail */}
                  <div style={{ position: 'relative' }}>
                    <img
                      src={photo.url}
                      alt={photo.label || t('proDash.photos.title')}
                      style={{ width: '100%', height: 120, objectFit: 'cover', cursor: 'pointer', display: 'block' }}
                      onClick={() => setFullscreen(photo.url ?? null)}
                    />
                    {/* GPS badge */}
                    {photo.lat && photo.lng && (
                      <span className={"v5-gal-dt pastille-ronde pastille-bloc"} style={{
                        position: 'absolute', top: 6, left: 6,
                        background: 'rgba(0,0,0,0.6)', color: '#fff',
                        padding: '2px 6px', borderRadius: 3, fontSize: 10
                      }}>
                        {'📍'} {photo.lat.toFixed(4)}, {photo.lng.toFixed(4)}
                      </span>
                    )}
                    {/* Source badge */}
                    <span className={"v5-badge v5-badge-green pastille-bloc"} style={{
                      position: 'absolute', top: 6, right: 6, fontSize: 10
                    }}>
                      {'📱'} {photo.source || 'mobile'}
                    </span>
                  </div>

                  {/* Meta section */}
                  <div style={{ padding: 10 }}>
                    {/* Timestamp */}
                    <div className={"v5-gal-dt"} style={{ marginBottom: 6 }}>
                      {'🕐'} {photo.taken_at ? new Date(photo.taken_at).toLocaleDateString(dateLocale) : ''} {t('proDash.common.a')} {photo.taken_at ? new Date(photo.taken_at).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' }) : ''}
                    </div>

                    {/* Booking association tag */}
                    {booking ? (
                      <div className={"v5-badge v5-badge-green pastille-bloc"} style={{ display: 'block', marginBottom: 4, fontSize: 10 }}>
                        <span className="emoji-retro emoji-titre">{'🔗'} </span>{booking.services?.name || 'RDV'} — {booking.booking_date}
                      </div>
                    ) : (
                      <div className={"v5-badge v5-badge-yellow pastille-bloc"} style={{ display: 'block', marginBottom: 4, fontSize: 10 }}>
                        <span className="emoji-retro emoji-titre">{'📌'} </span>{t('proDash.photos.nonAssociee')}
                      </div>
                    )}

                    {/* Rapport association tag */}
                    {(() => {
                      const linkedRapport = getPhotoRapport(photo.id)
                      return linkedRapport ? (
                        <div className={"v5-badge v5-badge-green pastille-bloc"} style={{ display: 'block', marginBottom: 8, fontSize: 10 }}>
                          <span className="emoji-retro emoji-titre">{'📋'} </span>{linkedRapport.rapportNumber} — {linkedRapport.clientName || t('proDash.photos.rapport')}
                        </div>
                      ) : (
                        <div className={"v5-badge v5-badge-gray pastille-bloc"} style={{ display: 'block', marginBottom: 8, fontSize: 10, fontStyle: 'italic' }}>
                          <span className="emoji-retro emoji-titre">{'📋'} </span>{t('proDash.photos.aucunRapportLie')}
                        </div>
                      )
                    })()}

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {assigning === photo.id ? (
                        <div style={{ width: '100%' }}>
                          <p style={{ fontSize: 10, color: tv.textMuted, fontWeight: 600, marginBottom: 4 }}>
                            {'🔗'} {t('proDash.photos.associerChantier')}
                          </p>
                          <select
                            className={"v5-fi"}
                            style={{ width: '100%', fontSize: 11, marginBottom: 4 }}
                            defaultValue=""
                            onChange={e => assignPhoto(photo.id, e.target.value || null)}
                          >
                            <option value="">{t('proDash.photos.aucunDissocier')}</option>
                            {activeBookings.map(b => (
                              <option key={b.id} value={b.id}>{b.services?.name || 'RDV'} — {b.booking_date}</option>
                            ))}
                          </select>
                          <button onClick={() => setAssigning(null)} className={"v5-btn v5-btn-sm"} style={{ fontSize: 10 }}>
                            {t('proDash.clients.annuler')}
                          </button>
                        </div>
                      ) : assigningRapport === photo.id ? (
                        <div style={{ width: '100%' }}>
                          <p style={{ fontSize: 10, color: tv.textMuted, fontWeight: 600, marginBottom: 4 }}>
                            {'📋'} {t('proDash.photos.associerRapport')}
                          </p>
                          <select
                            className={"v5-fi"}
                            style={{ width: '100%', fontSize: 11, marginBottom: 4 }}
                            defaultValue=""
                            onChange={e => linkPhotoToRapport(photo.id, e.target.value || null)}
                          >
                            <option value="">{t('proDash.photos.aucunDissocier')}</option>
                            {rapports.map((r: RapportItem) => (
                              <option key={r.id} value={r.id}>
                                {locale === 'pt'
                                  ? `${r.rapportNumber} · ${r.clientName || 'Cliente'} · ${r.interventionDate || 's/ data'}`
                                  : `${r.rapportNumber} — ${r.clientName || 'Client'} — ${r.interventionDate || 'N/D'}`}
                              </option>
                            ))}
                          </select>
                          {rapports.length === 0 && (
                            <p style={{ fontSize: 10, color: tv.textMuted, fontStyle: 'italic', marginBottom: 4 }}>
                              {t('proDash.photos.aucunRapportCree')}
                            </p>
                          )}
                          <button onClick={() => setAssigningRapport(null)} className={"v5-btn v5-btn-sm"} style={{ fontSize: 10 }}>
                            {t('proDash.clients.annuler')}
                          </button>
                        </div>
                      ) : (
                        <>
                          <button onClick={() => setAssigning(photo.id)} className={"v5-btn v5-btn-sm"} style={{ flex: 1, fontSize: 10 }}>
                            {'🔗'} {t('proDash.photos.chantier')}
                          </button>
                          <button onClick={() => setAssigningRapport(photo.id)} className={"v5-btn v5-btn-sm"} style={{ flex: 1, fontSize: 10 }}>
                            {'📋'} {t('proDash.photos.rapport')}
                          </button>
                          <button onClick={() => deletePhoto(photo.id)} className={"v5-btn v5-btn-sm"} style={{ fontSize: 10, color: tv.red }} aria-label={t('proDash.photos.supprimerLaPhoto')}>
                            {'🗑️'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
