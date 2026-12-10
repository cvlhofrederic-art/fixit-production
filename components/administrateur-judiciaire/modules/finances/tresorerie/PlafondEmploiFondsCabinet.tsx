'use client'

import { useEffect, useState } from 'react'
import { eurosArrete, saisieDuSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import { Field } from '@/components/administrateur-judiciaire/ui/Field'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerPlafondEmploiFondsCabinet, lireReglagePlafondEmploiFonds } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { enMilieuDePhrase } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { parserMontant } from '@/lib/administrateur-judiciaire/domain/import/csv'

/**
 * Réglage du cabinet du plafond d'emploi du fonds de travaux, par tranche (décision du 02/12/2026, page « Décisions du
 * 30/11 », point #928 · 4, réponse A du référent métier : « Réglage du cabinet en euros ; plafond de l'acte saisi sur
 * l'opération de travaux ; total de la tranche contrôlé au même moment. »). Saisi en euros et enregistré sur la ligne
 * du cabinet (db/comptes-bancaires.ts). Il sert à défaut de plafond fixé par l'acte sur l'opération de travaux, avec une
 * alerte (domain/avis-appel.ts). Le champ lit lui-même le réglage : une valeur enregistrée illisible est dite sous le
 * champ, jamais montrée comme « aucun réglage » ; un montant saisi ou le champ vide la remplace. Chaque écriture est
 * confirmée ou refusée par un toast.
 * Rendu nulle part pour l'instant (décision du 09/12/2026, #988 · c1 A : revient avec l'écran de l'opération de travaux
 * et le branchement des avis d'appel) : retiré du panneau « Comptes bancaires du mandat » de l'écran « Banque et
 * recouvrement », il est gardé ici, avec ses essais (rendu seul), pour la PR de suite.
 */

const LIBELLE = 'Réglage du cabinet (plafond d’emploi du fonds de travaux par tranche)'
const INDICATION = 'Sert à défaut de plafond fixé par l’acte sur l’opération de travaux, avec une alerte. Vide : aucun réglage.'
const SAISIE_ILLISIBLE = 'Montant en euros attendu, par exemple 1 500,00 ; vide : aucun réglage.'

const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))

/**
 * Point suivi d'exactement trois chiffres, sans virgule (« 1.500 », « 12.000 € ») : séparateur des milliers à la
 * française ou décimale ? parserMontant le lirait comme une décimale (1,50 € au lieu de 1 500 €) ; la saisie est donc
 * refusée. Avec une virgule (« 1.500,00 »), le point est forcément celui des milliers.
 */
const pointAmbigu = (texte: string): boolean => !texte.includes(',') && /\.\d{3}(?!\d)/.test(texte)

/**
 * Montant saisi en euros (« 80 », « 1 500,50 € », « 12.5 ») → centimes entiers ; vide (ou fait d'espaces) : null, aucun
 * réglage ; négatif, au-delà du centime, point suivi de trois chiffres sans virgule (pointAmbigu) ou illisible :
 * « illisible ».
 */
export function lirePlafondSaisi(texte: string): number | null | 'illisible' {
  if (texte.trim() === '') return null
  if (pointAmbigu(texte)) return 'illisible'
  const euros = parserMontant(texte)
  if (euros === null || euros < 0) return 'illisible'
  const centimes = Math.round(euros * 100)
  // « + 0 » : « -0 » saisi devient 0.
  return Math.abs(euros * 100 - centimes) < 1e-6 && Number.isSafeInteger(centimes) ? centimes + 0 : 'illisible'
}

/** Réglage lu dans la base : en cours de lecture, lu (null : aucun), ou illisible (message du refus). */
type Lecture = { etat: 'lecture' } | { etat: 'lu' } | { etat: 'illisible'; message: string }

export interface PlafondEmploiFondsCabinetProps {
  /** Champ et bouton désactivés (panneau pas prêt, comme le mode par défaut). */
  disabled?: boolean
}

export function PlafondEmploiFondsCabinet({ disabled = false }: Readonly<PlafondEmploiFondsCabinetProps>) {
  const { push } = useToast()
  const [lecture, setLecture] = useState<Lecture>({ etat: 'lecture' })
  const [saisie, setSaisie] = useState('')
  const [erreurSaisie, setErreurSaisie] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  useEffect(() => {
    let actif = true
    lireReglagePlafondEmploiFonds().then(
      (reglage) => {
        if (!actif) return
        setSaisie(reglage ? saisieDuSolde(reglage.plafondParTrancheCentimes) : '')
        setLecture({ etat: 'lu' })
      },
      (erreur: unknown) => {
        if (actif) setLecture({ etat: 'illisible', message: messageErreur(erreur) })
      },
    )
    return () => {
      actif = false
    }
  }, [])

  const enregistrer = async () => {
    const centimes = lirePlafondSaisi(saisie)
    if (centimes === 'illisible') {
      setErreurSaisie(SAISIE_ILLISIBLE)
      return
    }
    setErreurSaisie(null)
    setEnCours(true)
    try {
      await enregistrerPlafondEmploiFondsCabinet(centimes)
      push({
        kind: 'success',
        title: 'Réglage du cabinet enregistré',
        desc: `Plafond d’emploi du fonds de travaux par tranche : ${centimes === null ? 'aucun' : eurosArrete(centimes)}.`,
      })
      setSaisie(centimes === null ? '' : saisieDuSolde(centimes))
      setLecture({ etat: 'lu' })
    } catch (erreur) {
      push({ kind: 'warn', title: 'Enregistrement impossible', desc: messageErreur(erreur) })
    } finally {
      setEnCours(false)
    }
  }

  const bloque = disabled || enCours || lecture.etat === 'lecture'
  const erreur =
    erreurSaisie ??
    (lecture.etat === 'illisible'
      ? `Réglage enregistré illisible : ${enMilieuDePhrase(lecture.message)}. Un montant saisi, ou le champ vide, le remplace.`
      : undefined)

  return (
    // Même marge sous le bouton que sous les champs voisins (.field) : il ne touche pas la ligne « Mode appliqué ».
    <div style={{ marginBottom: 14 }}>
      <Field label={LIBELLE} name="plafond-emploi-fonds-cabinet" hint={INDICATION} error={erreur} suffix="€">
        <input
          value={saisie}
          inputMode="decimal"
          autoComplete="off"
          disabled={bloque}
          onChange={(evenement) => {
            setSaisie(evenement.target.value)
            setErreurSaisie(null)
          }}
        />
      </Field>
      <button type="button" className="btn ghost sm" disabled={bloque} onClick={() => void enregistrer()}>
        Enregistrer le plafond
      </button>
    </div>
  )
}
