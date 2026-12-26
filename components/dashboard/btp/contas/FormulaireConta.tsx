'use client'

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Camera, Paperclip, X } from 'lucide-react'
import {
  CATEGORIES_CONTA,
  LIBELLES_CATEGORIE_CONTA,
  LIBELLES_PAYEUR_CONTA,
  MAX_FICHIERS_PAR_CONTA,
  PAYEURS_CONTA,
  TAILLE_MAX_FICHIER_CONTA,
  dateDuJour,
  dateValide,
  lireMontant,
  type CategorieConta,
  type ContaEcran,
  type FichierContaEcran,
  type PayeurConta,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { ajouterFichier, creerConta, modifierConta, ouvrirFichier, preparerFichier, retirerFichier, type ReponseContas, type SaisieConta } from './api-contas'
import { textesContas, messageContas } from './textes'

// Fenêtre « Nova conta » / « Editar a conta ». Sur le téléphone de l'employé : « Tirar fotografia » ouvre l'appareil
// photo (capture), « Escolher ficheiro » la galerie ou un PDF ; la photo est réduite avant l'envoi. En modification, les
// justificatifs s'ajoutent et se retirent tout de suite (le reste de la fiche attend « Guardar »).

export interface OptionNommee { id: string; nom: string }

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
  onRefus?: (code: string) => void
  /** Justificatifs d'une conta existante changés (ajout, retrait). */
  onFichiersChanges?: (contaId: string, fichiers: FichierContaEcran[]) => void
}

interface PhotoChoisie { cle: string; fichier: File; apercu: string | null }

// Sans HEIC : iOS convertit alors la photo choisie en JPEG (le serveur n'accepte que JPEG, PNG, WEBP et PDF).
const ACCEPTES = 'image/jpeg,image/png,image/webp,application/pdf'

