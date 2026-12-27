'use client'

import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export interface CompteConnecte {
  /** Adresse e-mail ; absente tant que la session n'est pas lue. */
  email?: string
  /** Invité dans la société d'un autre compte : jamais son gérant titulaire, même avec une fiche de société à lui. */
  invite: boolean
}

/** Même règle que le serveur (societeDunAutreCompte, lib/auth-helpers.ts, illisible depuis le navigateur). */
function estInvite({ id, app_metadata: droits }: User): boolean {
  const societe: unknown = droits?.company_id
  return typeof societe === 'string' && societe !== '' && societe !== id
}

/** Compte connecté, d'après sa session. */
export function useCompteConnecte(): CompteConnecte {
  const [compte, setCompte] = useState<CompteConnecte>({ invite: false })
  useEffect(() => {
    let affiche = true
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (affiche && session?.user) setCompte({ email: session.user.email, invite: estInvite(session.user) })
    })
    return () => { affiche = false }
  }, [])
  return compte
}
