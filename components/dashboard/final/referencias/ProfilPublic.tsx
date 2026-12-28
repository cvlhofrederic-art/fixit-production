'use client'

import { useState, type ReactNode } from 'react'
import { CircleCheck } from 'lucide-react'
import type { ConditionsDuPro } from '@/hooks/dashboard/useConditionsIntervention'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import { getProfilePath } from '@/lib/utils'
import { initiales } from '../commun/Avatar'
import { COUPER } from '../commun/classes'
import { phrasesDesConditions } from '../commun/conditions'

interface ProfilPublicProps {
  artisan: Artisan
  conditions: Pick<ConditionsDuPro, 'pret' | 'enregistrees' | 'aujourdhui'>
}

/** Lues avec la fiche sans être décrites par le type Artisan. */
interface FicheAvecZones { intervention_zones?: { regions?: unknown; departments?: unknown; cities?: unknown } | null }

const ZONES_MONTREES = 3

/** Zones choisies par la société, de la plus grande à la plus petite ; au-delà de trois, leur nombre. */
function zonesDe(artisan: Artisan, isPt: boolean): string {
  const { regions, departments, cities } = (artisan as FicheAvecZones).intervention_zones ?? {}
  const zones = [regions, departments, cities].flatMap((liste) => (Array.isArray(liste) ? liste : [])).filter((zone) => typeof zone === 'string' && zone.trim() !== '')
  const restantes = zones.length - ZONES_MONTREES
  if (restantes <= 0) return zones.join(' · ')
  return `${zones.slice(0, ZONES_MONTREES).join(' · ')} + ${restantes} ${isPt ? 'outras' : 'autres'}`
}

/** Texte de présentation. Les horaires par prestation sont rangés à sa fin (`<!--DS:…-->`) : la page publique ne les montre pas. */
const presentationDe = ({ bio }: Artisan): string => bio?.split('<!--DS:', 1)[0].trim() ?? ''

/** Un membre de l'équipe ne reçoit pas toujours toute la fiche de sa société : un champ absent n'y est pas forcément vide. */
function champVide(artisan: Artisan, champ: string, isPt: boolean): string {
  if (estSousCompteSociete(artisan) && !(champ in artisan)) return isPt ? 'Não apresentado nesta conta' : 'Non affiché dans ce compte'
  return isPt ? 'Não preenchido' : 'Non renseigné'
}

export function LienDuProfil({ artisan, className, children }: Readonly<{ artisan: Artisan; className?: string; children: ReactNode }>) {
  const locale = useLocale()
  const adresse = getProfilePath({ slug: artisan.slug, id: idFicheDocuments(artisan) ?? artisan.id, legal_form: artisan.legal_form }, locale)
  const nouvelOnglet = locale === 'pt' ? 'Ver a página pública (novo separador)' : 'Voir la page publique (nouvel onglet)'
  return <a className={className} href={adresse} target="_blank" rel="noreferrer noopener" title={nouvelOnglet}>{children}</a>
}

/** Ce que voit un client sur la page de la société : seulement ce qu'elle a renseigné. */
export default function ProfilPublic({ artisan, conditions: { pret, enregistrees, aujourdhui } }: Readonly<ProfilPublicProps>) {
  const isPt = useLocale() === 'pt'
  const phrases = phrasesDesConditions(enregistrees, aujourdhui, isPt)
  const zones = zonesDe(artisan, isPt)
  const nonLues = isPt ? 'Não carregadas' : 'Non chargées'
  return (
    <article className="card pp-card">
      <h2 className="oc-h">{isPt ? 'Perfil público na Montra' : 'Profil public sur la Vitrine'}</h2>
      <LienDuProfil artisan={artisan} className="cap oc-act">{isPt ? 'Pré-visualização' : 'Aperçu'}</LienDuProfil>
      <div className="pp-top">
        <PhotoDuProfil artisan={artisan} />
        <div style={COUPER}>
          <b>{artisan.company_name || champVide(artisan, 'company_name', isPt)}</b>
          <small>{zones || champVide(artisan, 'intervention_zones', isPt)}</small>
        </div>
      </div>
      <h3 className="pp-h">{isPt ? 'Sobre' : 'À propos'}</h3>
      <p style={COUPER}>{presentationDe(artisan) || champVide(artisan, 'bio', isPt)}</p>
      <h3 className="pp-h">{isPt ? 'Condições de intervenção' : "Conditions d'intervention"}</h3>
      {phrases.length > 0
        ? <ul className="pp-cond">{phrases.map((phrase) => <li key={phrase}><CircleCheck className="i" aria-hidden="true" />{phrase}</li>)}</ul>
        : <p>{pret ? champVide(artisan, 'conditions_intervention', isPt) : nonLues}</p>}
    </article>
  )
}

/** Photo de profil, celle que montre la page publique (elle ne montre pas le logo) ; sans elle, les initiales. */
function PhotoDuProfil({ artisan: { profile_photo_url: photo, company_name: nom } }: Readonly<Pick<ProfilPublicProps, 'artisan'>>) {
  const [illisible, setIllisible] = useState(false)
  if (!photo || illisible) return <span className="pp-logo" aria-hidden="true">{initiales(nom ?? '')}</span>
  // Image déjà petite, dont l'adresse peut être celle de n'importe quel dépôt : next/image n'y gagnerait rien.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pp-logo" src={photo} alt="" onError={() => setIllisible(true)} />
}
