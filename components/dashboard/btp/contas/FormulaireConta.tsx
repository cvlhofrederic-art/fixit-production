'use client'

import { useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'
import { Camera, Paperclip, X } from 'lucide-react'
import { useSaisieConta, type OptionNommee } from '@/hooks/dashboard/useSaisieConta'
import {
  CATEGORIES_CONTA,
  LIBELLES_CATEGORIE_CONTA,
  LIBELLES_PAYEUR_CONTA,
  MAX_FICHIERS_PAR_CONTA,
  PAYEURS_CONTA,
  dateDuJour,
  type CategorieConta,
  type ContaEcran,
  type FichierContaEcran,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { ouvrirFichier } from './api-contas'
import { textesContas, messageContas } from './textes'

// Fenêtre « Nova conta » / « Editar a conta ». Sur le téléphone de l'employé : « Tirar fotografia » ouvre l'appareil
// photo (capture), « Escolher ficheiro » la galerie ou un PDF ; la photo est réduite avant l'envoi. En modification, les
// justificatifs s'ajoutent et se retirent tout de suite (le reste de la fiche attend « Guardar »).

interface Props {
  isPt: boolean
  /** Pays de la fiche de la société (NIF ou facture à son nom) ; absent : celui de la langue. */
  pays?: Country
  /** null : nouvelle conta. */
  conta: ContaEcran | null
  /** Gestion (Complet) : choisit l'employé qui a fait la dépense. */
  gestion: boolean
  membres: readonly OptionNommee[]
  chantiers: readonly OptionNommee[]
  /** Date proposée pour une nouvelle conta (dateParDefautConta : le mois affiché) ; sans elle, aujourd'hui. */
  dateParDefaut?: string
  /** NIF (NIPC) de la société, rappelé sous la case « Fatura com o NIF da empresa » ; null s'il n'est pas connu. */
  nifSociete?: string | null
  onFermer: () => void
  onEnregistree: (conta: ContaEcran) => void
  /** Enregistrement refusé (code du serveur) : l'écran relit le mois si la conta a changé ailleurs entre-temps. */
  onRefus?: (code: string, date: string) => void
  /** Justificatifs d'une conta existante changés (ajout, retrait). */
  onFichiersChanges?: (contaId: string, fichiers: FichierContaEcran[]) => void
}

// Sans HEIC : iOS convertit alors la photo choisie en JPEG (le serveur n'accepte que JPEG, PNG, WEBP et PDF).
const ACCEPTES = 'image/jpeg,image/png,image/webp,application/pdf'

/** « 501 234 567 » : lu d'un coup d'œil à la caisse. */
const nifLisible = (nif: string) => nif.replace(/(\d{3})(?=\d)/g, '$1 ')

/**
 * Rappel sous la catégorie (décision du 06/12/2026) : une conta est une dépense réelle, avec fatura ; le subsídio de
 * refeição et la deslocação journaliers se règlent dans la fiche du salarié (Equipas), jamais en conta.
 */
const AIDE_CATEGORIE: Partial<Record<CategorieConta, 'aideRepas' | 'aideTransport'>> = { repas: 'aideRepas', transport: 'aideTransport' }

export function FormulaireConta({ isPt, pays, conta, gestion, membres, chantiers, dateParDefaut, nifSociete, onFermer, onEnregistree, onRefus, onFichiersChanges }: Readonly<Props>) {
  const T = textesContas(isPt, pays)
  const langue = isPt ? 'pt' : 'fr'
  const id = useId()
  const {
    champs: { date, categorie, valeur, payePar, nifEmpresa, chantierId, membreId, fournisseur, description }, changer, photos, fichiers, nombreFichiers, envoi, fige,
    optionsMembres, optionsChantiers, choisir, retirerPhoto, retirerExistant, envoyer,
  } = useSaisieConta({ isPt, pays, conta, gestion, membres, chantiers, dateParDefaut, onEnregistree, onRefus, onFichiersChanges })
  const champPhoto = useRef<HTMLInputElement>(null)
  const champFichier = useRef<HTMLInputElement>(null)

  // Échap ferme (sauf pendant un envoi).
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape' && !envoi) onFermer() }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [onFermer, envoi])

  // Vidés tout de suite : le même fichier, retiré puis choisi de nouveau, est encore un choix.
  const choisirEtVider = (entree: FileList | null) => {
    choisir(entree)
    if (champPhoto.current) champPhoto.current.value = ''
    if (champFichier.current) champFichier.current.value = ''
  }

  const titreId = `${id}-titre`
  const cleAide = AIDE_CATEGORIE[categorie]
  return (
    // Pas de fermeture au clic à côté : des photos choisies seraient perdues. ✕, « Cancelar » ou Échap.
    <div className="v5-modal-ov show">
      <form className="v5-modal" role="dialog" aria-modal="true" aria-labelledby={titreId} onSubmit={(e) => { e.preventDefault(); void envoyer() }}
        style={{ width: 560, maxWidth: '100%', maxHeight: '92vh', overflowY: 'auto' }}>
        <div className="v5-modal-h">
          <span className="v5-modal-t" id={titreId}>{conta ? T.titreModifier : T.titreNouvelle}</span>
          <button type="button" onClick={onFermer} className="v5-modal-x" aria-label={isPt ? 'Fechar' : 'Fermer'} disabled={envoi}>&times;</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '16px 20px' }}>
          {/* Justificatifs */}
          <div>
            <span className="v5-fl">{T.photos}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="v5-btn v5-btn-p" disabled={envoi || nombreFichiers >= MAX_FICHIERS_PAR_CONTA} onClick={() => champPhoto.current?.click()}>
                <Camera size={14} /> {T.prendrePhoto}
              </button>
              <button type="button" className="v5-btn" disabled={envoi || nombreFichiers >= MAX_FICHIERS_PAR_CONTA} onClick={() => champFichier.current?.click()}>
                <Paperclip size={14} /> {T.choisirFichier}
              </button>
              <input ref={champPhoto} type="file" accept="image/*" capture="environment" hidden aria-hidden="true" tabIndex={-1}
                onChange={e => { choisirEtVider(e.target.files) }} />
              <input ref={champFichier} type="file" accept={ACCEPTES} multiple hidden aria-hidden="true" tabIndex={-1}
                onChange={e => { choisirEtVider(e.target.files) }} />
            </div>
            <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '6px 0 0' }}>{T.photosAide}</p>
            {(photos.length > 0 || fichiers.length > 0) && (
              <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {photos.map(p => (
                  <li key={p.cle} className="encadre-doux ndf-vignette" style={{ position: 'relative', width: 72, height: 72, border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, overflow: 'hidden', background: 'var(--tv-bg, #FAFAFA)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, textAlign: 'center' }}>
                    {p.apercu
                      // eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:), pas d'optimisation possible
                      ? <img src={p.apercu} alt={p.fichier.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <span style={{ padding: 4, wordBreak: 'break-all' }}>📄 {p.fichier.name}</span>}
                    <button type="button" aria-label={`${T.retirerPhoto} ${p.fichier.name}`} disabled={envoi}
                      onClick={() => retirerPhoto(p.cle)}
                      style={{ position: 'absolute', top: 2, right: 2, width: 20, height: 20, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,.6)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                      <X size={12} />
                    </button>
                  </li>
                ))}
                {conta && fichiers.map(f => (
                  <li key={f.id} className="pastille-ronde" style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, padding: '4px 8px', fontSize: 12 }}>
                    <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void ouvrirFichier(conta.id, f.id).then(r => { if (!r.ok) toast.error(messageContas(r.code, isPt)) }) }}>
                      {f.type === 'application/pdf' ? '📄' : '📷'} {f.nom.length > 24 ? `${f.nom.slice(0, 22)}…` : f.nom}
                    </button>
                    {conta.retirable && (
                      <button type="button" className="v5-btn v5-btn-sm" aria-label={`${T.retirerPhoto} ${f.nom}`} disabled={envoi} onClick={() => { void retirerExistant(f) }}>
                        <X size={12} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {conta?.rembourseLe && fichiers.length > 0 && (
              <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '6px 0 0' }}>{T.justificatifsConserves}</p>
            )}
          </div>

          {/* Catégorie : gros boutons, faciles à toucher sur le chantier */}
          <div>
            <span className="v5-fl" id={`${id}-categorie`}>{T.categorie}</span>
            <div role="radiogroup" aria-labelledby={`${id}-categorie`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 6 }}>
              {CATEGORIES_CONTA.map(c => (
                <button key={c} type="button" role="radio" aria-checked={categorie === c} onClick={() => changer({ categorie: c })}
                  className="v5-btn" style={{ justifyContent: 'flex-start', fontSize: 12, padding: '8px 10px',
                    ...(categorie === c ? { background: 'var(--tv-primary-bg, #FFF8E1)', borderColor: 'var(--tv-primary, #FFC107)', fontWeight: 600 } : {}) }}>
                  <span aria-hidden="true">{LIBELLES_CATEGORIE_CONTA[c].icone}</span> {LIBELLES_CATEGORIE_CONTA[c][langue]}
                </button>
              ))}
            </div>
            {cleAide && <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '6px 0 0' }}>{T[cleAide]}</p>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor={`${id}-valeur`}>{T.valeur} *</label>
              <input id={`${id}-valeur`} className="v5-fi" inputMode="decimal" autoComplete="off" value={valeur} required disabled={fige}
                placeholder="0,00" onChange={e => changer({ valeur: e.target.value })} style={{ fontSize: 16, fontWeight: 600 }} />
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor={`${id}-date`}>{T.date} *</label>
              <input id={`${id}-date`} className="v5-fi" type="date" value={date} max={dateDuJour()} required disabled={fige} onChange={e => changer({ date: e.target.value })} />
            </div>
          </div>
          {fige && <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '-6px 0 0' }}>{T.rembourseFige}</p>}

          <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
            <legend className="v5-fl">{T.payePar}</legend>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {PAYEURS_CONTA.map(p => (
                <label key={p} className="pastille-ronde" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, padding: '6px 10px', cursor: 'pointer', ...(payePar === p ? { borderColor: 'var(--tv-primary, #FFC107)', background: 'var(--tv-primary-bg, #FFF8E1)' } : {}) }}>
                  <input type="radio" name={`${id}-paye`} value={p} checked={payePar === p} disabled={fige} onChange={() => changer({ payePar: p })} />
                  {LIBELLES_PAYEUR_CONTA[p][langue]}
                </label>
              ))}
            </div>
          </fieldset>

          {/* Talão sans le NIF de la société : IVA non récupérée (décision du 06/12/2026). */}
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={nifEmpresa} onChange={e => changer({ nifEmpresa: e.target.checked })} />
              {T.nifEmpresa}
            </label>
            {nifSociete && <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '4px 0 0' }}>{T.nifAPresenter(nifLisible(nifSociete))}</p>}
            {!nifEmpresa && <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-warn, #B45309)', margin: '4px 0 0' }}>{T.aideSansNif}</p>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            {gestion && (
              <div className="v5-fg">
                <label className="v5-fl" htmlFor={`${id}-membre`}>{T.employe}</label>
                <select id={`${id}-membre`} className="v5-fi" value={membreId} disabled={fige} onChange={e => changer({ membreId: e.target.value })}>
                  <option value="">{T.moiMeme}</option>
                  {optionsMembres.map(m => <option key={m.id} value={m.id}>{m.nom}</option>)}
                </select>
              </div>
            )}
            <div className="v5-fg">
              <label className="v5-fl" htmlFor={`${id}-chantier`}>{T.chantier}</label>
              <select id={`${id}-chantier`} className="v5-fi" value={chantierId} onChange={e => changer({ chantierId: e.target.value })}>
                <option value="">{T.sansChantier}</option>
                {optionsChantiers.map(c => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor={`${id}-fournisseur`}>{T.fournisseur}</label>
              <input id={`${id}-fournisseur`} className="v5-fi" value={fournisseur} maxLength={120} placeholder={T.fournisseurExemple}
                onChange={e => changer({ fournisseur: e.target.value })} />
            </div>
          </div>

          <div className="v5-fg">
            <label className="v5-fl" htmlFor={`${id}-description`}>{T.description}</label>
            <textarea id={`${id}-description`} className="v5-fi" rows={2} value={description} maxLength={500} onChange={e => changer({ description: e.target.value })} />
          </div>
        </div>
        <div className="v5-btn-g" style={{ padding: '14px 20px', borderTop: '1px solid #E5E7EB', display: 'flex', gap: 8 }}>
          <button type="submit" className="v5-btn v5-btn-p" style={{ flex: 1 }} disabled={envoi} aria-busy={envoi}>
            {envoi ? T.enregistrement : T.enregistrer}
          </button>
          <button type="button" className="v5-btn" onClick={onFermer} disabled={envoi}>{T.annuler}</button>
        </div>
      </form>
    </div>
  )
}
