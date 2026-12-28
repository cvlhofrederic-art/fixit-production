'use client'

import { useRef, useState, type RefObject } from 'react'
import { Euro, FileText, Save } from 'lucide-react'
import { toast } from 'sonner'
import { CATEGORIES } from '@/lib/marches/categories'
import type { PreferencesMarches } from '@/lib/marches/types'
import { useLocale } from '@/lib/i18n/context'
import { Champ, Interrupteur } from '../commun/Champ'
import { classes } from '../commun/classes'
import { euros } from '../commun/formats'
import { phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { dire, MODES, nomDeCategorie } from './textes'
import { useUnSeulEnvoi } from './useUnSeulEnvoi'

/** Limites de la route. */
const SPECIALITES_AU_PLUS = 20
const LETTRES_DE_LA_PRESENTATION = 2000
const JOUR_AU_PLUS = 10_000
const HEURE_AU_PLUS = 1_000

/** Ce qui se tape dans le formulaire : les tarifs restent du texte tant qu'ils ne sont pas enregistrés. */
export interface SaisieDesPreferences extends Omit<PreferencesMarches, 'marches_tarif_journalier' | 'marches_tarif_horaire'> { jour: string; heure: string }

export const saisieDe = ({ marches_tarif_journalier: jour, marches_tarif_horaire: heure, ...preferences }: PreferencesMarches): SaisieDesPreferences => ({
  ...preferences, jour: jour === null ? '' : String(jour), heure: heure === null ? '' : String(heure),
})
const montantDe = (texte: string): number | null => (texte.trim() ? Number(texte) : null)
const preferencesDe = ({ jour, heure, marches_description: texte, ...preferences }: SaisieDesPreferences): PreferencesMarches => ({
  ...preferences, marches_tarif_journalier: montantDe(jour), marches_tarif_horaire: montantDe(heure), marches_description: texte.trim(),
})

interface PreferencesBolsaProps {
  saisie: SaisieDesPreferences
  setSaisie: (saisie: SaisieDesPreferences) => void
  /** Préférences non lues : rien à montrer, et rien à enregistrer par-dessus. */
  manque?: Manque
  lectureSeule: boolean
  /** Dit elle-même le résultat. */
  enregistrer: (preferences: PreferencesMarches) => Promise<boolean>
}

type Tarif = 'jour' | 'heure'

/** Quatrième onglet : ce que la société veut recevoir et comment elle se présente. */
export function PreferencesBolsa({ saisie, setSaisie, manque, lectureSeule, enregistrer }: Readonly<PreferencesBolsaProps>) {
  const isPt = useLocale() === 'pt'
  const uneFois = useUnSeulEnvoi()
  const [faute, setFaute] = useState<Tarif>()
  const jour = useRef<HTMLInputElement>(null)
  const heure = useRef<HTMLInputElement>(null)
  if (manque) return <div className="card"><p className="vazio">{phraseDuManque(manque, isPt)}</p></div>

  const saisir = (champs: Partial<SaisieDesPreferences>) => {
    setSaisie({ ...saisie, ...champs })
    setFaute(undefined)
  }
  const verifier = (): string | undefined => {
    const tarifs: readonly [Tarif, RefObject<HTMLInputElement | null>, number][] = [['jour', jour, JOUR_AU_PLUS], ['heure', heure, HEURE_AU_PLUS]]
    const fautif = tarifs.find(([nom, champ, plafond]) => champ.current?.validity.badInput || Number(saisie[nom]) < 0 || Number(saisie[nom]) > plafond)
    setFaute(fautif?.[0])
    fautif?.[1].current?.focus()
    if (fautif) return isPt ? `Verifique a tarifa: entre 0 e ${euros(fautif[2])}` : `Vérifiez le tarif : entre 0 et ${euros(fautif[2])}`
    const nombre = saisie.marches_categories.length
    if (nombre === 0) return isPt ? 'Escolha pelo menos uma especialidade' : 'Choisissez au moins une spécialité'
    if (nombre > SPECIALITES_AU_PLUS) return isPt ? `Escolha no máximo ${SPECIALITES_AU_PLUS} especialidades` : `Choisissez ${SPECIALITES_AU_PLUS} spécialités au plus`
    return undefined
  }
  const envoyer = async () => {
    const refus = verifier()
    if (refus) {
      toast.error(refus)
      return
    }
    await uneFois(() => enregistrer(preferencesDe(saisie)))
  }
  const titre = isPt ? 'As minhas preferências' : 'Mes préférences'
  return (
    <article className="card bo-defs">
      <h2 className="oc-h">{titre}</h2>
      <fieldset disabled={lectureSeule} aria-label={titre}>
        <Interrupteur
          libelle={isPt ? 'Receber novas oportunidades' : 'Recevoir de nouvelles opportunités'}
          checked={saisie.marches_opt_in} onChange={(e) => saisir({ marches_opt_in: e.target.checked })}
        />
        <Specialites choisies={saisie.marches_categories} choisir={(ids) => saisir({ marches_categories: ids })} isPt={isPt} />
        <ModeDeTravail choisi={saisie.marches_work_mode} choisir={(id) => saisir({ marches_work_mode: id })} isPt={isPt} />
        <div className="oc-g2">
          <Champ
            libelle={isPt ? 'Tarifa diária (€)' : 'Tarif journalier (€)'} icone={Euro} couleur="g" type="number" min="0" max={JOUR_AU_PLUS} step="any"
            enErreur={faute === 'jour'} ref={jour} value={saisie.jour} onChange={(e) => saisir({ jour: e.target.value })}
          />
          <Champ
            libelle={isPt ? 'Tarifa horária (€)' : 'Tarif horaire (€)'} icone={Euro} couleur="g" type="number" min="0" max={HEURE_AU_PLUS} step="any"
            enErreur={faute === 'heure'} ref={heure} value={saisie.heure} onChange={(e) => saisir({ heure: e.target.value })}
          />
        </div>
        <Champ
          genre="texte" libelle={isPt ? 'Texto de apresentação' : 'Texte de présentation'} icone={FileText} couleur="a" rows={4}
          maxLength={LETTRES_DE_LA_PRESENTATION} aide={resteAEcrire(saisie.marches_description.length, isPt)}
          value={saisie.marches_description} onChange={(e) => saisir({ marches_description: e.target.value })}
        />
        {!lectureSeule && (
          <div className="actions">
            <button type="button" className="btn btn-y" onClick={() => void envoyer()}><Save className="i" aria-hidden="true" />{isPt ? 'Guardar preferências' : 'Enregistrer les préférences'}</button>
          </div>
        )}
      </fieldset>
    </article>
  )
}

/** Le nombre de lettres ne se montre qu'à l'approche de la limite. */
function resteAEcrire(nombre: number, isPt: boolean): string | undefined {
  if (nombre < LETTRES_DE_LA_PRESENTATION * 0.8) return undefined
  return `${nombre}/${LETTRES_DE_LA_PRESENTATION} ${isPt ? 'caracteres' : 'caractères'}`
}

interface SpecialitesProps {
  choisies: readonly string[]
  choisir: (ids: string[]) => void
  isPt: boolean
}

function Specialites({ choisies, choisir, isPt }: Readonly<SpecialitesProps>) {
  const titre = isPt ? 'As minhas especialidades' : 'Mes spécialités'
  return (
    <>
      <h3 className="oc-h">{titre}</h3>
      <div className="bo-esp" role="group" aria-label={titre}>
        {CATEGORIES.map(({ id }) => {
          const nom = nomDeCategorie(id, isPt)
          const { icone: Icone, teinte } = metierDe(nom)
          const choisie = choisies.includes(id)
          return (
            <label key={id} className={classes(`chip tom tom-${teinte}`, choisie && 'on')}>
              <input type="checkbox" checked={choisie} onChange={() => choisir(choisie ? choisies.filter((autre) => autre !== id) : [...choisies, id])} />
              <Icone className="i" aria-hidden="true" />{nom}
            </label>
          )
        })}
      </div>
    </>
  )
}

function ModeDeTravail({ choisi, choisir, isPt }: Readonly<{ choisi: string; choisir: (id: string) => void; isPt: boolean }>) {
  const titre = isPt ? 'O meu modo de trabalho' : 'Mon mode de travail'
  return (
    <>
      <h3 className="oc-h">{titre}</h3>
      <div className="bo-modo" role="radiogroup" aria-label={titre}>
        {MODES.map(({ id, nom, detail }) => (
          <label key={id} className="oc-chk">
            <input type="radio" name="bo-modo" checked={choisi === id} onChange={() => choisir(id)} /> {dire(nom, isPt)} ({dire(detail, isPt)})
          </label>
        ))}
      </div>
    </>
  )
}