const montantSaisi = (n: number) => n.toFixed(2).replace('.', ',')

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
  const [date, setDate] = useState(() => conta?.date ?? dateParDefaut ?? dateDuJour())
  const [categorie, setCategorie] = useState<CategorieConta>(conta?.categorie ?? 'peage')
  const [valeur, setValeur] = useState(conta ? montantSaisi(conta.valeur) : '')
  const [payePar, setPayePar] = useState<PayeurConta>(conta?.payePar ?? 'societe')
  const [nifEmpresa, setNifEmpresa] = useState(conta?.nifEmpresa ?? true)
  const [chantierId, setChantierId] = useState(conta?.chantierId ?? '')
  const [membreId, setMembreId] = useState(conta?.membreId ?? '')
  const [fournisseur, setFournisseur] = useState(conta?.fournisseur ?? '')
  const [description, setDescription] = useState(conta?.description ?? '')
  const [photos, setPhotos] = useState<PhotoChoisie[]>([])
  const [fichiers, setFichiers] = useState<FichierContaEcran[]>(conta?.fichiers ?? [])
  const [envoi, setEnvoi] = useState(false)
  const champPhoto = useRef<HTMLInputElement>(null)
  const champFichier = useRef<HTMLInputElement>(null)
  // Clé de chaque photo choisie (liste où l'on retire au milieu).
  const numeroPhoto = useRef(0)
  const nombreFichiers = conta ? fichiers.length : photos.length
  // Conta remboursée (décision du 06/12/2026) : montant, date, payeur et personne figés ; le reste se reclasse.
  const fige = !!conta?.rembourseLe

  // Aperçus libérés à la fermeture.
  const apercus = useRef<string[]>([])
  useEffect(() => () => { for (const url of apercus.current) URL.revokeObjectURL(url) }, [])

  // Échap ferme (sauf pendant un envoi).
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape' && !envoi) onFermer() }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [onFermer, envoi])

  // Employé ou obra d'une conta existante absents des listes (fiche désactivée, obra terminée) : gardés en option.
  const optionsMembres = useMemo(() => (conta?.membreId && !membres.some(m => m.id === conta.membreId)
    ? [...membres, { id: conta.membreId, nom: conta.nomEmploye }] : membres), [conta, membres])
  const optionsChantiers = useMemo(() => (conta?.chantierId && !chantiers.some(c => c.id === conta.chantierId)
    ? [...chantiers, { id: conta.chantierId, nom: conta.chantierTitre ?? '—' }] : chantiers), [conta, chantiers])

  const choisir = async (entree: FileList | null) => {
    const choisis = entree ? Array.from(entree) : []
    if (champPhoto.current) champPhoto.current.value = ''
    if (champFichier.current) champFichier.current.value = ''
    if (choisis.length === 0) return
    if (nombreFichiers + choisis.length > MAX_FICHIERS_PAR_CONTA) { toast.error(messageContas('trop_de_fichiers', isPt)); return }
    // Une à une : six photos de 12 Mpx décodées ensemble saturent la mémoire d'un téléphone.
    const prepares: File[] = []
    for (const f of choisis) prepares.push(await preparerFichier(f))
    if (prepares.some(f => f.size > TAILLE_MAX_FICHIER_CONTA)) { toast.error(messageContas('fichier_trop_lourd', isPt)); return }
    if (!conta) {
      setPhotos(avant => [...avant, ...prepares.map(fichier => {
        const apercu = fichier.type.startsWith('image/') ? URL.createObjectURL(fichier) : null
        if (apercu) apercus.current.push(apercu)
        numeroPhoto.current += 1
        return { cle: `photo-${numeroPhoto.current}`, fichier, apercu }
      })])
      return
    }
    // Conta existante : chaque justificatif part tout de suite.
    setEnvoi(true)
    let liste = fichiers
    for (const fichier of prepares) {
      const reponse = await ajouterFichier(conta.id, fichier)
      if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); break }
      liste = [...liste, reponse.fichier]
    }
    setEnvoi(false)
    if (liste !== fichiers) {
      setFichiers(liste)
      onFichiersChanges?.(conta.id, liste)
      toast.success(T.photoAjoutee)
    }
  }

  /** Un échec imprévu (lecture du fichier, envoi) se dit à l'écran au lieu de laisser le choix sans effet. */
  const choisirSansEchec = (entree: FileList | null) => {
    choisir(entree).catch((err: unknown) => {
      console.warn('[btp/contas] justificatif non ajouté :', err instanceof Error ? err.message : err)
      setEnvoi(false)
      toast.error(messageContas('photo_illisible', isPt))
    })
  }

  const retirerExistant = async (fichier: FichierContaEcran) => {
    if (!conta) return
    setEnvoi(true)
    const reponse = await retirerFichier(conta.id, fichier.id)
    setEnvoi(false)
    if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); return }
    const liste = fichiers.filter(f => f.id !== fichier.id)
    setFichiers(liste)
    onFichiersChanges?.(conta.id, liste)
    toast.success(T.photoRetiree)
  }

  const envoyer = async (e: FormEvent) => {
    e.preventDefault()
    if (!dateValide(date)) { toast.error(T.dateInvalide); return }
    const montant = lireMontant(valeur)
    if (montant === null || montant <= 0) { toast.error(T.valeurInvalide); return }
    const saisie: SaisieConta = {
      date, categorie, valeur: String(montant), fournisseur, description, chantierId, payePar,
      membreId: gestion ? membreId : (conta?.membreId ?? ''), nifEmpresa: nifEmpresa ? 'true' : 'false',
    }
    setEnvoi(true)
    const reponse: ReponseContas<{ conta: ContaEcran; nonEnvoyes?: number }> = conta
      ? await modifierConta(conta.id, saisie)
      : await creerConta(saisie, photos.map(p => p.fichier))
    setEnvoi(false)
    if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); onRefus?.(reponse.code); return }
    if (reponse.nonEnvoyes) toast.warning(messageContas('justificatifs_non_envoyes', isPt))
    else toast.success(conta ? T.modifiee : T.enregistree)
    onEnregistree(reponse.conta)
  }

  const titreId = `${id}-titre`
  const cleAide = AIDE_CATEGORIE[categorie]
  return (
    // Pas de fermeture au clic à côté : des photos choisies seraient perdues. ✕, « Cancelar » ou Échap.
    <div className="v5-modal-ov show">
      <form className="v5-modal" role="dialog" aria-modal="true" aria-labelledby={titreId} onSubmit={(e) => { void envoyer(e) }}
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
                onChange={e => { choisirSansEchec(e.target.files) }} />
              <input ref={champFichier} type="file" accept={ACCEPTES} multiple hidden aria-hidden="true" tabIndex={-1}
                onChange={e => { choisirSansEchec(e.target.files) }} />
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
                      onClick={() => setPhotos(liste => liste.filter(autre => autre.cle !== p.cle))}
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
                <button key={c} type="button" role="radio" aria-checked={categorie === c} onClick={() => setCategorie(c)}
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
                placeholder="0,00" onChange={e => setValeur(e.target.value)} style={{ fontSize: 16, fontWeight: 600 }} />
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor={`${id}-date`}>{T.date} *</label>
              <input id={`${id}-date`} className="v5-fi" type="date" value={date} max={dateDuJour()} required disabled={fige} onChange={e => setDate(e.target.value)} />
            </div>
          </div>
          {fige && <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '-6px 0 0' }}>{T.rembourseFige}</p>}

          <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
            <legend className="v5-fl">{T.payePar}</legend>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {PAYEURS_CONTA.map(p => (
                <label key={p} className="pastille-ronde" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, padding: '6px 10px', cursor: 'pointer', ...(payePar === p ? { borderColor: 'var(--tv-primary, #FFC107)', background: 'var(--tv-primary-bg, #FFF8E1)' } : {}) }}>
                  <input type="radio" name={`${id}-paye`} value={p} checked={payePar === p} disabled={fige} onChange={() => setPayePar(p)} />
                  {LIBELLES_PAYEUR_CONTA[p][langue]}
                </label>
              ))}
            </div>
          </fieldset>

          {/* Talão sans le NIF de la société : IVA non récupérée (décision du 06/12/2026). */}
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={nifEmpresa} onChange={e => setNifEmpresa(e.target.checked)} />
              {T.nifEmpresa}
            </label>
            {nifSociete && <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '4px 0 0' }}>{T.nifAPresenter(nifLisible(nifSociete))}</p>}
            {!nifEmpresa && <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-warn, #B45309)', margin: '4px 0 0' }}>{T.aideSansNif}</p>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            {gestion && (
              <div className="v5-fg">
                <label className="v5-fl" htmlFor={`${id}-membre`}>{T.employe}</label>
                <select id={`${id}-membre`} className="v5-fi" value={membreId} disabled={fige} onChange={e => setMembreId(e.target.value)}>
                  <option value="">{T.moiMeme}</option>
                  {optionsMembres.map(m => <option key={m.id} value={m.id}>{m.nom}</option>)}
                </select>
              </div>
            )}
            <div className="v5-fg">
              <label className="v5-fl" htmlFor={`${id}-chantier`}>{T.chantier}</label>
              <select id={`${id}-chantier`} className="v5-fi" value={chantierId} onChange={e => setChantierId(e.target.value)}>
                <option value="">{T.sansChantier}</option>
                {optionsChantiers.map(c => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor={`${id}-fournisseur`}>{T.fournisseur}</label>
              <input id={`${id}-fournisseur`} className="v5-fi" value={fournisseur} maxLength={120} placeholder={T.fournisseurExemple}
                onChange={e => setFournisseur(e.target.value)} />
            </div>
          </div>

          <div className="v5-fg">
            <label className="v5-fl" htmlFor={`${id}-description`}>{T.description}</label>
            <textarea id={`${id}-description`} className="v5-fi" rows={2} value={description} maxLength={500} onChange={e => setDescription(e.target.value)} />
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
