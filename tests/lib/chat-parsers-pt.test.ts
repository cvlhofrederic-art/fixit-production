// tests/lib/chat-parsers-pt.test.ts
//
// Analyseurs du repli sans IA de Fixy (lib/chat-parsers.ts). Le message se lit dans la langue de l'interface :
// en portugais (rapport i18n PT-PT du 17/11/2026), ses propres règles ; en français, les résultats d'avant, sauf deux
// bugs corrigés (« après-demain » lu comme « demain », dates décalées d'un jour par toISOString). Les dates attendues
// sont écrites en clair : le test donne le même résultat quel que soit le fuseau horaire de la machine.
// 18/12/2026, dans les deux langues : montant à séparateur de milliers lu en entier (parseAmount), prestation choisie
// par la règle de l'ordre de mission (parseServiceMatch) ; en portugais, la morada s'arrête avant le montant.
// 19/12/2026 : en français aussi, l'adresse s'arrête avant le montant (parseAddress).
// 23/12/2026 : ni l'intitulé du montant ni le téléphone qui le précède n'entrent dans l'adresse ; en portugais, un
// montant collé à un signe ou à un intitulé n'est plus perdu.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { detectIntent, parseAddress, parseAmount, parseClientName, parseDate, parseServiceMatch, parseTime } from '@/lib/chat-parsers'

// Mardi 17 novembre 2026, 10 h, heure locale.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 17, 10, 0, 0) }) })
afterEach(() => { vi.useRealTimers() })

describe('detectIntent', () => {
  it.each([
    ['Marcação terça 14h Sr. Silva', 'create_rdv'],
    ['Visita amanhã 10h casa do Sr. Costa', 'create_rdv'],
    ['Quero agendar uma visita sexta', 'create_rdv'],
    ['Orçamento poda 150€ para Carlos Silva', 'create_devis'],
    ['Cria orçamento motivo canalização preço 250€ cliente Ferreira', 'create_devis'],
    ['Fatura intervenção Sra. Santos 180€', 'create_facture'],
    ['As minhas próximas marcações', 'list_rdv'],
    ['A minha agenda', 'list_rdv'],
    ['ajuda', 'help'],
    ['Olá', 'help'],
    ['O que podes fazer?', 'help'],
    // « o que » n'est cherché qu'en mots entiers (« lavabo que ») : date, heure et nom font une marcação
    ['Trocar o lavabo que partiu sexta 14h Sr. Silva', 'create_rdv'],
    ['zzz', 'unknown'],
  ] as const)('portugais : « %s » → %s', (texte, attendu) => {
    expect(detectIntent(texte, 'pt')).toBe(attendu)
  })

  it.each([
    ['RDV mardi 15h Mme Dupont', 'create_rdv'],
    ['Changer le lavabo que Mme Durand a cassé jeudi 14h', 'create_rdv'],
    ['Devis plomberie 200€ M. Martin', 'create_devis'],
    ['Facture intervention Mme Legrand 180€', 'create_facture'],
    ['Mon agenda', 'list_rdv'],
    ['aide', 'help'],
    ['zzz', 'unknown'],
    // le portugais n'est jamais essayé sur un message français
    ['Marcação terça 14h Sr. Silva', 'unknown'],
  ] as const)('français (par défaut) : « %s » → %s', (texte, attendu) => {
    expect(detectIntent(texte)).toBe(attendu)
    expect(detectIntent(texte, 'fr')).toBe(attendu)
  })
})

describe('parseDate — portugais', () => {
  it('hoje, amanhã, depois de amanhã', () => {
    expect(parseDate('marcação hoje', 'pt')).toBe('2026-11-17')
    expect(parseDate('visita amanhã', 'pt')).toBe('2026-11-18')
    expect(parseDate('depois de amanhã às 9h', 'pt')).toBe('2026-11-19')
  })

  it('dias da semana : le prochain, jamais le jour même', () => {
    expect(parseDate('terça 14h', 'pt')).toBe('2026-11-24')
    expect(parseDate('quarta-feira', 'pt')).toBe('2026-11-18')
    expect(parseDate('sábado de manhã', 'pt')).toBe('2026-11-21')
    expect(parseDate('domingo', 'pt')).toBe('2026-11-22')
  })

  it('« 17 de julho », « 3 dezembro 2027 » ; une date passée sans année va à l\'année suivante, pas celle du jour', () => {
    expect(parseDate('visita 17 de julho', 'pt')).toBe('2027-07-17')
    expect(parseDate('dia 17 de março', 'pt')).toBe('2027-03-17')
    expect(parseDate('3 dezembro 2027', 'pt')).toBe('2027-12-03')
    expect(parseDate('17 de novembro às 15h', 'pt')).toBe('2026-11-17')
    expect(parseDate('20/11', 'pt')).toBe('2026-11-20')
    expect(parseDate('17/03/2026', 'pt')).toBe('2026-03-17')
    expect(parseDate('31/04', 'pt')).toBeNull()
  })

  it('une date chiffrée l\'emporte sur un lieu qui ressemble à un jour (« Quinta do Lago »)', () => {
    expect(parseDate('Marcação 17/03 às 15h, Quinta do Lago', 'pt')).toBe('2027-03-17')
  })

  it('une rue nommée d\'après une date n\'est pas une date (« Avenida 25 de Abril »)', () => {
    expect(parseDate('Visita sexta na Avenida 25 de Abril', 'pt')).toBe('2026-11-20')
    expect(parseDate('Visita 3 de maio na Rua 5 de Outubro', 'pt')).toBe('2027-05-03')
  })
})

