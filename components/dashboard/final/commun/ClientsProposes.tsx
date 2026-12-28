'use client'

import { useClients } from '@/hooks/dashboard/useClients'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'

/** Noms de la base clients, proposés dans un `Champ` qui reste libre. Lus quand le champ s'affiche, pour un compte qui ouvre l'écran Clients. */
export function ClientsProposes({ artisan }: Readonly<{ artisan: Artisan }>) {
  const locale = useLocale()
  const { clients } = useClients({ artisan, orgRole: 'pro_societe' })
  const noms = new Set(clients.flatMap(({ name }) => name?.trim() || []))
  return [...noms].sort((a, b) => a.localeCompare(b, locale)).map((nom) => <option key={nom} value={nom} />)
}
