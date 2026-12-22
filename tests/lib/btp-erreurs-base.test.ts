// tests/lib/btp-erreurs-base.test.ts — traduction des refus de la base pour POST /api/btp (lib/btp/erreurs-base-btp.ts).
//
// Chaque cas de traduireErreurBase, y compris ceux que les tests de la route n'atteignent pas (fiche liée introuvable
// à l'écriture, contrainte ou champ non nommés, champ inconnu, absence d'erreur). Le message ne reprend jamais le
// détail brut de la base. Aucune donnée réelle : messages de PostgreSQL recopiés avec des valeurs inventées.
// Chaque cas existe aussi en portugais (PT-PT), pour un écran /pt (19/12/2026) : avant, une société portugaise lisait
// « Ce chantier ne peut pas être supprimé… ».

import { describe, it, expect } from 'vitest'
import { MESSAGE_FICHE_INTROUVABLE, langueDeLEcran, langueDesMessages, traduireErreurBase, type ErreurBase } from '@/lib/btp/erreurs-base-btp'

const SITUATION_RATTACHEE = {
  code: '23503',
  message: 'update or delete on table "chantiers_btp" violates foreign key constraint "situations_btp_chantier_id_fkey" on table "situations_btp"',
}

describe('traduireErreurBase — clé étrangère (23503)', () => {
  it('suppression : 409 qui nomme la fiche rattachée, lue dans le message', () => {
    expect(traduireErreurBase(SITUATION_RATTACHEE, 'delete', 'chantiers_btp'))
      .toEqual({ status: 409, message: 'Ce chantier ne peut pas être supprimé : une situation de travaux y est rattachée.' })
  })

  it('suppression : fiche rattachée lue dans le détail quand le message ne la donne pas', () => {
    const erreur = { code: '23503', message: 'violation de clé étrangère', details: 'Key (id)=(x) is still referenced from table "equipe_membres_btp".' }
    expect(traduireErreurBase(erreur, 'delete', 'membres_btp'))
      .toEqual({ status: 409, message: 'Ce membre de l\'équipe ne peut pas être supprimé : une équipe y est rattachée.' })
  })

  it('suppression d’une fiche sans sujet prévu, table rattachée inconnue : phrase générale', () => {
    const erreur = { code: '23503', message: 'update or delete on table "dpgf_btp" violates foreign key constraint "x_fkey" on table "autre_table"' }
    expect(traduireErreurBase(erreur, 'delete', 'dpgf_btp'))
      .toEqual({ status: 409, message: 'Cette fiche ne peut pas être supprimée : d\'autres données y sont rattachées.' })
  })

  it('création ou modification : 400, fiche liée introuvable', () => {
    const erreur = { code: '23503', message: 'insert or update on table "pointages_btp" violates foreign key constraint "pointages_btp_chantier_id_fkey"' }
    for (const action of ['insert', 'update', 'import']) {
      expect(traduireErreurBase(erreur, action, 'pointages_btp'))
        .toEqual({ status: 400, message: 'Enregistrement refusé : la fiche liée (chantier, membre ou équipe) est introuvable.' })
    }
  })
})