describe('parseDate — français', () => {
  it('résultats d\'avant, à la date locale', () => {
    expect(parseDate("aujourd'hui")).toBe('2026-11-17')
    expect(parseDate('demain 10h')).toBe('2026-11-18')
    expect(parseDate('jeudi')).toBe('2026-11-19')
    expect(parseDate('mardi')).toBe('2026-11-24')
    expect(parseDate('le 17 mars')).toBe('2027-03-17')
    // « 17/12 » : le jour dit, et non la veille comme avec toISOString en France
    expect(parseDate('le 17/12')).toBe('2026-12-17')
    expect(parseDate('le 17/03')).toBe('2026-03-17')
  })

  it('« après-demain » n\'est plus lu comme « demain »', () => {
    expect(parseDate('après-demain')).toBe('2026-11-19')
  })

  it('« RDV M. Domingo 17/03 14h » : 17/03, pas un dimanche', () => {
    expect(parseDate('RDV M. Domingo 17/03 14h')).toBe('2026-03-17')
  })
})

describe('parseTime', () => {
  it('portugais', () => {
    expect(parseTime('às 15h30', 'pt')).toBe('15:30')
    expect(parseTime('às 9:45', 'pt')).toBe('09:45')
    expect(parseTime('ao meio-dia', 'pt')).toBe('12:00')
    expect(parseTime('de manhã', 'pt')).toBe('09:00')
    expect(parseTime('à tarde', 'pt')).toBe('14:00')
    expect(parseTime('à noite', 'pt')).toBe('18:00')
    // « amanhã » n'est pas « de manhã » : pas d'heure inventée
    expect(parseTime('Marcação amanhã Sr. Silva', 'pt')).toBeNull()
  })

  it('français inchangé : « Mme Tarde » n\'est pas une heure', () => {
    expect(parseTime('RDV 14h30')).toBe('14:30')
    expect(parseTime('le matin')).toBe('09:00')
    expect(parseTime('ce soir')).toBe('18:00')
    expect(parseTime('RDV demain Mme Tarde')).toBeNull()
  })
})

describe('parseClientName', () => {
  it('portugais', () => {
    expect(parseClientName('Marcação terça 14h Sr. Silva', 'pt')).toBe('Silva')
    expect(parseClientName('Marcação terça 14h Sr. Domingos', 'pt')).toBe('Domingos')
    expect(parseClientName('Fatura intervenção Sra. Santos 180€', 'pt')).toBe('Santos')
    expect(parseClientName('Orçamento poda 150€ para Carlos Silva', 'pt')).toBe('Carlos Silva')
    expect(parseClientName('Orçamento para o João Pereira', 'pt')).toBe('João Pereira')
    expect(parseClientName('Visita para a cliente Maria da Silva amanhã', 'pt')).toBe('Maria da Silva')
    expect(parseClientName('Sr. Silva de manhã', 'pt')).toBe('Silva')
    expect(parseClientName('Sr. Costa na Rua das Flores 12', 'pt')).toBe('Costa')
    expect(parseClientName('Orçamento para amanhã', 'pt')).toBeNull()
  })

  it('français inchangé', () => {
    expect(parseClientName('RDV mardi 15h Mme Dupont')).toBe('Dupont')
    expect(parseClientName('RDV M. Domingo 17/03 14h')).toBe('Domingo')
    expect(parseClientName('RDV demain Mme Tarde')).toBe('Tarde')
    expect(parseClientName('Devis pour le client Jean Pierre Martin')).toBe('Jean Pierre Martin')
  })
})

