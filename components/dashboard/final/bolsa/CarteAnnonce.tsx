'use client'

import { Building2, Check, ExternalLink, MapPin, MessagesSquare, Send, ShieldCheck, type LucideIcon } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { budgetDe, estComplete, estExpiree, estUrgente, type AnnonceLue } from '@/lib/marches/annonces'
import type { CandidatureLue } from '@/lib/marches/candidatures'
import { classes, couperUnMotLong } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, euros, jourMoisAnnee } from '../commun/formats'
import { ouverture } from '../commun/TableauAdaptatif'
import { annonceurDe, deuxPoints, dire, enJours, GENRES, nomDeCategorie } from './textes'

/** Ce qu'une annonce laisse faire. */
export interface GestesDeLAnnonce {
  /** Absent : ce compte ne répond pas aux annonces. */
  candidater?: (annonce: AnnonceLue) => void
  ecrire: (candidature: CandidatureLue) => void
}

export interface AnnonceProps {
  annonce: AnnonceLue
  /** Réponse déjà envoyée par la société. */
  candidature?: CandidatureLue
  nouvelle: boolean
  gestes: GestesDeLAnnonce
  isPt: boolean
}

/** Au-delà, la suite se lit dans la fiche : un avis public peut faire plusieurs pages. */
const LETTRES_DE_LA_CARTE = 220
const debutDe = (texte: string): string => (texte.length > LETTRES_DE_LA_CARTE ? `${texte.slice(0, LETTRES_DE_LA_CARTE).trimEnd()}…` : texte)

const jour = (cle: string): string => (cle ? jourMoisAnnee(dateDeCle(cle)) : ABSENT)

/** Carte d'une annonce ; un clic hors de ses boutons ouvre sa fiche. */
export function CarteAnnonce({ ouvrir, ...props }: Readonly<AnnonceProps & { ouvrir: () => void }>) {
  const { annonce, isPt } = props
  const { genre, titre, description, categorie, ville } = annonce
  const Icone = GENRES[genre].icone
  return (
    <article className={classes('card bo-c ax-abre', estExpiree(annonce) && 'bo-x')} {...ouverture(ouvrir)}>
      <div className="rc-h">
        <span className={`svc-ic bo-o-${genre}`}><Icone className="i" aria-hidden="true" /></span>
        <span className="rc-ht"><b>{dire(GENRES[genre].court, isPt)}</b><small>{nomDeCategorie(categorie, isPt)}</small></span>
        <EtatDeLAnnonce {...props} />
      </div>
      <h3 style={couperUnMotLong(titre)}>{titre || ABSENT}</h3>
      <Ligne icone={Building2} texte={auteurDe(annonce, isPt)} />
      {ville && <Ligne icone={MapPin} texte={ville} />}
      {description && <p className="bo-d" style={couperUnMotLong(description)}>{debutDe(description)}</p>}
      <Exigences annonce={annonce} isPt={isPt} />
      <Reperes annonce={annonce} isPt={isPt} />
      <BoutonsDeLAnnonce {...props} />
    </article>
  )
}

const Ligne = ({ icone: Icone, texte }: Readonly<{ icone: LucideIcon; texte: string }>) => (
  <p className="bo-m" style={couperUnMotLong(texte)}><Icone className="i" aria-hidden="true" />{texte}</p>
)

function auteurDe(annonce: AnnonceLue, isPt: boolean): string {
  if (annonce.genre === 'pub' && !annonce.annonceur) return isPt ? 'Entidade não indicada' : 'Acheteur non indiqué'
  const viaRecruter = isPt ? ' · via Recrutar subempreiteiros' : ' · via Recruter des sous-traitants'
  return annonceurDe(annonce, isPt) + (annonce.genre === 'sub' ? viaRecruter : '')
}

/** Pourquoi l'annonce ne se prend plus, ou rien. Une offre déjà envoyée reste ouverte même si les places sont prises. */
function clotureDe(annonce: AnnonceLue, dejaCandidat: boolean, isPt: boolean): string | undefined {
  if (annonce.contratSigne) return isPt ? 'Contrato já assinado' : 'Contrat déjà signé'
  if (estExpiree(annonce)) return isPt ? 'Expirado' : 'Expiré'
  if (estComplete(annonce) && !dejaCandidat) return isPt ? 'Completo' : 'Complet'
  return undefined
}

function urgenceEnMots(jours: number, isPt: boolean): string {
  if (jours === 0) return isPt ? 'Termina hoje' : "Se termine aujourd'hui"
  return `${isPt ? 'Urgente' : 'Urgent'} · ${enJours(jours, isPt)}`
}

