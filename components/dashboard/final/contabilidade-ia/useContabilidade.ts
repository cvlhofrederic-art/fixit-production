'use client'

import { useMemo } from 'react'
import { useVueRentabilite } from '@/hooks/dashboard/useComptaBtp'
import { estLue } from '@/hooks/dashboard/usePainelBtp'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { chiffrerMembre, societeEmployeur, type Membre } from '@/lib/btp/equipes'
import type { FacturePainel } from '@/lib/btp/painel'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import { COMPANY_TYPES } from '@/lib/config/companyTypes'
import { useBTPData, useChargesFixes, type useBTPSettings } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import { couleursDesChantiers } from '../commun/couleurs-chantiers'
import type { EntreeEcran } from '../commun/EcranFinal'
import { donneeOuManque, estManque } from '../commun/manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useObras } from '../commun/useObras'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import { lignesDesMembres } from '../equipes/lignes'
import { bilanDeLaSociete } from './bilan'
import { lignesDesCharges, type LigneDeCharge } from './charges'
import { facturesARattacher, lignesDesChantiers, nombreSur } from './lignes'

export interface EntreeContabilidade extends EntreeEcran, EntreeFacturation {
  reglages: ReturnType<typeof useBTPSettings>
}

/** Les listes de la société, et ce que ce compte en reçoit : le serveur n'envoie ni les réglages ni l'équipe à un comptable. */
function useLectures({ artisan, droits, reglages, documents, lectureDocuments, relireDocuments }: EntreeContabilidade) {
  const compte = artisan.user_id || artisan.id
  const societe = { artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false } as const
  const patienceEpuisee = usePatienceEpuisee()
  const obras = useObras({ artisan, droits })
  const vue = useVueRentabilite()
  const charges = useChargesFixes({ artisanId: compte, userId: compte })
  const depenses = useBTPData<DepenseObra & { id: string }>({ table: 'depenses', ...societe })
  const membres = useBTPData<Membre>({ table: 'membres', ...societe })
  const factures = useFacturation({ artisan, documents, lectureDocuments, relireDocuments }, patienceEpuisee)
  const enLecture = [obras, vue].some((lecture) => lecture.enLecture) || [charges, depenses, membres, reglages].some(({ loading }) => loading) || !factures.repondu
  return {
    pret: useUneFoisVrai(patienceEpuisee || !enLecture),
    obras, vue: vue.vue, charges, membres, depenses,
    documents: donneeOuManque(droits.ouvre('factures'), factures.lues, documents as readonly FacturePainel[]),
    settings: donneeOuManque(droits.modifie('settings'), !reglages.loading && !reglages.error, reglages.settings),
    relire: () => {
      if (!factures.lues) relireDocuments()
      const listes = [obras.relire(), vue.relire(), charges.refresh(), depenses.refresh(), membres.refresh()]
      void Promise.all(reglages.error ? [...listes, reglages.refresh()] : listes)
    },
  }
}

type NouvelleCharge = Pick<LigneDeCharge, 'label' | 'montant' | 'frequence' | 'categorie'>

/**
 * Ajout et suppression d'une charge, vrais une fois faits. La réponse peut se perdre après l'écriture : la liste relue dit
 * alors ce qu'il en est, sinon la même charge renvoyée compterait deux fois.
 */
function gestesDesCharges(charges: ReturnType<typeof useChargesFixes>) {
  return {
    ajouterUneCharge: async (charge: NouvelleCharge): Promise<boolean> => {
      const connues = new Set(charges.items.map(({ id }) => id))
      if (await charges.add(charge)) return true
      return lignesDesCharges(await charges.refresh() ?? []).some(({ id, label, montant, frequence, categorie }) =>
        !connues.has(id) && label === charge.label && montant === charge.montant && frequence === charge.frequence && categorie === charge.categorie)
    },
    supprimerUneCharge: async (supprimee: string): Promise<boolean> => {
      if (await charges.remove(supprimee)) return true
      const relues = await charges.refresh()
      return relues !== null && !lignesDesCharges(relues).some(({ id }) => id === supprimee)
    },
  }
}

