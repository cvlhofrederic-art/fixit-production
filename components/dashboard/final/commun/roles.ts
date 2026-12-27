/** Noms des métiers d'une fiche d'employé (`type_compte`) et des rôles d'un compte, dans le design final : [portugais, français]. */
const NOMS: Readonly<Record<string, readonly [pt: string, fr: string]>> = {
  gerant: ['Gerente', 'Gérant'],
  conducteur_travaux: ['Diretor de obra', 'Conducteur de travaux'],
  chef_chantier: ['Encarregado', "Chef d'équipe"],
  secretaire: ['Administrativo(a)', 'Assistant(e) administratif(ve)'],
  comptable: ['Contabilista', 'Comptable'],
  ouvrier: ['Operário', 'Ouvrier'],
}

/** « Chef d'équipe », « Encarregado »… Un métier inconnu est celui d'un ouvrier, comme dans Équipes. */
export function nomDuRole(type: string, isPt: boolean): string {
  const [pt, fr] = NOMS[type] ?? NOMS.ouvrier
  return isPt ? pt : fr
}
