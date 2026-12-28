import type { Country } from '@/lib/config/companyTypes'

// Zones d'intervention de « Mon profil » : listes d'essai par pays, PACA et département 13 en France, Norte et district de
// Porto au Portugal (lib/geo).

/** Textes des zones : le pays choisit les listes proposées, la langue de l'écran les mots. */
export const TEXTES_ZONES = {
  FR: {
    fr: {
      departement: 'Département', nombreDepartements: ['département', 'départements'],
      aideRegion: 'Phase test : seule la région PACA est disponible',
      aideDepartement: 'Phase test : seul le département 13 (Bouches-du-Rhône) est disponible',
      ajouterDepartement: 'Ajouter un département (ex : 13, Bouches…)',
      aideVille: 'Phase test : villes et villages du département 13 (119 communes + 16 arrondissements de Marseille)',
    },
    pt: {
      departement: 'Departamento', nombreDepartements: ['departamento', 'departamentos'],
      aideRegion: 'Fase de teste: apenas a região PACA está disponível',
      aideDepartement: 'Fase de teste: apenas o departamento 13 (Bouches-du-Rhône) está disponível',
      ajouterDepartement: 'Adicionar um departamento (ex.: 13, Bouches…)',
      aideVille: 'Fase de teste: localidades do departamento 13 (119 municípios + 16 bairros de Marselha)',
    },
  },
  PT: {
    fr: {
      departement: 'District', nombreDepartements: ['district', 'districts'],
      aideRegion: 'Phase test : seule la région Nord (Porto) est disponible',
      aideDepartement: 'Phase test : seul le district de Porto est disponible',
      ajouterDepartement: 'Ajouter un district (ex : Porto)',
      aideVille: 'Phase test : freguesias et municipalités du district de Porto (293 localités)',
    },
    pt: {
      departement: 'Distrito', nombreDepartements: ['distrito', 'distritos'],
      aideRegion: 'Fase de teste: apenas a região Norte (Porto) está disponível',
      aideDepartement: 'Fase de teste: apenas o distrito do Porto está disponível',
      ajouterDepartement: 'Adicionar um distrito (ex.: Porto)',
      aideVille: 'Fase de teste: freguesias e concelhos do distrito do Porto (293 localidades)',
    },
  },
} as const

export const EXEMPLES_VILLES: Record<Country, string> = {
  FR: 'Marseille, Aubagne, Cassis, Roquefort…',
  PT: 'Porto, Gaia, Matosinhos, Campanhã…',
}
