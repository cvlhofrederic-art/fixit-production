'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import { useLocale } from '@/lib/i18n/context'
import RapportPDFPreview from '@/components/dashboard/rapports/RapportPDFPreview'
import RapportTableRow from '@/components/dashboard/rapports/RapportTableRow'
import type { DocumentALier } from '@/components/dashboard/rapports/document-lie'
import { useRapports } from '@/hooks/dashboard/useRapports'
import type { RapportIntervention, StatutRapport } from '@/lib/rapports-intervention'
import { useThemeVars } from './useThemeVars'
import type { Artisan, Service, Booking } from '@/lib/types'

/* ══════════ RAPPORTS D'INTERVENTION ══════════ */

export default function RapportsSection({ artisan, bookings, services, onNavigate, orgRole, savedDocuments }: {
  artisan: Artisan | null
  bookings: Booking[]
  services: Service[]
  onNavigate?: (page: string) => void
  orgRole?: string
  /**
   * Devis et factures du tableau de bord. Pour un salarié invité d'une société, ce sont ceux de la SOCIÉTÉ, lus par
   * le serveur : son propre stockage ne contient que ses brouillons, et le sélecteur « lier à un document » ne lui
   * proposait donc rien — pas plus que le libellé du document lié dans la liste et dans le PDF.
   */
  savedDocuments?: readonly DocumentALier[]
}) {
  const locale = useLocale()
  const isPt = locale === 'pt'
  // Vocabulaire propre aux sociétés de construction (« relatório de obra ») : réservé au BTP en portugais.
  const isBtp = orgRole === 'pro_societe'
  // Séparateur des listes déroulantes : pas de tiret cadratin dans les textes portugais.
  const sep = isPt ? ' · ' : ' — '
  const isV5 = orgRole === 'pro_societe' || orgRole === 'artisan'
  const tv = useThemeVars(isV5)
  const dateFmtLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const pdfRef = useRef<HTMLDivElement>(null)
  const [previewRapport, setPreviewRapport] = useState<RapportIntervention | null>(null)
  const [importSource, setImportSource] = useState<'intervention' | 'mission'>('intervention')
  const [showPhotoPicker, setShowPhotoPicker] = useState(false)
  // ── Import depuis base client ──
  const [showClientImport, setShowClientImport] = useState(false)

  // Toute la logique (lecture, saisie, imports, écritures, PDF) est dans useRapports, partagée avec l'écran du design
  // final ; cet écran-ci garde ses noms d'avant.
  const {
    rapports, documentsParId, relatorioTecnico, interventions, documentsProposes, formulaireComplet,
    formulaireOuvert: showForm, idModifie: editingId, formulaire: form,
    ouvrirNouveau: openNew, ouvrirRapport: openEdit, fermerFormulaire, saisir, ajouterLigne, modifierLigne, retirerLigne,
    clientsConnus: knownClients, suggestionsClient: clientSuggestions, saisirClient: handleClientNameChange,
    choisirClient: selectClientSuggestion, fermerSuggestionsClient,
    suggestionsMotif: motifSuggestions, saisirMotif: handleMotifChange, choisirMotif: selectMotifSuggestion, fermerSuggestionsMotif,
    importerIntervention, importEnCours: linkingBooking, missions: availableMissions, importerMission: linkMission,
    photos: availablePhotos, photosEnLecture: photosLoading, chargerPhotos, photosLiees: linkedPhotos, basculerPhoto: togglePhotoLink,
    enregistrer, supprimer, marquerEnvoye, telechargerPdf, pdfEnCours: pdfLoading,
  } = useRapports({ artisan, bookings, services, orgRole, documents: savedDocuments })

  const saveForm = () => {
    void enregistrer()
    fermerFormulaire()
  }

  const deleteRapport = (id: string) => {
    if (confirm(isPt ? 'Eliminar este relatório?' : 'Supprimer ce rapport ?')) void supprimer(id)
  }

  const handleGeneratePDF = async (r: RapportIntervention) => {
    await telechargerPdf(r)
    setPreviewRapport(null)
  }

  // Type d'un document proposé à la liaison.
  const nomDevis = isPt ? 'Orçamento' : 'Devis'
  const nomFacture = isPt ? 'Fatura' : 'Facture'

  const fv = (v: string | undefined) => v || ''

  return (
    <div className={isV5 ? 'v5-fade' : ''}>
      {/* ── Header ── */}
      <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'} style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <h1 className={isV5 ? '' : 'v22-page-title'}>{isPt ? (isBtp ? 'Relatórios de obra' : 'Relatórios de intervenção') : <>Rapports d&apos;Intervention</>}</h1>
          <p className={isV5 ? '' : 'v22-page-sub'}>{isPt ? (isBtp ? 'Relatórios e diário de obra associados às suas intervenções' : 'Relatórios associados às suas intervenções') : 'Compte-rendus BTP, liés à vos interventions'}</p>
        </div>
        <button onClick={openNew} className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}>
          {isPt ? '+ Novo relatório' : '+ Nouveau rapport'}
        </button>
      </div>

      {/* ── Form Modal ── */}
      {showForm && (
      <div className={isV5 ? 'v5-modal-ov show' : 'v22-modal-overlay open'}>
        {showForm && (
          <div className={isV5 ? 'v5-modal' : 'v22-modal v22-modal--tall'} style={{ maxWidth: '720px' }}>
            <div className={isV5 ? 'v5-modal-h' : 'v22-modal-head'}>
              <span className={isV5 ? 'v5-modal-t' : 'v22-modal-title'}>
                {isPt
                  ? (editingId ? 'Editar relatório' : (isBtp ? 'Novo relatório de obra' : 'Novo relatório de intervenção'))
                  : (editingId ? 'Modifier le rapport' : 'Nouveau rapport d\'intervention')}
              </span>
              <span className="v22-ref">{fv(form.rapportNumber)}</span>
              <button onClick={fermerFormulaire} className="v22-modal-close">✕</button>
            </div>

            <div className={isV5 ? '' : 'v22-modal-body'}>
              {/* Liaison intervention / mission */}
              <div className={isV5 ? 'v5-card' : 'v22-card'}>
                <div className={isV5 ? '' : 'v22-card-head'}>
                  <span className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Importação rápida: pré-preencher a partir de' : 'Import rapide : pre-remplir depuis'}</span>
                </div>
                <div className={isV5 ? '' : 'v22-card-body'} style={{ padding: '14px' }}>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                    <button
                      onClick={() => setImportSource('intervention')}
                      className={importSource === 'intervention' ? (isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary') : (isV5 ? 'v5-btn' : 'v22-btn')}
                      style={{ flex: 1 }}
                    >
                      {isPt ? 'Intervenção de cliente' : 'Intervention client'}
                    </button>
                    <button
                      onClick={() => setImportSource('mission')}
                      className={importSource === 'mission' ? (isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary') : (isV5 ? 'v5-btn' : 'v22-btn')}
                      style={{ flex: 1 }}
                    >
                      {isPt ? 'Missão de condomínio / gestor' : 'Mission syndic / pro'}
                    </button>
                  </div>

                  {importSource === 'intervention' ? (
                    <select
                      onChange={e => void importerIntervention(e.target.value)}
                      defaultValue=""
                      className={isV5 ? 'v5-fi' : 'v22-form-input'}
                      disabled={linkingBooking}
                    >
                      <option value="">{isPt
                        ? (linkingBooking ? 'A carregar os dados do cliente...' : 'Selecione uma intervenção para pré-preencher...')
                        : (linkingBooking ? 'Chargement des donnees client...' : 'Selectionner une intervention pour pre-remplir...')}</option>
                      {interventions.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.booking_date} {b.booking_time?.substring(0, 5)}{sep}{b.services?.name || (isPt ? 'Intervenção' : 'Intervention')}{sep}{b.address || (isPt ? 'Morada não definida' : 'Adresse non definie')}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <select
                        onChange={e => linkMission(e.target.value)}
                        defaultValue=""
                        className={isV5 ? 'v5-fi' : 'v22-form-input'}
                      >
                        <option value="">{isPt ? 'Selecione uma missão para pré-preencher...' : 'Selectionner une mission pour pre-remplir...'}</option>
                        {availableMissions.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.source === 'syndic' ? '🏛️' : '🏢'} {m.titre || m.type || (isPt ? 'Missão' : 'Mission')}{sep}{m.immeuble || m.locataire || 'N/D'}{sep}{m.dateIntervention || m.date || (isPt ? 'Data N/D' : 'Date N/D')}
                            {m.priorite === 'urgente' ? (isPt ? ' ⚠️ URGENTE' : ' ⚠️ URGENT') : ''}
                          </option>
                        ))}
                      </select>
                      {availableMissions.length === 0 && (
                        <p className={isV5 ? '' : 'v22-card-meta'} style={{ marginTop: '8px', fontStyle: 'italic' }}>{isPt
                          ? 'Nenhuma missão disponível. As missões aparecem aqui a partir das suas ordens de missão ou das missões do gestor.'
                          : 'Aucune mission disponible. Les missions apparaissent ici depuis vos Ordres de Mission ou missions gestionnaire.'}</p>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Ref. devis / facture + statut */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Associar a um orçamento / fatura' : 'Lier a un Devis / Facture'}</label>
                  <select
                    value={fv(form.refDevisFact)}
                    onChange={e => saisir({ refDevisFact: e.target.value })}
                    className={isV5 ? 'v5-fi' : 'v22-form-input'}
                  >
                    <option value="">{isPt ? 'Nenhum documento associado' : 'Aucun document lie'}</option>
                    {documentsProposes.map(d => (
                      <option key={d.id || d.docNumber} value={d.docNumber}>
                        {d.docNumber}{sep}{d.clientName || (isPt ? 'Cliente' : 'Client')}{sep}{d.docType === 'devis' ? nomDevis : nomFacture}
                      </option>
                    ))}
                  </select>
                  <input type="text" value={fv(form.refDevisFact)} onChange={e => saisir({ refDevisFact: e.target.value })}
                    placeholder={isPt ? 'Ou introduza manualmente: DEV-2026-001' : 'Ou saisir manuellement : DEV-2026-001'}
                    className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ marginTop: '6px' }} />
                </div>
                <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Estado' : 'Statut'}</label>
                  <select value={fv(form.status)} onChange={e => saisir({ status: e.target.value as StatutRapport })}
                    className={isV5 ? 'v5-fi' : 'v22-form-input'}>
                    <option value="termine">{isPt ? 'Concluído' : 'Terminé'}</option>
                    <option value="en_cours">{isPt ? 'Em curso' : 'En cours'}</option>
                    <option value="a_reprendre">{isPt ? 'A retomar' : 'À reprendre'}</option>
                    <option value="sous_garantie">{isPt ? 'Em garantia' : 'Sous garantie'}</option>
                  </select>
                </div>
              </div>

              {/* Section Client */}
              <div className={isV5 ? 'v5-card' : 'v22-card'}>
                <div className={isV5 ? '' : 'v22-card-head'} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Cliente' : 'Client'}</span>
                  <button
                    onClick={() => setShowClientImport(!showClientImport)}
                    className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}
                    style={{ fontSize: 11 }}
                  >
                    {isPt
                      ? (showClientImport ? 'Fechar' : '📥 Importar da base de clientes')
                      : (showClientImport ? 'Fermer' : '📥 Importer depuis base client')}
                  </button>
                </div>
                <div className={isV5 ? '' : 'v22-card-body'} style={{ padding: '14px' }}>
                  {/* Import depuis base client */}
                  {showClientImport && (
                    <div className="astuce" style={{ marginBottom: 12, padding: '10px 12px', background: isV5 ? '#FFFBEB' : '#F9FAFB', borderRadius: 6, border: `1px solid ${isV5 ? '#FDE68A' : '#E5E7EB'}` }}>
                      <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>{isPt ? 'Selecione um cliente:' : 'Selectionner un client :'}</div>
                      {knownClients.length === 0 ? (
                        <p style={{ fontSize: 11, color: 'var(--tv-text-secondary, #999)', fontStyle: 'italic' }}>{isPt
                          ? 'Nenhum cliente na base. Adicione clientes na secção Clientes ou no Portal cliente.'
                          : 'Aucun client dans la base. Ajoutez des clients via la section Base clients ou le Portail client.'}</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 180, overflowY: 'auto' }}>
                          {knownClients.map((c, i) => (
                            <button
                              key={i}
                              onClick={() => {
                                selectClientSuggestion(c)
                                setShowClientImport(false)
                              }}
                              className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}
                              style={{ textAlign: 'left', justifyContent: 'flex-start', padding: '8px 10px', fontSize: 11 }}
                            >
                              <div><strong>{c.name}</strong></div>
                              <div style={{ color: 'var(--tv-text-mid, #888)', fontSize: 10 }}>
                                {[c.phone, c.email, c.address].filter(Boolean).join(' · ') || (isPt ? 'Sem contactos' : 'Pas de coordonnees')}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div className={isV5 ? 'v5-fg' : 'v22-form-group'} style={{ position: 'relative' }}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Nome / Denominação social *' : 'Nom / Raison sociale *'}</label>
                      <input type="text" value={fv(form.clientName)} onChange={e => handleClientNameChange(e.target.value)}
                        onBlur={() => setTimeout(fermerSuggestionsClient, 200)}
                        placeholder={isPt ? 'João Silva' : 'Jean Dupont'} className={isV5 ? 'v5-fi' : 'v22-form-input'} autoComplete="off" />
                      {clientSuggestions.length > 0 && (
                        <div className="liste-suggestions" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 9999, background: tv.surface, border: `1px solid ${tv.border}`, borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.15)', maxHeight: 180, overflowY: 'auto' }}>
                          {clientSuggestions.map((c, i) => (
                            <button key={i} onMouseDown={() => selectClientSuggestion(c)}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--v22-bg)] transition" style={{ borderBottom: `1px solid ${tv.border}` }}>
                              <div style={{ fontWeight: 600 }}>{c.name}</div>
                              {c.phone && <div className="rap-sugg-tel" style={{ color: tv.textMuted, fontSize: 10 }}>{c.phone}</div>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Telefone' : 'Telephone'}</label>
                      <input type="tel" value={fv(form.clientPhone)} onChange={e => saisir({ clientPhone: e.target.value })}
                        placeholder={isPt ? '912 345 678' : '06 00 00 00 00'} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                    </div>
                    <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>Email</label>
                      <input type="email" value={fv(form.clientEmail)} onChange={e => saisir({ clientEmail: e.target.value })}
                        placeholder={isPt ? 'cliente@example.com' : 'client@example.com'} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                    </div>
                    <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Morada do cliente' : 'Adresse client'}</label>
                      <input type="text" value={fv(form.clientAddress)} onChange={e => saisir({ clientAddress: e.target.value })}
                        placeholder={isPt ? 'Rua das Flores, 12, 4050-...' : '12 rue de la Paix, 13600...'} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section Intervention */}
              <div className={isV5 ? 'v5-card' : 'v22-card'}>
                <div className={isV5 ? '' : 'v22-card-head'}>
                  <span className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Detalhes da intervenção' : <>Details de l&apos;intervention</>}</span>
                </div>
                <div className={isV5 ? '' : 'v22-card-body'} style={{ padding: '14px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                    <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Data *' : 'Date *'}</label>
                      <input type="date" value={fv(form.interventionDate)} onChange={e => saisir({ interventionDate: e.target.value })}
                        className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                    </div>
                    <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Hora de início' : 'Heure debut'}</label>
                      <input type="time" value={fv(form.startTime)} onChange={e => saisir({ startTime: e.target.value })}
                        className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                    </div>
                    <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Hora de fim' : 'Heure fin'}</label>
                      <input type="time" value={fv(form.endTime)} onChange={e => saisir({ endTime: e.target.value })}
                        className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                    </div>
                  </div>
                  <div className={isV5 ? 'v5-fg' : 'v22-form-group'} style={{ marginBottom: '10px' }}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Morada da obra (se diferente da do cliente)' : 'Adresse du chantier (si differente du client)'}</label>
                    <input type="text" value={fv(form.siteAddress)} onChange={e => saisir({ siteAddress: e.target.value })}
                      placeholder={isPt ? 'Morada da intervenção...' : "Adresse d'intervention..."} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
                  </div>
                  <div className={isV5 ? 'v5-fg' : 'v22-form-group'} style={{ position: 'relative' }}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Motivo / Descrição do problema *' : 'Motif / Description du probleme *'}</label>
                    <textarea value={fv(form.motif)} onChange={e => handleMotifChange(e.target.value)}
                      onBlur={() => setTimeout(fermerSuggestionsMotif, 200)}
                      rows={2} placeholder={isPt ? 'Fuga debaixo do lava-loiça da cozinha, substituição de torneira avariada...' : 'Fuite sous evier cuisine, remplacement robinet defectueux...'}
                      className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ resize: 'none' }} />
                    {motifSuggestions.length > 0 && (
                      <div className="liste-suggestions" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 9999, background: tv.surface, border: `1px solid ${tv.border}`, borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.15)', maxHeight: 160, overflowY: 'auto' }}>
                        {motifSuggestions.map((m, i) => (
                          <button key={i} onMouseDown={() => selectMotifSuggestion(m)}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--v22-bg)] transition" style={{ borderBottom: `1px solid ${tv.border}` }}>
                            {m.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Travaux realises */}
              <div className={isV5 ? 'v5-card' : 'v22-card'}>
                <div className={isV5 ? '' : 'v22-card-head'} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Trabalhos realizados' : 'Travaux realises'}</span>
                  <button onClick={() => ajouterLigne('travaux')}
                    className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}>
                    {isPt ? '+ Adicionar' : '+ Ajouter'}
                  </button>
                </div>
                <div className={isV5 ? '' : 'v22-card-body'} style={{ padding: '14px' }}>
                  {(form.travaux || ['']).map((t, i) => (
                    <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '6px', alignItems: 'center' }}>
                      <span className={isV5 ? '' : 'v22-card-meta'}>✓</span>
                      <input type="text" value={t} onChange={e => modifierLigne('travaux', i, e.target.value)}
                        placeholder={isPt ? 'Remoção e substituição da torneira misturadora...' : 'Depose et remplacement du robinet mitigeur...'}
                        className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ flex: 1 }} />
                      {(form.travaux || []).length > 1 && (
                        <button onClick={() => retirerLigne('travaux', i)}
                          className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} style={{ color: tv.red }}>✕</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Materiaux */}
              <div className={isV5 ? 'v5-card' : 'v22-card'}>
                <div className={isV5 ? '' : 'v22-card-head'} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Materiais utilizados' : 'Materiaux utilises'}</span>
                  <button onClick={() => ajouterLigne('materiaux')}
                    className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}>
                    {isPt ? '+ Adicionar' : '+ Ajouter'}
                  </button>
                </div>
                <div className={isV5 ? '' : 'v22-card-body'} style={{ padding: '14px' }}>
                  {(form.materiaux || ['']).map((m, i) => (
                    <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '6px', alignItems: 'center' }}>
                      <span className={isV5 ? '' : 'v22-card-meta'}>{isPt ? '•' : '—'}</span>
                      <input type="text" value={m} onChange={e => modifierLigne('materiaux', i, e.target.value)}
                        placeholder={isPt ? 'Torneira misturadora Grohe (1 un.), vedante 3/4 (2 un.)...' : 'Robinet mitigeur Grohe (1u), Joint 3/4 (2u)...'}
                        className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ flex: 1 }} />
                      {(form.materiaux || []).length > 1 && (
                        <button onClick={() => retirerLigne('materiaux', i)}
                          className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} style={{ color: tv.red }}>✕</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Observations + Recommandations */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Observações' : 'Observations'}</label>
                  <textarea value={fv(form.observations)} onChange={e => saisir({ observations: e.target.value })}
                    rows={3} placeholder={isPt ? 'Constatações no local, estado do material existente...' : 'Constatations sur place, etat du materiel existant...'}
                    className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ resize: 'none' }} />
                </div>
                <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Recomendações' : 'Recommandations'}</label>
                  <textarea value={fv(form.recommendations)} onChange={e => saisir({ recommendations: e.target.value })}
                    rows={3} placeholder={isPt ? 'Trabalhos complementares aconselhados, prazo de revisão...' : 'Travaux complementaires conseilles, delai de revision...'}
                    className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ resize: 'none' }} />
                </div>
              </div>

              {/* Photos Chantier liees */}
              <div className={isV5 ? 'v5-card' : 'v22-card'}>
                <div className={isV5 ? '' : 'v22-card-head'} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Fotos da obra' : 'Photos Chantier'}</span>
                  <button
                    type="button"
                    onClick={() => { setShowPhotoPicker(!showPhotoPicker); if (!showPhotoPicker && availablePhotos.length === 0) void chargerPhotos() }}
                    className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}
                    disabled={photosLoading}
                  >
                    {photosLoading ? (isPt ? 'A carregar...' : 'Chargement...') : showPhotoPicker ? (locale === 'pt' ? '✕ Fechar' : '✕ Fermer') : (locale === 'pt' ? '+ Adicionar fotos' : '+ Ajouter des photos')}
                  </button>
                </div>
                <div className={isV5 ? '' : 'v22-card-body'} style={{ padding: '14px' }}>
                  {/* Photos deja liees */}
                  {linkedPhotos.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                      {linkedPhotos.map(photoId => {
                        const photo = availablePhotos.find(p => p.id === photoId)
                        return (
                          <div key={photoId} style={{ position: 'relative' }}>
                            {photo ? (
                              <Image className="encadre-doux" src={photo.url || ''} alt={isPt ? 'Foto da obra' : 'Photo chantier'} width={80} height={80} style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: '6px', border: `2px solid ${tv.green}` }} unoptimized />
                            ) : (
                              <div className="encadre-doux" style={{ width: '80px', height: '80px', background: tv.bg, borderRadius: '6px', border: `2px solid ${tv.green}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', color: tv.textMuted }}>📸</div>
                            )}
                            <button
                              type="button"
                              onClick={() => togglePhotoLink(photoId)}
                              style={{ position: 'absolute', top: '-6px', right: '-6px', background: tv.red, color: '#fff', borderRadius: '50%', width: '18px', height: '18px', fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer' }}
                            >
                              ✕
                            </button>
                            {photo?.lat && photo?.lng && (
                              <div className="pastille-ronde pastille-bloc" style={{ position: 'absolute', bottom: '2px', left: '2px', background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: '8px', padding: '1px 4px', borderRadius: '3px' }}>GPS</div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {linkedPhotos.length === 0 && !showPhotoPicker && (
                    <p className={isV5 ? '' : 'v22-card-meta'} style={{ fontStyle: 'italic' }}>{isPt
                      ? 'Nenhuma foto associada. Adicione fotos da obra para as incluir no relatório.'
                      : 'Aucune photo liee. Ajoutez des photos chantier pour les inclure dans le rapport.'}</p>
                  )}

                  {/* Picker — grille de photos disponibles */}
                  {showPhotoPicker && (
                    <div className="encadre-doux" style={{ background: tv.bg, borderRadius: '6px', padding: '10px', marginTop: '8px' }}>
                      {photosLoading ? (
                        <div className={isV5 ? '' : 'v22-card-meta'} style={{ textAlign: 'center', padding: '16px' }}>{isPt ? 'A carregar as fotos...' : 'Chargement des photos...'}</div>
                      ) : availablePhotos.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '16px' }}>
                          <div style={{ fontSize: '24px', marginBottom: '4px' }}>📸</div>
                          <p className={isV5 ? '' : 'v22-card-meta'}>{isPt ? 'Nenhuma foto da obra disponível' : 'Aucune photo chantier disponible'}</p>
                          <p className={isV5 ? '' : 'v22-card-meta'} style={{ marginTop: '2px' }}>{isPt ? 'Tire fotos a partir da aplicação móvel' : <>Prenez des photos depuis l&apos;app mobile</>}</p>
                        </div>
                      ) : (
                        <>
                          <p className={isV5 ? '' : 'v22-card-meta'} style={{ marginBottom: '8px' }}>{isPt ? 'Clique para selecionar / desmarcar:' : 'Cliquez pour selectionner / deselectionner :'}</p>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '6px', maxHeight: '192px', overflowY: 'auto' }}>
                            {availablePhotos.map(photo => {
                              const isLinked = linkedPhotos.includes(photo.id)
                              return (
                                <button
                                  type="button"
                                  key={photo.id}
                                  className="encadre-doux"
                                  onClick={() => togglePhotoLink(photo.id)}
                                  style={{ position: 'relative', borderRadius: '6px', overflow: 'hidden', border: isLinked ? `2px solid ${tv.green}` : `2px solid ${tv.border}`, cursor: 'pointer', padding: 0, background: 'none' }}
                                >
                                  <Image src={photo.url || ''} alt="" width={100} height={64} style={{ width: '100%', height: '64px', objectFit: 'cover', display: 'block' }} unoptimized />
                                  {isLinked && (
                                    <div style={{ position: 'absolute', inset: 0, background: 'rgba(34,197,94,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                      <span style={{ background: tv.green, color: '#fff', borderRadius: '50%', width: '22px', height: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold' }}>✓</span>
                                    </div>
                                  )}
                                  <div className="rap-photo-date" style={{ fontSize: '8px', color: tv.textMuted, padding: '2px 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {new Date(photo.taken_at).toLocaleDateString(dateFmtLocale)}
                                  </div>
                                </button>
                              )
                            })}
                          </div>
                          <p className={isV5 ? '' : 'v22-card-meta'} style={{ marginTop: '8px', textAlign: 'right' }}>{isPt
                            ? <>{linkedPhotos.length} foto{linkedPhotos.length > 1 ? 's' : ''} selecionada{linkedPhotos.length > 1 ? 's' : ''}</>
                            : <>{linkedPhotos.length} photo{linkedPhotos.length > 1 ? 's' : ''} selectionnee{linkedPhotos.length > 1 ? 's' : ''}</>}</p>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className={isV5 ? '' : 'v22-modal-foot'}>
              <button onClick={fermerFormulaire} className={isV5 ? 'v5-btn' : 'v22-btn'} style={{ flex: 1 }}>
                {isPt ? 'Cancelar' : 'Annuler'}
              </button>
              <button onClick={saveForm} disabled={!formulaireComplet}
                className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} style={{ flex: 1, opacity: formulaireComplet ? 1 : 0.5 }}>
                {isPt ? (editingId ? 'Atualizar' : 'Criar relatório') : (editingId ? 'Mettre a jour' : 'Creer le rapport')}
              </button>
            </div>
          </div>
        )}
      </div>
      )}

      {/* ── Compteurs ── */}
      {rapports.length > 0 && (
        <div className={isV5 ? 'v5-kpi-g' : 'v22-stats'} style={isV5 ? { gridTemplateColumns: 'repeat(3, 1fr)' } : undefined}>
          <div className={isV5 ? 'v5-kpi' : 'v22-stat'}>
            <div className={isV5 ? 'v5-kpi-l' : 'v22-stat-label'}>{isPt ? 'Total de relatórios' : 'Total rapports'}</div>
            <div className={isV5 ? 'v5-kpi-v' : 'v22-stat-val'}>{rapports.length}</div>
          </div>
          <div className={isV5 ? 'v5-kpi' : 'v22-stat'} style={isV5 ? { borderLeft: '3px solid #4CAF50' } : undefined}>
            <div className={isV5 ? 'v5-kpi-l' : 'v22-stat-label'}>{isPt ? 'Enviados' : 'Envoyés'}</div>
            <div className={isV5 ? 'v5-kpi-v' : 'v22-stat-val'} style={{ color: 'var(--tv-text, #4CAF50)' }}>{rapports.filter(r => r.sentStatus === 'envoye').length}</div>
          </div>
          <div className={isV5 ? 'v5-kpi' : 'v22-stat'} style={isV5 ? { borderLeft: '3px solid #FF9800' } : undefined}>
            <div className={isV5 ? 'v5-kpi-l' : 'v22-stat-label'}>{isPt ? 'Não enviados' : 'Non envoyés'}</div>
            <div className={isV5 ? 'v5-kpi-v' : 'v22-stat-val'} style={{ color: 'var(--tv-text, #FF9800)' }}>{rapports.filter(r => r.sentStatus !== 'envoye').length}</div>
          </div>
        </div>
      )}

      {/* ── Rapport list ── */}
      <div style={{ padding: '14px' }}>
        {rapports.length === 0 ? (
          <div className={isV5 ? 'v5-card etat-vide' : 'v22-card'} style={{ textAlign: 'center', padding: '48px 16px' }}>
            <div className="etat-vide-ic" style={{ fontSize: '48px', marginBottom: '12px' }}>📋</div>
            <div className={isV5 ? 'v5-st etat-vide-t' : 'v22-card-title'} style={{ marginBottom: '6px' }}>{isPt ? 'Sem relatórios' : 'Aucun rapport'}</div>
            <p className={isV5 ? '' : 'v22-card-meta'} style={{ marginBottom: '16px' }}>{isPt
              ? (isBtp ? 'Crie o seu primeiro relatório de obra' : 'Crie o seu primeiro relatório de intervenção')
              : <>Creez votre premier rapport d&apos;intervention BTP</>}</p>
            <button onClick={openNew} className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}>
              {isPt ? 'Criar relatório' : 'Creer un rapport'}
            </button>
          </div>
        ) : (
          <div className={isV5 ? 'v5-card' : 'v22-card'}>
            <div className={isV5 ? '' : 'v22-card-head'}>
              <span className={isV5 ? 'v5-st' : 'v22-card-title'}>{isPt ? 'Relatórios' : 'Rapports'} ({rapports.length})</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{isPt ? 'Ref.' : 'Ref'}</th>
                  <th>{isPt ? 'Cliente' : 'Client'}</th>
                  <th>{isPt ? 'Motivo' : 'Motif'}</th>
                  <th>{isPt ? 'Data' : 'Date'}</th>
                  <th style={{ textAlign: 'center' }}>{isPt ? 'Estado' : 'Statut'}</th>
                  <th style={{ textAlign: 'center' }}>{isPt ? 'Envio' : 'Envoi'}</th>
                  <th style={{ textAlign: 'right' }}>{isPt ? 'Ações' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {rapports.map(r => (
                  <RapportTableRow
                    key={r.id}
                    rapport={r}
                    artisanId={artisan?.id}
                    documentsParId={documentsParId}
                    orgRole={orgRole}
                    relatorioTecnico={relatorioTecnico}
                    dateFmtLocale={dateFmtLocale}
                    onEdit={openEdit}
                    onDelete={deleteRapport}
                    onGeneratePDF={handleGeneratePDF}
                    onMarkSent={id => void marquerEnvoye(id)}
                    pdfLoading={pdfLoading}
                    onNavigate={onNavigate}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Hidden PDF Template ── */}
      {previewRapport && (
        <RapportPDFPreview
          ref={pdfRef}
          previewRapport={previewRapport}
          availablePhotos={availablePhotos}
          artisanId={artisan?.id}
          documentsParId={documentsParId}
          orgRole={orgRole}
          dateFmtLocale={dateFmtLocale}
          onNavigate={onNavigate}
        />
      )}
    </div>
  )
}
