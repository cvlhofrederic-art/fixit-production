'use client'

// ── Panneau de clôture d'un signalement (décision du 07/12/2026) ───────────────────────────────────
//
// Écran : brouillon soumis pour accord. Affiché dans le détail d'un signalement, à la place des boutons de statut,
// après un clic sur « Marquer résolu » ou « Classer sans suite » : rien n'est écrit avant « Confirmer ».
//   - case « Prévenir le déclarant par e-mail », cochée par défaut ;
//   - commentaire facultatif, envoyé tel quel au déclarant (désactivé, et jamais envoyé, si la case est décochée) ;
//   - signalements rattachés encore ouverts, lus à l'ouverture : « Marquer résolu » les clôture avec lui, « Classer
//     sans suite » les laisse ouverts (décision du 07/12/2026) ; sous la phrase, QUI ils sont : une ligne par
//     rattaché (déclarant, bâtiment · étage · lot, numéro). Nombre illisible : phrase générale, sans liste, jamais un
//     zéro inventé ; liste illisible (serveur ancien) : la phrase au bon nombre, sans liste. Pendant la lecture :
//     « Vérification des signalements rattachés… », et « Confirmer » attend (délai borné).
// Composants et classes du socle seulement (Bouton, Champ, Encadre ; case et zone de saisie comme les autres écrans ;
// lignes de la liste comme celles du suivi d'une copropriété).

import { useEffect, useId, useRef, useState } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Bouton, Champ, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { CLASSES_SAISIE_QR } from '@/components/vitfixsignal/apparence'
import { nomDeclarantQr, situationLotQr } from '@/lib/vitfixsignal/affichage'
import { compterRattachesOuvertsQr, type OptionsClotureQr } from '@/lib/vitfixsignal/api'
import {
  COMMENTAIRE_CLOTURE_MAX_QR, TEXTES_PANNEAU_CLOTURE_QR as P, clotureEmporteRattachesQr, longueurCommentaireClotureQr, texteRattachesClotureQr,
  type StatutClotureQr,
} from '@/lib/vitfixsignal/cloture'
import { numeroSignalementQr, type RattacheOuvertQr } from '@/lib/vitfixsignal/types'

/** Attente des rattachés, au plus : au-delà, la phrase générale s'affiche et « Confirmer » se libère. */
const DELAI_RATTACHES_MS = 4000

/** Ce qui a été lu des rattachés : leur nombre (null : illisible) et leur liste (null : illisible ou non rendue). */
interface RattachesLusQr {
  nombre: number | null
  liste: readonly RattacheOuvertQr[] | null
}

const RATTACHES_ILLISIBLES: RattachesLusQr = { nombre: null, liste: null }

export interface PropsPanneauClotureQr {
  signalementId: string
  statut: StatutClotureQr
  jeton: string | null
  /** La demande de clôture est en cours : boutons inactifs. */
  occupe: boolean
  onConfirmer: (choix: OptionsClotureQr) => void
  onRetour: () => void
}

/** Une ligne par rattaché encore ouvert : déclarant, puis « bât. B · étage 4 · lot 12 · n° 6A000000 ». */
function ListeRattachesQr({ rattaches }: Readonly<{ rattaches: readonly RattacheOuvertQr[] }>) {
  return (
    <ul aria-label={P.listeRattaches} className="space-y-2">
      {rattaches.map((r) => {
        const declarant = nomDeclarantQr(r)
        const repere = [situationLotQr(r), remplir(P.numeroRattache, { numero: numeroSignalementQr(r.id) })].filter(Boolean).join(' · ')
        return (
          <li key={r.id} className="rounded-[14px] border-[1.5px] border-[#EFEFEF] bg-[#FAFAFA] px-4 py-3">
            {declarant && <p className="text-base text-[#0D0D0D]">{declarant}</p>}
            <p className="text-sm text-[#555555]">{repere}</p>
          </li>
        )
      })}
    </ul>
  )
}

export default function PanneauClotureQr({ signalementId, statut, jeton, occupe, onConfirmer, onRetour }: Readonly<PropsPanneauClotureQr>) {
  const idTitre = useId()
  const idCommentaire = useId()
  const casePrevenir = useRef<HTMLInputElement>(null)
  const [prevenir, setPrevenir] = useState(true)
  const [commentaire, setCommentaire] = useState('')
  // undefined : lecture en cours.
  const [rattaches, setRattaches] = useState<RattachesLusQr | undefined>(undefined)

  // Le bouton cliqué a disparu : le clavier reprend sur la première commande du panneau.
  useEffect(() => { casePrevenir.current?.focus() }, [])

  useEffect(() => {
    let actif = true
    const poser = (lus: RattachesLusQr) => { if (actif) setRattaches((deja) => deja ?? lus) }
    const minuteur = setTimeout(() => poser(RATTACHES_ILLISIBLES), DELAI_RATTACHES_MS)
    void compterRattachesOuvertsQr(signalementId, jeton).then((r) => poser(r.ok ? { nombre: r.ouverts, liste: r.rattaches } : RATTACHES_ILLISIBLES))
    return () => {
      actif = false
      clearTimeout(minuteur)
    }
  }, [signalementId, jeton])

  const phraseRattaches = rattaches ? texteRattachesClotureQr(rattaches.nombre, statut) : null
  // « Chaque déclarant recevra le même e-mail » ne vaut que si les rattachés sont clôturés aussi.
  const rattachesPrevenus = prevenir && clotureEmporteRattachesQr(statut)
  const liste = rattaches?.liste ?? []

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

      {rattaches === undefined && <p role="status" aria-live="polite" className="text-sm text-[#555555]">{P.verification}</p>}
      {phraseRattaches && <Encadre ton="info">{rattachesPrevenus ? `${phraseRattaches} ${P.rattachesPrevenus}` : phraseRattaches}</Encadre>}
      {phraseRattaches && liste.length > 0 && <ListeRattachesQr rattaches={liste} />}

      <div className="flex flex-wrap gap-2">
        <Bouton
          variante={statut === 'annulee' ? 'danger' : 'principal'} petit disabled={occupe || rattaches === undefined}
          onClick={() => onConfirmer({ prevenirDeclarant: prevenir, commentaire: prevenir ? commentaire : undefined })}
        >
          {occupe ? P.envoi : P.confirmer}
        </Bouton>
        <Bouton variante="discret" petit disabled={occupe} onClick={onRetour}>{P.retour}</Bouton>
      </div>
    </div>
  )
}
