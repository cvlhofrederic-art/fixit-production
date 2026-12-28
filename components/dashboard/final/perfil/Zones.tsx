'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import type { GenreDeZone, ZonesDuPro } from '@/hooks/dashboard/useZonesIntervention'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { classes, COUPER } from '../commun/classes'
import { phraseDuManque } from '../commun/manque'
import { BoutonEnregistrer, NonLu } from './Boutons'
import { DEPARTEMENTS, GENRES, LOCALITES, localiteTapee, motsDesZones, nomDeLaZone, REGIONS, resumeDesZones, toutesLesZones } from './lieux'
import { dansSaLangue, dire } from './messages'

interface ZonesProps {
  zones: ZonesDuPro
  pays: Country
  modifiable: boolean
  /** Après un enregistrement : la page garde la fiche qu'elle a reçue. */
  enregistrees: (zones: ZonesDuPro['zones']) => void
}

/** Zones où la société intervient, choisies dans les listes du pays de sa fiche. */
export default function Zones({ zones: { zones, enregistrees: connues, lectureImpossible, saving, ajouter, retirer, vider, enregistrer, relire }, pays, modifiable, enregistrees }: Readonly<ZonesProps>) {
  const isPt = useLocale() === 'pt'
  const [genre, setGenre] = useState<GenreDeZone>('departments')
  const mots = motsDesZones(pays, isPt)
  const choisies = toutesLesZones(zones)

  const enregistrerTout = async () => {
    if (saving) return
    const envoyees = zones
    const annonce = await enregistrer()
    if (annonce.type === 'success') enregistrees(envoyees)
    dire(dansSaLangue(annonce, isPt))
  }
  const ajouterOuDire = (zone: string) => {
    if (zones[genre].includes(zone)) dire({ type: 'warning', text: isPt ? 'Essa zona já está na lista' : 'Cette zone est déjà dans la liste' })
    else ajouter(genre, zone)
  }
  return (
    <article className="card pf-card">
      <h2 className="oc-h">{isPt ? 'Zonas de intervenção' : "Zones d'intervention"}</h2>
      {lectureImpossible && <NonLu relire={relire} texte={isPt ? 'Não foi possível ler as zonas: não podem ser alteradas por agora.' : "Les zones n'ont pas pu être lues : elles ne peuvent pas être modifiées pour l'instant."} />}
      {!lectureImpossible && !connues && <p className="cap" role="status">{phraseDuManque('non lue', isPt)}</p>}
      {connues && (
        <>
          <div>
            {modifiable && (
              <>
                <div className="chips pf-zm" role="group" aria-label={isPt ? 'Tipo de zona' : 'Type de zone'}>
                  {GENRES.map((choix) => <button key={choix} type="button" className={classes('chip', choix === genre && 'on')} aria-pressed={choix === genre} onClick={() => setGenre(choix)}>{mots.noms[choix]}</button>)}
                </div>
                {genre === 'cities'
                  ? <AjoutDeLocalite key={pays} pays={pays} nom={mots.noms.cities} ajouter={ajouterOuDire} isPt={isPt} />
                  : <AjoutDansUneListe key={genre} nom={mots.noms[genre]} genre={genre} restantes={(genre === 'regions' ? REGIONS : DEPARTEMENTS)[pays].filter((zone) => !zones[genre].includes(zone))} ajouter={ajouterOuDire} isPt={isPt} />}
              </>
            )}
            <div className="pf-zl">
              {choisies.length === 0 && <p className="cap">{isPt ? 'Nenhuma zona escolhida.' : 'Aucune zone choisie.'}</p>}
              {choisies.map(({ genre: celui, zone }) => {
                const nom = nomDeLaZone(celui, zone)
                return (
                  <span className="pf-z" key={`${celui}-${zone}`} style={COUPER}>
                    <small>{mots.noms[celui]}</small>{nom}
                    {modifiable && <button type="button" aria-label={`${isPt ? 'Retirar' : 'Retirer'} ${nom}`} onClick={() => retirer(celui, zone)}>✕</button>}
                  </span>
                )
              })}
            </div>
          </div>
          {choisies.length > 0 && <p className="cap">{resumeDesZones(zones, pays, isPt)}</p>}
          {modifiable && (
            <>
              <p className="cap">{mots.aides[genre]}</p>
              <div className="at-btns">
                <BoutonEnregistrer enCours={saving} libelle={isPt ? 'Guardar as zonas' : 'Enregistrer les zones'} onClick={() => { void enregistrerTout() }} />
                <button type="button" className="btn" onClick={vider}>{isPt ? 'Repor' : 'Réinitialiser'}</button>
              </div>
            </>
          )}
        </>
      )}
    </article>
  )
}

interface AjoutProps {
  nom: string
  ajouter: (zone: string) => void
  isPt: boolean
}

const BoutonAjouter = ({ isPt, inutile = false }: Readonly<{ isPt: boolean; inutile?: boolean }>) => (
  <button className="btn btn-sm" type="submit" disabled={inutile}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>
)

/** Région ou département : la liste ne montre que ce qui reste à ajouter. */
function AjoutDansUneListe({ nom, genre, restantes, ajouter, isPt }: Readonly<AjoutProps & { genre: GenreDeZone; restantes: readonly string[] }>) {
  const [choix, setChoix] = useState('')
  const retenue = restantes.includes(choix) ? choix : restantes[0]
  const surAjout = (e: FormEvent) => {
    e.preventDefault()
    if (retenue) ajouter(retenue)
  }
  return (
    <form className="pf-za" onSubmit={surAjout}>
      <select aria-label={nom} value={retenue ?? ''} disabled={!retenue} onChange={(e) => setChoix(e.target.value)}>
        {restantes.map((zone) => <option key={zone} value={zone}>{nomDeLaZone(genre, zone)}</option>)}
        {!retenue && <option value="">{isPt ? 'Tudo adicionado' : 'Tout est ajouté'}</option>}
      </select>
      <BoutonAjouter isPt={isPt} inutile={!retenue} />
    </form>
  )
}

/** Localité à taper : le navigateur propose celles de la zone d'essai, au clavier comme à la souris. */
function AjoutDeLocalite({ nom, pays, ajouter, isPt }: Readonly<AjoutProps & { pays: Country }>) {
  const propositions = useId()
  const champ = useRef<HTMLInputElement>(null)
  const [texte, setTexte] = useState('')
  const [enFaute, setEnFaute] = useState(false)
  const surAjout = (e: FormEvent) => {
    e.preventDefault()
    champ.current?.focus()
    const localite = localiteTapee(texte, pays)
    setEnFaute(!localite)
    if (!localite) { dire({ type: 'warning', text: isPt ? 'Escolha uma localidade da lista.' : 'Choisissez une localité de la liste.' }); return }
    ajouter(localite)
    setTexte('')
  }
  return (
    <form className="pf-za" noValidate onSubmit={surAjout}>
      <input
        ref={champ} type="text" list={propositions} placeholder={isPt ? 'Nome da localidade' : 'Nom de la localité'} aria-label={nom} className={classes(enFaute && 'err')} aria-invalid={enFaute || undefined}
        value={texte} onChange={(e) => { setTexte(e.target.value); setEnFaute(false) }}
      />
      <datalist id={propositions}>{LOCALITES[pays].map((localite) => <option key={localite.nom} value={localite.nom}>{localite.parent}</option>)}</datalist>
      <BoutonAjouter isPt={isPt} />
    </form>
  )
}
