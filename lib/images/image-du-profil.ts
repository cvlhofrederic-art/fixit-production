import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { redimensionnerImage } from '@/lib/images/redimensionner-image'
import { supabase } from '@/lib/supabase'

/** Colonne de la fiche qui reçoit l'image. */
export type ImageDuProfil = 'profile_photo_url' | 'logo_url'

const MO = 1024 * 1024
const POIDS_MAXIMUM: Readonly<Record<ImageDuProfil, { octets: number; fr: string; pt: string }>> = {
  profile_photo_url: { octets: 10 * MO, fr: 'Photo trop lourde (max 10 Mo)', pt: 'Foto demasiado pesada (máx. 10 MB)' },
  logo_url: { octets: 2 * MO, fr: 'Logo trop lourd (max 2 Mo)', pt: 'Logótipo demasiado pesado (máx. 2 MB)' },
}

/** Pourquoi ce fichier ne peut pas partir ; undefined : il peut. */
export function refusDuFichier(fichier: File, image: ImageDuProfil, isPt: boolean): string | undefined {
  const { octets, fr, pt } = POIDS_MAXIMUM[image]
  if (fichier.size <= octets) return undefined
  return isPt ? pt : fr
}

/**
 * Photo ou logo enregistré tout de suite, ramené à 512 px de côté (lib/images/redimensionner-image.ts) : quelques dizaines
 * de Ko dans Storage, les PDF et la fiche publique. Rend l'adresse enregistrée ; lève le refus, avec son code en `cause` : sans code, il n'est écrit qu'en
 * français par la route.
 */
export async function enregistrerLImage(fichier: File, image: ImageDuProfil, { isPt, montrer }: { isPt: boolean; montrer: (apercu: string) => void }): Promise<string | undefined> {
  const { dataUrl: base64 } = await redimensionnerImage(fichier)
  montrer(base64)
  const token = (await supabase.auth.getSession()).data.session?.access_token
  const res = await fetch('/api/save-logo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ base64, field: image }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(messageRefusDocuments({ message: data.error || (isPt ? 'Erro' : 'Erreur'), code: data.code }, isPt), { cause: data.code })
  return data.url
}

export function messageImageEnregistree(image: ImageDuProfil, isPt: boolean): string {
  if (image === 'logo_url') return isPt ? 'Logótipo guardado!' : 'Logo enregistré !'
  return isPt ? 'Foto guardada!' : 'Photo enregistrée !'
}