/**
 * Tout ce que montre la Comptabilité intelligente. Une donnée absente dit pourquoi elle manque : jamais une valeur par
 * défaut à la place d'un réglage que ce compte ne reçoit pas.
 */
export function useContabilidade(entree: EntreeContabilidade) {
  const { artisan, droits, reglages } = entree
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const jour = cleDate(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const { pret, obras, vue, charges, membres, depenses, documents, settings, relire } = useLectures(entree)

  const { obras: fiches, numeros, toutesLesObras } = obras
  const { items: depensesRendues } = depenses
  const depensesPermises = droits.modifie('compta_btp')
  const depensesLues = depensesPermises && estLue(depenses) && !depenses.coupee ? depensesRendues : null
  const documentsLus = estManque(documents) ? null : documents
  const chantiersConnus = toutesLesObras === true
  const lignes = useMemo(() => lignesDesChantiers({
    vue: vue?.lignes ?? [], obras: fiches, numeros, couleurs: chantiersConnus ? couleursDesChantiers(fiches) : new Map(),
    depenses: depensesLues, documents: documentsLus, coupee: vue?.coupee, aujourdhui, paysSociete: pays,
  }), [vue, fiches, numeros, chantiersConnus, depensesLues, documentsLus, aujourdhui, pays])

  const lignesChiffrees = useMemo(() => lignes.filter(({ chiffre }) => chiffre), [lignes])

  const lignesDeCharges = useMemo(() => lignesDesCharges(charges.items), [charges.items])
  // Un ajout refusé met la liste en erreur : lue et vide, elle l'est toujours, et la charge à renvoyer reste à l'écran.
  const chargesLues = useUneFoisVrai(estLue(charges))
  const chargesFixes = donneeOuManque(droits.modifie('comptabilite'), chargesLues, lignesDeCharges, charges.coupee)

  const { country, company_type: forme } = reglages.settings
  const { items: fichesDesMembres } = membres
  const equipe = useMemo(() => {
    const employeur = societeEmployeur({ country, company_type: forme })
    return lignesDesMembres(fichesDesMembres.map((membre) => chiffrerMembre(membre, employeur)), [], isPt)
  }, [fichesDesMembres, country, forme, isPt])

  const bilan = bilanDeLaSociete({
    lignes: donneeOuManque(!vue?.restreinte, vue !== null, lignes, vue?.coupee), documents, charges: chargesFixes,
    depenses: donneeOuManque(depensesPermises, estLue(depenses), depensesRendues, depenses.coupee), depensesRecentes: depensesRendues,
    reglages: settings, reglagesEnregistres: reglages.enregistres, pays, aujourdhui,
  })
  return {
    ...bilan, pret, pays, relire, settings, chargesFixes, chantiersConnus: toutesLesObras,
    /** Les chantiers rendus se montrent même si la liste est coupée. */
    chantiers: donneeOuManque(!vue?.restreinte, vue !== null, lignesChiffrees),
    chantiersCoupes: vue?.coupee === true,
    depensesConnues: depensesLues !== null,
    aRattacher: documentsLus && !vue?.coupee ? facturesARattacher(documentsLus, vue?.lignes ?? []) : 0,
    reglagesEnregistres: reglages.enregistres,
    /** Aucun impôt sur les sociétés par défaut pour cette forme, et aucun taux réglé qui dirait l'option. */
    impotSurLeRevenu: !((COMPANY_TYPES[forme]?.default_taux_is ?? 0) > 0 || nombreSur(reglages.settings.taux_is) > 0),
    lectures: { factures: documents, depenses: donneeOuManque(depensesPermises, estLue(depenses), true), fiches: toutesLesObras, charges: chargesFixes, reglages: settings },
    ...gestesDesCharges(charges), relireLesDepenses: depenses.refresh,
    equipe: donneeOuManque(droits.modifie('equipes'), estLue(membres), equipe),
    equipeCoupee: membres.coupee,
  }
}

export type Contabilidade = ReturnType<typeof useContabilidade>
