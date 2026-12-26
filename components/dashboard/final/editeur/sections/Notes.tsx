'use client'

import { Plus } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { useCadre } from '../cadre'
import { Section } from '../Section'
import { enUneLigne } from './Garanties'
import { ZoneDeTexte } from './lignes/ZoneDeTexte'

/** Notes imprimées au bas du document. */
export function Notes() {
  const isPt = useLocale() === 'pt'
  const { ed, lecture } = useCadre()
  const { notes, setNotes, langueDoc } = ed
  const ecrites = notes.trim()
  if (lecture && !ecrites) return null
  // Écrite sur le document : dans la langue de la société, même si l'écran est dans l'autre.
  const merci = langueDoc === 'pt' ? 'Obrigado pela sua confiança.' : 'Merci pour votre confiance.'
  const invite = isPt ? 'Uma precisão para o cliente' : 'Une précision pour le client'
  return (
    <Section cle="notes" titre={isPt ? 'NOTAS COMPLEMENTARES' : 'NOTES COMPLÉMENTAIRES'} resume={<span>{ecrites ? enUneLigne(ecrites) : invite}</span>}>
      {!lecture && (
        <div className="oc-sug">
          <button type="button" className="chip" onClick={() => setNotes(ecrites ? `${notes.trimEnd()}\n${merci}` : merci)}>
            <Plus className="i" aria-hidden="true" /><span>{isPt ? 'Obrigado pela confiança' : 'Merci pour votre confiance'}</span>
          </button>
        </div>
      )}
      <ZoneDeTexte
        value={notes} rows={3} aria-label={isPt ? 'Notas complementares' : 'Notes complémentaires'} onChange={(e) => setNotes(e.target.value)} disabled={lecture}
        placeholder={isPt
          ? 'Notas opcionais visíveis pelo cliente (condições particulares, precisões técnicas, etc.)'
          : 'Notes optionnelles visibles par le client (conditions particulières, précisions techniques, etc.)'}
      />
    </Section>
  )
}
