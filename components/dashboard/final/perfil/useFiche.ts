import { useId } from 'react'
import type { SettingsForm, useSettings } from '@/hooks/dashboard/useSettings'
import { useSaisie, type Faute } from '../commun/useSaisie'
import { dansSaLangue, dire } from './messages'

export type ReglagesDeLaFiche = ReturnType<typeof useSettings>

/** Champs que l'on tape ; les deux autres sont des nombres, choisis dans une liste. */
type ChampsEcrits = Omit<SettingsForm, 'auto_block_duration_minutes' | 'zone_radius_km'>

/** Longueurs admises par le serveur (artisanSettingsPostSchema) : un champ trop long se dit, il ne se coupe pas. */
const LONGUEURS: Readonly<Partial<Record<keyof ChampsEcrits, number>>> = {
  company_name: 200, email: 200, phone: 20, bio: 5000, auto_reply_message: 1000, rcs_number: 100, ape_code: 20, share_capital: 50, tva_intra: 50,
  insurance_name: 200, insurance_number: 100, insurance_coverage: 200, mediator_name: 200, mediator_url: 500,
}

/** Les mêmes adresses que le serveur (artisanSettingsPostSchema) : sans accent, un point entre deux caractères. */
function estUnEmail(valeur: string): boolean {
  const [compte, domaine = '', ...reste] = valeur.trim().split('@')
  const parties = domaine.split('.')
  return reste.length === 0 && /^[\w'+.-]*[\w+-]$/.test(compte) && !compte.startsWith('.') && !compte.includes('..')
    && parties.every((partie) => /^[a-z\d][a-z\d-]*$/i.test(partie)) && /\.[a-z]{2,}$/i.test(domaine)
}

/** Le site est imprimé sur les documents : le serveur n'admet que https et un vrai nom de domaine. */
function estUnSiteSur(valeur: string): boolean {
  if (!URL.canParse(valeur.trim())) return false
  const { protocol, hostname } = new URL(valeur.trim())
  return protocol === 'https:' && hostname.includes('.')
}

/** Ce que chaque champ exige en plus de sa longueur. Vide, le site n'est pas indiqué. */
const EXIGENCES: Readonly<Partial<Record<keyof ChampsEcrits, { admet: (valeur: string) => boolean; fr: string; pt: string }>>> = {
  company_name: { admet: (valeur) => valeur.trim() !== '', fr: "Indiquez le nom de l'entreprise.", pt: 'Indique o nome da empresa.' },
  email: { admet: estUnEmail, fr: 'Indiquez un e-mail valide.', pt: 'Indique um email válido.' },
  mediator_url: { admet: (valeur) => valeur.trim() === '' || estUnSiteSur(valeur), fr: 'Le site web doit commencer par https://.', pt: 'O sítio web tem de começar por https://.' },
}

/** Ce que le serveur refuserait, dit avant l'envoi et devant le champ. */
function erreurDuChamp(champ: keyof ChampsEcrits, valeur: string, isPt: boolean): string | undefined {
  const maximum = LONGUEURS[champ]
  if (maximum && valeur.length > maximum) return isPt ? `Texto demasiado longo: ${maximum} caracteres no máximo.` : `Texte trop long : ${maximum} caractères au maximum.`
  const exigence = EXIGENCES[champ]
  if (!exigence || exigence.admet(valeur)) return undefined
  return isPt ? exigence.pt : exigence.fr
}

/** Première erreur parmi les champs changés : une ancienne valeur n'empêche pas d'enregistrer le reste. */
function fauteDe(saisie: ChampsEcrits, changes: ReadonlyArray<keyof SettingsForm>, isPt: boolean): Faute<ChampsEcrits> | undefined {
  for (const champ of Object.keys(LONGUEURS) as Array<keyof ChampsEcrits>) {
    const message = changes.includes(champ) ? erreurDuChamp(champ, saisie[champ], isPt) : undefined
    if (message) return { champ, message }
  }
  return undefined
}

/**
 * Fiche de la société : le bouton de l'en-tête, celui du profil et celui de l'agenda enregistrent les mêmes champs. Ceux de
 * l'agenda, hors du formulaire du profil, s'y rattachent par `idFormulaire`.
 */
export function useFiche({ settingsForm, setSettingsForm, champsNonEnregistres, savingSettings, enregistrerLaFiche }: ReglagesDeLaFiche, isPt: boolean) {
  const idFormulaire = useId()
  const { formulaire, champ, refuser } = useSaisie<ChampsEcrits>(settingsForm, (changer) => setSettingsForm((avant) => ({ ...avant, ...changer(avant) })))
  const enregistrer = async () => {
    if (savingSettings) return
    const faute = fauteDe(settingsForm, champsNonEnregistres ?? [], isPt)
    if (faute) { refuser(faute); return }
    const annonce = await enregistrerLaFiche()
    if (annonce) dire(dansSaLangue(annonce, isPt))
  }
  return {
    idFormulaire, formulaire, champ, enregistrer, enCours: savingSettings,
    duree: settingsForm.auto_block_duration_minutes,
    changerLaDuree: (minutes: number) => setSettingsForm((avant) => ({ ...avant, auto_block_duration_minutes: minutes })),
  }
}

export type Fiche = ReturnType<typeof useFiche>
