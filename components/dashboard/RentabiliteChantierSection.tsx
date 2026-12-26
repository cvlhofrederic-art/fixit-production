'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { DollarSign, Settings, HardHat, MapPin, CheckCircle, AlertTriangle, AlertCircle, Boxes, Truck, Hourglass, SlidersHorizontal, Fuel, Milestone } from 'lucide-react'
import { calculeRentabilite } from '@/lib/rentabilite/engine'
import { loadRefTaux } from '@/lib/rentabilite/ref-taux'
import { calculeQuotePartFixes } from '@/lib/rentabilite/repartition'
import { periodesFraisStructure, tauxFraisStructure } from '@/lib/rentabilite/periode-frais-structure'
import { signalerPlafondsAtteints, useBTPSettings } from '@/lib/hooks/use-btp-data'
import { formatPrice } from '@/lib/utils'
import type { RefTaux, ResultatRentabilite, FormeJuridique, Juridiction } from '@/lib/rentabilite/types'
import { documentsPourSynthese } from '@/lib/documents/liste-effective'
import { caParChantier } from '@/lib/rentabilite/ca-chantier'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { formeMoteurRentabilite, paysOuLangue } from '@/lib/btp/pays-societe'
import { CATEGORIE_CARBURANT, CATEGORIE_PEAGE } from '@/lib/btp/rentabilite-obra'
import {
  calendrierDeLaFiche, joursOuvresEntre, libelleJoursTravail, lireJoursTravail, obraEnRetard, semaineParDefaut, uniteJoursTravail,
} from '@/lib/btp/calendrier-obra'
import { jourSuivant, type JourOuvre } from '@/lib/btp/equipe-par-jour'

// ═══════════════════════════════════════════════════════════════════════════════
// RENTABILITÉ CHANTIER — Module PRO BTP
// Affiche la rentabilité réelle de chaque chantier en croisant :
// - Situations de travaux (revenus)
// - Pointage employés × coût horaire (main d'œuvre)
// - Dépenses (matériaux, frais annexes)
// - Devis/factures validés
// ═══════════════════════════════════════════════════════════════════════════════

// ── Types internes (miroir des données localStorage) ─────────────────────────

interface Chantier {
  id: string; titre: string; client: string; adresse: string
  dateDebut: string; dateFin: string; budget: string
  statut: 'En attente' | 'En cours' | 'Terminé' | 'Annulé'
  description: string; equipe: string; createdAt: string
  /** Pays (fériés) et semaine de travail de l'obra (chantiers_btp.jours_travail) : durées en jours de travail. */
  codePostal?: string; joursTravail?: unknown
}

interface Pointage {
  id: string; employe: string; poste: string; chantier: string; chantier_id?: string
  date: string; heureArrivee: string; heureDepart: string
  pauseMinutes: number; heuresTravaillees: number; notes: string
}

interface Membre {
  id: string; prenom: string; nom: string; telephone: string; email: string
  typeCompte: string; rolePerso: string; equipeId: string; createdAt: string
}

interface Expense {
  id: string; label: string; amount: string | number
  category: string; date: string; notes: string
  chantier_id?: string; chantierId?: string; chantier?: string
}

interface Situation {
  id: string; chantier: string; chantier_id?: string; client: string; numero: number; date: string
  montantMarche: number
  travaux: { poste: string; quantite: number; unite: string; prixUnit: number; avancement: number }[]
  statut: string
}

interface SavedDoc {
  id: string; type: string; clientName?: string; totalTTC?: number; totalHT?: number
  status?: string; created_at?: string; chantier?: string
  /** Numéro de série ; sa présence distingue un document émis d'un brouillon (lib/documents/liste-effective.ts). */
  docNumber?: string
}

// ── Données agrégées par chantier ────────────────────────────────────────────

interface ChantierFinancials {
  chantier: Chantier
  caFacture: number
  caDocuments: number
  caTotal: number
  coutMainOeuvre: number
  coutMateriaux: number
  /** Gasolina / gasóleo (dépenses « carburant »), montrée à part depuis le 29/11/2026. */
  coutCarburant: number
  /** Portagens (dépenses « peage »), montrées à part depuis le 29/11/2026. */
  coutPeages: number
  /** Les autres frais : location, transport, autres… (ni matériaux, ni carburant, ni péages). */
  coutAutres: number
  coutTotal: number
  beneficeNet: number
  margePercent: number
  joursPrevu: number
  /** Jours de travail perdus depuis la fin prévue (règle d'Obras : week-end chômé et fériés exclus) ; 0 sinon. */
  joursRetard: number
  joursReel: number
  beneficeParJour: number
  projectionMensuelle: number
  seuilRentabiliteJours: number
  score: number
  badge: 'rentable' | 'moyen' | 'a_risque'
  badgeColor: string
  /** Fond de la pastille du score (scoreBadge) : un suffixe d'opacité collé à un var() serait une couleur invalide. */
  badgeFond: string
  heuresTotal: number
  nbOuvriers: number
}

// ── Constantes ───────────────────────────────────────────────────────────────

const DEFAULT_COUT_HORAIRE = 25
const MOIS_JOURS_OUVRES = 22

const EXPENSE_CATEGORIES_MATERIAUX = ['materiel', 'materiaux']
// Carburant et péages ont leurs propres lignes (CATEGORIE_CARBURANT, CATEGORIE_PEAGE) : ils ne sont plus dans « autres ».
const EXPENSE_CATEGORIES_AUTRES = ['transport', 'outillage', 'assurance', 'formation', 'logiciel', 'telephone', 'comptable', 'publicite', 'bureau', 'autre', 'location']

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Jours de travail d'un mois de l'obra : 22 du lundi au vendredi, à proportion de sa semaine (26 avec le samedi). */
function joursParMois(ch: Chantier): number {
  return Math.round(MOIS_JOURS_OUVRES * lireJoursTravail(ch.joursTravail).semaine.length / 5)
}

/**
 * Jours de travail de l'obra de `a` à `b`, les deux inclus (calendrier de l'obra, comme Obras : 30/11/2026). Au moins 1
 * dès que les deux dates sont là (les divisions par jour restent définies) ; 0 sans date. Avant : jours de calendrier,
 * le dernier jour oublié, alors que l'écran parlait déjà de « dia útil » et de « 22 dias úteis/mês ».
 */
function joursDeTravail(a: string, b: string, ouvre: JourOuvre): number {
  if (!a || !b) return 0
  return Math.max(1, joursOuvresEntre(a, b, ouvre))
}

/** Date du jour (AAAA-MM-JJ) à l'heure du navigateur : l'UTC donnait encore la veille entre minuit et 1 h ou 2 h. */
function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fmt(n: number): string {
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 0 })
}

/** Pourcentage : espace avant « % » en français, collé en portugais (« 12,5% »). */
function formatPct(n: number, isPt: boolean): string {
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + (isPt ? '%' : ' %')
}

/**
 * Total mensuel des charges fixes lues par `GET /api/btp?table=charges_fixes` : une charge mensuelle compte pour son
 * montant, trimestrielle pour le tiers, annuelle pour le douzième ; une autre fréquence est ignorée.
 */
function chargesFixesDuMois(lignes: readonly unknown[]): number {
  return lignes.reduce<number>((somme, ligne) => {
    const { montant, frequence } = (ligne ?? {}) as { montant?: unknown; frequence?: unknown }
    const valeur = Number(montant) || 0
    if (frequence === 'mensuel') return somme + valeur
    if (frequence === 'trimestriel') return somme + valeur / 3
    if (frequence === 'annuel') return somme + valeur / 12
    return somme
  }, 0)
}

/** Poste de coût de l'écart devis / réalisé (clé du moteur), affiché en portugais. */
const POSTE_ECART_PT: Record<string, string> = {
  materiaux: 'Materiais', main_oeuvre: 'Mão de obra', sous_traitance: 'Subempreitada', frais_annexes: 'Despesas anexas',
}

/** Statut enregistré (en français) d'une obra, affiché en portugais. */
const STATUT_CHANTIER_PT: Record<string, string> = { 'En cours': 'Em curso', 'Terminé': 'Concluída', 'En attente': 'Pendente', 'Annulé': 'Anulada' }

