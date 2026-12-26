'use client'

import { Plus, Save, X } from 'lucide-react'
import { DecimalInput } from '@/components/common/DecimalInput'
import { DECLENCHEURS_ACOMPTE } from '@/lib/btp/editeur-devis'
import type { DevisAcompte } from '@/lib/devis-types'
import { useLocale } from '@/lib/i18n/context'
import { computeAcomptesAmounts, parseDecimalInput } from '@/lib/money'
import { classes, COUPER } from '../../commun/classes'
import { euros, INSECABLE } from '../../commun/formats'
import { useCadre } from '../cadre'
import { passerLeClavier } from '../passerLeClavier'
import { Section } from '../Section'
import { placeDuNombre } from './lignes/ligne'
import { nombreSaisi } from './lignes/RemiseDeLigne'

/** Couleur de chaque phase, la même dans la barre et devant son nom. */
const COULEURS = ['y', 'a', 'g', 'b', 'v', 'p'] as const
const couleurDe = (rang: number): string => `c-${COULEURS[rang % COULEURS.length]}x`

type Repartition = readonly (readonly [part: number, declencheur: (typeof DECLENCHEURS_ACOMPTE)[number]])[]

/** Répartitions toutes faites de la maquette, avec les moments que le logiciel enregistre. */
const REPARTITIONS: readonly Repartition[] = [
  [[50, 'À la signature'], [30, 'À mi-chantier'], [20, 'À la livraison']],
  [[30, 'À la signature'], [70, 'À la livraison']],
  [[100, 'À la livraison']],
]

const phasesDe = (repartition: Repartition): DevisAcompte[] => repartition.map(([pourcentage, declencheur], i) => (
  { id: `a${i + 1}`, ordre: i + 1, label: `Acompte ${i + 1}`, pourcentage, declencheur }
))

/** « 33,33 % » : la part exacte, que la mise en forme commune arrondirait. */
const partExacte = (part: number): string => `${nombreSaisi(part)}${INSECABLE}%`

