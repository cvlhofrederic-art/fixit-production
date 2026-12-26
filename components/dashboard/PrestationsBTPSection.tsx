'use client'

/**
 * PrestationsBTPSection — Catalogue de prestations + matériaux pour pro_societe BTP.
 *
 * Équivalent BTP de la section « Motifs » côté artisan : c'est le catalogue que
 * le client voit (prestations proposées, fourchettes de prix, unités).
 *
 * Deux catégories :
 * - Prestations (ce que le client voit) : ex « Dalle béton 55–75 € /m² »
 *   → fusion de l'ancien Corps d'état + Main d'œuvre. La main d'œuvre n'est pas
 *     un poste distinct : elle est incluse dans le prix vendu au client.
 * - Matériaux (gestion interne) : prix d'achat/vente par référence + fournisseur.
 *
 * Catalogue vierge à la création du compte, en France comme au Portugal (demande de Frédéric du 17/11/2026) :
 * aucune prestation ni aucun matériau d'exemple n'est proposé ni enregistré, la société saisit les siens. Un
 * catalogue déjà enregistré (y compris l'ancien catalogue d'exemple d'un compte créé avant) s'affiche tel quel ; la
 * société peut en retirer d'un clic les éléments d'exemple jamais modifiés (bouton « Retirer l'exemple », 20/11/2026).
 *
 * Prix fixe OU fourchette (ex : 35 € – 45 € /m²) — les prix BTP sont rarement figés.
 *
 * Lecture, saisie, enregistrement et publication sur la fiche publique : hooks/dashboard/usePrestationsBtp.ts, partagé avec
 * le design final. Il ne reste ici que l'affichage et le focus.
 */

import { useEffect, useRef } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { surActivationClavier } from '@/lib/a11y/activation-clavier'
import type { Artisan } from '@/lib/types'
import {
  libelleLot, prixAffiche, prixClientAffiche, suffixeUnite, uniteAffichee, UNITES_PRESTATIONS, type TypePrestation,
} from '@/lib/btp/prestations'
import { usePrestationsBtp } from '@/hooks/dashboard/usePrestationsBtp'

type OrgRole = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

interface PrestationsBTPSectionProps {
  artisan: Artisan
  orgRole?: OrgRole
  navigateTo?: (page: string) => void
}