describe('parseAddress', () => {
  it('portugais : la morada s\'arrête avant l\'heure, le nom ou un jour qui suit le numéro', () => {
    expect(parseAddress('Visita amanhã na Rua das Flores 12 às 10h', 'pt')).toBe('Rua das Flores 12')
    expect(parseAddress('Visita amanhã na Rua da Quinta 5 às 10h', 'pt')).toBe('Rua da Quinta 5')
    expect(parseAddress('Visita na Rua das Flores 12 sexta às 10h', 'pt')).toBe('Rua das Flores 12')
    expect(parseAddress('Marcação na Avenida 25 de Abril, sexta', 'pt')).toBe('Avenida 25 de Abril')
    expect(parseAddress('Visita na Travessa do Carmo 3 Sr. Costa', 'pt')).toBe('Travessa do Carmo 3')
  })

  it('portugais : la morada s’arrête avant le montant et garde son numéro', () => {
    expect(parseAddress('Orçamento Sr. Silva na Rua das Flores 12 250€', 'pt')).toBe('Rua das Flores 12')
    expect(parseAddress('Fatura Sra. Santos na Avenida da Boavista 100 180 euros', 'pt')).toBe('Avenida da Boavista 100')
    expect(parseAddress('Orçamento na Avenida da Europa 7 1.250 €', 'pt')).toBe('Avenida da Europa 7')
    expect(parseAddress('Orçamento Sr. Silva na Rua das Flores 12 1 250 €', 'pt')).toBe('Rua das Flores 12')
    // « Euro » sans nombre devant fait partie du nom de la rue.
    expect(parseAddress('Marcação na Rua do Euro 2004 7 sexta 10h', 'pt')).toBe('Rua do Euro 2004 7')
  })

  // 23/12/2026 : la morada gardait l'intitulé du montant, sa parenthèse, et le début d'un montant à milliers
  // (« Rua das Flores 12 preço 1 »).
  it.each([
    ' (250 €)', '(250€)', ': 250 €', ' ~250 €', ' total:250 €', ' aprox.250€', ' (preço:250 €)', ' preço 250 €',
    ' preço 1 250 €', ' total: 1 250 €', ' no valor de 1 250 €', ' pelo preço total de 1 250 €', ' por cerca de 250 €',
    ' - 1 250 €', ' (1 250 €)',
  ])('portugais : ni l’intitulé ni la ponctuation du montant ne restent dans la morada (« 12%s »)', (fin) => {
    expect(parseAddress(`Orçamento Sr. Silva na Rua das Flores 12${fin}`, 'pt')).toBe('Rua das Flores 12')
  })

  // 23/12/2026 : le téléphone, écarté du montant depuis le 19/12/2026, restait coupé dans la morada (« Rua das Flores
  // 12 912 »), reprise dans l'adresse du devis prérempli.
  it.each([
    ' 912 345 678 250 €', ' 912345678 1 250 €', ' telefone 912 345 678 250 €', ' (tel. 912 345 678) 250 €',
    ' +351 912 345 678 250 €', ' +351912345678 250 €', ' 912 345 678 total:250 €', ' 912 345 678 no valor de 250 €',
    ' 912 345 678, 250 €', ', 912 345 678 250 €', ' tlm 912 345 678, 250 €', ' - tel. 912 345 678 - 250 €',
    ' telem. 912 345 678 250 €', ' telef. (+351) 912 345 678 250 €', ' / 912 345 678 / 250 €',
  ])('portugais : un téléphone suivi du montant ne reste pas dans la morada (« 12%s »)', (fin) => {
    expect(parseAddress(`Orçamento na Rua das Flores 12${fin}`, 'pt')).toBe('Rua das Flores 12')
  })

  it('portugais : le nom de la rue, un complément, un NIF et un téléphone sans montant restent dans la morada', () => {
    expect(parseAddress('Orçamento na Rua do Valor 250 €', 'pt')).toBe('Rua do Valor')
    expect(parseAddress('Orçamento na Rua da Cerca por 250 €', 'pt')).toBe('Rua da Cerca')
    expect(parseAddress('Orçamento na Rua das Flores:250 €', 'pt')).toBe('Rua das Flores')
    expect(parseAddress('Orçamento na Rua das Flores 12 C total 250 €', 'pt')).toBe('Rua das Flores 12 C')
    expect(parseAddress('Orçamento na Rua das Flores 12 2º Esq. (250 €)', 'pt')).toBe('Rua das Flores 12 2º Esq.')
    expect(parseAddress('Orçamento na Rua das Flores 12 2° 250 €', 'pt')).toBe('Rua das Flores 12 2°')
    expect(parseAddress('Orçamento na Rua das Flores 12 200-250 €', 'pt')).toBe('Rua das Flores 12 200-250')
    expect(parseAddress('Orçamento na Rua das Flores 12/250 €', 'pt')).toBe('Rua das Flores 12/250')
    expect(parseAddress('Orçamento na Rua das Flores nº12 €250', 'pt')).toBe('Rua das Flores nº12')
    expect(parseAddress('Orçamento na Rua das Flores 12 pintura c/ 250 €', 'pt')).toBe('Rua das Flores 12 pintura c/')
    expect(parseAddress('Orçamento na Rua do Telhal 912 345 678 250 €', 'pt')).toBe('Rua do Telhal')
    expect(parseAddress('Orçamento na Rua das Flores 12 NIF 234567891 250 €', 'pt')).toBe('Rua das Flores 12 NIF 234567891')
    expect(parseAddress('Orçamento na Rua das Flores 12 contribuinte nº 234567891 250 €', 'pt'))
      .toBe('Rua das Flores 12 contribuinte nº 234567891')
    expect(parseAddress('Visita na Rua das Flores 12 912 345 678 sexta 10h', 'pt')).toBe('Rua das Flores 12 912 345 678')
  })

  // 19/12/2026 : l'adresse française gardait le montant qui la suit (« 12 rue des Lilas 250 € »), repris tel quel dans
  // l'adresse du devis prérempli et du rendez-vous.
  it('français : l’adresse s’arrête avant le montant', () => {
    expect(parseAddress('Devis au 12 rue des Lilas 250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas 1 250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Facture au 12 rue des Lilas 180 euros')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis Mme Dupont au 12 rue des Lilas 250€ pour la haie')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas 1\u00A0250 €')).toBe('12 rue des Lilas')
    // La virgule des décimales ne laisse pas le début du montant dans l'adresse (« 12 rue des Lilas 250 »).
    expect(parseAddress('Facture au 12 rue des Lilas 250,50 €')).toBe('12 rue des Lilas')
    // Un montant seul n'est pas une adresse.
    expect(parseAddress('Devis au 250 €')).toBeNull()
  })

  // Relecture du 19/12/2026 : il restait l'intitulé ou le début du montant (« 12 rue des Lilas prix », « … (1 »), et
  // l'adresse se perdait quand le montant venait avant elle.
  it('français : ni l’intitulé ni la parenthèse du montant ne restent dans l’adresse', () => {
    expect(parseAddress('Devis au 12 rue des Lilas prix 250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas montant total : 1 250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas (1 250 €)')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas (pour 250 €)')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas ~250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas ≈250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas d’un montant de 250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas (prix TTC 250 €)')).toBe('12 rue des Lilas')
    // Intitulé collé au montant, que parseAmount lit aussi (« env.250 € » : 250).
    expect(parseAddress('Devis au 12 rue des Lilas env.250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas prix:250€')).toBe('12 rue des Lilas')
    // Un « de » ou une ponctuation au milieu de l'adresse restent.
    expect(parseAddress('Devis au 12 rue de la Paix - Paris 250 €')).toBe('12 rue de la Paix - Paris')
  })

  it('français : un intitulé collé au montant ne reste pas dans l’adresse, même entre parenthèses', () => {
    // Intitulés de la liste ou ponctuation collés au montant (point, deux-points, « = », parenthèses) : parseAmount lit
    // 250 dans chacun de ces messages, l'adresse s'arrête avant.
    for (const montant of ['(env.250 €)', '(prix:250€)', '(total:250 €)', '~env.250€', '(~250 €)', 'TTC:250€',
      'HT:250€', 'forfait:250€', 'soit:250€', 'prix=250€', 'coût:250 €']) {
      const message = `Devis au 12 rue des Lilas ${montant}`
      expect(parseAddress(message), message).toBe('12 rue des Lilas')
      expect(parseAmount(message), message).toBe(250)
    }
    // Montant à groupes de milliers après « ~ », un guillemet ou un intitulé suivi d'un point : l'adresse s'arrête
    // avant, comme après une parenthèse.
    expect(parseAddress('Devis au 12 rue des Lilas ~1 250 €')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas «1 250 €»')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis au 12 rue des Lilas env.1 250 €')).toBe('12 rue des Lilas')
    // Un mot hors de la liste collé à un chiffre, ou un complément d'adresse après une autre ponctuation, reste dans
    // l'adresse (« #3 » : parseAmount lit 250, pas 3 250).
    expect(parseAddress('Devis au 12 rue des Lilas bât.3 250 €')).toBe('12 rue des Lilas bât.3')
    expect(parseAddress('Devis au 12 rue des Lilas apt #3 250 €')).toBe('12 rue des Lilas apt #3')
    expect(parseAmount('Devis au 12 rue des Lilas apt #3 250 €')).toBe(250)
  })

  it('français : un montant avant l’adresse ne la fait pas perdre', () => {
    expect(parseAddress('Fais un devis à 250 € au 12 rue des Lilas')).toBe('12 rue des Lilas')
    expect(parseAddress('Devis à 1 250 € pour Mme Dupont au 12 rue des Lilas 80 €')).toBe('12 rue des Lilas')
  })

  // 23/12/2026 : l'adresse gardait le téléphone, sans ses deux derniers chiffres (« 12 rue des Lilas 06 12 34 56 »).
  it.each([
    '06 12 34 56 78 250 €', '0612345678 1 250 €', '06.12.34.56.78 250 €', '+33 6 12 34 56 78 250 €',
    'tél. 06 12 34 56 78 250 €', '06 12 34 56 78 prix 250 €', '06 12 34 56 78, 250 €', '- tél : 06 12 34 56 78 - 250 €',
    'mobile 06 12 34 56 78 250 €', '06 12 34 56 78 pour 250 €', '06 12 34 56 78 à 1 250 €', '06 12 34 56 78 (250 €) acompte 50 €',
  ])('français : un téléphone suivi du montant ne reste pas dans l’adresse (« %s »)', (fin) => {
    expect(parseAddress(`Devis au 12 rue des Lilas ${fin}`)).toBe('12 rue des Lilas')
  })

  it('français : un téléphone n’est pas une adresse ; sans montant, il y reste comme avant, comme tout autre numéro', () => {
    expect(parseAddress('Devis au 06 12 34 56 78 250 € au 12 rue des Lilas')).toBe('12 rue des Lilas')
    expect(parseAddress('RDV au 12 rue des Lilas 06 12 34 56 78')).toBe('12 rue des Lilas 06 12 34 56 78')
    expect(parseAddress('Devis au 12 rue des Lilas 75011 +33612345678 €250')).toBe('12 rue des Lilas 75011')
    expect(parseAddress('Devis au 12 rue des Lilas réf 10612345678 250 €')).toBe('12 rue des Lilas réf 10612345678')
    expect(parseAddress('Devis au 12 rue des Lilas réf 06123456789 250 €')).toBe('12 rue des Lilas réf 06123456789')
  })

  it('français : le code postal, la ville et une rue qui porte une date restent dans l’adresse', () => {
    expect(parseAddress('Devis au 12 rue des Lilas 75011 Paris 250 €')).toBe('12 rue des Lilas 75011 Paris')
    expect(parseAddress('Devis au 3 rue du 8 Mai 1945 250 €')).toBe('3 rue du 8 Mai 1945')
  })

  it('français inchangé sans montant après l’adresse', () => {
    expect(parseAddress('RDV au 12 rue Victor Hugo, demain')).toBe('12 rue Victor Hugo')
    expect(parseAddress('RDV mardi 15h Mme Dupont au 5 avenue Foch')).toBe('5 avenue Foch')
    expect(parseAddress('Devis au 12 rue des Lilas bât 3')).toBe('12 rue des Lilas bât 3')
    expect(parseAddress('Devis 250 € au 12 rue des Lilas')).toBe('12 rue des Lilas')
    expect(parseAddress('Visita amanhã na Rua das Flores 12 às 10h')).toBeNull()
  })
})

