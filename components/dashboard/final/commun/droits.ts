/** Ce que le compte connecté peut faire (matrice des droits de la société). */
export interface DroitsDuCompte {
  /** Cet écran s'ouvre pour ce compte. */
  ouvre: (ecran: string) => boolean
  /**
   * Ce compte modifie ce module. Le serveur ne rend la liste entière d'un module qu'à lui : avec un droit en lecture
   * seule, il n'en rend qu'une partie, sans montant ni client, ou rien (lib/btp/perimetre-compte.ts). Un total serait faux.
   */
  modifie: (module: string) => boolean
}
