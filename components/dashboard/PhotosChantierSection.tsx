'use client'

import { useState, useRef } from 'react'
import Image from 'next/image'
import { usePhotosChantier, type IssueGeste } from '@/hooks/dashboard/usePhotosChantier'
import { useRapportsDesPhotos } from '@/hooks/dashboard/useRapportsDesPhotos'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { rapportDeLaPhoto, type PhotoChantier, type RapportDesPhotos } from '@/lib/photos-chantier'
import { useThemeVars } from './useThemeVars'
import { toast } from 'sonner'

/* ========== PHOTOS CHANTIER ========== */

const MESSAGE_PHOTOS_NON_ENREGISTREES = 'Modification gardée sur cet appareil : la copie en ligne du rapport n\'a pas pu être mise à jour.'

export default function PhotosChantierSection({ artisan, bookings, orgRole }: { artisan: import('@/lib/types').Artisan; bookings: import('@/lib/types').Booking[]; orgRole?: string }) {
  // Règle n° 1 : la société a sa façon d'enregistrer et ses messages de refus ; l'artisan garde l'écran d'avant.
  const societe = orgRole === 'pro_societe'
  const tv = useThemeVars(true)
  const { t } = useTranslation()
  const locale = useLocale()
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'

  const [filter, setFilter] = useState<'all' | 'unassigned' | string>('all')
  const [assigning, setAssigning] = useState<string | null>(null) // photo_id
  const [assigningRapport, setAssigningRapport] = useState<string | null>(null) // photo_id for rapport
  const [fullscreen, setFullscreen] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { photos, chargement: loading, envoi, recharger, rattacher, supprimer, envoyer } = usePhotosChantier({
    artisan, societe, filtre: filter, surEchecDeLecture: () => { toast.error(t('proDash.photos.erreurChargementPhotos')) },
  })
  const { rapports, ranger } = useRapportsDesPhotos({ artisan, societe })
  const uploading = envoi !== null

  const linkPhotoToRapport = (photoId: string, rapportId: string | null) => {
    const enLigne = ranger(photoId, rapportId)
    if (!enLigne) return
    setAssigningRapport(null)
    void enLigne.then((reussi) => { if (!reussi) toast.error(MESSAGE_PHOTOS_NON_ENREGISTREES, { id: 'btp-ecriture-rapports' }) })
  }

  /** Un refus du serveur ne se dit qu'à la société ; une coupure du réseau se dit à tous. */
  const aSignaler = (issue: IssueGeste) => issue === 'sans réponse' || (issue !== 'fait' && societe)

  const assignPhoto = async (photoId: string, bookingId: string | null) => {
    const issue = await rattacher(photoId, bookingId)
    if (aSignaler(issue)) toast.error(t('proDash.photos.erreurAttributionPhoto'))
    if (issue === 'sans réponse') return
    setAssigning(null)
    void recharger()
  }

  const deletePhoto = async (photoId: string) => {
    if (!confirm(t('proDash.photos.supprimerPhoto'))) return
    const issue = await supprimer(photoId)
    if (aSignaler(issue)) toast.error(t('proDash.photos.erreurSuppression'))
    if (issue !== 'sans réponse') void recharger()
  }

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0 || !artisan) return
    const total = files.length
    const { issues, arret } = await envoyer(Array.from(files), (fichier, issue) => {
      if (issue === 'type') toast.error(`${fichier.name} : ${t('proDash.photos.typeNonSupporte')}`)
    })
    const successCount = issues.filter(({ issue }) => issue === 'ajoutée').length
    if (arret) {
      toast.error(t(arret === 'session' ? 'proDash.photos.sessionExpiree' : 'proDash.photos.erreurUpload'))
    } else {
      if (successCount > 0) {
        toast.success(`${successCount} ${t('proDash.photos.photosAjoutees')}`)
        void recharger()
      }
      if (successCount < total) toast.error(`${total - successCount} ${t('proDash.photos.photosEnErreur')}`)
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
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
            {photos.map((photo: PhotoChantier) => {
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
                      const linkedRapport = rapportDeLaPhoto(rapports, photo.id)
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
                            {rapports.map((r: RapportDesPhotos) => (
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