describe('parseServiceMatch', () => {
  it('« motivo X » en portugais, « motif X » en français', () => {
    const servicos = [{ id: 's1', name: 'Canalização' }]
    expect(parseServiceMatch('Cria orçamento motivo canalização preço 250€', servicos, 'pt')?.id).toBe('s1')
    expect(parseServiceMatch('motif plomberie prix 250€', [{ id: 'f1', name: 'Plomberie' }])?.id).toBe('f1')
  })

  it('motivo sans service enregistré : service virtuel au nom dicté', () => {
    const svc = parseServiceMatch('Orçamento motivo limpeza de telhado preço 300€', [], 'pt')
    expect(svc?.virtual).toBe(true)
    expect(svc?.name).toBe('Limpeza de telhado')
  })

  // Règle de l'ordre de mission (prestationPourMotif, 18/12/2026). Avant : la première prestation dont un mot de quatre
  // lettres ou plus figurait dans le message, même au milieu d'un autre mot, ou dont le nom contenait le motif.
  const TAILLES = [{ id: 'h', name: 'Taille de haies' }, { id: 'r', name: 'Taille de rosiers' }]
  const LIMPEZAS = [{ id: 't', name: 'Limpeza de telhados' }, { id: 'c', name: 'Limpeza de caleiras' }]

  it('nom entier d’abord, pas la première prestation qui partage un mot avec le message', () => {
    expect(parseServiceMatch('Devis taille de rosiers 80 € Mme Dupont', TAILLES)?.id).toBe('r')
    expect(parseServiceMatch('Orçamento limpeza de caleiras 120€ Sr. Silva', LIMPEZAS, 'pt')?.id).toBe('c')
  })

  it('sinon, la prestation qui partage le plus de mots identiques (pluriel simple compris)', () => {
    const catalogue = [{ id: 'v', name: 'Nettoyage de vitres' }, { id: 'f', name: 'Nettoyage de façade' }]
    expect(parseServiceMatch('Devis Martin nettoyage façades 600€', catalogue)?.id).toBe('f')
  })

  it('un mot identique, pas seulement contenu : « dépose » ne désigne pas « Pose de carrelage »', () => {
    expect(parseServiceMatch('Devis dépose de baignoire 300 €', [{ id: 'p', name: 'Pose de carrelage' }])).toBeNull()
  })

  it('motif sans mot commun avec le catalogue : prestation virtuelle (un nom qui le contient ne suffit plus)', () => {
    // « Dépose de baignoire » contient « pose » ; le nom de la cliente (Fontaine) ne fait pas partie du motif.
    expect(parseServiceMatch('Devis motif pose prix 200€', [{ id: 'd', name: 'Dépose de baignoire' }]))
      .toMatchObject({ name: 'Pose', virtual: true })
    expect(parseServiceMatch('Devis Mme Fontaine motif taille de haies', [{ id: 'f', name: 'Entretien de fontaine' }]))
      .toMatchObject({ name: 'Taille de haies', virtual: true })
  })

  it('prise de rendez-vous : même règle ; le jour, l’heure et le nom ne désignent aucune prestation', () => {
    expect(parseServiceMatch('RDV mardi 15h taille de rosiers Mme Dupont', TAILLES)?.id).toBe('r')
    expect(parseServiceMatch('RDV mardi 15h Mme Dupont', TAILLES)).toBeNull()
    expect(parseServiceMatch('Marcação terça 14h limpeza de caleiras Sr. Silva', LIMPEZAS, 'pt')?.id).toBe('c')
  })
})

