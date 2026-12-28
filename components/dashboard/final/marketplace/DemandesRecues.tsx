'use client'

import { CalendarClock, Phone, ShoppingCart } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import type { DemandeLue } from '@/lib/marketplace/annonces'
import { texteCorrespond } from '@/lib/recherche/texte-correspond'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT, euros, jourMoisAnnee } from '../commun/formats'
import { estManque, type Manque } from '../commun/manque'
import { ListeNonLue, SuiteNonLue } from './ListeIncomplete'
import { citer, dire, enTeteDePhrase, motsDeLaDemande, nomDeLaReponse, REPONSES } from './textes'

export type ReponseDuVendeur = 'accepted' | 'rejected'

interface DemandesRecuesProps {
  demandes: readonly DemandeLue[] | Manque
  relire: () => Promise<boolean>
  /** Seulement les plus récentes. */
  coupee: boolean
  recherche: string
  titreDe: (annonceId: string) => string
  /** Nom de la fiche publique du demandeur ; vide si elle ne se lit pas. */
  nomDe: (compte: string) => string
  /** Son téléphone, seulement pour une demande acceptée. */
  telephoneDe: (compte: string) => string
  /** Absent : ce compte ne répond pas. */
  repondre?: (demande: DemandeLue, reponse: ReponseDuVendeur, bouton: HTMLButtonElement) => void
  enCours: (demandeId: string) => boolean
}

/** Demandes d'achat et de location reçues, celles à traiter d'abord. */
export function DemandesRecues({ demandes, relire, coupee, recherche, titreDe, nomDe, telephoneDe, repondre, enCours }: Readonly<DemandesRecuesProps>) {
  const isPt = useLocale() === 'pt'
  if (estManque(demandes)) return <ListeNonLue manque={demandes} relire={relire} />
  const trouvees = demandes.filter((demande) => texteCorrespond(recherche, [
    titreDe(demande.annonceId), nomDe(demande.acheteurId), demande.message, motsDeLaDemande(demande.type, isPt), nomDeLaReponse(demande.statut, isPt),
  ]))
  return (
    <div className="mk-list">
      {demandes.length === 0 && (
        <EtatVide carte titre={isPt ? 'Sem pedidos recebidos' : 'Aucune demande reçue'} phrase={isPt ? 'Os pedidos dos compradores aparecerão aqui' : 'Les demandes des acheteurs apparaîtront ici'} />
      )}
      {demandes.length > 0 && trouvees.length === 0 && <EtatVide carte titre={isPt ? 'Nenhum pedido corresponde à pesquisa' : 'Aucune demande ne correspond à la recherche'} />}
      {trouvees.map((demande) => (
        <Demande
          key={demande.id} demande={demande} annonce={titreDe(demande.annonceId)} nom={nomDe(demande.acheteurId)}
          telephone={demande.statut === 'acceptee' ? telephoneDe(demande.acheteurId) : ''} repondre={repondre} enCours={enCours(demande.id)}
        />
      ))}
      <SuiteNonLue coupee={coupee} />
    </div>
  )
}

const jour = (cle: string): string => (cle ? jourMoisAnnee(dateDeCle(cle)) : ABSENT)

function resumeDe({ type, jour: recue, debut, fin, prix }: DemandeLue, annonce: string, isPt: boolean): string {
  const periode = isPt ? `de ${jour(debut)} a ${jour(fin)}` : `du ${jour(debut)} au ${jour(fin)}`
  const propose = isPt ? 'preço proposto' : 'prix proposé'
  return [
    annonce || (isPt ? 'Anúncio eliminado' : 'Annonce supprimée'), `${isPt ? 'recebido a' : 'reçue le'} ${jour(recue)}`,
    type === 'location' && (debut || fin) && periode, prix !== null && `${propose} ${euros(prix)}`,
  ].filter(Boolean).join(' · ')
}

interface DemandeProps extends Pick<DemandesRecuesProps, 'repondre'> {
  demande: DemandeLue
  annonce: string
  nom: string
  telephone: string
  enCours: boolean
}

function Demande({ demande, annonce, nom, telephone, repondre, enCours }: Readonly<DemandeProps>) {
  const isPt = useLocale() === 'pt'
  const { type, statut, message } = demande
  const mots = motsDeLaDemande(type, isPt)
  const titre = nom ? `${nom} · ${mots}` : enTeteDePhrase(mots)
  const resume = resumeDe(demande, annonce, isPt)
  const aTraiter = statut === 'attente' && repondre
  return (
    <article className="card mk-m" aria-busy={enCours}>
      <Tuile grande icone={type === 'achat' ? ShoppingCart : CalendarClock} teinte={type === 'achat' ? 'b' : 't'} />
      <div className="mk-mb">
        {statut && <Statut ton={REPONSES[statut].ton}>{dire(REPONSES[statut].nom, isPt)}</Statut>}
        <h3 style={couperUnMotLong(titre)}>{titre}</h3>
        <p className="cap" style={couperUnMotLong(resume)}>{resume}</p>
        {message && <p className="bo-d" style={COUPER}>{citer(message, isPt)}</p>}
      </div>
      {(aTraiter || telephone) && (
        <div className="oc-acts">
          {aTraiter && (
            <>
              <button type="button" className="btn btn-sm btn-y" disabled={enCours} aria-label={`${isPt ? 'Aceitar' : 'Accepter'} ${titre}`} onClick={(e) => aTraiter(demande, 'accepted', e.currentTarget)}>{isPt ? 'Aceitar' : 'Accepter'}</button>
              <button type="button" className="btn btn-sm" disabled={enCours} aria-label={`${isPt ? 'Recusar' : 'Refuser'} ${titre}`} onClick={(e) => aTraiter(demande, 'rejected', e.currentTarget)}>{isPt ? 'Recusar' : 'Refuser'}</button>
            </>
          )}
          {telephone && <a className="btn btn-sm" href={lienTelephone(telephone)}><Phone className="i" aria-hidden="true" />{telephone}</a>}
        </div>
      )}
    </article>
  )
}

export const lienTelephone = (numero: string): string => `tel:${numero.replaceAll(/[^\d+]/g, '')}`
