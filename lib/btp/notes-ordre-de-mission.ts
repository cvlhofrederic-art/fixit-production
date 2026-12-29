import { formaterDateCourte } from '@/lib/dates/date-courte'
import type { LangueDocumentBtp } from '@/lib/btp/langue-documents'

/** Ordre de mission reçu par la messagerie (components/dashboard/MessagerieArtisan.tsx, `onProposerDevis`). */
export interface OrdreDeMission {
  titre?: string
  description?: string
  adresse?: string
  date_souhaitee?: string
}

/**
 * Notes du devis d'une société BTP prérempli depuis un ordre de mission (03/12/2026). Elles sont visibles par le client
 * sur le PDF : elles suivent donc la langue des documents de la société (lib/btp/langue-documents.ts), et la date
 * souhaitée y est écrite en jj/mm/aaaa. Cette date n'est pas le début du chantier du devis (« Início da obra ») : elle
 * reste ici, dans les notes. L'artisan garde ses notes d'avant (app/(commun)/pro/dashboard/page.tsx).
 */
export function notesOrdreDeMission(mission: OrdreDeMission, langue: LangueDocumentBtp): string {
  const pt = langue === 'pt'
  const objet = mission.description || mission.titre || ''
  const lignes = [pt ? `Missão: ${objet}` : `Mission : ${objet}`]
  if (mission.adresse) lignes.push(pt ? `Local de intervenção: ${mission.adresse}` : `Lieu d'intervention : ${mission.adresse}`)
  const date = formaterDateCourte(mission.date_souhaitee)
  if (date) lignes.push(pt ? `Data pretendida: ${date}` : `Date souhaitée : ${date}`)
  return lignes.join('\n')
}