describe('traduireErreurBase — autres refus', () => {
  it('fiche introuvable (PGRST116) : 404', () => {
    expect(traduireErreurBase({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 'update', 'chantiers_btp'))
      .toEqual({ status: 404, message: MESSAGE_FICHE_INTROUVABLE.fr })
  })

  it('doublon (23505) : 409', () => {
    expect(traduireErreurBase({ code: '23505', message: 'duplicate key value violates unique constraint "x_pkey"' }, 'insert', 'charges_fixes'))
      .toEqual({ status: 409, message: 'Enregistrement refusé : cette fiche existe déjà.' })
  })

  it('contrainte CHECK (23514) : le champ est nommé si la contrainte suit la convention, sinon phrase générale', () => {
    expect(traduireErreurBase({ code: '23514', message: 'new row for relation "chantiers_btp" violates check constraint "chantiers_btp_statut_check"' }, 'insert', 'chantiers_btp'))
      .toEqual({ status: 400, message: 'Enregistrement refusé : valeur non autorisée pour statut.' })
    expect(traduireErreurBase({ code: '23514', message: 'new row for relation "chantiers_btp" violates check constraint "budget_positif"' }, 'insert', 'chantiers_btp'))
      .toEqual({ status: 400, message: 'Enregistrement refusé : une des valeurs saisies n\'est pas autorisée.' })
  })

  it('champ obligatoire (23502) : le champ est nommé s’il est lu dans le message, sinon phrase générale', () => {
    expect(traduireErreurBase({ code: '23502', message: 'null value in column "employe" of relation "pointages_btp" violates not-null constraint' }, 'insert', 'pointages_btp'))
      .toEqual({ status: 400, message: 'Enregistrement refusé : champ obligatoire manquant (employe).' })
    expect(traduireErreurBase({ code: '23502', message: 'valeur NULL interdite' }, 'insert', 'pointages_btp'))
      .toEqual({ status: 400, message: 'Enregistrement refusé : un champ obligatoire est manquant.' })
  })

  it('format impossible (nombre, date, heure, identifiant, texte trop long) : 400', () => {
    for (const code of ['22P02', '22007', '22008', '22003', '22023', '22001']) {
      expect(traduireErreurBase({ code, message: 'invalid input syntax' }, 'insert', 'chantiers_btp'))
        .toEqual({ status: 400, message: 'Enregistrement refusé : une des valeurs saisies n\'a pas le bon format (nombre, date, heure ou identifiant).' })
    }
  })

  it('champ inconnu de la base (PGRST204) : 400', () => {
    expect(traduireErreurBase({ code: 'PGRST204', message: 'Could not find the \'couleur\' column of \'chantiers_btp\' in the schema cache' }, 'update', 'chantiers_btp'))
      .toEqual({ status: 400, message: 'Enregistrement refusé : un des champs envoyés n\'existe pas.' })
  })

  it('panne quelconque, ou aucune erreur de la base : 500 « Erreur serveur », sans détail', () => {
    expect(traduireErreurBase({ code: '57014', message: 'canceling statement due to statement timeout' }, 'insert', 'chantiers_btp'))
      .toEqual({ status: 500, message: 'Erreur serveur' })
    expect(traduireErreurBase(null, 'insert', 'chantiers_btp')).toEqual({ status: 500, message: 'Erreur serveur' })
    expect(traduireErreurBase(undefined, 'delete', 'chantiers_btp')).toEqual({ status: 500, message: 'Erreur serveur' })
    expect(traduireErreurBase({ message: 'sans code' }, 'delete', 'chantiers_btp')).toEqual({ status: 500, message: 'Erreur serveur' })
  })
})

describe('langue de l’écran : chemin de la page, puis cookie locale', () => {
  it('portugais pour « pt » seulement ; toute autre valeur, ou aucune, garde le français', () => {
    expect(langueDesMessages('pt')).toBe('pt')
    for (const valeur of ['fr', 'en', 'es', 'nl', 'PT', '', undefined, null]) expect(langueDesMessages(valeur)).toBe('fr')
  })

  // Relecture adverse du 19/12/2026 : le cookie vaut la dernière langue ouverte dans le navigateur (un onglet /pt
  // ouvert après l'écran /fr le passe à « pt ») ; le layout lit d'abord la langue du chemin, les messages aussi.
  it('le chemin de la page décide, comme le layout ; sans langue dans le chemin, le cookie', () => {
    expect(langueDeLEcran('/fr/pro/dashboard', 'pt')).toBe('fr')
    expect(langueDeLEcran('/pt/pro/dashboard', 'fr')).toBe('pt')
    expect(langueDeLEcran('/pt', undefined)).toBe('pt')
    expect(langueDeLEcran('/en/pro/dashboard', 'pt')).toBe('fr')
    expect(langueDeLEcran('/pro/dashboard', 'pt')).toBe('pt')
    expect(langueDeLEcran('/portugal', 'fr')).toBe('fr')
    expect(langueDeLEcran(null, 'pt')).toBe('pt')
    expect(langueDeLEcran(undefined, undefined)).toBe('fr')
  })

  it('même refus, deux écrans : /fr garde le message d’avant, /pt le dit en portugais', () => {
    expect(traduireErreurBase(SITUATION_RATTACHEE, 'delete', 'chantiers_btp', 'fr'))
      .toEqual({ status: 409, message: 'Ce chantier ne peut pas être supprimé : une situation de travaux y est rattachée.' })
    expect(traduireErreurBase(SITUATION_RATTACHEE, 'delete', 'chantiers_btp', 'pt'))
      .toEqual({ status: 409, message: 'Esta obra não pode ser eliminada: tem um auto de medição associado.' })
  })
})

/** Suppression d'une fiche de `table` refusée parce qu'une ligne de `rattachee` la désigne encore (message de PostgreSQL). */
const retenuePar = (table: string, rattachee: string): ErreurBase => ({
  code: '23503',
  message: `update or delete on table "${table}" violates foreign key constraint "${rattachee}_x_fkey" on table "${rattachee}"`,
})

describe('traduireErreurBase — écran /pt : messages en portugais (PT-PT)', () => {
  it('suppression d’une obra retenue : 409, la fiche rattachée nommée en portugais', () => {
    const CAS: Array<[string, string]> = [
      ['situations_btp', 'tem um auto de medição associado'],
      ['retenues_btp', 'tem uma retenção para garantia associada'],
      ['dc4_btp', 'tem um subempreiteiro associado'],
      ['devis', 'tem um orçamento associado'],
      ['factures', 'tem uma fatura associada'],
      ['pointages_btp', 'tem um registo de ponto associado'],
      ['depenses_btp', 'tem uma despesa associada'],
      ['equipes_btp', 'tem uma equipa associada'],
      ['rapports_btp', 'tem um relatório associado'],
      ['documents_obra_btp', 'tem documentos para a equipa associados; remova-os primeiro'],
    ]
    for (const [rattachee, raison] of CAS) {
      expect(traduireErreurBase(retenuePar('chantiers_btp', rattachee), 'delete', 'chantiers_btp', 'pt'))
        .toEqual({ status: 409, message: `Esta obra não pode ser eliminada: ${raison}.` })
    }
  })

  it('membre de l’équipe ou équipe retenus : le sujet en portugais', () => {
    expect(traduireErreurBase(retenuePar('membres_btp', 'equipe_membres_btp'), 'delete', 'membres_btp', 'pt'))
      .toEqual({ status: 409, message: 'Este membro da equipa não pode ser eliminado: tem uma equipa associada.' })
    expect(traduireErreurBase(retenuePar('membres_btp', 'documents_salaries_btp'), 'delete', 'membres_btp', 'pt')).toEqual({
      status: 409,
      message: 'Este membro da equipa não pode ser eliminado: tem documentos associados (recibos de vencimento, contrato…); desative-o em vez de o eliminar.',
    })
    expect(traduireErreurBase(retenuePar('equipes_btp', 'membres_btp'), 'delete', 'equipes_btp', 'pt'))
      .toEqual({ status: 409, message: 'Esta equipa não pode ser eliminada: tem um membro da equipa associado.' })
  })

  it('fiche sans sujet prévu, table rattachée inconnue ou non lue : phrase générale', () => {
    expect(traduireErreurBase(retenuePar('dpgf_btp', 'autre_table'), 'delete', 'dpgf_btp', 'pt'))
      .toEqual({ status: 409, message: 'Esta ficha não pode ser eliminada: tem outros dados associados.' })
    expect(traduireErreurBase({ code: '23503', message: 'foreign key violation' }, 'delete', 'chantiers_btp', 'pt'))
      .toEqual({ status: 409, message: 'Esta obra não pode ser eliminada: tem outros dados associados.' })
  })

  it('création ou modification : 400, fiche liée introuvable', () => {
    const erreur = { code: '23503', message: 'insert or update on table "pointages_btp" violates foreign key constraint "pointages_btp_chantier_id_fkey"' }
    for (const action of ['insert', 'update', 'import']) {
      expect(traduireErreurBase(erreur, action, 'pointages_btp', 'pt'))
        .toEqual({ status: 400, message: 'Não foi possível guardar: a ficha associada (obra, membro ou equipa) não foi encontrada.' })
    }
  })

  it('autres refus : même statut qu’en français, message en portugais, sans le détail de la base', () => {
    const CAS: Array<[ErreurBase, number, string]> = [
      [{ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 404, 'Ficha não encontrada: pode ter sido eliminada entretanto.'],
      [{ code: '23505', message: 'duplicate key value violates unique constraint "x_pkey"' }, 409, 'Não foi possível guardar: esta ficha já existe.'],
      [{ code: '23514', message: 'new row for relation "chantiers_btp" violates check constraint "chantiers_btp_statut_check"' }, 400, 'Não foi possível guardar: valor não permitido no campo statut.'],
      [{ code: '23514', message: 'new row for relation "chantiers_btp" violates check constraint "budget_positif"' }, 400, 'Não foi possível guardar: um dos valores introduzidos não é permitido.'],
      [{ code: '23502', message: 'null value in column "titre" of relation "chantiers_btp" violates not-null constraint' }, 400, 'Não foi possível guardar: falta o campo obrigatório (titre).'],
      [{ code: '23502', message: 'valeur NULL interdite' }, 400, 'Não foi possível guardar: falta um campo obrigatório.'],
      [{ code: '22008', message: 'date/time field value out of range: "2026-02-31"' }, 400, 'Não foi possível guardar: um dos valores introduzidos não tem o formato correto (número, data, hora ou identificador).'],
      [{ code: 'PGRST204', message: 'Could not find the \'couleur\' column of \'chantiers_btp\' in the schema cache' }, 400, 'Não foi possível guardar: um dos campos enviados não existe.'],
      [{ code: '57014', message: 'canceling statement due to statement timeout' }, 500, 'Erro do servidor'],
    ]
    for (const [erreur, status, message] of CAS) {
      expect(traduireErreurBase(erreur, 'insert', 'chantiers_btp', 'pt')).toEqual({ status, message })
    }
    expect(traduireErreurBase(null, 'insert', 'chantiers_btp', 'pt')).toEqual({ status: 500, message: 'Erro do servidor' })
    expect(MESSAGE_FICHE_INTROUVABLE.pt).toBe('Ficha não encontrada: pode ter sido eliminada entretanto.')
  })
})
