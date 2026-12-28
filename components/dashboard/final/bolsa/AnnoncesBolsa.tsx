'use client'

import type { ReactNode } from 'react'
import { Bell } from 'lucide-react'
import { estDansLaCategorie, estNouvelle, rangerAnnonces, type AnnonceLue } from '@/lib/marches/annonces'
import type { CandidatureLue } from '@/lib/marches/candidatures'
import type { BilanRecherche } from '@/lib/marches/types'
import { useLocale } from '@/lib/i18n/context'
import { Compteur } from '../commun/Etiquettes'
import { accorder, POINT } from '../commun/formats'
import { phraseDuManque, type Manque } from '../commun/manque'
import { CarteAnnonce, type GestesDeLAnnonce } from './CarteAnnonce'
import { ZoneDeRecherche, type ZoneDeRechercheProps } from './ZoneDeRecherche'

interface AnnoncesBolsaProps extends Omit<ZoneDeRechercheProps, 'isPt'> {
  annonces: readonly AnnonceLue[]
  /** Pourquoi les annonces de la base manquent, si elles manquent. */
  manque?: Manque
  /** Réponse de la société à chaque annonce. */
  candidatures: ReadonlyMap<string, CandidatureLue>
  /** Lire la liste en entier n'a pas été possible : la base en a plus que la route n'en rend. */
  coupee: boolean
  bilan: BilanRecherche | null
  /** Ouvre les préférences ; absent si la société reçoit déjà les annonces. */
  activer?: () => void
  gestes: GestesDeLAnnonce
  ouvrir: (annonce: AnnonceLue) => void
}

/** Premier onglet : la recherche, les marchés publics trouvés, puis les annonces des clients et des sociétés. */
export function AnnoncesBolsa({ annonces, manque, candidatures, coupee, bilan, activer, gestes, ouvrir, ...recherche }: Readonly<AnnoncesBolsaProps>) {
  const isPt = useLocale() === 'pt'
  const { categorie, type } = recherche
  const { publiques, privees } = rangerAnnonces(annonces.filter((annonce) => !categorie || estDansLaCategorie(annonce, categorie)))
  const nonLues = manque && phraseDuManque(manque, isPt)
  const candidatees = new Set(candidatures.keys())
  const carte = (annonce: AnnonceLue) => (
    <CarteAnnonce
      key={annonce.id} annonce={annonce} candidature={candidatures.get(annonce.id)} nouvelle={estNouvelle(annonce, candidatees)}
      gestes={gestes} isPt={isPt} ouvrir={() => ouvrir(annonce)}
    />
  )
  return (
    <>
      {activer && <Activation activer={activer} isPt={isPt} />}
      <ZoneDeRecherche {...recherche} isPt={isPt} />
      {coupee && <p className="cap">{isPt ? 'Lista incompleta: só são apresentados os anúncios mais recentes.' : 'Liste incomplète : seules les annonces les plus récentes sont affichées.'}</p>}
      {type !== 'prives' && (
        <Section
          titre={isPt ? 'Concursos públicos encontrados' : 'Marchés publics trouvés'} phrase={provenance(bilan, isPt)}
          vide={nonLues ?? (isPt ? 'Nenhum concurso público nas suas especialidades.' : "Aucun appel d'offres public dans vos spécialités.")} sansNombre={manque !== undefined}
        >
          {publiques.map(carte)}
        </Section>
      )}
      {type !== 'publics' && (
        <Section
          titre={isPt ? 'Anúncios de clientes e subempreitadas' : 'Annonces de clients et sous-traitances'}
          vide={nonLues ?? (isPt ? 'Nenhum anúncio nas suas especialidades.' : 'Aucune annonce dans vos spécialités.')} sansNombre={manque !== undefined}
        >
          {privees.map(carte)}
        </Section>
      )}
    </>
  )
}

interface SectionProps {
  titre: string
  phrase?: string
  vide: string
  /** Liste non lue : pas de zéro à côté du titre. */
  sansNombre?: boolean
  children: readonly ReactNode[]
}

function Section({ titre, phrase, vide, sansNombre = false, children }: Readonly<SectionProps>) {
  return (
    <>
      <h2 className="bo-h">{titre}{!sansNombre && <> <Compteur>{children.length}</Compteur></>}</h2>
      {phrase && <p className="cap">{phrase}</p>}
      <div className="bo-grid">{children.length > 0 ? children : <p className="vazio">{vide}</p>}</div>
    </>
  )
}

const SOURCES: readonly { nom: (isPt: boolean) => string; cles: readonly string[] }[] = [
  { nom: () => 'BOAMP', cles: ['boamp', 'marches_online'] },
  { nom: () => 'TED', cles: ['ted'] },
  { nom: () => 'BASE.gov', cles: ['base_gov'] },
  { nom: (isPt) => (isPt ? 'plataformas e câmaras municipais' : 'plateformes et mairies'), cles: ['stored'] },
]

/** D'où viennent ces marchés : le compte de chaque source après une recherche, sinon les portails en général. */
function provenance(bilan: BilanRecherche | null, isPt: boolean): string {
  const debut = isPt ? 'Encontrados nos portais oficiais de contratação pública' : 'Trouvés sur les portails officiels des marchés publics'
  if (!bilan) return `${debut}.`
  const { sources = {}, totalScanned = 0, totalFiltered = 0 } = bilan
  const comptes = SOURCES.map(({ nom, cles }) => ({ nom: nom(isPt), n: cles.reduce((total, cle) => total + (sources[cle] ?? 0), 0) })).filter(({ n }) => n > 0)
  const analyses = `${totalScanned} ${accorder(totalScanned, isPt ? 'analisado' : 'analysé', isPt ? 'analisados' : 'analysés', isPt)}`
  const retenus = `${totalFiltered} ${accorder(totalFiltered, isPt ? 'relevante' : 'pertinent', isPt ? 'relevantes' : 'pertinents', isPt)}`
  const phrase = [debut, ...comptes.map(({ nom, n }) => `${nom} ${n}`), analyses, retenus].join(POINT)
  return `${phrase}.`
}

function Activation({ activer, isPt }: Readonly<{ activer: () => void; isPt: boolean }>) {
  return (
    <div className="cia-al">
      <div className="cia-a info">
        <Bell className="i" aria-hidden="true" />
        <span>{isPt ? 'Ative a Bolsa de oportunidades nas definições para receber oportunidades personalizadas.' : "Activez la Bourse d'opportunités dans les paramètres pour recevoir des opportunités adaptées à votre activité."}</span>
        <button type="button" className="btn btn-sm" onClick={activer}>{isPt ? 'Definições' : 'Paramètres'}</button>
      </div>
    </div>
  )
}
