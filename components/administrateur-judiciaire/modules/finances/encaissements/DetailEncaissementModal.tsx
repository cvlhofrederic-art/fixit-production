'use client'

import { eur } from '@/components/administrateur-judiciaire/modules/finances/encaissements/apercu-commun'
import { LIBELLES_STATUT, type LigneEncaissementVue, type ReimputationVue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { DetailModal } from '@/components/administrateur-judiciaire/ui/DetailModal'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'

/**
 * Fiche d'un encaissement, en lecture seule (ui/DetailModal) : les valeurs de sa ligne et l'historique de ses
 * réimputations — jour, cause (encaissements-vue.LIBELLES_CAUSE), pièce de reclassement ou « Mise à jour sans pièce »
 * (décision du 30/11/2026, question 18 ; libellé à revoir sur captures, enc-39 A), avertissements gardés avec la
 * réimputation et, s'ils ont été confirmés avant l'écriture, « Avertissement confirmé » (choix par défaut enc-24 B).
 */

function Reimputation({ reimputation }: Readonly<{ reimputation: ReimputationVue }>) {
  return (
    <div>
      {`${dateIsoVersFr(reimputation.le)} · ${reimputation.cause} · ${reimputation.pieceNumero === null ? 'Mise à jour sans pièce' : `Pièce n° ${reimputation.pieceNumero}`}`}
      {reimputation.avertissements.map((a) => (
        <div key={a.message} className="muted">
          {a.message}
        </div>
      ))}
      {reimputation.avertissementsConfirmes && <div className="muted">Avertissement confirmé</div>}
    </div>
  )
}

export function DetailEncaissementModal({ open, onClose, ligne }: Readonly<{ open: boolean; onClose: () => void; ligne: LigneEncaissementVue | null }>) {
  if (!ligne) return null
  return (
    <DetailModal
      open={open}
      onClose={onClose}
      icon="download"
      title={`Encaissement du ${dateIsoVersFr(ligne.date)}`}
      fields={[
        { k: 'Pièce n°', v: ligne.pieceNumero ?? '—' },
        { k: 'Compte', v: `${ligne.serie} · ${ligne.libelleCompte}` },
        { k: 'Mode et n°', v: ligne.numero ? `${ligne.mode} · ${ligne.numero}` : ligne.mode },
        { k: 'Montant', v: eur(ligne.montantCentimes) },
        { k: 'Imputé', v: eur(ligne.imputeCentimes) },
        { k: 'Reste à imputer', v: eur(ligne.resteAImputerCentimes) },
        { k: 'Statut', v: LIBELLES_STATUT[ligne.statut], full: true },
        {
          k: 'Réimputations',
          v: ligne.reimputations.length > 0 ? ligne.reimputations.map((r, rang) => <Reimputation key={`${r.le}-${rang}`} reimputation={r} />) : 'Aucune',
          full: true,
        },
      ]}
    />
  )
}
