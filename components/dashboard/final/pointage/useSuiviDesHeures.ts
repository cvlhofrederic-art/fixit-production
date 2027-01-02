'use client'

import { useEffect, useMemo, useRef } from 'react'
import type { ChantierDeLaSaisie, MembreDeLaSaisie } from '@/components/dashboard/btp/pointage/useSaisiePointage'
import { useListeLue } from '@/hooks/dashboard/useListeLue'
import { useMembresBtp } from '@/hooks/dashboard/useMembresBtp'
import { cleDate } from '@/lib/agenda/dates'
import { semaineDe, type PointageLu } from '@/lib/btp/pointages-historique'
import { complets, pointagesSuivis, type PersonneSuivie, type PointageSuivi } from '@/lib/btp/pointages-indicateurs'
import type { ContextePointage } from '@/lib/btp/pointage-regles'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useBTPData, useBTPSettings } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import type { Chantier } from '../commun/chantier'
import { couleursDesChantiers } from '../commun/couleurs-chantiers'
import type { EntreeEcran } from '../commun/EcranFinal'
import { ABSENT, nomCourt } from '../commun/formats'
import { donneeOuManque, type Manque } from '../commun/manque'
import { useObrasDecrites } from '../commun/useObrasDecrites'
import type { EntreeFacturation } from '../commun/useFacturation'
import { lignesDesMembres } from '../equipes/lignes'

export type EntreeSuivi = Pick<EntreeEcran, 'artisan' | 'droits'> & Pick<EntreeFacturation, 'documents'>

/** Un chantier supprimé, ou écrit à la main, n'a pas de couleur à lui. */
const SANS_COULEUR = 'var(--ink-3)'

/** Comment l'écran montre le chantier d'un pointage. */
export interface RepereDuChantier {
  /** « CH-001 », sinon son nom : de quoi le reconnaître en peu de place. */
  libelle: string
  /** Son nom, sans le lieu ; un tiret quand le pointage n'en a pas. */
  titre: string
  couleur: string
  /** Absente : supprimé, ou écrit à la main. */
  fiche?: Chantier
  supprime: boolean
}

export interface SuiviDesHeures {
  enLecture: boolean
  /** Le serveur a rendu la liste ; sinon elle est inconnue, pas vide. */
  lue: boolean
  /** Elle s'arrête à un plafond : complète seulement après le jour `depuis`. */
  coupee: boolean
  depuis: string | null
  pointages: readonly PointageSuivi[]
  /** Les mêmes, tels que le serveur les rend : ce que contient l'export. */
  brut: readonly PointageLu[]
  /** Toutes les personnes de la société, inactives comprises. */
  personnes: readonly PersonneSuivie[] | Manque
  /** Ce que propose la saisie à la main. */
  fiches: { membres: readonly MembreDeLaSaisie[]; chantiers: readonly ChantierDeLaSaisie[] }
  chantierDe: (pointage: Pick<PointageSuivi, 'chantierId' | 'chantier'>) => RepereDuChantier
  numeros: ReadonlyMap<string, string>
  /** AAAA-MM-JJ, comme `lundi` et `dimanche`, ceux de cette semaine. */
  aujourdhui: string
  lundi: string
  dimanche: string
  relire: () => Promise<unknown>
  ajouter: (pointage: Partial<PointageLu>) => Promise<unknown>
  supprimer: (id: string) => Promise<boolean>
}

/** Ce qui change dans mes pointages quand le téléphone en ouvre ou en ferme un. */
const empreinte = ({ pointageEnCours, historique }: ContextePointage): string =>
  [pointageEnCours?.id, ...historique.map(({ id, heureDepart }) => `${id}:${heureDepart ?? ''}`)].join('|')

/** Pointages, personnes et chantiers de la société : lus une fois pour tout l'écran du gérant. */
export function useSuiviDesHeures({ artisan, droits, documents }: EntreeSuivi, contexte: ContextePointage): SuiviDesHeures {
  const isPt = useLocale() === 'pt'
  const lecture = useBTPData<PointageLu>({ table: 'pointages', artisanId: artisan.id, userId: artisan.user_id || '' })
  const reglages = useBTPSettings(artisan)
  const equipe = useMembresBtp({ artisan, reglages: reglages.settings, paysDesHeures: paysDeLaSociete(artisan, isPt) })
  const { obras, toutesLesObras, numeros, chantiers, enLecture: chantiersEnLecture } = useObrasDecrites({ artisan, droits, documents })
  const lue = useListeLue(lecture)
  const { items: brut, coupee, loading: premiereLecture, refresh: relire } = lecture

  const { membres } = equipe
  const personnes = useMemo(() => lignesDesMembres(membres, [], isPt).map(({ id, nom, type, coutReelH, membre }): PersonneSuivie => ({
    id, nom, attendue: membre.actif !== false && (type === 'ouvrier' || type === 'chef_chantier'), coutHeure: coutReelH ?? null,
  })), [membres, isPt])
  const pointages = useMemo(() => pointagesSuivis(brut, personnes), [brut, personnes])
  const depuis = useMemo(() => complets(pointages, coupee), [pointages, coupee])
  const couleurs = useMemo(() => couleursDesChantiers(obras), [obras])

  const chantierDe: SuiviDesHeures['chantierDe'] = ({ chantierId, chantier }) => {
    const fiche = chantiers.get(chantierId)
    const titre = nomCourt(fiche?.titre || chantier) || ABSENT
    return {
      titre, fiche, libelle: numeros.get(chantierId) ?? titre, couleur: couleurs.get(chantierId) ?? SANS_COULEUR,
      supprime: !fiche && chantierId !== '' && toutesLesObras === true,
    }
  }

  // Le téléphone vient de pointer, à l'arrivée ou au départ : les totaux du gérant suivent. Pendant la première lecture,
  // partie avant ce pointage, une relecture n'aurait que la même réponse : elle attend qu'elle soit arrivée.
  const vus = useRef(empreinte(contexte))
  const actuels = empreinte(contexte)
  useEffect(() => {
    if (premiereLecture || vus.current === actuels) return
    vus.current = actuels
    void relire()
  }, [premiereLecture, actuels, relire])

  const maintenant = new Date()
  const { debut, fin } = semaineDe(maintenant)
  return {
    enLecture: lecture.loading || equipe.enLecture || reglages.loading || chantiersEnLecture,
    lue, coupee, depuis, pointages, brut, chantierDe, numeros,
    fiches: { membres, chantiers: obras },
    personnes: donneeOuManque(true, equipe.lue, personnes, equipe.coupee),
    aujourdhui: cleDate(maintenant), lundi: debut, dimanche: fin,
    relire, ajouter: lecture.add, supprimer: lecture.remove,
  }
}
