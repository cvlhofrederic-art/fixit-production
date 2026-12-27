'use client'

import { toast } from 'sonner'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { useTranslation } from '@/lib/i18n/context'
import { fichePortugaise } from '@/lib/numerotation-prefixes'
import type { Artisan } from '@/lib/types'
import { getProfilePath } from '@/lib/utils'

/**
 * Fiche publique de la société pour un compte invité (son propre compte n'a pas de fiche), la sienne pour les autres.
 * Fiche en portugais : sa page portugaise (/pt/empresa/ pour une société, /pt/profissional/ sinon), car /artisan/<…>
 * renvoie toujours vers la fiche française (next.config). Sans adresse publique (le salarié de terrain ne la reçoit
 * pas), l'identifiant de la fiche : la page le lit, et redirige vers l'adresse quand la fiche en a une.
 */
export function lienDeReservation(artisan: Artisan): string {
  const idFiche = idFicheDocuments(artisan)
  const cheminReservation = fichePortugaise(artisan)
    ? getProfilePath({ slug: artisan?.slug, id: idFiche ?? '', legal_form: artisan?.legal_form }, 'pt')
    : `/artisan/${artisan?.slug || idFiche || ''}`
  return `${process.env.NEXT_PUBLIC_APP_URL || 'https://vitfix.io'}${cheminReservation}`
}

/** Lien que la société donne à ses clients : le copier, le partager. */
export function useLienDeReservation(artisan: Artisan, isPt: boolean) {
  const { t } = useTranslation()
  const lien = lienDeReservation(artisan)
  // « Lien copié » seulement si le presse-papiers a pris le lien : un refus (page sans focus, permission refusée) est
  // dit, plutôt qu'une copie annoncée qui n'a pas eu lieu.
  const copier = () => {
    navigator.clipboard.writeText(lien).then(
      () => toast.success(t('proDash.settings.lienCopie')),
      () => toast.error(isPt ? 'Não foi possível copiar a ligação' : 'Impossible de copier le lien'),
    )
  }
  const partager = () => {
    if (!navigator.share) { copier(); return }
    // Partage annulé (AbortError) : rien à dire ; partage refusé par le navigateur : le lien est copié.
    navigator.share({ url: lien }).catch((err: unknown) => { if ((err as Error)?.name !== 'AbortError') copier() })
  }
  return { lien, copier, partager }
}
