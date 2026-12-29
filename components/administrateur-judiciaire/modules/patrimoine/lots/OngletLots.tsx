'use client'

import { useLayoutEffect, useRef } from 'react'
import {
  ABSENT_DE_LA_CLE,
  QUOTE_PART_A_SAISIR,
  type EtatAffiche,
  type LigneLot,
} from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
import { DataTable } from '@/components/administrateur-judiciaire/ui/DataTable'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import { CODE_CLE_GENERALE } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { libelleLot, lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'

/**
 * Onglet « Lots » de l'écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026) : un lot par ligne,
 * sa quote-part des parties communes (état descriptif de division) à côté de ses tantièmes dans la clé 001 (état de
 * répartition des charges), ses copropriétaires en place et leur compte. « Rattacher un copropriétaire » n'est proposé
 * que pour un lot sans copropriétaire en place ; « Annuler le rattachement », que si l'annulation est possible (décision
 * du 22/12/2026, point 1043 · Q26) ; sinon, le motif prend la place du bouton (décision du 28/12/2026, point 1110-7).
 */

/** Pastilles d'état d'une ligne, l'une sous l'autre, dans un seul bloc (la cellule de la fiche du téléphone est en flex). */
export function Etats({ etats }: Readonly<{ etats: readonly EtatAffiche[] }>) {
  if (etats.length === 0) return null
  return (
    <span style={{ display: 'block' }}>
      {etats.map((etat) => (
        <span key={etat.texte} style={{ display: 'block' }}>
          <Pill kind={etat.kind} noDot>
            {etat.texte}
          </Pill>
        </span>
      ))}
    </span>
  )
}

/**
 * Boutons d'une ligne, en ligne (pas en flex) : ils suivent l'alignement du texte de la cellule, à gauche sur ordinateur et
 * à droite sur la fiche du téléphone, où « Corriger » reste à droite comme sur les autres fiches et « Rattacher un
 * copropriétaire » passe dessous. Écart de 6 px entre deux boutons : 3 px de marge autour de chacun, repris par la marge
 * négative du bloc, qui garde ainsi la place qu'il avait.
 */
const STYLE_BOUTONS = { display: 'inline-block', verticalAlign: 'top', margin: -3 } as const
const STYLE_BOUTON = { margin: 3 } as const
/** Motif d'une annulation impossible, à la place du bouton : largeur bornée, la colonne ne s'élargit pas pour lui. */
const STYLE_MOTIF = { display: 'block', margin: 3, maxWidth: 200, fontSize: 12 } as const

/**
 * En-têtes dont le plus long mot (« Copropriétaire », « répartition », « descriptif) ») élargit la colonne au-delà de ses
 * valeurs : marge droite réduite de 22 à 8 px, sur l'en-tête seul. Sans cela, le tableau d'un lot sans copropriétaire
 * défilait de 11 px dans son cadre à 1 024 px (décision du 22/12/2026).
 */
const STYLE_ENTETE_LONG = { paddingRight: 8 } as const

/**
 * Second bouton d'une ligne : rattacher, ou annuler le rattachement. Un seul élément pour les deux : une annulation le
 * change en « Rattacher un copropriétaire » sans lui retirer le focus. S'il disparaît en ayant le focus (lot rattaché, ou
 * annulation devenue impossible), le focus passe au bouton voisin, « Corriger », et ne tombe pas sur la page.
 */
function BoutonRattachement({ texte, libelle, onClic }: Readonly<{ texte: string; libelle: string; onClic: () => void }>) {
  const refBouton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const bouton = refBouton.current
    return () => {
      const voisin = bouton?.previousElementSibling
      if (bouton && document.activeElement === bouton && voisin instanceof HTMLElement) voisin.focus()
    }
  }, [])
  return (
    <button ref={refBouton} type="button" className="btn ghost sm" style={STYLE_BOUTON} aria-label={libelle} onClick={onClic}>
      {texte}
    </button>
  )
}

