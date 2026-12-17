'use client'

import { STYLE_TEXTE, eur } from '@/components/administrateur-judiciaire/modules/finances/encaissements/apercu-commun'
import type { AvantApres, ImputationVue, LigneEncaissementVue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { CaseModifiable } from '@/components/administrateur-judiciaire/modules/technique/sinistres/ChampsFiche'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { DataTable } from '@/components/administrateur-judiciaire/ui/DataTable'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { PosteDette } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'

/**
 * Réimputations qu'une écriture entraînerait (paiement saisi en retard, rejet de la banque, annulation pour erreur de
 * saisie) : pour chaque encaissement réimputé, sa cause, sa pièce de reclassement (ou « Mise à jour sans pièce »), son
 * imputation avant et après, poste par poste, puis ses avertissements. Avec un avertissement, la case « J'ai lu… » est
 * exigée avant « Valider » (choix par défaut enc-24 B : la couche de données refuse l'écriture non confirmée et garde la
 * confirmation). Les textes des avertissements viennent de la couche de données, mot pour mot.
 */

export const LIBELLE_CONFIRMATION = 'J’ai lu ces avertissements et je confirme l’écriture'

interface LigneAvantApres {
  poste: string
  avant: number | null
  apres: number | null
}

function lignesDe(avant: ImputationVue, apres: ImputationVue, libellePoste: (posteId: string) => string): LigneAvantApres[] {
  const postes = [...new Set([...avant.lignes, ...apres.lignes].map((l) => l.posteId))]
  const montant = (imputation: ImputationVue, posteId: string): number | null => {
    const lignes = imputation.lignes.filter((l) => l.posteId === posteId)
    return lignes.length > 0 ? lignes.reduce((total, l) => total + l.montantCentimes, 0) : null
  }
  return [
    ...postes.map((posteId) => ({ poste: libellePoste(posteId), avant: montant(avant, posteId), apres: montant(apres, posteId) })),
    { poste: 'Reste à imputer', avant: avant.resteAImputerCentimes, apres: apres.resteAImputerCentimes },
  ]
}

const montantOuTiret = (centimes: number | null): string => (centimes === null ? '—' : eur(centimes))

export interface ApercuReimputationsProps {
  lignes: readonly AvantApres[]
  /** Postes du syndicat après l'écriture (libellés des imputations). */
  postes: readonly PosteDette[]
  /** Lignes du tableau de l'écran (date et pièce de l'encaissement réimputé). */
  encaissements: readonly LigneEncaissementVue[]
  confirme: boolean
  onConfirme: (confirme: boolean) => void
}

export function ApercuReimputations({ lignes, postes, encaissements, confirme, onConfirme }: Readonly<ApercuReimputationsProps>) {
  if (lignes.length === 0) return null
  const libellePoste = (posteId: string): string => {
    const poste = postes.find((p) => p.id === posteId)
    return poste ? `${poste.libelle} · ${dateIsoVersFr(poste.exigibilite)}` : 'Poste introuvable'
  }
  const libelleEncaissement = (id: string): string => {
    const ligne = encaissements.find((e) => e.id === id)
    if (!ligne) return 'Encaissement'
    return `Encaissement du ${dateIsoVersFr(ligne.date)}${ligne.pieceNumero === null ? '' : `, pièce n° ${ligne.pieceNumero}`}`
  }
  return (
    <>
      {lignes.map((l) => (
        <div key={l.encaissementId}>
          <p style={STYLE_TEXTE}>
            <b>{l.cause}</b>
            {` · ${libelleEncaissement(l.encaissementId)} : ${l.pieceNumero === null ? 'mise à jour sans pièce' : `pièce de reclassement n° ${l.pieceNumero}`}`}
          </p>
          <DataTable<LigneAvantApres>
            fiches="Imputation avant et après"
            rowKey="poste"
            rows={lignesDe(l.avant, l.apres, libellePoste)}
            columns={[
              { h: 'Poste', k: 'poste' },
              { h: 'Avant', render: (ligne) => <span className="mono">{montantOuTiret(ligne.avant)}</span> },
              { h: 'Après', render: (ligne) => <span className="mono">{montantOuTiret(ligne.apres)}</span> },
            ]}
          />
          {l.avertissements.map((a) => (
            <Alert key={a.message} kind="warn" title="Avertissement">
              {a.message}
            </Alert>
          ))}
        </div>
      ))}
      {lignes.some((l) => l.avertissements.length > 0) && <CaseModifiable libelle={LIBELLE_CONFIRMATION} cochee={confirme} onChange={onConfirme} />}
    </>
  )
}

/** Avec un avertissement, l'écriture attend la confirmation. */
export const confirmationAttendue = (lignes: readonly AvantApres[], confirme: boolean): boolean => lignes.some((l) => l.avertissements.length > 0) && !confirme
