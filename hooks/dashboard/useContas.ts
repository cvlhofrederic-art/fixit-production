import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import { chargerAnnee, chargerMois, marquerRembourse, supprimerConta, telechargerArchiveMois, type MoisContas } from '@/components/dashboard/btp/contas/api-contas'
import { messageContas, textesContas } from '@/components/dashboard/btp/contas/textes'
import {
  dateDuJour, estCategorieConta, estChantierOuvert, filtrerContas, FILTRES_VIDES, moisDe, resumeDesContas, type ContaEcran, type FichierContaEcran, type FiltresContas,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { oublierDepensesBTP, useBTPData } from '@/lib/hooks/use-btp-data'
import type { OptionNommee } from './useSaisieConta'

interface ChantierListe { id: string; titre?: string | null; statut?: string | null }

/**
 * Refus dus à un changement fait ailleurs (autre poste, autre personne) entre l'affichage et l'action : la conta a été
 * remboursée, son remboursement annulé, ou elle a été retirée. L'écran relit alors le mois pour montrer l'état réel
 * (sinon « Annulez d'abord le remboursement » s'affiche sur une carte sans bouton « Anular reembolso »). De même pour une
 * dépense créée dont la réponse est arrivée incomplète : la liste relue la montre.
 */
export const CODES_CONTA_CHANGEE: ReadonlySet<string> = new Set([
  'deja_rembourse', 'rembourse_montant_fige', 'rembourse_paye_societe', 'rembourse_annuler_avant', 'rien_a_rembourser', 'introuvable', 'creee_sans_reponse',
])

const texte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : '')

/** Une ligne abîmée (texte absent, montant illisible, liste de fichiers perdue) se montre au lieu de faire tomber l'écran. */
function contaLisible(conta: ContaEcran): ContaEcran {
  const { categorie, date, valeur, nomEmploye, fournisseur, description, chantierTitre, creeLe, fichiers } = conta
  return {
    ...conta, date: texte(date), nomEmploye: texte(nomEmploye), creeLe: texte(creeLe), categorie: estCategorieConta(categorie) ? categorie : 'autre',
    fournisseur: texte(fournisseur) || null, description: texte(description) || null, chantierTitre: texte(chantierTitre) || null,
    valeur: Number.isFinite(Number(valeur)) ? Number(valeur) : 0,
    fichiers: Array.isArray(fichiers) ? fichiers.filter((f) => f?.id).map((f) => ({ ...f, nom: texte(f.nom) })) : [],
  }
}

/** Les chantiers que le compte voit (un employé : les siens), sans ceux qui sont terminés ou annulés. */
function useChantiersDuCompte(userId: string, authUserId?: string): OptionNommee[] {
  const { items } = useBTPData<ChantierListe>({
    table: 'chantiers', artisanId: userId, userId: authUserId || userId, autoImport: false, annoncerEchecs: false, orgRole: 'pro_societe',
  })
  return useMemo(() => items
    .filter((c) => c.id && c.titre && estChantierOuvert(c.statut))
    .map((c) => ({ id: c.id, nom: String(c.titre) }))
    .sort((a, b) => a.nom.localeCompare(b.nom)), [items])
}

/** Totaux des douze mois. `nonLue` : la dernière lecture de cette année a échoué, les totaux d'avant ne sont plus sûrs. */
function useAnnee(annee: number) {
  const [lue, setLue] = useState<{ annee: number; totaux: number[] } | null>(null)
  const [echec, setEchec] = useState<number | null>(null)
  const derniere = useRef(0)
  // L'année affichée à l'instant de la lecture : une écriture partie avant un changement d'année la relit, elle aussi.
  const affichee = useRef(annee)
  const relire = useCallback(() => {
    const rang = ++derniere.current
    const demandee = affichee.current
    return chargerAnnee(demandee).then((reponse) => {
      // La réponse d'une année quittée, ou d'avant une écriture, n'efface pas la plus récente.
      if (rang !== derniere.current) return
      const bonne = reponse.ok && reponse.disponible && Array.isArray(reponse.totaux)
      if (bonne) setLue({ annee: demandee, totaux: reponse.totaux.map((total) => Number(total) || 0) })
      setEchec(bonne ? null : demandee)
    })
  }, [])
  useEffect(() => {
    affichee.current = annee
    void relire()
  }, [annee, relire])
  return { totaux: lue?.annee === annee ? lue.totaux : null, nonLue: echec === annee, relire }
}

