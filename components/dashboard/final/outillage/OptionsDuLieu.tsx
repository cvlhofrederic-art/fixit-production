import { groupesDEmplacements, type OptionsEmplacement } from '@/lib/btp/outillage-ecran'
import { DEPOT, valeurChoix } from '@/lib/btp/outillage-emplacements'
import { lieuDisparu, nomDeLEntrepot, nomDuLieu, type Lieux } from './lignes'

/** Choix d'une liste d'emplacements : l'entrepôt, puis les chantiers, les points de chantier et les véhicules. */
export function OptionsDuLieu({ lieux, ...options }: Readonly<OptionsEmplacement & { lieux: Lieux }>) {
  const { contexte, isPt } = lieux
  const disparu = lieuDisparu(options.valeur, lieux)
  return (
    <>
      {options.filtre && <option value="">{isPt ? 'Todas as localizações' : 'Toutes les localisations'}</option>}
      {/* Sans ce choix, la liste montrerait l'entrepôt alors que l'outil est noté ailleurs. */}
      {disparu && <option value={options.valeur}>{nomDuLieu(disparu, lieux)}</option>}
      <option value={valeurChoix(DEPOT)}>{nomDeLEntrepot(isPt)}</option>
      {groupesDEmplacements(contexte, isPt, options).map(({ type, libelle, vide, choix }) => (
        <optgroup key={type} label={libelle}>
          {/* Ici, l'onglet des points s'appelle « Adresses ». */}
          {choix.length === 0 && <option value="" disabled>{vide.replace('dans Lieux', 'dans Adresses')}</option>}
          {choix.map(({ valeur, nom, reference }) => <option key={valeur} value={valeur}>{reference ? `${nom} (${reference})` : nom}</option>)}
        </optgroup>
      ))}
    </>
  )
}
