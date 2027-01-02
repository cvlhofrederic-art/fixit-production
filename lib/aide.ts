import type { Country } from '@/lib/config/companyTypes'
import { CONTACT_EMAIL } from '@/lib/constants'

/** Numéro que l'aide cite pour une société : celui de son pays. */
export const NUMERO_SOCIETE: Readonly<Record<Country, string>> = { FR: 'SIRET', PT: 'NIF/NIPC' }

/** Objet de l'e-mail au support, selon le côté (société BTP, artisan, autres rôles) et la langue. */
const OBJET_DEMANDE_SUPPORT = {
  btp: { pt: 'Pedido de assistência: empresa de construção', fr: 'Demande d’assistance — Société BTP' },
  artisan: { pt: 'Pedido de assistência: profissional', fr: 'Demande d’assistance — Artisan' },
  autre: { pt: 'Pedido de assistência', fr: 'Demande d’assistance' },
} as const

/** E-mail prêt à écrire au support, l'objet déjà rempli. Aucun ticket n'existe : rien d'autre n'est envoyé. */
export function lienDuSupport(isPt: boolean, cote: keyof typeof OBJET_DEMANDE_SUPPORT): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(OBJET_DEMANDE_SUPPORT[cote][isPt ? 'pt' : 'fr'])}`
}