function calcScore(marge: number, joursPrevu: number, joursReel: number, benefice: number): number {
  if (benefice <= 0) return Math.max(0, 2 + marge / 10)
  let s = 5
  s += Math.min(3, Math.floor(marge / 5))
  if (joursPrevu > 0) {
    const ratio = joursReel / joursPrevu
    if (ratio <= 1) s += 1
    else if (ratio > 1.2) s -= 1
  }
  if (benefice > 5000) s += 1
  return Math.max(0, Math.min(10, Math.round(s * 10) / 10))
}

/**
 * Couleur du score et fond de sa pastille : rôles du nouveau design, couleurs Rétro en repli (le fond : la couleur à 9 %).
 * « moyen » en brun, comme la note .rn-nota.warn de la maquette : l'orangé n'y donne que 4,33:1 sur son fond.
 */
function scoreBadge(score: number): { badge: 'rentable' | 'moyen' | 'a_risque'; color: string; fond: string } {
  if (score >= 7) return { badge: 'rentable', color: 'var(--tv-green, #2E7D32)', fond: 'var(--tv-green-light, #2E7D3218)' }
  if (score >= 4) return { badge: 'moyen', color: 'var(--tv-warn-ink, #EF6C00)', fond: 'var(--tv-warn-bg, #EF6C0018)' }
  return { badge: 'a_risque', color: 'var(--tv-red, #C62828)', fond: 'var(--tv-red-bg, #C6282818)' }
}

/** Couleur d'une marge : verte dès 15 %, orange dès 5 %, rouge en dessous (couleurs Rétro en repli). */
function couleurMarge(marge: number): string {
  if (marge >= 15) return 'var(--tv-green, #2E7D32)'
  if (marge >= 5) return 'var(--tv-warn, #EF6C00)'
  return 'var(--tv-red, #C62828)'
}

/** Bloc « Ce chantier t'a rapporté » : classe d'état du nouveau design (design-nouveau.css, .rn-niveau), selon le moteur. */
const NIVEAU_RN: Record<ResultatRentabilite['statut'], string> = { rentable: 'ok', juste: 'moyen', perte: 'risque' }

const BADGE_LABELS: Record<string, { fr: string; pt: string; icon: 'check' | 'warn' | 'risk' }> = {
  rentable: { fr: 'Rentable', pt: 'Rentável', icon: 'check' },
  moyen: { fr: 'Moyen', pt: 'Médio', icon: 'warn' },
  a_risque: { fr: 'À risque', pt: 'Em risco', icon: 'risk' },
}

function BadgeIcon({ type, size = 12 }: { type: 'check' | 'warn' | 'risk'; size?: number }) {
  if (type === 'check') return <CheckCircle size={size} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 3 }} />
  if (type === 'warn') return <AlertTriangle size={size} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 3 }} />
  return <AlertCircle size={size} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 3 }} />
}

// ═══════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ═══════════════════════════════════════════════════════════════════════════════