/* ─────────────────────────── COMPOSANT ─────────────────────────── */
export default function PrestationsBTPSection({ artisan }: PrestationsBTPSectionProps) {
  const locale = useLocale()
  const isPt = locale === 'pt'
  const {
    tauxTva, vue: cat, changerVue: setCat, recherche: search, rechercher: setSearch, visibles: visible,
    lots: availableLots, lotActif: activeLot, changerLot: setActiveLot,
    saisie, ouvrirAjout: openCreate, ouvrirModification: openEdit, enregistrer, supprimer, exemple,
  } = usePrestationsBtp({ artisan, isPt })
  const {
    ouverte: modal, element: editing, champs: form, fourchetteVente: priceRange, fourchetteAchat: achatRange, etapes: localEtapes,
  } = saisie
  const { nombre: nbExemple, aConfirmer: confirmationExemple } = exemple

  // Le focus suit la question : sur « Annuler » quand elle s'ouvre, de retour sur « Retirer l'exemple » si on annule.
  const boutonRetirerExemple = useRef<HTMLButtonElement>(null)
  const boutonAnnulerExemple = useRef<HTMLButtonElement>(null)
  const boutonAjouter = useRef<HTMLButtonElement>(null)
  const focusRetourExemple = useRef(false)
  useEffect(() => {
    if (confirmationExemple) boutonAnnulerExemple.current?.focus()
    else if (focusRetourExemple.current) boutonRetirerExemple.current?.focus()
    focusRetourExemple.current = false
  }, [confirmationExemple])

  function retirerExemple() {
    // Rien de retiré : le focus revient à « Retirer l'exemple » ; retrait fait : il passe à « + Ajouter », le bandeau
    // disparaissant.
    focusRetourExemple.current = true
    void exemple.retirer(() => boutonAjouter.current?.focus())
  }

  const lotActif = availableLots.find((l) => l.key === activeLot)
  const currentLotLabel = lotActif ? libelleLot(lotActif, isPt) : ''

  /* ───────────── RENDU ───────────── */
  return (
    <div className="v5-fade">
      {/* Styles locaux (classes spécifiques à cette page) */}
      <style jsx>{`
        .prest-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem; flex-wrap: wrap; gap: .5rem; }
        .prest-cat-bar { display: flex; gap: 0; border: 1px solid #E0E0E0; border-radius: 5px; overflow: hidden; background: #fff; }
        .prest-cat-btn { padding: 5px 14px; font-size: 11px; font-weight: 600; cursor: pointer; border: none; background: none; color: #888; font-family: inherit; border-right: 1px solid #E0E0E0; transition: all .15s; letter-spacing: .2px; }
        .prest-cat-btn:last-child { border-right: none; }
        .prest-cat-btn.active { background: #1a1a1a; color: #fff; }
        .prest-cat-btn:hover:not(.active) { background: #F5F5F5; color: #444; }
        .prest-panel { animation: fadeIn .25s; }
        .prest-lot-tabs { display: flex; gap: 0; margin-bottom: .85rem; border-bottom: 2px solid #E8E8E8; flex-wrap: wrap; }
        .prest-lot-tab { padding: 6px 13px; font-size: 11px; font-weight: 500; cursor: pointer; border: none; background: none; color: #999; font-family: inherit; border-bottom: 2px solid transparent; margin-bottom: -2px; transition: all .15s; }
        .prest-lot-tab.active { color: var(--tv-primary, #FFA000); border-bottom-color: var(--tv-primary-border, #FFC107); font-weight: 600; }
        .prest-lot-tab:hover:not(.active) { color: #555; }
        .prest-tbl { width: 100%; border-collapse: collapse; }
        .prest-tbl thead th { text-align: left; padding: .45rem .6rem; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #999; letter-spacing: .3px; border-bottom: 2px solid #E8E8E8; background: #FAFAFA; }
        .prest-tbl td { padding: .45rem .6rem; border-bottom: 1px solid #F0F0F0; color: #444; vertical-align: middle; font-size: 12px; }
        .prest-tbl tr:hover td { background: #FAFAFA; }
        .prest-tbl td:first-child { font-weight: 500; color: #1a1a1a; }
        .prest-tbl .prix { font-weight: 700; color: var(--tv-primary, #F57C00); white-space: nowrap; }
        .prest-tbl .prix-achat { font-weight: 600; color: #1a1a1a; white-space: nowrap; }
        .prest-add-row { display: flex; align-items: center; gap: 6px; padding: .5rem .6rem; border-top: 1px solid #F0F0F0; font-size: 11px; color: #BBB; cursor: pointer; transition: color .15s; background: #fff; }
        .prest-add-row:hover { color: var(--tv-primary, #FFA000); }
        .prest-unit { display: inline-block; background: #F5F5F5; border-radius: 3px; padding: 1px 6px; font-size: 10px; font-weight: 600; color: #888; letter-spacing: .2px; }
        .prest-modal-ov { position: fixed; inset: 0; background: rgba(0,0,0,.4); z-index: 1000; display: flex; align-items: center; justify-content: center; }
        .prest-modal { background: #fff; border-radius: 8px; width: 92%; max-width: 560px; max-height: 85vh; overflow-y: auto; padding: 1.5rem; }
        .prest-modal h3 { font-size: 15px; font-weight: 600; margin-bottom: 1rem; }
        .prest-fg { margin-bottom: .85rem; }
        .prest-fg label { display: block; font-size: 11px; font-weight: 600; color: #555; margin-bottom: 4px; }
        .prest-fg input, .prest-fg select, .prest-fg textarea { width: 100%; padding: 7px 9px; border: 1px solid #E0E0E0; border-radius: 4px; font-size: 12px; font-family: inherit; box-sizing: border-box; }
        .prest-fg textarea { resize: vertical; min-height: 56px; line-height: 1.45; color: #1a1a1a; }
        .prest-fg input:focus, .prest-fg select:focus, .prest-fg textarea:focus { outline: none; border-color: var(--tv-primary, #FFC107); }
        /* Masquer les flèches spinner des inputs number */
        input[type="number"]::-webkit-outer-spin-button,
        input[type="number"]::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        input[type="number"] { -moz-appearance: textfield; appearance: textfield; }
        .prest-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: .65rem; }
        .prest-range-toggle { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: #666; cursor: pointer; margin-left: 8px; }
        .prest-price-block { border: 1px solid #E8E8E8; border-radius: 6px; padding: .65rem .75rem; margin-bottom: .75rem; background: #FAFAFA; }
        .prest-price-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: .5rem; font-size: 11px; font-weight: 600; color: #555; }
        .prest-footer { display: flex; justify-content: flex-end; gap: .5rem; margin-top: 1rem; padding-top: .85rem; border-top: 1px solid #F0F0F0; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>

      {/* Titre */}
      <div className="v5-pg-t">
        <h1>{isPt ? 'Serviços' : 'Prestations'}</h1>
        <p>{isPt ? 'Catálogo de serviços e materiais: é o que os seus clientes veem' : 'Catalogue de prestations et matériaux — c\'est ce que vos clients voient'}</p>
      </div>

      {/* Ancien catalogue d'exemple encore présent : retrait au clic, après confirmation (retirerExemple). */}
      {nbExemple > 0 && (
        <div className="v5-alert" style={{ marginBottom: 12, fontSize: 12, background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#334155', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6, flexWrap: 'wrap' }}>
          <span aria-hidden="true" style={{ fontSize: 14 }}>🧹</span>
          <span aria-live="polite" style={{ flex: 1, minWidth: 220 }}>{exemple.texte}</span>
          {confirmationExemple ? (
            <>
              <button type="button" className="v5-btn v5-btn-sm v5-btn-d" onClick={retirerExemple}>{isPt ? 'Confirmar' : 'Confirmer'}</button>
              <button type="button" ref={boutonAnnulerExemple} className="v5-btn v5-btn-sm" onClick={() => { focusRetourExemple.current = true; exemple.annuler() }}>{isPt ? 'Cancelar' : 'Annuler'}</button>
            </>
          ) : (
            <button type="button" ref={boutonRetirerExemple} className="v5-btn v5-btn-sm" onClick={exemple.demander}>{isPt ? 'Remover o exemplo' : 'Retirer l\'exemple'}</button>
          )}
        </div>
      )}

      {/* Barre haute : recherche + switch catégorie + bouton ajout */}
      <div className="prest-top">
        <div className="v5-search" style={{ margin: 0, flex: 1, minWidth: 220 }}>
          <input
            className="v5-search-in"
            placeholder={isPt ? 'Pesquisar um serviço, um material…' : 'Rechercher une prestation, un matériau…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: 320 }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem', flexWrap: 'wrap' }}>
          <div className="prest-cat-bar">
            <button className={`prest-cat-btn${cat === 'prest' ? ' active' : ''}`} onClick={() => setCat('prest')}>🏗️ {isPt ? 'Serviços' : 'Prestations'}</button>
            <button className={`prest-cat-btn${cat === 'mat' ? ' active' : ''}`} onClick={() => setCat('mat')}>🧱 {isPt ? 'Materiais' : 'Matériaux'}</button>
            <button className={`prest-cat-btn${cat === 'frais' ? ' active' : ''}`} onClick={() => setCat('frais')}>💰 {isPt ? 'Despesas diversas' : 'Frais divers'}</button>
          </div>
          <button ref={boutonAjouter} className="v5-btn v5-btn-p" onClick={openCreate}>+ {isPt ? 'Adicionar' : 'Ajouter'}</button>
        </div>
      </div>

      {/* PANEL : PRESTATIONS (avec sous-onglets par corps d'état) */}
      {cat === 'prest' && (
        <div className="prest-panel">
          <div className="prest-lot-tabs">
            {availableLots.map((lot) => (
              <button
                key={lot.key}
                className={`prest-lot-tab${activeLot === lot.key ? ' active' : ''}`}
                onClick={() => setActiveLot(lot.key)}
              >
                {libelleLot(lot, isPt)}
              </button>
            ))}
          </div>

          <div className="v5-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table className="prest-tbl">
              <thead>
                <tr>
                  <th>{isPt ? 'Serviço' : 'Prestation'}</th>
                  <th>{isPt ? 'Unidade' : 'Unité'}</th>
                  <th>{isPt ? 'Preço s/ IVA' : 'Prix HT'}</th>
                  <th>{isPt ? 'Preço c/ IVA' : 'Prix TTC'}</th>
                  <th style={{ textAlign: 'right' }}>{isPt ? 'Ações' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr><td className="etat-vide etat-vide-t" colSpan={5} style={{ textAlign: 'center', padding: '1.25rem', color: '#BBB' }}>{isPt ? 'Nenhum serviço neste lote.' : 'Aucune prestation dans ce lot.'}</td></tr>
                )}
                {visible.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td><span className="prest-unit">{uniteAffichee(p.unit, isPt)}</span></td>
                    <td className="prix">{prixAffiche(p.price, isPt)}{suffixeUnite(p.unit, isPt)}</td>
                    <td style={{ color: 'var(--tv-text-mid, #888)', fontSize: 11 }}>{prixClientAffiche(p.price, isPt, tauxTva)}{suffixeUnite(p.unit, isPt)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="v5-btn v5-btn-sm" onClick={() => openEdit(p)}>{isPt ? 'Editar' : 'Modifier'}</button>
                      <button className="v5-btn v5-btn-sm v5-btn-d" style={{ marginLeft: 4 }} onClick={() => supprimer(p.id)}>✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="prest-add-row" role="button" tabIndex={0} onClick={openCreate} onKeyDown={surActivationClavier(openCreate)}>＋ {isPt ? `Adicionar um serviço (${currentLotLabel})` : `Ajouter une prestation ${currentLotLabel}`}</div>
          </div>
        </div>
      )}

      {/* PANEL : MATÉRIAUX */}
      {cat === 'mat' && (
        <div className="prest-panel">
          <div className="v5-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table className="prest-tbl">
              <thead>
                <tr>
                  <th>{isPt ? 'Designação do material' : 'Désignation matériau'}</th>
                  <th>{isPt ? 'Ref. / Marca' : 'Réf. / Marque'}</th>
                  <th>{isPt ? 'Unidade' : 'Unité'}</th>
                  <th>{isPt ? 'Preço de compra s/ IVA' : 'Prix achat HT'}</th>
                  <th>{isPt ? 'Preço de venda s/ IVA' : 'Prix vente HT'}</th>
                  <th>{isPt ? 'Fornecedor' : 'Fournisseur'}</th>
                  <th style={{ textAlign: 'right' }}>{isPt ? 'Ações' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr><td className="etat-vide etat-vide-t" colSpan={7} style={{ textAlign: 'center', padding: '1.25rem', color: '#BBB' }}>{isPt ? 'Nenhum material referenciado.' : 'Aucun matériau référencé.'}</td></tr>
                )}
                {visible.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td style={{ color: 'var(--tv-text-mid, #888)', fontSize: 11 }}>{p.ref || '—'}</td>
                    <td><span className="prest-unit">{uniteAffichee(p.unit, isPt)}</span></td>
                    <td className="prix-achat">{prixAffiche(p.priceAchat, isPt)}</td>
                    <td className="prix">{prixAffiche(p.price, isPt)}</td>
                    <td>{p.supplier || '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="v5-btn v5-btn-sm" onClick={() => openEdit(p)}>{isPt ? 'Editar' : 'Modifier'}</button>
                      <button className="v5-btn v5-btn-sm v5-btn-d" style={{ marginLeft: 4 }} onClick={() => supprimer(p.id)}>✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="prest-add-row" role="button" tabIndex={0} onClick={openCreate} onKeyDown={surActivationClavier(openCreate)}>＋ {isPt ? 'Adicionar um material' : 'Ajouter un matériau'}</div>
          </div>
        </div>
      )}

      {/* PANEL : FRAIS DIVERS — coûts transverses au chantier (déplacement, déchèterie, location matériel, etc.)
          Hors catalogue public : la sync vers la table `services` (consultée par le client sur la fiche publique)
          est gardée par type==='prest', donc 'frais' reste invisible côté parcours client. Mais ces frais sont
          intégrables dans un devis via la section "Frais annexes" du DevisFactureFormBTP. */}
      {cat === 'frais' && (
        <div className="prest-panel">
          <div className="v5-alert" style={{ marginBottom: 10, fontSize: 12, background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#334155', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6 }}>
            <span style={{ fontSize: 14 }}>🔒</span>
            <span>{isPt ? 'Catálogo interno: não aparece no perfil público que o cliente consulta. Pode ser incluído nos orçamentos como despesa anexa.' : 'Catalogue interne — n\'apparaît pas sur la fiche publique consultée par le client. Peut être inclus dans les devis comme frais annexe.'}</span>
          </div>
          <div className="v5-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table className="prest-tbl">
              <thead>
                <tr>
                  <th>{isPt ? 'Designação' : 'Désignation'}</th>
                  <th>{isPt ? 'Unidade' : 'Unité'}</th>
                  <th>{isPt ? 'Preço s/ IVA' : 'Prix HT'}</th>
                  <th>{isPt ? 'Preço c/ IVA' : 'Prix TTC'}</th>
                  <th style={{ textAlign: 'right' }}>{isPt ? 'Ações' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr><td className="etat-vide etat-vide-t" colSpan={5} style={{ textAlign: 'center', padding: '1.25rem', color: '#BBB' }}>{isPt ? 'Nenhuma despesa registada.' : 'Aucun frais divers enregistré.'}</td></tr>
                )}
                {visible.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td><span className="prest-unit">{uniteAffichee(p.unit, isPt)}</span></td>
                    <td className="prix">{prixAffiche(p.price, isPt)}{suffixeUnite(p.unit, isPt)}</td>
                    <td style={{ color: 'var(--tv-text-mid, #888)', fontSize: 11 }}>{prixClientAffiche(p.price, isPt, tauxTva)}{suffixeUnite(p.unit, isPt)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="v5-btn v5-btn-sm" onClick={() => openEdit(p)}>{isPt ? 'Editar' : 'Modifier'}</button>
                      <button className="v5-btn v5-btn-sm v5-btn-d" style={{ marginLeft: 4 }} onClick={() => supprimer(p.id)}>✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="prest-add-row" role="button" tabIndex={0} onClick={openCreate} onKeyDown={surActivationClavier(openCreate)}>＋ {isPt ? 'Adicionar uma despesa' : 'Ajouter un frais divers'}</div>
          </div>
        </div>
      )}

      {/* ──────── MODAL ──────── */}
      {modal && (
        <div className="prest-modal-ov" role="presentation" onClick={saisie.fermer}>
          <div className="prest-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editing
              ? (isPt ? `Editar ${form.type === 'mat' ? 'material' : form.type === 'frais' ? 'despesa' : 'serviço'}` : `Modifier ${form.type === 'mat' ? 'le matériau' : form.type === 'frais' ? 'le frais divers' : 'la prestation'}`)
              : (isPt ? `${form.type === 'mat' ? 'Nova referência de material' : form.type === 'frais' ? 'Nova despesa' : 'Novo serviço'}` : `Nouveau ${form.type === 'mat' ? 'matériau (référence)' : form.type === 'frais' ? 'frais divers' : 'prestation'}`)
            }</h3>

            <div className="prest-fg">
              <label>{isPt ? 'Designação *' : 'Désignation *'}</label>
              <input type="text" value={form.name} onChange={(e) => saisie.modifierChamps({ name: e.target.value })} placeholder={
                form.type === 'mat' ? (isPt ? 'Ex: Telhas cerâmicas' : 'Ex: Tuiles mécaniques terre cuite')
                : form.type === 'frais' ? (isPt ? 'Ex: Deslocação, Aluguer de andaime, Limpeza' : 'Ex: Déplacement, Location échafaudage, Évacuation déchèterie')
                : (isPt ? 'Ex: Laje de betão' : 'Ex: Dalle béton')
              } />
            </div>

            {form.type === 'prest' && (
              <div className="prest-fg">
                <label>{isPt ? 'Descrição do serviço' : 'Description du motif'}</label>
                <textarea
                  value={form.description || ''}
                  onChange={(e) => saisie.modifierChamps({ description: e.target.value })}
                  placeholder={isPt ? 'Ex: Preparação do suporte, aplicação de 2 camadas...' : 'Ex: Préparation du support, application de 2 couches...'}
                  rows={2}
                />
              </div>
            )}

            <div className="prest-row-2">
              <div className="prest-fg">
                <label>{isPt ? 'Categoria' : 'Catégorie'}</label>
                <select value={form.type} onChange={(e) => saisie.changerType(e.target.value as TypePrestation)}>
                  <option value="prest">{isPt ? 'Serviço (cliente)' : 'Prestation (client)'}</option>
                  <option value="mat">{isPt ? 'Material (interno)' : 'Matériau (interne)'}</option>
                  <option value="frais">{isPt ? 'Despesa diversa (interno)' : 'Frais divers (interne)'}</option>
                </select>
              </div>
              {form.type !== 'frais' && (
                <div className="prest-fg">
                  <label>{isPt ? 'Especialidade / Lote' : 'Corps d\'état / Lot'}</label>
                  <select value={form.lot} onChange={(e) => saisie.modifierChamps({ lot: e.target.value })}>
                    {availableLots.map((l) => <option key={l.key} value={l.key}>{libelleLot(l, isPt)}</option>)}
                  </select>
                </div>
              )}
            </div>

            <div className="prest-row-2">
              <div className="prest-fg">
                <label>{isPt ? 'Unidade' : 'Unité'}</label>
                <select value={form.unit} onChange={(e) => saisie.modifierChamps({ unit: e.target.value })}>
                  {UNITES_PRESTATIONS.map((u) => <option key={u} value={u}>{uniteAffichee(u, isPt)}</option>)}
                </select>
              </div>
              {form.type === 'mat' ? (
                <div className="prest-fg">
                  <label>{isPt ? 'Referência / Marca' : 'Référence / Marque'}</label>
                  <input type="text" value={form.ref || ''} onChange={(e) => saisie.modifierChamps({ ref: e.target.value })} placeholder="Ex: Weber.pral M" />
                </div>
              ) : (
                <div />
              )}
            </div>

            {form.type === 'mat' && (
              <div className="prest-fg">
                <label>{isPt ? 'Fornecedor' : 'Fournisseur'}</label>
                <input type="text" value={form.supplier || ''} onChange={(e) => saisie.modifierChamps({ supplier: e.target.value })} placeholder={isPt ? 'Ex: Leroy Merlin, Saint-Gobain' : 'Ex: Point P, Cedeo, Rexel'} />
              </div>
            )}

            {/* Prix achat (matériaux uniquement) */}
            {form.type === 'mat' && (
              <div className="prest-price-block">
                <div className="prest-price-head">
                  <span>{isPt ? 'Preço de compra s/ IVA (€)' : 'Prix achat HT (€)'}</span>
                  <label className="prest-range-toggle">
                    <input type="checkbox" checked={achatRange} onChange={(e) => saisie.choisirFourchetteAchat(e.target.checked)} />
                    {isPt ? 'Intervalo' : 'Fourchette'}
                  </label>
                </div>
                <div className="prest-row-2">
                  <div className="prest-fg" style={{ margin: 0 }}>
                    <label>{achatRange ? (isPt ? 'Mín.' : 'Min') : (isPt ? 'Preço' : 'Prix')}</label>
                    <input type="number" step="0.01" min="0" value={form.priceAchat?.min ?? ''}
                      onChange={(e) => saisie.changerPrixAchat('min', e.target.value)} />
                  </div>
                  <div className="prest-fg" style={{ margin: 0, opacity: achatRange ? 1 : 0.35 }}>
                    <label>{isPt ? 'Máx.' : 'Max'}</label>
                    <input type="number" step="0.01" min="0" disabled={!achatRange} value={form.priceAchat?.max ?? ''}
                      onChange={(e) => saisie.changerPrixAchat('max', e.target.value)} />
                  </div>
                </div>
              </div>
            )}

            {/* Étapes — uniquement pour les prestations (injectées dans les devis) */}
            {form.type === 'prest' && (
              <div className="prest-fg">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ margin: 0 }}>{isPt ? 'Etapas' : 'Étapes'}</label>
                  <button
                    type="button"
                    className="prestbtp-ajout"
                    onClick={saisie.ajouterEtape}
                    style={{ fontSize: 10, color: 'var(--tv-primary, #F57C00)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                  >
                    + {isPt ? 'Adicionar' : 'Ajouter'}
                  </button>
                </div>
                {localEtapes.length === 0 && (
                  <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #aaa)', fontStyle: 'italic', padding: '4px 0' }}>
                    {isPt ? 'Nenhuma etapa. Clique em + Adicionar.' : 'Aucune étape. Cliquez + Ajouter.'}
                  </div>
                )}
                {localEtapes.map((et, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'stretch', gap: 7, marginBottom: 7 }}>
                    {/* Rectangle blanc : numéro + désignation (hauteur alignée sur le motif) */}
                    <div className="prestbtp-etape" style={{ flex: 1, display: 'flex', alignItems: 'center', background: '#fff', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 4, padding: '0 11px', minHeight: 36 }}>
                      <span style={{ color: 'var(--tv-text-mid, #999)', fontSize: 12, fontWeight: 600, marginRight: 9, minWidth: 16 }}>{i + 1}.</span>
                      <input
                        type="text"
                        value={et.label}
                        placeholder={isPt ? 'Ex: Diagnóstico visual' : 'Ex: Diagnostic visuel'}
                        onChange={(e) => saisie.renommerEtape(i, e.target.value)}
                        style={{ flex: 1, fontSize: 12.5, color: '#1a1a1a', background: 'transparent', border: 'none', outline: 'none', padding: '10px 0', width: '100%', fontFamily: 'inherit' }}
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={isPt ? 'Remover etapa' : 'Supprimer étape'}
                      onClick={() => saisie.retirerEtape(i)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: '#c00', padding: '0 4px' }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #888)', marginTop: 4, fontStyle: 'italic', lineHeight: 1.45 }}>
                  {isPt
                    ? 'Etapas adicionadas automaticamente aos orçamentos.'
                    : 'Étapes ajoutées automatiquement aux devis.'}
                </div>
              </div>
            )}

            {/* Prix vendu au client */}
            <div className="prest-price-block">
              <div className="prest-price-head">
                <span>{form.type === 'mat' ? (isPt ? 'Preço de venda s/ IVA (€)' : 'Prix vente HT (€)') : (isPt ? 'Preço s/ IVA ao cliente (€)' : 'Prix HT vendu au client (€)')}</span>
                <label className="prest-range-toggle">
                  <input type="checkbox" checked={priceRange} onChange={(e) => saisie.choisirFourchetteVente(e.target.checked)} />
                  {isPt ? 'Intervalo' : 'Fourchette'}
                </label>
              </div>
              <div className="prest-row-2">
                <div className="prest-fg" style={{ margin: 0 }}>
                  <label>{priceRange ? (isPt ? 'Mín.' : 'Min') : (isPt ? 'Preço' : 'Prix')}</label>
                  <input type="number" step="0.01" min="0" value={form.price.min ?? ''}
                    onChange={(e) => saisie.changerPrixVente('min', e.target.value)} />
                </div>
                <div className="prest-fg" style={{ margin: 0, opacity: priceRange ? 1 : 0.35 }}>
                  <label>{isPt ? 'Máx.' : 'Max'}</label>
                  <input type="number" step="0.01" min="0" disabled={!priceRange} value={form.price.max ?? ''}
                    onChange={(e) => saisie.changerPrixVente('max', e.target.value)} />
                </div>
              </div>
              <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', marginTop: 6 }}>
                {isPt ? 'Dica: os preços das obras variam; ative «Intervalo» para mostrar uma amplitude (ex.: 350 € a 450 € / m²).' : 'Astuce : les prix BTP varient selon chantier — activez « Fourchette » pour afficher une plage (ex : 350 € – 450 € /m²).'}
              </div>
            </div>

            <div className="prest-footer">
              <button className="v5-btn" onClick={saisie.fermer}>{isPt ? 'Cancelar' : 'Annuler'}</button>
              <button className="v5-btn v5-btn-p" onClick={enregistrer} disabled={!form.name.trim()}>
                {editing ? (isPt ? 'Guardar' : 'Enregistrer') : (isPt ? 'Criar' : 'Créer')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
