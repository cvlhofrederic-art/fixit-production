'use client'

import { useState } from 'react'
import { FileText, Star } from 'lucide-react'
import { toast } from 'sonner'
import type { CandidatureLue } from '@/lib/marches/candidatures'
import { erreurDeLaBourse } from '@/lib/marches/erreurs'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { annonceurDe, nomDeLEcran } from './textes'
import { useUnSeulEnvoi } from './useUnSeulEnvoi'

const NOTES = [5, 4, 3, 2, 1]
/** Limite de la route. */
const LETTRES_AU_PLUS = 2000

/** Ce qui se choisit et se tape dans la fenêtre. */
export interface SaisieDeLAvis { note: string; commentaire: string }
export const AVIS_VIDE: SaisieDeLAvis = { note: '', commentaire: '' }

interface FenetreEvaluerProps {
  mission: CandidatureLue
  saisie: SaisieDeLAvis
  setSaisie: (saisie: SaisieDeLAvis) => void
  envoyer: (marcheId: string, candidatureId: string, note: number, commentaire: string) => Promise<Response>
  envoyee: () => void
  fermer: () => void
}

/** Avis de la société sur le donneur d'ordre d'une mission gagnée ; il ne se donne qu'une fois. Fermée sans envoyer, la fenêtre garde la saisie. */
export function FenetreEvaluer({ mission, saisie, setSaisie, envoyer, envoyee, fermer }: Readonly<FenetreEvaluerProps>) {
  const isPt = useLocale() === 'pt'
  const { note, commentaire } = saisie
  const [erreur, setErreur] = useState<string>()
  const uneFois = useUnSeulEnvoi()
  const sansNote = isPt ? 'Escolha uma nota.' : 'Choisissez une note.'
  const valider = async () => {
    setErreur(note ? undefined : sansNote)
    if (!note) return
    const reponse = await envoyer(mission.marcheId, mission.id, Number(note), commentaire.trim())
    if (!reponse.ok) {
      const { error } = await reponse.json().catch(() => ({}))
      setErreur(erreurDeLaBourse(typeof error === 'string' ? error : '', isPt))
      return
    }
    toast.success(isPt ? 'Avaliação enviada' : 'Évaluation envoyée')
    envoyee()
  }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={`${isPt ? 'Avaliar' : 'Évaluer'} · ${annonceurDe(mission, isPt)}`} icone={Star} couleur="y"
      action={isPt ? 'Enviar avaliação' : "Envoyer l'évaluation"} erreur={erreur} fermer={fermer} valider={() => uneFois(valider)}
    >
      <Champ
        genre="liste" libelle={isPt ? 'Nota' : 'Note'} icone={Star} couleur="y" required enErreur={erreur === sansNote}
        value={note} onChange={(e) => { setSaisie({ ...saisie, note: e.target.value }); setErreur(undefined) }}
      >
        <option value="">{isPt ? 'Escolher…' : 'Choisir…'}</option>
        {NOTES.map((n) => <option key={n} value={n}>{`${'★'.repeat(n)} ${n}/5`}</option>)}
      </Champ>
      <Champ
        genre="texte" libelle={isPt ? 'Comentário (opcional)' : 'Commentaire (optionnel)'} icone={FileText} couleur="a" rows={4} maxLength={LETTRES_AU_PLUS}
        value={commentaire} onChange={(e) => setSaisie({ ...saisie, commentaire: e.target.value })}
      />
    </Fenetre>
  )
}