/** Une seule étiquette, la plus importante. */
export function EtatDeLAnnonce({ annonce, nouvelle, candidature, isPt }: Readonly<Pick<AnnonceProps, 'annonce' | 'nouvelle' | 'candidature' | 'isPt'>>) {
  const cloture = clotureDe(annonce, candidature !== undefined, isPt)
  if (cloture) return <Statut ton="mute">{cloture}</Statut>
  const { jours } = annonce
  if (jours !== null && estUrgente(annonce)) return <Statut ton={jours <= 1 ? 'bad' : 'warn'}>{urgenceEnMots(jours, isPt)}</Statut>
  return nouvelle && <Statut ton="info">{isPt ? 'Nova' : 'Nouvelle'}</Statut>
}

export function Exigences({ annonce: { decennale, exigences }, isPt }: Readonly<Pick<AnnonceProps, 'annonce' | 'isPt'>>) {
  const exige = isPt ? 'Exigido' : 'Exigé'
  return (
    <>
      {decennale && <p className="rc-req"><ShieldCheck className="i" aria-hidden="true" />{isPt ? 'Seguro decenal exigido' : 'Assurance décennale exigée'}</p>}
      {exigences.length > 0 && <p className="rc-req"><ShieldCheck className="i" aria-hidden="true" />{`${exige}${deuxPoints(isPt)} ${exigences.join(', ')}`}</p>}
    </>
  )
}

/** Budget, date limite et date de publication. */
export function Reperes({ annonce, isPt }: Readonly<Pick<AnnonceProps, 'annonce' | 'isPt'>>) {
  const budget = budgetDe(annonce)
  return (
    <div className="bo-f">
      <span><small>{libelleDuBudget(annonce, isPt)}</small><b>{budget === null ? ABSENT : euros(budget)}</b></span>
      <span><small>{isPt ? 'Prazo' : 'Délai'}</small><b className={estUrgente(annonce) ? 'bad' : undefined}>{annonce.contratSigne ? ABSENT : jour(annonce.limite)}</b></span>
      <span><small>{isPt ? 'Publicado' : 'Publié'}</small><b>{jour(annonce.publiee)}</b></span>
    </div>
  )
}

function libelleDuBudget({ genre, contratSigne, budgetMin, budgetMax }: AnnonceLue, isPt: boolean): string {
  if (contratSigne) return isPt ? 'Valor do contrato' : 'Montant du contrat'
  if (genre === 'pub') return isPt ? 'Preço base' : 'Prix de base'
  // Un client peut ne donner que le bas de sa fourchette.
  if (budgetMax === null && budgetMin !== null) return isPt ? 'Orçamento mín.' : 'Budget min.'
  return isPt ? 'Orçamento máx.' : 'Budget max.'
}

/** Répondre, écrire à l'annonceur, ou ouvrir le site d'où vient un marché public. */
export function BoutonsDeLAnnonce({ annonce, candidature, gestes, isPt }: Readonly<AnnonceProps>) {
  if (candidature) {
    return (
      <div className="bo-a">
        <button type="button" className="btn" onClick={() => gestes.ecrire(candidature)}><MessagesSquare className="i" aria-hidden="true" />{isPt ? 'Mensagens' : 'Messages'}</button>
        <span className="bo-env"><Check className="i" aria-hidden="true" />{isPt ? 'Proposta enviada' : 'Offre envoyée'}</span>
      </div>
    )
  }
  if (annonce.genre === 'pub') return <div className="bo-a"><SiteDOrigine annonce={annonce} isPt={isPt} /></div>
  const { candidater } = gestes
  return candidater && (
    <div className="bo-a">
      <button type="button" className="btn btn-y" disabled={estExpiree(annonce) || estComplete(annonce)} onClick={() => candidater(annonce)}>
        <Send className="i" aria-hidden="true" />{isPt ? 'Candidatar-me' : 'Candidater'}
      </button>
    </div>
  )
}

/** Un marché public se répond toujours sur son site : jamais de candidature dans le logiciel. */
function SiteDOrigine({ annonce, isPt }: Readonly<Pick<AnnonceProps, 'annonce' | 'isPt'>>) {
  if (!annonce.lien) return <span className="cap">{isPt ? 'Endereço do anúncio não indicado pela fonte' : "Adresse de l'annonce non donnée par la source"}</span>
  const ferme = !annonce.contratSigne && estExpiree(annonce)
  const repondre = isPt ? 'Candidatar no site da fonte' : 'Candidater sur le site source'
  const consulter = isPt ? 'Ver' : 'Voir'
  return (
    <a
      className={classes('btn', !annonce.contratSigne && 'btn-y', ferme && 'off')} href={annonce.lien} target="_blank" rel="noopener noreferrer"
      aria-disabled={ferme || undefined} tabIndex={ferme ? -1 : undefined}
    >
      <ExternalLink className="i" aria-hidden="true" />{annonce.contratSigne ? consulter : repondre}
    </a>
  )
}
