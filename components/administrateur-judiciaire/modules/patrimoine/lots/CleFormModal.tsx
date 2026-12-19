'use client'

import { useState } from 'react'
import { entierSaisi } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/LotFormModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { CODE_CLE_GENERALE } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { formatNombre, lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
import {
  MESSAGE_CLE_VERROUILLEE,
  codeSuivant,
  lotsAbsentsDeLaCleGenerale,
  phraseLotsAbsentsDeLaCle,
  type CleAvecBase,
  type SaisieCle,
} from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import { trierLotsParNumero, type LotLu } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Saisie ou correction d'une clé de répartition (écran « Lots & copropriétaires » en données réelles, décision du
 * 18/12/2026) : code (figé après création), libellé, base déclarée, tantièmes de chaque lot du syndicat (vide : le lot
 * n'est pas dans la clé). « Reprendre les quotes-parts des parties communes » remplit la grille ; rien n'est écrit avant
 * « Enregistrer ». Clé verrouillée par un appel écrit : grille en lecture, libellé et base déclarée corrigibles. La
 * saisie est validée à l'enregistrement, dans la transaction (db/lots.enregistrerCle) : le verrou y est relu.
 * Avertissements avant l'enregistrement (relecture du 19/12/2026), sans refus : clé 001 où manque un lot du syndicat,
 * total différent de la base déclarée ; l'appel sur cette clé, lui, est refusé (saisie-cles.anomaliesClesDeLAppel).
 */

const LIBELLE_CLE_GENERALE = 'Charges communes générales'

export interface CleFormModalProps {
  /** Clé à corriger ; null : nouvelle clé. */
  cle: CleAvecBase | null
  verrouillee: boolean
  /** Codes des clés du syndicat (le code proposé les suit). */
  codesPris: readonly string[]
  lotsDuSyndicat: readonly LotLu[]
  onClose: () => void
  /** Rend vrai si l'enregistrement a réussi (la fenêtre se ferme), faux s'il est refusé (elle reste ouverte). */
  onEnregistrer: (saisie: SaisieCle) => Promise<boolean>
}

export function CleFormModal({ cle, verrouillee, codesPris, lotsDuSyndicat, onClose, onEnregistrer }: Readonly<CleFormModalProps>) {
  const codePropose = cle?.code ?? codeSuivant(codesPris)
  // Ordre de la grille : celui de la clé (il départage les arrondis des appels), puis les autres lots par numéro.
  const dansLaCle = new Map(cle?.lots.map((l) => [l.lotId, l.tantiemes]))
  const parNumero = trierLotsParNumero(lotsDuSyndicat)
  const lignes = [
    ...(cle?.lots ?? []).map((l) => ({ lotId: l.lotId, numero: lotsDuSyndicat.find((lot) => lot.id === l.lotId)?.numero ?? null })),
    ...parNumero.filter((lot) => !dansLaCle.has(lot.id)).map((lot) => ({ lotId: lot.id, numero: lot.numero })),
  ]
  const [code, setCode] = useState(codePropose)
  const [libelle, setLibelle] = useState(cle?.libelle ?? (codePropose === CODE_CLE_GENERALE ? LIBELLE_CLE_GENERALE : ''))
  const [base, setBase] = useState(cle?.baseDeclaree ? String(cle.baseDeclaree) : '')
  const [tantiemes, setTantiemes] = useState<Record<string, string>>(() => Object.fromEntries([...dansLaCle].map(([lotId, valeur]) => [lotId, String(valeur)])))
  const [enCours, setEnCours] = useState(false)

  const saisis = lignes.filter((l) => (tantiemes[l.lotId] ?? '').trim() !== '')
  const total = saisis.reduce((somme, l) => somme + entierSaisi(tantiemes[l.lotId]), 0)

  // Lots de la liste laissés vides dans une clé 001 libre ; total différent de la base déclarée saisie.
  const absents = verrouillee
    ? []
    : lotsAbsentsDeLaCleGenerale(
        { code: code.trim(), lots: saisis.map((l) => ({ lotId: l.lotId, tantiemes: 0 })) },
        lotsDuSyndicat,
      )
  const baseSaisie = base.trim() === '' ? null : entierSaisi(base)
  const ecartAvecLaBase = saisis.length > 0 && baseSaisie !== null && !Number.isNaN(baseSaisie) && !Number.isNaN(total) && baseSaisie !== total

  const reprendreQuotesParts = () =>
    setTantiemes(Object.fromEntries(lotsDuSyndicat.filter((lot) => lot.tantiemes?.numerateur > 0).map((lot) => [lot.id, String(lot.tantiemes.numerateur)])))

  const enregistrer = async () => {
    if (enCours) return
    setEnCours(true)
    const reussi = await onEnregistrer({
      code,
      libelle,
      baseDeclaree: base.trim() === '' ? null : entierSaisi(base),
      lots: saisis.map((l) => ({ lotId: l.lotId, tantiemes: entierSaisi(tantiemes[l.lotId]) })),
    })
    if (!reussi) setEnCours(false)
  }

  return (
    <Modal open onClose={onClose} labelledBy="cle-saisie-titre" size="lg">
      <ModalHeader id="cle-saisie-titre" icon="key" title={cle ? `Corriger la clé ${cle.code}` : 'Saisir une clé de répartition'} onClose={onClose} />
      <ModalBody>
        {verrouillee && <Alert kind="info" icon="info" title="Clé verrouillée par un appel écrit">{MESSAGE_CLE_VERROUILLEE}</Alert>}
        <FieldRow>
          <Field label="Code" name="cle-code" required hint={cle ? 'Le code d’une clé ne se modifie pas.' : 'Trois chiffres ; il ne se modifie plus ensuite.'}>
            <input value={code} inputMode="numeric" autoComplete="off" disabled={cle !== null} onChange={(evenement) => setCode(evenement.target.value)} />
          </Field>
          <Field label="Base déclarée" name="cle-base" hint="Facultative : total de la clé selon l’état de répartition des charges.">
            <input value={base} inputMode="numeric" autoComplete="off" onChange={(evenement) => setBase(evenement.target.value)} />
          </Field>
          <Field label="Libellé" name="cle-libelle" required full>
            <input value={libelle} autoComplete="off" onChange={(evenement) => setLibelle(evenement.target.value)} />
          </Field>
        </FieldRow>
        <p className="muted" style={{ fontSize: 13, margin: '12px 0 8px' }}>
          Tantièmes de chaque lot dans la clé. Un lot laissé vide n’est pas dans la clé.
        </p>
        {!verrouillee && lotsDuSyndicat.length > 0 && (
          <button type="button" className="btn ghost sm" style={{ marginBottom: 12 }} onClick={reprendreQuotesParts}>
            <Icon name="refresh" />
            Reprendre les quotes-parts des parties communes
          </button>
        )}
        {lignes.length === 0 ? (
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Aucun lot enregistré dans ce syndicat : saisir les lots d’abord.
          </p>
        ) : (
          <FieldRow>
            {lignes.map((ligne) => (
              <Field
                key={ligne.lotId}
                label={ligne.numero === null ? 'Tantièmes d’un lot absent de la liste' : `Tantièmes du ${lotDansUnePhrase(ligne.numero.trim())}`}
                name={`cle-lot-${ligne.lotId}`}
              >
                <input
                  value={tantiemes[ligne.lotId] ?? ''}
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={verrouillee}
                  onChange={(evenement) => setTantiemes((avant) => ({ ...avant, [ligne.lotId]: evenement.target.value }))}
                />
              </Field>
            ))}
          </FieldRow>
        )}
        <p className="mono" style={{ fontSize: 13, margin: '12px 0 0' }}>
          {Number.isNaN(total) ? 'Tantièmes illisibles' : `${saisis.length} lot${saisis.length > 1 ? 's' : ''}, ${formatNombre(total)} tantièmes`}
        </p>
        {absents.length > 0 && saisis.length > 0 && (
          <Alert kind="warn" icon="alert" title={`${phraseLotsAbsentsDeLaCle(code.trim(), absents)} Un appel sur cette clé est refusé tant qu’un lot du syndicat en est absent.`} />
        )}
        {ecartAvecLaBase && <Alert kind="warn" icon="alert" title="Total différent de la base déclarée : un appel sur cette clé est refusé tant que l’écart n’est pas levé." />}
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
