// tests/helpers/table-services-simulee.ts — table `services` (prestations publiées sur la fiche publique), simulée pour le
// module Prestations du BTP : lecture, ajout, mise à jour et retrait. Chaque demande est notée telle qu'elle part ; une
// opération peut échouer, par un refus de la base ou par une coupure du réseau.
//   vi.mock('@/lib/supabase', async () => (await import('../helpers/table-services-simulee')).clientServices())

type Ligne = Record<string, unknown>
type Operation = 'select' | 'insert' | 'update' | 'delete'

export interface DemandeServices {
  operation: Operation
  /** Filtres `eq`, dans l'ordre. */
  filtres: Array<[string, unknown]>
  charge?: Ligne
}

interface Requete extends Promise<unknown> {
  select: () => Requete
  insert: (charge: Ligne) => Requete
  update: (charge: Ligne) => Requete
  delete: () => Requete
  eq: (colonne: string, valeur: unknown) => Requete
  single: () => Requete
}

export const tableServices = {
  /** Services déjà publiés, rendus à la lecture. */
  publies: [] as Ligne[],
  demandes: [] as DemandeServices[],
  pannes: {} as Partial<Record<Operation, 'refus' | 'coupure'>>,
}

/** À appeler avant chaque essai. */
export function viderTableServices(): void {
  tableServices.publies = []
  tableServices.demandes = []
  tableServices.pannes = {}
}

/** Ce que l'écran a demandé d'écrire, lectures exclues. */
export const ecrituresServices = (): DemandeServices[] => tableServices.demandes.filter((d) => d.operation !== 'select')

/** Réponse de la base : les services publiés à la lecture, « svc-1 », « svc-2 »… pour les ajouts. */
async function repondre(demande: DemandeServices): Promise<unknown> {
  tableServices.demandes.push(demande)
  const panne = tableServices.pannes[demande.operation]
  if (panne === 'coupure') throw new TypeError('Failed to fetch')
  if (panne === 'refus') return { data: null, error: { code: '42501', message: 'refus simulé' } }
  if (demande.operation === 'select') return { data: tableServices.publies, error: null }
  const ajouts = tableServices.demandes.filter((d) => d.operation === 'insert').length
  return { data: { id: demande.operation === 'insert' ? `svc-${ajouts}` : demande.filtres[0][1] }, error: null }
}

export const clientServices = () => ({
  supabase: {
    from(table: string): Requete {
      if (table !== 'services') throw new Error(`table inattendue : ${table}`)
      const demande: DemandeServices = { operation: 'select', filtres: [] }
      // Une vraie promesse : la demande part une fois la chaîne écrite, avec son opération et ses filtres.
      const requete: Requete = Object.assign(Promise.resolve().then(() => repondre(demande)), {
        select: () => requete,
        insert: (charge: Ligne) => { demande.operation = 'insert'; demande.charge = charge; return requete },
        update: (charge: Ligne) => { demande.operation = 'update'; demande.charge = charge; return requete },
        delete: () => { demande.operation = 'delete'; return requete },
        eq: (colonne: string, valeur: unknown) => { demande.filtres.push([colonne, valeur]); return requete },
        single: () => requete,
      })
      return requete
    },
  },
})
