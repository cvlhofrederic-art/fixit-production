'use client'

// Fenêtre « Payée » de la liste des factures d'une société BTP (demande de Frédéric du 01/12/2026) : « un petit onglet
// doit s'ouvrir avec si c'est les acomptes ou la facture finale. Si c'est les acomptes, chaque acompte payé apparaît en
// vert à la date du jour (que je peux modifier si jamais j'ai oublié de noter le jour même). »
//
// Deux onglets sur une facture : « Acomptes » (cases à cocher ; chaque acompte coché passe en vert avec son jour de
// paiement, aujourd'hui par défaut, modifiable) et « Facture finale » (la facture elle-même, avec son jour). Sur un
// acompte, la fenêtre ne demande que le jour. Un acompte déjà payé reste vert, coché, et son jour se corrige.
// Suites du 02/12/2026 (« fais au mieux méthode pro ») : un document déjà payé s'ouvre en date seule, préremplie
// avec son jour enregistré (vide s'il n'en a pas : aucune date inventée). Quand les acomptes émis sur la facture
// couvrent 100 % et sont tous payés, la facture est réglée : la fenêtre propose de la marquer payée elle aussi, au
// jour du dernier acompte (case cochée sur l'onglet Acomptes, jour prérempli sur l'onglet Facture finale). Depuis
// #933 (03/12/2026), les chiffres ne comptent plus deux fois une facture et ses acomptes : la marquer payée ne fausse
// rien et la sort de « Émise » dans la liste.
// La fenêtre ne fait que recueillir les choix : l'écriture est faite par la liste (onConfirm).

import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { dateDePaiementValide, formaterDatePaiement } from '@/lib/documents/date-paiement'
import { clePaiement, datePaiementDe, estPayee, jourDuSoldeParLesAcomptes, sousTypeFacture } from '@/lib/documents/paiement-facture'

export interface PaiementSaisi<T> {
  doc: T
  /** Jour du paiement, AAAA-MM-JJ. */
  date: string
}

type Onglet = 'acomptes' | 'finale'
type Traduire = (cle: string, valeurs?: Record<string, string | number>) => string

// Rôles du nouveau design, couleurs Rétro en repli. Jamais de suffixe collé à ces valeurs : ce sont des var().
const VERT = 'var(--tv-green, #16a34a)'
const VERT_FONCE = 'var(--tv-green, #15803d)'
const FOND_VERT = 'var(--tv-green-light, rgba(22, 163, 74, 0.07))'
const ROUGE = 'var(--tv-red, #D32F2F)'

const TEXTES_ONGLET: Record<Onglet, { titre: string; aide: string }> = {
  acomptes: { titre: 'ongletAcomptes', aide: 'ongletAcomptesAide' },
  finale: { titre: 'ongletFinale', aide: 'ongletFinaleAide' },
}

const remplir = (modele: string, valeurs: Record<string, string | number>): string =>
  modele.replace(/\{(\w+)\}/g, (brut, cle: string) => (cle in valeurs ? String(valeurs[cle]) : brut))

const numeroDe = (doc: object): string => {
  const numero = (doc as { docNumber?: unknown }).docNumber
  return typeof numero === 'string' ? numero : ''
}

/**
 * Jour refusé pour un acompte de la fenêtre : coché sans jour, ou jour hors bornes. Un acompte déjà payé dont on efface
 * le jour garde simplement celui qui est enregistré.
 */
function jourAcompteInvalide(acompte: object, jour: string | undefined, valide: (j: string) => boolean): boolean {
  if (jour === undefined) return false
  if (estPayee(acompte)) return jour !== '' && !valide(jour)
  return !valide(jour)
}

/** Acomptes à enregistrer : ceux cochés, et ceux déjà payés dont le jour a été corrigé. */
function acomptesAEnregistrer<T extends object>(acomptes: T[], jours: Record<string, string>): PaiementSaisi<T>[] {
  const choisis: PaiementSaisi<T>[] = []
  for (const acompte of acomptes) {
    const jour = jours[clePaiement(acompte)]
    if (jour === undefined) continue
    const inchange = jour === '' || jour === (datePaiementDe(acompte) ?? '')
    if (estPayee(acompte) && inchange) continue
    choisis.push({ doc: acompte, date: jour })
  }
  return choisis
}

