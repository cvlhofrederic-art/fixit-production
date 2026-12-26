'use client'

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { toast } from 'sonner'
import Image from 'next/image'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { supabase } from '@/lib/supabase'
import { redimensionnerImage } from '@/lib/images/redimensionner-image'
import { SITE_URL } from '@/lib/constants'
import type { Artisan } from '@/lib/types'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { fichePortugaise } from '@/lib/numerotation-prefixes'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import { getProfilePath } from '@/lib/utils'
import { useThemeVars } from './useThemeVars'
import { TEXTES_LEGAUX } from './reglages-textes-legaux'
import ConditionsInterventionCard from './ConditionsInterventionCard'
import CarteDesign from './CarteDesign'
import { searchDepartements, searchCommunes, PHASE_TEST_REGIONS_FR, type FRDepartement, type FRCommune } from '@/lib/geo/fr-geo-data'
import { searchDistritosPT, searchCommunesPT, PT_REGIOES, type PTDistrito, type PTCommune } from '@/lib/geo/pt-geo-data'
import LienSuppressionCompte from '@/components/common/LienSuppressionCompte'

interface SettingsSectionProps {
  artisan: Artisan
  initials: string
  orgRole?: string
  /** Pays de la fiche d'une société BTP : zones d'intervention et informations légales. Absent pour l'artisan, qui suit la langue. */
  pays?: Country
  settingsForm: {
    company_name: string; email: string; phone: string; bio: string;
    auto_block_duration_minutes: number; auto_reply_message: string; zone_radius_km: number;
    rcs_number: string; ape_code: string; share_capital: string; tva_intra: string;
    insurance_name: string; insurance_number: string; insurance_coverage: string; insurance_type: string; insurance_expiry: string;
    mediator_name: string; mediator_url: string;
  }
  setSettingsForm: (v: { company_name: string; email: string; phone: string; bio: string; auto_block_duration_minutes: number; auto_reply_message: string; zone_radius_km: number; rcs_number: string; ape_code: string; share_capital: string; tva_intra: string; insurance_name: string; insurance_number: string; insurance_coverage: string; insurance_type: string; insurance_expiry: string; mediator_name: string; mediator_url: string }) => void
  savingSettings: boolean
  saveSettings: () => void
  autoAccept: boolean
  toggleAutoAccept: () => void
  /**
   * Faux pour un compte invité qui n'a pas le droit de modifier la fiche de sa société (peutModifierFicheDeMonProfil,
   * lib/permissions.ts) : Mon profil en lecture seule. Champs grisés, ni bouton d'enregistrement ni envoi de photo ou
   * de logo, ni l'interrupteur « Validation automatique des RDV » et ses options ; son mot de passe, son design et le
   * lien de réservation restent à lui. Absent : modifiable, comme avant.
   */
  ficheModifiable?: boolean
  /**
   * Vrai quand le serveur n'a envoyé que l'en-tête de la fiche de la société (estFicheEnTeteSeulement : salarié sans
   * droit sur les documents ni sur la fiche), décidé par la page à la lecture : ce qui n'a pas été transmis n'est pas
   * affiché, et la page reste en lecture seule. Absent : faux.
   */
  ficheEnTeteSeulement?: boolean
  /** Ce compte peut choisir le design final (designFinalPermis, lib/design-pro/preference.ts), décidé par la page. Absent : faux. */
  designFinalPermis?: boolean
  profilePhotoPreview: string
  setProfilePhotoPreview: (v: string) => void
  profilePhotoFile: File | null
  setProfilePhotoFile: (v: File | null) => void
  profilePhotoUploading: boolean
  uploadDocument: (file: File, folder: 'profiles' | 'kbis' | 'insurance' | 'logos', field: 'profile_photo_url' | 'kbis_url' | 'insurance_url' | 'logo_url', setUploading: (v: boolean) => void) => Promise<void>
  setProfilePhotoUploading: (v: boolean) => void
  uploadMsg: { text: string; type: 'success' | 'error' } | null
  setUploadMsg: (v: { text: string; type: 'success' | 'error' } | null) => void
}

// ── Payment Info Card ─────────────────────────────────────────────────────

interface PaymentMode {
  type: 'virement' | 'stripe' | 'cheque' | 'especes' | 'autre'
  iban?: string
  bic?: string
  titulaire?: string
  lien?: string
  ordre?: string
  description?: string
  actif: boolean
}

const DEFAULT_MODES: PaymentMode[] = [
  { type: 'virement', iban: '', bic: '', titulaire: '', actif: false },
  { type: 'stripe', lien: '', actif: false },
  { type: 'cheque', ordre: '', actif: false },
  { type: 'especes', actif: false },
  { type: 'autre', description: '', actif: false },
]

const MODE_LABELS_FR: Record<string, string> = {
  virement: 'Virement bancaire',
  stripe: 'Paiement en ligne Stripe',
  cheque: 'Chèque',
  especes: 'Espèces',
  autre: 'Autre',
}
const MODE_LABELS_PT: Record<string, string> = {
  virement: 'Transferência bancária',
  stripe: 'Pagamento online Stripe',
  cheque: 'Cheque',
  especes: 'Numerário',
  autre: 'Outro',
}

function formatIban(raw: string): string {
  return raw.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim()
}

function isValidIban(iban: string): boolean {
  const clean = iban.replace(/\s/g, '')
  return /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(clean)
}

function libelleBoutonPaiement(isPt: boolean, enregistrement: boolean, enregistre: boolean): string {
  if (enregistrement) return isPt ? '⏳ A guardar...' : '⏳ Enregistrement...'
  if (enregistre) return isPt ? '✅ Guardado' : '✅ Enregistré'
  return isPt ? '💾 Guardar' : '💾 Enregistrer'
}

/**
 * `lectureSeule` : compte invité sans droit sur la fiche de sa société (voir `ficheModifiable`). Modes affichés sans
 * pouvoir les changer ; et quand le serveur refuse même de les lire (salarié de terrain : il n'imprime ni devis ni
 * facture, l'IBAN ne lui est pas lu), pas de carte, plutôt que des modes par défaut qui ne sont pas ceux de la société.
 */