export default function RentabiliteChantierSection({ artisan, orgRole, savedDocuments, pays }: {
  artisan: import('@/lib/types').Artisan
  orgRole?: string
  /**
   * Devis et factures du tableau de bord. Pour un salarié invité d'une société, ce sont ceux de la SOCIÉTÉ, lus par
   * le serveur ; son propre stockage ne contient que ses brouillons.
   *
   * Jusqu'au 26/11/2026 cette prop ne changeait AUCUN chiffre : son consommateur retenait un document sur
   * `d.type === 'facture'` quand la mise en forme ne pose que `docType`, et sur `d.status === 'signé'` accentué,
   * qui n'est aucun statut réel. Le CA d'un chantier ne venait donc que des situations de travaux et du budget.
   * Le calcul vit maintenant dans `lib/rentabilite/ca-chantier.ts`, avec son banc et ses deux choix de fond
   * (factures seules, et un document imputé à un seul chantier ou à aucun).
   */
  savedDocuments?: readonly SavedDoc[]
  /** Pays de la fiche de la société : impôt, et fériés d'une obra dont le code postal ne dit pas le pays. */
  pays?: PaysObra
}) {
  const isV5 = orgRole === 'pro_societe'
  const locale = useLocale()
  const isPt = locale === 'pt'
  const paysSociete = paysOuLangue(pays, isPt)
  const impot = paysSociete === 'PT' ? 'IRC' : 'IS'
  const t = (fr: string, pt: string) => isPt ? pt : fr
  const fmtPct = (n: number) => formatPct(n, isPt)
  /**
   * Jours de travail d'une obra : « 12 dias úteis » / « 12 jours ouvrés », ou « dias de trabalho » / « jours de travail »
   * si elle travaille aussi le week-end (libellés d'Obras, lib/btp/calendrier-obra.ts).
   */
  const jours = (n: number, ch: Chantier) => libelleJoursTravail(n, semaineParDefaut(ch.joursTravail), isPt)
  const unite = (ch: Chantier) => uniteJoursTravail(semaineParDefaut(ch.joursTravail), isPt)
  /** Libellé du simulateur : « Dias úteis adicionais », ou « Dias de trabalho adicionais » si l'obra travaille le week-end. */
  const joursSupplementaires = (ch: Chantier): string => {
    const parDefaut = semaineParDefaut(ch.joursTravail)
    if (isPt) return parDefaut ? 'Dias úteis adicionais' : 'Dias de trabalho adicionais'
    return parDefaut ? 'Jours ouvrés supplémentaires' : 'Jours de travail supplémentaires'
  }

  // ── Engine integration ─────────────────────────────────────────────────────
  const { settings } = useBTPSettings(orgRole === 'pro_societe' ? artisan : undefined) // société BTP : pays et forme de sa fiche
  const [refTaux, setRefTaux] = useState<RefTaux[]>([])
  const [resultats, setResultats] = useState<Record<string, ResultatRentabilite>>({})
  /**
   * Charges fixes du mois ; null tant que leur lecture n'a pas répondu : le moteur attend, pour ne pas montrer un instant
   * un bénéfice calculé sans elles. Une lecture ratée compte 0 (avertissement en console).
   */
  const [chargesFixesMensuel, setChargesFixesMensuel] = useState<number | null>(null)

  useEffect(() => {
    loadRefTaux().then(setRefTaux).catch(console.error)
  }, [])

  // Charges fixes de la société (onglet « Frais fixes » de la Comptabilité IA), ramenées au mois. Jusqu'au 29/11/2026
  // cette lecture partait sans jeton (la route répondait 401) et prenait la réponse pour un tableau alors que la route
  // renvoie { charges_fixes: [...] } : la quote-part n'entrait jamais dans le moteur. La ligne « Charges fixes »
  // (« Encargos fixos ») restait à 0 et le bénéfice du moteur (« Ce chantier t'a rapporté », « Esta obra rendeu-lhe ») était
  // surévalué de la quote-part, moins l'impôt qu'elle fait économiser.
  useEffect(() => {
    let demonte = false
    async function lireChargesFixes(): Promise<number> {
      try {
        const { supabase } = await import('@/lib/supabase')
        const { data: sess } = await supabase.auth.getSession()
        const authH: Record<string, string> = sess?.session?.access_token ? { Authorization: `Bearer ${sess.session.access_token}` } : {}
        const res = await fetch('/api/btp?table=charges_fixes', { headers: authH })
        if (!res.ok) {
          console.warn(`[rentabilite] charges fixes non lues (HTTP ${res.status}) : quote-part comptée à 0`)
          return 0
        }
        const corps = (await res.json()) as { charges_fixes?: unknown } | null
        if (!Array.isArray(corps?.charges_fixes)) {
          console.warn('[rentabilite] réponse des charges fixes sans liste charges_fixes : quote-part comptée à 0')
          return 0
        }
        return chargesFixesDuMois(corps.charges_fixes)
      } catch (erreur) {
        console.warn('[rentabilite] lecture des charges fixes impossible : quote-part comptée à 0', erreur)
        return 0
      }
    }
    void lireChargesFixes().then((mensuel) => { if (!demonte) setChargesFixesMensuel(mensuel) })
    return () => { demonte = true }
  }, [])

  // ── Config coût horaire par type de poste ──────────────────────────────────
  const [coutsHoraires, setCoutsHoraires] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(`fixit_couts_horaires_${artisan?.id}`)
      return saved ? JSON.parse(saved) : {
        ouvrier: 22, chef_chantier: 30, conducteur_travaux: 40, secretaire: 20, gerant: 45,
      }
    } catch { return { ouvrier: 22, chef_chantier: 30, conducteur_travaux: 40, secretaire: 20, gerant: 45 } }
  })

  const saveCoutsHoraires = (c: Record<string, number>) => {
    setCoutsHoraires(c)
    localStorage.setItem(`fixit_couts_horaires_${artisan?.id}`, JSON.stringify(c))
  }

  // ── Chargement des données ─────────────────────────────────────────────────
  const [chantiers, setChantiers] = useState<Chantier[]>([])
  const [pointages, setPointages] = useState<Pointage[]>([])
  const [membres, setMembres] = useState<Membre[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [situations, setSituations] = useState<Situation[]>([])
  /**
   * Devis et factures : la liste du tableau de bord si elle est arrivée (celle de la SOCIÉTÉ pour un salarié
   * invité), le stockage du navigateur sinon. Hors de l'effet qui charge les données BTP, délibérément : placé
   * dedans, il courait avec lui — deux exécutions coexistent pour un salarié, et celle du montage, qui ne voit
   * qu'une liste vide, pouvait se résoudre en dernier et remettre le chiffre d'affaires à zéro.
   *
   * `avecBrouillons: false` : un brouillon n'entre pas dans un chiffre d'affaires.
   */
  const documents = useMemo(
    // Règle n° 1 : seule une société BTP bascule de source ; côté artisan, lecture inchangée (cf. le même
    // conditionnement dans StatsRevenusSection).
    () => documentsPourSynthese<SavedDoc>(isV5 ? savedDocuments : undefined, artisan?.id, false),
    [isV5, savedDocuments, artisan?.id],
  )

  useEffect(() => {
    if (!artisan?.id) return
    const load = (key: string) => {
      try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] }
    }
    async function fetchData() {
      try {
        const { supabase } = await import('@/lib/supabase')
        const { data: sess } = await supabase.auth.getSession()
        const authH: Record<string, string> = sess?.session?.access_token ? { Authorization: `Bearer ${sess.session.access_token}` } : {}
        const [chRes, mbRes, dpRes, ptRes, sitRes] = await Promise.all([
          fetch('/api/btp?table=chantiers', { headers: authH }),
          fetch('/api/btp?table=membres', { headers: authH }),
          fetch('/api/btp?table=depenses', { headers: authH }),
          fetch('/api/btp?table=pointages', { headers: authH }),
          fetch('/api/btp?table=situations', { headers: authH }),
        ])
        const ch = chRes.ok ? await chRes.json() : null
        const mb = mbRes.ok ? await mbRes.json() : null
        const dp = dpRes.ok ? await dpRes.json() : null
        const pt = ptRes.ok ? await ptRes.json() : null
        const sit = sitRes.ok ? await sitRes.json() : null
        // Liste coupée par la route (au-delà de 500 pointages, 200 chantiers…) : la rentabilité est incomplète, on le dit.
        for (const reponse of [ch, mb, dp, pt, sit]) signalerPlafondsAtteints(reponse)
        if (ch?.chantiers?.length) setChantiers(ch.chantiers.map((c: Record<string, unknown>) => ({
          id: c.id, titre: c.titre || c.title || '', client: c.client || '',
          adresse: c.adresse || c.address || '', dateDebut: c.date_debut || c.dateDebut || '',
          dateFin: c.date_fin || c.dateFin || '', budget: String(c.budget || '0'),
          statut: c.statut || c.status || 'En cours', description: c.description || '',
          equipe: c.equipe || '', createdAt: c.created_at || '',
          codePostal: c.code_postal || c.codePostal || '', joursTravail: c.jours_travail ?? c.joursTravail,
        })))
        else setChantiers(load(`fixit_chantiers_${artisan.id}`))
        if (mb?.membres?.length) setMembres(mb.membres.map((m: Record<string, unknown>) => ({
          id: m.id, prenom: m.prenom || '', nom: m.nom || '', telephone: m.telephone || '',
          email: m.email || '', typeCompte: m.type_compte || m.typeCompte || 'ouvrier',
          rolePerso: m.role_perso || m.rolePerso || '', equipeId: m.equipe_id || '', createdAt: m.created_at || '',
        })))
        else setMembres(load(`fixit_membres_${artisan.id}`))
        if (dp?.depenses?.length) setExpenses(dp.depenses.map((d: Record<string, unknown>) => ({
          id: d.id, label: d.label || '', amount: d.amount || 0, category: d.category || '',
          date: d.date || '', notes: d.notes || '', chantier_id: d.chantier_id || '', chantierId: d.chantier_id || '',
        })))
        else setExpenses(load(`fixit_expenses_${artisan.id}`))
        if (pt?.pointages?.length) setPointages(pt.pointages.map((p: Record<string, unknown>) => ({
          id: p.id, employe: p.employe || '', poste: p.poste || '', chantier: p.chantier || '',
          chantier_id: p.chantier_id || '',
          date: p.date || '', heureArrivee: p.heure_arrivee || '', heureDepart: p.heure_depart || '',
          pauseMinutes: p.pause_minutes || 0, heuresTravaillees: p.heures_travaillees || 0, notes: p.notes || '',
        })))
        else setPointages(load(`pointage_${artisan.id}`))
        if (sit?.situations?.length) setSituations(sit.situations.map((s: Record<string, unknown>) => ({
          id: s.id, chantier: s.chantier || '', chantier_id: s.chantier_id || '',
          client: s.client || '', numero: s.numero || 0, date: s.date || '',
          montantMarche: s.montant_marche || s.montantMarche || 0,
          travaux: Array.isArray(s.travaux) ? s.travaux : (s.lignes ? (s.lignes as unknown[]).map((l: unknown) => {
            const line = l as Record<string, unknown>
            return { poste: line.poste || '', quantite: Number(line.quantite) || 0, unite: line.unite || '', prixUnit: Number(line.prix_unit || line.prixUnit) || 0, avancement: Number(line.avancement) || 0 }
          }) : []),
          statut: s.statut || '',
        })))
        else setSituations(load(`situations_${artisan.id}`))
      } catch {
        setChantiers(load(`fixit_chantiers_${artisan.id}`))
        setPointages(load(`pointage_${artisan.id}`))
        setMembres(load(`fixit_membres_${artisan.id}`))
        setExpenses(load(`fixit_expenses_${artisan.id}`))
        setSituations(load(`situations_${artisan.id}`))
      }
      // (Les devis et factures sont calculés hors de cet effet : voir `documents` plus haut.)
    }
    fetchData()
  }, [artisan?.id])

  // ── Sélection chantier + simulateur ────────────────────────────────────────
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showConfig, setShowConfig] = useState(false)
  const [simJoursExtra, setSimJoursExtra] = useState(0)
  const [simOuvriersExtra, setSimOuvriersExtra] = useState(0)
  const [simCoutExtra, setSimCoutExtra] = useState(0)

  const resetSim = () => { setSimJoursExtra(0); setSimOuvriersExtra(0); setSimCoutExtra(0) }

  // ── CA facturé par chantier, en une seule passe ────────────────────────────
  // C'est ce qui permet de n'imputer un document qu'à UN seul chantier, ou à aucun : un client qui a deux
  // chantiers et une facture non rattachée verrait sinon cette facture comptée en entier sur chacun des deux, et
  // le CA de la période des charges fixes (`periodesFixes` plus bas) doublerait d'autant. Détail dans
  // lib/rentabilite/ca-chantier.ts.
  //
  // Les chantiers annulés sont écartés AVANT le décompte par client, comme ils le sont de `financials` : sinon un
  // chantier annulé rendrait « ambigu » un client qui n'en a plus qu'un seul.
  const chantiersRetenus = useMemo(() => chantiers.filter(ch => ch.statut !== 'Annulé'), [chantiers])
  const caDesDocuments = useMemo(() => caParChantier(documents, chantiersRetenus), [documents, chantiersRetenus])

  // ── Calcul financier par chantier ──────────────────────────────────────────
  const financials: ChantierFinancials[] = useMemo(() => {
    return chantiersRetenus
      .map(ch => {
        const titre = ch.titre.toLowerCase().trim()
        const sitsCh = situations.filter(s =>
          s.chantier_id === ch.id ||
          s.chantier?.toLowerCase().trim() === titre
        )
        const caFacture = sitsCh
          .filter(s => s.statut === 'validée' || s.statut === 'payée')
          .reduce((sum, s) => sum + s.travaux.reduce((t, p) => t + (p.quantite * p.prixUnit * p.avancement / 100), 0), 0)

        // CA facturé porté par les documents de ce chantier. Calculé une fois pour tous les chantiers (plus
        // haut) : c'est ce qui permet de n'imputer un document qu'à un seul d'entre eux. Voir le module pour les
        // deux choix de fond — factures seules, et jamais la même facture sur deux chantiers d'un même client.
        const caDocuments = caDesDocuments.parChantier.get(ch.id) || 0
        const caTotal = Math.max(caFacture, caDocuments, parseFloat(ch.budget) || 0)

        const pointCh = pointages.filter(p =>
          p.chantier_id === ch.id ||
          p.chantier?.toLowerCase().trim() === titre
        )
        const heuresTotal = pointCh.reduce((sum, p) => sum + (p.heuresTravaillees || 0), 0)
        const membreMap = new Map(membres.map(m => [`${m.prenom} ${m.nom}`.toLowerCase(), m.typeCompte]))
        const coutMainOeuvre = pointCh.reduce((sum, p) => {
          const type = membreMap.get(p.employe.toLowerCase()) || 'ouvrier'
          const tarif = coutsHoraires[type] || DEFAULT_COUT_HORAIRE
          return sum + (p.heuresTravaillees || 0) * tarif
        }, 0)
        const ouvriersUniques = new Set(pointCh.map(p => p.employe)).size

        // Une dépense rattachée à une obra (chantier_id) ne compte que pour elle. Les rapprochements par le nom ou par la
        // note ne servent qu'aux anciennes dépenses sans rattachement : chaque achat de matériaux saisi dans une obra porte
        // une note (« Valor pago com IVA 23%: … »), qu'une obra au titre court (« IVA ») aurait comptée une seconde fois.
        const expCh = expenses.filter(e => {
          const rattachement = e.chantier_id || e.chantierId
          if (rattachement) return rattachement === ch.id
          return e.chantier?.toLowerCase().trim() === titre || !!(e.notes && e.notes.toLowerCase().includes(titre))
        })
        const montantDes = (garder: (categorie: string) => boolean) => expCh
          .filter(e => garder(e.category))
          .reduce((sum, e) => sum + (typeof e.amount === 'string' ? parseFloat(e.amount) || 0 : e.amount), 0)
        const coutMateriaux = montantDes(c => EXPENSE_CATEGORIES_MATERIAUX.includes(c))
        const coutCarburant = montantDes(c => c === CATEGORIE_CARBURANT)
        const coutPeages = montantDes(c => c === CATEGORIE_PEAGE)
        const coutAutres = montantDes(c => EXPENSE_CATEGORIES_AUTRES.includes(c) || c === 'mainoeuvre')
        const coutTotal = coutMainOeuvre + coutMateriaux + coutCarburant + coutPeages + coutAutres

        // Jours de travail de l'obra (semaine de travail, fériés de son pays, sinon de celui de la société), comme Obras.
        const ouvre = calendrierDeLaFiche(ch, paysSociete)
        const joursPrevu = joursDeTravail(ch.dateDebut, ch.dateFin, ouvre)
        const endDate = ch.statut === 'Terminé' ? ch.dateFin : today()
        const joursReel = joursDeTravail(ch.dateDebut, endDate, ouvre)

        const beneficeNet = caTotal - coutTotal
        const margePercent = caTotal > 0 ? (beneficeNet / caTotal) * 100 : 0
        const beneficeParJour = joursReel > 0 ? beneficeNet / joursReel : 0
        const projectionMensuelle = beneficeParJour * joursParMois(ch)
        // Retard : jours de travail perdus depuis la fin prévue, comptés comme Obras (et non joursReel − joursPrevu, faux
        // d'un jour quand la période prévue ne tombe que sur des jours chômés). Une obra terminée n'est plus en retard.
        const joursRetard = ch.statut !== 'Terminé' && obraEnRetard(ch.dateFin, today(), ouvre)
          ? joursOuvresEntre(jourSuivant(ch.dateFin), today(), ouvre)
          : 0

        const coutParJour = joursReel > 0 ? coutTotal / joursReel : 0
        const revenuParJour = joursReel > 0 ? caTotal / joursReel : 0
        const seuilRentabiliteJours = revenuParJour > coutParJour
          ? Math.ceil(coutTotal / (revenuParJour - coutParJour))
          : Infinity

        const score = calcScore(margePercent, joursPrevu, joursReel, beneficeNet)
        const { badge, color: badgeColor, fond: badgeFond } = scoreBadge(score)

        return {
          chantier: ch, caFacture, caDocuments, caTotal,
          coutMainOeuvre, coutMateriaux, coutCarburant, coutPeages, coutAutres, coutTotal,
          beneficeNet, margePercent, joursPrevu, joursReel, joursRetard,
          beneficeParJour, projectionMensuelle, seuilRentabiliteJours,
          score, badge, badgeColor, badgeFond, heuresTotal, nbOuvriers: ouvriersUniques,
        }
      })
      .sort((a, b) => b.beneficeNet - a.beneficeNet)
  }, [chantiersRetenus, pointages, membres, expenses, situations, caDesDocuments, coutsHoraires, paysSociete])

  // ── Charges fixes : période de chaque obra et taux de frais de structure ────
  // Décision de Frédéric du 29/11/2026 (« méthode pro ») : chaque obra porte sur son CA le taux de frais de structure
  // de SA période. Cette période couvre les 12 mois qui se terminent à sa fin, ou part de la première obra si
  // l'historique est plus jeune. Le taux vaut les charges fixes de ces mois ÷ le CA produit pendant ces mois. Avant :
  // un seul mois de charges, réparti sur le CA de tout l'historique. Détail : lib/rentabilite/periode-frais-structure.ts.
  const periodesFixes = useMemo(() => periodesFraisStructure(financials.map(f => ({
    id: f.chantier.id, statut: f.chantier.statut, dateDebut: f.chantier.dateDebut, dateFin: f.chantier.dateFin,
    createdAt: f.chantier.createdAt, ca: f.caTotal,
  })), today()), [financials])
  /** Rappel du taux de l'obra sur la ligne « Charges fixes » du détail : « (9 % du CA) » ; rien sans charges. */
  const libelleTauxFixes = (chantierId: string): string => {
    const periode = periodesFixes.get(chantierId)
    const pct = periode ? tauxFraisStructure(chargesFixesMensuel ?? 0, periode) * 100 : 0
    if (pct <= 0) return ''
    const texte = pct.toLocaleString('fr-FR', { maximumFractionDigits: pct < 1 ? 2 : 1 }) + (isPt ? '%' : ' %')
    return isPt ? ` (${texte} da faturação)` : ` (${texte} du CA)`
  }

  // ── Compute engine results for each chantier ───────────────────────────────
  useEffect(() => {
    if (refTaux.length === 0 || !financials.length || chargesFixesMensuel === null) return

    const formeJuridique = formeMoteurRentabilite(settings?.statut_juridique || 'auto_entrepreneur', settings?.taux_is) as FormeJuridique
    const juridiction: Juridiction = settings?.country || paysSociete

    const computed: Record<string, ResultatRentabilite> = {}
    for (const f of financials) {
      // Charges fixes de la période de l'obra (mois × charges du mois) × CA de l'obra ÷ CA de cette période : le taux
      // de frais de structure de sa période appliqué à son CA (voir `periodesFixes`).
      const periode = periodesFixes.get(f.chantier.id) ?? { mois: 0, caPeriode: 0 }
      const quotePartFixes = calculeQuotePartFixes({
        mode: 'prorata_ca',
        ca_chantier: f.caTotal,
        ca_total_periode: periode.caPeriode,
        jours_chantier: f.joursReel,
        jours_total_periode: 22,
        charges_fixes_mensuelles: chargesFixesMensuel,
        duree_mois: periode.mois,
      })
      computed[f.chantier.id] = calculeRentabilite({
        chantier_id: f.chantier.id,
        montant_facture_ht: f.caTotal,
        montant_devis_ht: parseFloat(f.chantier.budget) || 0,
        couts: {
          materiaux: f.coutMateriaux,
          main_oeuvre: f.coutMainOeuvre,
          sous_traitance: 0,
          frais_annexes: f.coutCarburant + f.coutPeages + f.coutAutres,
        },
        masse_salariale_brute: f.coutMainOeuvre,
        juridiction,
        forme_juridique: formeJuridique,
        regime_tva: settings?.regime_tva || 'reel_normal',
        periode: new Date(),
      }, refTaux, quotePartFixes)
    }
    setResultats(computed)
  }, [refTaux, financials, chargesFixesMensuel, periodesFixes, settings, paysSociete])

  const selected = financials.find(f => f.chantier.id === selectedId) || null

  const simulated = useMemo(() => {
    if (!selected) return null
    const extraCoutJours = simJoursExtra * (selected.joursReel > 0 ? selected.coutTotal / selected.joursReel : 0)
    const extraCoutOuvriers = simOuvriersExtra * (coutsHoraires.ouvrier || DEFAULT_COUT_HORAIRE) * 8 * (selected.joursReel + simJoursExtra)
    const newCoutTotal = selected.coutTotal + extraCoutJours + extraCoutOuvriers + simCoutExtra
    const newBenefice = selected.caTotal - newCoutTotal
    const newMarge = selected.caTotal > 0 ? (newBenefice / selected.caTotal) * 100 : 0
    const newJours = selected.joursReel + simJoursExtra
    const newBenefParJour = newJours > 0 ? newBenefice / newJours : 0
    const newScore = calcScore(newMarge, selected.joursPrevu, newJours, newBenefice)
    const { badge: newBadge, color: newBadgeColor } = scoreBadge(newScore)
    return { coutTotal: newCoutTotal, benefice: newBenefice, marge: newMarge, jours: newJours, benefParJour: newBenefParJour, score: newScore, badge: newBadge, badgeColor: newBadgeColor }
  }, [selected, simJoursExtra, simOuvriersExtra, simCoutExtra, coutsHoraires])

  const totals = useMemo(() => {
    const ca = financials.reduce((s, f) => s + f.caTotal, 0)
    const cout = financials.reduce((s, f) => s + f.coutTotal, 0)
    const benef = ca - cout
    const marge = ca > 0 ? (benef / ca) * 100 : 0
    const rentables = financials.filter(f => f.badge === 'rentable').length
    const risque = financials.filter(f => f.badge === 'a_risque').length
    return { ca, cout, benef, marge, rentables, risque, total: financials.length }
  }, [financials])

  // ═════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════════════════

  return (
    <div>
      {/* Header + bouton config */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'}>
          <h1>{t('Rentabilité Chantier', 'Rentabilidade das obras')}</h1>
          <p>{t('Budget prévu vs réalisé', 'Orçamento previsto vs realizado')}</p>
        </div>
        <button
          onClick={() => setShowConfig(!showConfig)}
          className={isV5 ? 'v5-btn' : 'v22-btn'}
        >
          <Settings size={14} />{t('Coûts horaires', 'Custos horários')}
        </button>
      </div>

      {showConfig && (
        <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: 16 }}>
          <div className={isV5 ? 'v5-st' : 'v22-section-title'}>
            {t('Coût horaire par type de poste (€/h)', 'Custo horário por função (€/h)')}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }}>
            {Object.entries({ ouvrier: t('Ouvrier', 'Operário'), chef_chantier: t('Chef de chantier', 'Encarregado'), conducteur_travaux: t('Conducteur', 'Diretor de obra'), secretaire: t('Secrétaire', 'Administrativo(a)'), gerant: t('Gérant', 'Gerente') }).map(([key, label]) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ minWidth: 100, marginBottom: 0 }}>{label}</label>
                <input
                  type="number" min={0} max={200}
                  value={coutsHoraires[key] || 0}
                  onChange={e => saveCoutsHoraires({ ...coutsHoraires, [key]: parseFloat(e.target.value) || 0 })}
                  className={isV5 ? 'v5-fi' : 'v22-input'}
                  style={{ width: 70, textAlign: 'right' }}
                />
                <span className="rent-petit" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>&euro;/h</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── AUCUN CHANTIER ────────────────────────────────────────────────── */}
      {chantiers.length === 0 && (
        <div className={isV5 ? 'v5-card etat-vide' : 'v22-card etat-vide'} style={{ padding: 48, textAlign: 'center' }}>
          <HardHat size={40} className="etat-vide-ic" style={{ color: '#BBB', marginBottom: 12 }} />
          <p className="etat-vide-t" style={{ color: '#999', fontSize: 12 }}>
            {t('Créez vos chantiers dans la section "Chantiers" pour voir leur rentabilité.', 'Crie as suas obras na secção "Obras" para ver a rentabilidade.')}
          </p>
        </div>
      )}

      {/* ── KPI GLOBAUX ───────────────────────────────────────────────────── */}
      {financials.length > 0 && !selectedId && (
        <>
          <div className={isV5 ? 'v5-kpi-g' : 'v22-kpi-grid'}>
            <div className={isV5 ? 'v5-kpi hl' : 'v22-kpi v22-kpi-hl'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('CA Total', 'Faturação total')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'}>{fmt(totals.ca)} &euro;</div>
              <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'}>{totals.total} {t('chantiers', 'obras')}</div>
            </div>
            <div className={isV5 ? 'v5-kpi' : 'v22-kpi'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Bénéfice Net', 'Lucro Líquido')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'} style={{ color: totals.benef >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>{fmt(totals.benef)} &euro;</div>
              <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'}>{fmtPct(totals.marge)}</div>
            </div>
            <div className={isV5 ? 'v5-kpi' : 'v22-kpi'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Rentables', 'Rentáveis')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'}>{totals.rentables}/{totals.total}</div>
              <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'}>{totals.risque > 0 ? `${totals.risque} ${t('à risque', 'em risco')}` : t('Tous ok', 'Todas ok')}</div>
            </div>
            <div className={isV5 ? 'v5-kpi' : 'v22-kpi'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Marge moyenne', 'Margem média')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'} style={{ color: couleurMarge(totals.marge) }}>{fmtPct(totals.marge)}</div>
            </div>
          </div>

          {/* ── COMPARATIF BUDGÉTAIRE (table v5) ──────────────────────────── */}
          <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ overflow: 'auto', marginBottom: 16 }}>
            <div className={isV5 ? 'v5-st' : 'v22-section-title'}>{t('Comparatif budgétaire', 'Comparativo orçamental')}</div>
            <table className={isV5 ? 'v5-dt' : 'v22-table'}>
              <thead>
                <tr>
                  <th>{t('Chantier', 'Obra')}</th>
                  <th>{t('Budget prévu', 'Orçamento previsto')}</th>
                  <th>{t('Réalisé', 'Realizado')}</th>
                  <th>{t('Matériaux', 'Materiais')}</th>
                  <th>{t('Carburant', 'Gasolina')}</th>
                  <th>{t('Péages', 'Portagens')}</th>
                  <th>{t('Écart', 'Desvio')}</th>
                  <th>{t('Marge prév.', 'Margem prev.')}</th>
                  <th>{t('Marge réelle', 'Margem real')}</th>
                </tr>
              </thead>
              <tbody>
                {financials.map(f => {
                  const ecart = f.coutTotal - (parseFloat(f.chantier.budget) || 0)
                  const isOverBudget = ecart > 0
                  return (
                    <tr key={f.chantier.id} onClick={() => { setSelectedId(f.chantier.id); resetSim() }} style={{ cursor: 'pointer' }}>
                      <td style={{ fontWeight: 600, color: isOverBudget ? 'var(--tv-red, #C62828)' : undefined }}>
                        {f.chantier.titre}{isOverBudget ? ' ⚠️' : ''}
                      </td>
                      <td>{fmt(parseFloat(f.chantier.budget) || 0)} &euro;</td>
                      <td>{fmt(f.coutTotal)} &euro;</td>
                      <td>{fmt(f.coutMateriaux)} &euro;</td>
                      <td>{fmt(f.coutCarburant)} &euro;</td>
                      <td>{fmt(f.coutPeages)} &euro;</td>
                      <td style={{ color: isOverBudget ? 'var(--tv-red, #C62828)' : 'var(--tv-green, #2E7D32)', fontWeight: isOverBudget ? 600 : 400 }}>
                        {isOverBudget ? '+' : ''}{fmt(ecart)} &euro;{isOverBudget ? ` ${isPt ? 'excedido' : 'dépassé'}` : ''}
                      </td>
                      <td>—</td>
                      <td style={{ fontWeight: 600, color: couleurMarge(f.margePercent) }}>
                        {fmtPct(f.margePercent)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* ── BAR CHART ──────────────────────────────────────────────────── */}
          <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: 16 }}>
            <div className={isV5 ? 'v5-st' : 'v22-section-title'}>{t('Budget prévu vs réalisé', 'Orçamento previsto vs realizado')}</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, height: 160, padding: '0 8px' }}>
              {financials.slice(0, 6).map(f => {
                const budget = parseFloat(f.chantier.budget) || 0
                const maxVal = Math.max(...financials.slice(0, 6).map(x => Math.max(parseFloat(x.chantier.budget) || 0, x.coutTotal)))
                const budgetH = maxVal > 0 ? (budget / maxVal) * 130 : 0
                const realH = maxVal > 0 ? (f.coutTotal / maxVal) * 130 : 0
                const isOver = f.coutTotal > budget
                return (
                  <div key={f.chantier.id} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <div style={{ display: 'flex', gap: 3, alignItems: 'flex-end', height: 130 }}>
                      <div style={{ width: 18, height: budgetH, background: 'var(--tv-primary-fill, #FFD54F)', borderRadius: '3px 3px 0 0', position: 'relative' }}>
                        <span className="rent-col" style={{ position: 'absolute', top: -16, left: '50%', transform: 'translateX(-50%)', fontSize: 9, fontWeight: 600, color: 'var(--tv-text-secondary, #666)', whiteSpace: 'nowrap' }}>{fmt(budget / 1000)}k</span>
                      </div>
                      <div style={{ width: 18, height: realH, background: isOver ? 'var(--tv-red, #EF5350)' : 'var(--tv-av-o, #FFA726)', borderRadius: '3px 3px 0 0', position: 'relative' }}>
                        <span className="rent-col" style={{ position: 'absolute', top: -16, left: '50%', transform: 'translateX(-50%)', fontSize: 9, fontWeight: 600, color: 'var(--tv-text-secondary, #666)', whiteSpace: 'nowrap' }}>{fmt(f.coutTotal / 1000)}k{isOver ? ' ⚠️' : ''}</span>
                      </div>
                    </div>
                    <div className="rent-col" style={{ fontSize: 10, color: 'var(--tv-text-secondary, #999)', textAlign: 'center' }}>{f.chantier.titre.slice(0, 10)}</div>
                  </div>
                )
              })}
            </div>
            <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-secondary, #999)', marginTop: 8 }}>
              {t('🟡 Budget prévu  •  🟠 Réalisé  •  🔴 Dépassement', '🟡 Orçamento previsto  •  🟠 Realizado  •  🔴 Ultrapassado')}
            </div>
          </div>

          {/* ── LISTE DES CHANTIERS (cards) ───────────────────────────────── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {financials.map(f => (
              <div
                key={f.chantier.id}
                className={isV5 ? 'v5-card' : 'v22-card'}
                style={{ cursor: 'pointer', borderLeft: `3px solid ${f.badgeColor}` }}
              >
                {/* ── Ligne principale ── */}
                <div
                  onClick={() => { setSelectedId(f.chantier.id); resetSim() }}
                  style={{ display: 'flex', alignItems: 'center', gap: 14 }}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: '50%', background: f.badgeFond,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 800, fontSize: 16, color: f.badgeColor, flexShrink: 0,
                  }}>
                    {f.score}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{f.chantier.titre}</div>
                    <div className="rent-petit" style={{ color: 'var(--tv-text-mid, #999)', fontSize: 11, marginTop: 2 }}>
                      {f.chantier.adresse || f.chantier.client} · {isPt ? STATUT_CHANTIER_PT[f.chantier.statut] ?? f.chantier.statut : f.chantier.statut}
                      {f.joursReel > 0 && ` · ${jours(f.joursReel, f.chantier)}`}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: f.beneficeNet >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                      {f.beneficeNet >= 0 ? '+' : ''}{fmt(f.beneficeNet)} &euro;
                    </div>
                    <div className="rent-petit" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>
                      {fmtPct(f.margePercent)} · {fmt(f.caTotal)} &euro;{isPt ? ' faturados' : ' CA'}
                    </div>
                  </div>
                  <span className={isV5 ? `v5-badge ${f.badge === 'rentable' ? 'v5-badge-green' : f.badge === 'moyen' ? 'v5-badge-orange' : 'v5-badge-red'}` : `v22-tag ${f.badge === 'rentable' ? 'v22-tag-green' : f.badge === 'moyen' ? 'v22-tag-orange' : 'v22-tag-red'}`}>
                    {BADGE_LABELS[f.badge] && <BadgeIcon type={BADGE_LABELS[f.badge].icon} />}{BADGE_LABELS[f.badge]?.[isPt ? 'pt' : 'fr']}
                  </span>
                </div>

                {/* ── Level 1 — Bénéfice net réel (engine) ── */}
                {resultats[f.chantier.id] && (() => {
                  const res = resultats[f.chantier.id]
                  const color = res.statut === 'rentable' ? 'bg-green-50 text-green-700' :
                    res.statut === 'juste' ? 'bg-orange-50 text-orange-700' : 'bg-red-50 text-red-700'
                  return (
                    <div className={`rounded-lg p-3 mt-2 rn-niveau ${NIVEAU_RN[res.statut]} ${color}`}>
                      <div className="text-lg font-bold">
                        {isPt ? 'Esta obra rendeu-lhe' : "Ce chantier t'a rapporté"} {formatPrice(res.benefice_net, isPt ? 'pt' : 'fr')}
                      </div>
                      <div className="text-sm">{isPt ? 'Margem líquida:' : 'Marge nette :'} {res.taux_marge_nette.toFixed(1)}%</div>

                      {/* ── Level 2 — Détail des charges ── */}
                      <details className="mt-2">
                        <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-700">{t('Voir le détail des charges', 'Ver detalhe dos encargos')}</summary>
                        <div className="mt-2 space-y-1 text-sm bg-gray-50 rounded-lg p-3">
                          <div className="flex justify-between"><span>{t('Marge brute', 'Margem bruta')}</span><span className="font-medium">{formatPrice(res.marge_brute, isPt ? 'pt' : 'fr')}</span></div>
                          <div className="flex justify-between"><span>{t('Charges sociales', 'Encargos sociais')}</span><span className="text-red-600">-{formatPrice(res.charges_sociales, isPt ? 'pt' : 'fr')}</span></div>
                          <div className="flex justify-between"><span>{t('Charges fixes', 'Encargos fixos')}{libelleTauxFixes(f.chantier.id)}</span><span className="text-red-600">-{formatPrice(res.quote_part_fixes, isPt ? 'pt' : 'fr')}</span></div>
                          <div className="flex justify-between"><span>{t(`Impôt (${impot})`, `Imposto (${impot})`)}</span><span className="text-red-600">-{formatPrice(res.charges_fiscales, isPt ? 'pt' : 'fr')}</span></div>
                          <div className="flex justify-between border-t pt-1 font-semibold"><span>{t('Net dans ta poche', 'Líquido no seu bolso')}</span><span>{formatPrice(res.benefice_net, isPt ? 'pt' : 'fr')}</span></div>
                        </div>
                      </details>

                      {/* ── Level 3 — Écart devis vs réalisé ── */}
                      {res.ecart_devis.total.prevu > 0 && (
                        <details className="mt-2">
                          <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-700">{t('Écart devis vs réalisé', 'Desvio orçamento vs real')}</summary>
                          <div className="mt-2 text-xs bg-gray-50 rounded-lg p-3">
                            <div className="grid grid-cols-4 gap-1 font-semibold text-gray-600 mb-1">
                              <div></div><div className="text-right">{t('Prévu', 'Previsto')}</div><div className="text-right">{t('Réel', 'Real')}</div><div className="text-right">{t('Écart', 'Desvio')}</div>
                            </div>
                            {(['materiaux', 'main_oeuvre', 'sous_traitance', 'frais_annexes'] as const).map(poste => {
                              const e = res.ecart_devis[poste]
                              if (e.prevu === 0 && e.reel === 0) return null
                              const ecartColor = Math.abs(e.ecart_pct) < 5 ? 'text-green-600' : Math.abs(e.ecart_pct) < 15 ? 'text-orange-600' : 'text-red-600'
                              return (
                                <div key={poste} className="grid grid-cols-4 gap-1">
                                  <div className="capitalize">{isPt ? POSTE_ECART_PT[poste] : poste.replace('_', ' ')}</div>
                                  <div className="text-right">{formatPrice(e.prevu, isPt ? 'pt' : 'fr')}</div>
                                  <div className="text-right">{formatPrice(e.reel, isPt ? 'pt' : 'fr')}</div>
                                  <div className={`text-right font-medium ${ecartColor}`}>{e.ecart_pct > 0 ? '+' : ''}{e.ecart_pct.toFixed(1)}%</div>
                                </div>
                              )
                            })}
                          </div>
                        </details>
                      )}
                    </div>
                  )
                })()}
              </div>
            ))}
          </div>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ── VUE DÉTAILLÉE D'UN CHANTIER ─────────────────────────────────── */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {selected && (
        <div>
          <button onClick={() => { setSelectedId(null); resetSim() }} className={isV5 ? 'v5-btn' : 'v22-btn'} style={{ marginBottom: 12 }}>
            &larr; {t('Retour aux chantiers', 'Voltar às obras')}
          </button>

          {/* En-tête chantier */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>{selected.chantier.titre}</div>
              <div className="aide-champ" style={{ color: 'var(--tv-text-mid, #999)', fontSize: 12 }}>
                {selected.chantier.client} · {selected.chantier.adresse}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 48, height: 48, borderRadius: '50%', background: selected.badgeFond,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 800, fontSize: 20, color: selected.badgeColor,
              }}>
                {selected.score}
              </div>
              <span className={isV5 ? `v5-badge ${selected.badge === 'rentable' ? 'v5-badge-green' : selected.badge === 'moyen' ? 'v5-badge-orange' : 'v5-badge-red'}` : `v22-tag ${selected.badge === 'rentable' ? 'v22-tag-green' : selected.badge === 'moyen' ? 'v22-tag-orange' : 'v22-tag-red'}`}>
                {BADGE_LABELS[selected.badge] && <BadgeIcon type={BADGE_LABELS[selected.badge].icon} />}{BADGE_LABELS[selected.badge]?.[isPt ? 'pt' : 'fr']}
              </span>
            </div>
          </div>

          {/* ── 4 KPI CARDS ──────────────────────────────────────────────── */}
          <div className={isV5 ? 'v5-kpi-g' : 'v22-kpi-grid'}>
            <div className={isV5 ? 'v5-kpi hl' : 'v22-kpi v22-kpi-hl'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Bénéfice net', 'Lucro líquido')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'} style={{ color: selected.beneficeNet >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                {selected.beneficeNet >= 0 ? '+' : ''}{fmt(selected.beneficeNet)} &euro;
              </div>
              <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'}>{fmtPct(selected.margePercent)} {t('de marge', 'de margem')}</div>
            </div>
            <div className={isV5 ? 'v5-kpi' : 'v22-kpi'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Durée chantier', 'Duração da obra')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'}>{selected.joursReel} / {jours(selected.joursPrevu, selected.chantier)}</div>
              <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'}>{selected.joursRetard > 0
                ? `+${jours(selected.joursRetard, selected.chantier)} ${t('de retard', 'de atraso')}`
                : t('Dans les temps', 'Dentro do prazo')}</div>
            </div>
            <div className={isV5 ? 'v5-kpi' : 'v22-kpi'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Bénéfice / jour', 'Lucro / dia')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'}>{fmt(selected.beneficeParJour)} &euro;</div>
              <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'}>{t('par jour ouvré', 'por dia útil')}</div>
            </div>
            <div className={isV5 ? 'v5-kpi' : 'v22-kpi'}>
              <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Projection mensuelle', 'Projeção mensal')}</div>
              <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'}>{fmt(selected.projectionMensuelle)} &euro;</div>
              <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'}>{joursParMois(selected.chantier)} {unite(selected.chantier)}/{t('mois', 'mês')}</div>
            </div>
          </div>

          {/* ── TABLEAU CENTRAL ─────────────────────────────────────────── */}
          <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ overflow: 'auto', marginBottom: 16 }}>
            <table className={isV5 ? 'v5-dt' : 'v22-table'}>
              <thead>
                <tr>
                  <th>{t('Élément', 'Elemento')}</th>
                  <th style={{ textAlign: 'right' }}>{t('Montant', 'Montante')}</th>
                  <th style={{ textAlign: 'right' }}>%</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><DollarSign size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{t("Chiffre d'affaires", 'Volume de negócios')}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--tv-info, #1565C0)' }}>{fmt(selected.caTotal)} &euro;</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-text-secondary, #999)' }}>100%</td>
                </tr>
                <tr>
                  <td><HardHat size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{t("Main d'œuvre", 'Mão de obra')} <span className="rent-petit" style={{ color: 'var(--tv-text-secondary, #999)', fontSize: 10 }}>({fmt(selected.heuresTotal)}{isPt ? ' h' : 'h'} · {selected.nbOuvriers} {t('pers.', 'pess.')})</span></td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-red, #C62828)' }}>- {fmt(selected.coutMainOeuvre)} &euro;</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-text-secondary, #999)' }}>{selected.caTotal > 0 ? fmtPct(selected.coutMainOeuvre / selected.caTotal * 100) : '—'}</td>
                </tr>
                <tr>
                  <td><Boxes size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{t('Matériaux', 'Materiais')}</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-red, #C62828)' }}>- {fmt(selected.coutMateriaux)} &euro;</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-text-secondary, #999)' }}>{selected.caTotal > 0 ? fmtPct(selected.coutMateriaux / selected.caTotal * 100) : '—'}</td>
                </tr>
                <tr>
                  <td><Fuel size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{t('Carburant', 'Gasolina')}</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-red, #C62828)' }}>- {fmt(selected.coutCarburant)} &euro;</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-text-secondary, #999)' }}>{selected.caTotal > 0 ? fmtPct(selected.coutCarburant / selected.caTotal * 100) : '—'}</td>
                </tr>
                <tr>
                  <td><Milestone size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{t('Péages', 'Portagens')}</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-red, #C62828)' }}>- {fmt(selected.coutPeages)} &euro;</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-text-secondary, #999)' }}>{selected.caTotal > 0 ? fmtPct(selected.coutPeages / selected.caTotal * 100) : '—'}</td>
                </tr>
                <tr>
                  <td><Truck size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{t('Autres frais', 'Outros custos')}</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-red, #C62828)' }}>- {fmt(selected.coutAutres)} &euro;</td>
                  <td style={{ textAlign: 'right', color: 'var(--tv-text-secondary, #999)' }}>{selected.caTotal > 0 ? fmtPct(selected.coutAutres / selected.caTotal * 100) : '—'}</td>
                </tr>
                <tr style={{ background: selected.beneficeNet >= 0 ? 'var(--tv-green-light, #E8F5E9)' : 'var(--tv-red-bg, #FFEBEE)', fontWeight: 600 }}>
                  <td>{selected.beneficeNet >= 0 ? <CheckCircle size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} /> : <AlertCircle size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4, color: 'var(--tv-red, #C62828)' }} />}{t('BÉNÉFICE NET', 'LUCRO LÍQUIDO')}</td>
                  <td style={{ textAlign: 'right', color: selected.beneficeNet >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                    {selected.beneficeNet >= 0 ? '+' : ''}{fmt(selected.beneficeNet)} &euro;
                  </td>
                  <td style={{ textAlign: 'right', color: selected.beneficeNet >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                    {fmtPct(selected.margePercent)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* ── SEUIL DE RENTABILITÉ ─────────────────────────────────────── */}
          {selected.seuilRentabiliteJours !== Infinity && (
            <div className={isV5 ? `v5-al ${selected.joursReel >= selected.seuilRentabiliteJours ? 'info' : 'warn'}` : `v22-alert ${selected.joursReel >= selected.seuilRentabiliteJours ? 'v22-alert-blue' : 'v22-alert-amber'}`} style={{ marginBottom: 16 }}>
              {selected.joursReel >= selected.seuilRentabiliteJours ? <CheckCircle size={14} /> : <Hourglass size={14} />}
              <div>
                <strong>{t('Seuil de rentabilité :', 'Limiar de rentabilidade:')} {jours(selected.seuilRentabiliteJours, selected.chantier)}</strong>
                <div style={{ fontSize: 11 }}>
                  {selected.joursReel >= selected.seuilRentabiliteJours
                    ? t(`Atteint au jour ${selected.seuilRentabiliteJours} — vous êtes en zone de profit`, `Atingido no dia ${selected.seuilRentabiliteJours}: está em zona de lucro`)
                    : t(`Encore ${selected.seuilRentabiliteJours - selected.joursReel} ${unite(selected.chantier)} avant d'être rentable`, `Ainda ${selected.seuilRentabiliteJours - selected.joursReel} ${unite(selected.chantier)} para ser rentável`)}
                </div>
              </div>
            </div>
          )}

          {/* ── BARRE DE PROGRESSION ────────────────────────────────────── */}
          <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: 16 }}>
            <div className={isV5 ? 'v5-st' : 'v22-section-title'}>{t('Répartition des coûts', 'Distribuição de custos')}</div>
            <div className={isV5 ? 'v5-prog-row rent-barre' : 'v22-progress-row'} style={{ height: 28, borderRadius: 6, overflow: 'hidden', background: 'var(--tv-border, #E8E8E8)' }}>
              {selected.coutTotal > 0 ? (
                <>
                  <div style={{ width: `${(selected.coutMainOeuvre / selected.coutTotal) * 100}%`, background: 'var(--tv-av-b, #42A5F5)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 600, minWidth: 30 }}>
                    {Math.round((selected.coutMainOeuvre / selected.coutTotal) * 100)}%
                  </div>
                  <div style={{ width: `${(selected.coutMateriaux / selected.coutTotal) * 100}%`, background: 'var(--tv-av-o, #FFA726)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 600, minWidth: 30 }}>
                    {Math.round((selected.coutMateriaux / selected.coutTotal) * 100)}%
                  </div>
                  {/* Gasolina et portagens : un segment chacun, seulement s'il y en a (29/11/2026). */}
                  {selected.coutCarburant > 0 && (
                    <div style={{ width: `${(selected.coutCarburant / selected.coutTotal) * 100}%`, background: '#8D6E63', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 600, minWidth: 30 }}>
                      {Math.round((selected.coutCarburant / selected.coutTotal) * 100)}%
                    </div>
                  )}
                  {selected.coutPeages > 0 && (
                    <div style={{ width: `${(selected.coutPeages / selected.coutTotal) * 100}%`, background: '#00897B', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 600, minWidth: 30 }}>
                      {Math.round((selected.coutPeages / selected.coutTotal) * 100)}%
                    </div>
                  )}
                  <div style={{ width: `${(selected.coutAutres / selected.coutTotal) * 100}%`, background: '#AB47BC', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 600, minWidth: 30 }}>
                    {Math.round((selected.coutAutres / selected.coutTotal) * 100)}%
                  </div>
                </>
              ) : (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tv-text-mid, #999)', fontSize: 11 }}>
                  {t('Aucun coût enregistré', 'Nenhum custo registado')}
                </div>
              )}
            </div>
            <div className="aide-champ" style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 10, color: 'var(--tv-text-secondary, #999)' }}>
              <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--tv-av-b, #42A5F5)', marginRight: 4, verticalAlign: 'middle' }} />{t("Main d'œuvre", 'Mão de obra')}</span>
              <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--tv-av-o, #FFA726)', marginRight: 4, verticalAlign: 'middle' }} />{t('Matériaux', 'Materiais')}</span>
              {selected.coutCarburant > 0 && <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#8D6E63', marginRight: 4, verticalAlign: 'middle' }} />{t('Carburant', 'Gasolina')}</span>}
              {selected.coutPeages > 0 && <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#00897B', marginRight: 4, verticalAlign: 'middle' }} />{t('Péages', 'Portagens')}</span>}
              <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#AB47BC', marginRight: 4, verticalAlign: 'middle' }} />{t('Autres', 'Outros')}</span>
            </div>
          </div>

          {/* ── SIMULATEUR ────────────────────────────────────────────────── */}
          <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: 16 }}>
            <div className={isV5 ? 'v5-st' : 'v22-section-title'}><SlidersHorizontal size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />{t('Simulateur "Et si..."', 'Simulador "E se..."')}</div>
            <p className="aide-champ" style={{ color: 'var(--tv-text-mid, #999)', fontSize: 11, marginTop: 0, marginBottom: 14 }}>
              {t("Testez l'impact de changements sur votre rentabilité", 'Teste o impacto de mudanças na sua rentabilidade')}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 16 }}>
              <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{joursSupplementaires(selected.chantier)}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="range" min={0} max={30} value={simJoursExtra} onChange={e => setSimJoursExtra(parseInt(e.target.value))} style={{ flex: 1 }} />
                  <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--tv-info, #1565C0)', minWidth: 36, textAlign: 'center' }}>+{simJoursExtra}{isPt ? ' d' : 'j'}</span>
                </div>
              </div>
              <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('Ouvriers en plus', 'Operários adicionais')}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="range" min={0} max={10} value={simOuvriersExtra} onChange={e => setSimOuvriersExtra(parseInt(e.target.value))} style={{ flex: 1 }} />
                  <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--tv-info, #1565C0)', minWidth: 36, textAlign: 'center' }}>+{simOuvriersExtra}</span>
                </div>
              </div>
              <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('Coût imprévu (€)', 'Custo extra (€)')}</label>
                <input
                  type="number" min={0} value={simCoutExtra}
                  onChange={e => setSimCoutExtra(parseFloat(e.target.value) || 0)}
                  className={isV5 ? 'v5-fi' : 'v22-input'}
                />
              </div>
            </div>

            {simulated && (simJoursExtra > 0 || simOuvriersExtra > 0 || simCoutExtra > 0) && (
              <div className={isV5 ? 'v5-kpi-g' : 'v22-kpi-grid'} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
                <SimKpi label={t('Bénéfice', 'Lucro')} before={`${fmt(selected.beneficeNet)} €`} after={`${fmt(simulated.benefice)} €`} isGood={simulated.benefice >= selected.beneficeNet} isV5={isV5} />
                <SimKpi label={t('Marge', 'Margem')} before={fmtPct(selected.margePercent)} after={fmtPct(simulated.marge)} isGood={simulated.marge >= selected.margePercent} isV5={isV5} />
                <SimKpi label={t('Bénéf/jour', 'Lucro/dia')} before={`${fmt(selected.beneficeParJour)} €`} after={`${fmt(simulated.benefParJour)} €`} isGood={simulated.benefParJour >= selected.beneficeParJour} isV5={isV5} />
                <div className={isV5 ? 'v5-kpi' : 'v22-kpi'} style={{ textAlign: 'center' }}>
                  <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{t('Score', 'Pontuação')}</div>
                  <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'} style={{ color: simulated.badgeColor }}>{simulated.score}</div>
                  <div className={isV5 ? 'v5-kpi-s' : 'v22-kpi-sub'} style={{ color: simulated.badgeColor, fontWeight: 600 }}>
                    {BADGE_LABELS[simulated.badge] && <BadgeIcon type={BADGE_LABELS[simulated.badge].icon} />}{BADGE_LABELS[simulated.badge]?.[isPt ? 'pt' : 'fr']}
                  </div>
                </div>
              </div>
            )}

            {(simJoursExtra > 0 || simOuvriersExtra > 0 || simCoutExtra > 0) && (
              <button onClick={resetSim} className={isV5 ? 'v5-btn' : 'v22-btn'} style={{ marginTop: 10 }}>
                &larr; {t('Réinitialiser', 'Reiniciar')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// SUB-COMPONENTS
// ═══════════════════════════════════════════════════════════════════════════════

function SimKpi({ label, before, after, isGood, isV5 }: { label: string; before: string; after: string; isGood: boolean; isV5?: boolean }) {
  return (
    <div className={isV5 ? 'v5-kpi' : 'v22-kpi'} style={{ textAlign: 'center' }}>
      <div className={isV5 ? 'v5-kpi-l' : 'v22-kpi-label'}>{label}</div>
      <div className="rent-petit" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', textDecoration: 'line-through' }}>{before}</div>
      <div className={isV5 ? 'v5-kpi-v' : 'v22-kpi-value'} style={{ fontSize: 18, color: isGood ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
        {isGood ? '↑' : '↓'} {after}
      </div>
    </div>
  )
}
