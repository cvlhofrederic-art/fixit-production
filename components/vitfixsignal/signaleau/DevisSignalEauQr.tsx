'use client'

// ── Vitfix Signal — constat Signal'Eau : demande de devis ──────────────────────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 13 (arbitrages 30 et 34). Proposée sous le document quand le résident a déclaré
// des dommages dans sa partie, avec une preuve de signalement valable :
//   - formulaire pré-rempli depuis la partie du résident (nom, téléphone, e-mail, adresse, nature des dommages,
//     assureur, contrat), modifiable ; la demande va à Vitfix, jamais au cabinet, et le texte le dit ;
//   - contrôlé à l'écran avec le schéma de la route (demandeDevisSchema) : un formulaire refusé ne part pas et n'entame
//     pas la limite par adresse IP ; erreur sous chaque champ, reliée par aria-describedby, focus sur le premier ;
//   - corps : les champs du schéma seulement, jamais une réponse de l'autre partie ;
//   - bouton désactivé pendant l'envoi ; échecs : phrases fixes (T.erreursEnvoi) ; confirmation après l'envoi.

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { parEspaces } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import { ERREURS_ENVOI_SIGNALEAU, adresseSinistreSignalEau } from '@/components/vitfixsignal/signaleau/LienSignalEauQr'
import { demanderDevisConstat, type CodeLienConstatQr } from '@/lib/vitfixsignal/constat-dde/api-liens'
import {
  DEVIS_ADRESSE_MAX, DEVIS_ASSUREUR_MAX, DEVIS_CONTRAT_MAX, DEVIS_DOMMAGES_MAX, DEVIS_EMAIL_MAX, DEVIS_NOM_MAX, DEVIS_TELEPHONE_MAX,
  demandeDevisSchema,
} from '@/lib/vitfixsignal/constat-dde/devis'
import { reponseSignatureOuPhoto } from '@/lib/vitfixsignal/constat-dde/liens'
import { partieResident, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const CHAMPS = ['nom', 'telephone', 'email', 'adresse', 'dommages', 'assureur', 'contrat'] as const
type ChampDevis = (typeof CHAMPS)[number]
type Saisie = Record<ChampDevis, string>

const MAX: Readonly<Record<ChampDevis, number>> = {
  nom: DEVIS_NOM_MAX, telephone: DEVIS_TELEPHONE_MAX, email: DEVIS_EMAIL_MAX, adresse: DEVIS_ADRESSE_MAX, dommages: DEVIS_DOMMAGES_MAX,
  assureur: DEVIS_ASSUREUR_MAX, contrat: DEVIS_CONTRAT_MAX,
}
/** Type et remplissage automatique de chaque champ ; adresse et dommages sur plusieurs lignes. */
const SAISIE: Readonly<Record<ChampDevis, { type?: 'tel' | 'email'; auto: string; lignes?: true }>> = {
  nom: { auto: 'name' }, telephone: { type: 'tel', auto: 'tel' }, email: { type: 'email', auto: 'email' },
  adresse: { auto: 'street-address', lignes: true }, dommages: { auto: 'off', lignes: true }, assureur: { auto: 'off' }, contrat: { auto: 'off' },
}
const estChamp = (v: unknown): v is ChampDevis => typeof v === 'string' && (CHAMPS as readonly string[]).includes(v)

/** Formulaire pré-rempli depuis la partie du résident ; adresse du sinistre quand la sienne est « la même » ou vide. */
function preRemplir(v: ValeursSignalEau): Saisie {
  const p = partieResident(v).toLowerCase()
  const lu = (cle: string): string => {
    const valeur = v[`${p}_${cle}`]
    return typeof valeur === 'string' ? valeur : ''
  }
  const adresse = v[`${p}_meme`] === true ? '' : lu('adr').trim()
  return {
    nom: lu('nom'), telephone: lu('tel'), email: lu('mail'), adresse: adresse || adresseSinistreSignalEau(v), dommages: lu('dom_nat'),
    assureur: lu('ass'), contrat: lu('contrat'),
  }
}

/** Phrase d'un champ refusé par le schéma de la route. */
function messageChamp(champ: ChampDevis, issue: Readonly<{ code: string }>): string {
  if (issue.code === 'too_small') return T.devis.aRemplir
  if (issue.code === 'too_big') return remplir(T.devis.tropLong, { max: MAX[champ] })
  if (champ === 'email') return T.devis.emailInvalide
  return T.devis.refuse
}

export interface PropsDevisSignalEauQr {
  valeurs: ValeursSignalEau
  cabinetNom: string
  /** Preuve de signalement encore valable. */
  preuve: string
}

export default function DevisSignalEauQr({ valeurs, cabinetNom, preuve }: Readonly<PropsDevisSignalEauQr>) {
  const idBase = useId()
  const [vue, setVue] = useState<'repos' | 'formulaire' | 'envoyee'>('repos')
  const [saisie, setSaisie] = useState<Saisie>(() => preRemplir(valeurs))
  const [erreurs, setErreurs] = useState<Partial<Record<ChampDevis, string>>>({})
  const [envoi, setEnvoi] = useState(false)
  const envoiRef = useRef(false)
  const [echec, setEchec] = useState<CodeLienConstatQr | null>(null)
  const aFocaliser = useRef<string | null>(null)

  // Focus demandé par une action, dès l'affichage (avant tout autre effet) ; la demande reste tant que son élément
  // n'est pas affiché.
  useLayoutEffect(() => {
    const cible = aFocaliser.current
    if (cible === null) return
    const element = document.getElementById(cible)
    if (!element) return
    aFocaliser.current = null
    element.focus()
  })

  const id = (champ: string) => `${idBase}-devis-${champ}`
  const bouton = (variante: string) => parEspaces(styles.btn, variante)

  const ouvrir = () => {
    setSaisie(preRemplir(valeurs))
    setErreurs({})
    setEchec(null)
    setVue('formulaire')
    aFocaliser.current = id('titre')
  }

  const changer = (champ: ChampDevis, valeur: string) => {
    setSaisie((s) => ({ ...s, [champ]: valeur }))
    setErreurs((e) => (e[champ] ? { ...e, [champ]: undefined } : e))
  }

  const envoyer = async () => {
    if (envoiRef.current) return
    const refus: Partial<Record<ChampDevis, string>> = {}
    for (const champ of CHAMPS) if (reponseSignatureOuPhoto(champ, saisie[champ])) refus[champ] = T.champ.imageRefusee
    const controle = demandeDevisSchema.safeParse({ preuve, ...saisie })
    if (!controle.success) {
      for (const issue of controle.error.issues) {
        const champ = issue.path[0]
        if (estChamp(champ) && !refus[champ]) refus[champ] = messageChamp(champ, issue)
      }
    }
    const premier = CHAMPS.find((champ) => refus[champ])
    if (premier || !controle.success) {
      setErreurs(refus)
      // Preuve refusée par le schéma (forme) : la phrase commune, le serveur l'aurait refusée de même.
      setEchec(premier ? null : 'preuve_invalide')
      aFocaliser.current = premier ? id(premier) : null
      return
    }
    envoiRef.current = true
    setEnvoi(true)
    setEchec(null)
    const r = await demanderDevisConstat(controle.data)
    envoiRef.current = false
    setEnvoi(false)
    if (!r.ok) {
      setEchec(r.code)
      return
    }
    setVue('envoyee')
    aFocaliser.current = id('envoyee')
  }

  if (vue === 'envoyee') {
    return <p id={id('envoyee')} tabIndex={-1} role="status" className={parEspaces(styles.box, styles.ok)}>{T.devis.envoyee}</p>
  }
  if (vue === 'repos') {
    return <button id={id('ouvrir')} type="button" className={bouton(styles.ghost)} onClick={ouvrir}>{T.devis.ouvrir}</button>
  }
  return (
    <form
      className={parEspaces(styles.card, styles.acc)} noValidate aria-labelledby={id('titre')}
      onSubmit={(e) => { e.preventDefault(); void envoyer() }}
    >
      <h3 id={id('titre')} tabIndex={-1}>{T.devis.titre}</h3>
      <p>{T.devis.intro}</p>
      <p className={styles.box}>{remplir(T.devis.destinataire, { cabinet: cabinetNom })}</p>
      <div className={styles.fields}>
        {CHAMPS.map((champ) => {
          const erreur = erreurs[champ]
          const commun = {
            id: id(champ), name: champ, value: saisie[champ], maxLength: MAX[champ], autoComplete: SAISIE[champ].auto,
            'aria-invalid': erreur ? true : undefined, 'aria-describedby': erreur ? id(`${champ}-erreur`) : undefined,
          }
          return (
            <div key={champ} className={styles.field}>
              <label htmlFor={id(champ)}>{T.devis.champs[champ]}</label>
              {SAISIE[champ].lignes
                ? <textarea {...commun} onChange={(e) => changer(champ, e.target.value)} />
                : <input {...commun} type={SAISIE[champ].type ?? 'text'} onChange={(e) => changer(champ, e.target.value)} />}
              {erreur && <p id={id(`${champ}-erreur`)} className={parEspaces(styles.help, styles.erreur)}>{erreur}</p>}
            </div>
          )
        })}
      </div>
      <div className={styles.stack}>
        <button type="submit" className={bouton(styles.primary)} disabled={envoi}>{T.devis.envoyer}</button>
        <button
          type="button" className={bouton(styles.ghost)} disabled={envoi}
          onClick={() => { setVue('repos'); aFocaliser.current = id('ouvrir') }}
        >
          {T.devis.retour}
        </button>
      </div>
      {envoi && <p role="status" className={parEspaces(styles.small, styles.muted)}>{T.devis.envoi}</p>}
      {echec && <p role="alert" className={parEspaces(styles.box, styles.red)}>{remplir(ERREURS_ENVOI_SIGNALEAU[echec], { cabinet: cabinetNom })}</p>}
    </form>
  )
}