function PaymentInfoCard({ artisanId, isV5, lectureSeule = false }: { artisanId: string; isV5: boolean; lectureSeule?: boolean }) {
  const tv = useThemeVars(isV5)
  const locale = useLocale()
  const isPt = locale === 'pt'
  const MODE_LABELS = isPt ? MODE_LABELS_PT : MODE_LABELS_FR
  const [modes, setModes] = useState<PaymentMode[]>(DEFAULT_MODES)
  const [mentionDevis, setMentionDevis] = useState(true)
  const [mentionFacture, setMentionFacture] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(true)
  const [illisible, setIllisible] = useState(false)

  useEffect(() => {
    if (!artisanId) return
    let cancelled = false
    ;(async () => {
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token
        // Sans session, rien n'a été lu : en lecture seule, pas de modes par défaut présentés comme ceux de la société.
        if (!token) {
          if (!cancelled) setIllisible(true)
          setLoading(false)
          return
        }
        const res = await fetch('/api/artisan-payment-info', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (cancelled) return
        if (data.paiement_modes) setModes(data.paiement_modes)
        setMentionDevis(data.paiement_mention_devis ?? true)
        setMentionFacture(data.paiement_mention_facture ?? true)
      } catch (e) {
        console.warn('Payment info load failed:', e)
        if (!cancelled) setIllisible(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [artisanId])

  const updateMode = (idx: number, patch: Partial<PaymentMode>) => {
    const updated = [...modes]
    updated[idx] = { ...updated[idx], ...patch }
    setModes(updated)
    setSaved(false)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      if (!token) {
        toast.error(isPt ? 'Sessão expirada' : 'Session expirée')
        setSaving(false); return
      }
      const res = await fetch('/api/artisan-payment-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ paiement_modes: modes, paiement_mention_devis: mentionDevis, paiement_mention_facture: mentionFacture }),
      })
      if (res.ok) {
        setSaved(true)
        toast.success(isPt ? 'Informações de pagamento guardadas' : 'Informations de paiement enregistrées')
      } else {
        const errBody = await res.json().catch(() => ({}))
        toast.error(`${isPt ? 'Erro' : 'Erreur'}: ${messageRefusDocuments({ message: errBody.error || res.statusText, code: errBody.code }, isPt)}`)
      }
    } catch (e) {
      console.error('Payment info save failed:', e)
      toast.error(isPt ? 'Erro ao guardar as informações de pagamento' : 'Erreur lors de la sauvegarde des informations de paiement')
    }
    setSaving(false)
  }

  const activeModes = modes.filter(m => m.actif)

  if (loading) return <div className={isV5 ? 'v5-card' : 'v22-card'}><div className={isV5 ? '' : 'v22-card-body'} style={{ textAlign: 'center', padding: 20, color: tv.textMuted }}>{isPt ? 'A carregar...' : 'Chargement...'}</div></div>
  if (lectureSeule && illisible) return null
  // Rien n'a été lu (refus, panne, pas de session) : les modes par défaut ne sont pas les siens, et « Enregistrer » les
  // écrivait à la place des siens, IBAN compris. La carte le dit, sans formulaire.
  if (illisible) return (
    <div className={isV5 ? 'v5-card' : 'v22-card'}>
      <div className={isV5 ? '' : 'v22-card-head'}>
        <div className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Informações de pagamento' : 'Informations de paiement'}</div>
      </div>
      <div className={isV5 ? '' : 'v22-card-body'} style={{ fontSize: 12, color: tv.textMuted }}>
        {isPt
          ? 'Não foi possível ler as suas informações de pagamento. Recarregue a página para as ver e alterar.'
          : 'Vos informations de paiement n’ont pas pu être lues. Rechargez la page pour les afficher et les modifier.'}
      </div>
    </div>
  )

  return (
    <div className={isV5 ? 'v5-card' : 'v22-card'}>
      <div className={isV5 ? '' : 'v22-card-head'}>
        <div className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Informações de pagamento' : 'Informations de paiement'}</div>
      </div>
      <div className={isV5 ? '' : 'v22-card-body'} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginBottom: '.25rem' }}>
          {isPt ? 'Estas informações aparecerão nos seus orçamentos e faturas enviados aos clientes.' : 'Ces modes apparaîtront sur vos devis et factures.'}
        </div>

        {modes.map((mode, idx) => (
          <div key={mode.type}>
            <label className="set-pay-item">
              <input type="checkbox" checked={mode.actif} disabled={lectureSeule} onChange={(e) => updateMode(idx, { actif: e.target.checked })} />
              <span className="set-pay-label">{MODE_LABELS[mode.type]}</span>
            </label>

            {mode.actif && mode.type === 'virement' && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <label style={{ fontSize: 12, width: 60 }}>IBAN</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mode.iban || ''} readOnly={lectureSeule} onChange={(e) => updateMode(idx, { iban: e.target.value.toUpperCase() })} placeholder={isPt ? 'PT50 XXXX XXXX XXXX' : 'FR76 XXXX XXXX XXXX'} style={{ flex: 1, fontSize: 12 }} />
                  {mode.iban && mode.iban.replace(/\s/g, '').length > 4 && (
                    <span style={{ fontSize: 14 }}>{isValidIban(mode.iban) ? '✅' : '⚠️'}</span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <label style={{ fontSize: 12, width: 60 }}>BIC</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mode.bic || ''} readOnly={lectureSeule} onChange={(e) => updateMode(idx, { bic: e.target.value.toUpperCase() })} placeholder={isPt ? 'XXXXPTPL' : 'BNPAFRPP'} style={{ flex: 1, fontSize: 12 }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <label style={{ fontSize: 12, width: 60 }}>{isPt ? 'Titular' : 'Titulaire'}</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mode.titulaire || ''} readOnly={lectureSeule} onChange={(e) => updateMode(idx, { titulaire: e.target.value })} placeholder={isPt ? 'Nome do titular' : 'Nom du titulaire'} style={{ flex: 1, fontSize: 12 }} />
                </div>
              </div>
            )}

            {mode.actif && mode.type === 'stripe' && (
              <div style={{ marginTop: 8, paddingLeft: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <label style={{ fontSize: 12, width: 60 }}>{isPt ? 'Ligação' : 'Lien'}</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mode.lien || ''} readOnly={lectureSeule} onChange={(e) => updateMode(idx, { lien: e.target.value })} placeholder="https://buy.stripe.com/..." style={{ flex: 1, fontSize: 12 }} />
                </div>
                <div style={{ fontSize: 11, color: tv.textMuted, marginTop: 4, paddingLeft: 66 }}>{isPt ? 'O cliente pagará diretamente a partir desta ligação' : 'Le client paiera directement depuis ce lien'}</div>
              </div>
            )}

            {mode.actif && mode.type === 'cheque' && (
              <div style={{ marginTop: 8, paddingLeft: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <label style={{ fontSize: 12, width: 60 }}>{isPt ? 'À ordem de' : <>À l{"'"}ordre de</>}</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mode.ordre || ''} readOnly={lectureSeule} onChange={(e) => updateMode(idx, { ordre: e.target.value })} placeholder={isPt ? 'Nome' : 'Nom'} style={{ flex: 1, fontSize: 12 }} />
                </div>
              </div>
            )}

            {mode.actif && mode.type === 'especes' && (
              <div style={{ marginTop: 4, paddingLeft: 24, fontSize: 11, color: tv.textMuted }}>{isPt ? 'Nenhuma informação adicional necessária' : 'Aucune info supplémentaire requise'}</div>
            )}

            {mode.actif && mode.type === 'autre' && (
              <div style={{ marginTop: 8, paddingLeft: 24 }}>
                <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mode.description || ''} readOnly={lectureSeule} onChange={(e) => updateMode(idx, { description: e.target.value })} placeholder={isPt ? 'PayPal, MB WAY, transferência internacional...' : 'PayPal, Lydia, virement étranger...'} style={{ fontSize: 12 }} />
              </div>
            )}
          </div>
        ))}

        {/* Toggles affichage */}
        <div className="set-pay-sub">
          <label>
            <input type="checkbox" checked={mentionDevis} disabled={lectureSeule} onChange={(e) => { setMentionDevis(e.target.checked); setSaved(false) }} />
            {isPt ? 'Mostrar nos orçamentos' : 'Afficher sur les devis'}
          </label>
          <label>
            <input type="checkbox" checked={mentionFacture} disabled={lectureSeule} onChange={(e) => { setMentionFacture(e.target.checked); setSaved(false) }} />
            {isPt ? 'Mostrar nas faturas' : 'Afficher sur les factures'}
          </label>
        </div>

        {/* Aperçu */}
        {activeModes.length > 0 && (
          <div className="encadre-doux" style={{ background: tv.surface, border: `1px solid ${tv.border}`, borderRadius: 8, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, marginBottom: 6, color: tv.textMuted }}>{isPt ? 'PRÉ-VISUALIZAÇÃO NO DOCUMENTO' : 'APERÇU SUR LE DOCUMENT'}</div>
            <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>{isPt ? 'MODO DE PAGAMENTO' : 'MODE DE RÈGLEMENT'}</div>
            {activeModes.map(m => (
              <div key={m.type} style={{ fontSize: 11, color: tv.textSecondary, marginBottom: 2 }}>
                {m.type === 'virement' && (isPt
                  ? `Transferência bancária: ${formatIban(m.iban || '...')} · ${m.titulaire || '...'}`
                  : `Virement : ${formatIban(m.iban || '...')} — ${m.titulaire || '...'}`)}
                {m.type === 'stripe' && (isPt ? `Pagamento online: ${m.lien || '...'}` : `Paiement en ligne : ${m.lien || '...'}`)}
                {m.type === 'cheque' && (isPt ? `Cheque à ordem de: ${m.ordre || '...'}` : `Chèque à l'ordre de : ${m.ordre || '...'}`)}
                {m.type === 'especes' && (isPt ? 'Numerário' : 'Espèces')}
                {m.type === 'autre' && (m.description || (isPt ? 'Outro modo de pagamento' : 'Autre mode de paiement'))}
              </div>
            ))}
          </div>
        )}

        {!lectureSeule && (
          <button onClick={handleSave} disabled={saving} className="set-btn-primary" style={{ alignSelf: 'flex-start' }}>
            {libelleBoutonPaiement(isPt, saving, saved)}
          </button>
        )}
      </div>
    </div>
  )
}

// ── Parrainage Settings Tab ────────────────────────────────────────────────

function ParrainageSettingsTab({ artisanId, isV5 }: { artisanId: string; isV5: boolean }) {
  const tv = useThemeVars(isV5)
  const [referralCode, setReferralCode] = useState('')
  const [creditMois, setCreditMois] = useState(0)
  const [totalParrainages, setTotalParrainages] = useState(0)
  const [notifEnabled, setNotifEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [savingNotif, setSavingNotif] = useState(false)
  const [copied, setCopied] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await supabase
        .from('profiles_artisan')
        .select('referral_code, credit_mois_gratuits, total_parrainages_reussis, referral_notifications_enabled')
        .eq('id', artisanId)
        .single()
      if (data) {
        setReferralCode(data.referral_code || '')
        setCreditMois(data.credit_mois_gratuits || 0)
        setTotalParrainages(data.total_parrainages_reussis || 0)
        setNotifEnabled(data.referral_notifications_enabled !== false)
      }
    } catch { /* silent */ }
    setLoading(false)
  }, [artisanId])

  useEffect(() => { fetchData() }, [fetchData])

  const generateCode = async () => {
    setGenerating(true)
    try {
      const res = await fetch('/api/referral/generate-code', { method: 'POST' })
      const json = await res.json()
      if (json.code) setReferralCode(json.code)
    } catch { /* silent */ }
    setGenerating(false)
  }

  const toggleNotifications = async () => {
    setSavingNotif(true)
    const newVal = !notifEnabled
    try {
      await supabase
        .from('profiles_artisan')
        .update({ referral_notifications_enabled: newVal })
        .eq('id', artisanId)
      setNotifEnabled(newVal)
    } catch { /* silent */ }
    setSavingNotif(false)
  }

  const referralLink = referralCode ? `${SITE_URL}/rejoindre?ref=${referralCode}` : ''

  const copyLink = () => {
    if (!referralLink) return
    navigator.clipboard.writeText(referralLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (loading) {
    return (
      <div style={{ padding: 16, textAlign: 'center', color: tv.textMuted }}>
        Chargement...
      </div>
    )
  }

  return (
    <div style={{ padding: 16, maxWidth: 672, margin: '0 auto' }}>
      {/* Code de parrainage */}
      <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: 16 }}>
        <div className={isV5 ? '' : 'v22-card-head'}>
          <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">🔗</span> Votre code de parrainage</div>
        </div>
        <div className={isV5 ? '' : 'v22-card-body'}>
          {referralCode ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <div style={{ flex: 1, padding: '10px 14px', background: tv.bg, borderRadius: 8, border: `1px solid ${tv.border}`, fontFamily: 'monospace', fontSize: 16, fontWeight: 700, letterSpacing: '0.1em', color: tv.text }}>
                  {referralCode}
                </div>
                <button onClick={copyLink} className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} style={{ whiteSpace: 'nowrap' }}>
                  {copied ? '✅ Copié' : '📋 Copier le lien'}
                </button>
              </div>
              <div style={{ fontSize: 12, color: tv.textMuted, wordBreak: 'break-all' }}>
                {referralLink}
              </div>
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '16px 0' }}>
              <p style={{ fontSize: 14, color: tv.textMuted, marginBottom: 12 }}>
                Aucun code de parrainage. Générez-en un pour commencer à parrainer.
              </p>
              <button onClick={generateCode} disabled={generating} className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} style={{ opacity: generating ? 0.5 : 1 }}>
                {generating ? '⏳ Génération...' : '🎁 Générer mon code'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Stats rapides */}
      <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: 16 }}>
        <div className={isV5 ? '' : 'v22-card-head'}>
          <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">📊</span> Vos stats parrainage</div>
        </div>
        <div className={isV5 ? '' : 'v22-card-body'}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div style={{ padding: 16, background: tv.bg, borderRadius: 8, textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: tv.text }}>{totalParrainages}</div>
              <div style={{ fontSize: 12, color: tv.textMuted, marginTop: 4 }}>Parrainage{totalParrainages > 1 ? 's' : ''} réussi{totalParrainages > 1 ? 's' : ''}</div>
            </div>
            <div style={{ padding: 16, background: creditMois > 0 ? tv.greenLight : tv.bg, borderRadius: 8, textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: creditMois > 0 ? tv.green : tv.text }}>{creditMois}</div>
              <div style={{ fontSize: 12, color: tv.textMuted, marginTop: 4 }}>Mois gratuit{creditMois > 1 ? 's' : ''} disponible{creditMois > 1 ? 's' : ''}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Notifications */}
      <div className={isV5 ? 'v5-card' : 'v22-card'}>
        <div className={isV5 ? '' : 'v22-card-head'}>
          <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">🔔</span> Notifications parrainage</div>
        </div>
        <div className={isV5 ? '' : 'v22-card-body'}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 12, background: tv.bg, borderRadius: 6 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13, color: tv.text }}>Emails de parrainage</div>
              <div style={{ fontSize: 12, color: tv.textMuted, marginTop: 2 }}>
                {notifEnabled ? 'Recevez un email à chaque étape du parrainage' : 'Notifications par email désactivées'}
              </div>
            </div>
            <button
              onClick={toggleNotifications}
              disabled={savingNotif}
              style={{
                width: 44, height: 24, borderRadius: 12, position: 'relative',
                transition: 'background .2s',
                background: notifEnabled ? tv.green : tv.borderDark,
                border: 'none', cursor: savingNotif ? 'wait' : 'pointer', flexShrink: 0,
                opacity: savingNotif ? 0.5 : 1,
              }}
            >
              <div style={{
                position: 'absolute', top: 2, width: 20, height: 20,
                background: '#fff', borderRadius: '50%',
                boxShadow: '0 1px 2px rgba(0,0,0,.15)',
                transition: 'left .2s', left: notifEnabled ? 22 : 2,
              }} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function checkPasswordStrength(val: string) {
  const hasLen = val.length >= 12
  const hasUpper = /[A-Z]/.test(val)
  const hasNum = /[0-9]/.test(val)
  const hasSpecial = /[^A-Za-z0-9]/.test(val)
  const score = [hasLen, hasUpper, hasNum, hasSpecial].filter(Boolean).length
  return { hasLen, hasUpper, hasNum, hasSpecial, score }
}

