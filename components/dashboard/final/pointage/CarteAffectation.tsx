'use client'

import { useId, type CSSProperties, type ReactNode } from 'react'
import { Locate, LocateFixed, Map as Carte, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { libelleBoutonPlacer } from '@/components/dashboard/btp/pointage/textes'
import {
  nomMembre, type Affectations, type ChantierAAffecter, type EquipeAAffecter, type MembreAAffecter,
} from '@/components/dashboard/btp/pointage/useAffectations'
import type { EquipeBTP, Membre } from '@/lib/btp/equipes'
import { estDansLEquipe } from '@/lib/btp/equipes'
import { adresseComplete, lienCarte } from '@/lib/btp/geocodage'
import { coordonneesValides } from '@/lib/btp/pointage-geo'
import type { StatutCompte } from '@/lib/btp/pointage-regles'
import { Avatar } from '../commun/Avatar'
import { classes } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { ABSENT, compte, POINT } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { nomDuRole } from '../commun/roles'
import { metierDeLEquipe, specialiteDe } from '../equipes/lignes'

const RAYON = { min: 50, max: 500, pas: 25 } as const

interface CarteAffectationProps {
  chantier: ChantierAAffecter
  numero?: string
  affectations: Affectations
  /** Faux : la base ne sait pas encore affecter une personne seule. */
  individuelle: boolean
  /** null : comptes illisibles ; rien n'est dit plutôt qu'un faux « sans compte ». */
  comptes: Record<string, StatutCompte> | null
  isPt: boolean
}

/** Un chantier en cours : sa position, le rayon où le pointage démarre, et qui y travaille. */
export default function CarteAffectation({ chantier, numero, affectations, individuelle, comptes, isPt }: Readonly<CarteAffectationProps>) {
  const { membres, equipes, brouillon, modifie, basculerMembre, basculerEquipe, oublier, enregistrer, occupe, mesureEnCours, titreChantier } = affectations
  const { id, titre } = chantier
  const choix = brouillon(chantier)
  const enAttente = occupe === id || mesureEnCours === id
  const change = modifie(chantier)
  const enregistrerSiChange = () => {
    if (change) void enregistrer(chantier)
    else toast.info(isPt ? 'Nada mudou nesta obra.' : "Rien n'a changé sur ce chantier.")
  }
  return (
    <article className="card at-c">
      <div className="at-h">
        <Tuile {...metierDe(titre ?? '')} />
        {numero && <b className="ref">{numero}</b>}
        <div><h3>{titre || ABSENT}</h3><span className="cap" title={adresseComplete(chantier)}>{[texte(chantier.adresse), texte(chantier.ville)].filter(Boolean).join(', ') || ABSENT}</span></div>
      </div>
      <Position chantier={chantier} affectations={affectations} isPt={isPt} />
      <Rayon chantier={chantier} affectations={affectations} isPt={isPt} />
      <Coches nom={isPt ? 'Colaboradores' : 'Collaborateurs'} vide={membres.length === 0 && (isPt ? 'Nenhum colaborador em Equipas.' : 'Aucun employé dans Équipes.')}>
        {membres.map((membre) => (
          <CocheMembre
            key={membre.id} membre={membre} coche={choix.membres.includes(membre.id)} individuelle={individuelle} basculer={() => basculerMembre(chantier, membre.id)}
            statut={comptes && (comptes[membre.id] ?? 'aucun')} isPt={isPt}
          />
        ))}
      </Coches>
      <Coches nom={isPt ? 'Equipas' : 'Équipes'} vide={equipes.length === 0 && (isPt ? 'Nenhuma equipa em Equipas.' : 'Aucune équipe dans Équipes.')}>
        {equipes.map((equipe) => {
          const ailleurs = equipe.chantierId && equipe.chantierId !== id && !choix.equipes.includes(equipe.id)
          const actuellement = isPt ? 'atualmente em' : 'actuellement sur'
          return (
            <label key={equipe.id} className="ck-c">
              <input type="checkbox" checked={choix.equipes.includes(equipe.id)} onChange={() => basculerEquipe(chantier, equipe.id)} />
              <TuileDeLEquipe equipe={equipe} isPt={isPt} />
              <span><b>{equipe.nom || ABSENT}</b><small>{composition(equipe, membres, isPt)}{ailleurs && ` · ${actuellement} « ${titreChantier(equipe.chantierId)} »`}</small></span>
            </label>
          )
        })}
      </Coches>
      <div className={classes('at-f', change && 'at-btns')}>
        {change && <button type="button" className="btn" disabled={enAttente} onClick={() => oublier(id)}>{isPt ? 'Cancelar' : 'Annuler'}</button>}
        <button type="button" className="btn btn-y" disabled={enAttente} aria-label={`${isPt ? 'Guardar' : 'Enregistrer'} ${titre}`} onClick={enregistrerSiChange}>{isPt ? 'Guardar' : 'Enregistrer'}</button>
      </div>
    </article>
  )
}

type PartieProps = Pick<CarteAffectationProps, 'chantier' | 'affectations' | 'isPt'>

/** « 41.15360 » : cinq décimales, un mètre près. */
const coordonnee = (valeur: number): string => valeur.toFixed(5)

function Position({ chantier, affectations: { localiser, placerIci, occupe, mesureEnCours }, isPt }: Readonly<PartieProps>) {
  const { id, titre, latitude, longitude } = chantier
  const placee = coordonneesValides(latitude, longitude) ? { latitude: latitude as number, longitude: longitude as number } : null
  const relocaliser = isPt ? 'Relocalizar a morada' : "Relocaliser l'adresse"
  const localiserPremiere = isPt ? 'Localizar a morada' : "Localiser l'adresse"
  const placer = libelleBoutonPlacer(mesureEnCours === id, isPt)
  const occupee = occupe === id
  const sansPosition = isPt
    ? 'Sem posição GPS, o registo automático não pode iniciar nesta obra.'
    : 'Sans position GPS, le pointage automatique ne peut pas démarrer sur ce chantier.'
  const aVerifier = isPt
    ? 'Verifique no mapa que a posição é a da obra (e não o centro da localidade) antes de ativar o registo automático.'
    : "Vérifiez sur la carte que la position est celle du chantier (et non le centre de la commune) avant d'activer le pointage automatique."
  const localisation = placee ? relocaliser : localiserPremiere
  const surLaCarte = isPt ? 'verifique no mapa' : 'vérifiez sur la carte'
  return (
    <>
      <div className="at-gps" title={placee ? aVerifier : undefined}>
        <MapPin className="i" aria-hidden="true" />
        <span>{placee ? `${coordonnee(placee.latitude)}, ${coordonnee(placee.longitude)}${POINT}${surLaCarte}` : sansPosition}</span>
        {placee && <span className="ax-sr">{aVerifier}</span>}
      </div>
      <div className="at-btns">
        {placee && (
          <a className="btn btn-sm" href={lienCarte(placee.latitude, placee.longitude)} target="_blank" rel="noopener noreferrer" aria-label={`${isPt ? 'Ver no mapa' : 'Voir sur la carte'} ${titre}`}>
            <Carte className="i" aria-hidden="true" />{isPt ? 'Ver no mapa' : 'Voir sur la carte'}
          </a>
        )}
        <button type="button" className="btn btn-sm" disabled={occupee || mesureEnCours === id} aria-label={`${localisation} ${titre}`} onClick={() => { void localiser(chantier) }}>
          <Locate className="i" aria-hidden="true" />{localisation}
        </button>
        <button
          type="button" className="btn btn-sm" disabled={occupee || mesureEnCours !== null} aria-busy={mesureEnCours === id} aria-label={`${placer} ${titre}`}
          onClick={() => { void placerIci(chantier) }}
        >
          <LocateFixed className="i" aria-hidden="true" />{placer}
        </button>
      </div>
    </>
  )
}

function Rayon({ chantier, affectations: { brouillon, changerRayon }, isPt }: Readonly<PartieProps>) {
  const id = useId()
  const { rayon } = brouillon(chantier)
  const rempli = Math.min(100, Math.max(0, ((rayon - RAYON.min) / (RAYON.max - RAYON.min)) * 100))
  const style: CSSProperties & { '--p': string } = { '--p': `${rempli.toFixed(1)}%` }
  return (
    <div className="fld">
      <label htmlFor={id}>{isPt ? 'Raio' : 'Rayon'}</label>
      <div className="rng">
        <input
          id={id} type="range" min={RAYON.min} max={RAYON.max} step={RAYON.pas} value={rayon} style={style} aria-valuetext={`${rayon} m`}
          onChange={(e) => changerRayon(chantier, Number(e.target.value))}
        />
        <output htmlFor={id}>{rayon} m</output>
      </div>
    </div>
  )
}

/** Cases à cocher d'une carte, ou pourquoi il n'y en a pas. */
function Coches({ nom, vide, children }: Readonly<{ nom: string; vide: string | false; children: ReactNode }>) {
  const id = useId()
  return (
    <div className="fld" role="group" aria-labelledby={id}>
      <span className="lbl" id={id}>{nom}</span>
      {vide ? <p className="cap">{vide}</p> : <div className="ck-l at-ck">{children}</div>}
    </div>
  )
}

/** Un compte actif se dit au survol ; sans lui, la personne ne peut pas pointer, et cela se lit. */
const NOMS_DES_COMPTES: Readonly<Record<StatutCompte, { pt: string; fr: string }>> = {
  actif: { pt: 'Conta ativa', fr: 'Compte actif' },
  invitation: { pt: 'Convite enviado', fr: 'Invitation envoyée' },
  aucun: { pt: 'Sem conta', fr: 'Sans compte' },
}

interface CocheMembreProps {
  membre: MembreAAffecter
  coche: boolean
  individuelle: boolean
  basculer: () => void
  statut: StatutCompte | null
  isPt: boolean
}

function CocheMembre({ membre, coche, individuelle, basculer, statut, isPt }: Readonly<CocheMembreProps>) {
  const nom = nomMembre(membre)
  const compteDit = statut && NOMS_DES_COMPTES[statut][isPt ? 'pt' : 'fr']
  const sansAcces = compteDit !== null && statut !== 'actif'
  return (
    <label className="ck-c" title={compteDit ?? undefined}>
      <input type="checkbox" checked={coche} disabled={!individuelle} onChange={basculer} />
      <Avatar nom={nom} />
      <span>
        <b>{nom}</b>
        {statut === 'actif' && <span className="ax-sr">, {compteDit}, </span>}
        <small>{[fonctionDe(membre, isPt), sansAcces && compteDit.toLowerCase()].filter(Boolean).join(POINT)}</small>
      </span>
    </label>
  )
}

/** La fiche entière : le pointage n'en déclare que ce qu'il écrit. */
type FicheMembre = MembreAAffecter & Partial<Pick<Membre, 'rolePerso' | 'typeCompte' | 'equipeId'>>
type FicheEquipe = EquipeAAffecter & Partial<Pick<EquipeBTP, 'metier' | 'membreIds'>>

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')
/** Le métier d'un ouvrier dit mieux que « Ouvrier » qui envoyer sur un chantier. */
const fonctionDe = ({ rolePerso, typeCompte }: FicheMembre, isPt: boolean): string => (typeCompte === 'ouvrier' && texte(rolePerso)) || nomDuRole(typeCompte ?? '', isPt)

function TuileDeLEquipe({ equipe: { nom, metier }, isPt }: Readonly<{ equipe: FicheEquipe; isPt: boolean }>) {
  const { icone, teinte } = metierDeLEquipe(texte(nom), specialiteDe(texte(metier), isPt))
  return <Tuile icone={icone} teinte={teinte} />
}

function composition(equipe: FicheEquipe, membres: readonly FicheMembre[], isPt: boolean): string {
  const citee = { id: equipe.id, membreIds: Array.isArray(equipe.membreIds) ? equipe.membreIds : [] }
  const n = membres.filter(({ id, equipeId = '' }) => estDansLEquipe({ id, equipeId }, citee)).length
  return compte(n, isPt ? 'membro' : 'membre', isPt ? 'membros' : 'membres', isPt)
}
