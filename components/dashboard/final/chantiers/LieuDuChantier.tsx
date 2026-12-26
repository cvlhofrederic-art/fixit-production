'use client'

import { useId, type CSSProperties } from 'react'
import { Download, MapPin } from 'lucide-react'
import { libelleChoixDevis } from '@/lib/btp/lieu-devis'
import { useLocale } from '@/lib/i18n/context'
import { Champ, Saisie } from '../commun/Champ'
import type { FenetreProps } from './FenetresDesChantiers'

const RAYON = { min: 25, max: 500, pas: 25 }

/** Où est le chantier : adresse, position GPS et rayon où le pointage se déclenche. */
export function LieuDuChantier({ fiche, ecran: { documents, rentabilite } }: Readonly<Pick<FenetreProps, 'fiche' | 'ecran'>>) {
  const isPt = useLocale() === 'pt'
  const id = useId()
  const { saisie, changerAdresse, choixAdresseOuvert } = fiche
  const { adresse, ville, codePostal, geoRayonM: rayon } = saisie
  const remplissage: CSSProperties & { '--p': string } = { '--p': `${(((rayon - RAYON.min) / (RAYON.max - RAYON.min)) * 100).toFixed(1)}%` }
  return (
    <>
      <div className="fld">
        <div className="lbl-row">
          <label htmlFor={`${id}-adresse`}>{isPt ? 'Morada da obra' : 'Adresse du chantier'}</label>
          <button
            type="button" className="btn btn-sm" onClick={fiche.proposerAdresses} disabled={documents.enChargement} aria-expanded={choixAdresseOuvert}
            title={isPt ? 'Local de intervenção do orçamento associado à obra, ou de outro orçamento' : "Lieu d'intervention du devis rattaché au chantier, ou d'un autre devis"}
          >
            <Download className="i" aria-hidden="true" />{isPt ? 'Importar morada de um orçamento' : "Importer l'adresse d'un devis"}
          </button>
        </div>
        {choixAdresseOuvert && <ChoixDeLAdresse fiche={fiche} devis={documents.devis} isPt={isPt} />}
        <Saisie id={`${id}-adresse`} icone={MapPin} couleur="p" autoComplete="off" value={adresse} onChange={(e) => changerAdresse({ adresse: e.target.value })} />
      </div>
      <div className="duo2">
        <Champ
          libelle={isPt ? 'Código postal' : 'Code postal'} icone={MapPin} couleur="p" autoComplete="off" maxLength={10}
          placeholder={rentabilite.paysObra(codePostal) === 'PT' ? '0000-000' : '00000'}
          value={codePostal} onChange={(e) => changerAdresse({ codePostal: e.target.value })}
        />
        <Champ libelle={isPt ? 'Cidade' : 'Ville'} icone={MapPin} couleur="p" autoComplete="off" value={ville} onChange={(e) => changerAdresse({ ville: e.target.value })} />
      </div>
      <div className="gps-l">
        <button type="button" className="btn btn-sm" onClick={fiche.localiser} disabled={fiche.localisation || !`${ville}${adresse}`.trim()}>
          <MapPin className="i" aria-hidden="true" />{isPt ? 'Localizar GPS' : 'Localiser GPS'}
        </button>
        <span className="cap" role="status">{positionEnMots(fiche, isPt)}</span>
      </div>
      <div className="fld">
        <label htmlFor={`${id}-rayon`}>{isPt ? 'Raio do registo de ponto (GPS)' : 'Rayon du pointage (GPS)'}</label>
        <div className="rng">
          <input
            id={`${id}-rayon`} type="range" min={RAYON.min} max={RAYON.max} step={RAYON.pas} value={rayon} style={remplissage} aria-valuetext={`${rayon} m`}
            onChange={(e) => fiche.changer({ geoRayonM: Number(e.target.value) })}
          />
          <output htmlFor={`${id}-rayon`}>{rayon} m</output>
        </div>
      </div>
    </>
  )
}

function positionEnMots({ localisation, saisie: { latitude, longitude } }: FenetreProps['fiche'], isPt: boolean): string {
  if (localisation) return isPt ? 'A localizar…' : 'Localisation…'
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return isPt ? 'Sem posição GPS' : 'Pas de position GPS'
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
}

/** Devis qui ont une adresse, ceux du chantier en tête. */
function ChoixDeLAdresse({ fiche, devis, isPt }: Readonly<Pick<FenetreProps, 'fiche'> & { devis: FenetreProps['ecran']['documents']['devis']; isPt: boolean }>) {
  const rattachement = isPt ? '★ Associado · ' : '★ Rattaché · '
  return (
    <select
      aria-label={isPt ? 'Orçamento cuja morada importar' : "Devis dont reprendre l'adresse"} value=""
      onChange={(e) => {
        const choisi = devis.find((d) => d.id === e.target.value)
        if (choisi) fiche.importerAdresse(choisi)
      }}
    >
      <option value="">{isPt ? 'Selecionar um orçamento…' : 'Sélectionner un devis…'}</option>
      {fiche.choixAdresse().map(({ devis: { id, ...autres }, lieu, rattache }) => (
        <option key={id} value={id} title={lieu.texte}>{rattache && rattachement}{libelleChoixDevis(autres, lieu, isPt)}</option>
      ))}
    </select>
  )
}
