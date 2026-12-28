'use client'

// Export comptable de l'onglet Documents de l'appli des artisans : le fichier FEC de leurs factures et de leurs dépenses
// (lib/documents/export-fec.ts). Les factures sont relues au moment du clic ; si la base ne répond pas, aucun fichier :
// une comptabilité incomplète tromperait plus qu'un refus.

import { useState } from 'react'
import { toast } from 'sonner'
import { cleDesDepenses } from '@/hooks/dashboard/useComptabilite'
import { cleDate } from '@/lib/agenda/dates'
import { fichierFec, type DepenseAExporter } from '@/lib/documents/export-fec'
import { relireLesFactures, type LectureDesFactures } from './useRecettesDesFactures'

interface ExportComptableProps {
  fiche: { id?: string; company_name?: string } | null
  nombreFactures: number
  lectureFactures: LectureDesFactures
  locale: string
  t: (cle: string) => string
}

function depensesDe(idFiche: string | undefined): DepenseAExporter[] {
  const lues: unknown = JSON.parse(localStorage.getItem(cleDesDepenses(idFiche)) || '[]')
  return Array.isArray(lues) ? lues.filter(Boolean) : []
}

/** Sans accent ni signe : un nom que tout téléphone et tout logiciel de comptabilité accepte. */
const nomDuFichier = (societe: string | undefined): string => {
  const mots = (societe ?? '').normalize('NFD').replaceAll(/[\u0300-\u036f]/g, '').split(/\W+/).filter(Boolean)
  return `FEC_${mots.join('_') || 'artisan'}_${cleDate(new Date())}.txt`
}

function enregistrer(nom: string, contenu: string): void {
  const url = URL.createObjectURL(new Blob([contenu], { type: 'text/plain;charset=utf-8' }))
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nom
  document.body.appendChild(lien)
  lien.click()
  lien.remove()
  URL.revokeObjectURL(url)
}

export default function ExportComptable({ fiche, nombreFactures, lectureFactures, locale, t }: Readonly<ExportComptableProps>) {
  const [enCours, setEnCours] = useState(false)

  const telecharger = async () => {
    setEnCours(true)
    try {
      const factures = await relireLesFactures(fiche?.id)
      if (!factures) {
        toast.error(t('mob.fecNotRead'))
        return
      }
      const { contenu, ecritures, ecartees } = fichierFec(factures, depensesDe(fiche?.id))
      if (ecritures > 0) enregistrer(nomDuFichier(fiche?.company_name), contenu)
      else toast.warning(t('mob.fecEmpty'))
      if (ecartees > 0) toast.warning(t('mob.fecLeftOut').replace('{n}', String(ecartees)))
    } catch (erreur) {
      console.warn('[pro/mobile] export comptable :', erreur)
      toast.error(t('mob.fecNotRead'))
    } finally {
      setEnCours(false)
    }
  }

  const nombreEnMots = () => {
    if (nombreFactures === 0 && lectureFactures === 'en échec') return t('mob.invoicesNotLoaded')
    if (nombreFactures === 0 && lectureFactures === 'en cours') return ''
    // Zéro prend le singulier en français, le pluriel en portugais.
    const auPluriel = nombreFactures > 1 || (nombreFactures === 0 && locale === 'pt')
    return `${nombreFactures} ${t(auPluriel ? 'mob.invoicesIssued' : 'mob.invoiceIssued')}`
  }

  return (
    <div>
      <div className="text-sm font-bold text-gray-700 mb-3">📊 {t('mob.fecSection')}</div>
      <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center text-lg">📊</div>
          <div className="flex-1">
            <div className="font-semibold text-sm text-gray-900">{t('mob.fecTitle')}</div>
            <div className="text-xs text-gray-500 mt-0.5">{t('mob.fecLaw')}</div>
          </div>
        </div>
        <p className="text-xs text-gray-500 mb-3">{t('mob.fecIntro')}</p>
        <button
          onClick={() => { void telecharger() }}
          disabled={enCours}
          className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold text-sm active:scale-95 transition disabled:opacity-60"
        >
          📥 {t('mob.fecDownload')}
        </button>
        <div className="text-[10px] text-gray-500 text-center mt-2">
          {[nombreEnMots(), t('mob.fecFormat')].filter(Boolean).join(' · ')}
        </div>
      </div>
    </div>
  )
}