// ── Zones d'intervention — phase test : FR = PACA/13, PT = Norte/Porto ────

/** Textes des zones : le pays choisit les listes proposées, la langue de l'écran les mots. */
const TEXTES_ZONES = {
  FR: {
    fr: {
      departement: 'Département', nombreDepartements: ['département', 'départements'],
      aideRegion: 'Phase test : seule la région PACA est disponible',
      aideDepartement: 'Phase test : seul le département 13 (Bouches-du-Rhône) est disponible',
      ajouterDepartement: 'Ajouter un département (ex : 13, Bouches…)',
      aideVille: 'Phase test : villes et villages du département 13 (119 communes + 16 arrondissements de Marseille)',
    },
    pt: {
      departement: 'Departamento', nombreDepartements: ['departamento', 'departamentos'],
      aideRegion: 'Fase de teste: apenas a região PACA está disponível',
      aideDepartement: 'Fase de teste: apenas o departamento 13 (Bouches-du-Rhône) está disponível',
      ajouterDepartement: 'Adicionar um departamento (ex.: 13, Bouches…)',
      aideVille: 'Fase de teste: localidades do departamento 13 (119 municípios + 16 bairros de Marselha)',
    },
  },
  PT: {
    fr: {
      departement: 'District', nombreDepartements: ['district', 'districts'],
      aideRegion: 'Phase test : seule la région Nord (Porto) est disponible',
      aideDepartement: 'Phase test : seul le district de Porto est disponible',
      ajouterDepartement: 'Ajouter un district (ex : Porto)',
      aideVille: 'Phase test : freguesias et municipalités du district de Porto (293 localités)',
    },
    pt: {
      departement: 'Distrito', nombreDepartements: ['distrito', 'distritos'],
      aideRegion: 'Fase de teste: apenas a região Norte (Porto) está disponível',
      aideDepartement: 'Fase de teste: apenas o distrito do Porto está disponível',
      ajouterDepartement: 'Adicionar um distrito (ex.: Porto)',
      aideVille: 'Fase de teste: freguesias e concelhos do distrito do Porto (293 localidades)',
    },
  },
} as const

const EXEMPLES_VILLES: Record<Country, string> = {
  FR: 'Marseille, Aubagne, Cassis, Roquefort…',
  PT: 'Porto, Gaia, Matosinhos, Campanhã…',
}

