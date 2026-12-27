'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import ServiceEtapesEditor from '@/components/dashboard/ServiceEtapesEditor'
import { useThemeVars } from './useThemeVars'
import type { Artisan, Service } from '@/lib/types'
import { parseServiceScope, type ServiceScope } from '@/lib/service-utils'
import { mentionTaxe, notePrixSaisi, tauxTvaCatalogue } from '@/lib/prix-client'

type OrgRole = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

type MotifForm = {
  name: string; description: string; duration_minutes: number | ''; price_min: number | ''; price_max: number | ''; pricing_unit: string; validation_auto: boolean; delai_minimum_heures: number; scope: ServiceScope; cost_ht: number | ''; margin_pct: number | ''
}

interface MotifsSectionProps {
  services: Service[]
  showMotifModal: boolean
  setShowMotifModal: (v: boolean) => void
  editingMotif: Service | null
  motifForm: MotifForm
  setMotifForm: (v: MotifForm) => void
  savingMotif: boolean
  openNewMotif: (scope?: ServiceScope) => void
  openEditMotif: (service: Service) => void
  saveMotif: () => void | Promise<Service | null>
  toggleMotifActive: (serviceId: string, currentActive: boolean) => void | Promise<void>
  deleteMotif: (serviceId: string) => void | Promise<void>
  getPriceRangeLabel: (service: Service) => string
  getPricingUnit: (service: Service) => string
  getCleanDescription: (service: Service) => string
  orgRole?: OrgRole
  /** Fiche du professionnel : son régime de TVA (artisan). */
  artisan?: Artisan | null
}

/** Titre à émoji de tête (« ✏️ Modifier la prestation ») : l'émoji à part, masqué par le nouveau design (emoji-retro) et
 *  à sa place en Rétro (emoji-titre). Le texte affiché ne change pas ; un titre sans émoji de tête reste tel quel. */
function titreEmojiAPart(titre: string) {
  const fin = (titre.codePointAt(0) ?? 0) >= 0x2190 ? Math.max(titre.indexOf(' '), 0) : 0
  return <>{fin > 0 && <span className="emoji-retro emoji-titre">{titre.slice(0, fin)}</span>}{titre.slice(fin)}</>
}

