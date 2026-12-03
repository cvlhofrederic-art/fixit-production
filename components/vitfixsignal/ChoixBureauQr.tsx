'use client'

// ── Liste « Bureau » d'un cabinet client (super admin ; écrans E2, E4, E5 et import du plan des bureaux) ─────────────
//
// Bureaux des cabinets (migration 20261119), BROUILLON soumis avant fusion. Une liste déroulante des bureaux proposés
// (ouverts ; E4 : sauf l'actuel), lus par useBureauxCabinetQr :
//   - lecture en cours : « Chargement des bureaux… » (annoncé) ;
//   - base absente (503) : « Fonction pas encore disponible » ; autre échec : le message et « Réessayer » ;
//   - lue : la liste, première option « Choisir… » (valeur vide, jamais un « aucun bureau ») ; aucune proposition : `vide`
//     s'il est donné, sinon rien. E5 (bureau facultatif d'une copropriété) : `premiere` nomme l'option vide (« Aucun bureau »).
// Mêmes composants que les champs voisins (Champ, CLASSES_SAISIE_QR, Encadre, Bouton) : aucun nouveau style. Le choix exigé
// est annoncé (aria-required) ; le contrôle reste celui de l'écran, comme pour la liste « Cabinet » de la même fenêtre.
// EchecLectureBureauxQr (base absente, ou l'échec et « Réessayer ») sert aussi aux options du filtre « Bureau » de E3.

import { Bouton, Champ, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { CLASSES_SAISIE_QR } from '@/components/vitfixsignal/apparence'
import type { LectureBureauxQr } from '@/components/vitfixsignal/useBureauxCabinetQr'
import { TEXTES_GESTION_QR as G, libelleBureauQr, messageErreurBureauQr } from '@/lib/vitfixsignal/affichage-gestion'
import type { BureauResumeQr } from '@/lib/vitfixsignal/bureaux'

export interface PropsChoixBureauQr {
  id: string
  etiquette: string
  aide?: string
  lecture: LectureBureauxQr
  /** Bureaux proposés, dans l'ordre reçu (triés par nom par le serveur). */
  bureaux: readonly BureauResumeQr[]
  /** Id du bureau choisi ; '' : aucun choix. */
  valeur: string
  onChange: (id: string) => void
  /** « Réessayer » après une lecture en échec. */
  onReessayer: () => void
  /** Choix exigé (annoncé aux lecteurs d'écran). */
  requis?: boolean
  disabled?: boolean
  /** Texte quand aucun bureau n'est proposé ; absent : rien n'est affiché. */
  vide?: string
  /** Libellé de l'option vide ; absent : « Choisir… » (E5 : « Aucun bureau », le bureau est facultatif). */
  premiere?: string
}

/** Bureaux non lus : « Fonction pas encore disponible » (503 base_absente), ou l'échec et « Réessayer » ; sinon rien. */
export function EchecLectureBureauxQr({ lecture, onReessayer }: Readonly<{ lecture: LectureBureauxQr; onReessayer: () => void }>) {
  if (lecture.etat === 'indisponible') return <Encadre ton="avertissement">{G.bureaux.indisponible}</Encadre>
  if (lecture.etat !== 'erreur') return null
  return (
    <Encadre ton="erreur">
      <p>{messageErreurBureauQr(lecture.code, true)}</p>
      <div className="mt-2"><Bouton variante="secondaire" petit icone="actualiser" onClick={onReessayer}>{G.reessayer}</Bouton></div>
    </Encadre>
  )
}

export default function ChoixBureauQr({
  id, etiquette, aide, lecture, bureaux, valeur, onChange, onReessayer, requis = false, disabled = false, vide, premiere = G.bureaux.choisir,
}: Readonly<PropsChoixBureauQr>) {
  if (lecture.etat === 'chargement') return <p role="status" className="text-sm text-[#555555]">{G.bureaux.fenetre.chargement}</p>
  if (lecture.etat !== 'pret') return <EchecLectureBureauxQr lecture={lecture} onReessayer={onReessayer} />
  if (bureaux.length === 0) return vide ? <p role="status" className="text-sm text-[#555555]">{vide}</p> : null
  return (
    <Champ id={id} etiquette={etiquette} aide={aide}>
      <select
        id={id} value={valeur} className={CLASSES_SAISIE_QR} disabled={disabled} aria-required={requis || undefined}
        aria-describedby={aide ? `${id}-aide` : undefined} onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{premiere}</option>
        {bureaux.map((b) => <option key={b.id} value={b.id}>{libelleBureauQr(b)}</option>)}
      </select>
    </Champ>
  )
}
