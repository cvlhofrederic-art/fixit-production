'use client'

import { Building, MapPin, RotateCcw, Save } from 'lucide-react'
import { toast } from 'sonner'
import type { FiltresMarches } from '@/hooks/dashboard/useFiltresMarches'
import { DEPT_LABELS, FR_REGIONS } from '@/lib/marches/categories'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { classes } from '../commun/classes'

interface ZoneDesMarchesProps {
  filtres: FiltresMarches
}

/** Société française : région et départements où chercher les marchés publics. Gardés dans ce navigateur. */
export function ZoneDesMarches({ filtres }: Readonly<ZoneDesMarchesProps>) {
  const isPt = useLocale() === 'pt'
  const { filterRegion: region, filterDepartments: choisis, setFilterRegion, setFilterDepartments, setFilterCategory, prefsSaved, saveGeoPrefs } = filtres
  const departements = FR_REGIONS.find(({ id }) => id === region)?.depts ?? []
  const libelle = isPt ? 'Departamentos' : 'Départements'
  const enregistrer = isPt ? 'Guardar as minhas preferências' : 'Enregistrer mes préférences'
  const enregistre = isPt ? 'Guardado' : 'Enregistré'
  const garder = () => {
    if (saveGeoPrefs()) return
    toast.error(isPt
      ? 'Este navegador não conseguiu guardar (armazenamento cheio ou bloqueado): a zona de pesquisa não ficou guardada.'
      : "Ce navigateur n'a pas pu enregistrer (stockage plein ou bloqué) : la zone de recherche n'est pas gardée.")
  }
  return (
    <article className="card bo-defs">
      <h2 className="oc-h">{isPt ? 'Zona de pesquisa' : 'Zone de recherche'}</h2>
      <div className="dlg-fields">
        <div className="oc-g2">
          <Champ
            libelle={isPt ? 'Região' : 'Région'} genre="liste" icone={MapPin} couleur="p" value={region}
            onChange={(e) => { setFilterRegion(e.target.value); setFilterDepartments([]) }}
          >
            <option value="">{isPt ? 'Toda a França' : 'Toute la France'}</option>
            {FR_REGIONS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </Champ>
        </div>
        {departements.length > 0 && (
          <>
            <h3 className="oc-h">{libelle}</h3>
            <div className="bo-esp" role="group" aria-label={libelle}>
              {departements.map((code) => {
                const choisi = choisis.includes(code)
                return (
                  <label key={code} className={classes('chip tom tom-p', choisi && 'on')}>
                    <input type="checkbox" checked={choisi} onChange={() => setFilterDepartments(choisi ? choisis.filter((autre) => autre !== code) : [...choisis, code])} />
                    <Building className="i" aria-hidden="true" />{DEPT_LABELS[code] ?? code}
                  </label>
                )
              })}
            </div>
            <p className="cap">{isPt ? 'Sem escolha, a pesquisa abrange toda a região.' : 'Sans choix, la recherche porte sur toute la région.'}</p>
          </>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={() => { setFilterCategory(''); setFilterDepartments([]) }}><RotateCcw className="i" aria-hidden="true" />{isPt ? 'Repor' : 'Réinitialiser'}</button>
          <button type="button" className="btn" onClick={garder}><Save className="i" aria-hidden="true" /><span role="status">{prefsSaved ? enregistre : enregistrer}</span></button>
        </div>
      </div>
    </article>
  )
}
