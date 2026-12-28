'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { annoncer, type Annonce } from './annonce'

export interface SettingsForm {
  company_name: string
  email: string
  phone: string
  bio: string
  auto_reply_message: string
  auto_block_duration_minutes: number
  zone_radius_km: number
  // BTP — champs légaux (issus du Kbis, saisie manuelle pour l'instant)
  rcs_number: string
  ape_code: string
  share_capital: string
  tva_intra: string
  // BTP — Assurance & Médiateur
  insurance_name: string
  insurance_number: string
  insurance_coverage: string
  insurance_type: string
  insurance_expiry: string
  mediator_name: string
  mediator_url: string
}

const DEFAULT_SETTINGS: SettingsForm = {
  company_name: '', email: '', phone: '', bio: '',
  auto_reply_message: '', auto_block_duration_minutes: 240, zone_radius_km: 30,
  rcs_number: '', ape_code: '', share_capital: '', tva_intra: '',
  insurance_name: '', insurance_number: '', insurance_coverage: '', insurance_type: '', insurance_expiry: '',
  mediator_name: '', mediator_url: '',
}

/** `refus` : session perdue ou refus du serveur, que l'ancien design dit dans une fenêtre du navigateur. */
export type AnnonceDeLaFiche = Annonce & { refus?: true }

/** Champs dont la valeur diffère de la référence (fiche telle que chargée, puis dernier enregistrement). */
function champsModifies(champs: SettingsForm, reference: SettingsForm): Partial<SettingsForm> {
  return Object.fromEntries(
    (Object.keys(champs) as Array<keyof SettingsForm>)
      .filter((cle) => champs[cle] !== reference[cle])
      .map((cle) => [cle, champs[cle]]),
  ) as Partial<SettingsForm>
}

