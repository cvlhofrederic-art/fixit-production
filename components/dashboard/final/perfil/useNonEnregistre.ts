import { useEffect, useRef, useState } from 'react'
import type { ConditionsDuPro } from '@/hooks/dashboard/useConditionsIntervention'
import type { PaiementDuPro } from '@/hooks/dashboard/useModesDePaiement'
import type { SettingsForm } from '@/hooks/dashboard/useSettings'
import type { ZonesDuPro } from '@/hooks/dashboard/useZonesIntervention'
import { formulaireDepuisConditions } from '@/lib/conditions-intervention-formulaire'
import { useSortieGardee } from '../commun/sortieGardee'
import { useRetourFerme } from '../commun/useRetourFerme'

const pareils = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** « 50 » et « 50,00 » disent le même prix : la saisie se compare aussi une fois lue. */
function conditionsChangees({ pret, formulaire, apercu, enregistrees }: ConditionsDuPro): boolean {
  if (!pret) return false
  const reference = formulaireDepuisConditions(enregistrees)
  return !pareils(formulaire, reference) && !(apercu && pareils(formulaireDepuisConditions(apercu), reference))
}

interface Saisies {
  champsNonEnregistres: ReadonlyArray<keyof SettingsForm> | null
  paiement: PaiementDuPro
  zones: ZonesDuPro
  conditions: ConditionsDuPro
}

const DE_L_AGENDA = new Set<keyof SettingsForm>(['auto_reply_message', 'auto_block_duration_minutes'])

/**
 * Saisies pas encore enregistrées, carte par carte. La fiche est gardée par la page quand on change d'écran ; les moyens
 * de paiement, les zones et les conditions se perdraient, donc quitter l'écran se confirme.
 */
export function useNonEnregistre({ champsNonEnregistres, paiement, zones, conditions }: Saisies, isPt: boolean) {
  const [suite, setSuite] = useState<() => void>()
  const champs = champsNonEnregistres ?? []
  const cartes = [
    [champs.some((champ) => !DE_L_AGENDA.has(champ)), isPt ? 'perfil' : 'profil'],
    [champs.some((champ) => DE_L_AGENDA.has(champ)), 'agenda'],
  ] as const
  const locales = [
    [paiement.enregistres !== null && !pareils(paiement.reglages, paiement.enregistres), isPt ? 'pagamento' : 'paiement'],
    [zones.enregistrees !== null && !pareils(zones.zones, zones.enregistrees), isPt ? 'zonas' : 'zones'],
    [conditionsChangees(conditions), isPt ? 'condições' : 'conditions'],
  ] as const
  const nommer = (liste: ReadonlyArray<readonly [boolean, string]>) => liste.filter(([changee]) => changee).map(([, nom]) => nom)
  const perdues = nommer(locales)
  const toutes = [...nommer(cartes), ...perdues]
  const aEnregistrer = toutes.length > 0
  // Tout s'est enregistré pendant que la question était posée : elle n'a plus d'objet.
  if (suite && perdues.length === 0) setSuite(undefined)

  useEffect(() => {
    if (!aEnregistrer) return
    const prevenir = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', prevenir)
    return () => window.removeEventListener('beforeunload', prevenir)
  }, [aEnregistrer])
  useSortieGardee((demandee) => {
    if (perdues.length === 0) return false
    setSuite(() => demandee)
    return true
  })
  // Le Retour du navigateur ne passe pas par la page : il pose la même question. Quitter reprend ensuite deux entrées, celle que
  // la saisie a posée et celle de cet écran.
  const partie = useRef(false)
  useRetourFerme(perdues.length > 0, () => {
    if (!partie.current) {
      setSuite(() => () => {
        partie.current = true
        window.history.go(-2)
      })
    }
    return partie.current
  })
  return { toutes, perdues, suite, rester: () => setSuite(undefined) }
}
