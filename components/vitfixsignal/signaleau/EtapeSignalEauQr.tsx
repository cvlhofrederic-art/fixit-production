'use client'

// ── Vitfix Signal — constat Signal'Eau : cadre et étape, communs au résident et à la personne invitée ─────────────────
//
// Plan Signal'Eau du 09/12/2026, tâches 12 et 14. Extraits de l'outil du résident (OutilSignalEauQr) pour la page de la
// personne invitée par un lien (PageLienSignalEauQr) :
//   - CadreSignalEauQr : racine aux couleurs du cabinet (habillage.ts), en-tête de la v2 (goutte, « Constat amiable
//     dégât des eaux »), contenu, barre du bas. Dans la page du QR code, l'en-tête n'est pas un titre (la page a le
//     sien) ; sur la page de la personne invitée, c'est le titre de la page (h1) ;
//   - EtapeSignalEauQr : navigation entre les étapes, progression, titre de l'étape (focus géré par l'écran : id
//     `<idBase>-titre`), puis ses questions affichées (ChampSignalEauQr). Le reste de l'écran (signatures,
//     récapitulatif, envoi) reste au composant qui l'affiche.

import type { CSSProperties, ReactNode, Ref } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import ChampSignalEauQr, { parEspaces, type ValeurSignalEau } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import { styleHabillageSignalEau } from '@/components/vitfixsignal/signaleau/habillage'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import type { HabillageSignalEauQr } from '@/lib/vitfixsignal/constat-dde/reglage'
import { champVisibleSignalEau, type EtapeSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

/** Goutte de l'en-tête et de l'accueil (v2, symbole « drop »), à la couleur principale. */
export const GOUTTE_SIGNALEAU = (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 2.5C12 2.5 5 10.2 5 14.8a7 7 0 0 0 14 0C19 10.2 12 2.5 12 2.5z" fill="currentColor" />
    <path d="M8.6 14.6a3.5 3.5 0 0 0 2.6 3.4" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
)

export interface PropsCadreSignalEauQr {
  /** Couleurs du cabinet ; null : celles de l'outil. */
  habillage: HabillageSignalEauQr
  /** L'en-tête est le titre de la page (h1) : page de la personne invitée, qui n'en a pas d'autre. */
  titrePage?: boolean
  /** Barre du bas (boutons des étapes), hors du contenu. */
  barre?: ReactNode
  children: ReactNode
}

export function CadreSignalEauQr({ habillage, titrePage = false, barre = null, children }: Readonly<PropsCadreSignalEauQr>) {
  const Nom = titrePage ? 'h1' : 'div'
  return (
    <div className={styles.app} style={styleHabillageSignalEau(habillage)} data-signaleau="">
      <header className={styles.top}>
        <div className={styles.appId}>
          {GOUTTE_SIGNALEAU}
          <Nom className={styles.name}>{T.entete.nom}<span>{T.entete.complement}</span></Nom>
        </div>
      </header>
      <div className={styles.main}>{children}</div>
      {barre}
    </div>
  )
}

export interface PropsEtapeSignalEauQr {
  etapes: readonly EtapeSignalEau[]
  /** Index de l'étape affichée. */
  etape: number
  valeurs: ValeursSignalEau
  /** Préfixe des identifiants (useId de l'écran) ; le titre de l'étape a l'identifiant `<idBase>-titre`. */
  idBase: string
  /** Champs où une image vient d'être collée (refusée, expliquée sous le champ). */
  refus: Readonly<Record<string, boolean>>
  onChange: (id: string, valeur: ValeurSignalEau) => void
  /** Aller à une étape (points de la navigation). */
  onAller: (index: number) => void
  refTitre?: Ref<HTMLHeadingElement>
  /** Entre le titre de l'étape et ses questions. */
  avantChamps?: ReactNode
}

export default function EtapeSignalEauQr({
  etapes, etape, valeurs, idBase, refus, onChange, onAller, refTitre, avantChamps = null,
}: Readonly<PropsEtapeSignalEauQr>) {
  const courante = etapes[etape]
  return (
    <>
      <nav aria-label={T.etapes.navigation}>
        <ol className={styles.dots}>
          {etapes.map((e, j) => (
            <li key={e.cle}>
              <button
                type="button" className={parEspaces(j === etape && styles.cur, j < etape && styles.done)}
                aria-label={remplir(T.etapes.aller, { n: j + 1, titre: e.titre })} aria-current={j === etape ? 'step' : undefined}
                onClick={() => onAller(j)}
              >
                <span aria-hidden="true">{j + 1}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className={styles.progress} aria-hidden="true" style={{ '--se-progression': `${Math.round(((etape + 1) / etapes.length) * 100)}%` } as CSSProperties}>
        <i />
      </div>
      <div className={styles.stephead}>
        <span>{remplir(T.etapes.progression, { n: etape + 1, total: etapes.length })}</span>
        {courante.partie && <span className={parEspaces(styles.pill, courante.partie === 'B' && styles.b)} aria-hidden="true">{courante.partie}</span>}
      </div>
      <h2 ref={refTitre} id={`${idBase}-titre`} tabIndex={-1}>{courante.titre}</h2>
      {(courante.sousTitre || etape === 0) && <p className={styles.sub}>{courante.sousTitre ?? T.etapes.facultatif}</p>}
      {avantChamps}
      <div className={styles.fields}>
        {courante.champs.filter((c) => champVisibleSignalEau(c, valeurs)).map((champ) => (
          <ChampSignalEauQr key={champ.id} champ={champ} idBase={idBase} valeurs={valeurs} imageRefusee={refus[champ.id] === true} onChange={onChange} />
        ))}
      </div>
    </>
  )
}