function ZonesInterventionCard({ isV5, artisanId, pays, zonesDeLaSociete, lectureSeule = false }: {
  isV5: boolean
  artisanId?: string
  /** Pays des listes proposées ; une zone enregistrée depuis l'autre liste reste affichée et se retire. */
  pays: Country
  /** Compte invité sans droit sur la fiche de sa société (voir `ficheModifiable`) : zones affichées, rien à changer. */
  lectureSeule?: boolean
  /**
   * Compte invité dans une société : zones de la fiche de la société, reçues du serveur avec le tableau de bord
   * (undefined pour tout autre compte). Elles remplacent les zones gardées sur le poste quand la fiche ne se lit pas
   * depuis le navigateur (fiche non publique).
   */
  zonesDeLaSociete?: unknown
}) {
  // Lu par une référence : un nouvel objet `artisan` (après un autre enregistrement) ne recharge pas la carte par-dessus
  // une sélection en cours.
  const zonesDeLaSocieteRef = useRef(zonesDeLaSociete)
  useEffect(() => { zonesDeLaSocieteRef.current = zonesDeLaSociete }, [zonesDeLaSociete])
  const locale = useLocale()
  const isPt = locale === 'pt'
  const auPortugal = pays === 'PT'
  const REGIONS_OPTIONS = auPortugal ? PT_REGIOES : PHASE_TEST_REGIONS_FR
  const textes = TEXTES_ZONES[pays][isPt ? 'pt' : 'fr']

  const [mode, setMode] = useState<'region' | 'dept' | 'city'>('region')
  const [selectedRegions, setSelectedRegions] = useState<string[]>([])
  const [selectedDepts, setSelectedDepts] = useState<string[]>([])
  const [selectedCities, setSelectedCities] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  // Autocomplete state (département / distrito)
  const [deptQuery, setDeptQuery] = useState('')
  const [deptOpen, setDeptOpen] = useState(false)
  const [deptCursor, setDeptCursor] = useState(0)
  const deptBoxRef = useRef<HTMLDivElement>(null)

  // Autocomplete state (ville / concelho / freguesia)
  const [cityQuery, setCityQuery] = useState('')
  const [cityOpen, setCityOpen] = useState(false)
  const [cityCursor, setCityCursor] = useState(0)
  const cityBoxRef = useRef<HTMLDivElement>(null)

  const deptSuggestions = useMemo<(FRDepartement | PTDistrito)[]>(
    () => auPortugal ? searchDistritosPT(deptQuery, 8) : searchDepartements(deptQuery, 8),
    [deptQuery, auPortugal]
  )
  const citySuggestions = useMemo<(FRCommune | PTCommune)[]>(
    () => auPortugal ? searchCommunesPT(cityQuery, 10) : searchCommunes(cityQuery, 10),
    [cityQuery, auPortugal]
  )

  // Fermeture au click extérieur
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (deptBoxRef.current && !deptBoxRef.current.contains(e.target as Node)) setDeptOpen(false)
      if (cityBoxRef.current && !cityBoxRef.current.contains(e.target as Node)) setCityOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  const addDept = (d: FRDepartement | PTDistrito) => {
    const label = `${d.code} - ${d.nom}`
    if (!selectedDepts.includes(label)) setSelectedDepts(prev => [...prev, label])
    setDeptQuery('')
    setDeptOpen(false)
    setDeptCursor(0)
  }
  const addCity = (c: FRCommune | PTCommune) => {
    if (!selectedCities.includes(c.nom)) setSelectedCities(prev => [...prev, c.nom])
    setCityQuery('')
    setCityOpen(false)
    setCityCursor(0)
  }

  // Chargement : DB en priorité, fallback localStorage (ancien modèle)
  useEffect(() => {
    let cancelled = false
    const loadFromLocal = () => {
      // Compte invité : jamais les zones gardées sur ce poste, une clé commune à tous les comptes qui s'y connectent,
      // que l'enregistrement aurait écrites sur la fiche de la société. Celles de la fiche, reçues avec le tableau de bord.
      const deLaSociete = zonesDeLaSocieteRef.current
      if (deLaSociete !== undefined) {
        const zones = (deLaSociete ?? {}) as { regions?: unknown; departments?: unknown; cities?: unknown }
        setSelectedRegions(Array.isArray(zones.regions) ? (zones.regions as string[]) : [])
        setSelectedDepts(Array.isArray(zones.departments) ? (zones.departments as string[]) : [])
        setSelectedCities(Array.isArray(zones.cities) ? (zones.cities as string[]) : [])
        return
      }
      try {
        const raw = localStorage.getItem('vitfix_intervention_zones')
        if (raw) {
          const d = JSON.parse(raw)
          if (Array.isArray(d.regions)) setSelectedRegions(d.regions)
          if (Array.isArray(d.depts)) setSelectedDepts(d.depts)
          if (Array.isArray(d.cities)) setSelectedCities(d.cities)
        }
      } catch { /* silent */ }
    }
    if (!artisanId) { loadFromLocal(); return }
    ;(async () => {
      try {
        const { data, error } = await supabase
          .from('profiles_artisan')
          .select('intervention_zones')
          .eq('id', artisanId)
          .single()
        if (cancelled) return
        const zones = data?.intervention_zones
        if (!error && zones && (Array.isArray(zones.regions) || Array.isArray(zones.departments) || Array.isArray(zones.cities))) {
          setSelectedRegions(Array.isArray(zones.regions) ? zones.regions : [])
          setSelectedDepts(Array.isArray(zones.departments) ? zones.departments : [])
          setSelectedCities(Array.isArray(zones.cities) ? zones.cities : [])
        } else {
          loadFromLocal()
        }
      } catch {
        loadFromLocal()
      }
    })()
    return () => { cancelled = true }
  }, [artisanId])

  const toggleRegion = (r: string) => {
    setSelectedRegions(prev => prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r])
  }
  const removeRegion = (r: string) => setSelectedRegions(prev => prev.filter(x => x !== r))

  const save = async () => {
    setSaving(true)
    // Mirror localStorage pour compat / offline
    try {
      localStorage.setItem('vitfix_intervention_zones', JSON.stringify({
        regions: selectedRegions, depts: selectedDepts, cities: selectedCities,
      }))
    } catch { /* silent */ }
    // Persiste en DB : rend la zone visible sur la fiche publique
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      const res = await fetch('/api/artisan-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          intervention_zones: {
            regions: selectedRegions,
            departments: selectedDepts,
            cities: selectedCities,
          },
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        toast.error(messageRefusDocuments({ message: body.error || (isPt ? 'Erro ao guardar' : 'Erreur lors de la sauvegarde'), code: body.code }, isPt))
      } else {
        toast.success(isPt ? 'Zonas de intervenção guardadas' : 'Zones d\'intervention enregistrées')
      }
    } catch {
      toast.error(isPt ? 'Erro de rede ao guardar' : 'Erreur réseau lors de la sauvegarde')
    }
    setSaving(false)
  }

  const reset = () => {
    setSelectedRegions([]); setSelectedDepts([]); setSelectedCities([])
    setDeptQuery(''); setCityQuery('')
  }

  const totalSelected = selectedRegions.length + selectedDepts.length + selectedCities.length
  const libelleEnregistrerZones = isPt ? '💾 Guardar as zonas' : '💾 Enregistrer les zones'

  return (
    <div className={isV5 ? 'v5-card' : 'v22-card'}>
      <div className={isV5 ? '' : 'v22-card-head'}>
        <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">📍</span> {isPt ? 'Zonas de intervenção' : <>Zones d&apos;intervention</>}</div>
      </div>
      <div className={isV5 ? '' : 'v22-card-body'}>
        <div className="set-tabs">
          <button className={`set-tab-b${mode === 'region' ? ' active' : ''}`} onClick={() => setMode('region')}><span className="emoji-retro emoji-titre">🌍</span> {isPt ? 'Região' : 'Région'}</button>
          <button className={`set-tab-b${mode === 'dept' ? ' active' : ''}`} onClick={() => setMode('dept')}><span className="emoji-retro emoji-titre">📍</span> {textes.departement}</button>
          <button className={`set-tab-b${mode === 'city' ? ' active' : ''}`} onClick={() => setMode('city')}><span className="emoji-retro emoji-titre">🏙️</span> {isPt ? 'Localidade' : 'Ville'}</button>
        </div>

        {mode === 'region' && (
          <div>
            <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginBottom: '.6rem' }}>
              {textes.aideRegion}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '.5rem', marginBottom: '.75rem' }}>
              {REGIONS_OPTIONS.map(r => (
                <label key={r} className="set-zone-cb">
                  <input type="checkbox" checked={selectedRegions.includes(r)} disabled={lectureSeule} onChange={() => toggleRegion(r)} />
                  <span>{r}</span>
                </label>
              ))}
            </div>
            <div className={`set-selected-box${selectedRegions.length ? ' has-items' : ''}`}>
              {selectedRegions.map(r => (
                <span key={r} className="set-zone-tag">
                  {r}
                  {!lectureSeule && <button type="button" className="set-zone-tag-remove" onClick={() => removeRegion(r)}>×</button>}
                </span>
              ))}
            </div>
          </div>
        )}

        {mode === 'dept' && (
          <div ref={deptBoxRef} style={{ position: 'relative' }}>
            <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginBottom: '.6rem' }}>
              {textes.aideDepartement}
            </div>
            {!lectureSeule && (
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="set-pw-fi"
                  placeholder={textes.ajouterDepartement}
                  style={{ letterSpacing: 'normal', flex: 1 }}
                  value={deptQuery}
                  onChange={e => { setDeptQuery(e.target.value); setDeptOpen(true); setDeptCursor(0) }}
                  onFocus={() => setDeptOpen(true)}
                  onKeyDown={e => {
                    if (!deptOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) { setDeptOpen(true); return }
                    if (e.key === 'ArrowDown') { e.preventDefault(); setDeptCursor(c => Math.min(c + 1, deptSuggestions.length - 1)) }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); setDeptCursor(c => Math.max(c - 1, 0)) }
                    else if (e.key === 'Enter') {
                      e.preventDefault()
                      const pick = deptSuggestions[deptCursor]
                      if (pick) addDept(pick)
                    } else if (e.key === 'Escape') {
                      setDeptOpen(false)
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const pick = deptSuggestions[deptCursor] || deptSuggestions[0]
                    if (pick) addDept(pick)
                  }}
                  disabled={!deptSuggestions.length || selectedDepts.includes(`${(deptSuggestions[deptCursor] || deptSuggestions[0])?.code} - ${(deptSuggestions[deptCursor] || deptSuggestions[0])?.nom}`)}
                  className="set-btn-primary"
                  style={{ whiteSpace: 'nowrap', padding: '0 14px' }}
                >
                  {isPt ? '+ Adicionar' : '+ Ajouter'}
                </button>
              </div>
            )}
            {deptOpen && deptSuggestions.length > 0 && (
              <div role="listbox" className="liste-suggestions profil-suggestions" style={{
                position: 'absolute', top: 'calc(100% - 4px)', left: 0, right: 0, zIndex: 20,
                background: '#fff', border: '1px solid var(--tv-border, #e0e0e0)', borderRadius: 8,
                boxShadow: '0 4px 18px rgba(0,0,0,.08)', marginTop: 4, maxHeight: 280, overflowY: 'auto',
              }}>
                {deptSuggestions.map((d, i) => {
                  const already = selectedDepts.includes(`${d.code} - ${d.nom}`)
                  const region = (d as FRDepartement).region || (d as PTDistrito).regiao || ''
                  return (
                    <div
                      key={d.code}
                      role="option"
                      aria-selected={i === deptCursor}
                      onMouseEnter={() => setDeptCursor(i)}
                      onMouseDown={(e) => { e.preventDefault(); if (!already) addDept(d) }}
                      style={{
                        padding: '10px 12px', cursor: already ? 'default' : 'pointer',
                        background: i === deptCursor ? 'var(--tv-primary-bg, #FFF5E6)' : '#fff',
                        opacity: already ? 0.45 : 1,
                        borderBottom: i < deptSuggestions.length - 1 ? '1px solid #f2f2f2' : 'none',
                        display: 'flex', alignItems: 'center', gap: 10,
                      }}
                    >
                      <span style={{ fontWeight: 700, color: '#222', minWidth: 26 }}>{d.code}</span>
                      <span style={{ color: '#222', fontSize: 13 }}>{d.nom}</span>
                      <span style={{ color: 'var(--tv-text-mid, #888)', fontSize: 11, marginLeft: 'auto' }}>{region}</span>
                      {already && <span style={{ fontSize: 10, color: 'var(--tv-text-mid, #888)' }}>✓</span>}
                    </div>
                  )
                })}
              </div>
            )}
            <div className={`set-selected-box${selectedDepts.length ? ' has-items' : ''}`} style={{ marginTop: '.75rem' }}>
              {selectedDepts.map(d => (
                <span key={d} className="set-zone-tag">
                  {d}
                  {!lectureSeule && <button type="button" className="set-zone-tag-remove" onClick={() => setSelectedDepts(prev => prev.filter(x => x !== d))}>×</button>}
                </span>
              ))}
            </div>
          </div>
        )}

        {mode === 'city' && (
          <div ref={cityBoxRef} style={{ position: 'relative' }}>
            <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginBottom: '.6rem' }}>
              {textes.aideVille}
            </div>
            {!lectureSeule && (
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="set-pw-fi"
                  placeholder={EXEMPLES_VILLES[pays]}
                  style={{ letterSpacing: 'normal', flex: 1 }}
                  value={cityQuery}
                  onChange={e => { setCityQuery(e.target.value); setCityOpen(true); setCityCursor(0) }}
                  onFocus={() => setCityOpen(true)}
                  onKeyDown={e => {
                  if (!cityOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) { setCityOpen(true); return }
                  if (e.key === 'ArrowDown') { e.preventDefault(); setCityCursor(c => Math.min(c + 1, citySuggestions.length - 1)) }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setCityCursor(c => Math.max(c - 1, 0)) }
                  else if (e.key === 'Enter') {
                    e.preventDefault()
                    const pick = citySuggestions[cityCursor]
                    if (pick) addCity(pick)
                  } else if (e.key === 'Escape') {
                    setCityOpen(false)
                  }
                }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const pick = citySuggestions[cityCursor] || citySuggestions[0]
                    if (pick) addCity(pick)
                  }}
                  disabled={!citySuggestions.length || selectedCities.includes((citySuggestions[cityCursor] || citySuggestions[0])?.nom || '')}
                  className="set-btn-primary"
                  style={{ whiteSpace: 'nowrap', padding: '0 14px' }}
                >
                  {isPt ? '+ Adicionar' : '+ Ajouter'}
                </button>
              </div>
            )}
            {cityOpen && citySuggestions.length > 0 && (
              <div role="listbox" className="liste-suggestions profil-suggestions" style={{
                position: 'absolute', top: 'calc(100% - 4px)', left: 0, right: 0, zIndex: 20,
                background: '#fff', border: '1px solid var(--tv-border, #e0e0e0)', borderRadius: 8,
                boxShadow: '0 4px 18px rgba(0,0,0,.08)', marginTop: 4, maxHeight: 280, overflowY: 'auto',
              }}>
                {citySuggestions.map((c, i) => {
                  const already = selectedCities.includes(c.nom)
                  const kind = (c as PTCommune).type === 'freguesia'
                    ? 'freguesia'
                    : (c as FRCommune).parent
                      ? 'arrdt'
                      : ''
                  return (
                    <div
                      key={c.code}
                      role="option"
                      aria-selected={i === cityCursor}
                      onMouseEnter={() => setCityCursor(i)}
                      onMouseDown={(e) => { e.preventDefault(); if (!already) addCity(c) }}
                      style={{
                        padding: '10px 12px', cursor: already ? 'default' : 'pointer',
                        background: i === cityCursor ? 'var(--tv-primary-bg, #FFF5E6)' : '#fff',
                        opacity: already ? 0.45 : 1,
                        borderBottom: i < citySuggestions.length - 1 ? '1px solid #f2f2f2' : 'none',
                        display: 'flex', alignItems: 'center', gap: 10,
                      }}
                    >
                      <span style={{ color: '#222', fontSize: 13, fontWeight: 500 }}>{c.nom}</span>
                      {c.cp && <span style={{ color: 'var(--tv-text-mid, #888)', fontSize: 11 }}>{c.cp}</span>}
                      {(c as PTCommune).parent && (
                        <span style={{ color: 'var(--tv-text-mid, #aaa)', fontSize: 10, fontStyle: 'italic' }}>· {(c as PTCommune).parent}</span>
                      )}
                      {kind && <span style={{ color: 'var(--tv-text-mid, #aaa)', fontSize: 10, marginLeft: 'auto' }}>{kind}</span>}
                      {already && <span style={{ fontSize: 10, color: 'var(--tv-text-mid, #888)', marginLeft: 'auto' }}>✓</span>}
                    </div>
                  )
                })}
              </div>
            )}
            {!lectureSeule && <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #BBB)', marginTop: 3 }}>{isPt ? '↑↓ navegar · Enter para adicionar' : '↑↓ naviguer · Entrée pour ajouter'}</div>}
            <div className={`set-selected-box${selectedCities.length ? ' has-items' : ''}`} style={{ marginTop: '.75rem' }}>
              {selectedCities.map(c => (
                <span key={c} className="set-zone-tag">
                  {c}
                  {!lectureSeule && <button type="button" className="set-zone-tag-remove" onClick={() => setSelectedCities(prev => prev.filter(x => x !== c))}>×</button>}
                </span>
              ))}
            </div>
          </div>
        )}

        {totalSelected > 0 && (
          <div className="set-interv-summary" style={{ marginTop: '.75rem' }}>
            <div className="set-interv-summary-title">{isPt ? '📊 Resumo da cobertura' : '📊 Résumé de couverture'}</div>
            {isPt ? (
              <div className="set-interv-summary-text">
                {selectedRegions.length > 0 && <div>{selectedRegions.length} {selectedRegions.length > 1 ? 'regiões selecionadas' : 'região selecionada'}</div>}
                {selectedDepts.length > 0 && <div>{selectedDepts.length} {textes.nombreDepartements[selectedDepts.length > 1 ? 1 : 0]}</div>}
                {selectedCities.length > 0 && <div>{selectedCities.length} {selectedCities.length > 1 ? 'localidades' : 'localidade'}</div>}
              </div>
            ) : (
              <div className="set-interv-summary-text">
                {selectedRegions.length > 0 && <div>{selectedRegions.length} région{selectedRegions.length > 1 ? 's' : ''} sélectionnée{selectedRegions.length > 1 ? 's' : ''}</div>}
                {selectedDepts.length > 0 && <div>{selectedDepts.length} {textes.nombreDepartements[selectedDepts.length > 1 ? 1 : 0]}</div>}
                {selectedCities.length > 0 && <div>{selectedCities.length} ville{selectedCities.length > 1 ? 's' : ''}</div>}
              </div>
            )}
          </div>
        )}

        {!lectureSeule && (
          <div style={{ display: 'flex', gap: 8, marginTop: '.85rem' }}>
            <button onClick={save} disabled={saving} className="set-btn-primary">
              {saving ? '⏳ …' : libelleEnregistrerZones}
            </button>
            <button onClick={reset} className="set-btn-secondary">
              {isPt ? '🗑️ Repor' : '🗑️ Réinitialiser'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function PasswordChangeCard({ isV5 }: { isV5: boolean }) {
  const tv = useThemeVars(isV5)
  const { t } = useTranslation()
  const isPt = useLocale() === 'pt'
  const libelleAfficher = (visible: boolean) => isPt
    ? (visible ? 'Ocultar a palavra-passe' : 'Mostrar a palavra-passe')
    : (visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null)
  const [showPw1, setShowPw1] = useState(false)
  const [showPw2, setShowPw2] = useState(false)

  const strength = checkPasswordStrength(newPassword)
  const strengthLabels = [
    t('proDash.settings.pwdStrengthWeak'),
    t('proDash.settings.pwdStrengthMedium'),
    t('proDash.settings.pwdStrengthGood'),
    t('proDash.settings.pwdStrengthStrong'),
  ]

  const handleChangePassword = async () => {
    setMsg(null)
    const { hasLen, hasUpper, hasNum, hasSpecial } = strength
    if (!hasLen || !hasUpper || !hasNum || !hasSpecial) {
      setMsg({ text: t('proDash.settings.pwdTooShort'), type: 'error' })
      return
    }
    if (newPassword !== confirmPassword) {
      setMsg({ text: t('proDash.settings.pwdMismatch'), type: 'error' })
      return
    }
    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) {
        setMsg({ text: error.message, type: 'error' })
      } else {
        setMsg({ text: t('proDash.settings.pwdSuccess'), type: 'success' })
        setNewPassword('')
        setConfirmPassword('')
      }
    } catch {
      setMsg({ text: t('proDash.settings.pwdError'), type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginTop: 16 }}>
      <div className={isV5 ? '' : 'v22-card-head'}>
        <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">{'🔒'}</span> {t('proDash.settings.securityTitle')}</div>
      </div>
      <div className={isV5 ? '' : 'v22-card-body'}>
        {msg && (
          <div className={isV5 ? `v5-badge v5-badge-${msg.type === 'success' ? 'green' : 'red'}` : `v22-alert ${msg.type === 'success' ? 'v22-alert-green' : 'v22-alert-red'}`} style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            {msg.text}
            <button onClick={() => setMsg(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: tv.textMuted, fontSize: 14 }}>{'✕'}</button>
          </div>
        )}

        <div className={`${isV5 ? 'v5-fg' : 'v22-form-group'} set-fg-with-toggle`}>
          <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.settings.newPassword')}</label>
          <div className="set-pw-wrapper">
            <input
              type={showPw1 ? 'text' : 'password'}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="••••••••••••"
              autoComplete="new-password"
              className="set-pw-fi set-pw-fi-with-toggle"
            />
            <button
              type="button"
              onClick={() => setShowPw1(v => !v)}
              className="set-pw-toggle"
              aria-label={libelleAfficher(showPw1)}
            >
              {showPw1 ? '👁️‍🗨️' : '👁️'}
            </button>
          </div>
          {newPassword && (
            <div className="set-pw-strength">
              <div className="set-pw-strength-bars">
                {[0, 1, 2, 3].map(i => (
                  <div key={i} className={`set-pw-strength-bar${i < strength.score ? ' active' : ''}`} />
                ))}
              </div>
              <div className={`set-pw-strength-label${strength.score > 0 ? ' active' : ''}`}>
                {strength.score > 0 ? strengthLabels[strength.score - 1] : '—'}
              </div>
              <div className="set-pw-criteria">
                <div className={`set-pw-crit${strength.hasLen ? ' ok' : ''}`}>{t('proDash.settings.pwdCritLen')}</div>
                <div className={`set-pw-crit${strength.hasUpper ? ' ok' : ''}`}>{t('proDash.settings.pwdCritUpper')}</div>
                <div className={`set-pw-crit${strength.hasNum ? ' ok' : ''}`}>{t('proDash.settings.pwdCritNum')}</div>
                <div className={`set-pw-crit${strength.hasSpecial ? ' ok' : ''}`}>{t('proDash.settings.pwdCritSpecial')}</div>
              </div>
            </div>
          )}
        </div>
        <div className={`${isV5 ? 'v5-fg' : 'v22-form-group'} set-fg-with-toggle`}>
          <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.settings.confirmPassword')}</label>
          <div className="set-pw-wrapper">
            <input
              type={showPw2 ? 'text' : 'password'}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="••••••••••••"
              autoComplete="new-password"
              className="set-pw-fi set-pw-fi-with-toggle"
            />
            <button
              type="button"
              onClick={() => setShowPw2(v => !v)}
              className="set-pw-toggle"
              aria-label={libelleAfficher(showPw2)}
            >
              {showPw2 ? '👁️‍🗨️' : '👁️'}
            </button>
          </div>
          <span style={{ fontSize: 11, color: tv.textMuted, marginTop: 4, display: 'block' }}>{t('proDash.settings.pwdMinLength')}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, paddingTop: 8 }}>
          <button
            onClick={handleChangePassword}
            disabled={saving || !newPassword || !confirmPassword}
            className="set-btn-secondary"
          >
            {saving ? `⏳ ${t('proDash.settings.pwdSaving')}` : `🔑 ${t('proDash.settings.pwdUpdate')}`}
          </button>
        </div>
        {/* Suppression du compte (exigence Google Play), pour tout compte qui ouvre « Mon profil » (artisan, société BTP,
            salarié de terrain compris) : la page « Mes données », où elle se confirme. */}
        <div style={{ borderTop: `1px solid ${tv.border}`, marginTop: 16, paddingTop: 12 }}>
          <LienSuppressionCompte langue={isPt ? 'pt' : 'fr'} style={{ fontSize: 12, color: tv.textSecondary, textDecoration: 'underline' }} />
        </div>
      </div>
    </div>
  )
}

