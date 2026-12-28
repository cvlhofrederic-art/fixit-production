'use client'

import { useMemo } from 'react'
import { useClients } from '@/hooks/dashboard/useClients'
import { usePortailClient, type AccesALaBase } from '@/hooks/dashboard/usePortailClient'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { ficheLisible } from '@/lib/btp/portail-client'
import { useTranslation } from '@/lib/i18n/context'
import { decrireChantier } from '../commun/chantier'
import type { DroitsDuCompte } from '../commun/droits'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { estManque } from '../commun/manque'
import { useObras, type Obra } from '../commun/useObras'
import CeQuiEstPrevu from './CeQuiEstPrevu'
import IndicateursDuPortail from './IndicateursDuPortail'
import { lignesDesClients, type Contacts } from './lignes'
import ListeDesClients from './ListeDesClients'

/**
 * Écran Portail du client du design final. Le portail n'est pas encore ouvert : l'écran le dit, montre ce qu'il apportera et
 * les clients qui pourront l'avoir, sans aucun bouton qui ferait croire qu'un client voit déjà quelque chose.
 */
export default function PortalClienteFinal({ artisan, droits, rubrique, aller, ouvrirChantier }: Readonly<EntreeEcran>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const { obras, toutesLesObras, numeros, enLecture, relire } = useObras({ artisan, droits })
  const paysSociete = paysDeLaSociete(artisan, isPt)
  const jour = cleDate(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  // Un compte sans les chantiers de la société en reçoit une partie, sans les clients : elle ne dirait rien ici.
  const vues = useMemo(() => (toutesLesObras === 'ferme' ? [] : obras.map((obra) => decrireChantier(obra, { aujourdhui, paysSociete, numeros }))),
    [obras, toutesLesObras, aujourdhui, paysSociete, numeros])
  const { clients, contacts } = useClientsDesObras(useMemo(() => vues.map(({ fiche }) => fiche), [vues]), { artisan, droits, isPt })
  const lignes = useMemo(
    () => lignesDesClients(clients, { chantiers: new Map(vues.map((vue) => [vue.id, vue])), fiches: contacts.fiches, paysSociete, isPt, t }),
    [clients, vues, contacts.fiches, paysSociete, isPt, t],
  )
  const manque = estManque(toutesLesObras) ? toutesLesObras : undefined
  return (
    <EcranFinal pret={!enLecture}>
      <EnTeteEcran
        titre={isPt ? 'Portal do cliente' : 'Portail du client'}
        sousTitre={isPt
          ? 'O portal ainda não está aberto: os seus clientes não veem nada por agora.'
          : "Le portail n'est pas encore ouvert : vos clients ne voient rien pour l'instant."}
        rubrique={rubrique} aller={aller} suite={<span className="tag">{isPt ? 'Brevemente' : 'Bientôt'}</span>}
      />
      {enLecture ? <EnLecture /> : (
        <>
          <IndicateursDuPortail
            clients={manque ?? lignes} chantiersEnCours={vues.filter(({ statut }) => statut === 'En cours').length}
            aujourdhui={aujourdhui} isPt={isPt}
          />
          <CeQuiEstPrevu isPt={isPt} />
          <ListeDesClients
            lignes={lignes} manque={manque} manqueDesContacts={contacts.manque} ouvrirChantier={ouvrirChantier}
            relire={() => void relire()} isPt={isPt}
          />
        </>
      )}
    </EcranFinal>
  )
}

/** Clients des chantiers, copiés dans la Base clients si ce compte la modifie, et les fiches qu'il peut y lire. */
function useClientsDesObras(obras: readonly Obra[], { artisan, droits, isPt }: Pick<EntreeEcran, 'artisan' | 'droits'> & { isPt: boolean }) {
  const { clients, fiches } = usePortailClient({ artisanId: artisan.id, obras, isPt, base: accesALaBase(droits) })
  const ouverte = droits.ouvre('clients')
  const { clients: base, chargement, echecLecture } = useClients({ artisan: ouverte ? artisan : null, orgRole: 'pro_societe' })
  const comptes = useMemo(() => base.filter(({ source }) => source === 'auth').flatMap(ficheLisible), [base])
  const contacts = useMemo((): Contacts => {
    if (!ouverte) return { fiches: [], manque: 'ferme' }
    return { fiches: [...(fiches ?? []), ...comptes], manque: fiches && !chargement && !echecLecture ? undefined : 'non lue' }
  }, [ouverte, fiches, comptes, chargement, echecLecture])
  return { clients, contacts }
}

function accesALaBase(droits: DroitsDuCompte): AccesALaBase {
  if (!droits.ouvre('clients')) return 'fermee'
  return droits.modifie('clients') ? 'copier' : 'lire'
}
