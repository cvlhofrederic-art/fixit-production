'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useTranslation } from '@/lib/i18n/context'
import { lireRapport, texteDuRapport, type DonneesDuTelephone, type RapportEnregistre } from '@/components/pro-mobile/rapport-enregistre'

const PARTIES = ['introduction', 'travaux_realises', 'observations', 'conclusion'] as const

// Bandeau du rapport rédigé automatiquement pour une intervention (texte du rapport IA, modifiable avant envoi), affiché
// par components/pro-mobile/pages/MobileDocumentsSection.tsx. La page de l'app mobile en gardait une copie inutilisée.
export default function RapportIABandeau({ bookingId, donnees }: Readonly<{ bookingId: string; donnees: DonneesDuTelephone | null }>) {
  const { t } = useTranslation()
  const [rapport, setRapport] = useState<RapportEnregistre | null>(null)
  const [editing, setEditing] = useState(false)
  /** Parties retouchées depuis l'ouverture ; les autres gardent le texte du rapport. */
  const [editData, setEditData] = useState<Partial<Record<(typeof PARTIES)[number], string>>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!bookingId) return
    void lireRapport(bookingId).then((lu) => { setRapport(lu); setEditData({}) })
  }, [bookingId])

  const contenu = texteDuRapport(rapport, donnees)
  if (!contenu?.introduction) return null

  const handleSave = async () => {
    setSaving(true)
    const corrige = { rapport_ia_texte_brut: JSON.stringify({ ...contenu, ...editData }), rapport_ia_source: 'manuel' }
    await supabase.from('bookings').update(corrige).eq('id', bookingId)
    setRapport((lu) => lu && { ...lu, ...corrige })
    setEditing(false)
    setSaving(false)
  }

  return (
    <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-bold text-emerald-700">
          {t('mob.reportText.title')}
        </span>
        <button
          onClick={() => setEditing(!editing)}
          className="text-xs font-semibold text-emerald-600 underline"
        >
          {t(editing ? 'common.close' : 'common.edit')}
        </button>
      </div>
      <p className="text-[11px] text-emerald-600 mb-1">
        {t('mob.reportText.intro')}
      </p>
      {editing && (
        <div className="space-y-2 mt-2">
          {PARTIES.map(field => (
            <div key={field}>
              <label className="text-[10px] font-bold text-gray-500 uppercase">{t(`mob.reportText.${field}`)}</label>
              <textarea
                value={editData[field] ?? contenu[field] ?? ''}
                onChange={e => setEditData(prev => ({ ...prev, [field]: e.target.value }))}
                rows={2}
                className="w-full text-xs border border-gray-200 rounded-lg p-2 mt-0.5 resize-none focus:ring-1 focus:ring-emerald-300 focus:border-emerald-300"
              />
            </div>
          ))}
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full bg-emerald-600 text-white text-xs font-bold py-2 rounded-xl active:scale-95 transition"
            style={{ opacity: saving ? 0.5 : 1 }}
          >
            {saving ? `⏳ ${t('mob.saving')}` : `💾 ${t('mob.reportText.save')}`}
          </button>
        </div>
      )}
    </div>
  )
}
