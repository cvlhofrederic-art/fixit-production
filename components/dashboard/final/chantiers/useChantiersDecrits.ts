'use client'

import { useMemo } from 'react'
import { useChantiers, type Chantiers } from '@/hooks/dashboard/useChantiers'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { chefDuChantier } from '@/lib/btp/liste-chantiers'
import { numerosDesObras } from '@/lib/btp/numero-obra'
import type { FacturePainel } from '@/lib/btp/painel'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import { repartitionDepensesObra, type DepenseObra } from '@/lib/btp/rentabilite-obra'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { decrireChantier, nomDeLEmploye } from '../commun/chantier'
import type { EntreeEcran } from '../commun/EcranFinal'
import { donneeOuManque, estManque, type Manque } from '../commun/manque'
import { useTelephones } from '../commun/useTelephones'
import type { LigneChantier } from './lignes'
import type { CoutsDuChantier } from './RentabiliteDuChantier'

export interface ChantiersDecrits {
  ecran: Chantiers
  /** Tous les chantiers rendus à ce compte, dans l'ordre du serveur. */
  chantiers: readonly LigneChantier[]
  /** Ce sont tous ceux de la société ; sinon, ni numéro ni total. */
  toutes: true | Manque
  aujourdhui: Date
  /** Dépenses de tous les chantiers, ou pourquoi elles manquent : sans elles, ni total ni bénéfice. */
  depenses: readonly DepenseObra[] | Manque
  /** Coûts et bénéfice d'un chantier ; absents si sa valeur ou ses dates manquent. */
  coutsDe: (chantier: LigneChantier) => CoutsDuChantier | undefined
  autresEmployesDe: (chantier: LigneChantier) => string[]
}

/** Chantiers du compte, prêts à montrer : numéro, retard, chef d'équipe, client et coûts. */
export function useChantiersDecrits(
  { artisan, droits, documents, isPt }: Pick<EntreeEcran, 'artisan' | 'droits'> & { documents: readonly FacturePainel[]; isPt: boolean },
): ChantiersDecrits {
  const ecran = useChantiers({ artisan, orgRole: 'pro_societe', isPt, pays: paysFicheBtp(artisan) ?? undefined })
  const { chantiers: lus, paysSociete, depenses, documents: { employesActifs, lus: { employes: employesLus } } } = ecran
  const { items: equipes } = useBTPData<{ nom: string; chantierId?: string }>({
    table: 'equipes', artisanId: artisan.id, userId: artisan.user_id || '', orgRole: 'pro_societe', autoImport: false,
  })
  const telephoneDe = useTelephones({ artisan, droits, documents, obras: lus })
  const toutes = donneeOuManque(droits.modifie('chantiers'), ecran.lue, true as const, ecran.coupee)
  const jour = cleDate(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const chantiers = useMemo(() => {
    const contexte = {
      aujourdhui, paysSociete, equipes, telephoneDe, numeros: toutes === true ? numerosDesObras(lus) : new Map<string, string>(),
      employes: employesLus ? employesActifs : undefined,
    }
    return lus.map((chantier) => decrireChantier(chantier, contexte))
  }, [lus, aujourdhui, paysSociete, equipes, telephoneDe, toutes, employesLus, employesActifs])

  const depensesLues = donneeOuManque(droits.modifie('compta_btp'), depenses.lues, depenses.toutes, depenses.coupees)
  const coutsDe = ({ id, fiche }: LigneChantier): CoutsDuChantier | undefined => {
    const renta = ecran.rentabilite.getRenta(fiche)
    if (!renta) return undefined
    return {
      renta, employes: donneeOuManque(true, employesLus, true as const),
      depenses: estManque(depensesLues) ? depensesLues : repartitionDepensesObra(depensesLues, id),
    }
  }
  const autresEmployesDe = ({ fiche: { membres_ids: ids = [] } }: LigneChantier): string[] => {
    const chef = chefDuChantier(ids, employesActifs)?.id
    return employesActifs.filter(({ id }) => id !== chef && ids.includes(id)).map(nomDeLEmploye)
  }
  return { ecran, chantiers, toutes, aujourdhui, depenses: depensesLues, coutsDe, autresEmployesDe }
}
