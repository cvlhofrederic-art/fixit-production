'use client'

// ── Signalements déjà faits au même endroit : liste et choix « même problème / autre problème » ──
//
// Demande du 06/11/2026. Montré sous la zone des parties communes quand le serveur en a trouvé (au plus 5,
// du plus récent au plus ancien) : numéro, type, zone, jour et heure (décision du 07/12/2026), statut, rien d'autre. Sur chaque ligne, « C'est le
// même problème » (bouton à bascule, aria-pressed) ; sous la liste, « C'est un autre problème ». Le choix est résumé
// dans une région annoncée aux lecteurs d'écran et n'empêche jamais l'envoi. Composants du socle UI seulement.
// L'apparition de la liste est annoncée par une région vivante invisible à l'écran, rendue en permanence, même sans
// liste : une région créée en même temps que son contenu n'est pas lue. La liste arrive après une pause de frappe
// et le réseau, souvent quand le focus est déjà sur le champ suivant.

import { useId } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { quandSemblableQr } from '@/lib/vitfixsignal/semblables'
import type { LangueSignalementQr, SignalementSemblableQr } from '@/lib/vitfixsignal/types'
import type { TextesSignalementQr } from '@/lib/vitfixsignal/textes'
import { Bouton, Carte } from '@/components/coproprietaire-dashboard/ui'

export type ChoixSemblableQr = { type: 'meme'; numero: string } | { type: 'autre' } | null

export interface PropsSignalementsSemblablesQr {
  semblables: readonly SignalementSemblableQr[]
  choix: ChoixSemblableQr
  onChoisir: (choix: ChoixSemblableQr) => void
  langue: LangueSignalementQr
  tq: TextesSignalementQr
}

function resumeChoix(
  choix: ChoixSemblableQr, semblables: readonly SignalementSemblableQr[], langue: LangueSignalementQr, tq: TextesSignalementQr,
): string {
  if (choix?.type === 'meme') {
    const s = semblables.find((x) => x.numero === choix.numero)
    return s ? remplir(tq.rattacheA, { quand: quandSemblableQr(s, langue, tq), numero: choix.numero }) : ''
  }
  if (choix?.type === 'autre') return tq.nouveauProbleme
  return ''
}

/** Annonce de la liste : '' sans liste (la région est vidée), sinon le nombre de signalements déjà faits ici. */
function annonceSemblables(nombre: number, tq: TextesSignalementQr): string {
  if (nombre <= 0) return ''
  return nombre === 1 ? tq.semblablesAnnonceUn : remplir(tq.semblablesAnnonce, { n: nombre })
}

export default function SignalementsSemblablesQr({ semblables, choix, onChoisir, langue, tq }: Readonly<PropsSignalementsSemblablesQr>) {
  const idBase = useId()
  const autre = choix?.type === 'autre'

  return (
    <>
      <p aria-live="polite" aria-atomic="true" className="sr-only">{annonceSemblables(semblables.length, tq)}</p>
      {semblables.length > 0 && (
        <Carte ton="ambre" titre={tq.semblablesTitre} sousTitre={tq.semblablesAide}>
          <ul aria-label={tq.semblablesTitre} className="space-y-2">
            {semblables.map((s) => {
              const id = `${idBase}-${s.numero}`
              const meme = choix?.type === 'meme' && choix.numero === s.numero
              return (
                <li key={s.numero} className="flex flex-col gap-2 rounded-xl border border-[#EFEFEF] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div id={id} className="min-w-0">
                    <p className="text-base text-[#0D0D0D]">
                      <span className="font-semibold">{remplir(tq.semblableNumero, { numero: s.numero })}</span>
                      {' · '}
                      {s.typeIntervention}
                    </p>
                    <p className="text-sm text-[#555555]">
                      {s.zone} · {remplir(tq.semblableSignale, { quand: quandSemblableQr(s, langue, tq) })} · {tq.statutsSemblables[s.statut]}
                    </p>
                  </div>
                  <Bouton
                    variante={meme ? 'fort' : 'secondaire'}
                    petit
                    aria-pressed={meme}
                    aria-describedby={id}
                    onClick={() => onChoisir({ type: 'meme', numero: s.numero })}
                  >
                    {tq.memeProbleme}
                  </Bouton>
                </li>
              )
            })}
          </ul>
          <div className="mt-3">
            <Bouton variante={autre ? 'fort' : 'secondaire'} petit aria-pressed={autre} onClick={() => onChoisir({ type: 'autre' })}>
              {tq.autreProbleme}
            </Bouton>
          </div>
          <p aria-live="polite" className="mt-3 text-sm text-[#0D0D0D]">{resumeChoix(choix, semblables, langue, tq)}</p>
        </Carte>
      )}
    </>
  )
}
