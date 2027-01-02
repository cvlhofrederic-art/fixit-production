'use client'

import { useState, useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { formatPrice } from '@/lib/utils'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { useThemeVars } from './useThemeVars'
import ResumeActivite from '@/components/stats/ResumeActivite'
import { noteArtisan } from '@/lib/note-artisan'
import { docRevenueHT } from '@/lib/stats-doc-total'
import { recetteHorsTaxe } from '@/lib/prix-client'
import { lireDateLocale } from '@/lib/agenda/dates'
import {
  documentsPourSynthese, estAnnule, estDevisSigne, estDuType,
} from '@/lib/documents/liste-effective'
import { chiffresDesFactures, totalHT } from '@/lib/documents/encaissements'
import { useBTPData } from '@/lib/hooks/use-btp-data'

async function downloadCsv(type: 'clients' | 'bookings' | 'revenue', errorMsg = 'Erreur lors de l\'export') {
  const res = await fetch(`/api/user/export-csv?type=${type}`)
  if (!res.ok) {
    toast.error(errorMsg)
    return
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = res.headers.get('content-disposition')?.match(/filename="(.+)"/)?.[1] || `${type}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

type OrgRole = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

/* Bandeau « Pilotage » retiré le 06/12/2026 (décision « méthode pro ») : il lisait /api/btp sans jeton (401 à chaque
   affichage, rien ne s'est jamais montré, ni pour une société ni pour un artisan) et ses chiffres mêlaient le mois en
   cours et tout l'historique des obras. Côté BTP, les chiffres justes du mois sont dans Rentabilidade et Contabilidade ;
   côté artisan, rien n'est retiré de ce qui s'affichait. */

interface StatsRevenusSectionProps {
  artisan: import('@/lib/types').Artisan
  bookings: import('@/lib/types').Booking[]
  services: import('@/lib/types').Service[]
  pendingBookings: import('@/lib/types').Booking[]
  completedBookings: import('@/lib/types').Booking[]
  totalRevenue: number
  activePage: string
  orgRole?: OrgRole
  /**
   * Devis et factures du tableau de bord. Pour un salarié invité d'une société, ce sont ceux de la SOCIÉTÉ, lus par
   * le serveur : son propre stockage de navigateur ne contient que ses brouillons, et ces écrans affichaient donc
   * 0 €. Absente ou vide, les écrans lisent le stockage comme avant (lib/documents/liste-effective.ts).
   */
  savedDocuments?: readonly LocalDoc[]
}

export default function StatsRevenusSection({
  artisan, bookings, services, pendingBookings, completedBookings, totalRevenue, activePage, orgRole, savedDocuments,
}: StatsRevenusSectionProps) {
  const { t } = useTranslation()
  const locale = useLocale()
  const isV5 = orgRole === 'pro_societe' || orgRole === 'artisan'
  const tv = useThemeVars(isV5)

  /* ═══════════════════════════════════════════
     V5 layout — pro_societe only
     ═══════════════════════════════════════════ */
  if (isV5 && activePage === 'stats') {
    return <StatsV5 bookings={bookings} totalRevenue={totalRevenue} services={services} artisan={artisan} locale={locale} orgRole={orgRole} savedDocuments={savedDocuments} />
  }
  if (isV5 && activePage === 'revenus') {
    return <RevenusV5 bookings={bookings} completedBookings={completedBookings} pendingBookings={pendingBookings} totalRevenue={totalRevenue} locale={locale} t={t} artisan={artisan} orgRole={orgRole} savedDocuments={savedDocuments} />
  }

  /* ═══════════════════════════════════════════
     V22 layout — artisan and other roles
     ═══════════════════════════════════════════ */
  if (activePage === 'stats') {
    const note = noteArtisan(artisan)
    return (
      <div>
        <div className="v22-page-header">
          <div>
            <div className="v22-page-title">{'📊'} {t('proDash.stats.title')}</div>
            <div className="v22-page-sub">{t('proDash.stats.subtitle')}</div>
          </div>
        </div>
        <div style={{ padding: '20px' }}>
          <ResumeActivite />
          <div className="v22-stats">
            <div className="v22-stat">
              <div className="v22-stat-label">{t('proDash.stats.interventionsTotales')}</div>
              <div className="v22-stat-val">{bookings.length}</div>
              <div className="v22-stat-delta v22-up">{'📅'} {completedBookings.length} {t('proDash.home.terminees')}</div>
            </div>
            <div className="v22-stat v22-stat-yellow">
              <div className="v22-stat-label">{t('proDash.stats.chiffreAffaires')}</div>
              <div className="v22-stat-val">{formatPrice(totalRevenue, locale)}</div>
              <div className="v22-stat-delta">{'💰'} {bookings.length} {t('proDash.clients.interventions')}</div>
            </div>
            <div className="v22-stat">
              <div className="v22-stat-label">{t('proDash.stats.noteMoyenne')}</div>
              <div className="v22-stat-val">{note === null ? '—' : `${note}/5`}</div>
              <div className="v22-stat-delta v22-up">{'⭐'} {artisan?.rating_count || 0} {t('proDash.home.avis')}</div>
            </div>
            <div className="v22-stat">
              <div className="v22-stat-label">{t('proDash.stats.motifsActifs')}</div>
              <div className="v22-stat-val">{services.filter(s => s.active).length}</div>
              <div className="v22-stat-delta">{'🔧'} {services.length} {t('proDash.stats.auTotal')}</div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // activePage === 'revenus' : l'argent encaissé, TVA comprise, comme la colonne « Montant TTC » et le résumé d'activité.
  return (
    <div>
      <ExportHeader t={t} />
      <div style={{ padding: '20px' }}>
        <ResumeActivite />
        <div className="v22-stats" style={{ marginBottom: '20px' }}>
          <div className="v22-stat">
            <div className="v22-stat-label">{t('proDash.stats.totalEncaisse')}</div>
            <div className="v22-stat-val" style={{ color: tv.green }}>{formatPrice(completedBookings.reduce((s, b) => s + (b.price_ttc || 0), 0), locale)}</div>
            <div className="v22-stat-delta v22-up">{completedBookings.length} {t('proDash.stats.interventionsTerminees')}</div>
          </div>
          <div className="v22-stat v22-stat-yellow">
            <div className="v22-stat-label">{t('proDash.stats.enAttenteEncaissement')}</div>
            <div className="v22-stat-val">{formatPrice(pendingBookings.reduce((s, b) => s + (b.price_ttc || 0), 0), locale)}</div>
            <div className="v22-stat-delta">{pendingBookings.length} {t('proDash.home.enAttente')}</div>
          </div>
          <div className="v22-stat">
            <div className="v22-stat-label">{t('proDash.stats.ticketMoyen')}</div>
            <div className="v22-stat-val">{formatPrice(bookings.reduce((s, b) => s + (b.price_ttc || 0), 0), locale)}</div>
            <div className="v22-stat-delta">{bookings.length} {t('proDash.clients.interventions')} {t('proDash.stats.auTotal')}</div>
          </div>
        </div>

        {bookings.length > 0 ? (
          <div className="v22-card">
            <div className="v22-card-head">
              <div className="v22-card-title">{'💰'} {t('proDash.stats.revenusTitle')}</div>
              <div className="v22-card-meta">{bookings.length} {t('proDash.clients.interventions')}</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{t('proDash.calendar.date')}</th>
                  <th>Service</th>
                  <th>{t('proDash.calendar.montantTTC')}</th>
                  <th>{t('proDash.motifs.colStatut')}</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td>{b.booking_date}</td>
                    <td>{b.services?.name || 'Service'}</td>
                    <td>
                      <span className="v22-amount" style={{
                        color: b.status === 'completed' ? tv.green : b.status === 'pending' ? tv.primary : tv.textMuted
                      }}>
                        {b.status !== 'cancelled' ? `+${formatPrice(b.price_ttc || 0, locale)}` : '-'}
                      </span>
                    </td>
                    <td>
                      <span className={`v22-tag ${
                        b.status === 'completed' ? 'v22-tag-green' :
                        b.status === 'confirmed' ? 'v22-tag-yellow' :
                        b.status === 'pending' ? 'v22-tag-amber' :
                        'v22-tag-red'
                      }`}>
                        {b.status === 'completed' ? t('proDash.home.termine') :
                         b.status === 'confirmed' ? t('proDash.home.confirme') :
                         b.status === 'pending' ? t('proDash.home.enAttenteStat') :
                         t('proDash.home.annule')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="v22-card" style={{ padding: '40px', textAlign: 'center' }}>
            <span style={{ color: tv.textMuted, fontSize: '12px' }}>{t('proDash.home.aucuneActivite')}</span>
          </div>
        )}
      </div>
    </div>
  )
}

function ExportHeader({ t }: { t: (k: string) => string }) {
  const tv = useThemeVars(false)
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState<string | null>(null)

  const handleExport = async (type: 'clients' | 'bookings' | 'revenue') => {
    setLoading(type)
    setOpen(false)
    await downloadCsv(type, locale === 'pt' ? 'Erro ao exportar' : 'Erreur lors de l\'export')
    setLoading(null)
  }

  return (
    <div className="v22-page-header" style={{ justifyContent: 'space-between' }}>
      <div>
        <div className="v22-page-title">{'💰'} {t('proDash.stats.revenusTitle')}</div>
        <div className="v22-page-sub">{t('proDash.stats.revenusTitle')}</div>
      </div>
      <div style={{ position: 'relative' }}>
        <button
          onClick={() => setOpen(!open)}
          disabled={loading !== null}
          className="v22-btn v22-btn-primary"
          style={{ opacity: loading ? 0.5 : 1 }}
        >
          {loading ? '⏳ ...' : `📊 ${t('proDash.stats.exporter')}`}
        </button>
        {open && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
            <div className="v22-card" style={{
              position: 'absolute',
              right: 0,
              top: '40px',
              zIndex: 50,
              width: '220px',
              padding: '4px 0',
            }}>
              <button
                onClick={() => handleExport('clients')}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 14px',
                  fontSize: '12px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: tv.text,
                }}
                onMouseEnter={e => (e.currentTarget.style.background = tv.bg)}
                onMouseLeave={e => (e.currentTarget.style.background = 'none')}
              >
                <span>{'👥'}</span> {t('proDash.export.clients')}
              </button>
              <button
                onClick={() => handleExport('bookings')}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 14px',
                  fontSize: '12px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: tv.text,
                }}
                onMouseEnter={e => (e.currentTarget.style.background = tv.bg)}
                onMouseLeave={e => (e.currentTarget.style.background = 'none')}
              >
                <span>{'📋'}</span> {t('proDash.export.bookings')}
              </button>
              <button
                onClick={() => handleExport('revenue')}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 14px',
                  fontSize: '12px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: tv.text,
                }}
                onMouseEnter={e => (e.currentTarget.style.background = tv.bg)}
                onMouseLeave={e => (e.currentTarget.style.background = 'none')}
              >
                <span>{'💰'}</span> {t('proDash.export.revenue')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function PageHeader({ title, subtitle, actionLabel, onAction }: { title: string; subtitle: string; actionLabel: string; onAction: () => void }) {
  return (
    <div className="v22-page-header" style={{ justifyContent: 'space-between' }}>
      <div>
        <div className="v22-page-title">{title}</div>
        <div className="v22-page-sub">{subtitle}</div>
      </div>
      <button onClick={onAction} className="v22-btn v22-btn-primary">
        {actionLabel}
      </button>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════
   V5 sub-component — Stats for pro_societe
   Uses Supabase bookings when available, falls back to
   localStorage documents/chantiers for demo accounts.
   ═══════════════════════════════════════════════════════ */
interface LocalDoc {
  docType: string; docNumber?: string; docDate?: string; status?: string; total_ht_cents?: number; total_ttc_cents?: number
  docTitle?: string; clientName?: string
  /** Acompte émis sur une facture : 'acompte' et le numéro de cette facture (lib/documents/encaissements.ts). */
  factureSubType?: string; parentInvoiceNumber?: string
}
interface LocalExpense { amount?: string | number; date?: string; category?: string }

/**
 * Identifiant sous lequel le navigateur range les devis, factures, dépenses et chantiers lus ici :
 * **toujours `artisan.id`**, quel que soit le rôle.
 *
 * C'est la clé qu'écrivent les trois chemins du tableau de bord (`app/(commun)/pro/dashboard/page.tsx` : la fiche
 * `artisanData.id` pour un artisan, `user.id` pour un salarié invité comme pour un compte sans fiche — où `id`
 * vaut justement `user.id`), celle qu'hydrate `persistEmittedDocsToCache` depuis la base, celle qu'écrit la
 * Comptabilité pour les dépenses, et celle que lisent déjà Devis, Factures, Rapports et Rentabilité.
 *
 * Jusqu'au 26/11/2026, cet écran lisait `artisan.user_id` côté artisan — **une clé que rien n'écrit**, `id` étant
 * un `gen_random_uuid()` distinct de la référence vers `auth.users` (migration 052), et la route de création de
 * fiche n'écrivant jamais `id`. Statistiques et Revenus affichaient donc 0 pour tout artisan ayant une vraie
 * fiche, et cela depuis le **11/04/2026** (commit 38060a71, écrit pour les comptes de démonstration, où les deux
 * valeurs coïncident). L'audit du 11/11/2026 l'avait constaté sans le corriger (stockage-local-miroir-8) ;
 * Frédéric a demandé la correction le 26/11/2026.
 */
function idStockageLocal(artisan: import('@/lib/types').Artisan | undefined): string {
  return artisan?.id || ''
}

/**
 * Documents que cet écran doit prendre en compte. Une société BTP — gérant comme salarié invité — lit la liste du
 * tableau de bord, seule à porter les documents de la SOCIÉTÉ. Un artisan lit son propre stockage, désormais sous
 * la bonne clé (cf. `idStockageLocal`).
 *
 * La bascule de source reste réservée aux sociétés : règle n° 1, un fichier partagé conditionne son comportement.
 * Brancher la prop côté artisan aussi serait un changement de comportement à part — et il apporterait quelque
 * chose, contrairement à ce qu'une version de ce commentaire a prétendu : à la toute première vue de page, le
 * cache du navigateur peut être vide (navigation privée, poste neuf, cache effacé) et l'hydratation depuis la base
 * arrive après le rendu, sans recalcul puisque `documentsFournis` reste `undefined`. L'écran afficherait alors 0
 * un instant, ou durablement si le stockage est indisponible. À décider séparément.
 */
function documentsDuPerimetre(
  documents: readonly LocalDoc[] | undefined,
  orgRole?: OrgRole,
): readonly LocalDoc[] | undefined {
  return orgRole === 'pro_societe' ? documents : undefined
}

/**
 * Facture émise et non payée, pour TOUS les rôles depuis le 26/11/2026.
 *
 * Le tableau de bord recopie dans le navigateur les factures relues depuis la base avec le statut de la base
 * (lib/document-sync.ts) : « pending » y désigne la facture envoyée (« envoye »), comme dans la liste des factures.
 * La condition `orgRole === 'pro_societe'` n'avait de sens que tant qu'un artisan lisait une clé vide : maintenant
 * qu'il lit le cache hydraté depuis la base, sa facture passe de « envoye » à « pending » au premier rechargement
 * de page, et « Factures en attente » retombait à 0 € pendant que le taux de recouvrement, lui, la comptait. Deux
 * chiffres de la même carte se contredisaient selon qu'on venait d'émettre ou qu'on avait rechargé.
 */
function estFactureEnvoyee(statut: string | null | undefined): boolean {
  return statut === 'envoye' || statut === 'pending'
}

/**
 * Chiffres lus hors de la base : les documents, les dépenses et le nombre de chantiers.
 *
 * Les documents passent par `documentsPourSynthese` : la liste du tableau de bord si elle est arrivée (c'est le cas
 * d'un salarié invité, dont les documents sont ceux de la société et viennent du serveur), le stockage du navigateur
 * sinon. Recalculés à l'arrivée de la liste, puisqu'elle vient d'un appel réseau — l'ancienne lecture, faite une
 * seule fois dans un initialiseur de `useState`, ne l'aurait jamais vue.
 *
 * `avecBrouillons: false` : ces chiffres comptent des devis émis pour un taux de transformation. L'ancienne lecture
 * ne regardait que `fixit_documents_`, qui ne contient que les documents ÉMIS ; inclure les brouillons aurait fait
 * bouger le taux d'un artisan sans que personne l'ait demandé.
 *
 * Les dépenses et les chantiers restent lus dans le stockage : ce lot ne touche que les documents.
 */
function useLocalStats(artisanId: string, documentsFournis?: readonly LocalDoc[]) {
  const [expenses, setExpenses] = useState<LocalExpense[]>([])

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`fixit_expenses_${artisanId}`)
      if (raw) setExpenses(JSON.parse(raw))
    } catch { /* navigation privée */ }
    // Les chantiers ne sont PLUS dans le navigateur : ils vivent en base (table `chantiers_btp`, lue par
    // `/api/btp?table=chantiers`). Jusqu'au 26/11/2026 cet écran lisait `chantiers_<id>` — sans le préfixe
    // `fixit_` — c'est-à-dire une clé que personne n'a jamais écrite ; et `fixit_chantiers_<id>`, la clé
    // préfixée, n'est plus écrite que par `ChantiersBTPSection`, un composant que la page ne monte plus (l'écran
    // Chantiers est `ChantiersBTPV2`, qui passe par la base) et par le seed de démonstration. Lire l'une ou
    // l'autre revenait au même : zéro. Le décompte vient donc du même endroit que l'écran Chantiers lui-même,
    // dans le composant — voir `chantiersActifs`.
  }, [artisanId])

  const docs = useMemo(
    () => documentsPourSynthese<LocalDoc>(documentsFournis, artisanId, false),
    [documentsFournis, artisanId],
  )

  return { docs, expenses }
}

/**
 * Hauteur de la plus haute barre du graphique « CA mensuel », en px : ses 160 px, moins le mois écrit dessous et la
 * valeur écrite au-dessus. Jusqu'au 18/12/2026 la hauteur était en % d'une colonne sans hauteur définie, donc ignorée :
 * toutes les barres faisaient 4 px (minHeight), dans les deux designs.
 */
const HAUTEUR_MAX_BARRE = 120

function StatsV5({ bookings, totalRevenue, services, artisan, locale, orgRole, savedDocuments }: {
  bookings: import('@/lib/types').Booking[]
  totalRevenue: number
  services: import('@/lib/types').Service[]
  artisan: import('@/lib/types').Artisan
  locale: string
  orgRole?: OrgRole
  savedDocuments?: readonly LocalDoc[]
}) {
  const isPt = locale === 'pt'
  const aid = idStockageLocal(artisan)
  const { docs, expenses } = useLocalStats(aid, documentsDuPerimetre(savedDocuments, orgRole))

  // ── Chantiers actifs, lus là où les chantiers vivent : la base ─────────────
  // Même source que l'écran Chantiers (`ChantiersBTPV2`) et que l'accueil : `/api/btp?table=chantiers`, par le
  // cache partagé du hook. Cet écran cherchait `chantiers_<id>` dans le navigateur, une clé que personne n'a
  // jamais écrite ; et `fixit_chantiers_<id>`, la clé préfixée, n'est plus écrite que par un composant que la page
  // ne monte plus et par le seed de démonstration. Le repli affichait donc le nombre de DEVIS SIGNÉS sous
  // l'étiquette « Chantiers actifs ».
  //
  // Actifs = ni terminés ni annulés ; le complément plutôt qu'une liste blanche, pour qu'un statut inconnu compte
  // comme actif au lieu de disparaître. Le repli sur les devis signés ne sert plus qu'en l'absence de tout
  // chantier — le cas d'un artisan, qui n'a pas ce module.
  const idCompte = artisan?.user_id || artisan?.id || ''
  // `autoImport: false` : cet écran LIT. Le hook, par défaut, peut envoyer un POST d'import des anciennes
  // données du navigateur vers la base — une écriture déclenchée par l'ouverture d'un écran de synthèse, et
  // retentée à chaque montage si elle échoue. L'import appartient aux écrans qui gèrent les chantiers.
  const { items: chantiersBase } = useBTPData<{ statut?: string; status?: string }>({
    table: 'chantiers', artisanId: idCompte, userId: idCompte, orgRole, autoImport: false,
  })
  const chantiersActifs = useMemo(
    () => chantiersBase.filter(c => {
      const statut = String(c?.statut ?? c?.status ?? '')
      return statut !== 'Terminé' && statut !== 'Annulé'
    }).length,
    [chantiersBase],
  )

  // Les factures qui comptent dans un chiffre d'affaires : émises (les brouillons sont déjà hors de `docs`) et
  // NON ANNULÉES. Jusqu'au 26/11/2026 le graphe « CA mensuel » et le taux de recouvrement sommaient `factures`
  // sans filtre de statut : une facture annulée entrait donc dans le CA du mois et faisait baisser le
  // recouvrement, alors que le tableau des encaissements, juste à côté, l'écartait déjà. Deux chiffres du même
  // écran se contredisaient — invisible tant qu'un artisan lisait une clé vide.
  // Une facture réglée par des acomptes émis sur elle (« → Acompte ») compte une seule fois : la facture porte le
  // chiffre d'affaires, ses acomptes payés en sont les encaissements (lib/documents/encaissements.ts).
  const devis = docs.filter(d => estDuType(d, 'devis') && !estAnnule(d))
  const { factures, facturesPayees } = chiffresDesFactures(docs, estFactureEnvoyee)
  const signedDevis = devis.filter(d => estDevisSigne(d.status))

  // Chaque chiffre se lit d'abord dans les documents (factures, devis, chantiers), et dans les rendez-vous seulement
  // s'il n'y a aucun document de ce genre. Les deux ne s'additionnent jamais : une intervention facturée compterait deux
  // fois. Jusqu'au 28/12/2026 les rendez-vous passaient d'abord : une seule demande, même en attente, cachait toutes les
  // factures (0 € de chiffre d'affaires), tous les devis et tous les chantiers.
  const avecRendezVous = bookings.length > 0
  const caDesRendezVous = avecRendezVous && factures.length === 0
  const tauxDesRendezVous = avecRendezVous && devis.length === 0
  const rendezVousOuverts = bookings.filter(b => b.status === 'confirmed' || b.status === 'pending').length
  const rendezVousTermines = bookings.filter(b => b.status === 'completed').length

  // « CA facturé » : toutes les factures émises, payées ou non, comme le graphique du mois. Jusqu'au 28/12/2026 il ne
  // comptait que l'argent encaissé, déjà montré par Revenus. La marge brute part du même chiffre.
  const caTotal = caDesRendezVous ? totalRevenue : factures.reduce((s, f) => s + docRevenueHT(f), 0)
  const travauxSansChantier = avecRendezVous ? rendezVousOuverts : signedDevis.length
  // `chantiersBase.length > 0 ?` et non `chantiersActifs ||` : un décompte de ZÉRO est une réponse, pas une absence de
  // réponse. Avec le `||`, une société dont tous les chantiers sont terminés retombait dans le repli et revoyait le nombre
  // de devis signés sous l'étiquette « Chantiers actifs » — le défaut même que ce correctif supprime. Idem au premier
  // rendu, le cache du hook étant froid.
  const activeChantiers = chantiersBase.length > 0 ? chantiersActifs : travauxSansChantier
  const totalOffers = tauxDesRendezVous ? bookings.length : devis.length
  const signedCount = tauxDesRendezVous ? rendezVousTermines : signedDevis.length
  const tauxTransformation = totalOffers > 0 ? Math.round((signedCount / totalOffers) * 100) : 0
  const ventes = signedDevis.length > 0
    ? { nombre: signedDevis.length, montant: signedDevis.reduce((s, d) => s + docRevenueHT(d), 0) }
    : { nombre: rendezVousTermines, montant: totalRevenue }
  const panierMoyen = ventes.nombre > 0 ? Math.round(ventes.montant / ventes.nombre) : 0

  // Monthly revenue for last 6 months
  const now = new Date()
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const months: { label: string; value: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const monthLabel = d.toLocaleDateString(dateLocale, { month: 'short' })
    let rev = 0
    if (caDesRendezVous) {
      // Terminées seulement, comme « CA facturé » : ni les demandes en attente, ni les annulées.
      rev = bookings.filter(b => {
        if (b.status !== 'completed' || !b.booking_date) return false
        const bd = lireDateLocale(b.booking_date)
        return bd.getMonth() === d.getMonth() && bd.getFullYear() === d.getFullYear()
      }).reduce((s, b) => s + recetteHorsTaxe(b, artisan), 0)
    } else {
      rev = factures.filter(f => {
        if (!f.docDate) return false
        const fd = lireDateLocale(f.docDate)
        return fd.getMonth() === d.getMonth() && fd.getFullYear() === d.getFullYear()
      }).reduce((s, f) => s + docRevenueHT(f), 0)
    }
    months.push({ label: monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1), value: rev })
  }
  const maxMonthly = Math.max(...months.map(m => m.value), 1)

  // Pie chart data — from devis by client/project
  const pieColors = ['#FFC107', '#FF9800', '#4CAF50', '#2196F3', '#9C27B0', '#E91E63']
  const pieData: { label: string; value: number }[] = []
  if (avecRendezVous && signedDevis.length === 0 && services.length > 0) {
    services.filter(s => s.active).slice(0, 6).forEach(s => {
      const sRev = bookings.filter(b => b.status === 'completed' && b.services?.name === s.name).reduce((sum, b) => sum + recetteHorsTaxe(b, artisan), 0)
      pieData.push({ label: s.name, value: sRev })
    })
  } else {
    signedDevis.slice(0, 6).forEach(d => {
      pieData.push({ label: d.docTitle?.replace(/^.*?—\s*/, '') || (isPt ? 'Obra' : 'Chantier'), value: docRevenueHT(d) })
    })
  }
  const pieTotal = pieData.reduce((s, p) => s + p.value, 0)

  // Total dépenses
  const totalExpenses = expenses.reduce((s, e) => s + parseFloat(String(e.amount || 0)), 0)

  // Build conic-gradient from real data
  let gradientCss = ''
  let cumPct = 0
  pieData.forEach((p, i) => {
    const pct = Math.round((p.value / pieTotal) * 100)
    const start = cumPct
    cumPct += pct
    gradientCss += `${pieColors[i % pieColors.length]} ${start}% ${cumPct}%${i < pieData.length - 1 ? ',' : ''}`
  })
  if (pieTotal === 0) gradientCss = 'var(--tv-border, #e0e0e0) 0% 100%'

  return (
    <div className="v5-fade">
      <div className="v5-pg-t"><h1>{isPt ? 'Estatísticas' : 'Statistiques'}</h1><p>{isPt ? 'Análise da atividade de construção' : 'Analyse de l\'activité BTP'}</p></div>

      {/* 4 KPIs */}
      <div className="v5-kpi-g">
        <div className="v5-kpi hl">
          <div className="v5-kpi-l">{isPt ? 'Faturação total' : 'CA facturé'}</div>
          <div className="v5-kpi-v">{formatPrice(caTotal, locale)}</div>
          <div className="v5-kpi-s">{facturesPayees.length + factures.filter(f => estFactureEnvoyee(f.status)).length} {isPt ? 'faturas emitidas' : 'factures émises'}</div>
        </div>
        <div className="v5-kpi">
          <div className="v5-kpi-l">{isPt ? 'Obras ativas' : 'Chantiers actifs'}</div>
          <div className="v5-kpi-v">{activeChantiers}</div>
          <div className="v5-kpi-s">{devis.length} {isPt ? 'orçamentos no total' : 'devis au total'}</div>
        </div>
        <div className="v5-kpi">
          <div className="v5-kpi-l">{isPt ? 'Taxa de conversão' : 'Taux transformation'}</div>
          <div className="v5-kpi-v">{tauxTransformation}%</div>
          <div className="v5-kpi-s">{signedCount}/{totalOffers} {isPt ? 'orçamentos assinados' : 'devis signés'}</div>
        </div>
        <div className="v5-kpi">
          <div className="v5-kpi-l">{isPt ? 'Valor médio' : 'Panier moyen'}</div>
          <div className="v5-kpi-v">{formatPrice(panierMoyen, locale)}</div>
          <div className="v5-kpi-s">{isPt ? 'por obra assinada' : 'par chantier signé'}</div>
        </div>
      </div>

      {/* Charts */}
      <div className="v5-sg2">
        {/* Bar chart — CA mensuel 6 mois */}
        <div className="v5-card">
          <div className="v5-st">{isPt ? 'Faturação mensal (últimos 6 meses)' : 'CA mensuel — 6 derniers mois'}</div>
          <div className="ch-bar-c" style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 160, padding: '0 8px' }}>
            {months.map((m, i) => {
              const pct = maxMonthly > 0 ? Math.round((m.value / maxMonthly) * 100) : 0
              return (
                <div key={i} className="ch-bar-i" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div className="ch-bar" style={{
                    height: Math.max(pct, 5) * HAUTEUR_MAX_BARRE / 100,
                    width: '100%',
                    maxWidth: 40,
                    background: 'var(--v5-primary-yellow)',
                    borderRadius: '3px 3px 0 0',
                    position: 'relative',
                    minHeight: 4,
                  }}>
                    <span className="ch-bar-v" style={{ position: 'absolute', top: -18, left: '50%', transform: 'translateX(-50%)', fontSize: 10, fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {m.value >= 1000 ? `${Math.round(m.value / 1000)}k` : m.value > 0 ? `${m.value}` : ''}
                    </span>
                  </div>
                  <div className="ch-bar-lb" style={{ fontSize: 10, color: '#999', marginTop: 4 }}>{m.label}</div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Pie chart — Répartition CA par chantier */}
        <div className="v5-card">
          <div className="v5-st">{isPt ? 'Distribuição da faturação por obra' : 'Répartition CA par chantier'}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', padding: '1rem 0' }}>
            <div style={{
              width: 100, height: 100, borderRadius: '50%',
              background: `conic-gradient(${gradientCss})`,
              flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <div style={{ width: 50, height: 50, borderRadius: '50%', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600 }}>
                {formatPrice(pieTotal, locale).replace(/\s/g, '')}
              </div>
            </div>
            <div className="stats-legende" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
              {pieData.map((p, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 2, background: pieColors[i % pieColors.length], flexShrink: 0 }} />
                  <span style={{ color: 'var(--tv-text-mid, #666)' }}>{p.label} — {formatPrice(p.value, locale)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Dépenses + marges */}
      {totalExpenses > 0 && (
        <div className="v5-card" style={{ marginTop: 16 }}>
          <div className="v5-st">{isPt ? 'Síntese financeira' : 'Synthèse financière'}</div>
          <div style={{ display: 'flex', gap: 16, padding: '12px 0', flexWrap: 'wrap' }}>
            <div className="tuile-chiffre" style={{ flex: 1, minWidth: 140, padding: '12px 16px', background: 'var(--tv-green-light, #f0fdf4)', borderRadius: 8 }}>
              <div style={{ fontSize: 11, color: '#666' }}>{isPt ? 'Faturação total' : 'CA facturé'}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--tv-green, #2E7D32)' }}>{formatPrice(caTotal, locale)}</div>
            </div>
            <div className="tuile-chiffre" style={{ flex: 1, minWidth: 140, padding: '12px 16px', background: 'var(--tv-warn-bg, #fff7ed)', borderRadius: 8 }}>
              <div style={{ fontSize: 11, color: '#666' }}>{isPt ? 'Despesas' : 'Dépenses'}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--tv-warn-ink, #E65100)' }}>{formatPrice(totalExpenses, locale)}</div>
            </div>
            <div className="tuile-chiffre" style={{ flex: 1, minWidth: 140, padding: '12px 16px', background: caTotal - totalExpenses > 0 ? 'var(--tv-green-light, #f0fdf4)' : 'var(--tv-red-bg, #fef2f2)', borderRadius: 8 }}>
              <div style={{ fontSize: 11, color: '#666' }}>{isPt ? 'Margem bruta' : 'Marge brute'}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: caTotal - totalExpenses > 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                {formatPrice(caTotal - totalExpenses, locale)} ({caTotal > 0 ? Math.round(((caTotal - totalExpenses) / caTotal) * 100) : 0}%)
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════
   V5 sub-component — Revenus for pro_societe
   ═══════════════════════════════════════════════════════ */
function RevenusV5({ bookings, completedBookings, pendingBookings, totalRevenue, locale, t, artisan, orgRole, savedDocuments }: {
  bookings: import('@/lib/types').Booking[]
  completedBookings: import('@/lib/types').Booking[]
  pendingBookings: import('@/lib/types').Booking[]
  totalRevenue: number
  locale: string
  t: (k: string) => string
  artisan: import('@/lib/types').Artisan
  orgRole?: OrgRole
  savedDocuments?: readonly LocalDoc[]
}) {
  const aid = idStockageLocal(artisan)
  const { docs } = useLocalStats(aid, documentsDuPerimetre(savedDocuments, orgRole))

  // Mêmes règles que dans StatsV5 : une facture annulée n'est pas un chiffre d'affaires, et « pending » est
  // l'écriture en base de « envoye ». Et la même règle pour une facture réglée par des acomptes émis sur elle :
  // facturée une fois, encaissée par ses acomptes payés puis pour son reste, en attente pour son reste seulement.
  const { factures, encaissements, enAttente } = chiffresDesFactures(docs, estFactureEnvoyee)
  // Les factures d'abord ; les rendez-vous seulement s'il n'y a aucune facture, comme dans StatsV5.
  const parRendezVous = factures.length === 0 && (completedBookings.length > 0 || pendingBookings.length > 0)

  const pendingAmount = parRendezVous
    ? pendingBookings.reduce((s, b) => s + recetteHorsTaxe(b, artisan), 0)
    : totalHT(enAttente)
  const nombreEnAttente = parRendezVous ? pendingBookings.length : enAttente.length

  const now = new Date()
  const currentMonth = now.getMonth()
  const currentYear = now.getFullYear()

  // « CA <année> » : l'année en cours seulement. Le recouvrement, plus bas, porte sur tout l'historique.
  const deLAnnee = (date?: string | null) => !!date && lireDateLocale(date).getFullYear() === currentYear
  const caYear = parRendezVous
    ? completedBookings.filter(b => deLAnnee(b.booking_date)).reduce((s, b) => s + recetteHorsTaxe(b, artisan), 0)
    : totalHT(encaissements.filter(({ document: f }) => deLAnnee(f.docDate)))

  let monthlyEncaissements = 0
  let monthlyCount = 0
  if (parRendezVous) {
    const monthlyBk = completedBookings.filter(b => {
      if (!b.booking_date) return false
      const bd = lireDateLocale(b.booking_date)
      return bd.getMonth() === currentMonth && bd.getFullYear() === currentYear
    })
    monthlyEncaissements = monthlyBk.reduce((s, b) => s + recetteHorsTaxe(b, artisan), 0)
    monthlyCount = monthlyBk.length
  } else {
    const monthlyFac = encaissements.filter(({ document: f }) => {
      if (!f.docDate) return false
      const fd = lireDateLocale(f.docDate)
      return fd.getMonth() === currentMonth && fd.getFullYear() === currentYear
    })
    monthlyEncaissements = totalHT(monthlyFac)
    monthlyCount = monthlyFac.length
  }

  const totalBilled = parRendezVous
    ? bookings.filter(b => b.status !== 'cancelled').reduce((s, b) => s + recetteHorsTaxe(b, artisan), 0)
    : factures.reduce((s, f) => s + docRevenueHT(f), 0)
  const totalPaid = parRendezVous ? totalRevenue : totalHT(encaissements)
  const recouvrementPct = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 100

  // Recent encaissements — from factures, or bookings when there is none
  type EncRow = { date: string; client: string; chantier: string; amount: number }
  const recentRows: EncRow[] = []
  if (parRendezVous) {
    completedBookings.filter(b => b.price_ttc && b.price_ttc > 0)
      .sort((a, b) => new Date(b.booking_date || '').getTime() - new Date(a.booking_date || '').getTime())
      .slice(0, 10)
      .forEach(b => recentRows.push({ date: b.booking_date || '', client: b.client_name || b.client_email || (locale === 'pt' ? 'Cliente' : 'Client'), chantier: b.services?.name || (locale === 'pt' ? 'Serviço' : 'Service'), amount: recetteHorsTaxe(b, artisan) }))
  } else {
    // Une facture n'est un encaissement qu'une fois PAYÉE, comme une réservation terminée ci-dessus : émise non
    // payée ou annulée, elle n'y figure pas.
    //
    // La condition de rôle a disparu le 26/11/2026, avec la correction de la clé de stockage. Côté artisan ce
    // tableau était VIDE — il lisait une clé que rien n'écrit — et le réveiller tel quel y aurait affiché toutes
    // ses factures, l'annulée et l'émise non payée comprises, en vert et précédées d'un « + », comme de l'argent
    // encaissé. Il n'y avait donc aucun comportement à préserver, seulement un affichage faux à ne pas créer.
    //
    // Une facture réglée par des acomptes émis sur elle : chaque acompte payé est une ligne, et la facture n'en est
    // une que pour son reste (aucune si ses acomptes la couvrent).
    const encaissees = [...encaissements]
    encaissees.sort((a, b) => new Date(b.document.docDate || '').getTime() - new Date(a.document.docDate || '').getTime())
      .slice(0, 10)
      .forEach(({ document: f, montantHT }) => recentRows.push({ date: f.docDate || '', client: f.clientName || (locale === 'pt' ? 'Cliente' : 'Client'), chantier: f.docTitle || (locale === 'pt' ? 'Fatura' : 'Facture'), amount: montantHT }))
  }

  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'

  return (
    <div className="v5-fade">
      <div className="v5-pg-t"><h1>{t('proDash.stats.revenusTitle')}</h1><p>{t('proDash.stats.revenusSubtitle')}</p></div>

      {/* 4 KPIs */}
      <div className="v5-kpi-g">
        <div className="v5-kpi hl">
          <div className="v5-kpi-l">{t('proDash.stats.ca')} {currentYear}</div>
          <div className="v5-kpi-v">{formatPrice(caYear, locale)}</div>
          <div className="v5-kpi-s">{t('proDash.stats.cumule')}</div>
        </div>
        <div className="v5-kpi">
          <div className="v5-kpi-l">{t('proDash.stats.encaissementsMois')} {now.toLocaleDateString(dateLocale, { month: 'long' })}</div>
          <div className="v5-kpi-v">{formatPrice(monthlyEncaissements, locale)}</div>
          <div className="v5-kpi-s">{monthlyCount} {monthlyCount > 1 ? t('proDash.stats.operations') : t('proDash.stats.operation')}</div>
        </div>
        <div className="v5-kpi">
          <div className="v5-kpi-l">{t('proDash.stats.facturesEnAttente')}</div>
          <div className="v5-kpi-v">{formatPrice(pendingAmount, locale)}</div>
          <div className="v5-kpi-s">{nombreEnAttente} {nombreEnAttente > 1 ? t('proDash.stats.factures') : t('proDash.stats.facture')}</div>
        </div>
        <div className="v5-kpi">
          <div className="v5-kpi-l">{t('proDash.stats.recouvrement')}</div>
          <div className="v5-kpi-v">{recouvrementPct}%</div>
          <div className="v5-kpi-s">{recouvrementPct >= 80 ? t('proDash.stats.bon') : recouvrementPct >= 60 ? t('proDash.stats.moyen') : t('proDash.stats.faible')}</div>
        </div>
      </div>

      {/* Encaissements récents table */}
      <div className="v5-card">
        <div className="v5-st">{t('proDash.stats.encaissementsRecents')}</div>
        <table className="v5-dt">
          <thead>
            <tr>
              <th>{t('proDash.stats.date')}</th>
              <th>{t('proDash.stats.client')}</th>
              <th>{t('proDash.stats.chantier')}</th>
              <th>{t('proDash.stats.montant')}</th>
            </tr>
          </thead>
          <tbody>
            {recentRows.length > 0 ? recentRows.map((r, i) => (
              <tr key={`v5-enc-${i}`}>
                <td>{r.date ? lireDateLocale(r.date).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' }) : '-'}</td>
                <td>{r.client}</td>
                <td>{r.chantier}</td>
                <td style={{ fontWeight: 600, color: 'var(--tv-green, #2E7D32)' }}>+{formatPrice(r.amount, locale)}</td>
              </tr>
            )) : (
              <tr>
                <td className="etat-vide etat-vide-t" colSpan={4} style={{ textAlign: 'center', padding: '2rem', color: '#999' }}>
                  {t('proDash.home.aucuneActivite')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