/** Acomptes et paiement échelonné, sur un devis : la facture qui en découle les reprend. */
export function Phases() {
  const isPt = useLocale() === 'pt'
  const { ed, lecture } = useCadre()
  const { acomptes, acomptesEnabled: actif, setAcomptes, setAcomptesEnabled, updateAcompte, removeAcompte } = ed
  // Échéancier coupé : ses phases restent en mémoire, mais le document n'en porte aucune.
  if (lecture && !actif) return null
  // Les montants du PDF : quand les phases font 100 %, la dernière porte le centime d'arrondi.
  const montants = computeAcomptesAmounts(ed.totaux.totalTTC, acomptes)

  return (
    <Section cle="phases" titre={isPt ? 'ADIANTAMENTOS & PAGAMENTO FASEADO' : 'ACOMPTES & PAIEMENT ÉCHELONNÉ'}>
      <div className="oc-pre">
        {!lecture && (
          <>
            {REPARTITIONS.map((repartition) => (
              <button
                key={repartition.length} type="button" className="chip"
                onClick={() => {
                  setAcomptes(phasesDe(repartition))
                  setAcomptesEnabled(true)
                }}
              >
                {nomDeRepartition(repartition, isPt)}
              </button>
            ))}
            <button type="button" className={classes('chip', !actif && 'on')} aria-pressed={!actif} onClick={() => setAcomptesEnabled(!actif)}>
              {isPt ? 'Sem fases' : 'Sans échéancier'}
            </button>
          </>
        )}
      </div>
      {actif && (
        <>
          <div className="oc-fb">
            {acomptes.map(({ id, pourcentage }, i) => pourcentage > 0 && (
              <i key={id} className={couleurDe(i)} style={{ flexGrow: pourcentage / 100 }}><b>{partExacte(pourcentage)}</b></i>
            ))}
          </div>
          <table className="oc-fas">
            <thead>
              <tr><th>{isPt ? 'Fase' : 'Phase'}</th><th className="n">%</th><th className="n">{isPt ? 'Valor c/ IVA' : 'Montant TTC'}</th><th><span className="ax-sr">{isPt ? 'Eliminar' : 'Supprimer'}</span></th></tr>
            </thead>
            <tbody>
              {acomptes.map((phase, i) => (
                <tr key={phase.id}>
                  <td>
                    <i className={`oc-fd ${couleurDe(i)}`} />
                    <Moment phase={phase} rang={i + 1} />
                  </td>
                  <td>
                    {lecture ? <span className="oc-vl">{partExacte(phase.pourcentage)}</span> : (
                      <DecimalInput
                        className="n" aria-label={isPt ? `Percentagem, fase ${i + 1}` : `Pourcentage, phase ${i + 1}`} value={phase.pourcentage}
                        format={nombreSaisi} parse={(texte) => parseDecimalInput(texte, 100)} onChangeNumber={(pourcentage) => updateAcompte(phase.id, { pourcentage })}
                        style={placeDuNombre(nombreSaisi(phase.pourcentage), 5)}
                      />
                    )}
                  </td>
                  <td className="n"><b>{euros(montants[i] ?? 0)}</b></td>
                  <td>
                    {!lecture && (
                      <button
                        type="button" className="oc-x" aria-label={isPt ? `Eliminar a fase ${i + 1}` : `Supprimer la phase ${i + 1}`}
                        onClick={(e) => {
                          passerLeClavier(e.currentTarget, '[data-sec="phases"]', '.oc-x', '[data-oc-addfase]')
                          removeAcompte(phase.id)
                        }}
                      >
                        <X className="i" aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!lecture && (
            <div className="oc-tb">
              <button type="button" className="btn" data-oc-addfase="" onClick={ed.addAcompte}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar fase' : 'Ajouter une phase'}</button>
              <TotalDesPhases total={ed.totalAcomptePct} />
              <button type="button" className="btn" onClick={ed.saveEcheancierAsDefault}><Save className="i" aria-hidden="true" />{isPt ? 'Guardar como predefinição' : 'Enregistrer comme défaut'}</button>
            </div>
          )}
        </>
      )}
    </Section>
  )
}

function nomDeRepartition(repartition: Repartition, isPt: boolean): string {
  if (repartition.length === 1) return isPt ? `100${INSECABLE}% na conclusão` : `100${INSECABLE}% à l'achèvement`
  return repartition.map(([part]) => part).join(' / ')
}

/**
 * Largeur d'origine d'un champ de texte. La liste occupe toute sa case, mais le tableau partage ses colonnes d'après cette
 * largeur : celle d'une liste, plus courte, décalerait les autres.
 */
const LARGEUR_D_UN_CHAMP = 188

/** Moment du paiement : un des six que le logiciel connaît, montré dans la langue de l'écran. */
function Moment({ phase, rang }: Readonly<{ phase: DevisAcompte; rang: number }>) {
  const isPt = useLocale() === 'pt'
  const { ed, lecture } = useCadre()
  const { tx } = ed
  if (lecture) return <span className="oc-vl fs" style={COUPER}>{tx(phase.declencheur)}</span>
  const connu = (DECLENCHEURS_ACOMPTE as readonly string[]).includes(phase.declencheur)
  return (
    <select
      value={phase.declencheur} aria-label={isPt ? `Fase ${rang}` : `Phase ${rang}`}
      onChange={(e) => ed.updateAcompte(phase.id, { declencheur: e.target.value })}
      style={{ width: LARGEUR_D_UN_CHAMP, minWidth: '100%', maxWidth: '100%', height: 38, padding: '6px 7px', border: '1px solid #e4e4df', borderRadius: 10, background: 'var(--card)' }}
    >
      {!connu && <option value={phase.declencheur}>{tx(phase.declencheur)}</option>}
      {DECLENCHEURS_ACOMPTE.map((moment) => <option key={moment} value={moment}>{tx(moment)}</option>)}
    </select>
  )
}

/** Total des phases. En dessous de 100 %, le reste se règle à part : le logiciel l'accepte et le dit. */
function TotalDesPhases({ total }: Readonly<{ total: number }>) {
  const isPt = useLocale() === 'pt'
  const complet = Math.abs(total - 100) < 0.01
  const reste = partExacte(100 - total)
  const seul = isPt ? `Total: ${partExacte(total)}` : `Total${INSECABLE}: ${partExacte(total)}`
  const aCorriger = isPt ? ' · deve somar 100 %' : ' · doit faire 100 %'
  const aPart = isPt ? ` · os ${reste} restantes são pagos à parte` : ` · les ${reste} restants seront réglés séparément`
  const suite = total > 100 ? aCorriger : aPart
  const reparti = isPt ? 'O pagamento está totalmente repartido.' : 'Le règlement est intégralement réparti.'
  return <span className={classes('cap', !complet && 'bad')} role="status" title={complet ? reparti : undefined}>{seul}{complet ? '' : suite}</span>
}
