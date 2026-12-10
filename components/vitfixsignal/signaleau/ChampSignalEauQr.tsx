'use client'

// ── Vitfix Signal — constat Signal'Eau : une question ───────────────────────────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 12. Port de fieldHTML de la v2 : puces (une réponse ou plusieurs), case à cocher,
// zone de texte, champ de saisie. Écarts voulus :
//   - puces groupées dans un fieldset dont la légende est la question (lecteurs d'écran) ; une réponse à une seule puce
//     peut être retirée (« Retirer ma réponse »), le focus allant alors au premier choix de la question ;
//   - texte borné à la longueur acceptée par les routes du lien (TEXTE_REPONSE_MAX) ; une image collée (data URL) est
//     refusée par l'outil et expliquée sous le champ, liée par aria-describedby (les routes du lien la refuseraient) ;
//   - les identifiants portent la clé du champ, jamais une valeur saisie.

import type { MouseEvent } from 'react'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { TEXTE_REPONSE_MAX } from '@/lib/vitfixsignal/constat-dde/liens'
import type { ChampSignalEau, ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

export type ValeurSignalEau = ValeursSignalEau[string]

const RETIRER = T.etapes.retirerReponse

export interface PropsChampSignalEauQr {
  champ: ChampSignalEau
  /** Préfixe des identifiants (useId de l'outil). */
  idBase: string
  valeurs: ValeursSignalEau
  /** Une image vient d'être collée dans ce champ : refusée, l'explication s'affiche sous le champ. */
  imageRefusee: boolean
  onChange: (id: string, valeur: ValeurSignalEau) => void
}

/** Noms joints par des espaces (classes, identifiants de aria-describedby), sans les vides. */
export const parEspaces = (...noms: ReadonlyArray<string | false | undefined>): string => noms.filter(Boolean).join(' ')

/** Réponse vide (texte vide, case décochée, aucun choix) : retirée des réponses gardées ou envoyées. */
export const reponseVideSignalEau = (valeur: ValeurSignalEau): boolean =>
  valeur === '' || valeur === false || (Array.isArray(valeur) && valeur.length === 0)

export default function ChampSignalEauQr({ champ, idBase, valeurs, imageRefusee, onChange }: Readonly<PropsChampSignalEauQr>) {
  const id = `${idBase}-${champ.id}`
  const valeur = valeurs[champ.id]
  const classe = parEspaces(styles.field, champ.visible && styles.indent, champ.demi && styles.half)
  const idAide = champ.aide ? `${id}-aide` : ''
  const idErreur = imageRefusee ? `${id}-erreur` : ''
  const decrit = parEspaces(idAide, idErreur) || undefined
  const aide = champ.aide ? <p id={idAide} className={styles.help}>{champ.aide}</p> : null

  if (champ.type === 'radio' || champ.type === 'checks') {
    const plusieurs = champ.type === 'checks'
    const options = champ.options ?? []
    const cochees: readonly string[] = Array.isArray(valeur) ? valeur : []
    const choisie = typeof valeur === 'string' ? valeur : ''
    const basculer = (option: string, coche: boolean) =>
      onChange(champ.id, options.map(([o]) => o).filter((o) => (o === option ? coche : cochees.includes(o))))
    // Le bouton disparaît avec la réponse : le focus va d'abord au premier choix de la question, pour ne pas se perdre.
    const retirer = (e: MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.parentElement?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus()
      onChange(champ.id, '')
    }
    return (
      <fieldset className={classe} aria-describedby={decrit}>
        <legend className={styles.lbl}>{champ.libelle}</legend>
        <div className={parEspaces(styles.chips, champ.colonne && styles.col)}>
          {options.map(([option, libelle]) => (
            <label key={option} className={styles.chip}>
              <input
                type={plusieurs ? 'checkbox' : 'radio'} name={id} value={option}
                checked={plusieurs ? cochees.includes(option) : choisie === option}
                onChange={(e) => (plusieurs ? basculer(option, e.target.checked) : onChange(champ.id, option))}
              />
              <span>{libelle}</span>
            </label>
          ))}
        </div>
        {aide}
        {!plusieurs && choisie !== '' && (
          <button type="button" className={styles.link} aria-label={`${RETIRER} : ${champ.libelle}`} onClick={retirer}>{RETIRER}</button>
        )}
      </fieldset>
    )
  }

  if (champ.type === 'check') {
    return (
      <div className={classe}>
        <label className={styles.tick}>
          <input type="checkbox" id={id} name={champ.id} checked={valeur === true} aria-describedby={decrit} onChange={(e) => onChange(champ.id, e.target.checked)} />
          {champ.libelle}
        </label>
        {aide}
      </div>
    )
  }

  const commun = {
    id,
    name: champ.id,
    value: typeof valeur === 'string' ? valeur : '',
    maxLength: TEXTE_REPONSE_MAX,
    autoComplete: champ.autocomplete ?? 'off',
    placeholder: champ.exemple,
    'aria-describedby': decrit,
    'aria-invalid': imageRefusee || undefined,
  }
  return (
    <div className={classe}>
      <label htmlFor={id}>{champ.libelle}</label>
      {champ.type === 'textarea'
        ? <textarea {...commun} onChange={(e) => onChange(champ.id, e.target.value)} />
        : <input {...commun} type={champ.type} inputMode={champ.clavier} onChange={(e) => onChange(champ.id, e.target.value)} />}
      {aide}
      {imageRefusee && <p id={idErreur} role="alert" className={parEspaces(styles.help, styles.erreur)}>{T.champ.imageRefusee}</p>}
    </div>
  )
}
