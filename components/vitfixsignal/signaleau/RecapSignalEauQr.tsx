'use client'

// ── Vitfix Signal — constat Signal'Eau : récapitulatif des réponses ───────────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 12. Port de recapHTML et dispVal de la v2 : une carte par étape, « n. titre » et
// « Modifier », puis les réponses des questions affichées (libellé de la question, jamais son identifiant ; réponse
// d'une question masquée non montrée, même gardée — ex. adresse d'une partie qui a coché « même adresse »).
// Étape des signatures : tracée ou non, jamais l'image. Sans onModifier : lecture seule, sans « Modifier » (déclarations
// du résident montrées à la personne invitée avant sa signature, tâche 14, arbitrage 41).

import { Fragment } from 'react'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { parEspaces } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import { remplir } from '@/lib/coproprietaire/textes'
import type { SignaturesConstatDde } from '@/lib/vitfixsignal/constat-dde/pdf'
import {
  champVisibleSignalEau, type ChampSignalEau, type EtapeSignalEau, type ValeursSignalEau,
} from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const TS = T.signature
const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})/

/** Date « aaaa-mm-jj » en « jj/mm/aaaa » (v2 `fr`) ; autre texte rendu tel quel. */
export function dateFrSignalEau(texte: string): string {
  const m = DATE_ISO.exec(texte)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : texte
}

/** Réponse telle qu'affichée (v2 dispVal) ; '' sans réponse. */
function reponseAffichee(champ: ChampSignalEau, v: ValeursSignalEau): string {
  const valeur = v[champ.id]
  const libelle = (option: string): string => champ.options?.find(([cle]) => cle === option)?.[1] ?? option
  if (champ.type === 'check') return valeur === true ? T.recap.oui : ''
  if (Array.isArray(valeur)) return champ.type === 'checks' ? valeur.map(libelle).join(', ') : ''
  if (typeof valeur !== 'string' || valeur.trim() === '') return ''
  if (champ.type === 'radio') return libelle(valeur)
  return champ.type === 'date' ? dateFrSignalEau(valeur) : valeur
}

/** Lignes d'une étape : [clé, question, réponse]. */
function lignes(etape: EtapeSignalEau, v: ValeursSignalEau, signatures: Readonly<SignaturesConstatDde>): [string, string, string][] {
  const reponses = etape.champs
    .filter((champ) => champVisibleSignalEau(champ, v))
    .map((champ): [string, string, string] => [champ.id, champ.libelle, reponseAffichee(champ, v)])
    .filter(([, , reponse]) => reponse !== '')
  if (etape.cle !== 'sign') return reponses
  return [
    ...reponses,
    ...(['A', 'B'] as const).map((partie): [string, string, string] => [
      `signature-${partie}`, remplir(TS.titre, { partie }), signatures[partie] ? TS.signee : TS.vide,
    ]),
  ]
}

export interface PropsRecapSignalEauQr {
  etapes: readonly EtapeSignalEau[]
  valeurs: ValeursSignalEau
  signatures: Readonly<SignaturesConstatDde>
  /** Absent : lecture seule, aucun bouton « Modifier ». */
  onModifier?: (index: number) => void
}

export default function RecapSignalEauQr({ etapes, valeurs, signatures, onModifier }: Readonly<PropsRecapSignalEauQr>) {
  return (
    <div data-recap>
      {etapes.map((etape, index) => {
        if (etape.cle === 'recap') return null
        const reponses = lignes(etape, valeurs, signatures)
        return (
          <div key={etape.cle} className={styles.recap}>
            <div className={styles.rh}>
              <span>{`${index + 1}. ${etape.titre}`}</span>
              {onModifier && (
                <button type="button" className={styles.link} aria-label={`${T.recap.modifier} : ${etape.titre}`} onClick={() => onModifier(index)}>
                  {T.recap.modifier}
                </button>
              )}
            </div>
            {reponses.length > 0 ? (
              <dl>
                {reponses.map(([cle, question, reponse]) => (
                  <Fragment key={cle}>
                    <dt>{question}</dt>
                    <dd>{reponse}</dd>
                  </Fragment>
                ))}
              </dl>
            ) : <p className={parEspaces(styles.muted, styles.small)}>{T.recap.vide}</p>}
          </div>
        )
      })}
    </div>
  )
}
