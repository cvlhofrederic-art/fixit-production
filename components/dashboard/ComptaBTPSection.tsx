'use client'

import { useState } from 'react'
import { Loader, Brain, BarChart3, User, HardHat, Building2, Coins, Lightbulb, CircleAlert, AlertTriangle, PlusCircle, Calendar, SlidersHorizontal, X } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { useBTPSettings } from '@/lib/hooks/use-btp-data'
import { formatPrice } from '@/lib/utils'
import { getCompanyTypesByCountry } from '@/lib/config/companyTypes'
import { paysDeLaSociete, paysFicheBtp, REGIMES_TVA, tauxDuType, typeDeLaFicheBtp } from '@/lib/btp/pays-societe'
import { coutHoraireDuMembre, type LigneRentabilite } from '@/lib/btp/compta-btp'
import { useComptaBtp } from '@/hooks/dashboard/useComptaBtp'
import type { KPIAlert } from '@/lib/services/pipeline-types'

// ═══════════════════════════════════════════════════════════════════════════════
// COMPTA BTP INTELLIGENTE — Version complète
// Salaire patron, charges détaillées, frais fixes, situation fiscale,
// coût réel par homme/jour, perte par jour de retard, simulateur
// ═══════════════════════════════════════════════════════════════════════════════

function fmt(n: number, l: string) { return n.toLocaleString(l, { minimumFractionDigits: 0, maximumFractionDigits: 0 }) }
function fmtDec(n: number, l: string) { return n.toLocaleString(l, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }

/** Couleur d'une marge : verte dès 15 %, orange dès 0, rouge en perte (couleurs Rétro en repli). */
function couleurMarge(marge: number): string {
  if (marge >= 15) return 'var(--tv-green, #2E7D32)'
  if (marge >= 0) return 'var(--tv-warn, #EF6C00)'
  return 'var(--tv-red, #C62828)'
}

// STATUT_LABELS now derived from companyTypes config (handled dynamically below)

/** Exemple d'une charge fixe : l'assurance que l'écran réclame dans ce pays (alertes de l'onglet). */
const EXEMPLES_ASSURANCE = {
  FR: { fr: 'ex: Assurance décennale', pt: 'ex.: Seguro decenal' },
  PT: { fr: 'ex: Assurance responsabilité civile', pt: 'ex.: Seguro de responsabilidade civil' },
} as const

// Régimes de TVA / IVA : ceux du pays de la société (lib/btp/pays-societe.ts, REGIMES_TVA).

// Valeurs enregistrées affichées brutes en français, traduites à l'affichage en portugais.
const TYPE_COMPTE_PT: Record<string, string> = {
  ouvrier: 'Operário', chef_chantier: 'Encarregado', conducteur_travaux: 'Diretor de obra', secretaire: 'Administrativo(a)', gerant: 'Gerente',
}
const CONTRAT_PT: Record<string, string> = {
  cdi: 'CTI (sem termo)', cdd: 'CTC (a termo)', interim: 'Trabalho temporário', apprenti: 'Aprendiz', stage: 'Estágio', independant: 'Independente',
}
const CATEGORIE_CHARGE_PT: Record<string, string> = {
  decennale: 'seguro decenal', rc_pro: 'RC profissional', loyer: 'renda', leasing: 'leasing', vehicule: 'veículo',
  comptabilite: 'contabilidade', telephone: 'telefone', logiciel: 'software', formation: 'formação', autre: 'outro',
}
const FREQUENCE_PT: Record<string, string> = { mensuel: 'mensal', trimestriel: 'trimestral', annuel: 'anual' }
const TYPE_SALAIRE_PT: Record<string, string> = { net: 'líquido', brut: 'bruto' }

export function ComptaBTPSection({ artisan, orgRole }: { artisan: import('@/lib/types').Artisan; orgRole?: string }) {
  const isV5 = orgRole === 'pro_societe'
  const locale = useLocale()
  const isPt = locale === 'pt'
  const dl = isPt ? 'pt-PT' : 'fr-FR'
  // Pays, type de société et régime de TVA : ceux de la société (sa fiche), pas ceux de la langue de l'écran.
  const { settings, save: saveSettings, loading: loadingS } = useBTPSettings(orgRole === 'pro_societe' ? artisan : undefined)
  // Forme juridique de la fiche (déclarée à l'inscription) : elle fait foi, le sélecteur est alors verrouillé. Seulement
  // pour une vraie fiche lue (langue connue) : la fiche de secours du tableau de bord n'en a pas, le hook ne la suit pas.
  const typeDeLaFiche = orgRole === 'pro_societe' && paysFicheBtp(artisan) !== null
    ? typeDeLaFicheBtp(artisan, (settings.country || 'FR') as 'FR' | 'PT')
    : undefined

  // Impôt et assurance cités dans la langue de l'écran : ceux du pays de la fiche.
  const paysSociete = paysDeLaSociete(orgRole === 'pro_societe' ? artisan : undefined, isPt)
  const impot = paysSociete === 'PT' ? 'IRC' : 'IS'

  const {
    data, loading, membres, chargesFixes, selected, selectedId, setSelectedId, postesDe, simulateur,
    fraisFixes, totalFixesMensuel, salairePatronCharge, coutFixeMensuel, chantierProfits, totals, addChargeFix, removeChargeFix,
  } = useComptaBtp(settings)
  const { jours: simDays, setJours: setSimDays, ouvriers: simWorkers, setOuvriers: setSimWorkers, resultat: simResult } = simulateur
  const [tab, setTab] = useState<'dashboard' | 'profil' | 'equipe' | 'frais'>('dashboard')
  const [newChargeCategorie, setNewChargeCategorie] = useState<string>('autre')
  const [newChargeFrequence, setNewChargeFrequence] = useState<string>('mensuel')
  const [newChargeLabel, setNewChargeLabel] = useState<string>('')
  const [newChargeMontant, setNewChargeMontant] = useState<number>(0)

  /** Montant d'un poste, ou un tiret s'il est inconnu. */
  const montantOuTiret = (n: number | null, suffixe = '') => (n === null ? '—' : `${fmt(n, dl)}${suffixe}`)

  function getScore(d: LigneRentabilite) {
    const cp = chantierProfits.find(p => p.chantier_id === d.chantier_id)
    const score = cp?.score ?? 5
    const status = cp?.status ?? 'warning'
    if (status === 'profit') return { score, label: isPt ? 'Rentável' : 'Rentable', color: 'var(--tv-green, #22C55E)' }
    if (status === 'warning') return { score, label: isPt ? 'Médio' : 'Moyen', color: 'var(--tv-warn, #F59E0B)' }
    return { score, label: isPt ? 'Em risco' : 'À risque', color: 'var(--tv-red, #EF4444)' }
  }

  if (loading || loadingS) return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 40, minHeight: 200 }}>
      <Loader size={24} className="animate-spin" />
      <p style={{ fontSize: 12, color: '#999', marginTop: 8 }}>{isPt ? 'A carregar...' : 'Chargement...'}</p>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'}>
        <h1>{isPt ? 'Contabilidade inteligente da construção' : 'Compta Intelligente BTP'}</h1>
        <p>{isPt ? 'Vista contabilística especializada em construção' : 'Vue comptable spécialisée BTP'}</p>
      </div>

      {/* Navigation tabs */}
      <div className={isV5 ? "v5-tabs" : "v22-tabs"}>
        {([
          { k: 'dashboard', icon: <BarChart3 size={12} />, label: isPt ? 'Painel' : 'Tableau de bord' },
          { k: 'profil', icon: <User size={12} />, label: isPt ? 'Perfil fiscal' : 'Profil patron' },
          { k: 'equipe', icon: <HardHat size={12} />, label: isPt ? 'Custos da equipa' : 'Coûts équipe' },
          { k: 'frais', icon: <Building2 size={12} />, label: isPt ? 'Encargos fixos' : 'Frais fixes' },
        ] as { k: 'dashboard' | 'profil' | 'equipe' | 'frais'; icon: React.ReactNode; label: string }[]).map(t => (
          <button key={t.k} onClick={() => setTab(t.k)}
            className={isV5 ? `v5-tab-b${tab === t.k ? ' active' : ''}` : `v22-tab ${tab === t.k ? 'active' : ''}`}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* ══════ TAB: PROFIL PATRON ══════ */}
      {tab === 'profil' && (
        <div className={isV5 ? "v5-card carte-profil-fiscal" : "v22-card"} style={{ padding: 20 }}>
          <div className={isV5 ? "v5-st" : "v22-section-title"}><User size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />{isPt ? 'O meu perfil fiscal' : 'Mon profil fiscal'}</div>
          <div className={isV5 ? "v5-fr" : "v22-form-row"} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Salário mensal' : 'Salaire mensuel'} (&euro;)</label>
              <input type="number" className={isV5 ? "v5-fi" : "v22-input"} value={settings.salaire_patron_mensuel || ''}
                onChange={e => saveSettings({ salaire_patron_mensuel: Number(e.target.value) })}
                placeholder="3000" />
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Tipo de salário' : 'Type de salaire'}</label>
              <select className={isV5 ? "v5-fi" : "v22-input"} value={settings.salaire_patron_type}
                onChange={e => saveSettings({ salaire_patron_type: e.target.value as 'net' | 'brut' })}>
                <option value="net">{isPt ? 'Líquido' : 'Net'}</option>
                <option value="brut">{isPt ? 'Bruto' : 'Brut'}</option>
              </select>
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Contribuições patronais' : 'Cotisations patronales'} (%)</label>
              <input type="number" className={isV5 ? "v5-fi" : "v22-input"} value={settings.taux_cotisations_patron || ''}
                onChange={e => saveSettings({ taux_cotisations_patron: Number(e.target.value) })}
                placeholder="45" />
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'País' : 'Pays'}</label>
              {/* Pays de la société, tiré de sa fiche : il ne se choisit pas ici (settings_btp n'a pas de colonne pays). */}
              <select className={isV5 ? "v5-fi" : "v22-input"} value={settings.country || 'FR'} disabled
                title={isPt ? 'País da empresa, definido pela sua ficha' : 'Pays de la société, défini par sa fiche'}>
                <option value="FR">{isPt ? 'França' : 'France'}</option>
                <option value="PT">Portugal</option>
              </select>
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Tipo de empresa' : 'Type de société'}</label>
              <select className={isV5 ? "v5-fi" : "v22-input"} value={settings.statut_juridique || settings.company_type || 'sarl'}
                disabled={Boolean(typeDeLaFiche)}
                title={typeDeLaFiche ? (isPt ? 'Forma jurídica da ficha da empresa, definida na inscrição' : 'Forme juridique de la fiche de la société, définie à l\'inscription') : undefined}
                onChange={e => {
                  const ct = e.target.value
                  saveSettings({ company_type: ct, statut_juridique: ct, ...tauxDuType(ct, (settings.country || 'FR') as 'FR' | 'PT') })
                }}>
                {getCompanyTypesByCountry((settings.country || 'FR') as 'FR' | 'PT').map(ct => (
                  <option key={ct.key} value={ct.key}>{isPt ? ct.label_pt : ct.label_fr}</option>
                ))}
              </select>
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Regime de IVA' : 'Régime de TVA'}</label>
              <select className={isV5 ? "v5-fi" : "v22-input"} value={settings.regime_tva}
                onChange={e => saveSettings({ regime_tva: e.target.value })}>
                {REGIMES_TVA[(settings.country || 'FR') as 'FR' | 'PT'].map(r => <option key={r.cle} value={r.cle}>{isPt ? r.pt : r.fr}</option>)}
              </select>
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? `Taxa de ${impot}` : `Taux ${impot}`} (%)</label>
              <input type="number" className={isV5 ? "v5-fi" : "v22-input"} value={settings.taux_is ?? ''}
                onChange={e => saveSettings({ taux_is: Number(e.target.value) })}
                placeholder="25" />
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Amortizações mensais' : 'Amortissements mensuels'} (&euro;)</label>
              <input type="number" className={isV5 ? "v5-fi" : "v22-input"} value={settings.amortissements_mensuels || ''}
                onChange={e => saveSettings({ amortissements_mensuels: Number(e.target.value) })}
                placeholder="500" />
            </div>
            <div className={isV5 ? "v5-fg" : "v22-form-group"}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Objetivo de margem' : 'Objectif de marge'} (%)</label>
              <input type="number" className={isV5 ? "v5-fi" : "v22-input"} value={settings.objectif_marge_pct || ''}
                onChange={e => saveSettings({ objectif_marge_pct: Number(e.target.value) })}
                placeholder="20" />
            </div>
          </div>

          {/* Récap coût patron */}
          <div className={isV5 ? "v5-kpi hl" : "v22-kpi v22-kpi-hl"} style={{ marginTop: 20, padding: 16 }}>
            <div className={isV5 ? "v5-st" : "v22-section-title"}><Coins size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{isPt ? 'Custo real mensal do gerente' : 'Coût réel mensuel du patron'}</div>
            <Row label={isPt ? 'Salário declarado' : 'Salaire déclaré'} value={`${fmt(settings.salaire_patron_mensuel || 0, dl)} € ${isPt ? TYPE_SALAIRE_PT[settings.salaire_patron_type] ?? settings.salaire_patron_type : settings.salaire_patron_type}`} />
            <Row label={isPt ? 'Custo com encargos (contribuições incluídas)' : 'Coût chargé (cotisations incluses)'} value={`${fmt(salairePatronCharge, dl)} €`} color="var(--tv-red, #C62828)" bold />
            <Row label={isPt ? 'Amortizações' : 'Amortissements'} value={`${fmt(settings.amortissements_mensuels || 0, dl)} €`} />
            <Row label={isPt ? 'Encargos fixos' : 'Frais fixes'} value={`${fmt(fraisFixes, dl)} €`} />
            <div style={{ borderTop: '2px solid var(--tv-text, #C9A84C)', marginTop: 8, paddingTop: 8 }}>
              <Row label={isPt ? 'TOTAL mensal a cobrir' : 'TOTAL mensuel à couvrir'} value={`${fmt(coutFixeMensuel, dl)} €`} color="var(--tv-red, #C62828)" bold />
              <Row label={isPt ? 'Por dia útil (22 dias)' : 'Par jour ouvré (22j)'} value={`${fmt(coutFixeMensuel / 22, dl)} €`} color="var(--tv-warn, #EF6C00)" />
            </div>
          </div>
        </div>
      )}

      {/* ══════ TAB: COÛTS ÉQUIPE ══════ */}
      {tab === 'equipe' && (
        <div className={isV5 ? "v5-card" : "v22-card"}>
          <div className={isV5 ? "v5-st" : "v22-section-title"}><HardHat size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />{isPt ? 'Custo real por colaborador' : 'Coût réel par employé'}</div>
          <div style={{ overflowX: 'auto' }}>
            <table className={isV5 ? "v5-dt" : "v22-table"}>
              <thead>
                <tr>
                  <th>{isPt ? 'Colaborador' : 'Employé'}</th>
                  <th>{isPt ? 'Tipo' : 'Type'}</th>
                  <th>{isPt ? 'Contrato' : 'Contrat'}</th>
                  <th>{isPt ? 'Custo/h' : 'Coût/h'}</th>
                  <th>{isPt ? 'Encargos %' : 'Charges %'}</th>
                  <th>{isPt ? 'Refeição+Deslocação/dia' : 'Panier+Trajet/j'}</th>
                  <th>{isPt ? 'Custo real/h' : 'Coût réel/h'}</th>
                  <th>{isPt ? 'Custo real/dia (8 h)' : 'Coût réel/jour (8h)'}</th>
                </tr>
              </thead>
              <tbody>
                {membres.length === 0 ? (
                  <tr><td colSpan={8} className="etat-vide" style={{ textAlign: 'center', padding: 24, color: '#999' }}>
                    {isPt ? 'Adicione colaboradores em "Equipas"' : 'Ajoutez des employés dans "Équipes"'}
                  </td></tr>
                ) : membres.map((m) => {
                  const { horaire: ch, charges: cp, indemnites: indemnJ, reelParHeure: coutReelH, reelParJour: coutReelJour } = coutHoraireDuMembre(m, settings)
                  return (
                    <tr key={m.id}>
                      <td style={{ fontWeight: 600 }}>{m.prenom} {m.nom}</td>
                      <td><span className={isV5 ? "v5-badge v5-badge-gray" : "v22-tag v22-tag-gray"}>{isPt ? TYPE_COMPTE_PT[m.typeCompte || m.type_compte || ''] ?? (m.typeCompte || m.type_compte) : (m.typeCompte || m.type_compte)}</span></td>
                      <td>{isPt ? CONTRAT_PT[m.type_contrat || 'cdi'] ?? m.type_contrat : (m.type_contrat || 'CDI')}</td>
                      <td>{ch} &euro;</td>
                      <td>{cp}%</td>
                      <td>{indemnJ > 0 ? `${indemnJ} €` : '—'}</td>
                      <td style={{ fontWeight: 600, color: 'var(--tv-red, #C62828)' }}>{fmtDec(coutReelH, dl)} &euro;</td>
                      <td style={{ fontWeight: 600, color: 'var(--tv-red, #C62828)' }}>{fmt(coutReelJour, dl)} &euro;</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className={isV5 ? "v5-al info" : "v22-alert v22-alert-blue"} style={{ marginTop: 12 }}>
            <Lightbulb size={12} />{isPt
              ? 'Edite o custo horário e encargos de cada membro em Equipas > Editar membro'
              : 'Modifiez le coût horaire et les charges de chaque membre dans Équipes > Modifier le membre'}
          </div>
        </div>
      )}

      {/* ══════ TAB: FRAIS FIXES ══════ */}
      {tab === 'frais' && (
        <div className={isV5 ? "v5-card" : "v22-card"}>
          <div className={isV5 ? "v5-st" : "v22-section-title"}><Building2 size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />{isPt ? 'Encargos fixos mensais' : 'Frais fixes mensuels'}</div>
          <p style={{ fontSize: 12, color: 'var(--tv-text-mid, #999)', marginBottom: 16 }}>
            {isPt
              ? 'Tudo o que paga todos os meses, independentemente do número de obras: renda, seguro, contabilista, viaturas, etc.'
              : 'Tout ce que vous payez chaque mois quel que soit le nombre de chantiers : loyer, assurance, comptable, véhicules, etc.'}
          </p>

          {/* Alertes contextuelles */}
          {settings.country === 'FR' && !chargesFixes.some(c => c.categorie === 'decennale') && (
            <div className={isV5 ? "v5-al warn" : "v22-alert v22-alert-amber"} style={{ marginBottom: 12 }}>
              <AlertTriangle size={14} /> {isPt ? 'Seguro decenal não registado: é obrigatório na construção em França.' : "Tu n'as pas renseigné d'assurance décennale. C'est obligatoire en BTP."}
            </div>
          )}
          {settings.country === 'PT' && !chargesFixes.some(c => c.categorie === 'rc_pro') && (
            <div className={isV5 ? "v5-al warn" : "v22-alert v22-alert-amber"} style={{ marginBottom: 12 }}>
              {/* L'alerte vérifie la catégorie « rc_pro » (pas de catégorie « acidentes de trabalho ») : elle parle donc de RC,
                  recommandée au Portugal (pas d'obligation générale dans la construção). */}
              <AlertTriangle size={14} /> {'Seguro de responsabilidade civil não registado: recomendado na construção.'}
            </div>
          )}

          {/* Groupes par catégorie */}
          {([
            { label: isPt ? 'Seguros' : 'Assurances', categories: ['decennale', 'rc_pro'] },
            { label: isPt ? 'Instalações e veículos' : 'Local & véhicule', categories: ['loyer', 'leasing', 'vehicule'] },
            { label: isPt ? 'Administrativo' : 'Administratif', categories: ['comptabilite', 'telephone', 'logiciel', 'formation'] },
            { label: isPt ? 'Outros' : 'Autres', categories: ['autre'] },
          ] as { label: string; categories: string[] }[]).map(group => {
            const items = chargesFixes.filter(c => group.categories.includes(c.categorie))
            if (items.length === 0) return null
            return (
              <div key={group.label} style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--tv-text-mid, #888)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>{group.label}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {items.map(c => (
                    <div key={c.id} className="frais-ligne" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#FAFAFA', borderRadius: 6, border: '1px solid #E8E8E8' }}>
                      <div>
                        <span style={{ fontWeight: 600, fontSize: 12 }}>{c.label}</span>
                        <span className={isV5 ? "v5-badge v5-badge-gray" : "v22-tag v22-tag-gray"} style={{ marginLeft: 8 }}>{isPt ? CATEGORIE_CHARGE_PT[c.categorie] ?? c.categorie : c.categorie}</span>
                        <span className={isV5 ? "v5-badge v5-badge-gray" : "v22-tag v22-tag-gray"} style={{ marginLeft: 4 }}>{isPt ? FREQUENCE_PT[c.frequence] ?? c.frequence : c.frequence}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 600, color: 'var(--tv-red, #C62828)', fontSize: 12 }}>
                          {formatPrice(c.montant, locale)}{c.frequence === 'annuel' ? isPt ? '/ano' : '/an' : c.frequence === 'trimestriel' ? isPt ? '/trim.' : '/trim.' : isPt ? '/mês' : '/mois'}
                        </span>
                        <button onClick={() => removeChargeFix(c.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--tv-red, #C62828)' }} aria-label={isPt ? 'Remover encargo' : 'Supprimer ce frais'}><X size={14} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
          {chargesFixes.length === 0 && (
            <div className="etat-vide" style={{ padding: 20, textAlign: 'center', color: '#999', fontSize: 12, marginBottom: 16 }}>
              {isPt ? 'Nenhum encargo registado' : 'Aucun frais enregistré'}
            </div>
          )}

          {/* Formulaire ajout */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', borderTop: '1px solid #E8E8E8', paddingTop: 16 }}>
            <div style={{ flex: 2, minWidth: 140 }}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Descrição' : 'Libellé'}</label>
              <input className={isV5 ? "v5-fi" : "v22-input"} value={newChargeLabel}
                onChange={e => setNewChargeLabel(e.target.value)}
                placeholder={EXEMPLES_ASSURANCE[paysSociete][isPt ? 'pt' : 'fr']} />
            </div>
            <div style={{ flex: 1, minWidth: 90 }}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Montante' : 'Montant'} (&euro;)</label>
              <input type="number" className={isV5 ? "v5-fi" : "v22-input"} value={newChargeMontant || ''}
                onChange={e => setNewChargeMontant(Number(e.target.value))} />
            </div>
            <div style={{ flex: 1, minWidth: 110 }}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Frequência' : 'Fréquence'}</label>
              <select className={isV5 ? "v5-fi" : "v22-input"} value={newChargeFrequence}
                onChange={e => setNewChargeFrequence(e.target.value)}>
                <option value="mensuel">{isPt ? 'Mensal' : 'Mensuel'}</option>
                <option value="trimestriel">{isPt ? 'Trimestral' : 'Trimestriel'}</option>
                <option value="annuel">{isPt ? 'Anual' : 'Annuel'}</option>
              </select>
            </div>
            <div style={{ flex: 1, minWidth: 130 }}>
              <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Categoria' : 'Catégorie'}</label>
              <select className={isV5 ? "v5-fi" : "v22-input"} value={newChargeCategorie}
                onChange={e => setNewChargeCategorie(e.target.value)}>
                <option value="decennale">{isPt ? 'Seguro decenal' : 'Décennale'}</option>
                <option value="rc_pro">{isPt ? 'RC profissional' : 'RC Pro'}</option>
                <option value="loyer">{isPt ? 'Renda' : 'Loyer'}</option>
                <option value="leasing">Leasing</option>
                <option value="vehicule">{isPt ? 'Veículo' : 'Véhicule'}</option>
                <option value="comptabilite">{isPt ? 'Contabilidade' : 'Comptabilité'}</option>
                <option value="telephone">{isPt ? 'Telefone' : 'Téléphone'}</option>
                <option value="logiciel">{isPt ? 'Software' : 'Logiciel'}</option>
                <option value="formation">{isPt ? 'Formação' : 'Formation'}</option>
                <option value="autre">{isPt ? 'Outro' : 'Autre'}</option>
              </select>
            </div>
            <button className={isV5 ? "v5-btn v5-btn-p" : "v22-btn v22-btn-primary"}
              onClick={async () => {
                // Frais non enregistré : la saisie reste, pour être corrigée ou renvoyée.
                if (!(await addChargeFix(newChargeLabel, newChargeMontant, newChargeFrequence, newChargeCategorie))) return
                setNewChargeLabel('')
                setNewChargeMontant(0)
                setNewChargeFrequence('mensuel')
                setNewChargeCategorie('autre')
              }}
              disabled={!newChargeLabel || !newChargeMontant}
              aria-label={isPt ? 'Adicionar encargo' : 'Ajouter ce frais'}>
              <PlusCircle size={14} />
            </button>
          </div>

          {/* Total mensuel */}
          <div className={isV5 ? "v5-kpi" : "v22-kpi"} style={{ marginTop: 16, padding: 12 }}>
            <Row label={isPt ? 'TOTAL mensal' : 'TOTAL mensuel'} value={`${formatPrice(totalFixesMensuel, locale)} / ${isPt ? 'mês' : 'mois'}`} color="var(--tv-red, #C62828)" bold />
            <Row label={isPt ? 'Por dia útil (÷22)' : 'Par jour ouvré (÷22)'} value={`${formatPrice(totalFixesMensuel / 22, locale)} / ${isPt ? 'dia' : 'jour'}`} color="var(--tv-warn, #EF6C00)" />
          </div>
        </div>
      )}

      {/* ══════ TAB: DASHBOARD ══════ */}
      {tab === 'dashboard' && (
        <>
          {/* KPIs globaux */}
          <div className={isV5 ? "v5-kpi-g" : "v22-kpi-grid"}>
            <div className={isV5 ? "v5-kpi hl" : "v22-kpi v22-kpi-hl"}>
              <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'Faturação s/ IVA acumulada' : 'CA HT cumulé'}</div>
              <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"}>{fmt(totals.ca, dl)} &euro;</div>
              <div className={isV5 ? "v5-kpi-s" : "v22-kpi-sub"}>{totals.nbChantiers} {isPt ? 'obras' : 'chantiers'}</div>
            </div>
            <div className={isV5 ? "v5-kpi" : "v22-kpi"}>
              <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'Encargos subempreitada' : 'Charges sous-traitance'}</div>
              <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"}>{fmt(totals.cout, dl)} &euro;</div>
              <div className={isV5 ? "v5-kpi-s" : "v22-kpi-sub"}>{totals.ca > 0 ? `${Math.round(totals.cout / totals.ca * 100)}% ${isPt ? 'da faturação' : 'du CA'}` : '—'}</div>
            </div>
            <div className={isV5 ? "v5-kpi" : "v22-kpi"}>
              <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'Margem bruta' : 'Marge brute'}</div>
              <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"}>{totals.marge.toFixed(1)}%</div>
              <div className={isV5 ? "v5-kpi-s" : "v22-kpi-sub"}>{isPt ? 'objetivo' : 'objectif'} {settings.objectif_marge_pct || 20}%</div>
            </div>
            <div className={isV5 ? "v5-kpi" : "v22-kpi"}>
              <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'Tesouraria' : 'Trésorerie'}</div>
              <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"}>{fmt(totals.benefApresImpots, dl)} &euro;</div>
              <div className={isV5 ? "v5-kpi-s" : "v22-kpi-sub"}>{isPt ? 'líquido após impostos' : 'net après impôts'}</div>
            </div>
          </div>

          {/* Alertes intelligentes */}
          {(() => {
            const alerts: KPIAlert[] = []
            if (totals.marge < (settings.objectif_marge_pct || 20) && totals.ca > 0) {
              alerts.push({ type: totals.marge < 0 ? 'error' : 'warning',
                message_fr: `Marge (${totals.marge.toFixed(1)}%) en dessous de l'objectif de ${settings.objectif_marge_pct || 20}%`,
                message_pt: `Margem (${totals.marge.toFixed(1)}%) abaixo do objetivo de ${settings.objectif_marge_pct || 20}%` })
            }
            const losses = chantierProfits.filter(c => c.status === 'loss')
            if (losses.length > 0) {
              alerts.push({ type: 'error',
                message_fr: `${losses.length} chantier(s) en perte`,
                message_pt: `${losses.length} obra(s) com prejuízo` })
            }
            const delays = chantierProfits.filter(c => c.retard_jours > 0)
            if (delays.length > 0) {
              const totalRetard = delays.reduce((s, c) => s + c.retard_jours, 0)
              alerts.push({ type: 'warning',
                message_fr: `${delays.length} chantier(s) en retard (${totalRetard}j cumulés)`,
                message_pt: `${delays.length} obra(s) com atraso (${totalRetard} dias acumulados)` })
            }
            // Comparaison calculée pour une société française seulement (lib/services/tax-simulation.ts).
            if (totals.irAlternative !== undefined && totals.recommendation) {
              const rec = totals.recommendation
              if (rec === 'ir') alerts.push({ type: 'info',
                message_fr: `L'IR serait plus avantageux (${fmt(totals.irAlternative, dl)}€ vs IS ${fmt(totals.impots, dl)}€)`,
                message_pt: `O IR francês seria mais vantajoso (${fmt(totals.irAlternative, dl)} € vs IS ${fmt(totals.impots, dl)} €)` })
              if (rec === 'is') alerts.push({ type: 'info',
                message_fr: `L'IS est le choix optimal (${fmt(totals.impots, dl)}€ vs IR ${fmt(totals.irAlternative, dl)}€)`,
                message_pt: `O IS é a escolha ideal (${fmt(totals.impots, dl)} € vs IR francês ${fmt(totals.irAlternative, dl)} €)` })
            }
            if (alerts.length === 0) return null
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {alerts.map((a, i) => (
                  <div key={i} className={isV5 ? `v5-al ${a.type === 'error' ? 'err' : a.type === 'warning' ? 'warn' : 'info'}` : `v22-alert ${a.type === 'error' ? 'v22-alert-red' : a.type === 'warning' ? 'v22-alert-amber' : 'v22-alert-blue'}`}>
                    {a.type === 'error' ? <CircleAlert size={14} /> : a.type === 'warning' ? <AlertTriangle size={14} /> : <Lightbulb size={14} />} {isPt ? a.message_pt : a.message_fr}
                  </div>
                ))}
              </div>
            )
          })()}

          {/* Détail fiscal */}
          {totals.ca > 0 && (
            <div className={isV5 ? "v5-kpi-g" : "v22-kpi-grid"} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
              <div className={isV5 ? "v5-kpi" : "v22-kpi"}>
                <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'Taxa efetiva' : 'Taux effectif'}</div>
                <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"} style={{ fontSize: 20 }}>{totals.tauxEffectif}%</div>
              </div>
              <div className={isV5 ? "v5-kpi" : "v22-kpi"}>
                <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'Imposto' : 'Impôts'}</div>
                <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"} style={{ fontSize: 20, color: 'var(--tv-red, #C62828)' }}>{fmt(totals.impots, dl)} &euro;</div>
              </div>
              <div className={isV5 ? "v5-kpi" : "v22-kpi"}>
                <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'IVA a pagar' : 'TVA/IVA à payer'}</div>
                <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"} style={{ fontSize: 20, color: 'var(--tv-warn, #EF6C00)' }}>{fmt(totals.tvaAPayer, dl)} &euro;</div>
              </div>
              <div className={isV5 ? "v5-kpi" : "v22-kpi"} style={{ background: totals.benefApresImpots >= 0 ? 'var(--tv-green-light, #E8F5E9)' : 'var(--tv-red-bg, #FFEBEE)' }}>
                <div className={isV5 ? "v5-kpi-l" : "v22-kpi-label"}>{isPt ? 'Líquido após impostos' : 'Net après impôts'}</div>
                <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"} style={{ fontSize: 20, color: totals.benefApresImpots >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>{fmt(totals.benefApresImpots, dl)} &euro;</div>
              </div>
            </div>
          )}

          {/* Tableau ventilation chantiers */}
          {data.length === 0 ? (
            <div className={isV5 ? "v5-card etat-vide" : "v22-card etat-vide"} style={{ padding: 40, textAlign: 'center' }}>
              <Brain size={40} className="etat-vide-ic" style={{ color: '#BBB', marginBottom: 12 }} />
              <div className="etat-vide-t" style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{isPt ? 'Sem dados' : 'Aucune donnée'}</div>
              <p style={{ fontSize: 12, color: '#999' }}>{isPt ? 'Crie obras e registe as horas trabalhadas' : 'Créez des chantiers et enregistrez des pointages'}</p>
            </div>
          ) : (
            <div className={isV5 ? "v5-card" : "v22-card"} style={{ overflow: 'auto' }}>
              <div className={isV5 ? "v5-st" : "v22-section-title"}>{isPt ? 'Repartição por obra' : 'Ventilation par chantier'}</div>
              <table className={isV5 ? "v5-dt" : "v22-table"}>
                <thead>
                  <tr>
                    <th />
                    <th>{isPt ? 'Obra' : 'Chantier'}</th>
                    <th>{isPt ? 'Faturação' : 'CA'}</th>
                    <th>M.O.</th>
                    <th>{isPt ? 'Encarg.' : 'Charges'}</th>
                    <th>{isPt ? 'Subsíd.' : 'Indemn.'}</th>
                    <th>{isPt ? 'Materiais' : 'Matériaux'}</th>
                    <th>{isPt ? 'Gasolina' : 'Carburant'}</th>
                    <th>{isPt ? 'Portagens' : 'Péages'}</th>
                    <th>{isPt ? 'Desp.' : 'Dép.'}</th>
                    <th>{isPt ? 'Lucro' : 'Bénéf.'}</th>
                    <th>{isPt ? 'Margem' : 'Marge'}</th>
                    <th>{isPt ? '€/H/D' : '€/H/J'}</th>
                    <th>{isPt ? 'Perda/dia' : 'Perte/J'}</th>
                    <th>{isPt ? 'Pontuação' : 'Score'}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map(d => {
                    const s = getScore(d)
                    const marge = d.ca_reel > 0 ? (d.benefice_net / d.ca_reel) * 100 : 0
                    const isSelected = d.chantier_id === selectedId
                    const postes = postesDe(d)
                    return (
                      <tr key={d.chantier_id} onClick={() => setSelectedId(isSelected ? null : d.chantier_id)}
                        style={{ cursor: 'pointer', background: isSelected ? 'var(--v5-highlight-yellow)' : undefined }}>
                        <td><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: s.color }} /></td>
                        <td style={{ fontWeight: 600 }}>{d.titre}</td>
                        <td>{fmt(d.ca_reel || 0, dl)}</td>
                        <td style={{ color: 'var(--tv-red, #C62828)' }}>{fmt(d.cout_main_oeuvre_brut, dl)}</td>
                        <td style={{ color: 'var(--tv-warn, #EF6C00)' }}>{fmt(d.cout_charges_patronales, dl)}</td>
                        <td style={{ color: 'var(--tv-text-mid, #999)' }}>{fmt(d.cout_indemnites, dl)}</td>
                        <td>{fmt(postes.materiaux, dl)}</td>
                        <td>{montantOuTiret(postes.carburant)}</td>
                        <td>{montantOuTiret(postes.peages)}</td>
                        <td style={{ color: 'var(--tv-warn, #EF6C00)' }}>{fmt(d.total_depenses, dl)}</td>
                        <td style={{ fontWeight: 600, color: d.benefice_net >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>{fmt(d.benefice_net, dl)}</td>
                        <td style={{ fontWeight: 600, color: couleurMarge(marge) }}>{marge.toFixed(1)}%</td>
                        <td style={{ fontWeight: 600, color: d.benefice_par_homme_jour >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>{fmtDec(d.benefice_par_homme_jour, dl)}</td>
                        <td style={{ fontWeight: 600, color: 'var(--tv-red, #C62828)' }}>-{fmt(d.perte_par_jour_retard, dl)}</td>
                        <td><span style={{ fontWeight: 700, color: s.color }}>{s.score}/10</span></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Détail + Simulateur */}
          {selected && (
            <div className={isV5 ? "v5-sg2" : "v22-split-grid"}>
              <div className={isV5 ? "v5-card" : "v22-card"}>
                <div className={isV5 ? "v5-st" : "v22-section-title"}><BarChart3 size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />{selected.titre}</div>
                <Row label={isPt ? 'Faturação' : 'CA'} value={`${fmt(selected.ca_reel || 0, dl)} €`} />
                <Row label={isPt ? 'M.O. bruta' : 'M.O. brute'} value={`${fmt(selected.cout_main_oeuvre_brut, dl)} €`} color="var(--tv-red, #C62828)" />
                <Row label={isPt ? 'Encargos patronais' : 'Charges patronales'} value={`${fmt(selected.cout_charges_patronales, dl)} €`} color="var(--tv-warn, #EF6C00)" />
                <Row label={isPt ? 'Subsídios' : 'Indemnités'} value={`${fmt(selected.cout_indemnites, dl)} €`} color="var(--tv-text-mid, #999)" />
                <Row label={isPt ? 'Materiais' : 'Matériaux'} value={`${fmt(postesDe(selected).materiaux, dl)} €`} color="var(--tv-warn, #EF6C00)" />
                <Row label={isPt ? 'Gasolina' : 'Carburant'} value={montantOuTiret(postesDe(selected).carburant, ' €')} color="var(--tv-warn, #EF6C00)" />
                <Row label={isPt ? 'Portagens' : 'Péages'} value={montantOuTiret(postesDe(selected).peages, ' €')} color="var(--tv-warn, #EF6C00)" />
                <Row label={isPt ? 'Outras desp.' : 'Autres dép.'} value={`${fmt(postesDe(selected).autres, dl)} €`} color="var(--tv-text-secondary, #666)" />
                <div style={{ borderTop: '2px solid var(--tv-border, #E8E8E8)', marginTop: 8, paddingTop: 8 }}>
                  <Row label={isPt ? 'LUCRO LÍQUIDO' : 'BÉNÉFICE NET'} value={`${fmt(selected.benefice_net, dl)} €`}
                    color={selected.benefice_net >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)'} bold />
                </div>
                <div className={isV5 ? "v5-kpi" : "v22-kpi"} style={{ marginTop: 12, textAlign: 'center', padding: 12 }}>
                  <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"} style={{ color: selected.benefice_par_homme_jour >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                    {fmtDec(selected.benefice_par_homme_jour, dl)} &euro;
                  </div>
                  <div className={isV5 ? "v5-kpi-s" : "v22-kpi-sub"}>/ {isPt ? 'homem' : 'homme'} / {isPt ? 'dia' : 'jour'}</div>
                </div>
                <div className={isV5 ? "v5-al err" : "v22-alert v22-alert-red"} style={{ marginTop: 8 }}>
                  <AlertTriangle size={14} />{isPt ? 'Perda por dia de atraso' : 'Perte par jour de retard'}: <strong>-{fmt(selected.perte_par_jour_retard, dl)} &euro;</strong>
                </div>
              </div>
              <div className={isV5 ? "v5-card" : "v22-card"}>
                <div className={isV5 ? "v5-st" : "v22-section-title"}><SlidersHorizontal size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />{isPt ? 'Simulador' : 'Simulateur'}</div>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label className={isV5 ? "v5-fl" : "v22-form-label"}><Calendar size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{isPt ? 'Dias de atraso' : 'Jours de retard'}: <strong>{simDays}</strong></label>
                  <input type="range" min={0} max={60} value={simDays} onChange={e => setSimDays(Number(e.target.value))} style={{ width: '100%' }} />
                </div>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label className={isV5 ? "v5-fl" : "v22-form-label"}><HardHat size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{isPt ? 'Operários adicionais' : 'Ouvriers en plus'}: <strong>+{simWorkers}</strong></label>
                  <input type="range" min={0} max={10} value={simWorkers} onChange={e => setSimWorkers(Number(e.target.value))} style={{ width: '100%' }} />
                </div>
                {simResult && (simDays > 0 || simWorkers > 0) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {simDays > 0 && (
                      <div className={isV5 ? "v5-al err" : "v22-alert v22-alert-red"}>
                        {simDays}{isPt ? ' dias de atraso = ' : 'j retard = '}<strong>-{fmt(simResult.perteRetard, dl)} &euro;</strong>
                      </div>
                    )}
                    {simWorkers > 0 && (
                      <div className={isV5 ? "v5-al warn" : "v22-alert v22-alert-amber"}>
                        +{simWorkers} {isPt ? 'operários' : 'ouvriers'} = <strong>-{fmt(simResult.coutOuvriers, dl)} &euro;</strong>
                      </div>
                    )}
                    <div className={isV5 ? "v5-kpi" : "v22-kpi"} style={{ textAlign: 'center', background: simResult.benefice >= 0 ? 'var(--tv-green-light, #E8F5E9)' : 'var(--tv-red-bg, #FFEBEE)', padding: 16 }}>
                      <div style={{ fontSize: 12 }}>{isPt ? 'Novo lucro' : 'Nouveau bénéfice'}</div>
                      <div className={isV5 ? "v5-kpi-v" : "v22-kpi-value"} style={{ color: simResult.benefice >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                        {fmt(simResult.benefice, dl)} &euro;
                      </div>
                      <div className={isV5 ? "v5-kpi-s" : "v22-kpi-sub"}>{isPt ? 'Margem' : 'Marge'}: {simResult.marge.toFixed(1)}%</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* AI Chat box */}
          {data.length > 0 && (
            <div className={isV5 ? "v5-card" : "v22-card"} style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', background: 'var(--tv-card-bg, #FAFAFA)', borderBottom: '1px solid var(--tv-border, #E8E8E8)' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--v5-primary-yellow)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>
                  <Brain size={14} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12 }}>{isPt ? 'Léa' : 'Léa BTP'}</div>
                  <div className="compta-lea-role" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>{isPt ? 'Agente IA de contabilidade' : 'Agent IA Comptabilité'}</div>
                </div>
              </div>
              <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {totals.cout / totals.ca > 0.3 && totals.ca > 0 && (
                  <div className="lea-bulle" style={{ background: 'var(--tv-info-bg, #E3F2FD)', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: 'var(--tv-info, #1565C0)' }}>
                    {isPt
                      ? `A subempreitada representa ${Math.round(totals.cout / totals.ca * 100)}% da faturação.`
                      : `Votre sous-traitance représente ${Math.round(totals.cout / totals.ca * 100)}% du CA — pensez à l'autoliquidation TVA.`}
                  </div>
                )}
                {chantierProfits.filter(c => c.status === 'loss').length > 0 && (
                  <div className="lea-bulle" style={{ background: 'var(--tv-red-bg, #FFEBEE)', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: 'var(--tv-red, #C62828)' }}>
                    {isPt
                      ? `${chantierProfits.filter(c => c.status === 'loss').length} obra(s) em prejuízo. Reveja os custos.`
                      : `${chantierProfits.filter(c => c.status === 'loss').length} chantier(s) en perte. Revoyez les coûts.`}
                  </div>
                )}
                {totals.marge < (settings.objectif_marge_pct || 20) && totals.ca > 0 && (
                  <div className="lea-bulle" style={{ background: 'var(--tv-warn-bg, #FFF3E0)', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: 'var(--tv-warn-ink, #EF6C00)' }}>
                    {isPt
                      ? `Margem (${totals.marge.toFixed(1)}%) abaixo do objetivo. Controle os custos dos materiais.`
                      : `Marge (${totals.marge.toFixed(1)}%) en dessous de l'objectif. Surveillez les coûts matériaux.`}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Row({ label, value, color, bold }: { label: string; value: string; color?: string; bold?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '3px 0' }}>
      <span style={{ fontSize: 12, color: 'var(--tv-text-secondary, #666)' }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: bold ? 700 : 600, color: color || 'var(--tv-text, #1a1a1a)' }}>{value}</span>
    </div>
  )
}