export default function MotifsSection({
  services, showMotifModal, setShowMotifModal, editingMotif, motifForm, setMotifForm,
  savingMotif, openNewMotif, openEditMotif, saveMotif, toggleMotifActive, deleteMotif,
  getPriceRangeLabel, getPricingUnit, getCleanDescription, orgRole, artisan,
}: MotifsSectionProps) {
  const { t } = useTranslation()
  const locale = useLocale()
  const isPt = locale === 'pt'
  const [localEtapes, setLocalEtapes] = useState<string[]>([])
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [savingWithEtapes, setSavingWithEtapes] = useState(false)
  const isArtisan = orgRole === 'artisan'
  const isBtpSociete = orgRole === 'pro_societe'
  const isV5 = isBtpSociete || isArtisan
  const tv = useThemeVars(isV5)

  // ─── TVA de l'artisan : celle de sa fiche, comme sur sa fiche publique (lib/prix-client.ts) ───
  // Société : prix saisis hors taxe. Sans TVA (franchise, art. 293 B du CGI / art. 53.º CIVA) : prix final. Le bouton
  // des matériaux peut la changer (cas AE qui dépasse le seuil).
  const [tvaForcee, setTvaForcee] = useState<boolean | null>(null)
  const tvaApplicable = tvaForcee ?? (!isArtisan || tauxTvaCatalogue(artisan) > 0)
  const mentionHt = isArtisan ? mentionTaxe(artisan, 'ht', locale) : ''

  // Libellés côté artisan : "Prestations" (FR) / "Serviços" (PT, nom du menu fixé le 17/11/2026)
  const L = {
    // Emoji du titre à part : masqué dans le nouveau design (emoji-retro), gardé en Rétro.
    titleEmoji: isBtpSociete ? '🏗️' : isArtisan ? '🛠️' : '🔧',
    title: isBtpSociete
      ? 'Lots & Prestations BTP'
      : isArtisan
        ? (isPt ? 'Serviços' : 'Prestations')
        : t('proDash.motifs.title'),
    subtitle: isBtpSociete
      ? 'Définissez vos lots de travaux, postes de devis et prix unitaires'
      : isArtisan
        ? (isPt ? 'Configure os seus serviços, preços e durações' : 'Configurez vos prestations, prix et durées')
        : t('proDash.motifs.subtitle'),
    newBtn: isBtpSociete
      ? '+ Nouveau lot'
      : isArtisan
        ? (isPt ? '+ Novo serviço' : '+ Nouvelle prestation')
        : t('proDash.motifs.nouveauMotif'),
    tip: isBtpSociete
      ? { title: '💡 Conseil BTP', body: 'Créez un lot par type de prestation (Maçonnerie, Charpente, Électricité…) avec prix unitaire ou forfait. Ces lots alimenteront vos devis et situations de travaux.' }
      : isArtisan
        ? (isPt
            ? { title: '💡 Dica', body: 'Crie um serviço por tipo de trabalho (canalização, eletricidade, pintura…) com preço e duração. Estes serviços alimentarão as reservas dos seus clientes.' }
            : { title: '💡 Astuce', body: 'Créez une prestation par type de service (plomberie, électricité, peinture…) avec un prix et une durée. Ces prestations alimenteront les réservations de vos clients.' })
        : { title: `💡 ${t('proDash.motifs.astuce')}`, body: t('proDash.motifs.astuceTexte') },
    emptyTitle: isBtpSociete
      ? 'Aucun lot défini'
      : isArtisan
        ? (isPt ? 'Nenhum serviço configurado' : 'Aucune prestation configurée')
        : t('proDash.motifs.aucunMotif'),
    emptyBody: isBtpSociete
      ? 'Créez vos premiers lots de travaux pour les intégrer dans vos devis BTP'
      : isArtisan
        ? (isPt ? 'Crie o seu primeiro serviço para que os seus clientes possam reservar' : 'Créez votre première prestation pour que vos clients puissent réserver')
        : t('proDash.motifs.aucunMotifDesc'),
    createBtn: isBtpSociete
      ? '+ Créer un lot'
      : isArtisan
        ? (isPt ? '+ Criar um serviço' : '+ Créer une prestation')
        : t('proDash.motifs.creerMotif'),
    modalEdit: isBtpSociete
      ? 'Modifier le lot'
      : isArtisan
        ? (isPt ? 'Editar o serviço' : 'Modifier la prestation')
        : t('proDash.motifs.modifierMotif'),
    modalNew: isBtpSociete
      ? '🏗️ Nouveau lot BTP'
      : isArtisan
        ? (isPt ? '🛠️ Novo serviço' : '🛠️ Nouvelle prestation')
        : `🔧 ${t('proDash.motifs.nouveauMotifTitle')}`,
    namePlaceholder: isBtpSociete
      ? 'Ex: Maçonnerie, Charpente bois, Électricité CFO…'
      : isArtisan
        ? (isPt ? 'Ex.: Reparação de torneira, Pintura, Limpeza…' : 'Ex: Dépannage plomberie, Peinture, Nettoyage…')
        : t('proDash.motifs.nomMotifPlaceholder'),
    rowIcon: isBtpSociete ? '🏗️' : isArtisan ? '🛠️' : '🌿',
    emptyIcon: isBtpSociete ? '🏗️' : isArtisan ? '🛠️' : '🔧',
  }

  // Toggle Main d'œuvre / Matériaux (artisan uniquement — BTP pro a son propre composant)
  const [activeScope, setActiveScope] = useState<ServiceScope>('mo')
  const filteredServices = useMemo(() => {
    if (!isArtisan) return services
    return services.filter((s) => parseServiceScope(s) === activeScope)
  }, [services, isArtisan, activeScope])

  const L2 = {
    moBtn: isPt ? '🛠️ Mão de obra' : "🛠️ Main d'œuvre",
    matBtn: isPt ? '🧱 Materiais' : '🧱 Matériaux',
    fraisBtn: isPt ? '💰 Despesas diversas' : '💰 Frais divers',
    emptyMat: isPt ? 'Nenhum material referenciado' : 'Aucun matériau référencé',
    emptyMatBody: isPt ? 'Adicione os seus materiais, ferramentas ou consumíveis para referência interna.' : 'Ajoutez vos matériaux, outils ou consommables pour votre usage interne.',
    createMatBtn: isPt ? '+ Adicionar um material' : '+ Ajouter un matériau',
    newMatBtn: isPt ? '+ Novo material' : '+ Nouveau matériau',
    emptyFrais: isPt ? 'Nenhuma despesa registada' : 'Aucun frais référencé',
    emptyFraisBody: isPt ? 'Adicione as suas despesas diversas (deslocações, consumíveis…) para uso interno.' : 'Ajoutez vos frais divers (déplacements, consommables…) pour votre usage interne.',
    createFraisBtn: isPt ? '+ Adicionar uma despesa' : '+ Ajouter un frais',
    newFraisBtn: isPt ? '+ Nova despesa' : '+ Nouveau frais',
  }
  // Prix et unité viennent de lib/service-utils (libellés partagés, en français : « 50 – 100€/m² », « forfait ») :
  // en portugais, seul l'affichage est adapté (« 50 a 100 €/m² », « valor global »), rien n'est enregistré.
  const prixAffiche = (service: Service) => {
    const libelle = getPriceRangeLabel(service)
    if (!libelle.includes('€')) return libelle
    return (isPt ? libelle.replace(' – ', ' a ').replace(/(\d)€/g, '$1 €').replace(/€\/lot$/, '€/lote') : libelle) + mentionHt
  }
  const uniteAffichee = (service: Service) => {
    const unite = getPricingUnit(service)
    if (!isPt) return unite
    return unite === 'forfait' ? 'valor global' : unite === '/lot' ? '/lote' : unite
  }
  const effectiveNewBtn = isArtisan && activeScope === 'mat' ? L2.newMatBtn : isArtisan && activeScope === 'frais' ? L2.newFraisBtn : L.newBtn
  const effectiveEmptyTitle = isArtisan && activeScope === 'mat' ? L2.emptyMat : isArtisan && activeScope === 'frais' ? L2.emptyFrais : L.emptyTitle
  const effectiveEmptyBody = isArtisan && activeScope === 'mat' ? L2.emptyMatBody : isArtisan && activeScope === 'frais' ? L2.emptyFraisBody : L.emptyBody
  const effectiveCreateBtn = isArtisan && activeScope === 'mat' ? L2.createMatBtn : isArtisan && activeScope === 'frais' ? L2.createFraisBtn : L.createBtn

  return (
    <div className={isV5 ? 'v5-fade' : ''}>
      {/* Page header */}
      <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'} style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className={isV5 ? '' : 'v22-page-title'}><span className="emoji-retro emoji-titre">{L.titleEmoji}</span> {L.title}</h1>
          <p className={isV5 ? '' : 'v22-page-sub'}>{L.subtitle}</p>
        </div>
        <button onClick={() => { setLocalEtapes([]); openNewMotif(isArtisan ? activeScope : undefined) }} className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}>
          {effectiveNewBtn}
        </button>
      </div>

      {/* Info box - amber alert */}
      <div className={isV5 ? 'v5-al v5-al-amber' : 'v22-alert v22-alert-amber'} style={{ marginBottom: 16, cursor: 'default' }}>
        <span style={{ fontSize: 12 }}>
          <strong>{L.tip.title}</strong> {L.tip.body}
        </span>
      </div>

      {/* Toggle Main d'œuvre / Matériaux / Frais divers — artisan uniquement */}
      {isArtisan && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
          <div className="seg-portee" style={{ display: 'inline-flex', gap: 4, padding: 4, background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 8 }}>
            {(['mo', 'mat', 'frais'] as ServiceScope[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={activeScope === s}
                onClick={() => setActiveScope(s)}
                style={{
                  padding: '6px 12px', fontWeight: 600, fontSize: 12, border: 'none',
                  background: activeScope === s ? tv.primary : 'transparent',
                  color: activeScope === s ? '#fff' : '#555',
                  cursor: 'pointer', borderRadius: 6,
                }}
              >
                {s === 'mo' ? L2.moBtn : s === 'mat' ? L2.matBtn : L2.fraisBtn}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Table */}
      <div className={isV5 ? 'v5-card' : 'v22-card'}>
        <table className={isV5 ? 'v5-dt' : ''}>
          <thead>
            <tr>
              <th>{t('proDash.motifs.colMotif')}</th>
              <th>{t('proDash.motifs.colDuree')}</th>
              <th>{t('proDash.motifs.colFourchette')}</th>
              <th>{t('proDash.motifs.colUnite')}</th>
              <th>{t('proDash.motifs.colValidation')}</th>
              <th>{t('proDash.motifs.colStatut')}</th>
              <th>{t('proDash.motifs.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredServices.map((service) => (
              <tr key={service.id}>
                <td>
                  <div style={{ fontWeight: 500 }}>{isArtisan && parseServiceScope(service) === 'mat' ? '🧱' : isArtisan && parseServiceScope(service) === 'frais' ? '💰' : L.rowIcon} {service.name}</div>
                  {getCleanDescription(service) && (
                    <div className="v22-ref" style={{ marginTop: 2 }}>{getCleanDescription(service)}</div>
                  )}
                </td>
                <td className="v22-ref">
                  {service.duration_minutes
                    ? `${Math.floor(service.duration_minutes / 60)}h${service.duration_minutes % 60 > 0 ? String(service.duration_minutes % 60).padStart(2, '0') : '00'}`
                    : '—'}
                </td>
                <td className="v22-amount" style={{ color: tv.primary, textAlign: 'left' }}>{prixAffiche(service)}</td>
                <td>
                  <span className={isV5 ? 'v5-badge v5-badge-gray' : 'v22-tag v22-tag-gray'}>{uniteAffichee(service)}</span>
                </td>
                <td>
                  <span className={isV5
                    ? `v5-badge ${service.validation_auto ? 'v5-badge-green' : 'v5-badge-gray'}`
                    : `v22-tag ${service.validation_auto ? 'v22-tag-green' : 'v22-tag-gray'}`}>
                    {service.validation_auto ? `⚡ ${t('proDash.motifs.auto')}` : `👤 ${t('proDash.motifs.manuel')}`}
                  </span>
                </td>
                <td>
                  <button onClick={async () => {
                    setTogglingId(service.id)
                    try { await toggleMotifActive(service.id, service.active ?? false) } finally { setTogglingId(null) }
                  }}
                    disabled={togglingId === service.id}
                    className={isV5
                      ? `v5-badge ${service.active ? 'v5-badge-green' : 'v5-badge-gray'}`
                      : `v22-tag ${service.active ? 'v22-tag-green' : 'v22-tag-gray'}`}
                    style={{ cursor: togglingId === service.id ? 'not-allowed' : 'pointer', opacity: togglingId === service.id ? 0.5 : 1 }}>
                    {togglingId === service.id ? (isPt ? 'A carregar...' : 'Chargement...') : service.active ? `✅ ${t('proDash.motifs.actif')}` : `⏸ ${t('proDash.motifs.inactif')}`}
                  </button>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => openEditMotif(service)} className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}>
                      {'✏️'} {t('proDash.motifs.modifier')}
                    </button>
                    <button onClick={async () => {
                      setDeletingId(service.id)
                      try { await deleteMotif(service.id) } finally { setDeletingId(null) }
                    }}
                      disabled={deletingId === service.id}
                      className={isV5 ? 'v5-btn v5-btn-sm v5-btn-d' : 'v22-btn v22-btn-sm'}
                      style={{ color: isV5 ? undefined : tv.red, opacity: deletingId === service.id ? 0.5 : 1, cursor: deletingId === service.id ? 'not-allowed' : 'pointer' }}>
                      {deletingId === service.id ? '...' : '🗑️'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filteredServices.length === 0 && (
              <tr>
                <td colSpan={7} className="etat-vide" style={{ textAlign: 'center', padding: '40px 14px' }}>
                  <div className="etat-vide-ic" style={{ fontSize: 28, marginBottom: 8 }}>{isArtisan && activeScope === 'mat' ? '🧱' : L.emptyIcon}</div>
                  <div className="etat-vide-t" style={{ fontWeight: 600, marginBottom: 4 }}>{effectiveEmptyTitle}</div>
                  <div className="v22-ref" style={{ marginBottom: 12 }}>{effectiveEmptyBody}</div>
                  <button onClick={() => { setLocalEtapes([]); openNewMotif(isArtisan ? activeScope : undefined) }} className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}>
                    {effectiveCreateBtn}
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Motif */}
      {showMotifModal && (
        <div className={isV5 ? 'v5-modal-ov show' : 'v22-modal-overlay'} onClick={() => setShowMotifModal(false)}>
          <div className={isV5 ? 'v5-modal' : 'v22-modal'} style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className={isV5 ? 'v5-modal-h' : 'v22-modal-head'}>
              <span className={isV5 ? 'v5-modal-t fen-rapide-titre' : ''} style={{ fontWeight: 600, fontSize: 14 }}>
                {titreEmojiAPart(editingMotif
                  ? `✏️ ${
                      isArtisan && motifForm.scope === 'mat'
                        ? (isPt ? 'Editar o material' : 'Modifier le matériau')
                        : isArtisan && motifForm.scope === 'frais'
                          ? (isPt ? 'Editar a despesa' : 'Modifier le frais')
                          : L.modalEdit
                    }`
                  : (
                      isArtisan && motifForm.scope === 'mat'
                        ? (isPt ? '🧱 Novo material' : '🧱 Nouveau matériau')
                        : isArtisan && motifForm.scope === 'frais'
                          ? (isPt ? '💰 Nova despesa' : '💰 Nouveau frais')
                          : L.modalNew
                    ))}
              </span>
              <button onClick={() => setShowMotifModal(false)} className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}>✕</button>
            </div>
            <div className="v22-modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Name */}
                <div className={isV5 ? 'v5-fg' : ''}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>
                    {motifForm.scope === 'mat'
                      ? (isPt ? 'Nome do material' : 'Nom du matériau')
                      : motifForm.scope === 'frais'
                        ? (isPt ? 'Nome da despesa' : 'Nom du frais')
                        : t('proDash.motifs.nomMotif')} *
                  </label>
                  <input type="text" value={motifForm.name} onChange={(e) => setMotifForm({...motifForm, name: e.target.value})}
                    placeholder={motifForm.scope === 'mat'
                      ? (isPt ? 'Ex.: Azulejo 60x60, Tinta acrílica, Saco de cimento…' : 'Ex: Carrelage 60x60, Peinture acrylique, Sac de ciment…')
                      : motifForm.scope === 'frais'
                        ? (isPt ? 'Ex.: Deslocação, Estacionamento, Consumíveis…' : 'Ex: Déplacement, Stationnement, Consommables…')
                        : L.namePlaceholder}
                    className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                </div>

                {/* Description */}
                <div className={isV5 ? 'v5-fg' : ''}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.motifs.description')}</label>
                  <textarea value={motifForm.description} onChange={(e) => setMotifForm({...motifForm, description: e.target.value})}
                    rows={2} placeholder={motifForm.scope === 'mat'
                      ? (isPt ? 'Descrição detalhada do material…' : 'Description détaillée du matériau…')
                      : motifForm.scope === 'frais'
                        ? (isPt ? 'Descrição detalhada da despesa…' : 'Description détaillée du frais…')
                        : t('proDash.motifs.descriptionPlaceholder')}
                    className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ resize: 'none' }} />
                </div>

                {/* Étapes — uniquement pour Main d'œuvre (matériaux et frais ne sont pas des process à étapes) */}
                {motifForm.scope === 'mo' && (
                  <div className="encadre-doux" style={{
                    marginTop: 8, padding: '6px 10px',
                    background: 'var(--tv-bg, #f3f4f6)', border: '1px solid #e5e7eb',
                    borderRadius: 6,
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span className="libelle-champ" style={{ fontSize: 11, fontWeight: 600, color: 'var(--tv-text-mid, #888)', letterSpacing: 0.3 }}>{isPt ? 'ETAPAS' : 'ÉTAPES'}</span>
                      {editingMotif?.id ? null : (
                        <button onClick={() => setLocalEtapes(prev => [...prev, ''])} className="motifs-etape-txt"
                          style={{ fontSize: 10, color: 'var(--tv-info, #3B82F6)', background: 'none', border: 'none', cursor: 'pointer' }}>{isPt ? '+ Adicionar' : '+ Ajouter'}</button>
                      )}
                    </div>
                    {editingMotif?.id ? (
                      <ServiceEtapesEditor serviceId={editingMotif.id} />
                    ) : (
                      <>
                        {localEtapes.length === 0 && (
                          <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #aaa)', fontStyle: 'italic' }}>{isPt ? 'Nenhuma etapa. Clique em + Adicionar.' : 'Aucune étape. Cliquez + Ajouter.'}</div>
                        )}
                        {localEtapes.map((et, i) => (
                          <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center', lineHeight: 1.6 }}>
                            <span className="motifs-etape-txt" style={{ color: 'var(--tv-text-mid, #999)', fontSize: 11, minWidth: 16 }}>{i + 1}.</span>
                            <input className="dn-champ-souligne" type="text" value={et} placeholder={isPt ? 'Ex.: Diagnóstico visual' : 'Ex: Diagnostic visuel'}
                              onChange={(e) => setLocalEtapes(prev => prev.map((x, j) => j === i ? e.target.value : x))}
                              style={{ flex: 1, fontSize: 12, color: '#555', background: 'transparent', border: 'none', borderBottom: '1px solid #e5e7eb', outline: 'none', padding: '2px 0' }}
                            />
                            <button onClick={() => setLocalEtapes(prev => prev.filter((_, j) => j !== i))} className="motifs-etape-txt"
                              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 10, color: 'var(--tv-text-mid, #ccc)' }}>✕</button>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {/* Pricing unit */}
                <div className={isV5 ? 'v5-fg' : ''}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ marginBottom: 8 }}>{t('proDash.motifs.uniteTarification')} *</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    {[
                      { value: 'forfait', label: `💰 ${t('proDash.motifs.forfait')}`, desc: t('proDash.motifs.forfaitDesc') },
                      { value: 'unite', label: `🔢 ${t('proDash.motifs.unite')}`, desc: t('proDash.motifs.uniteDesc') },
                      { value: 'm2', label: `📐 ${t('proDash.motifs.m2')}`, desc: t('proDash.motifs.m2Desc') },
                      { value: 'ml', label: `📏 ${t('proDash.motifs.ml')}`, desc: t('proDash.motifs.mlDesc') },
                      { value: 'm3', label: `🧊 ${t('proDash.motifs.m3')}`, desc: t('proDash.motifs.m3Desc') },
                      ...(motifForm.scope === 'mat' ? [] : [
                        { value: 'heure', label: `🕐 ${t('proDash.motifs.heure')}`, desc: t('proDash.motifs.heureDesc') },
                      ]),
                      { value: 'kg', label: `⚖️ ${t('proDash.motifs.kg')}`, desc: t('proDash.motifs.kgDesc') },
                      { value: 'tonne', label: `♻️ ${t('proDash.motifs.tonne')}`, desc: t('proDash.motifs.tonneDesc') },
                      { value: 'lot', label: `📦 ${t('proDash.motifs.lot')}`, desc: t('proDash.motifs.lotDesc') },
                      ...(isBtpSociete ? [
                        { value: 'jour', label: '📅 Journée', desc: 'Prix à la journée de travail (MO)' },
                        { value: 'semaine', label: '🗓️ Semaine', desc: 'Prix à la semaine (chantier)' },
                      ] : []),
                    ].map((opt) => (
                      <button key={opt.value}
                        onClick={() => setMotifForm({...motifForm, pricing_unit: opt.value})}
                        className={isV5 ? 'v5-btn' : 'v22-btn'}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderColor: motifForm.pricing_unit === opt.value ? tv.primary : undefined,
                          background: motifForm.pricing_unit === opt.value ? tv.primaryLight : undefined,
                        }}>
                        <div style={{ fontWeight: 600, fontSize: 12 }}>{opt.label}</div>
                        <div className="v22-ref">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Price range — masquée pour les matériaux (utilisent Coût + Marge) */}
                {motifForm.scope !== 'mat' && (
                  <div className={isV5 ? 'v5-fg' : ''}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>
                      {t('proDash.motifs.fourchettePrix')}{mentionHt}{motifForm.pricing_unit !== 'forfait' ? ` (€${({ m2: '/m²', ml: '/ml', m3: '/m³', heure: '/h', unite: '/u', arbre: '/u', kg: '/kg', tonne: '/t', lot: isPt ? '/lote' : '/lot' } as Record<string, string>)[motifForm.pricing_unit] || ''})` : ' (€)'}
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className={isV5 ? 'v5-fg' : ''}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.motifs.prixMinimum')}</label>
                        <input
                          type="number"
                          value={motifForm.price_min}
                          onChange={(e) => setMotifForm({...motifForm, price_min: e.target.value === '' ? '' : parseFloat(e.target.value)})}
                          step="0.01" min="0" placeholder={t('proDash.motifs.surDevisPlaceholder')}
                          className={isV5 ? 'v5-fi' : 'v22-form-input'}
                        />
                      </div>
                      <div className={isV5 ? 'v5-fg' : ''}>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{t('proDash.motifs.prixMaximum')}</label>
                        <input
                          type="number"
                          value={motifForm.price_max}
                          onChange={(e) => setMotifForm({...motifForm, price_max: e.target.value === '' ? '' : parseFloat(e.target.value)})}
                          step="0.01" min="0" placeholder={t('proDash.motifs.surDevisPlaceholder')}
                          className={isV5 ? 'v5-fi' : 'v22-form-input'}
                        />
                      </div>
                    </div>
                    <div className="v22-ref" style={{ marginTop: 4 }}>{t('proDash.motifs.surDevisNote')}</div>
                    {isArtisan && motifForm.scope === 'mo' && (
                      <div className="v22-ref" style={{ marginTop: 4 }}>
                        {notePrixSaisi(artisan, { unit: motifForm.pricing_unit, min: Number(motifForm.price_min), max: Number(motifForm.price_max) }, locale)}
                      </div>
                    )}
                  </div>
                )}

                {/* Coût + Marge → Prix de vente — matériaux uniquement.
                    Logique TVA :
                    - Si franchise (tvaApplicable=false, défaut AE/EI/ENI) → un seul "Prix de vente TTC"
                      (le HT = le TTC du fait de l'absence de TVA, mais l'utilisateur lit son prix
                       final client en TTC). Mention légale 293 B du CGI / Art. 53.º CIVA.
                    - Si non-franchise (tvaApplicable=true) → "Prix de vente HT" + "Prix de vente TTC (TVA 20%)".
                    L'utilisateur peut override via le toggle (cas AE qui dépasse le seuil 37 500 €). */}
                {motifForm.scope === 'mat' && (() => {
                  const cost = motifForm.cost_ht === '' ? 0 : Number(motifForm.cost_ht)
                  const margin = motifForm.margin_pct === '' ? 0 : Number(motifForm.margin_pct)
                  const sellPriceHt = cost * (1 + margin / 100)
                  const tvaRate = isPt ? 0.23 : 0.20
                  const sellPriceTtc = sellPriceHt * (1 + tvaRate)
                  const tvaPctLabel = isPt ? '23%' : '20 %'
                  const localeFmt = isPt ? 'pt-PT' : 'fr-FR'
                  // En franchise : le coût est neutre (pas de HT/TTC distinction), le prix de vente
                  // affiché est le TTC client (pas de TVA ajoutée). En non-franchise : HT + TTC.
                  const costLabel = tvaApplicable
                    ? (isPt ? 'Custo s/ IVA (€)' : 'Coût HT (€)')
                    : (isPt ? 'Custo (€)' : 'Coût (€)')
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {/* Toggle TVA applicable — override pour AE qui dépasse le seuil */}
                      <div className="encadre-doux" style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '8px 12px', background: tvaApplicable ? 'var(--tv-pending-bg, #FEF3C7)' : 'var(--tv-primary-bg, #FFF8E1)',
                        border: `1px solid ${tvaApplicable ? 'var(--tv-primary-border, #FCD34D)' : 'var(--tv-primary-border, #FFE082)'}`,
                        borderRadius: 6,
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#1a1a1a' }}>
                            {isPt ? 'IVA aplicável' : 'TVA applicable'}
                          </div>
                          <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
                            {tvaApplicable
                              ? (isPt ? `Adicionar IVA (${tvaPctLabel}) ao preço de venda` : `Ajouter la TVA (${tvaPctLabel}) au prix de vente`)
                              : (isPt ? 'Isento ao abrigo do art. 53.º do CIVA (regime especial de isenção)' : 'Franchise en base — art. 293 B du CGI')}
                          </div>
                        </div>
                        <label className="v5-tgl" style={{ flexShrink: 0 }} title={isPt ? 'Ativar/desativar IVA' : 'Activer/désactiver la TVA'}>
                          <input
                            type="checkbox"
                            checked={tvaApplicable}
                            onChange={() => setTvaForcee(!tvaApplicable)}
                          />
                          <span className="sl" />
                        </label>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div className={isV5 ? 'v5-fg' : ''}>
                          <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{costLabel}</label>
                          <input
                            type="number"
                            value={motifForm.cost_ht}
                            onChange={(e) => setMotifForm({ ...motifForm, cost_ht: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                            step="0.01" min="0" placeholder="0.00"
                            className={isV5 ? 'v5-fi' : 'v22-form-input'}
                          />
                        </div>
                        <div className={isV5 ? 'v5-fg' : ''}>
                          <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Margem (%)' : 'Marge (%)'}</label>
                          <input
                            type="number"
                            value={motifForm.margin_pct}
                            onChange={(e) => setMotifForm({ ...motifForm, margin_pct: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                            step="1" min="0" placeholder="50"
                            className={isV5 ? 'v5-fi' : 'v22-form-input'}
                          />
                        </div>
                      </div>

                      <div className="encadre-doux" style={{
                        display: 'flex', flexDirection: 'column', gap: 6,
                        padding: '10px 14px',
                        background: 'var(--tv-bg, #f3f4f6)', border: '1px solid #e5e7eb',
                        borderRadius: 6,
                      }}>
                        {tvaApplicable ? (
                          <>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 12, fontWeight: 500, color: '#6b7280' }}>{isPt ? 'Preço de venda s/ IVA' : 'Prix de vente HT'}</span>
                              <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>
                                {sellPriceHt.toLocaleString(localeFmt, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 13, fontWeight: 500, color: '#374151' }}>
                                {isPt ? `Preço de venda c/ IVA (${tvaPctLabel})` : `Prix de vente TTC (TVA ${tvaPctLabel})`}
                              </span>
                              <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>
                                {sellPriceTtc.toLocaleString(localeFmt, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                              </span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 13, fontWeight: 500, color: '#374151' }}>{isPt ? 'Preço de venda' : 'Prix de vente TTC'}</span>
                              <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>
                                {sellPriceHt.toLocaleString(localeFmt, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                              </span>
                            </div>
                            <div style={{ fontSize: 11, fontStyle: 'italic', color: '#6b7280', lineHeight: 1.4 }}>
                              {isPt
                                ? 'IVA não aplicável, artigo 53.º do CIVA (regime especial de isenção)'
                                : 'TVA non applicable — art. 293 B du CGI (franchise en base)'}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* Validation auto + Délai minimum — uniquement pour Main d'œuvre (réservable client) */}
                {motifForm.scope === 'mo' && (
                  <>
                    <div className={isV5 ? 'v5-fg' : ''}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ marginBottom: 8 }}>{t('proDash.motifs.validationAuto')}</label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <button
                          onClick={() => setMotifForm({...motifForm, validation_auto: false})}
                          className={isV5 ? 'v5-btn' : 'v22-btn'}
                          style={{
                            textAlign: 'left', padding: '8px 10px',
                            borderColor: !motifForm.validation_auto ? tv.primary : undefined,
                            background: !motifForm.validation_auto ? tv.primaryLight : undefined,
                          }}>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>👤 {t('proDash.motifs.validationManuelle')}</div>
                          <div className="v22-ref">{t('proDash.motifs.validationManuelleDesc')}</div>
                        </button>
                        <button
                          onClick={() => setMotifForm({...motifForm, validation_auto: true})}
                          className={isV5 ? 'v5-btn' : 'v22-btn'}
                          style={{
                            textAlign: 'left', padding: '8px 10px',
                            borderColor: motifForm.validation_auto ? tv.primary : undefined,
                            background: motifForm.validation_auto ? tv.primaryLight : undefined,
                          }}>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>⚡ {t('proDash.motifs.validationAutomatique')}</div>
                          <div className="v22-ref">{t('proDash.motifs.validationAutomatiqueDesc')}</div>
                        </button>
                      </div>
                    </div>

                    <div className={isV5 ? 'v5-fg' : ''}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ marginBottom: 8 }}>{t('proDash.motifs.delaiMinimum')}</label>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                        {[0, 2, 4, 8, 12, 24, 48, 72].map((h) => (
                          <button key={h}
                            onClick={() => setMotifForm({...motifForm, delai_minimum_heures: h})}
                            className={isV5 ? 'v5-btn' : 'v22-btn'}
                            style={{
                              textAlign: 'center', padding: '8px 6px',
                              borderColor: motifForm.delai_minimum_heures === h ? tv.primary : undefined,
                              background: motifForm.delai_minimum_heures === h ? tv.primaryLight : undefined,
                            }}>
                            <div style={{ fontWeight: 600, fontSize: 12 }}>
                              {h === 0 ? t('proDash.motifs.delaiAucun') : h < 24 ? `${h}h` : isPt ? `${h / 24} ${h / 24 > 1 ? 'dias' : 'dia'}` : `${h / 24}j`}
                            </div>
                          </button>
                        ))}
                      </div>
                      <div className="v22-ref" style={{ marginTop: 4 }}>{t('proDash.motifs.delaiNote')}</div>
                    </div>
                  </>
                )}

                {/* Étapes moved above, under Description */}
              </div>
            </div>
            <div className={isV5 ? 'v5-modal-f' : 'v22-modal-foot'}>
              <button onClick={() => setShowMotifModal(false)} className={isV5 ? 'v5-btn' : 'v22-btn'}>
                {t('proDash.motifs.annuler')}
              </button>
              <button onClick={async () => {
                setSavingWithEtapes(true)
                try {
                  const etapesToSave = !editingMotif ? localEtapes.filter(e => e.trim()) : []
                  const saved = await saveMotif()
                  // Nouveau motif avec étapes → insérer après sauvegarde (si l'ID est retourné)
                  if (etapesToSave.length > 0 && saved && 'id' in saved && saved.id) {
                    try {
                      for (let i = 0; i < etapesToSave.length; i++) {
                        const res = await fetch('/api/service-etapes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ service_id: saved.id, designation: etapesToSave[i], ordre: i + 1 }) })
                        if (!res.ok) throw new Error(`service-etapes ${res.status}`)
                      }
                    } catch {
                      // Non bloquant (le motif est enregistré), mais dit : ses étapes se rajoutent en le modifiant.
                      toast.error(isPt
                        ? 'Serviço guardado, mas as etapas não: adicione-as ao editá-lo.'
                        : 'Motif enregistré, mais pas ses étapes : ajoutez-les en le modifiant.')
                    }
                    setLocalEtapes([])
                  }
                } finally {
                  setSavingWithEtapes(false)
                }
              }} disabled={!motifForm.name || savingMotif || savingWithEtapes}
                className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}
                style={{ opacity: (!motifForm.name || savingMotif || savingWithEtapes) ? 0.4 : 1, cursor: (!motifForm.name || savingMotif || savingWithEtapes) ? 'not-allowed' : 'pointer' }}>
                {(savingMotif || savingWithEtapes)
                  ? t('proDash.motifs.sauvegarde')
                  : editingMotif
                    ? `💾 ${t('proDash.motifs.modifier')}`
                    : motifForm.scope === 'mat'
                      ? (isPt ? '+ Criar o material' : '+ Créer le matériau')
                      : motifForm.scope === 'frais'
                        ? (isPt ? '+ Criar a despesa' : '+ Créer le frais')
                        : t('proDash.motifs.creerLeMotif')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