export function useSettings(
  artisan: any,
  setArtisan: (a: any) => void,
  isPt: boolean,
  t: (key: string) => string,
) {
  const [settingsForm, setSettingsForm] = useState<SettingsForm>(DEFAULT_SETTINGS)
  const [savingSettings, setSavingSettings] = useState(false)
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null)
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<string>('')
  const [profilePhotoUploading, setProfilePhotoUploading] = useState(false)
  const [uploadMsg, setUploadMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  // Valeurs de la fiche au chargement, puis après chaque enregistrement (null : formulaire jamais chargé). Seuls les champs
  // changés depuis partent : un formulaire chargé une fois ne réécrit plus ce qui a été enregistré entre-temps (assurance
  // d'une attestation déposée dans Conformité, présentation ou nom changés par Fixy), ni l'e-mail des devis par celui de
  // connexion.
  const valeursEnregistrees = useRef<SettingsForm | null>(null)
  // Les mêmes telles qu'affichées : l'e-mail de connexion, proposé à une fiche sans e-mail, n'est pas une saisie.
  const [valeursAffichees, setValeursAffichees] = useState<SettingsForm | null>(null)
  const [emailDeLaFiche, setEmailDeLaFiche] = useState('')
  // Un logo, une photo ou des zones enregistrés pendant l'envoi de la fiche y sont déjà quand la réponse arrive.
  const derniereFiche = useRef(artisan)
  useEffect(() => { derniereFiche.current = artisan }, [artisan])

  /** Enregistre les champs changés, et rend ce qu'il y a à en dire. */
  const enregistrerLaFiche = useCallback(async (): Promise<AnnonceDeLaFiche | undefined> => {
    if (!artisan) return undefined
    setSavingSettings(true)
    try {
      const champs: SettingsForm = {
        company_name: settingsForm.company_name,
        bio: settingsForm.bio,
        phone: settingsForm.phone,
        email: settingsForm.email,
        auto_reply_message: settingsForm.auto_reply_message,
        auto_block_duration_minutes: settingsForm.auto_block_duration_minutes,
        zone_radius_km: settingsForm.zone_radius_km,
        rcs_number: settingsForm.rcs_number,
        ape_code: settingsForm.ape_code,
        share_capital: settingsForm.share_capital,
        tva_intra: settingsForm.tva_intra,
        insurance_name: settingsForm.insurance_name,
        insurance_number: settingsForm.insurance_number,
        insurance_coverage: settingsForm.insurance_coverage,
        insurance_type: settingsForm.insurance_type,
        insurance_expiry: settingsForm.insurance_expiry,
        mediator_name: settingsForm.mediator_name,
        mediator_url: settingsForm.mediator_url,
      }
      const reference = valeursEnregistrees.current
      // Formulaire jamais chargé depuis la fiche : ses 18 champs partiraient, vides, par-dessus elle. Rien n'est envoyé.
      if (!reference) return { type: 'error', text: t('proDash.alerts.cantSave') }
      const aEnregistrer = champsModifies(champs, reference)
      if (Object.keys(aEnregistrer).length === 0) {
        // Rien de changé : la fiche est déjà à jour
        return { type: 'success', text: t('proDash.alerts.profileUpdated') }
      }

      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token
      if (!token) return { type: 'error', text: t('proDash.alerts.sessionExpired'), refus: true }

      const res = await authFetch('/api/artisan-settings', token, {
        method: 'POST',
        body: JSON.stringify(aEnregistrer),
      })
      const json = await res.json()
      // Refus d'un compte invit\u00e9 (r\u00f4le sans droit sur la fiche, soci\u00e9t\u00e9 non r\u00e9solue) : dans la langue de l'\u00e9cran.
      const motif = json.code ? messageRefusDocuments({ message: json.error || '', code: json.code }, isPt) : json.error
      if (!res.ok) return { type: 'error', text: `\u274c ${t('proDash.alerts.error')}: ${motif || t('proDash.alerts.cantSave')}`, refus: true, statut: json.code ? undefined : res.status }

      valeursEnregistrees.current = { ...reference, ...aEnregistrer }
      setValeursAffichees((avant) => avant && { ...avant, ...aEnregistrer })
      setEmailDeLaFiche((avant) => aEnregistrer.email ?? avant)
      setArtisan({
        ...derniereFiche.current,
        ...aEnregistrer,
        ...(json.slug ? { slug: json.slug } : {}),
      })
      if (json.partial && json.warning) return { type: 'warning', text: `${t('proDash.alerts.partialSave')}: ${json.warning}`, statut: res.status }
      return { type: 'success', text: t('proDash.alerts.profileUpdated') }
    } catch (erreur) {
      console.error('[profil] enregistrement impossible :', erreur)
      return { type: 'error', text: t('proDash.alerts.networkError') }
    } finally {
      setSavingSettings(false)
    }
  }, [artisan, settingsForm, setArtisan, t, isPt])

  const saveSettings = useCallback(async () => {
    const annonce = await enregistrerLaFiche()
    if (annonce?.refus) alert(annonce.text)
    else if (annonce) annoncer(annonce)
  }, [enregistrerLaFiche])

  const uploadDocument = useCallback(async (
    file: File,
    folder: 'profiles' | 'kbis' | 'insurance' | 'logos',
    field: 'profile_photo_url' | 'kbis_url' | 'insurance_url' | 'logo_url',
    setUploading: (v: boolean) => void,
  ) => {
    if (!artisan) return
    setUploading(true)
    setUploadMsg(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const bucketMap: Record<string, string> = { profiles: 'profile-photos', logos: 'profile-photos' }
      fd.append('bucket', bucketMap[folder] || 'artisan-documents')
      fd.append('folder', folder)
      fd.append('artisan_id', artisan.id)
      fd.append('field', field)
      const token = (await supabase.auth.getSession()).data.session?.access_token
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: fd,
        headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      })
      const data = await res.json()
      if (!res.ok) throw new Error(messageRefusDocuments({ message: data.error || 'Erreur upload', code: data.code }, isPt))
      setArtisan({ ...artisan, [field]: data.url })
      setUploadMsg({ type: 'success', text: isPt ? '\u2705 Documento atualizado com sucesso!' : '\u2705 Document mis \u00e0 jour avec succ\u00e8s !' })
    } catch (err: any) {
      setUploadMsg({ type: 'error', text: `\u274c ${err.message}` })
    } finally {
      setUploading(false)
    }
  }, [artisan, setArtisan, isPt])

  /** Formulaire rempli depuis la fiche : à l'ouverture, puis quand Fixy l'a changée ; la saisie en cours reste. */
  const initSettingsForm = useCallback((artisanData: any, userEmail: string) => {
    const cleanBio = (artisanData.bio || '').replace(/\s*<!--DS:[\s\S]*?-->/, '').trim()
    const formulaire: SettingsForm = {
      company_name: artisanData.company_name || '',
      // L'e-mail professionnel enregistré dans le profil d'abord : partir de l'adresse de connexion le remplaçait à
      // chaque enregistrement des réglages (devis, factures, fiche publique). L'adresse de connexion ne sert que de
      // valeur de départ pour un profil sans e-mail.
      email: artisanData.email || userEmail || '',
      // Jamais de numéro par défaut : un profil sans téléphone garde un champ vide. Un numéro de repli serait
      // écrit dans profiles_artisan au premier enregistrement des réglages, puis repris sur les devis, les
      // factures et la fiche publique.
      phone: artisanData.phone || '',
      bio: cleanBio,
      auto_reply_message: artisanData.auto_reply_message || '',
      auto_block_duration_minutes: artisanData.auto_block_duration_minutes || 240,
      zone_radius_km: artisanData.zone_radius_km || 30,
      rcs_number: artisanData.rcs_number || '',
      ape_code: artisanData.ape_code || '',
      share_capital: artisanData.share_capital || '',
      tva_intra: artisanData.tva_intra || '',
      insurance_name: artisanData.insurance_name || '',
      insurance_number: artisanData.insurance_number || '',
      insurance_coverage: artisanData.insurance_coverage || '',
      insurance_type: artisanData.insurance_type || '',
      insurance_expiry: artisanData.insurance_expiry || '',
      mediator_name: artisanData.mediator_name || '',
      mediator_url: artisanData.mediator_url || '',
    }
    // La référence garde l'e-mail de la fiche, celui des devis et factures. Une fiche sans e-mail affiche celui de
    // connexion, qui est alors enregistré au premier clic, comme avant (la référence garde l'e-mail vide de la fiche).
    const avant = valeursEnregistrees.current
    valeursEnregistrees.current = { ...formulaire, email: artisanData.email || '' }
    // Fiche changée par Fixy : relue sans l'e-mail de connexion, qui reste proposé.
    setValeursAffichees((affichees) => ({ ...formulaire, email: formulaire.email || affichees?.email || '' }))
    setEmailDeLaFiche(artisanData.email || '')
    setSettingsForm(saisi => (avant ? { ...formulaire, ...champsModifies(saisi, avant) } : formulaire))
  }, [])

  const champsChanges = valeursAffichees && Object.keys(champsModifies(settingsForm, valeursAffichees)) as Array<keyof SettingsForm>

  return {
    settingsForm, setSettingsForm,
    /** Champs saisis et pas encore enregistrés ; null tant que la fiche n'a pas été lue. Effacer l'e-mail proposé rend celui de la fiche. */
    champsNonEnregistres: champsChanges && champsChanges.filter((cle) => cle !== 'email' || settingsForm.email !== emailDeLaFiche),
    savingSettings,
    profilePhotoFile, setProfilePhotoFile,
    profilePhotoPreview, setProfilePhotoPreview,
    profilePhotoUploading, setProfilePhotoUploading,
    uploadMsg, setUploadMsg,
    saveSettings, enregistrerLaFiche, uploadDocument, initSettingsForm,
  }
}