/** Relecture de chaque écran affiché : un envoi fini après qu'on a quitté le sien doit se voir sur celui qui l'a remplacé. */
const affiches = new Set<RefObject<() => void>>()

interface Options {
  /** Fiche société (clés du navigateur) et compte connecté : liste des chantiers, comme les autres écrans BTP. */
  userId: string
  authUserId?: string
  /** Pays de la fiche de la société (NIF ou facture à son nom) ; absent : celui de la langue. */
  pays?: Country
  isPt: boolean
}

/**
 * Notes de frais d'un mois et totaux de son année : lecture, filtres, remboursement, suppression, archive. Le serveur
 * (lib/btp/contas-serveur.ts) décide de ce que chacun voit et peut faire.
 */
export function useContas({ userId, authUserId, pays, isPt }: Options) {
  const T = textesContas(isPt, pays)
  const [mois, setMois] = useState(() => moisDe(dateDuJour()))
  const [donnees, setDonnees] = useState<MoisContas | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [filtres, setFiltres] = useState<FiltresContas>(FILTRES_VIDES)
  const [progression, setProgression] = useState<{ faits: number; total: number } | null>(null)
  const chantiersDuCompte = useChantiersDuCompte(userId, authUserId)

  // Le mois affiché à l'instant où une réponse arrive, et la lecture en cours : la dernière demandée est la seule montrée.
  const affiche = useRef(mois)
  const lecture = useRef({ derniere: 0, enCours: false })
  const relire = useCallback(async () => {
    const rang = ++lecture.current.derniere
    lecture.current.enCours = true
    const reponse = await chargerMois(affiche.current)
    if (rang !== lecture.current.derniere) return
    lecture.current.enCours = false
    if (!reponse.ok) { setErreur(reponse.code); return }
    if (!reponse.disponible) { setErreur('migration_requise'); return }
    setErreur(null)
    setDonnees({ ...reponse, contas: (reponse.contas ?? []).filter((c) => c?.id).map(contaLisible) })
  }, [])

  // Autre mois : l'écran repart de « chargement », sans les filtres du mois quitté.
  const changerMois = useCallback((nouveau: string) => {
    affiche.current = nouveau
    setMois(nouveau)
    setDonnees(null)
    setErreur(null)
    setFiltres(FILTRES_VIDES)
  }, [])

  useEffect(() => {
    const suivi = lecture.current
    void relire()
    return () => { suivi.derniere += 1 }
  }, [mois, relire])
  // Après le mois : c'est lui que l'on attend.
  const annee = useAnnee(Number(mois.slice(0, 4)))
  const { relire: relireAnnee } = annee

  const toutRelire = useRef(() => {})
  useEffect(() => {
    toutRelire.current = () => { void relire(); void relireAnnee() }
    affiches.add(toutRelire)
    return () => { affiches.delete(toutRelire) }
  }, [relire, relireAnnee])
  const prevenirLesAutres = useCallback(() => {
    for (const autre of affiches) if (autre !== toutRelire) autre.current()
  }, [])

  const contas = useMemo(() => donnees?.contas ?? [], [donnees])
  const resume = useMemo(() => resumeDesContas(contas), [contas])
  const visibles = useMemo(() => filtrerContas(contas, filtres), [contas, filtres])

  /**
   * Après une écriture. Les dépenses des obras, qui comptent les contas d'obra, sont relues à la prochaine ouverture
   * d'Obras ou de Contabilidade.
   */
  const relireLesTotaux = useCallback(() => {
    oublierDepensesBTP()
    void relireAnnee()
    prevenirLesAutres()
  }, [relireAnnee, prevenirLesAutres])

  /** Remplace (ou ajoute, ou retire) une conta dans le mois affiché ; une conta datée d'un autre mois en sort. */
  const remplacer = useCallback((conta: ContaEcran | null, idRetire?: string) => {
    setDonnees((d) => {
      if (!d) return d
      const autres = d.contas.filter((c) => c.id !== (conta?.id ?? idRetire))
      return { ...d, contas: conta && moisDe(conta.date) === affiche.current ? [contaLisible(conta), ...autres] : autres }
    })
    relireLesTotaux()
    // Une lecture partie avant cette écriture ne la connaît pas : elle est redemandée.
    if (lecture.current.enCours) void relire()
  }, [relire, relireLesTotaux])

  /**
   * Conta datée d'un autre mois que celui affiché : l'écran passe à son mois, pour qu'elle ne disparaisse pas de la vue
   * sans explication (décision du 06/12/2026).
   */
  const suivreSonMois = useCallback((date: string) => {
    const sonMois = moisDe(date)
    if (sonMois !== affiche.current && sonMois <= moisDe(dateDuJour())) changerMois(sonMois)
  }, [changerMois])

  /** Conta enregistrée (nouvelle ou modifiée). */
  const enregistree = useCallback((conta: ContaEcran) => {
    remplacer(conta)
    suivreSonMois(conta.date)
  }, [remplacer, suivreSonMois])

  /**
   * Vrai si le refus vient d'un changement fait ailleurs : le mois est alors relu. Une dépense créée sans qu'on en ait la
   * réponse n'est connue que par la `date` de sa saisie : c'est son mois qui se montre, sans filtre qui la cacherait.
   */
  const relireSiChangee = useCallback((code: string, date?: string): boolean => {
    const changee = CODES_CONTA_CHANGEE.has(code)
    if (code === 'creee_sans_reponse' && date) {
      suivreSonMois(date)
      setFiltres(FILTRES_VIDES)
      relireLesTotaux()
    }
    if (changee) void relire()
    return changee
  }, [relire, relireLesTotaux, suivreSonMois])

  const fichiersChanges = useCallback((contaId: string, fichiers: FichierContaEcran[]) => {
    setDonnees((d) => (d ? { ...d, contas: d.contas.map((c) => (c.id === contaId ? { ...c, fichiers } : c)) } : d))
    prevenirLesAutres()
  }, [prevenirLesAutres])

  const refuser = (code: string): false => {
    toast.error(messageContas(code, isPt))
    relireSiChangee(code)
    return false
  }

  /** Vrai si le serveur l'a fait ; sinon le refus est déjà dit. */
  const rembourser = async (conta: ContaEcran, rembourse: boolean): Promise<boolean> => {
    const reponse = await marquerRembourse(conta.id, rembourse)
    if (!reponse.ok) return refuser(reponse.code)
    if (rembourse) toast.success(T.remboursee)
    remplacer(reponse.conta)
    return true
  }

  const supprimer = async (conta: ContaEcran): Promise<boolean> => {
    const reponse = await supprimerConta(conta.id)
    if (!reponse.ok) return refuser(reponse.code)
    toast.success(T.supprimee)
    remplacer(null, conta.id)
    return true
  }

  const archiver = async () => {
    setProgression({ faits: 0, total: 0 })
    const reponse = await telechargerArchiveMois(mois, isPt, pays, (faits, total) => setProgression({ faits, total }))
    setProgression(null)
    if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); return }
    if (reponse.echecs > 0) toast.warning(messageContas('telechargement_impossible', isPt))
  }

  return {
    mois, changerMois, donnees, erreur, relire, annee, filtres, setFiltres, contas, resume, visibles, gestion: donnees?.gestion ?? false,
    // La gestion reçoit les chantiers de la société avec le mois : le comptable n'a pas le module Chantiers.
    chantiers: donnees?.chantiers ?? chantiersDuCompte,
    enregistree, relireSiChangee, relireLesTotaux, fichiersChanges, rembourser, supprimer, archiver, progression,
  }
}
export type SuiviDesContas = ReturnType<typeof useContas>
