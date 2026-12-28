import { useMemo } from 'react'
import { useOutillage } from '@/hooks/dashboard/useOutillage'
import { responsableDe as responsableDeLOutil } from '@/lib/btp/outillage-ecran'
import type { EntreeEcran } from '../commun/EcranFinal'
import type { RoleEquipe } from '../commun/Etiquettes'
import type { Obra } from '../commun/useObras'
import { usePersonnel } from '../commun/usePersonnel'

export type ResponsableDe = (viaturaId: string) => { nom: string; metier?: RoleEquipe } | undefined

const AUCUNE_OBRA: readonly Obra[] = []

/**
 * Responsable de chaque véhicule, tel que l'écran Outils et véhicules le donne. Un compte qui n'ouvre pas cet écran
 * n'en voit aucun, et une lecture en échec ne dit rien : l'écran Assurances se lit sans lui.
 */
export function useResponsables({ artisan, droits }: Pick<EntreeEcran, 'artisan' | 'droits'>, isPt: boolean): { responsableDe: ResponsableDe; enLecture: boolean } {
  const lire = droits.ouvre('outillage')
  const { contexte, chargement } = useOutillage({ lire })
  const { metierDe, enLecture } = usePersonnel({ artisan, droits }, AUCUNE_OBRA)
  const viaturas = useMemo(() => new Map((contexte?.outils ?? []).map((outil) => [outil.id, outil])), [contexte])
  const responsableDe: ResponsableDe = (viaturaId) => {
    const viatura = viaturas.get(viaturaId)
    const responsable = contexte && viatura && responsableDeLOutil(viatura, contexte, isPt)
    if (!viatura || !responsable || responsable === 'inactif') return undefined
    return { nom: responsable.nom, metier: metierDe(viatura.responsableId) }
  }
  return { responsableDe, enLecture: lire && (chargement || enLecture) }
}
