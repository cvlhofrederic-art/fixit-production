'use client'

import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useListeLue } from '@/hooks/dashboard/useListeLue'
import { chiffrerMembre, societeEmployeur, type Membre, type MembreChiffre, type SocieteEmployeur } from '@/lib/btp/equipes'
import {
  champManquant, membreDeLaSaisie, propositionsDeFiche, saisieDuMembre, saisieVierge,
  type ModeCalcul, type Propositions, type SaisieMembre,
} from '@/lib/btp/fiche-membre'
import { useBTPData, type BTPSettings } from '@/lib/hooks/use-btp-data'
import type { Artisan } from '@/lib/types'

export interface EntreeMembresBtp {
  artisan: Artisan
  /**
   * Réglages de la société (useBTPSettings) : pays et forme donnent les taux de charges. Tant qu'ils ne sont pas lus, les
   * coûts sont ceux des taux par défaut du pays ; l'écran sait s'ils le sont par `loading` et `error` de useBTPSettings.
   */
  reglages: Pick<BTPSettings, 'country' | 'company_type'>
  /** Pays qui donne la semaine proposée à une nouvelle fiche (paysDeLaSociete). */
  paysDesHeures: 'FR' | 'PT'
}

export type ResultatFiche<Champ extends string> =
  | { ok: true }
  /** Champ obligatoire vide (rien n'est parti), ou 'refus' : serveur ou réseau, raison déjà affichée par useBTPData. */
  | { ok: false; raison: Champ | 'refus' }

export interface MembresBtp {
  /** Toutes les personnes, dans l'ordre du serveur, avec leur coût réel (`payroll` null : coût inconnu). */
  membres: MembreChiffre[]
  actifs: MembreChiffre[]
  inactifs: MembreChiffre[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** Faux : la liste est inconnue (pas encore lue, ou lecture ratée), pas vide. */
  lue: boolean
  /** Le serveur n'a rendu que les fiches les plus récentes : un nombre ou une moyenne serait faux. */
  coupee: boolean
  societe: SocieteEmployeur
  propositions: Propositions

  /** Personne dont la fiche est ouverte ; null pour une nouvelle fiche. */
  membreOuvert: Membre | null
  /** Fiche en cours. `fermerFiche` ne l'efface pas ; un enregistrement réussi la remet à zéro. */
  saisie: SaisieMembre
  setSaisie: Dispatch<SetStateAction<SaisieMembre>>
  /** Gardé d'une fiche à l'autre. */
  modeCalcul: ModeCalcul
  setModeCalcul: Dispatch<SetStateAction<ModeCalcul>>
  /** Remplit la fiche : celle de la personne, une fiche vierge pour null, ou la `saisie` qu'on lui rend. */
  ouvrirFiche: (membre: Membre | null, saisie?: SaisieMembre) => void
  /** Oublie la personne ouverte : sans cela, la fiche suivante la modifierait. */
  fermerFiche: () => void
  enEnregistrement: boolean
  /** Crée ou modifie. En cas d'échec, la saisie et la personne ouverte restent. */
  enregistrer: () => Promise<ResultatFiche<'prenom' | 'nom'>>
  /** Rend vrai une fois enregistré, faux en cas d'échec (raison déjà affichée). */
  changerActif: (membre: Pick<Membre, 'id' | 'actif'>) => Promise<boolean>
  /** Sans confirmation : à l'écran de la demander. Rend vrai une fois supprimé, faux en cas d'échec (raison déjà affichée). */
  supprimer: (id: string) => Promise<boolean>
}

/** Personnes d'une société BTP : liste, coûts, fiche, activation, suppression. Partagé par l'écran Équipes actuel et par le design final. */
export function useMembresBtp({ artisan, reglages, paysDesHeures }: EntreeMembresBtp): MembresBtp {
  const lecture = useBTPData<Membre>({ table: 'membres', artisanId: artisan?.id || '', userId: artisan?.user_id || '' })
  const { items, loading, coupee, add, update, remove } = lecture
  const lue = useListeLue(lecture)

  const { country, company_type } = reglages
  const societe = useMemo(() => societeEmployeur({ country, company_type }), [country, company_type])
  const membres = useMemo(() => items.map(m => chiffrerMembre(m, societe)), [items, societe])
  const propositions = propositionsDeFiche(societe, paysDesHeures)

  const [membreOuvert, setMembreOuvert] = useState<Membre | null>(null)
  const [saisie, setSaisie] = useState(() => saisieVierge(propositions))
  const [modeCalcul, setModeCalcul] = useState<ModeCalcul>('auto')
  const [enEnregistrement, setEnEnregistrement] = useState(false)

  const ouvrirFiche = (membre: Membre | null, reprise?: SaisieMembre) => {
    setMembreOuvert(membre)
    setSaisie(reprise ?? (membre ? saisieDuMembre(membre, propositions) : saisieVierge(propositions)))
  }

  const enregistrer: MembresBtp['enregistrer'] = async () => {
    const manque = champManquant(saisie)
    if (manque) return { ok: false, raison: manque }
    setEnEnregistrement(true)
    const donnees = membreDeLaSaisie(saisie)
    const enregistre = membreOuvert ? await update(membreOuvert.id, donnees) : (await add(donnees)) !== null
    setEnEnregistrement(false)
    if (!enregistre) return { ok: false, raison: 'refus' }
    ouvrirFiche(null)
    return { ok: true }
  }

  return {
    membres,
    actifs: membres.filter(m => m.actif !== false),
    inactifs: membres.filter(m => m.actif === false),
    enLecture: loading,
    lue,
    coupee,
    societe,
    propositions,
    membreOuvert, saisie, setSaisie, modeCalcul, setModeCalcul,
    ouvrirFiche,
    fermerFiche: () => setMembreOuvert(null),
    enEnregistrement,
    enregistrer,
    changerActif: m => update(m.id, { actif: m.actif === false }),
    supprimer: remove,
  }
}