/**
 * Paiements à enregistrer. Écran « date seule » ou « Facture finale » : la facture, si son jour a changé (et qu'il
 * est renseigné). Onglet Acomptes : les acomptes cochés et ceux dont le jour a été corrigé.
 */
function paiementsChoisis<T extends object>(
  ecranFinal: boolean,
  facture: T,
  jourFinal: string,
  jourEnregistre: string | null,
  acomptes: T[],
  jours: Record<string, string>,
  jourSoldeRetenu: string | null,
): PaiementSaisi<T>[] {
  if (!ecranFinal) {
    // Acomptes d'abord, puis la facture qu'ils soldent (case cochée) : un échec arrête avant elle.
    const solde = jourSoldeRetenu ? [{ doc: facture, date: jourSoldeRetenu }] : []
    return [...acomptesAEnregistrer(acomptes, jours), ...solde]
  }
  if (jourFinal === '' || jourFinal === jourEnregistre) return []
  return [{ doc: facture, date: jourFinal }]
}

function ChampDate({ valeur, onChange, libelle, max, valide }: Readonly<{
  valeur: string
  onChange: (v: string) => void
  libelle: string
  max: string
  valide: (j: string) => boolean
}>) {
  const refuse = valeur !== '' && !valide(valeur)
  return (
    <input
      type="date"
      value={valeur}
      max={max}
      aria-label={libelle}
      aria-invalid={refuse}
      onChange={e => onChange(e.target.value)}
      style={{
        padding: '4px 6px', fontSize: 13, borderRadius: 4, border: `1px solid ${refuse ? ROUGE : VERT}`,
        color: VERT_FONCE, fontWeight: 600, background: '#fff',
      }}
    />
  )
}

function ChoixOnglet({ onglet, onChoisir, tp }: Readonly<{ onglet: Onglet; onChoisir: (o: Onglet) => void; tp: Traduire }>) {
  return (
    <>
      <p style={{ margin: '0 0 8px', fontSize: 13, color: '#444', fontWeight: 600 }}>{tp('question')}</p>
      <div role="radiogroup" style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        {(['acomptes', 'finale'] as const).map(cle => {
          const actif = onglet === cle
          const titre = tp(TEXTES_ONGLET[cle].titre)
          return (
            <label
              key={cle}
              className="fen-rapide-bloc"
              style={{
                flex: 1, padding: 10, borderRadius: 6, cursor: 'pointer',
                border: `1.5px solid ${actif ? VERT : 'var(--tv-border, #ddd)'}`, background: actif ? FOND_VERT : '#fff',
              }}
            >
              <input
                type="radio" name="paiement-onglet" value={cle} checked={actif} aria-label={titre}
                onChange={() => onChoisir(cle)} style={{ marginRight: 8 }}
              />
              <strong style={{ fontSize: 13 }}>{titre}</strong>
              <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginTop: 3 }}>{tp(TEXTES_ONGLET[cle].aide)}</div>
            </label>
          )
        })}
      </div>
    </>
  )
}

