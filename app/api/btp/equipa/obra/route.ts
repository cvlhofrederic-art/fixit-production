import { NextResponse, type NextRequest } from 'next/server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { chantierPourTelephone } from '@/lib/btp/pointage-regles'
import { paysDeLaLangue, paysDuCodePostal } from '@/lib/btp/jours-feries'
import { lirePaysDeLaSociete } from '@/lib/btp/pays-societe-serveur'
import { supabaseAdmin } from '@/lib/supabase-server'
import { calendrierDeLaFiche } from '@/lib/btp/calendrier-obra'
import { jourValide } from '@/lib/btp/equipe-par-jour'
import { HORIZON_PLANNING_JOURS, jourTravailleObra, planningJourParJour, tachesDuPlanning } from '@/lib/btp/planning-obra'
import { comparerDocumentsObra, documentObraPourEcran, estUuidObra, type FicheObraEquipa } from '@/lib/btp/documents-obra'
import { SANS_CACHE, erreurServeur, lireDocumentsDeLObra, obrasDuSalarie, refus, tropDeDemandes } from '@/lib/btp/documents-obra-serveur'

// ── GET /api/btp/equipa/obra?obra=…&fuseau=…&langue=pt|fr ─────────────────────
// Fiche Obra de l'appli Vitfix Equipa (18/12/2026) : l'obra (titre, adresse, position, dates), son planning jour par
// jour d'aujourd'hui à J+30 tiré des étapes du Gantt (lib/btp/planning-obra.ts), et les documents que la direction y a
// déposés pour l'équipe (lib/btp/documents-obra.ts). Seulement pour une obra « En cours » affectée ce jour-là au
// salarié connecté, dans le fuseau de son téléphone : la règle du pointage (lib/btp/documents-obra-serveur.ts), donc
// une des obras de l'onglet Obras de l'appli. Sinon 404 `chantier_non_affecte`, sans dire si elle existe : le code du
// pointage, que l'appli traduit déjà (« Esta obra não lhe está atribuída (ou já não está em curso). »).
// Pays du calendrier (fériés) quand le code postal de l'obra ne le dit pas : celui de la fiche de la société, comme l'écran
// Obras ; fiche illisible, celui de la langue de l'appli.
// Aucune écriture.

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_equipa_obra_get_${user.id}`, 60, 60_000))) return tropDeDemandes()

  const parametres = request.nextUrl.searchParams
  const obra = parametres.get('obra')
  if (!estUuidObra(obra)) return refus(400, 'obra_invalide')
  const langue = parametres.get('langue')
  try {
    const salarie = await obrasDuSalarie(user, parametres.get('fuseau'))
    if (salarie instanceof NextResponse) return salarie
    const chantier = salarie.obras.find(o => o.id === obra)
    if (!chantier) return refus(404, 'chantier_non_affecte')

    // Colonnes lues par select('*') mais hors du type du pointage : relues ici, sans confiance.
    const ligne = chantier as unknown as Record<string, unknown>
    const paysParDefaut = paysDuCodePostal(chantier.code_postal)
      ?? await lirePaysDeLaSociete(supabaseAdmin, salarie.ctx.societeId) ?? paysDeLaLangue(langue)
    const ouvre = calendrierDeLaFiche({ code_postal: chantier.code_postal, jours_travail: ligne.jours_travail }, paysParDefaut)
    const planning = planningJourParJour(tachesDuPlanning(ligne.sous_taches, chantier.id), {
      aujourdhui: salarie.jour,
      estTravaille: jourTravailleObra(chantier.equipe_par_jour, ouvre),
    })
    const lignes = await lireDocumentsDeLObra(salarie.ctx.societeId, chantier.id)
    const { id, titre, adresse, latitude, longitude } = chantierPourTelephone(chantier)

    const fiche: FicheObraEquipa = {
      obra: {
        id, titre, adresse, latitude, longitude,
        dateDebut: jourValide(ligne.date_debut) ? ligne.date_debut : null,
        dateFin: jourValide(ligne.date_fin) ? ligne.date_fin : null,
      },
      aujourdhui: salarie.jour,
      horizonJours: HORIZON_PLANNING_JOURS,
      planning,
      documents: (lignes ?? []).map(documentObraPourEcran).sort(comparerDocumentsObra),
      documentsDisponibles: lignes !== null,
    }
    return NextResponse.json(fiche, { headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('GET fiche Obra', err)
  }
}
