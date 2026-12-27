'use client'

import { useLienDeReservation } from '@/hooks/dashboard/useMonProfil'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'

/** Lien que la société donne à ses clients. */
export default function LienReservation({ artisan }: Readonly<{ artisan: Artisan }>) {
  const isPt = useLocale() === 'pt'
  const { lien, copier, partager } = useLienDeReservation(artisan, isPt)
  return (
    <article className="card pf-card">
      <h2 className="oc-h">{isPt ? 'Ligação de reserva para clientes' : 'Lien de réservation pour les clients'}</h2>
      <div className="rp-row">
        <input type="text" value={lien} readOnly aria-label={isPt ? 'Ligação de reserva' : 'Lien de réservation'} />
        <button className="btn btn-y" type="button" onClick={copier}>{isPt ? 'Copiar' : 'Copier'}</button>
        <button className="btn" type="button" onClick={partager}>{isPt ? 'Partilhar' : 'Partager'}</button>
      </div>
      <small className="cap">
        {isPt ? 'Os clientes marcam visitas e pedidos de orçamento a partir desta ligação.' : 'Les clients prennent rendez-vous et demandent des devis depuis ce lien.'}
      </small>
    </article>
  )
}