function LigneAcompte({ numero, ordre, montant, paye, jour, onBasculer, onJour, champDate, tp }: Readonly<{
  numero: string
  ordre: number
  montant: string
  paye: boolean
  /** Jour saisi ; undefined = acompte non coché. */
  jour: string | undefined
  onBasculer: () => void
  onJour: (v: string) => void
  champDate: (valeur: string, onChange: (v: string) => void, libelle: string) => ReactNode
  tp: Traduire
}>) {
  const vert = paye || jour !== undefined
  const couleur = vert ? VERT_FONCE : '#111'
  const libelleOrdre = Number.isFinite(ordre) && ordre > 0 ? ` · ${tp('acompteNumero', { ordre })}` : ''
  return (
    <div
      data-paiement-acompte={numero}
      data-vert={vert ? 'oui' : 'non'}
      className="fen-rapide-bloc"
      style={{
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', borderRadius: 6,
        fontSize: 13, border: `1px solid ${vert ? VERT : 'var(--tv-border, #ddd)'}`, background: vert ? FOND_VERT : '#fff',
      }}
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 180px', cursor: paye ? 'default' : 'pointer' }}>
        <input type="checkbox" checked={vert} disabled={paye} onChange={onBasculer} style={{ accentColor: VERT }} />
        <span style={{ fontWeight: 600, color: couleur }}>{numero}{libelleOrdre}</span>
      </label>
      <span style={{ fontWeight: 700, whiteSpace: 'nowrap', color: couleur }}>{montant}</span>
      {vert && (
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: VERT_FONCE, fontSize: 12, fontWeight: 600 }}>
          {tp('payeLe')}
          {champDate(jour ?? '', onJour, `${tp('datePaiement')} ${numero}`)}
        </span>
      )}
    </div>
  )
}

function ListeAcomptes<T extends object>({ acomptes, jours, setJours, montant, champDate, aujourdHui, tp }: Readonly<{
  acomptes: T[]
  jours: Record<string, string>
  setJours: Dispatch<SetStateAction<Record<string, string>>>
  montant: (doc: T) => string
  champDate: (valeur: string, onChange: (v: string) => void, libelle: string) => ReactNode
  aujourdHui: string
  tp: Traduire
}>) {
  if (acomptes.length === 0) {
    return <p className="vide-court" style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--tv-text-mid, #666)' }}>{tp('aucunAcompte')}</p>
  }
  // Coché : jour du jour ; décoché : retiré. Un acompte déjà payé ne se décoche pas (case désactivée).
  const basculer = (cle: string) => setJours(avant => {
    const suite = { ...avant }
    if (cle in suite) delete suite[cle]
    else suite[cle] = aujourdHui
    return suite
  })
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, color: '#444', marginBottom: 8 }}>{tp('cocherAcomptes')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {acomptes.map(a => {
          const cle = clePaiement(a)
          return (
            <LigneAcompte
              key={cle}
              numero={numeroDe(a)}
              ordre={Number((a as { acompteOrdre?: unknown }).acompteOrdre)}
              montant={montant(a)}
              paye={estPayee(a)}
              jour={jours[cle]}
              onBasculer={() => basculer(cle)}
              onJour={v => setJours(avant => ({ ...avant, [cle]: v }))}
              champDate={champDate}
              tp={tp}
            />
          )
        })}
      </div>
    </div>
  )
}