/** Sous-titre de Mon profil ; en lecture seule, il dit pourquoi les champs ne se modifient pas. */
function sousTitreMonProfil(isPt: boolean, lectureSeule: boolean): string {
  if (lectureSeule) {
    return isPt
      ? 'Informações da sua empresa só de leitura: apenas o gerente e as contas que ele autorizar podem alterá-las.'
      : 'Informations de votre société en lecture seule : seuls le gérant et les comptes qu’il autorise peuvent les modifier.'
  }
  return isPt ? 'Faça a gestão das suas informações pessoais e profissionais.' : 'Gérez vos informations personnelles et professionnelles.'
}

export default function SettingsSection({
  artisan, initials, orgRole, pays, settingsForm, setSettingsForm,
  savingSettings, saveSettings, autoAccept, toggleAutoAccept, ficheModifiable = true, ficheEnTeteSeulement = false,
  designFinalPermis = false, profilePhotoPreview, setProfilePhotoPreview, profilePhotoFile, setProfilePhotoFile,
  profilePhotoUploading, uploadDocument, setProfilePhotoUploading,
  uploadMsg, setUploadMsg,
}: SettingsSectionProps) {
  const { t } = useTranslation()
  const isPt = useLocale() === 'pt'
  const paysFiche = paysOuLangue(pays, isPt)
  const textesLegaux = TEXTES_LEGAUX[paysFiche][isPt ? 'pt' : 'fr']
  const isV5 = orgRole === 'pro_societe' || orgRole === 'artisan'
  const tv = useThemeVars(isV5)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState('')
  const [logoUploading, setLogoUploading] = useState(false)
  // Salarié sans droit sur les documents (ouvrier, chef de chantier…) : le serveur ne lui envoie que l'en-tête de la
  // fiche de sa société (nom, logo), et jamais à un compte qui pourrait la modifier. Ce qu'il n'a pas reçu n'est pas
  // affiché, plutôt que montré vide comme si la société ne l'avait pas renseigné ; et la page reste en lecture seule
  // même si les droits lus par le navigateur disaient le contraire. La page en décide à la lecture de la fiche : un
  // écran qui complète ensuite `artisan` (Horaires y remet la présentation de la société) n'y change rien.
  const masquerNonTransmis = ficheEnTeteSeulement
  const lectureSeule = !ficheModifiable || masquerNonTransmis
  // Fiche publique de la société pour un compte invité (son propre compte n'a pas de fiche), la sienne pour les autres.
  // Fiche en portugais : sa page portugaise (/pt/empresa/ pour une société, /pt/profissional/ sinon), car /artisan/<…>
  // renvoie toujours vers la fiche française (next.config). Sans adresse publique (le salarié de terrain ne la reçoit
  // pas), l'identifiant de la fiche : la page le lit, et redirige vers l'adresse quand la fiche en a une.
  const idFiche = idFicheDocuments(artisan)
  const cheminReservation = fichePortugaise(artisan)
    ? getProfilePath({ slug: artisan?.slug, id: idFiche ?? '', legal_form: artisan?.legal_form }, 'pt')
    : `/artisan/${artisan?.slug || idFiche || ''}`
  const lienReservation = `${process.env.NEXT_PUBLIC_APP_URL || 'https://vitfix.io'}${cheminReservation}`
  // « Lien copié » seulement si le presse-papiers a pris le lien : un refus (page sans focus, permission refusée) est
  // dit, plutôt qu'une copie annoncée qui n'a pas eu lieu.
  const copierLien = (url: string) => {
    navigator.clipboard.writeText(url).then(
      () => toast.success(t('proDash.settings.lienCopie')),
      () => toast.error(isPt ? 'Não foi possível copiar a ligação' : 'Impossible de copier le lien'),
    )
  }
  const noteFicheEnTete = isPt
    ? 'Os contactos, os dados legais e as definições da sua empresa não são partilhados com a sua conta.'
    : 'Les coordonnées, les mentions légales et les réglages de votre société ne sont pas transmis à votre compte.'
  const titrePage = isPt ? 'O meu perfil' : 'Mon profil'
  const sousTitrePage = sousTitreMonProfil(isPt, lectureSeule)
  const libelleEnregistrerProfil = isPt ? '💾 Guardar o perfil' : '💾 Enregistrer le profil'

  return (
    <div className={isV5 ? 'v5-fade' : 'animate-fadeIn'}>
      {/* Page header */}
      <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'} style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {isV5 ? (
            <>
              <h1>{titrePage}</h1>
              <p>{sousTitrePage}</p>
            </>
          ) : (
            <>
              <div className="v22-page-title">{titrePage}</div>
              <div className="v22-page-sub">{sousTitrePage}</div>
            </>
          )}
        </div>
        {!lectureSeule && (
          <button onClick={saveSettings} disabled={savingSettings} className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} style={{ opacity: savingSettings ? 0.5 : 1 }}>
            {savingSettings ? `⏳ ${t('proDash.settings.sauvegarde')}` : `💾 ${t('proDash.settings.enregistrer')}`}
          </button>
        )}
      </div>

      {/* Profil & Parametres */}
      <div className={lectureSeule ? 'set-layout set-lecture-seule' : 'set-layout'} style={{ padding: '16px' }}>
        {/* Two-column grid: profile left, settings right */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          {/* LEFT COLUMN */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Profile card — copié du HTML vvvitfix_btp_dashboardpro_v7_settings_IMPROVED */}
            <div className={isV5 ? 'v5-card' : 'v22-card'}>
              <div className={isV5 ? '' : 'v22-card-head'}>
                <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">👤</span> {t('proDash.settings.profilProfessionnel')}</div>
              </div>
              <div className={isV5 ? '' : 'v22-card-body'}>
                {/* Upload message */}
                {uploadMsg && (
                  <div className={isV5 ? `v5-badge v5-badge-${uploadMsg.type === 'success' ? 'green' : 'red'}` : `v22-alert ${uploadMsg.type === 'success' ? 'v22-alert-green' : 'v22-alert-red'}`} style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                    {uploadMsg.text}
                    <button onClick={() => setUploadMsg(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: tv.textMuted, fontSize: 14 }}>{'✕'}</button>
                  </div>
                )}

                {/* Identité visuelle : avatar + logo côte à côte avec labels clairs, l'un sous l'autre quand les deux ne tiennent pas
                    (à 1024 px de large, 333 px de contenu débordaient d'une grille de 223 px) : chaque bloc garde sa largeur
                    minimale, qui change d'un design à l'autre, et c'est elle qui décide du passage à la ligne. */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid #F0F0F0' }}>
                  {/* Photo de profil */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', overflow: 'hidden', border: '3px solid var(--tv-primary-border, #FFE082)', flexShrink: 0, background: 'var(--tv-primary, #F57C00)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', cursor: 'pointer' }}>
                      {profilePhotoPreview ? (
                        <Image src={profilePhotoPreview} alt={t('proDash.settings.photoProfil')} fill className="object-cover" unoptimized />
                      ) : (artisan as any)?.profile_photo_url ? (
                        <Image src={(artisan as any).profile_photo_url} alt={t('proDash.settings.photoProfil')} fill className="object-cover" sizes="64px" />
                      ) : (
                        <span style={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>{initials}</span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="libelle-champ" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: '#999', letterSpacing: '.3px', marginBottom: 4 }}>{isPt ? 'Foto de perfil' : 'Photo de profil'}</div>
                      {!lectureSeule && (<>
                      <label className="bouton-fichier" style={{ cursor: profilePhotoUploading ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 4, border: '1px solid #E0E0E0', background: '#fff', fontSize: 11, fontWeight: 500, color: '#555', fontFamily: 'inherit', transition: 'all .15s', opacity: profilePhotoUploading ? 0.5 : 1 }}>
                        {profilePhotoUploading ? '⏳ …' : isPt ? '🖼️ Alterar' : '🖼️ Changer'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={profilePhotoUploading} className="sr-only" onChange={async (e) => {
                          const f = e.target.files?.[0]
                          if (!f) return
                          if (f.size > 10 * 1024 * 1024) { setUploadMsg({ text: isPt ? 'Foto demasiado pesada (máx. 10 MB)' : 'Photo trop lourde (max 10 Mo)', type: 'error' }); return }
                          setProfilePhotoUploading(true)
                          try {
                            // 512 px de côté au plus, WebP : quelques dizaines de Ko envoyés dans Storage (lib/images/redimensionner-image.ts).
                            const { dataUrl: base64 } = await redimensionnerImage(f)
                            setProfilePhotoPreview(base64)
                            const token = (await supabase.auth.getSession()).data.session?.access_token
                            const res = await fetch('/api/save-logo', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
                              body: JSON.stringify({ base64, field: 'profile_photo_url' }),
                            })
                            const data = await res.json()
                            if (!res.ok) throw new Error(messageRefusDocuments({ message: data.error || (isPt ? 'Erro' : 'Erreur'), code: data.code }, isPt))
                            setUploadMsg({ text: isPt ? '✅ Foto guardada!' : '✅ Photo enregistrée !', type: 'success' })
                          } catch (err: unknown) {
                            setUploadMsg({ text: `❌ ${err instanceof Error ? err.message : String(err)}`, type: 'error' })
                          } finally {
                            setProfilePhotoUploading(false)
                          }
                        }} />
                      </label>
                      <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #BBB)', marginTop: 3 }}>{isPt ? 'JPG, PNG, WEBP (máx. 10 MB)' : 'JPG, PNG, WEBP — max 10 Mo'}</div>
                      </>)}
                    </div>
                  </div>

                  {/* Logo entreprise */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
                    <div className="profil-logo" style={{ width: 64, height: 64, borderRadius: 6, overflow: 'hidden', border: '2px dashed #E0E0E0', flexShrink: 0, background: '#F5F5F5', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', cursor: 'pointer' }}>
                      {logoPreview ? (
                        <Image src={logoPreview} alt={isPt ? 'Logótipo' : 'Logo'} fill className="object-contain" unoptimized style={{ padding: 4 }} />
                      ) : (artisan as any)?.logo_url ? (
                        <Image src={(artisan as any).logo_url} alt={isPt ? 'Logótipo' : 'Logo'} fill className="object-contain" sizes="64px" style={{ padding: 4 }} />
                      ) : (
                        <span style={{ fontSize: 10, color: 'var(--tv-text-mid, #BBB)', textAlign: 'center', lineHeight: 1.2 }}>L</span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="libelle-champ" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: '#999', letterSpacing: '.3px', marginBottom: 4 }}>{isPt ? 'Logótipo (orçamentos e faturas)' : 'Logo (devis & factures)'}</div>
                      {!lectureSeule && (<>
                      <label className="bouton-fichier" style={{ cursor: logoUploading ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 4, border: '1px solid #E0E0E0', background: '#fff', fontSize: 11, fontWeight: 500, color: '#555', fontFamily: 'inherit', transition: 'all .15s', opacity: logoUploading ? 0.5 : 1 }}>
                        {logoUploading ? '⏳ …' : isPt ? '📁 Importar' : '📁 Importer'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={logoUploading} className="sr-only" onChange={async (e) => {
                          const f = e.target.files?.[0]
                          if (!f) return
                          if (f.size > 2 * 1024 * 1024) { setUploadMsg({ text: isPt ? 'Logótipo demasiado pesado (máx. 2 MB)' : 'Logo trop lourd (max 2 Mo)', type: 'error' }); return }
                          setLogoUploading(true)
                          try {
                            // 512 px de côté au plus, WebP (transparence conservée) : logo léger pour les PDF et la fiche.
                            const { dataUrl: base64 } = await redimensionnerImage(f)
                            setLogoPreview(base64)
                            const token = (await supabase.auth.getSession()).data.session?.access_token
                            const res = await fetch('/api/save-logo', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
                              body: JSON.stringify({ base64, field: 'logo_url' }),
                            })
                            const data = await res.json()
                            if (!res.ok) throw new Error(messageRefusDocuments({ message: data.error || (isPt ? 'Erro' : 'Erreur'), code: data.code }, isPt))
                            setUploadMsg({ text: isPt ? '✅ Logótipo guardado!' : '✅ Logo enregistré !', type: 'success' })
                          } catch (err: unknown) {
                            setUploadMsg({ text: `❌ ${err instanceof Error ? err.message : String(err)}`, type: 'error' })
                          } finally {
                            setLogoUploading(false)
                          }
                        }} />
                      </label>
                      <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #BBB)', marginTop: 3 }}>{isPt ? 'PNG, JPG, WebP (máx. 2 MB)' : 'PNG, JPG, WebP — max 2 Mo'}</div>
                      </>)}
                    </div>
                  </div>
                </div>

                {/* Champs : grid 2 colonnes — Nom pleine largeur, Email+Téléphone sur une ligne, Bio pleine largeur */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className={isV5 ? 'v5-fg' : 'v22-form-group'} style={{ gridColumn: '1 / -1' }}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.settings.nomCompletEntreprise')}</label>
                    <input type="text" value={settingsForm.company_name} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, company_name: e.target.value})}
                      className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                  </div>
                  {masquerNonTransmis && <p className="set-toggle-desc" style={{ gridColumn: '1 / -1' }}>{noteFicheEnTete}</p>}
                  {!masquerNonTransmis && (<>
                  <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.settings.emailProfessionnel')}</label>
                    <input type="email" value={settingsForm.email} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, email: e.target.value})}
                      className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                  </div>
                  <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.settings.telephoneLabel')}</label>
                    <input type="tel" value={settingsForm.phone} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, phone: e.target.value})}
                      className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                  </div>
                  <div className={isV5 ? 'v5-fg' : 'v22-form-group'} style={{ gridColumn: '1 / -1' }}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.settings.descriptionBio')}</label>
                    <textarea value={settingsForm.bio} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, bio: e.target.value})}
                      rows={3} placeholder={t('proDash.settings.descriptionPlaceholder')}
                      className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ resize: 'none' }} />
                  </div>
                  </>)}

                  {/* BTP — Informations légales (RCS/RM, APE/NAF, Capital social, TVA intra) */}
                  {orgRole === 'pro_societe' && !masquerNonTransmis && (
                    <>
                      <div style={{ gridColumn: '1 / -1', marginTop: 4, paddingTop: 12, borderTop: '1px solid #F0F0F0' }}>
                        <div className="libelle-champ" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#999', letterSpacing: '.4px', marginBottom: 4 }}>{textesLegaux.titre}</div>
                        <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>{isPt ? 'Introduzidas uma única vez aqui e retomadas automaticamente em todos os seus orçamentos e faturas.' : 'Saisies une seule fois ici, reprises automatiquement sur tous vos devis et factures.'}</div>
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{textesLegaux.registre}</label>
                        <input type="text" value={settingsForm.rcs_number} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, rcs_number: e.target.value})}
                          placeholder={textesLegaux.exempleRegistre} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{textesLegaux.activite}</label>
                        <input type="text" value={settingsForm.ape_code} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, ape_code: e.target.value})}
                          placeholder={textesLegaux.exempleActivite} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>Capital social (€)</label>
                        <input type="text" value={settingsForm.share_capital} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, share_capital: e.target.value})}
                          placeholder="10 000" className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'N.º de IVA intracomunitário' : 'N° TVA intracommunautaire'}</label>
                        <input type="text" value={settingsForm.tva_intra} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, tva_intra: e.target.value})}
                          placeholder={textesLegaux.exempleTva} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>

                      {/* BTP — Assurance & Médiation (saisis une fois, repris sur tous les devis et factures) */}
                      <div style={{ gridColumn: '1 / -1', marginTop: 4, paddingTop: 12, borderTop: '1px solid #F0F0F0' }}>
                        <div className="libelle-champ" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#999', letterSpacing: '.4px', marginBottom: 4 }}>{isPt ? 'Seguro e resolução de litígios' : 'Assurance & Médiation'}</div>
                        <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>{textesLegaux.assurance}</div>
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Tipo de seguro' : "Type d'assurance"}</label>
                        <select value={settingsForm.insurance_type} disabled={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, insurance_type: e.target.value})}
                          className={isV5 ? 'v5-fi' : 'v22-form-input'}>
                          <option value="">{isPt ? '-- Escolher --' : '-- Choisir --'}</option>
                          <option value="rc_pro">{isPt ? 'Responsabilidade civil profissional' : 'RC Professionnelle'}</option>
                          <option value="decennale">{isPt ? 'Garantia decenal' : 'Garantie Décennale'}</option>
                          <option value="both">{isPt ? 'RC profissional + decenal' : 'RC Pro + Décennale'}</option>
                        </select>
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Nome da seguradora' : "Nom de l'assureur"}</label>
                        <input type="text" value={settingsForm.insurance_name} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, insurance_name: e.target.value})}
                          placeholder={textesLegaux.exempleAssureur} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'N.º da apólice' : 'N° de contrat'}</label>
                        <input type="text" value={settingsForm.insurance_number} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, insurance_number: e.target.value})}
                          placeholder={isPt ? 'Ex.: RC-2024-123456' : 'Ex : RC-2024-123456'} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Cobertura geográfica' : 'Couverture géographique'}</label>
                        <input type="text" value={settingsForm.insurance_coverage} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, insurance_coverage: e.target.value})}
                          placeholder={textesLegaux.exempleCouverture} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{textesLegaux.mediateur}</label>
                        <input type="text" value={settingsForm.mediator_name} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, mediator_name: e.target.value})}
                          placeholder={textesLegaux.exempleMediateur} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                      <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{textesLegaux.siteMediateur}</label>
                        <input type="text" value={settingsForm.mediator_url} readOnly={lectureSeule} onChange={(e) => setSettingsForm({...settingsForm, mediator_url: e.target.value})}
                          placeholder={textesLegaux.exempleSite} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                      </div>
                    </>
                  )}
                </div>

                {/* Bouton Enregistrer le profil en bas de la carte */}
                {!lectureSeule && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
                    <button onClick={saveSettings} disabled={savingSettings}
                      className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}
                      style={{ opacity: savingSettings ? 0.5 : 1 }}>
                      {savingSettings ? `⏳ ${t('proDash.settings.sauvegarde')}` : libelleEnregistrerProfil}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Sécurité / mot de passe — position 2 dans la colonne gauche (cf HTML ref) */}
            <PasswordChangeCard isV5={isV5} />

            {/* Booking link card */}
            <div className={isV5 ? 'v5-card' : 'v22-card'}>
              <div className={isV5 ? '' : 'v22-card-head'}>
                <div className={isV5 ? 'v5-st' : 'v22-card-title'}>{t('proDash.settings.lienReservation')}</div>
              </div>
              <div className={isV5 ? '' : 'v22-card-body'}>
                <div className="astuce" style={{ background: '#E3F2FD', color: '#1565C0', padding: '.6rem .75rem', borderRadius: 4, fontSize: 11, marginBottom: '.75rem' }}>
                  {isPt
                    ? '💡 Partilhe esta ligação com os seus clientes para que possam fazer uma marcação diretamente na sua agenda.'
                    : '💡 Partagez ce lien avec vos clients pour qu\'ils puissent prendre rendez-vous directement depuis votre agenda.'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="text" readOnly value={lienReservation}
                    className="champ-lien" style={{ flex: 1, padding: '7px 10px', border: '1px solid #E0E0E0', borderRadius: 5, fontSize: 11, fontFamily: 'inherit', background: '#FAFAFA', color: '#888' }} />
                  <button onClick={() => copierLien(lienReservation)}
                    className="bouton-copier" style={{ padding: '6px 14px', borderRadius: 5, border: 'none', background: 'var(--v5-primary-yellow)', color: '#333', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                    📋 {t('proDash.settings.copier')}
                  </button>
                  <button onClick={() => {
                    const url = lienReservation
                    // Partage annulé (AbortError) : rien à dire ; partage refusé par le navigateur : le lien est copié.
                    if (navigator.share) { navigator.share({ url }).catch((err: unknown) => { if ((err as Error)?.name !== 'AbortError') copierLien(url) }) }
                    else { copierLien(url) }
                  }}
                    className="set-btn-secondary" style={{ whiteSpace: 'nowrap' }}>
                    {isPt ? '🔗 Partilhar' : '🔗 Partager'}
                  </button>
                </div>
              </div>
            </div>

            {/* Informations de paiement */}
            {!masquerNonTransmis && <PaymentInfoCard artisanId={artisan?.id as string} isV5={isV5} lectureSeule={lectureSeule} />}

          </div>

          {/* RIGHT COLUMN */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Design du tableau de bord (artisan et société BTP) : Nouveau ou Rétro, choix du compte, retrouvé sur ses autres appareils (06/12/2026). Le super admin y a aussi Final, dans l'espace société (23/12/2026). */}
            {isV5 && <CarteDesign isPt={isPt} finalPermis={designFinalPermis} />}

            {/* Auto-accept card */}
            {!masquerNonTransmis && (
            <div className={isV5 ? 'v5-card' : 'v22-card'}>
              <div className={isV5 ? '' : 'v22-card-head'}>
                <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">{'📅'}</span> {t('proDash.settings.parametresAgenda')}</div>
              </div>
              <div className={isV5 ? '' : 'v22-card-body'}>
                {/* Toggle auto-accept — structure HTML set-toggle-row. Ni l'interrupteur ni ses options en lecture seule
                    (invité sans droit sur la fiche de sa société) : le serveur refusait chaque clic. */}
                {!lectureSeule && (
                  <div className="set-toggle-row">
                    <div className="set-toggle-info">
                      <div className="set-toggle-title">{t('proDash.settings.validationAutoRdv')}</div>
                      <div className="set-toggle-desc">
                        {autoAccept ? t('proDash.settings.autoAcceptOn') : t('proDash.settings.autoAcceptOff')}
                      </div>
                    </div>
                    {isV5 ? (
                      // Interrupteur V5 comme les autres (case masquée + curseur .sl de dashboard-v5.css) : un bouton vide
                      // sous .v5-tgl restait transparent (preflight Tailwind) et sans nom accessible.
                      <label className="v5-tgl">
                        <input
                          type="checkbox"
                          checked={autoAccept}
                          onChange={toggleAutoAccept}
                          aria-label={t('proDash.settings.validationAutoRdv')}
                        />
                        <span className="sl" />
                      </label>
                    ) : (
                      <button onClick={toggleAutoAccept} style={{ width: 44, height: 24, borderRadius: 12, position: 'relative', transition: 'background .2s', background: autoAccept ? tv.green : tv.borderDark, border: 'none', cursor: 'pointer', flexShrink: 0 }}>
                        <div style={{ position: 'absolute', top: 2, width: 20, height: 20, background: '#fff', borderRadius: '50%', boxShadow: '0 1px 2px rgba(0,0,0,.15)', transition: 'left .2s', left: autoAccept ? 22 : 2 }} />
                      </button>
                    )}
                  </div>
                )}

                {!lectureSeule && autoAccept && (
                  <div className="encadre-doux profil-options-auto" style={{ padding: 12, background: tv.greenLight, borderRadius: 6, border: `1px solid ${tv.green}`, marginBottom: 12 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: tv.text, marginBottom: 8 }}>{'⚙️'} {t('proDash.settings.optionsAutoAccept')}</div>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.settings.dureeBlocage')}</label>
                    <select
                      value={settingsForm.auto_block_duration_minutes}
                      onChange={e => setSettingsForm({...settingsForm, auto_block_duration_minutes: parseInt(e.target.value)})}
                      className={isV5 ? 'v5-fi' : 'v22-form-input'}
                    >
                      <option value={60}>{t('proDash.settings.heures1')}</option>
                      <option value={120}>{t('proDash.settings.heures2')}</option>
                      <option value={180}>{t('proDash.settings.heures3')}</option>
                      <option value={240}>{t('proDash.settings.heures4')}</option>
                      <option value={360}>{t('proDash.settings.heures6')}</option>
                      <option value={480}>{t('proDash.settings.heures8')}</option>
                    </select>
                    <span className="aide-champ" style={{ fontSize: 11, color: tv.textMuted, marginTop: 4, display: 'block' }}>{t('proDash.settings.blocageInfo')}</span>
                  </div>
                )}

                {/* Auto-reply — structure HTML set-toggle-row */}
                <div className="set-toggle-row">
                  <div className="set-toggle-info">
                    <div className="set-toggle-title">{t('proDash.settings.reponseAuto')}</div>
                    <div className="set-toggle-desc">{t('proDash.settings.reponseAutoDesc')}</div>
                  </div>
                </div>
                <div style={{ marginTop: '.65rem' }}>
                  <textarea
                    value={settingsForm.auto_reply_message}
                    readOnly={lectureSeule}
                    onChange={e => setSettingsForm({...settingsForm, auto_reply_message: e.target.value})}
                    placeholder={t('proDash.settings.reponseAutoPlaceholder')}
                    className="set-reponse-ta"
                  />
                </div>

                {!lectureSeule && (
                  <div style={{ display: 'flex', gap: 8, paddingTop: 12 }}>
                    <button onClick={saveSettings} disabled={savingSettings}
                      className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}
                      style={{ opacity: savingSettings ? 0.5 : 1 }}>
                      {savingSettings ? `⏳ ${t('proDash.settings.sauvegarde')}` : `💾 ${t('proDash.settings.enregistrerParametres')}`}
                    </button>
                  </div>
                )}
              </div>
            </div>
            )}

            {/* Visite et démarrage des travaux (artisan et société BTP) : affiché au client dans la recherche et sur la
                fiche. Compte invité dans une société : conditions de la fiche de la société, reçues avec le tableau de
                bord quand il a le droit de la modifier (sinon relues sur la fiche). Artisan et société BTP seulement. */}
            {isV5 && !masquerNonTransmis && (
              <ConditionsInterventionCard
                isV5={isV5}
                lectureSeule={lectureSeule}
                ficheId={idFicheDocuments(artisan)}
                conditionsDeLaSociete={estSousCompteSociete(artisan) && artisan && 'conditions_intervention' in artisan
                  ? ((artisan as { conditions_intervention?: unknown }).conditions_intervention ?? null)
                  : undefined}
              />
            )}

            {/* Zones d'intervention — nouvelle feature matching HTML */}
            {/* Compte invité dans une société : les zones sont celles de la fiche de la société, pas de son compte */}
            {!masquerNonTransmis && (
            <ZonesInterventionCard
              isV5={isV5}
              lectureSeule={lectureSeule}
              artisanId={idFicheDocuments(artisan)}
              pays={paysFiche}
              zonesDeLaSociete={estSousCompteSociete(artisan) ? ((artisan as { intervention_zones?: unknown } | null)?.intervention_zones ?? null) : undefined}
            />
            )}
          </div>
        </div>
      </div>

    </div>
  )
}

