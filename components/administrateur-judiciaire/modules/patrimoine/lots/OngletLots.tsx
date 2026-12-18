'use client'

import type { EtatAffiche, LigneLot } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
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
 * que pour un lot sans copropriétaire en place.
 */

/** Pastilles d'état d'une ligne, l'une sous l'autre. */
export function Etats({ etats }: Readonly<{ etats: readonly EtatAffiche[] }>) {
  return (
    <>
      {etats.map((etat) => (
        <span key={etat.texte} style={{ display: 'block' }}>
          <Pill kind={etat.kind} noDot>
            {etat.texte}
          </Pill>
        </span>
      ))}
    </>
  )
}

export interface OngletLotsProps {
  lignes: readonly LigneLot[]
  onSaisir: () => void
  onCorriger: (lotId: string) => void
  onRattacher: (lotId: string) => void
}

export function OngletLots({ lignes, onSaisir, onCorriger, onRattacher }: Readonly<OngletLotsProps>) {
  return (
    <Panel
      title="Lots"
      sub="Lots du syndicat, quote-part des parties communes et copropriétaires en place"
      icon="building"
      flush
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
            render: (l) => <span className="mono">{l.quotePart}</span>,
          },
          {
            h: `Clé ${CODE_CLE_GENERALE} (état de répartition des charges)`,
            etiquette: `Clé ${CODE_CLE_GENERALE}`,
            render: (l) => <span className="mono">{l.cle001 ?? '—'}</span>,
          },
          {
            h: 'Copropriétaire en place et compte',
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
            render: (l) => (
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button type="button" className="btn ghost sm" aria-label={`Corriger le ${lotDansUnePhrase(l.numero.trim())}`} onClick={() => onCorriger(l.lotId)}>
                  Corriger
                </button>
                {l.sansCoproprietaire && (
                  <button
                    type="button"
                    className="btn ghost sm"
                    aria-label={`Rattacher un copropriétaire au ${lotDansUnePhrase(l.numero.trim())}`}
                    onClick={() => onRattacher(l.lotId)}
                  >
                    Rattacher un copropriétaire
                  </button>
                )}
              </span>
            ),
          },
        ]}
      />
    </Panel>
  )
}
