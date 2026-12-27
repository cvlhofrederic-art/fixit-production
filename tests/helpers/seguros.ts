/** Assurances fictives d'une société, et serveur simulé de /api/btp/seguros, pour les essais de l'ancien écran et du nouveau. */
import type { ContexteSeguros, SeguroEcran, ViaturaSeguro } from '@/lib/btp/seguros-regles'

export const AUJOURDHUI = '2030-06-10'
/** Rangés à l'envers de l'alphabet, comme le serveur peut les rendre. */
export const VIATURAS: readonly ViaturaSeguro[] = [
  { id: '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e03', nom: 'Zoé électrique', reference: null, retiree: false },
  { id: '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e02', nom: 'Benne', reference: 'BB-11-CC', retiree: false },
  { id: '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e01', nom: 'Atelier roulant', reference: 'AA-00-BB', retiree: false },
  { id: '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e04', nom: 'Remorque', reference: 'RR-99-SS', retiree: true },
]
export const [ZOE, BENNE, ATELIER, REMORQUE] = VIATURAS

export const police = (champs: Partial<SeguroEcran> & { id: string }): SeguroEcran => ({
  categorie: 'vehicule', viaturaId: null, objet: null, typeAssurance: 'tiers', assureur: 'Mutuelle A', numeroPolice: null, dateDebut: null,
  echeance: '2031-01-01', prime: null, periodicite: 'annuelle', intermediaire: null, notes: null, renouveleLe: null, ...champs,
})

/** Deux échues (benne, matériel), une à renouveler (atelier), les autres à jour ; Zoé n'a rien. */
export const POLICES: readonly SeguroEcran[] = [
  police({ id: 'echue', viaturaId: BENNE.id, numeroPolice: 'P-1', echeance: '2030-06-07', prime: 400 }),
  police({ id: 'proche', viaturaId: ATELIER.id, typeAssurance: 'flotte', numeroPolice: 'P-2', dateDebut: '2029-06-20', echeance: '2030-06-20', prime: 1200, intermediaire: 'Courtier B', notes: 'Bris de glace compris.' }),
  police({ id: 'loin', viaturaId: ATELIER.id, typeAssurance: 'tous_risques', assureur: 'Mutuelle C', echeance: '2030-12-31', prime: 0 }),
  police({ id: 'retiree', viaturaId: REMORQUE.id, assureur: 'Mutuelle D' }),
  police({ id: 'libre', objet: 'Kangoo de prêt', assureur: 'Mutuelle E' }),
  police({ id: 'depot', categorie: 'societe', typeAssurance: 'multirisque', objet: 'Dépôt nord', prime: 50, periodicite: 'mensuelle' }),
  police({ id: 'materiel', categorie: 'societe', typeAssurance: 'materiel', assureur: 'Mutuelle C', echeance: '2030-05-01', prime: 90 }),
]

export const contexteSeguros = (champs: Partial<ContexteSeguros> = {}): ContexteSeguros => ({
  disponible: true, gestion: true, aujourdhui: AUJOURDHUI, viaturas: [...VIATURAS], seguros: [...POLICES], ...champs,
})

interface Refus { status: number; error: string }

/** `lire` et `ecrire` se changent en cours d'essai ; une promesse fait attendre la réponse, une erreur coupe le réseau. */
export function serveurSeguros() {
  const serveur = {
    lire: contexteSeguros() as ContexteSeguros | Refus | Promise<ContexteSeguros>,
    ecrire: { status: 200, corps: {} as unknown } as { status: number; corps: unknown } | Promise<{ status: number; corps: unknown }> | Error,
    envois: [] as Array<Record<string, unknown>>,
    lectures: 0,
    repondre: async (init?: RequestInit): Promise<Response> => {
      if (init?.method === 'POST') {
        serveur.envois.push(JSON.parse(String(init.body)))
        if (serveur.ecrire instanceof Error) throw serveur.ecrire
        const { status, corps } = await serveur.ecrire
        return Response.json(corps, { status })
      }
      serveur.lectures += 1
      const lu = await serveur.lire
      return 'error' in lu ? Response.json({ error: lu.error }, { status: lu.status }) : Response.json(lu)
    },
  }
  return serveur
}
