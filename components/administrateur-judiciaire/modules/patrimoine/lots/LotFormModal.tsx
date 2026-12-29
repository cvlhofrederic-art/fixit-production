'use client'

import { useState } from 'react'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { LIBELLES_USAGE } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
import { CODE_CLE_GENERALE } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
import type { LotLu, SaisieLot } from '@/lib/administrateur-judiciaire/domain/saisie-lots'
import { USAGES_LOT_FISCAL, type UsageLotFiscal } from '@/lib/administrateur-judiciaire/domain/travaux-retenue-garantie'
import { TYPE_LOT, type TypeLot } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Saisie ou correction d'un lot (écran « Lots & copropriétaires » en données réelles, décision du 18/12/2026). La fenêtre
 * ne contrôle rien : la saisie est validée à l'enregistrement, dans la transaction (db/lots.enregistrerLot), et un refus
 * est affiché par l'écran. Un nombre illisible est transmis tel quel (non entier) : il est refusé avec les autres.
 */

/** Base proposée à défaut d'autre lot dans le syndicat : celle de l'import de la liste des copropriétaires. */
const BASE_PAR_DEFAUT = 10_000

/** Nombre entier saisi (espaces de milliers admis) ; tout autre texte : non entier, refusé à l'enregistrement. */
export const entierSaisi = (texte: string): number => {
  const net = texte.replaceAll(/[\s\u00A0\u202F]/g, '')
  return /^\d+$/.test(net) ? Number(net) : Number.NaN
}

/**
 * Encadré d'une fenêtre de l'écran, écarté du texte qui le précède comme les champs entre eux : il le touchait (décisions du
 * 22/12/2026 et du 28/12/2026, points 1043 · Q37 et 1109-8).
 */
export const STYLE_ENCADRE = { marginTop: 14 } as const

export interface LotFormModalProps {
  /** Lot à corriger ; null : nouveau lot. */
  lot: LotLu | null
  /** Autres lots du syndicat : leur base est proposée pour un nouveau lot. */
  lotsDuSyndicat: readonly LotLu[]
  /** La clé générale existe : la fenêtre dit qu'elle n'est pas modifiée. */
  cleGeneraleExiste: boolean
  onClose: () => void
  /** Rend vrai si l'enregistrement a réussi (la fenêtre se ferme), faux s'il est refusé (elle reste ouverte). */
  onEnregistrer: (saisie: SaisieLot) => Promise<boolean>
}

export function LotFormModal({ lot, lotsDuSyndicat, cleGeneraleExiste, onClose, onEnregistrer }: Readonly<LotFormModalProps>) {
  const baseProposee = lotsDuSyndicat.find((l) => l.id !== lot?.id && l.tantiemes?.denominateur > 0)?.tantiemes.denominateur ?? BASE_PAR_DEFAUT
  const [valeurs, setValeurs] = useState({
    numero: lot?.numero ?? '',
    numerateur: lot?.tantiemes?.numerateur ? String(lot.tantiemes.numerateur) : '',
    denominateur: String(lot?.tantiemes?.denominateur || baseProposee),
    type: lot?.type ?? '',
    usage: lot?.usageEtatDescriptif ?? '',
  })
  const [enCours, setEnCours] = useState(false)
  const changer = (cle: keyof typeof valeurs, valeur: string) => setValeurs((avant) => ({ ...avant, [cle]: valeur }))

  const enregistrer = async () => {
    if (enCours) return
    setEnCours(true)
    const reussi = await onEnregistrer({
      numero: valeurs.numero,
      tantiemes: { numerateur: entierSaisi(valeurs.numerateur), denominateur: entierSaisi(valeurs.denominateur) },
      // Une nature hors de la liste est transmise telle quelle : l'enregistrement la refuse en la nommant.
      type: (valeurs.type.trim() || null) as TypeLot | null,
      usageEtatDescriptif: (valeurs.usage || null) as UsageLotFiscal | null,
    })
    if (!reussi) setEnCours(false)
  }

  return (
    <Modal open onClose={onClose} labelledBy="lot-saisie-titre">
      <ModalHeader id="lot-saisie-titre" icon="building" title={lot ? `Corriger le ${lotDansUnePhrase(lot.numero.trim())}` : 'Saisir un lot'} onClose={onClose} />
      <ModalBody>
        <FieldRow>
          <Field label="Numéro du lot" name="lot-numero" required full>
            <input value={valeurs.numero} autoComplete="off" onChange={(evenement) => changer('numero', evenement.target.value)} />
          </Field>
          <Field label="Quote-part des parties communes" name="lot-quote-part" required hint="Selon l’état descriptif de division.">
            <input value={valeurs.numerateur} inputMode="numeric" autoComplete="off" onChange={(evenement) => changer('numerateur', evenement.target.value)} />
          </Field>
          <Field label="Base" name="lot-base" required hint={'Total des quotes-parts de l’immeuble (1\u00A0000, 10\u00A0000…).'}>
            <input value={valeurs.denominateur} inputMode="numeric" autoComplete="off" onChange={(evenement) => changer('denominateur', evenement.target.value)} />
          </Field>
          <Field label="Nature" name="lot-nature" hint={'Facultative\u00A0; à choisir dans la liste.'}>
            <input value={valeurs.type} list="lot-natures" autoComplete="off" onChange={(evenement) => changer('type', evenement.target.value)} />
          </Field>
          <Field label="Usage selon l’état descriptif ou le règlement" name="lot-usage" hint="Facultatif.">
            <select value={valeurs.usage} onChange={(evenement) => changer('usage', evenement.target.value)}>
              <option value="">Non renseigné</option>
              {USAGES_LOT_FISCAL.map((usage) => (
                <option key={usage} value={usage}>
                  {LIBELLES_USAGE[usage]}
                </option>
              ))}
            </select>
          </Field>
        </FieldRow>
        <datalist id="lot-natures">
          {TYPE_LOT.map((nature) => (
            <option key={nature} value={nature} />
          ))}
        </datalist>
        {cleGeneraleExiste && (
          <div style={STYLE_ENCADRE}>
            <Alert kind="info" icon="info" title={`La clé ${CODE_CLE_GENERALE} n’est pas modifiée`}>
              {`La quote-part des parties communes d’un lot et ses tantièmes dans la clé ${CODE_CLE_GENERALE} se corrigent séparément\u00A0; un écart entre les deux est signalé à l’écran.`}
            </Alert>
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="btn gold" onClick={() => void enregistrer()} disabled={enCours}>
          <Icon name="check" />
          Enregistrer
        </button>
      </ModalFooter>
    </Modal>
  )
}