describe('parseAmount', () => {
  // 18/12/2026 : le séparateur de milliers coupait le nombre, « 1.250 € » et « 1 250 € » donnaient 250 €.
  it('français : milliers séparés par un point, une espace ou une espace insécable', () => {
    expect(parseAmount('Devis Mme Dupont 1.250 €')).toBe(1250)
    expect(parseAmount('Devis Mme Dupont 1 250 €')).toBe(1250)
    expect(parseAmount('Devis Mme Dupont 1\u00A0250 €')).toBe(1250)
    // espace fine insécable, celle des nombres mis en forme en français
    expect(parseAmount('Devis Mme Dupont 1\u202F250 €')).toBe(1250)
    // espace fine (U+2009)
    expect(parseAmount('Devis Mme Dupont 1\u2009250 €')).toBe(1250)
    expect(parseAmount('Facture Mme Legrand 1 250,50 €')).toBe(1250.5)
    expect(parseAmount('Devis élagage 12 500 euros')).toBe(12500)
    expect(parseAmount('Devis 1.250.000 €')).toBe(1250000)
  })

  it('portugais : milliers séparés par un point, une espace ou une espace insécable', () => {
    expect(parseAmount('Orçamento Sr. Silva 1.250 €')).toBe(1250)
    expect(parseAmount('Orçamento Sr. Silva 1 250 euros')).toBe(1250)
    expect(parseAmount('Orçamento Sr. Silva 1\u00A0250€')).toBe(1250)
    expect(parseAmount('Fatura Sra. Santos 1.250,50€')).toBe(1250.5)
  })

  it('décimales et nombres sans séparateur de milliers : inchangés', () => {
    expect(parseAmount('Facture 12,50 €')).toBe(12.5)
    expect(parseAmount('Facture 12.50 €')).toBe(12.5)
    expect(parseAmount('Fatura 150,5€')).toBe(150.5)
    expect(parseAmount('Devis plomberie 200€ M. Martin')).toBe(200)
    expect(parseAmount('Devis Mme Dupont,250€')).toBe(250)
    expect(parseAmount('Devis 1250 €')).toBe(1250)
    expect(parseAmount('Faz um orçamento para o Silva de 123 euros')).toBe(123)
    expect(parseAmount('Devis Mme Dupont 1250')).toBeNull()
  })

  it('une heure ou une date juste avant le montant n’en devient pas les milliers', () => {
    expect(parseAmount('Facture Mme Legrand intervention 14h30 180 €')).toBe(180)
    expect(parseAmount('Fatura Sra. Santos hoje às 14:30 180€')).toBe(180)
    expect(parseAmount('Facture Mme Legrand 15 h 30 180 €')).toBe(180)
    expect(parseAmount('Facture Mme Legrand du 12/11 250 €')).toBe(250)
    expect(parseAmount('Facture Mme Legrand du 12/11 1 250 €')).toBe(1250)
    expect(parseAmount('Devis Mme Dupont demain 15h 1 250 €')).toBe(1250)
  })

  // Relecture du 18/12/2026 : « 1h 80 € » était retiré comme une heure, le montant se perdait.
  it('heure sans minutes juste avant le montant : le montant reste lu', () => {
    expect(parseAmount('Facture dépannage 1h 80 €')).toBe(80)
    expect(parseAmount('Facture Mme Legrand 2h 45 euros')).toBe(45)
    expect(parseAmount('Fatura Sra. Santos hoje às 14h 80€')).toBe(80)
    // Deux-points suivis d'une espace : pas une heure.
    expect(parseAmount('Devis lot 2: 12 500 €')).toBe(12500)
    expect(parseAmount('Devis option 1 : 45 €')).toBe(45)
  })

  it('après un téléphone : en français, seul le dernier groupe compte ; en portugais, le montant est lu en entier', () => {
    expect(parseAmount('Devis Mme Dupont 06 12 34 56 78 250 €')).toBe(250)
    expect(parseAmount('Devis Mme Dupont 912 345 678 1 250 €')).toBe(250)
    expect(parseAmount('Devis Mme Dupont 06 12 34 56 78 1 250 €')).toBe(250)
    expect(parseAmount('Orçamento Sr. Silva 912 345 678 250€', 'pt')).toBe(250)
    expect(parseAmount('Orçamento Sr. Silva 912 345 678 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento Sr. Silva +351 912 345 678 1 250 €', 'pt')).toBe(1250)
  })

  // Seconde relecture du 18/12/2026 : une lettre collée au premier groupe le soudait au prix (« T2 180 € » : 2 180 €).
  it('lettre collée à un petit nombre (T2, V3, x2, n°13) : pas un groupe de milliers', () => {
    expect(parseAmount('Devis ménage T2 180 €')).toBe(180)
    expect(parseAmount('Orçamento pintura moradia V3 950€', 'pt')).toBe(950)
    expect(parseAmount('Devis porte x2 450 €')).toBe(450)
    expect(parseAmount('Facture n°13 250 €')).toBe(250)
    // Ponctuation collée, nombre accolé à une lettre : le montant groupé reste lu en entier.
    expect(parseAmount('Devis peinture T3 1 250 €')).toBe(1250)
    expect(parseAmount('Devis Mme Dupont (1 250 €)')).toBe(1250)
    expect(parseAmount('Devis total:1 250€')).toBe(1250)
  })

  // Ambiguïté de l'espace des milliers, laissée à décision : un mot, un petit nombre puis un prix à trois chiffres se
  // lisent comme un seul montant, comme « Mme Dupont 2 350 € » (« bât 2 350 € » donnait 350 avant le 18/12/2026).
  it('mot, petit nombre et prix à trois chiffres : un seul montant (ambiguïté connue)', () => {
    expect(parseAmount('Devis Mme Dupont 2 350 €')).toBe(2350)
    expect(parseAmount('Devis Mme Dupont bât 2 350 €')).toBe(2350)
  })

  it('portugais : le numéro de la morada ne s’ajoute pas au montant', () => {
    expect(parseAmount('Orçamento Sr. Silva na Rua das Flores 12 250€', 'pt')).toBe(250)
    expect(parseAmount('Fatura Sra. Santos na Avenida da Boavista 100 180 euros', 'pt')).toBe(180)
  })

  it('portugais : après le numéro de la morada, un montant à milliers est lu en entier', () => {
    expect(parseAmount('Orçamento Sr. Silva na Rua das Flores 12, 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento Sr. Silva na Rua das Flores 12 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento Sr. Silva na Rua das Flores 12 12 500 euros', 'pt')).toBe(12500)
  })

  // 23/12/2026 : depuis #1046, un montant collé à une parenthèse, à « ~ », à un intitulé ou au numéro entrait dans la
  // morada, retirée avant de chercher le montant : aucun n'était lu.
  it.each([
    ' (250 €)', '(250€)', ' ~250 €', ' ≈250 €', ' total:250 €', ' preço:250€', ' aprox.250€', ' (preço:250 €)',
    ' "250 €"', ' pintura:250 €', ' 912 345 678 total:250 €', ' 912 345 678 (250 €)', ' ~250 € 17/03', ' 912 345 678 (250 € 17/03)',
  ])('portugais : un montant collé à ce qui le précède n’entre pas dans la morada (« 12%s »)', (fin) => {
    expect(parseAmount(`Orçamento Sr. Silva na Rua das Flores 12${fin}`, 'pt')).toBe(250)
  })

  // 23/12/2026 : après un intitulé, seul le dernier groupe était lu (« preço 1 250 € » : 250).
  it.each([
    ' preço 1 250 €', ' valor: 1 250 €', ' total:1 250 €', ' no valor de 1 250 €', ' cerca de 1 250 €',
    ' aprox. 1 250 €', ': 1 250 €', ' - 1 250 €', ' (1 250 €)', '\ntotal: 1 250 €', ' 912 345 678 preço 1 250 €',
  ])('portugais : un montant à milliers annoncé après la morada est lu en entier (« 12%s »)', (fin) => {
    expect(parseAmount(`Orçamento na Rua das Flores 12${fin}`, 'pt')).toBe(1250)
  })

  // Entre plusieurs montants, la lecture reste celle d'avant : celui qui colle à un signe ou à un mot (prix à l'unité,
  // remise, acompte) reste dans la morada, sauf « total: ». De même un prix unitaire seul, un téléphone, un numéro suivi
  // de « €250 » ou touché par une lettre, et un montant que parseAmount ne lit pas (« -20€ », « (€50 »).
  it.each([
    ['pintura 40m2 (12€/m2) total 480 €', 480], ['pintura 40m2 (12 €/m2) total: 480 €', 480], ['torneiras 2x50€ = 100 €', 100],
    ['desconto:20€ total 230 €', 230], ['(50€ de sinal) total 300 €', 300], ['912 345 678 (12€/m2) total 480 €', 480],
    ['preço:50€ cada total 100 €', 100], ['(12€/m2) total:480€', 480], ['total:250 € sinal 50 €', 250], ['aprox250€', 250],
    ['T3 €250', null], ['lote:3 €250', null], ['no.3 €250', null], ['pintura 40m2 (12€/m2)', null],
    ['torneiras 2x12,50€', null], ['torneiras 2 ×50€', null], ['torneiras 2x50€=100€', null],
    ['pintura:200€ IVA:46€', null], ['pintura:200€ (IVA €46)', null], ['(250 euros+57,50€)', null],
    ['desconto -20€ (20€ deslocação) por 250 €', 250], ['(€50 sinal) (12€/m2) total 480 €', 480], ['(€480 250 €', 250],
    ['-250€ (IVA:46€)', null], ['/250€ (IVA:46€)', null], ['~250€ 912 345 678 (57,50€)', null],
    ['tel :912345678 €250', null], ['tel :912345678 € 250', null], ['(12 €250)', null], ['pintura 40m²x12€', null],
    ['pintura:12€ x 40m2', null], ['T31.250€', null], ['pintura 40m2250€', null], ['3º1.250€', null],
    ['lote:3 € 250', null], ['no.3 € 250', null],
  ])('portugais : un montant collé n’est retenu que si rien n’en fait douter (« 12 %s »)', (fin, montant) => {
    expect(parseAmount(`Orçamento na Rua das Flores 12 ${fin}`, 'pt')).toBe(montant)
  })

  // Une décimale n'est pas un montant collé à « 250, ».
  it.each(['250,00 € 17/03', '250,00 € sinal 50 €', '250€+50€'])('portugais : après un téléphone, « %s » se lit 250', (fin) => {
    expect(parseAmount(`Orçamento na Rua das Flores 12 912 345 678 ${fin}`, 'pt')).toBe(250)
    expect(parseAddress(`Orçamento na Rua das Flores 12 912 345 678 ${fin}`, 'pt')).toBe('Rua das Flores 12')
  })

  it('portugais : sans numéro de rue aussi, un intitulé ou une parenthèse annonce les milliers', () => {
    expect(parseAmount('Orçamento na Rua das Flores no valor de 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento na Rua das Flores (1 250 €)', 'pt')).toBe(1250)
  })

  it.each([
    'Rua do Valor 12', 'Rua da Cerca 5', 'Rua das Flores - 12', 'Rua das Flores no 2', 'Rua das Flores no.12',
    'Rua das Flores num 12', 'Estrada Nacional 125 no 12', 'Avenida D. João 2º 45', 'Rua das Flores do 12 ao 14',
    'Rua das Flores 12 / 14', 'Rua das Flores 12 bloco 2', 'Rua das Flores 12 lote:3', 'Rua das Flores 12 entrada pelo 14',
  ])('portugais : le numéro de la rue ou d’un complément ne devient pas les milliers du montant (« %s 250 € »)', (morada) => {
    expect(parseAmount(`Orçamento na ${morada} 250 €`, 'pt')).toBe(250)
    expect(parseAddress(`Orçamento na ${morada} 250 €`, 'pt')).toBe(morada)
  })

  // Relecture du 19/12/2026 : depuis #1046 (en production le 19/12/2026), la morada se coupait dans le téléphone
  // qui la suit, dont les derniers chiffres entraient dans le montant : « 12 912 345 678 250 € » donnait
  // 345 678 250 €, et 250 € avant #1046.
  it('portugais : un téléphone suivi du montant n’y entre pas', () => {
    expect(parseAmount('Orçamento na Rua das Flores 12 912 345 678 250 €', 'pt')).toBe(250)
    expect(parseAmount('Orçamento Sr. Silva na Rua das Flores 12 912 345 678 250€', 'pt')).toBe(250)
    expect(parseAmount('Orçamento na Rua das Flores 12 912 34 56 78 250 €', 'pt')).toBe(250)
    expect(parseAmount('Orçamento na Rua das Flores 12 91 234 56 78 180 euros', 'pt')).toBe(180)
    expect(parseAmount('Orçamento na Rua das Flores 12 telefone 912 345 678 250 €', 'pt')).toBe(250)
    // Un fixe aussi.
    expect(parseAmount('Orçamento na Rua das Flores 12 253 123 456 250 €', 'pt')).toBe(250)
    expect(parseAmount('Orçamento na Rua das Flores 12 22 123 45 67 250 €', 'pt')).toBe(250)
    // Hors de la morada aussi : le montant à milliers qui suit le téléphone est lu en entier, et un téléphone collé à
    // un signe n'entre plus dans le montant.
    expect(parseAmount('Orçamento na Rua das Flores 12, 912 345 678 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento tlm 912 345 678 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento tel:912 345 678 250€', 'pt')).toBe(250)
  })

  // Relecture du 19/12/2026 : quand l'adresse n'est pas reconnue comme morada, le numéro de porte et le début du
  // téléphone forment un second téléphone possible, lui aussi suivi d'un montant (« 250 912 345 », puis « 678 250 € »).
  // Les deux se chevauchent : aucun ne change le texte, et le montant reste bien lu, comme avant.
  it('portugais : deux téléphones possibles qui se chevauchent laissent le texte tel quel', () => {
    expect(parseAmount('Orçamento Sr. Silva Rua das Flores 250 912 345 678 250 €', 'pt')).toBe(250)
    expect(parseAmount('Orçamento Sr. Silva na R. das Flores 21 912 34 56 78 250 €', 'pt')).toBe(250)
    expect(parseAmount('Orçamento Sr. Silva Rua das Flores 210 223 456 789 250 €', 'pt')).toBe(250)
    // Ni le portable ni la fenêtre de droite ne l'emportent.
    expect(parseAmount('Orçamento Sr. Silva Rua das Flores 912 223 456 789 250 €', 'pt')).toBe(250)
    expect(parseAmount('Orçamento Sr. Silva na Rua das Flores 12 91 234 56 78 12 500 euros', 'pt')).toBe(12500)
  })

  // Relecture du 19/12/2026 : garde-fous, déjà lus juste avant ce correctif. Un téléphone que ne suit pas le montant
  // laisse le texte tel quel ; suivi d'un montant à milliers, il devient une virgule et le montant reste entier.
  it('portugais : un téléphone ou ce qui y ressemble ne fausse pas un montant déjà bien lu', () => {
    expect(parseAmount('Fatura Sra. Santos na Rua das Flores 12 912 345 678 NIF 234567891 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento na Rua das Flores 12 912 345 678 lote 7 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento na Rua das Flores 12 912 345 678 Bloco 2 12 500 euros', 'pt')).toBe(12500)
    expect(parseAmount('Orçamento na Avenida da Boavista 100 912 345 678 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento na Rua das Flores 12 912345678 12 500 euros', 'pt')).toBe(12500)
    expect(parseAmount('Orçamento na Rua das Flores 12 3º Esq 912 345 678 1 250 €', 'pt')).toBe(1250)
    // Numéro de porte devant le téléphone.
    expect(parseAmount('Orçamento na Rua das Flores 93 912 34 56 78 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento na Rua das Flores 912 912 345 678 1 250 €', 'pt')).toBe(1250)
    expect(parseAmount('Orçamento na Rua das Flores 250 912 345 678 1 250 €', 'pt')).toBe(1250)
    // Neuf chiffres suivis de « € » ou de décimales ne deviennent pas une virgule.
    expect(parseAmount('Orçamento obra 925 000 000 €', 'pt')).toBe(925000000)
    expect(parseAmount('Orçamento obra na Avenida da República 925 133 247,25 €', 'pt')).toBe(133247.25)
    // Garde de #1046 : rue, numéro et montant, sans rien qui ressemble à un téléphone.
    expect(parseAmount('Orçamento na Rua do Euro 2004 1250 2 350 €', 'pt')).toBe(2350)
  })

  it('le premier montant du message, lu en entier', () => {
    expect(parseAmount('Devis 150 € de déplacement et 1 250 € de travaux')).toBe(150)
    expect(parseAmount('Devis 1 250 € de travaux et 150 € de déplacement')).toBe(1250)
  })

  it('un nombre n’est jamais lu à partir de son milieu', () => {
    // Lu en entier, comme montantPositif : virgule des milliers, point décimal ; jamais 250,50 €.
    expect(parseAmount('Devis 1,250.50 €')).toBe(1250.5)
    expect(parseAmount('Devis 1.250.000,50 €')).toBe(1250000.5)
  })

  // Troisième relecture du 19/12/2026 : le point collé à un mot était refusé, le montant se perdait (« env.250 € »).
  it('point collé à un mot, comme la virgule : le montant reste lu', () => {
    expect(parseAmount('Devis taille de haie env.250 €')).toBe(250)
    expect(parseAmount('Orçamento pintura aprox.250€', 'pt')).toBe(250)
    // Un point qui suit un chiffre reste refusé : jamais au milieu d'un nombre.
    expect(parseAmount('Facture Mme Legrand du 12.11 250 €')).toBe(250)
  })

  // Comportement retenu le 19/12/2026, à confirmer : une fourchette ou un montant négatif ne préremplit aucun prix.
  it('fourchette sans espace ou montant négatif : aucun montant', () => {
    expect(parseAmount('Devis taille de haie 200-250 €')).toBeNull()
    expect(parseAmount('Devis peinture 1500-2000 €')).toBeNull()
    expect(parseAmount('Facture remise -50 €')).toBeNull()
    // Avec des espaces, la borne haute est lue, comme avant.
    expect(parseAmount('Devis peinture 1500 - 2000 €')).toBe(2000)
  })
})