export interface OngletLotsProps {
  lignes: readonly LigneLot[]
  /** Lots dont le rattachement, fait à cet écran, peut s'annuler. */
  annulables: ReadonlySet<string>
  /** Par lot : pourquoi son rattachement, fait à cet écran, ne s'annule plus. */
  motifs: ReadonlyMap<string, string>
  onSaisir: () => void
  onCorriger: (lotId: string) => void
  onRattacher: (lotId: string) => void
  onAnnuler: (lotId: string) => void
}

export function OngletLots({ lignes, annulables, motifs, onSaisir, onCorriger, onRattacher, onAnnuler }: Readonly<OngletLotsProps>) {
  /** Second bouton de la ligne ; null : aucun des deux n'est possible. */
  const rattachementDe = (l: LigneLot) => {
    const lot = lotDansUnePhrase(l.numero.trim())
    if (l.sansCoproprietaire) return { texte: 'Rattacher un copropriétaire', libelle: `Rattacher un copropriétaire au ${lot}`, onClic: () => onRattacher(l.lotId) }
    if (annulables.has(l.lotId)) return { texte: 'Annuler le rattachement', libelle: `Annuler le rattachement du ${lot}`, onClic: () => onAnnuler(l.lotId) }
    return null
  }
  return (
    <Panel
      title="Lots"
      sub="Lots du syndicat, quote-part des parties communes et copropriétaires en place"
      icon="building"
      flush
      controlesALaLigne
      right={
        <button type="button" className="btn gold sm" onClick={onSaisir}>
          <Icon name="plus" />
          Saisir un lot
        </button>
      }
    >
      <DataTable<LigneLot>
        fiches="Lots"
        rowKey="lotId"
        rows={lignes}
        columns={[
          { h: 'N°', render: (l) => <b>{libelleLot(l.numero.trim())}</b> },
          {
            h: 'État',
            render: (l) => <Etats etats={l.etats} />,
          },
          { h: 'Nature', render: (l) => l.nature || '—' },
          { h: 'Usage', render: (l) => l.usage || '—' },
          {
            h: 'Quote-part des parties communes (état descriptif)',
            etiquette: 'Quote-part des parties communes',
            style: STYLE_ENTETE_LONG,
            // Fiche du téléphone : l'étiquette, longue, écrasait la valeur à côté d'elle (« 320/1 00 ») ; la valeur passe dessous.
            pleineLargeur: true,
            render: (l) => (l.quotePart === QUOTE_PART_A_SAISIR ? l.quotePart : <span className="mono">{l.quotePart}</span>),
          },
          {
            h: `Clé ${CODE_CLE_GENERALE} (état de répartition des charges)`,
            etiquette: `Clé ${CODE_CLE_GENERALE}`,
            style: STYLE_ENTETE_LONG,
            render: (l) => (l.cle001 === ABSENT_DE_LA_CLE ? l.cle001 : <span className="mono">{l.cle001 ?? '—'}</span>),
          },
          {
            h: 'Copropriétaire en place et compte',
            style: STYLE_ENTETE_LONG,
            pleineLargeur: true,
            render: (l) =>
              l.titulaires.length > 0
                ? l.titulaires.map((titulaire) => (
                    <span key={titulaire} style={{ display: 'block' }}>
                      {titulaire}
                    </span>
                  ))
                : '—',
          },
          {
            h: 'Actions',
            render: (l) => {
              const rattachement = rattachementDe(l)
              const motif = rattachement ? undefined : motifs.get(l.lotId)
              return (
                <span style={STYLE_BOUTONS}>
                  <button
                    type="button"
                    className="btn ghost sm"
                    style={STYLE_BOUTON}
                    aria-label={`Corriger le ${lotDansUnePhrase(l.numero.trim())}`}
                    onClick={() => onCorriger(l.lotId)}
                  >
                    Corriger
                  </button>
                  {rattachement && <BoutonRattachement {...rattachement} />}
                  {motif && (
                    <span className="muted" style={STYLE_MOTIF}>
                      <b style={{ display: 'block' }}>Annulation impossible</b>
                      <span>{motif}</span>
                    </span>
                  )}
                </span>
              )
            },
          },
        ]}
      />
    </Panel>
  )
}
