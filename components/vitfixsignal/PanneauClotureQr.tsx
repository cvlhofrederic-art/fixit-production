'use client'

// ── Panneau de clôture d'un signalement (décision du 07/12/2026) ───────────────────────────────────
//
// BROUILLON d'écran, à valider par le référent métier. Affiché dans le détail d'un signalement, à la place des boutons
// de statut, après un clic sur « Marquer résolu » ou « Classer sans suite » : rien n'est écrit avant « Confirmer ».
//   - case « Prévenir le déclarant par e-mail », cochée par défaut ;
//   - commentaire facultatif, envoyé tel quel au déclarant (désactivé, et jamais envoyé, si la case est décochée) ;
//   - signalements rattachés encore ouverts : leur nombre (lu à l'ouverture), clôturés par la même demande ; nombre
//     illisible : phrase générale, jamais un zéro inventé. Tant qu'il n'est pas lu, « Confirmer » attend (délai borné).
// Composants et classes du socle seulement (Bouton, Champ, Encadre ; case et zone de saisie comme les autres écrans).

import { useEffect, useId, useRef, useState } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Bouton, Champ, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { CLASSES_SAISIE_QR } from '@/components/vitfixsignal/apparence'
import { compterRattachesOuvertsQr, type OptionsClotureQr } from '@/lib/vitfixsignal/api'
import {
  COMMENTAIRE_CLOTURE_MAX_QR, TEXTES_PANNEAU_CLOTURE_QR as P, longueurCommentaireClotureQr, texteRattachesClotureQr, type StatutClotureQr,
} from '@/lib/vitfixsignal/cloture'

/** Attente du nombre de rattachés, au plus : au-delà, la phrase générale s'affiche et « Confirmer » se libère. */
const DELAI_RATTACHES_MS = 4000

export interface PropsPanneauClotureQr {
  signalementId: string
  statut: StatutClotureQr
  jeton: string | null
  /** La demande de clôture est en cours : boutons inactifs. */
  occupe: boolean
  onConfirmer: (choix: OptionsClotureQr) => void
  onRetour: () => void
}

export default function PanneauClotureQr({ signalementId, statut, jeton, occupe, onConfirmer, onRetour }: Readonly<PropsPanneauClotureQr>) {
  const idTitre = useId()
  const idCommentaire = useId()
  const casePrevenir = useRef<HTMLInputElement>(null)
  const [prevenir, setPrevenir] = useState(true)
  const [commentaire, setCommentaire] = useState('')
  // undefined : lecture en cours ; null : nombre illisible ; sinon le nombre de rattachés encore ouverts.
  const [rattaches, setRattaches] = useState<number | null | undefined>(undefined)

  // Le bouton cliqué a disparu : le clavier reprend sur la première commande du panneau.
  useEffect(() => { casePrevenir.current?.focus() }, [])

  useEffect(() => {
    let actif = true
    const poser = (nombre: number | null) => { if (actif) setRattaches((deja) => (deja === undefined ? nombre : deja)) }
    const minuteur = setTimeout(() => poser(null), DELAI_RATTACHES_MS)
    void compterRattachesOuvertsQr(signalementId, jeton).then((r) => poser(r.ok ? r.ouverts : null))
    return () => {
      actif = false
      clearTimeout(minuteur)
    }
  }, [signalementId, jeton])

  const phraseRattaches = rattaches === undefined ? null : texteRattachesClotureQr(rattaches)

  return (
    <div role="group" aria-labelledby={idTitre} className="space-y-3 border-t border-[#EFEFEF] pt-4">
      <p id={idTitre} className="text-base font-semibold text-[#0D0D0D]">{P.titres[statut]}</p>

      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-base text-[#0D0D0D]">
        <input
          ref={casePrevenir} type="checkbox" checked={prevenir} disabled={occupe} className="h-5 w-5 shrink-0 accent-[#0D0D0D]"
          onChange={(e) => setPrevenir(e.target.checked)}
        />
        <span>{P.prevenir}</span>
      </label>

      <div>
        <Champ id={idCommentaire} etiquette={P.commentaire} aide={P.aideCommentaire}>
          <textarea
            id={idCommentaire} value={commentaire} rows={4} maxLength={COMMENTAIRE_CLOTURE_MAX_QR} disabled={!prevenir || occupe}
            className={`${CLASSES_SAISIE_QR} resize-y disabled:cursor-not-allowed disabled:opacity-60`}
            aria-describedby={`${idCommentaire}-aide`}
            onChange={(e) => setCommentaire(e.target.value)}
          />
        </Champ>
        <p className="mt-1 text-right text-sm text-[#555555]">
          {remplir(P.compteur, { n: longueurCommentaireClotureQr(commentaire), max: COMMENTAIRE_CLOTURE_MAX_QR })}
        </p>
      </div>

      {phraseRattaches && <Encadre ton="info">{prevenir ? `${phraseRattaches} ${P.rattachesPrevenus}` : phraseRattaches}</Encadre>}

      <div className="flex flex-wrap gap-2">
        <Bouton
          variante={statut === 'annulee' ? 'danger' : 'principal'} petit disabled={occupe || rattaches === undefined}
          onClick={() => onConfirmer({ prevenirDeclarant: prevenir, commentaire: prevenir ? commentaire : undefined })}
        >
          {occupe ? '…' : P.confirmer}
        </Bouton>
        <Bouton variante="discret" petit disabled={occupe} onClick={onRetour}>{P.retour}</Bouton>
      </div>
    </div>
  )
}
