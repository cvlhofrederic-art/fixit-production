/** Aides des essais de « Mon profil », ancien et nouvel écran : fiche d'essai, et serveur simulé qui garde ce qui part. */
import { act } from '@testing-library/react'
import { vi } from 'vitest'
import type { SettingsForm } from '@/hooks/dashboard/useSettings'
import type { Artisan } from '@/lib/types'

/** Champs de la fiche, tous remplis de valeurs fictives. */
export const FORMULAIRE: SettingsForm = {
  company_name: 'Construções Exemplo, Lda', email: 'geral@exemplo.test', phone: '+351 200 000 000', bio: 'Obras de exemplo.',
  auto_block_duration_minutes: 240, auto_reply_message: 'Resposta de exemplo.', zone_radius_km: 30, rcs_number: 'RC-0000',
  ape_code: '00000', share_capital: '5 000', tva_intra: 'PT000000000', insurance_name: 'Seguradora de exemplo',
  insurance_number: 'AP-0000', insurance_coverage: 'Portugal continental', insurance_type: 'rc_pro', insurance_expiry: '',
  mediator_name: 'Centro de exemplo', mediator_url: 'https://exemplo.test',
}

/** Fiche d'une société portugaise, ouverte par son gérant. */
export const GERANT = {
  id: 'fiche-societe', user_id: 'compte-gerant', slug: 'construcoes-exemplo', categories: [], language: 'pt', legal_form: 'Lda.', ...FORMULAIRE,
} as unknown as Artisan

/** Un virement actif, et rien d'autre (IBAN fictif). */
export const MODES = [
  { type: 'virement', iban: 'PT50000000000000000000000', bic: 'EXEMPTPL', titulaire: 'Titular de exemplo', actif: true },
  { type: 'stripe', lien: '', actif: false },
  { type: 'cheque', ordre: '', actif: false },
  { type: 'especes', actif: false },
  { type: 'autre', description: '', actif: false },
]

export interface Envoi {
  adresse: string
  corps: unknown
}

type Reponse = { statut?: number; corps?: unknown } | 'coupure'

/** Serveur de « Mon profil » : ce qu'il rend pour chaque adresse, et ce que l'écran lui envoie, dans l'ordre. */
export function serveurDuProfil({ paiement = {}, envois = {} }: { paiement?: Reponse; envois?: Record<string, Reponse> } = {}): Envoi[] {
  const recus: Envoi[] = []
  const rendre = (reponse: Reponse): Promise<Response> => (reponse === 'coupure'
    ? Promise.reject(new TypeError('Failed to fetch'))
    : Promise.resolve(Response.json(reponse.corps ?? {}, { status: reponse.statut ?? 200 })))
  vi.stubGlobal('fetch', vi.fn((entree: RequestInfo | URL, init?: RequestInit) => {
    const adresse = String(entree)
    if (init?.method === 'POST') {
      recus.push({ adresse, corps: JSON.parse(String(init.body)) })
      return rendre(envois[adresse] ?? {})
    }
    if (!adresse.includes('/api/artisan-payment-info')) return rendre({})
    const lue = { paiement_modes: MODES, paiement_mention_devis: true, paiement_mention_facture: false }
    return rendre(paiement === 'coupure' ? paiement : { corps: lue, ...paiement })
  }))
  return recus
}

/** Laisse finir les lectures et les envois. */
export const laisserFinir = () => act(async () => { await new Promise((resoudre) => setTimeout(resoudre, 30)) })

/** Photo ou logo choisi : `octets` seulement annoncés, pour ne pas les fabriquer. */
export function image(octets = 1000): File {
  const fichier = new File(['image'], 'exemplo.png', { type: 'image/png' })
  Object.defineProperty(fichier, 'size', { value: octets })
  return fichier
}
