'use client'

import type { LigneCle } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
import { Etats } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/OngletLots'
import { DataTable } from '@/components/administrateur-judiciaire/ui/DataTable'
import { EmptyState } from '@/components/administrateur-judiciaire/ui/EmptyState'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { formatNombre } from '@/lib/administrateur-judiciaire/domain/format'

/**
 * Onglet « Clés de répartition » de l'écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026) : les
 * clés du syndicat, leur total, leur base déclarée et leur verrou. Le détail des lots d'une clé se lit dans la fenêtre
 * « Corriger » (grille en lecture quand la clé est verrouillée par un appel écrit).
 */

export interface OngletClesProps {
  lignes: readonly LigneCle[]
  onSaisir: () => void
  onCorriger: (cleId: string) => void
}

export function OngletCles({ lignes, onSaisir, onCorriger }: Readonly<OngletClesProps>) {
  return (
    <Panel
      title="Clés de répartition"
      sub="Tantièmes de charges des lots, par clé (état de répartition des charges)"
      icon="key"
      flush
      controlesALaLigne
      right={
        <button type="button" className="btn gold sm" onClick={onSaisir}>
          <Icon name="plus" />
          Saisir une clé
        </button>
      }
    >
      {lignes.length === 0 ? (
        <EmptyState
          icon="key"
          title="Aucune clé de répartition"
          desc={'«\u00A0Saisir une clé\u00A0» crée la clé générale 001 ou une clé de charges spéciales\u00A0; le premier appel de fonds crée aussi la clé 001 depuis les quotes-parts des lots.'}
        />
      ) : (
        <DataTable<LigneCle>
          fiches="Clés de répartition"
          rowKey="id"
          rows={lignes}
          columns={[
            { h: 'Code', render: (c) => <b className="mono">{c.code}</b> },
            { h: 'État', render: (c) => (c.etats.length > 0 ? <Etats etats={c.etats} /> : '—') },
            { h: 'Libellé', render: (c) => c.libelle },
            { h: 'Lots', render: (c) => <span className="mono">{formatNombre(c.nombreLots)}</span> },
            { h: 'Total des tantièmes', render: (c) => <span className="mono">{formatNombre(c.total)}</span> },
            { h: 'Base déclarée', render: (c) => <span className="mono">{c.baseDeclaree === null ? '—' : formatNombre(c.baseDeclaree)}</span> },
            {
              h: 'Actions',
              render: (c) => (
                <button type="button" className="btn ghost sm" aria-label={`Corriger la clé ${c.code}`} onClick={() => onCorriger(c.id)}>
                  Corriger
                </button>
              ),
            },
          ]}
        />
      )}
    </Panel>
  )
}