export default function PaiementFactureModal<T extends object>({
  facture,
  acomptes,
  montantTtc,
  locale,
  t,
  aujourdHui,
  onClose,
  onConfirm,
}: Readonly<{
  /** Document dont on a cliqué « Payée » : une facture (deux onglets) ou un acompte (le jour seulement). */
  facture: T
  /** Acomptes émis rattachés à la facture (lib/documents/paiement-facture.ts, acomptesDeLaFacture). */
  acomptes: T[]
  /** Montant TTC affiché par la liste, repris ici pour que les deux montants soient les mêmes. */
  montantTtc: (doc: T) => number
  locale: string
  t: (cle: string) => string
  /** Jour du poste, AAAA-MM-JJ : valeur par défaut et borne haute des dates. */
  aujourdHui: string
  onClose: () => void
  onConfirm: (paiements: PaiementSaisi<T>[]) => Promise<void> | void
}>) {
  const tp: Traduire = (cle, valeurs = {}) => remplir(t(`proDash.factures.paiement.${cle}`), valeurs)
  const montant = (doc: T) =>
    `${montantTtc(doc).toLocaleString(locale === 'pt' ? 'pt-PT' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

  // Acompte, ou document déjà payé (correction de son jour) : la date seule, sans onglets.
  const dateSeule = sousTypeFacture(facture) === 'acompte' || estPayee(facture)
  // Jour enregistré d'un document PAYÉ seulement : un document repassé « envoyé » peut garder un ancien paidAt.
  const jourEnregistre = estPayee(facture) ? datePaiementDe(facture) : null
  const [onglet, setOnglet] = useState<Onglet>(() =>
    !dateSeule && acomptes.some(a => !estPayee(a)) ? 'acomptes' : 'finale')
  // Jours saisis, par acompte : coché (à payer) ou déjà payé (jour enregistré, corrigeable).
  const [jours, setJours] = useState<Record<string, string>>(() => {
    const initiaux: Record<string, string> = {}
    for (const a of acomptes) if (estPayee(a)) initiaux[clePaiement(a)] = datePaiementDe(a) ?? ''
    return initiaux
  })
  // Document payé sans jour connu (payé avant le 01/12/2026) : champ vide ; le jour du jour serait une date inventée.
  const sansJourConnu = estPayee(facture) && !jourEnregistre
  // Facture soldée par ses acomptes déjà ENREGISTRÉS (sans les cases cochées ici) : le jour du dernier est proposé à
  // l'ouverture sur l'onglet Facture finale, pas celui d'aujourd'hui.
  const jourSoldeEnregistre = dateSeule ? null : jourDuSoldeParLesAcomptes(facture, acomptes, {})
  const [jourFinal, setJourFinal] = useState(sansJourConnu ? '' : jourEnregistre ?? jourSoldeEnregistre ?? aujourdHui)
  const [solder, setSolder] = useState(true)
  const [enCours, setEnCours] = useState(false)

  // Échap ferme la fenêtre même quand le focus est resté sur le bouton de la liste qui l'a ouverte.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [onClose])

  const valide = (jour: string) => dateDePaiementValide(jour, aujourdHui)
  const ecranFinal = dateSeule || onglet === 'finale'
  const jourInvalide = ecranFinal
    ? jourFinal !== '' && !valide(jourFinal)
    : acomptes.some(a => jourAcompteInvalide(a, jours[clePaiement(a)], valide))
  // Facture réglée par ses propres acomptes (100 %, tous payés) : proposée payée au jour du dernier (voir en tête).
  // Onglet Acomptes : avec les cases cochées, enregistrées avec elle. Onglet Facture finale : paiements enregistrés seuls.
  const jourSolde = ecranFinal ? jourSoldeEnregistre : jourDuSoldeParLesAcomptes(facture, acomptes, jours)
  const choisis = paiementsChoisis(ecranFinal, facture, jourFinal, jourEnregistre, acomptes, jours, solder ? jourSolde : null)
  const paiements = !jourInvalide && choisis.length > 0 ? choisis : null
  const actif = paiements !== null && !enCours

  const enregistrer = async () => {
    if (!paiements || enCours) return
    setEnCours(true)
    try {
      await onConfirm(paiements)
    } finally {
      setEnCours(false)
    }
  }

  const champDate = (valeur: string, onChange: (v: string) => void, libelle: string) => (
    <ChampDate valeur={valeur} onChange={onChange} libelle={libelle} max={aujourdHui} valide={valide} />
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paiement-modal-title"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      // Échap depuis la fenêtre : traité ici, sans remonter à l'écoute de la page (une seule fermeture).
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
      className="fen-rapide-voile"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
    >
      <div
        style={{
          background: '#fff', borderRadius: 8, padding: 24, maxWidth: 560, width: '92%',
          boxShadow: '0 20px 40px rgba(0,0,0,0.25)', maxHeight: '90vh', overflowY: 'auto',
        }}
      >
        <h3 id="paiement-modal-title" className="fen-rapide-titre" style={{ margin: '0 0 12px', fontSize: 18, color: VERT_FONCE }}>
          {tp('titre', { numero: numeroDe(facture) })}
        </h3>

        {!dateSeule && <ChoixOnglet onglet={onglet} onChoisir={setOnglet} tp={tp} />}

        {ecranFinal ? (
          <div
            className="fen-rapide-bloc"
            style={{
              display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16,
              padding: '10px 12px', borderRadius: 6, border: `1px solid ${VERT}`, background: FOND_VERT, fontSize: 13,
            }}
          >
            <span style={{ fontWeight: 600, color: VERT_FONCE, flex: '1 1 160px' }}>{numeroDe(facture)}</span>
            <span style={{ fontWeight: 700, whiteSpace: 'nowrap', color: VERT_FONCE }}>{montant(facture)}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: VERT_FONCE, fontSize: 12, fontWeight: 600 }}>
              {tp('datePaiement')}
              {champDate(jourFinal, setJourFinal, `${tp('datePaiement')} ${numeroDe(facture)}`)}
            </span>
          </div>
        ) : (
          <ListeAcomptes
            acomptes={acomptes} jours={jours} setJours={setJours} montant={montant} champDate={champDate}
            aujourdHui={aujourdHui} tp={tp}
          />
        )}

        {jourSolde && !ecranFinal && (
          <label
            data-paiement-solde="oui"
            className="fen-rapide-bloc"
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 8, margin: '0 0 16px', padding: '10px 12px', borderRadius: 6,
              fontSize: 12, lineHeight: 1.45, fontWeight: 600, color: VERT_FONCE, border: `1px solid ${VERT}`,
              background: FOND_VERT, cursor: 'pointer',
            }}
          >
            <input type="checkbox" checked={solder} onChange={() => setSolder(v => !v)} style={{ accentColor: VERT }} />
            {tp('soldeAcomptes', { numero: numeroDe(facture), date: formaterDatePaiement(jourSolde) })}
          </label>
        )}
        {jourSolde && ecranFinal && (
          <p
            data-paiement-solde="info"
            style={{ margin: '0 0 16px', fontSize: 12, lineHeight: 1.45, color: VERT_FONCE }}
          >
            {tp('soldeAcomptesFinale', { date: formaterDatePaiement(jourSolde) })}
          </p>
        )}

        <p className="aide-champ" style={{ margin: '0 0 16px', fontSize: 11, color: jourInvalide ? ROUGE : 'var(--tv-text-mid, #888)' }}>
          {tp(texteAide(jourInvalide, ecranFinal && jourFinal === '', ecranFinal && jourSolde !== null && jourFinal === jourSolde))}
        </p>

        <div className="fen-rapide-pied" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '8px 16px', borderRadius: 4, border: '1px solid var(--tv-border, #ddd)', background: '#fff', cursor: 'pointer' }}
          >
            {tp('annuler')}
          </button>
          <button
            type="button"
            disabled={!actif}
            onClick={() => { void enregistrer() }}
            className="factures-valider"
            style={{
              padding: '8px 16px', borderRadius: 4, border: 'none', fontWeight: 700,
              background: actif ? VERT : 'var(--tv-green, #ddd)', color: actif ? '#fff' : 'var(--tv-card-bg, #666)', cursor: actif ? 'pointer' : 'not-allowed',
            }}
          >
            {tp('enregistrer')}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Texte sous la date : refus, jour à indiquer (aucun jour enregistré), jour du dernier acompte prérempli (l'information
 * du solde le dit déjà : pas de « date du jour par défaut »), ou aide par défaut.
 */
function texteAide(jourInvalide: boolean, jourAIndiquer: boolean, jourDuSoldePropose: boolean): string {
  if (jourInvalide) return 'dateInvalide'
  if (jourAIndiquer) return 'aideDateInconnue'
  return jourDuSoldePropose ? 'aideDateSolde' : 'aideDate'
}

/** Libellé du badge d'une facture payée avec son jour (« Payée le 01/12/2026 »), ou null sans jour enregistré. */
export function libellePayeeLe(doc: object, t: (cle: string) => string): string | null {
  const jour = datePaiementDe(doc)
  return jour ? remplir(t('proDash.factures.paiement.payeeLe'), { date: formaterDatePaiement(jour) }) : null
}
