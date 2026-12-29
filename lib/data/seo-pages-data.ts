// ============================================================
// VITFIX - SEO Programmatic Pages Data
// Cities × Services = Landing Pages
// ============================================================

import { DATA_ENUNCIADOS_CORRIGIDOS, DATA_FACTOS_CIDADES, DATA_FONTES_BLOG, DATA_LIGACOES_AGUEDA_TELHADOS, DATA_PONTE_DE_LIMA, DATA_PRECOS_SEM_FONTE, DATA_REGRAS_DIREITO, DATA_VIANA_DO_CASTELO } from '@/lib/seo/pt-datas'

export interface NotableFreguesia {
  name: string
  context: string
}

export interface ServiceCityOverride {
  intro?: string
  /** Sections propres au métier dans cette ville (faits locaux vérifiés, sources), rendues après « Problemas que resolvemos ». */
  secoes?: { titulo: string; paragrafos: string[] }[]
  /** Sources des sections locales, rendues sous elles. */
  fontes?: { nome: string; url: string }[]
  /** Réponses propres à cette ville, par question de la FAQ du métier (faits confirmés localement). */
  respostas?: Record<string, string>
  /** Travaux faits par l'équipe VITFIX elle-même : « Equipa VITFIX » et boutons WhatsApp / téléphone au lieu de « profissionais verificados » et de /pt/pesquisar/. */
  equipaPropria?: boolean
  /** Liste de prestations propre à cette ville (remplace `features` du métier) : seulement les prestations confirmées. */
  features?: string[]
  /**
   * Pages de district (slugs de lib/data/pt-servicos-distrito.ts) liées en plus dans « Serviços relacionados », par ce seul
   * couple métier x ville, quand le métier n'est pas dans leurs `metiersLigados` (ex. poda-arvores-agueda → limpeza de telhados).
   */
  servicosDistrito?: string[]
  /** Jour de l'ajout de ces liens (AAAA-MM-JJ, lib/seo/pt-datas.ts) : lastmod de la page s'il est plus récent. */
  dataServicosDistrito?: string
}

export interface CityData {
  slug: string
  name: string
  distrito: string
  population: number // résidents du concelho, Censos 2021 (INE, indicateur 0011609)
  lat: number
  lng: number
  freguesias: string[] // en vigueur (Lei n.º 25-A/2025), sans « União das freguesias de » ; nom de la DGAL, ou celui de la junta (Vila das Aves, Laúndos) ; les pages citent les cinq premières
  nearby: string[]
  /** @since 2026-aveiro anti-thin-content enrichment fields. Optional for backward compat with existing Porto cities. */
  specialty?: string
  climateChallenges?: string[]
  notableFreguesias?: NotableFreguesia[]
  localEconomy?: string
  landmarks?: string[]
  contentUpdatedAt?: string
  serviceCityOverrides?: Record<string, ServiceCityOverride>
}

/** Returns true when a city has at least one anti-thin-content enrichment field populated. */
export function hasEnrichedContent(city: CityData): boolean {
  return Boolean(
    city.specialty
      || city.climateChallenges?.length
      || city.notableFreguesias?.length
      || city.localEconomy
      || city.landmarks?.length
  )
}

export interface ServiceFAQ {
  question: string
  answer: string
}

export interface UrgencyData {
  metaTitle: string
  metaDesc: string
  heroTitle: string
  heroSubtitle: string
  immediateSteps: string[]
  whenToCall: string[]
  avgResponseTime: string
  availableSchedule: string
}

export interface ServiceData {
  slug: string
  name: string
  icon: string
  metaTitle: string
  metaDesc: string
  heroTitle: string
  heroSubtitle: string
  features: string[]
  urgencyText: string
  problemsWeSolve: string[]
  faqs: ServiceFAQ[]
  urgency: UrgencyData
}

export interface BlogArticle {
  slug: string
  title: string
  metaTitle: string
  metaDesc: string
  category: 'eletricidade' | 'canalizacao' | 'pintura' | 'pladur' | 'obras' | 'isolamento' | 'impermeabilizacao' | 'desentupimento' | 'manutencao'
  icon: string
  datePublished: string
  /** Optional override; falls back to datePublished in JSON-LD if absent */
  dateModified?: string
  intro: string
  sections: { heading: string; content: string }[]
  ctaText: string
  relatedServices: string[] // service slugs
  searchVolume: string // for internal reference
}

// ============================================================
// CITIES - Marco de Canaveses + surrounding area (20km radius)
// ============================================================

export const CITIES: CityData[] = [
  {
    slug: 'marco-de-canaveses',
    name: 'Marco de Canaveses',
    distrito: 'Porto',
    population: 49541,
    lat: 41.1842,
    lng: -8.1503,
    freguesias: ['Marco', 'Alpendorada, Várzea e Torrão', 'Soalhães', 'Tabuado', 'Vila Boa do Bispo', 'Penha Longa', 'Constance', 'Paredes de Viadores e Manhuncelos', 'Sande e São Lourenço do Douro', 'Bem Viver', 'Avessadas e Rosém', 'Banho e Carvalhosa', 'Paços de Gaiolo', 'Santo Isidoro e Livração', 'Sobretâmega', 'Várzea, Aliviada e Folhada', 'Vila Boa de Quires e Maureles'],
    nearby: ['baiao', 'amarante', 'penafiel'],
    specialty: 'Capital do concelho de Marco de Canaveses, integrado na sub-região do Tâmega e Sousa, com cerca de 50 mil habitantes. Conhecido pelos seus monumentos românicos da Rota do Românico (Igreja do Salvador de Tabuado, Igreja de Santa Maria de Sobretâmega) e pela Igreja paroquial de Santa Maria do Marco, projetada por Álvaro Siza Vieira (1990–1996) — um marco internacional da arquitetura sacra contemporânea. Atravessado pelo rio Tâmega e pelos vales encaixados que descem do Marão.',
    climateChallenges: [
      'Humidade dos vales do Tâmega que retém condensação em moradias antigas de granito, sobretudo orientadas a norte e nordeste',
      'Inverno chuvoso, com geadas e riscos de gelo nas tubagens exteriores não isoladas em zonas altas (Soalhães, Folhada)',
      'Casas centenárias em granito que exigem técnicas tradicionais para restauro de fachadas e impermeabilização de paredes em pedra aparente',
      'Captações de água próprias (poços e furos) em freguesias rurais que exigem manutenção sazonal de bombas e sistemas de tratamento independentes da rede pública',
      'Quintas e propriedades agrícolas com instalações elétricas mistas (habitação + anexos rurais) que precisam de quadros independentes e proteções específicas',
    ],
    notableFreguesias: [
      { name: 'Marco (sede)', context: 'Centro administrativo e comercial do concelho, com edifícios de habitação coletiva recentes e estabelecimentos comerciais. Procura constante de serviços de manutenção urbana, modernização elétrica e reparações em apartamentos T2/T3.' },
      { name: 'Alpendorada, Várzea e Torrão', context: 'Freguesia ribeirinha do Douro/Tâmega, com moradias antigas, quintas e adegas tradicionais. Forte procura de canalizadores para sistemas de rega e tubagens em ambiente rural.' },
      { name: 'Soalhães', context: 'Freguesia com Igreja Românica de Soalhães (Monumento Nacional) — exigência de técnicas de restauro especializadas para obras junto a património classificado.' },
      { name: 'Vila Boa do Bispo', context: 'Freguesia com Mosteiro de Vila Boa do Bispo (Rota do Românico). Mistura habitação rural antiga e novas construções — duplicidade de necessidades técnicas.' },
      { name: 'Marco (zona industrial)', context: 'Zona industrial do concelho — instalações fabris com necessidades trifásicas, ventilação industrial e canalizações de alta pressão distintas das habitações.' },
    ],
    localEconomy: 'Setor da pedra, metalomecânica, construção civil, indústria têxtil, agricultura (vinho verde, kiwi, milho), Rota do Românico para turismo cultural. A4 Porto–Vila Real e linha ferroviária do Douro atravessam o concelho.',
    landmarks: [
      'Igreja paroquial de Santa Maria do Marco (Álvaro Siza Vieira, 1996)',
      'Igreja Românica do Salvador de Tabuado (Imóvel de Interesse Público)',
      'Igreja Românica de Santa Maria de Sobretâmega',
      'Mosteiro de Vila Boa do Bispo (Rota do Românico)',
      'Memorial de Alpendorada (Monumento Nacional, Rota do Românico)',
      'Vale do Tâmega e Serra da Aboboreira (Paisagem Protegida Regional)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Marco de Canaveses com conhecimento profundo das particularidades das instalações rurais (poços, anexos agrícolas, portões automatizados), da modernização de instalações em moradias centenárias de granito e das ligações industriais para fábricas do concelho. Cumprimento das exigências da DGEG e da Câmara Municipal para obras junto a património classificado.',
      },
      'canalizador': {
        intro: 'Canalizadores em Marco de Canaveses disponíveis 7 dias por semana, com experiência em sistemas de rega para quintas e adegas das freguesias ribeirinhas, canalizações antigas em chumbo de casas centenárias e captações próprias (poços, furos) em freguesias rurais sem rede pública completa.',
      },
      'pintor': {
        intro: 'Pintores em Marco de Canaveses especializados em fachadas de moradias antigas em granito, restauro de pintura tradicional em zonas de património românico (Tabuado, Soalhães, Vila Boa do Bispo) e pintura interior antibolor em casas com humidade ascensional típica dos vales do Tâmega.',
      },
    },
  },
  {
    slug: 'penafiel',
    name: 'Penafiel',
    distrito: 'Porto',
    population: 69629,
    lat: 41.2089,
    lng: -8.2847,
    freguesias: ['Penafiel', 'Paço de Sousa', 'Bustelo', 'Croca', 'Guilhufe e Urrô', 'Luzim e Vila Cova', 'Oldrões', 'Perozelo', 'Recezinhos (São Mamede)', 'Recezinhos (São Martinho)', 'Rio de Moinhos', 'Sebolido', 'Valpedre', 'Fonte Arcada', 'Eja', 'Galegos', 'Lagares e Figueira', 'Rans', 'Abragão', 'Boelhe', 'Cabeça Santa', 'Canelas', 'Capela', 'Castelões', 'Duas Igrejas', 'Irivo', 'Rio Mau', 'Termas de São Vicente'],
    nearby: ['paredes', 'lousada', 'marco-de-canaveses'],
    specialty: 'Cidade do distrito do Porto e sede do concelho com cerca de 70 mil habitantes, na sub-região do Tâmega e Sousa. Reconhecida pelas Termas de São Vicente (águas minerais sulfúreas), pelo Mosteiro de Paço de Sousa (túmulo de Egas Moniz, Monumento Nacional) e por integrar a Rota do Românico. Sede da Quinta da Aveleda — referência do vinho verde DOC Sub-Região do Sousa.',
    climateChallenges: [
      'Humidade dos vales dos rios Sousa, Tâmega e Douro que retém condensação nas paredes interiores de moradias mal ventiladas, sobretudo nas freguesias ribeirinhas (Paço de Sousa, Eja, Rio de Moinhos)',
      'Inverno chuvoso e nevoeiros frequentes que aceleram a deterioração de fachadas pintadas com tintas inadequadas',
      'Casas antigas de granito em Paço de Sousa que exigem técnicas tradicionais de impermeabilização e tratamento da pedra',
      'Captações próprias (furos e poços) frequentes nas freguesias rurais que obrigam a manutenção especializada de bombas e sistemas de filtragem distintos da rede pública',
      'Quintas vinhateiras com adegas tradicionais que necessitam de manutenção sazonal pré-vindima (setembro–outubro) para canalizações, depósitos e sistemas de climatização',
    ],
    notableFreguesias: [
      { name: 'Penafiel (sede)', context: 'Centro urbano com edifícios de habitação coletiva recentes, comércio e serviços. Procura típica de manutenção urbana e modernização de apartamentos.' },
      { name: 'Paço de Sousa', context: 'Freguesia com Mosteiro românico (Monumento Nacional, com o túmulo de Egas Moniz). Moradias antigas em granito que exigem técnicas de restauro especializadas e licenças junto a património classificado.' },
      { name: 'Termas de São Vicente', context: 'Zona termal com hotel e alojamentos turísticos, instalações sanitárias com águas sulfúreas que exigem materiais resistentes específicos para canalizações.' },
      { name: 'Bustelo, Lagares e Figueira', context: 'Zonas rurais e vinhateiras com quintas tradicionais — necessidades técnicas mistas (habitação + adega + equipamento agrícola).' },
      { name: 'Rio de Moinhos', context: 'Freguesia industrial e residencial, com moradias unifamiliares que procuram instalações elétricas modernas e domótica.' },
    ],
    localEconomy: 'Vinho verde DOC do Sousa (Quinta da Aveleda), termalismo (Termas de São Vicente), agroindústria, vestuário, exploração de granito, turismo de natureza e religioso (Rota do Românico). A4 Porto–Vila Real e A41 (CREP) facilitam acessos.',
    landmarks: [
      'Mosteiro de Paço de Sousa (túmulo de Egas Moniz, Monumento Nacional)',
      'Termas de São Vicente (águas sulfúreas)',
      'Igreja de São Gens de Boelhe (Rota do Românico)',
      'Quinta da Aveleda (visita e provas de vinho verde)',
      'Castelo de Penafiel (sítio arqueológico)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Penafiel com experiência em instalações rurais (poços, quintas vinhateiras, adegas), modernização de moradias antigas em granito e instalações de alojamentos turísticos das Termas de São Vicente. Cumprimento das exigências para instalações em ambiente termal húmido.',
      },
      'canalizador': {
        intro: 'Canalizadores em Penafiel disponíveis para urgências em moradias rurais (captação por furo + rede pública), apartamentos urbanos, adegas vinhateiras e instalações termais com águas sulfúreas que exigem tubagens resistentes à corrosão química.',
      },
      'pintor': {
        intro: 'Pintores em Penafiel especializados em fachadas de moradias em granito (vales do Sousa), restauro de pintura tradicional em zonas de património românico (Paço de Sousa) e pintura interior antibolor em casas com humidade ascensional típica dos vales.',
      },
    },
  },
  {
    slug: 'amarante',
    name: 'Amarante',
    distrito: 'Porto',
    population: 52116,
    lat: 41.2718,
    lng: -8.0831,
    freguesias: ['Amarante (São Gonçalo), Madalena, Cepelos e Gatão', 'Vila Meã', 'Fridão', 'Gondar', 'Jazente', 'Lomba', 'Louredo', 'Mancelos', 'Padronelo', 'Salvador do Monte', 'Travanca', 'Vila Chã do Marão', 'Olo e Canadelo', 'Telões', 'Candemil', 'Aboadela, Sanche e Várzea', 'Ansiães', 'Bustelo, Carneiro e Carvalho de Rei', 'Figueiró (Santiago e Santa Cristina)', 'Fregim', 'Freixo de Cima e de Baixo', 'Gouveia (São Simão)', 'Lufrei', 'Rebordelo', 'Vila Caiz', 'Vila Garcia, Aboim e Chapa'],
    nearby: ['marco-de-canaveses', 'baiao', 'felgueiras'],
    specialty: 'Cidade histórica do distrito do Porto na sub-região do Tâmega e Sousa, atravessada pelo rio Tâmega e marcada pela emblemática Ponte de São Gonçalo (séc. XVIII). Conhecida pelo Museu Amadeo de Souza-Cardoso (referência da arte moderna portuguesa), pelo doce conventual e pela Serra do Marão como pano de fundo. Reúne património românico, gastronomia tradicional e turismo de natureza na Serra da Aboboreira (Paisagem Protegida Regional).',
    climateChallenges: [
      'Clima temperado de influência atlântica com invernos frescos e episódios de neve nas zonas altas do Marão (Ansiães), com risco de congelamento de tubagens exteriores',
      'Humidade dos vales do Tâmega que provoca condensação severa em moradias mal isoladas, sobretudo nas fachadas voltadas a norte',
      'Nevoeiros densos no inverno que aceleram a deterioração de tintas e fachadas, sobretudo nas zonas baixas junto ao rio',
      'Casas centenárias em granito do centro histórico que exigem técnicas tradicionais de restauro de fachadas e impermeabilização compatíveis com a estética da Ponte de São Gonçalo',
      'Quintas rurais com vinhas e olivais nas freguesias da Serra do Marão que exigem instalações elétricas com proteção contra picos de tensão (zonas afastadas da rede principal)',
    ],
    notableFreguesias: [
      { name: 'Amarante (centro histórico)', context: 'Núcleo turístico em torno da Ponte de São Gonçalo, Igreja de São Gonçalo e Museu Amadeo de Souza-Cardoso. Alojamentos locais turísticos com necessidades constantes de manutenção, edifícios antigos com licenças específicas para obras.' },
      { name: 'Vila Meã', context: 'Segunda freguesia mais populosa do concelho, com atividade industrial e habitação coletiva — necessidades técnicas mistas residenciais e comerciais.' },
      { name: 'Fridão', context: 'Freguesia rural junto ao rio Tâmega — moradias unifamiliares e propriedades rurais com sistemas de rega próprios e captações independentes.' },
      { name: 'Mancelos', context: 'Freguesia com Igreja Românica de São Martinho de Mancelos (Imóvel de Interesse Público, Rota do Românico). Casas antigas em granito que precisam de restauro especializado.' },
      { name: 'Ansiães', context: 'Zona alta da Serra do Marão, com invernos rigorosos e instalações que exigem proteção térmica reforçada contra geadas e neve sazonal.' },
    ],
    localEconomy: 'Turismo cultural e gastronómico (doces conventuais, restaurantes do centro histórico), vinho verde DOC da sub-região de Amarante, indústria metalomecânica, agricultura de montanha (Marão), turismo de natureza (serras do Marão e da Aboboreira). A4 Porto–Vila Real atravessa o concelho.',
    landmarks: [
      'Ponte de São Gonçalo sobre o rio Tâmega (séc. XVIII)',
      'Igreja e Convento de São Gonçalo (Monumento Nacional)',
      'Museu Amadeo de Souza-Cardoso (arte moderna portuguesa)',
      'Igreja Românica de São Martinho de Mancelos (Rota do Românico)',
      'Serra do Marão e Parque Natural do Alvão (acessos pelo concelho)',
      'Casa de Pascoaes, em Gatão (casa do poeta Teixeira de Pascoaes)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Amarante com experiência em instalações de alojamentos locais turísticos do centro histórico, modernização de moradias antigas em granito (Mancelos, Padronelo) e instalações em zonas altas (Ansiães) com proteção contra picos de tensão e geadas. Cumprimento das exigências da Câmara para obras junto à Ponte de São Gonçalo.',
      },
      'canalizador': {
        intro: 'Canalizadores em Amarante disponíveis para urgências em moradias do centro histórico, quintas com captação própria (Fridão, Telões), alojamentos locais turísticos e instalações afetadas por geadas em zonas altas do Marão.',
      },
      'pintor': {
        intro: 'Pintores em Amarante especializados em fachadas em granito do centro histórico, restauro de pintura tradicional em zonas de património românico (Mancelos) e pintura interior antibolor em casas afetadas pela humidade dos vales do Tâmega.',
      },
    },
  },
  {
    slug: 'baiao',
    name: 'Baião',
    distrito: 'Porto',
    population: 17534,
    lat: 41.1625,
    lng: -8.0350,
    freguesias: ['Baião (Santa Leocádia) e Mesquinhata', 'Ancede e Ribadouro', 'Campelo e Ovil', 'Frende', 'Gove', 'Loivos do Monte', 'Santa Cruz do Douro e São Tomé de Covelas', 'Santa Marinha do Zêzere', 'Teixeira e Teixeiró', 'Loivos da Ribeira e Tresouras', 'Valadares', 'Viariz', 'Gestaçô', 'Grilo'],
    nearby: ['marco-de-canaveses', 'amarante', 'penafiel'],
    specialty: 'Concelho rural do distrito do Porto na margem norte do Douro, com cerca de 17,5 mil habitantes. Reconhecido pelos seus monumentos românicos (Mosteiro de Ancede), pela produção de vinho verde DOC da sub-região de Baião e por integrar a Paisagem Protegida Regional da Serra da Aboboreira. Vinhedos em socalcos junto ao Douro, montanhas do Marão a norte e vales encaixados.',
    climateChallenges: [
      'Microclima variável entre as zonas ribeirinhas do Douro (mediterrânico, verão quente) e as freguesias altas do Marão (continental, inverno rigoroso) — soluções técnicas distintas por freguesia',
      'Inverno frio com nevoeiros densos nos vales que aceleram a oxidação de portões e gradeamentos exteriores',
      'Vinhas em socalcos com sistemas de rega por gravidade que exigem canalizadores especializados para captações de cota alta e baixa',
      'Casas vinhateiras antigas em xisto e granito que exigem técnicas tradicionais de restauro de fachadas, distintas das soluções para construção moderna',
      'Adegas tradicionais com necessidades de climatização sazonal e canalizações para vinificação, manutenção pré-vindima (setembro) essencial',
    ],
    notableFreguesias: [
      { name: 'Campelo e Ovil (sede)', context: 'Centro urbano e administrativo, com edifícios de habitação coletiva e estabelecimentos comerciais. Procura típica de manutenção urbana.' },
      { name: 'Ancede e Ribadouro', context: 'Freguesias junto ao Douro com Mosteiro de Ancede (Rota do Românico, antigo convento dominicano). Vinhas em socalcos, casas vinhateiras tradicionais que exigem restauro especializado.' },
      { name: 'Santa Marinha do Zêzere', context: 'Freguesia rural ribeirinha do Douro, na sub-região de Baião do vinho verde. Adegas familiares com necessidades técnicas específicas para vinificação.' },
      { name: 'Teixeira e Teixeiró', context: 'Zona alta do concelho junto à Serra do Marão, com microclima frio e instalações que exigem proteção térmica reforçada.' },
    ],
    localEconomy: 'Vinho verde DOC da sub-região de Baião, turismo de natureza (Serra do Marão, Aboboreira), gastronomia tradicional (anho assado com arroz do forno), agricultura. Acesso pelo IP4/A4 e linha férrea do Douro (estação de Mosteirô).',
    landmarks: [
      'Mosteiro de Ancede (Rota do Românico)',
      'Igreja de São Tiago de Valadares (Rota do Românico)',
      'Pelourinho da Teixeira (Imóvel de Interesse Público)',
      'Fundação Eça de Queiroz (Casa de Tormes), em Santa Cruz do Douro',
      'Serra da Aboboreira (arqueologia megalítica)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Baião com experiência em instalações rurais (adegas, vinhas com sistemas de rega), modernização de moradias em xisto e granito, e proteção contra picos de tensão em zonas altas (Teixeira, Viariz) afastadas da rede principal.',
      },
      'canalizador': {
        intro: 'Canalizadores em Baião disponíveis para urgências em moradias rurais (captação por poço/furo), adegas vinhateiras com tubagens dedicadas à vinificação e sistemas de rega por gravidade em vinhas de socalcos.',
      },
      'pintor': {
        intro: 'Pintores em Baião especializados em fachadas em xisto e granito de casas vinhateiras tradicionais, restauro de pintura em zonas de património românico (Ancede) e pintura interior anti-humidade em casas afetadas pelos nevoeiros dos vales.',
      },
    },
  },
  {
    slug: 'felgueiras',
    name: 'Felgueiras',
    distrito: 'Porto',
    population: 55848,
    lat: 41.3659,
    lng: -8.1979,
    freguesias: ['Margaride (Santa Eulália), Várzea, Lagares, Varziela e Moure', 'Vila Cova da Lixa e Borba de Godim', 'Idães', 'Jugueiros', 'Pinheiro', 'Regilde', 'Refontoura', 'Revinhade', 'Sendim', 'Torrados e Sousa', 'Vila Fria e Vizela (São Jorge)', 'Vila Verde e Santão', 'Aião', 'Airães', 'Friande', 'Macieira da Lixa e Caramos', 'Pedreira, Rande e Sernande', 'Penacova', 'Pombeiro de Ribavizela', 'Unhão e Lordelo'],
    nearby: ['lousada', 'amarante', 'pacos-de-ferreira'],
    specialty: 'Cidade do distrito do Porto na sub-região do Tâmega e Sousa, com cerca de 56 mil habitantes no concelho. Conhecida como Capital do Calçado e pelo seu património românico (Mosteiro de Pombeiro, Igreja de Sousa). Atravessada pelo rio Sousa, com vinhas de vinho verde DOC.',
    climateChallenges: [
      'Humidade dos vales do Sousa que provoca condensação em armazéns industriais e instalações fabris mal ventiladas — pintura industrial com tratamento antibolor essencial',
      'Inverno frio com nevoeiros que aceleram a oxidação de portões e equipamentos exteriores em zonas industriais',
      'Fábricas de calçado com necessidades técnicas específicas (instalações trifásicas para máquinas, ventilação industrial, exaustão de COV) distintas das habitações',
      'Casas antigas em granito do centro histórico que exigem técnicas tradicionais de restauro',
      'Sistemas de aquecimento central a gasóleo frequentes em moradias dos anos 1970–1990 que precisam de manutenção sazonal pré-inverno',
    ],
    notableFreguesias: [
      { name: 'Margaride, Várzea, Lagares, Varziela e Moure (sede)', context: 'Centro urbano com edifícios de habitação coletiva, comércio e serviços. Maior densidade demográfica do concelho.' },
      { name: 'Vila Cova da Lixa e Borba de Godim', context: 'União de freguesias da cidade da Lixa, com comércio e serviços — instalações elétricas e canalizações de lojas, escritórios e habitação.' },
      { name: 'Pombeiro de Ribavizela', context: 'Freguesia com Mosteiro de Pombeiro (Monumento Nacional, Rota do Românico). Casas antigas em granito com restauro especializado.' },
      { name: 'Idães e Refontoura', context: 'Freguesias com vinhas e quintas tradicionais, captações próprias e adegas familiares.' },
    ],
    localEconomy: 'Indústria do calçado (Felgueiras é a capital portuguesa do calçado, com presença internacional — Felmini, Nobrand, etc.), vinho verde DOC do Sousa, indústria têxtil, mobiliário. A11 Braga–Penafiel atravessa o concelho.',
    landmarks: [
      'Mosteiro de Pombeiro (Monumento Nacional, Rota do Românico)',
      'Igreja Românica de Sousa (Rota do Românico)',
      'Igreja de Santa Maria de Airães (Rota do Românico)',
      'Santuário de Santa Quitéria',
      'Zona Industrial de Cabeça de Porca (Sendim)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Felgueiras para instalações industriais de fábricas de calçado (Varziela, Torrados, Sousa) — quadros trifásicos, ventilação industrial, sistemas de extração de COV — e modernização de moradias. Cumprimento das normas técnicas para ambientes industriais.',
      },
      'canalizador': {
        intro: 'Canalizadores em Felgueiras com experiência em instalações industriais (fábricas de calçado, sistemas de tratamento de águas residuais) e em moradias com aquecimento central a gasóleo típico dos anos 1970–1990.',
      },
      'pintor': {
        intro: 'Pintores em Felgueiras especializados em pintura industrial para fábricas de calçado (tintas resistentes a COV, sinalização de segurança), fachadas residenciais e restauro de pintura tradicional em zonas da Rota do Românico (Pombeiro).',
      },
    },
  },
  {
    slug: 'lousada',
    name: 'Lousada',
    distrito: 'Porto',
    population: 47364,
    lat: 41.2769,
    lng: -8.2838,
    freguesias: ['Cernadelo e Lousada (São Miguel e Santa Margarida)', 'Aveleda', 'Cristelos, Boim e Ordem', 'Caíde de Rei', 'Figueiras e Covas', 'Lodares', 'Lustosa', 'Macieira', 'Meinedo', 'Nespereira e Casais', 'Silvares, Pias, Nogueira e Alvarenga', 'Torno', 'Vilar do Torno e Alentém', 'Barrosas (Santo Estêvão)', 'Nevogilde', 'Sousela'],
    nearby: ['penafiel', 'pacos-de-ferreira', 'paredes'],
    specialty: 'Município rural-urbano do Tâmega e Sousa, com 47 mil habitantes, integrado na Região Norte de Portugal. Conhecido pela produção de vinho verde DOC Sub-Região do Sousa, pela indústria do mobiliário e calçado, e pelos seus monumentos românicos da Rota do Românico — destacando-se a Igreja de Meinedo, a Igreja de Aveleda e a Torre de Vilar.',
    climateChallenges: [
      'Clima temperado marítimo com invernos frios e húmidos que causa condensação interior em paredes mal isoladas — sobretudo em moradias antigas de granito',
      'Nevoeiros matinais frequentes em vales do Sousa que retêm humidade nas fachadas norte, acelerando o aparecimento de fungos e líquenes',
      'Casas rurais antigas em granito e madeira que exigem técnicas tradicionais de impermeabilização e tratamento da pedra, e não soluções genéricas urbanas',
      'Captações de água próprias (furos artesianos) em zonas rurais que obrigam a manutenção especializada de bombas e filtros, distinta da rede pública',
    ],
    notableFreguesias: [
      { name: 'Silvares, Pias, Nogueira e Alvarenga (sede)', context: 'Centro urbano administrativo e comercial, com edifícios de habitação coletiva recentes e maior concentração de serviços. Procura típica de manutenção urbana em apartamentos e estabelecimentos comerciais.' },
      { name: 'Aveleda', context: 'Freguesia com a Igreja do Salvador de Aveleda (Rota do Românico) — moradias antigas em granito que exigem técnicas de restauro especializadas, sobretudo para fachadas e canalizações originais.' },
      { name: 'Cristelos, Boim e Ordem', context: 'União de freguesias da zona industrial — fábricas de mobiliário e calçado, com necessidades técnicas distintas das habitações (instalações trifásicas, ventilação industrial).' },
      { name: 'Sousela', context: 'Freguesia com vinhas e produção de vinho verde, com adegas tradicionais que necessitam de manutenção sazonal antes da vindima (setembro–outubro).' },
    ],
    localEconomy: 'Indústria têxtil e do vestuário, calçado, mobiliário e vinho verde DOC do Sousa. A11 Braga–Penafiel e A42 atravessam o concelho, facilitando o transporte de mercadorias.',
    landmarks: [
      'Igreja do Salvador de Aveleda (Rota do Românico)',
      'Pelourinho de Lousada — Monumento Nacional',
      'Torre de Vilar (Vilar do Torno e Alentém) — Rota do Românico',
      'Parque Urbano de Lousada e Centro Histórico',
      'Adegas tradicionais de vinho verde nos vales do Sousa',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Lousada com conhecimento das particularidades das instalações rurais (captações próprias, sistemas trifásicos para portões e bombas), do restauro de instalações em moradias antigas de granito e das ligações industriais para fábricas de mobiliário das freguesias de Cristelos e Boim.',
      },
      'canalizador': {
        intro: 'Canalizadores em Lousada disponíveis para urgências em moradias rurais (captação por furo + rede pública), apartamentos do centro urbano e adegas de vinho verde com sistemas de água específicos.',
      },
      'pintor': {
        intro: 'Pintores em Lousada com experiência em fachadas de moradias rurais em granito, restauro de pintura tradicional em zonas de património românico (Aveleda, Meinedo) e pintura interior antibolor em casas com humidade ascensional típica do clima húmido da região.',
      },
    },
  },
  {
    slug: 'pacos-de-ferreira',
    name: 'Paços de Ferreira',
    distrito: 'Porto',
    population: 55595,
    lat: 41.2780,
    lng: -8.3886,
    freguesias: ['Paços de Ferreira', 'Carvalhosa', 'Eiriz', 'Ferreira', 'Figueiró', 'Frazão', 'Lamoso', 'Meixomil', 'Modelos', 'Penamaior', 'Raimonda', 'Sanfins de Ferreira', 'Seroa', 'Arreigada', 'Codessos', 'Freamunde'],
    nearby: ['lousada', 'paredes', 'santo-tirso'],
    specialty: 'Cidade do distrito do Porto, conhecida como capital do móvel (Capital do Móvel de Portugal). Concelho com forte presença de empresas de fabrico e exportação de mobiliário, com showrooms internacionalmente reconhecidos. É no concelho que fica a Citânia de Sanfins, importante sítio arqueológico castrejo do séc. II a.C. (Monumento Nacional).',
    climateChallenges: [
      'Humidade dos vales que afeta armazéns industriais com risco de bolor em zonas de stock de madeira não tratada',
      'Naves industriais com grandes superfícies que exigem pintura técnica e impermeabilização de coberturas em chapa metálica sujeita a corrosão',
      'Instalações fabris com necessidades trifásicas para máquinas de carpintaria (serras, plainas, lixadoras) e sistemas de aspiração centralizada de pó de madeira',
      'Showrooms e lojas comerciais com necessidades de iluminação cuidada e climatização (controlo de humidade para mobiliário em exposição)',
      'Casas residenciais antigas em granito (Sanfins, Figueiró) que exigem técnicas de restauro tradicionais',
    ],
    notableFreguesias: [
      { name: 'Paços de Ferreira (sede) e Carvalhosa', context: 'Centro urbano e administrativo com showrooms de mobiliário e comércio. Maior densidade demográfica na sede.' },
      { name: 'Frazão e Modelos', context: 'Zonas industriais com elevada concentração de unidades de mobiliário — instalações trifásicas e ventilação industrial específicas.' },
      { name: 'Sanfins de Ferreira', context: 'Freguesia com a Citânia de Sanfins (Monumento Nacional, sítio arqueológico castrejo) — obras junto a património com licenças específicas.' },
      { name: 'Figueiró e Lamoso', context: 'Zonas residenciais com moradias unifamiliares.' },
    ],
    localEconomy: 'Indústria do mobiliário (Capital do Móvel) — exportação para a UE, os EUA e o Médio Oriente. Carpintaria, marcenaria, design de interiores. A41 (CREP) e A42 facilitam acessos logísticos.',
    landmarks: [
      'Citânia de Sanfins (Monumento Nacional, séc. II a.C.)',
      'Mosteiro de Ferreira (Rota do Românico)',
      'Museu Municipal do Móvel (antigos Paços do Concelho)',
      'Cidade Empresarial de Paços de Ferreira (polos industriais)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Paços de Ferreira com experiência em instalações industriais de fábricas de mobiliário (Frazão, Modelos) — quadros trifásicos, sistemas de aspiração centralizada de pó, iluminação de showrooms — e modernização de habitações. Cumprimento das normas de segurança industrial para ambientes com poeiras inflamáveis (madeira).',
      },
      'canalizador': {
        intro: 'Canalizadores em Paços de Ferreira disponíveis para instalações industriais (fábricas de mobiliário, sistemas de pintura industrial), apartamentos urbanos e moradias rurais com captações próprias.',
      },
      'pintor': {
        intro: 'Pintores em Paços de Ferreira especializados em pintura industrial de fábricas e armazéns de mobiliário (tintas resistentes ao desgaste, sinalização de segurança), restauro de fachadas em zonas históricas e pintura de showrooms com acabamentos premium.',
      },
    },
  },
  {
    slug: 'paredes',
    name: 'Paredes',
    distrito: 'Porto',
    population: 84354,
    lat: 41.2052,
    lng: -8.3310,
    freguesias: ['Paredes', 'Baltar', 'Beire', 'Cete', 'Cristelo', 'Duas Igrejas', 'Gandra', 'Lordelo', 'Louredo', 'Parada de Todeia', 'Rebordosa', 'Recarei', 'Sobreira', 'Sobrosa', 'Vandoma', 'Vilela', 'Aguiar de Sousa', 'Astromil'],
    nearby: ['penafiel', 'lousada', 'pacos-de-ferreira'],
    specialty: 'Cidade do distrito do Porto integrada na Área Metropolitana do Porto, com cerca de 84 mil habitantes no concelho. Junto com Paços de Ferreira, forma o polo do mobiliário do Vale do Sousa. Reconhecida pela Igreja Românica de Cete (Mosteiro de São Pedro de Cete), pelo património industrial e por uma forte tradição de carpintaria e marcenaria.',
    climateChallenges: [
      'Humidade dos vales do Sousa que afeta armazéns industriais de madeira e mobiliário com risco de bolor em stock',
      'Inverno frio com nevoeiros densos que aceleram a oxidação de portões metálicos em zonas industriais',
      'Naves industriais com cobertura em chapa metálica que exigem manutenção periódica de impermeabilização e tratamento anticorrosivo',
      'Casas residenciais antigas em granito do centro histórico que exigem técnicas de restauro tradicionais',
      'Sistemas de aspiração centralizada de pó de madeira em fábricas — manutenção elétrica especializada com normas ATEX',
    ],
    notableFreguesias: [
      { name: 'Paredes (sede)', context: 'Centro urbano e administrativo, com forte densidade comercial e habitação coletiva.' },
      { name: 'Rebordosa e Gandra', context: 'Zonas industriais com forte presença de fábricas de mobiliário e marcenarias — instalações trifásicas e ventilação industrial específicas.' },
      { name: 'Cete', context: 'Freguesia com Mosteiro de São Pedro de Cete (Monumento Nacional, Rota do Românico). Casas antigas que exigem restauro especializado.' },
      { name: 'Lordelo e Vilela', context: 'Zonas residenciais e industriais com condomínios e moradias unifamiliares — procura de instalações elétricas modernas e domótica.' },
    ],
    localEconomy: 'Indústria do mobiliário, carpintaria, marcenaria, têxtil. A4 Porto–Vila Real e A41 (CREP) atravessam o concelho.',
    landmarks: [
      'Mosteiro de São Pedro de Cete (Monumento Nacional, Rota do Românico)',
      'Igreja e antigo Mosteiro de Vilela (Monumento de Interesse Público)',
      'Torre dos Alcoforados (Lordelo, Rota do Românico)',
      'Parque Empresarial de Paredes',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Paredes para instalações industriais de fábricas de mobiliário (Rebordosa, Gandra) — quadros trifásicos, sistemas de aspiração ATEX, iluminação técnica — e modernização de habitações (Lordelo, Vilela). Cumprimento das normas para ambientes com poeiras inflamáveis.',
      },
      'canalizador': {
        intro: 'Canalizadores em Paredes disponíveis para instalações industriais (fábricas de mobiliário, sistemas de pintura), apartamentos urbanos do centro, moradias e adegas familiares nas zonas rurais.',
      },
      'pintor': {
        intro: 'Pintores em Paredes especializados em pintura industrial de fábricas e armazéns de mobiliário, fachadas residenciais e restauro de pintura tradicional em zonas da Rota do Românico (Cete, Lordelo).',
      },
    },
  },
  {
    slug: 'porto',
    name: 'Porto',
    distrito: 'Porto',
    population: 231800,
    lat: 41.1579,
    lng: -8.6291,
    freguesias: ['Bonfim', 'Campanhã', 'Paranhos', 'Ramalde', 'Aldoar, Foz do Douro e Nevogilde', 'Lordelo do Ouro e Massarelos', 'Cedofeita, Santo Ildefonso, Sé, Miragaia, São Nicolau e Vitória'],
    nearby: ['vila-nova-de-gaia', 'matosinhos', 'gondomar'],
    specialty: 'Segunda maior cidade de Portugal, capital da região Norte e centro de uma área metropolitana de cerca de 1,7 milhões de habitantes. Património Mundial UNESCO desde 1996 pelo seu centro histórico — Ribeira, Sé e Vitória — com edificado antigo e de arte nova, exigente em obras de restauro. Cidade reconhecida internacionalmente pelo vinho do Porto, pelas suas pontes sobre o Douro e por uma topografia de encostas íngremes que condiciona acessos a obras.',
    climateChallenges: [
      'Humidade atlântica constante (média 75–85 %) que acelera o aparecimento de bolores em paredes interiores mal ventiladas, sobretudo em apartamentos antigos de Cedofeita, Vitória e Sé',
      'Maresia salina nas zonas costeiras (Foz do Douro e Nevogilde) que corrói portões metálicos, gradeamentos, canalizações exteriores e quadros elétricos sem proteção IP65',
      'Chuvas intensas no inverno (média 1 200 mm/ano) que sobrecarregam telhados de edifícios antigos e exigem impermeabilização cuidada de terraços e platibandas',
      'Topografia de encostas na Ribeira, em Miragaia e na Sé que dificulta o acesso de equipamentos pesados, obrigando a transporte manual de materiais por escadas e ruas estreitas',
      'Edificado histórico em granito e madeira de pinho que exige técnicas tradicionais para restauro de fachadas, e não apenas pintura industrial corrente',
    ],
    notableFreguesias: [
      { name: 'Cedofeita, Santo Ildefonso, Sé, Miragaia, São Nicolau e Vitória', context: 'União de freguesias do centro histórico UNESCO, com edifícios antigos protegidos que exigem licenças específicas e técnicas de restauro tradicionais. Alta procura de alojamentos locais com necessidades constantes de manutenção.' },
      { name: 'Bonfim', context: 'Freguesia residencial densa em transformação, com edifícios antigos em reabilitação e forte procura de eletricistas e canalizadores para modernizar instalações pré-1980.' },
      { name: 'Aldoar, Foz do Douro e Nevogilde', context: 'Zona costeira premium com moradias junto ao mar — exposição direta à maresia exige materiais e equipamentos com proteção reforçada contra corrosão.' },
      { name: 'Campanhã', context: 'Maior freguesia em área, com estações ferroviárias e o Terminal Intermodal, mistura habitação social e zonas empresariais com necessidades técnicas distintas.' },
      { name: 'Paranhos', context: 'Polo universitário com forte presença de alojamento estudantil — procura frequente de pequenas reparações, canalização sanitária e eletricidade em apartamentos partilhados.' },
    ],
    localEconomy: 'Universidade do Porto (polo Asprela em Paranhos), turismo cultural UNESCO, vinho do Porto (caves em Vila Nova de Gaia), Porto de Leixões em Matosinhos, comércio, serviços e tecnologia. Aeroporto Francisco Sá Carneiro a 11 km. Hub financeiro e empresarial do Norte de Portugal.',
    landmarks: [
      'Torre dos Clérigos e Igreja barroca (Vitória)',
      'Sé Catedral do Porto e antiga Casa da Câmara',
      'Estação de São Bento com painéis de azulejos históricos',
      'Ponte Luís I sobre o Douro (ligação a Vila Nova de Gaia)',
      'Casa da Música na Boavista (arquitetura Rem Koolhaas)',
      'Livraria Lello (Vitória) e Palácio da Bolsa',
      'Ribeira do Porto (Património Mundial UNESCO)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas no Porto para quadros elétricos de edifícios antigos do centro histórico UNESCO, instalações em moradias da Foz expostas à maresia e ligações trifásicas em alojamentos locais. Cumprimento das exigências da DGEG e da Câmara Municipal do Porto para obras em zona protegida.',
      },
      'canalizador': {
        intro: 'Canalizadores no Porto disponíveis 7 dias por semana, com conhecimento detalhado das particularidades das canalizações em chumbo e ferro fundido de edifícios antigos, das pressões variáveis em zonas de encosta como Miragaia e Ribeira, e do saneamento antigo do centro histórico.',
      },
      'pintor': {
        intro: 'Pintores no Porto especializados em fachadas atlânticas com humidade salina (Foz e Nevogilde), restauro de fachadas antigas e Arte Nova em zona UNESCO, e pintura interior antibolor em apartamentos antigos do Bonfim e de Cedofeita. Aplicação de tintas microporosas e técnicas de pintura tradicionais.',
      },
    },
  },
  {
    slug: 'vila-nova-de-gaia',
    name: 'Vila Nova de Gaia',
    distrito: 'Porto',
    population: 303824,
    lat: 41.1239,
    lng: -8.6118,
    freguesias: ['Arcozelo', 'Avintes', 'Canidelo', 'Crestuma', 'Lever', 'Madalena', 'Olival', 'Pedroso', 'Perosinho', 'Sandim', 'Santa Marinha', 'São Félix da Marinha', 'São Pedro da Afurada', 'Seixezelo', 'Sermonde', 'Serzedo', 'Valadares', 'Vilar de Andorinho', 'Vilar do Paraíso', 'Canelas', 'Grijó', 'Gulpilhares', 'Mafamude', 'Oliveira do Douro'],
    nearby: ['porto', 'gondomar', 'matosinhos'],
    specialty: 'Maior município do distrito do Porto em população (304 mil habitantes), separado do Porto pelo Douro e ligado por seis pontes. Reconhecido mundialmente pelas caves de vinho do Porto em Santa Marinha (Croft, Sandeman, Taylor, Graham\'s), onde o vinho amadurece em grandes armazéns. Tem 17 km de costa atlântica com as praias da Granja, da Madalena, de Miramar, da Aguda, de Valadares e de Lavadores.',
    climateChallenges: [
      'Maresia salina intensa nas freguesias costeiras (Canidelo, Madalena, Valadares, São Félix da Marinha) que corrói portões, gradeamentos e equipamentos elétricos exteriores num raio de 1–2 km do litoral',
      'Humidade elevada nas caves do vinho do Porto em Santa Marinha que pede cuidados próprios em obras nas paredes de granito',
      'Erosão costeira na Madalena e na Aguda que afeta moradias de primeira linha com risco de infiltrações sazonais',
      'Edificado antigo da Ribeira de Gaia (Santa Marinha) — casas geminadas em granito com vista sobre o Porto — exigindo conhecimento das técnicas de restauro do património histórico',
    ],
    notableFreguesias: [
      { name: 'Santa Marinha e São Pedro da Afurada', context: 'Zona ribeirinha histórica com caves de vinho do Porto, alojamentos locais turísticos e edifícios em granito antigos. Procura constante de pintores especialistas em fachadas históricas e canalizadores familiarizados com tubagens antigas.' },
      { name: 'Mafamude', context: 'Centro administrativo e comercial de Gaia, com edifícios de habitação coletiva dos anos 1970–1990 — alta procura de modernização de instalações elétricas e canalização.' },
      { name: 'Valadares e Madalena', context: 'Freguesias balneares com moradias unifamiliares expostas à maresia e turismo balnear sazonal — manutenção pré-época estival muito procurada em maio/junho.' },
      { name: 'Canidelo', context: 'Junto à foz do Douro, mistura zona ribeirinha (Douro Marina) e bairros residenciais modernos — duplicidade de necessidades técnicas conforme a tipologia.' },
      { name: 'Oliveira do Douro', context: 'Zona residencial com novos condomínios e moradias — procura de eletricistas para instalações de carregamento de viaturas elétricas e domótica.' },
    ],
    localEconomy: 'Caves do vinho do Porto (Santa Marinha) — Croft, Sandeman, Taylor, Fonseca, Graham\'s, Cálem. Turismo ribeirinho com teleférico entre o Cais de Gaia e o Jardim do Morro. Estação de metro Santo Ovídio (Linha D). Comércio a retalho (GaiaShopping, ArrábidaShopping). Zonas industriais em Avintes e Grijó.',
    landmarks: [
      'Caves do Vinho do Porto (Santa Marinha)',
      'Mosteiro da Serra do Pilar (Património UNESCO conjunto com Porto)',
      'Ponte Luís I sobre o Douro',
      'Jardim do Morro e Teleférico de Gaia',
      'Praia da Aguda e Praia de Valadares',
      'Cais de Gaia (Avenida Diogo Leite)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Vila Nova de Gaia com experiência em instalações de moradias de zonas balneares (Canidelo, Madalena, Valadares), em edifícios históricos da Ribeira de Gaia e em alojamentos locais turísticos junto às caves. Conhecimento das normas técnicas adequadas a ambientes salinos.',
      },
      'canalizador': {
        intro: 'Canalizadores em Vila Nova de Gaia disponíveis para urgências em moradias de zonas balneares (Valadares, Madalena, Aguda), apartamentos do centro de Mafamude e alojamentos locais da Ribeira. Experiência com canalizações de zonas turísticas com alta rotatividade de utilização.',
      },
      'pintor': {
        intro: 'Pintores em Vila Nova de Gaia especializados em fachadas costeiras com proteção antimaresia (Madalena, Valadares, Canidelo), restauro de fachadas históricas da Ribeira de Gaia em granito, e pintura interior antibolor em apartamentos da zona central. Tintas microporosas resistentes ao clima atlântico.',
      },
    },
  },
  {
    slug: 'braga',
    name: 'Braga',
    distrito: 'Braga',
    population: 193324,
    lat: 41.5503,
    lng: -8.4200,
    freguesias: ['Braga (São Vítor)', 'Adaúfe', 'Celeirós, Aveleda e Vimieiro', 'Cabreiros e Passos (São Julião)', 'Crespos e Pousada', 'Real, Dume e Semelhe', 'Escudeiros e Penso (Santo Estêvão e São Vicente)', 'Figueiredo', 'Nogueira, Fraião e Lamaçães', 'Gualtar', 'Lamas', 'Lomar e Arcos', 'Braga (Maximinos, Sé e Cividade)', 'Merelim (São Paio), Panoias e Parada de Tibães', 'Merelim (São Pedro) e Frossos', 'Mire de Tibães', 'Morreira e Trandeiras', 'Nogueiró e Tenões', 'Palmeira', 'Priscos', 'Ruilhe', 'Braga (São José de São Lázaro e São João do Souto)', 'Braga (São Vicente)', 'Sequeira', 'Sobreposta', 'Tadim', 'Tebosa', 'Este (São Pedro e São Mamede)', 'Arentim e Cunha', 'Espinho', 'Esporões', 'Ferreiros e Gondizalves', 'Guisande e Oliveira (São Pedro)', 'Padim da Graça', 'Pedralva', 'Santa Lucrécia de Algeriz e Navarra', 'Vilaça e Fradelos'],
    nearby: ['santo-tirso', 'trofa', 'felgueiras'],
    specialty: 'Capital de distrito e arquidiocese, com cerca de 193 mil habitantes no concelho. Cidade romana fundada em 16 a.C. (Bracara Augusta), reconhecida como capital religiosa do país (a Sé de Braga é a catedral mais antiga de Portugal). Centro universitário (Universidade do Minho, cerca de 20 000 estudantes entre Braga e Guimarães) que dinamiza fortemente o mercado de arrendamento. Acolhe fábricas de multinacionais tecnológicas (Bosch Car Multimedia, APTIV). Conhecida pelas suas festas de São João (junho), pelas suas igrejas barrocas e pelo Santuário do Bom Jesus do Monte.',
    climateChallenges: [
      'Humidade elevada (média anual de 80 %) que provoca condensação severa em apartamentos de habitação coletiva mal ventilados — sobretudo em São Vítor, São Lázaro e Maximinos',
      'Edifícios históricos barrocos do centro (Sé, São Vicente, Maximinos) que exigem técnicas de restauro tradicionais e, quando classificados, autorização do Património Cultural, I. P.',
      'Apartamentos de alojamento estudantil com alta rotatividade (Gualtar, polo universitário) que necessitam de manutenção frequente de canalizações, instalações elétricas e pintura entre arrendamentos',
      'Inverno chuvoso (média 1 400 mm/ano) com sobrecarga de telhados antigos que exigem impermeabilização periódica',
      'Humidade elevada que afeta gradeamentos e portões metálicos em moradias das freguesias norte (Adaúfe, Palmeira)',
    ],
    notableFreguesias: [
      { name: 'Braga (Maximinos, Sé e Cividade)', context: 'Centro histórico com Sé Catedral, edifícios barrocos protegidos e alojamentos locais turísticos. Obras com licenças específicas, técnicas tradicionais para fachadas em granito.' },
      { name: 'Gualtar', context: 'Polo universitário com Universidade do Minho — forte concentração de alojamento estudantil. Procura constante de canalizadores, eletricistas e pintores para manutenção entre arrendamentos.' },
      { name: 'Braga (São Vicente)', context: 'Freguesia da cidade com a Igreja de São Vicente, mistura habitação antiga e nova. Forte procura de modernização de instalações pré-1980.' },
      { name: 'Adaúfe e Palmeira', context: 'Freguesias do norte do concelho, com moradias unifamiliares e quintas — necessidades técnicas mistas residenciais e agrícolas.' },
      { name: 'Real, Dume e Semelhe', context: 'Zona residencial moderna com novos lotes e moradias — procura de instalações elétricas com domótica e carregadores de viatura elétrica.' },
    ],
    localEconomy: 'Universidade do Minho (Gualtar), polo tecnológico (Bosch Car Multimedia, APTIV), turismo religioso (Bom Jesus do Monte, Sameiro), comércio a retalho (Braga Parque), serviços. A3 Porto–Valença e A11 atravessam o concelho.',
    landmarks: [
      'Sé Catedral de Braga (Monumento Nacional, séc. XI — a mais antiga em Portugal)',
      'Santuário do Bom Jesus do Monte (Património Mundial UNESCO 2019)',
      'Santuário do Sameiro',
      'Mosteiro de Tibães (Mire de Tibães)',
      'Termas Romanas (vestígios de Bracara Augusta)',
      'Universidade do Minho (campus Gualtar)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Braga com experiência em instalações de alojamentos estudantis universitários (Gualtar), modernização de quadros elétricos em edifícios barrocos do centro histórico e instalações tecnológicas (carregadores VE, domótica) em moradias modernas das freguesias residenciais. Cumprimento das normas para zonas históricas.',
      },
      'canalizador': {
        intro: 'Canalizadores em Braga disponíveis 7 dias por semana, com conhecimento das particularidades das canalizações em chumbo de edifícios históricos do centro, da alta rotatividade do alojamento estudantil (Gualtar) e das necessidades técnicas modernas das zonas residenciais novas.',
      },
      'pintor': {
        intro: 'Pintores em Braga especializados em fachadas em granito do centro histórico, restauro de pintura tradicional em edifícios barrocos (Sé, São Vicente), pintura de alojamento estudantil universitário (manutenção rápida entre arrendamentos) e pintura interior anti-humidade em apartamentos da cidade.',
      },
    },
  },
  {
    slug: 'maia',
    name: 'Maia',
    distrito: 'Porto',
    population: 134977,
    lat: 41.2325,
    lng: -8.6205,
    freguesias: ['Águas Santas', 'Castêlo da Maia', 'Folgosa', 'Cidade da Maia', 'Milheirós', 'Moreira', 'Nogueira e Silva Escura', 'Pedrouços', 'São Pedro Fins', 'Vila Nova da Telha'],
    nearby: ['porto', 'matosinhos', 'gondomar'],
    specialty: 'Cidade do Grande Porto com cerca de 135 mil habitantes no concelho, sede do principal aeroporto internacional do Norte de Portugal (Francisco Sá Carneiro, em Vila Nova da Telha/Moreira). Polo industrial e logístico de referência (Zona Industrial da Maia, Tecmaia), com forte presença de multinacionais. Atravessada pela A3 Porto–Valença, A4 Porto–Vila Real, VRI e A41, sendo um nó rodoviário fundamental.',
    climateChallenges: [
      'Maresia atlântica indireta que ainda afeta portões metálicos e gradeamentos em moradias das freguesias a oeste (Moreira, Vila Nova da Telha)',
      'Edifícios de habitação coletiva dos anos 1970–1990 com instalações elétricas e canalizações que necessitam de modernização — quadros sem diferencial, tubagens em chumbo, sistemas de aquecimento central a gasóleo',
      'Zonas industriais (Tecmaia, polos logísticos junto ao aeroporto) com necessidades técnicas pesadas — quadros trifásicos, sistemas de exaustão industrial, iluminação de armazéns',
      'Ruído aeroportuário em Moreira e Vila Nova da Telha que requer pintura técnica antirruído e isolamento acústico cuidado em moradias próximas',
      'Forte densidade habitacional no centro da Maia que cria pressão sobre redes de saneamento antigas — desentupimentos frequentes em apartamentos',
    ],
    notableFreguesias: [
      { name: 'Cidade da Maia', context: 'Centro urbano administrativo e comercial, com forte densidade de habitação coletiva. Procura constante de manutenção de apartamentos.' },
      { name: 'Águas Santas', context: 'Freguesia residencial densa em forte transformação, com edifícios antigos em reabilitação. Procura de modernização de instalações pré-1980.' },
      { name: 'Moreira e Vila Nova da Telha', context: 'Zona aeroportuária com hotéis e instalações logísticas. Pintura antirruído e isolamento acústico essenciais.' },
      { name: 'Castêlo da Maia', context: 'Zona Industrial da Maia, partilhada com Moreira, com fábricas e armazéns logísticos — instalações trifásicas, ventilação industrial.' },
      { name: 'Folgosa, Nogueira e Silva Escura', context: 'Zonas mais rurais do concelho com moradias unifamiliares e algumas quintas — necessidades mistas.' },
    ],
    localEconomy: 'Aeroporto Francisco Sá Carneiro (em Moreira), Zona Industrial da Maia e Tecmaia, centro logístico de carga aérea, comércio a retalho (MaiaShopping), indústria têxtil e alimentar. Hub logístico do Norte de Portugal devido ao cruzamento da A3, da A4 e da A41 e à proximidade do Porto de Leixões.',
    landmarks: [
      'Aeroporto Francisco Sá Carneiro (Moreira/Vila Nova da Telha)',
      'Igreja do Mosteiro de São Salvador de Moreira',
      'Igreja Românica de Águas Santas (Monumento Nacional)',
      'Tecmaia (Parque de Ciência e Tecnologia da Maia)',
      'Fórum da Maia (centro cultural)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas na Maia para instalações industriais e logísticas (Zona Industrial da Maia, Tecmaia), modernização de apartamentos dos anos 1970–1990 (Águas Santas, Castêlo da Maia) e instalações em zonas aeroportuárias com normas técnicas específicas. Cumprimento das normas para ambientes industriais e logísticos.',
      },
      'canalizador': {
        intro: 'Canalizadores na Maia disponíveis para urgências em apartamentos do centro, instalações da Zona Industrial da Maia e moradias. Conhecimento das particularidades das redes de saneamento antigas do centro urbano.',
      },
      'pintor': {
        intro: 'Pintores na Maia especializados em pintura industrial de armazéns logísticos da Zona Industrial da Maia, pintura antirruído em moradias da zona aeroportuária (Moreira, Vila Nova da Telha) e modernização de apartamentos residenciais do centro urbano.',
      },
    },
  },

  // ============================================================
  // DISTRITO DE AVEIRO : Pilot 3 cidades (2026-05-07)
  // Fontes auditáveis em lib/data/aveiro-sources.ts
  // ============================================================

  {
    slug: 'aveiro',
    name: 'Aveiro',
    distrito: 'Aveiro',
    population: 80954,
    lat: 40.6443,
    lng: -8.6455,
    freguesias: ['Aradas', 'Cacia', 'Eixo e Eirol', 'Esgueira', 'Glória e Vera Cruz', 'Oliveirinha', 'Requeixo, Nossa Senhora de Fátima e Nariz', 'Santa Joana', 'São Bernardo', 'São Jacinto'],
    nearby: ['agueda', 'ovar', 'vila-nova-de-gaia'],
    specialty: 'Capital do distrito e cidade lagunar atravessada pelos canais da Ria de Aveiro onde ainda navegam os moliceiros tradicionais. Conhecida pelos ovos moles, pela produção artesanal de sal e por uma Universidade que dinamiza toda a cidade.',
    climateChallenges: [
      'Humidade elevada e constante junto aos canais da ria, que acelera o aparecimento de bolores e o desgaste de tintas interiores',
      'Corrosão acentuada de metais expostos ao ar salino, sobretudo em portões, gradeamentos e canalizações exteriores',
      'Risco de subida do nível das águas em zonas baixas (Beira-Mar, Cojo), exigindo impermeabilização cuidada de caves e r/c',
      'Edifícios históricos com azulejaria de fachada que exigem restauro especializado, e não apenas pintura corrente',
    ],
    notableFreguesias: [
      { name: 'Glória e Vera Cruz', context: 'Centro histórico e zona dos canais, com edifícios antigos e de Arte Nova que exigem restauro especializado.' },
      { name: 'Esgueira', context: 'Segunda maior freguesia em população, mistura moradia e habitação coletiva, com forte procura de canalizadores e eletricistas residenciais.' },
      { name: 'São Jacinto', context: 'Península arenosa entre a ria e o oceano, com acesso por ferry ou, por estrada, pela Torreira, o que cria desafios logísticos para obras e materiais.' },
    ],
    localEconomy: 'Universidade de Aveiro, porto comercial e de pesca, indústria cerâmica e turismo dos canais.',
    landmarks: [
      'Sé Catedral de Aveiro',
      'Mosteiro de Jesus (Museu de Santa Joana)',
      'Estação ferroviária com painéis de azulejos artísticos',
      'Teatro Aveirense',
      'Canal Central e moliceiros',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Aveiro com experiência em instalações de habitações junto aos canais e de edifícios históricos no centro. Diagnóstico e reparação de quadros elétricos com proteção reforçada contra humidade e maresia.',
      },
      'canalizador': {
        intro: 'Canalizadores em Aveiro disponíveis para urgências em casas particulares, alojamentos locais junto aos canais e estabelecimentos do centro histórico. Conhecimento das particularidades das tubagens em zonas com lençol freático elevado.',
      },
      'pintor': {
        intro: 'Pintores em Aveiro especializados em fachadas com humidade salina, restauro de azulejaria de revestimento e pintura interior antibolor. Aplicação de tintas técnicas adequadas ao clima costeiro.',
      },
    },
  },
  {
    slug: 'agueda',
    name: 'Águeda',
    distrito: 'Aveiro',
    population: 46119,
    lat: 40.5747,
    lng: -8.4404,
    // 15 freguesias depuis les autárquicas d'octobre 2025 (Lei n.º 25-A/2025 : Águeda e Borralha, Barrô e Aguada de Baixo
    // et Belazaima do Chão, Castanheira do Vouga e Agadão séparées) ; liste de la Câmara (cm-agueda.pt, 14/10/2026).
    freguesias: ['Águeda', 'Borralha', 'Aguada de Cima', 'Fermentelos', 'Macinhata do Vouga', 'Recardães e Espinhel', 'Valongo do Vouga', 'Trofa, Segadães e Lamas do Vouga', 'Travassô e Óis da Ribeira', 'Aguada de Baixo', 'Barrô', 'Belazaima do Chão', 'Castanheira do Vouga', 'Agadão', 'Préstimo e Macieira de Alcoba'],
    nearby: ['aveiro', 'ovar', 'vila-nova-de-gaia'],
    specialty: 'Cidade industrial reconhecida como capital portuguesa das duas rodas, conhecida pelos festivais que enchem as ruas de cor (AgitÁgueda) e pelo icónico Umbrella Sky Project que cobre as ruas com guarda-chuvas em tons vivos. Localizada no Vale do Vouga.',
    // Base géographique d'Águeda (docs/seo/agueda-localidades/README.md) : défis et freguesias réécrits avec des faits
    // sourcés, les mêmes que les pages de service du concelho (lib/data/pt-servicos-concelho.ts, FONTES) : part de floresta
    // par freguesia et point culminant du PMDFCI 2021-2030 (caderno I, quadro 11 et p. 11), faixas de gestão de combustível
    // (DL 124/2006, art. 15.º, régime de transition du SGIFR, comme la page limpeza de terrenos), Pateira (page de la Câmara,
    // sítio Ramsar), incêndios de setembro de 2024 (ficha do projeto de recuperação da Câmara), zones industrielles (base).
    // Lieux nommés : liste contrôlée par tests/seo/agueda-localidades.test.ts (le lieu existe dans la base, vérifié, dans la
    // freguesia de la carte). Faixas « em 2026 » : régime de transition, PMDFCI en vigueur jusqu'au 31/12/2026 (DL 86/2026) ;
    // à revoir avec les pages de service au 1er janvier 2027. Landmark Pateira : « sítio Ramsar » (même source), le
    // superlatif de la Câmara restant attribué dans la carte Fermentelos. Les sept anciens textes (pavilhões industriais à moderniser, humidade das caves, amplitude térmica et
    // isolamento, festivais, canalização « adaptada », restauro e iluminação pública, eletricistas de Recardães) n'avaient
    // pas de source.
    climateChallenges: [
      'Perto de três quartos do concelho em floresta, sobretudo eucalipto, segundo o plano municipal de defesa da floresta: em 2026, à volta das casas em espaço rural rodeadas de floresta ou mato, a faixa a limpar tem pelo menos 50 metros, e 100 metros à volta dos aglomerados definidos no plano municipal',
      'Campos baixos e húmidos junto à Pateira de Fermentelos e às margens dos rios, onde as máquinas só entram com o solo seco',
      'Serra a nascente, com vales encaixados dos rios Águeda, Alfusqueiro e Agadão, onde nas encostas o trabalho é sobretudo manual',
      'Áreas ardidas nos incêndios de setembro de 2024 em Macinhata do Vouga e Valongo do Vouga, com um projeto municipal de recuperação',
    ],
    notableFreguesias: [
      { name: 'Águeda', context: 'Sede do concelho, com as zonas industriais da Giesteira e da EN 1 Norte.' },
      { name: 'Fermentelos', context: 'Junto à Pateira de Fermentelos, que a Câmara apresenta como a maior lagoa natural da Península Ibérica (sítio Ramsar). Segundo o plano municipal de defesa da floresta, 27 % do território é floresta.' },
      { name: 'Préstimo e Macieira de Alcoba', context: 'A serra, a nascente: segundo o plano municipal de defesa da floresta, 87 % do território é floresta, e o ponto mais alto do concelho, com 721 metros, fica na Urgueira, em Macieira de Alcoba.' },
    ],
    localEconomy: 'Indústria de bicicletas e ciclomotores, iluminação técnica, ferragens e parque empresarial do Casarão.',
    landmarks: [
      'Pateira de Fermentelos (sítio Ramsar)',
      'Talabriga (oppidum lusitano-romano)',
      'Panteão dos Lemos',
      'Umbrella Sky Project (rua Luís de Camões)',
    ],
    contentUpdatedAt: '2026-12-07', // = DATA_CIDADE_AGUEDA_LOCALIDADES (lib/seo/pt-datas.ts), vérifié par tests/seo/agueda-localidades.test.ts
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Águeda com experiência em instalações industriais, oficinas e habitação. Disponíveis para diagnóstico em pavilhões da zona industrial e modernização de quadros antigos no centro.',
      },
      'canalizador': {
        intro: 'Canalizadores em Águeda disponíveis para residências, alojamentos rurais e estabelecimentos comerciais. Conhecimento das particularidades das ligações de saneamento em zonas afastadas da rede pública.',
      },
      'pintor': {
        intro: 'Pintores em Águeda especializados em pintura interior anti-humidade, fachadas com tinta microporosa e restauro de edifícios do centro histórico. Tintas adequadas à variação climática do Vale do Vouga.',
      },
      // Contenu local (21/10/2026) : faits confirmés par le propriétaire (équipe VITFIX, abattage par sections avec des
      // cordistes IRATA sans grue, évacuation des résidus, giratória) ; règles avec leurs sources (fontes), relues par un
      // agent indépendant le même jour. `respostas` remplace, pour Águeda seulement, deux réponses de la FAQ du métier
      // (plateforme et fresadora non confirmées ici).
      'poda-arvores': {
        // Décision du propriétaire du 22/10/2026 (cette page seulement) : présentée comme le travail de son équipe, avec son numéro.
        equipaPropria: true,
        // 28/10/2026 : lien vers la page de district limpeza de telhados (arbres près des maisons, feuilles dans les caleiras ;
        // l'équipe travaille dans tout le distrito de Aveiro), dans « Serviços relacionados » de cette seule page.
        servicosDistrito: ['limpeza-de-telhados'],
        dataServicosDistrito: DATA_LIGACOES_AGUEDA_TELHADOS,
        // Prestations confirmées (21-22/10/2026) ; « plataforma », « tratamento fitossanitário » et « relatório técnico para câmara »,
        // non confirmés, ne sont pas repris ici (règle 0.2).
        features: [
          'Poda de formação e manutenção',
          'Abate controlado de árvores',
          'Abate por partes com acesso por corda (IRATA), sem grua',
          'Desramação e desbaste para as faixas de gestão de combustível',
          'Árvores caídas ou partidas depois de uma tempestade',
          'Remoção de cepos e raízes com giratória',
          'Retirada de ramos e troncos, sem queimas',
        ],
        intro: 'Poda e abate de árvores em todo o concelho de Águeda pela equipa VITFIX: eucaliptos e pinheiros junto às casas, árvores a desramar ou a desbastar para as faixas de gestão de combustível, árvores caídas ou partidas depois de uma tempestade. Ramos e troncos são retirados do terreno.',
        secoes: [
          {
            titulo: 'Abate por partes, sem grua',
            paragrafos: [
              'Quando a árvore está junto a uma casa, a um muro, a um telhado ou a um caminho, e não há espaço para a deixar cair inteira, abatemo-la por partes: técnicos de acesso por corda certificados IRATA sobem à árvore, cortam a copa e o tronco em secções e descem cada peça presa por corda.',
              'O método dispensa a grua, que muitas vezes não chega aos quintais murados e às encostas do concelho. Para as árvores com espaço livre à volta, o abate faz-se a partir do chão, com motosserra.',
            ],
          },
          {
            titulo: 'Faixas de gestão de combustível à volta da casa',
            paragrafos: [
              'À volta das casas em espaço rural, o regulamento do ICNF de 2026 (Despacho n.º 675/2026) exige que as copas das árvores fiquem a pelo menos 5 metros das paredes, sem se projetarem sobre o telhado, e que os troncos sejam desramados até metade da altura nas árvores até 8 metros e até pelo menos 4 metros do chão nas mais altas.',
              'Com o eucalipto a dominar a floresta do concelho, cumprir esta faixa passa muitas vezes por abater, desbastar ou desramar eucaliptos e pinheiros junto à casa; o mato da mesma faixa limpa-se com trator ou roçadoras.',
            ],
          },
          {
            titulo: 'Antes de cortar: o que a lei pede',
            paragrafos: [
              'Sobreiros e azinheiras: cortar ou arrancar precisa de autorização do ICNF (Decreto-Lei n.º 169/2001).',
              'Pinheiros e outras coníferas hospedeiras do nemátodo da madeira do pinheiro (abetos, cedros, larícios, píceas, pseudotsugas e tsugas): todo o continente é zona de restrição, por isso abatê-los, desramá-los ou transportá-los, verdes ou secos, exige antes o manifesto de abate (MADC) na plataforma do ICNF.',
              'Eucaliptos: o corte não precisa de autorização do ICNF, mas a madeira para venda exige o manifesto de corte e, desde a Lei n.º 18/2026, autorização prévia do ICNF nas áreas classificadas, como as zonas da Rede Natura 2000 junto à Pateira de Fermentelos e ao rio Vouga, e nos perímetros florestais. Replantar eucalipto só é permitido onde já havia eucaliptal.',
              'Árvores perto de linhas elétricas: a faixa por baixo das linhas cabe ao operador da rede (E-REDES; REN na muito alta tensão). Se uma árvore se aproxima de uma linha, comunique-o à E-REDES (Balcão Digital ou linha de avarias 800 506 506) antes de cortar; a E-REDES recomenda manter sempre uma distância de segurança superior a 5 metros das linhas.',
              'Árvores do domínio municipal e espécies classificadas, protegidas ou de interesse municipal: em Águeda, intervir nelas exige autorização prévia da Câmara Municipal (Código Regulamentar, parte B2), e um pedido de abate nunca se considera aprovado por falta de resposta.',
              'Construção: derrubar árvores de alto porte ou em maciço para construir, ou para dar ao terreno um uso que não seja só agrícola, pecuário, florestal ou mineiro, é um trabalho de remodelação de terrenos e precisa de licença da câmara, ou de comunicação prévia num loteamento ou plano de pormenor que já o preveja. Fora destes casos, numa árvore comum de um terreno privado não há autorização municipal a pedir.',
            ],
          },
          {
            titulo: 'Depois do abate',
            paragrafos: [
              'Ramos e troncos são carregados e levados do terreno, em camião ou no reboque do trator: não fazemos queimas. Quando o terreno vai ser limpo ou preparado para outra utilização, os cepos e as raízes podem ser arrancados com a giratória.',
            ],
          },
        ],
        fontes: [
          { nome: 'Despacho n.º 675/2026 (regulamento do ICNF, critérios de gestão de combustível)', url: 'https://diariodarepublica.pt/dr/detalhe/despacho/675-2026-1016754080' },
          { nome: 'ICNF: pedido de autorização para corte ou arranque de sobreiros e azinheiras', url: 'https://www.icnf.pt/api/file/doc/2cfec17106bb518c' },
          { nome: 'ICNF: perguntas frequentes sobre o manifesto de abate de coníferas (Decreto-Lei n.º 123/2015)', url: 'https://fogos.icnf.pt/manifesto/docsreferencia/FAQs_Dec-LEI_123_2015_dez2024_.pdf' },
          { nome: 'Lei n.º 18/2026 (autorização prévia de corte em áreas classificadas)', url: 'https://files.diariodarepublica.pt/1s/2026/05/08600/0000500012.pdf' },
          { nome: 'E-REDES: prevenir riscos elétricos no corte de árvores', url: 'https://www.e-redes.pt/pt-pt/prevenir-riscos-eletricos-corte-de-arvores' },
          { nome: 'Câmara Municipal de Águeda: Código Regulamentar (versão consolidada)', url: 'https://www.cm-agueda.pt/cmagueda/uploads/document/file/6576/codigo_regulamentar___versao_consolidada_12_a_alteracao.pdf' },
          { nome: 'Regime Jurídico da Urbanização e Edificação (texto consolidado, PGDL)', url: 'https://www.pgdlisboa.pt/leis/lei_mostra_articulado.php?nid=625&tabela=leis' },
        ],
        respostas: {
          'Preciso de autorização para cortar uma árvore?': 'Depende da espécie, do local e do que vai ser feito ao terreno: as regras que se aplicam em Águeda estão acima, em «Antes de cortar: o que a lei pede».',
          'Fazem poda em altura?': 'Sim. Em altura e junto às casas, o trabalho é feito por técnicos de acesso por corda certificados IRATA, sem grua.',
          'Removem o cepo da árvore?': 'Sim: os cepos e as raízes podem ser arrancados com a giratória, e o terreno fica pronto para outra utilização.',
        },
      },
    },
  },
  {
    slug: 'ovar',
    name: 'Ovar',
    distrito: 'Aveiro',
    population: 54953,
    lat: 40.8593,
    lng: -8.6262,
    freguesias: ['Ovar', 'São João', 'Arada', 'São Vicente de Pereira Jusã', 'Esmoriz', 'Válega', 'Cortegaça', 'Maceda'],
    nearby: ['aveiro', 'vila-nova-de-gaia', 'porto'],
    specialty: 'Cidade-Museu do Azulejo, com fachadas revestidas a azulejaria dos séculos XIX e XX. Famosa pelo Carnaval, organizado desde 1952, e pelo pão de ló tradicional, com cerca de 17 km de costa atlântica, de Esmoriz ao Torrão do Lameiro.',
    climateChallenges: [
      'Salinidade atlântica que corrói rapidamente metais, gradeamentos e tubagens exteriores ao longo dos cerca de 17 km de costa',
      'Ventos costeiros fortes que provocam infiltrações em telhados e janelas mal vedadas',
      'Restauro de azulejaria de fachada que exige técnicas específicas, em vez de pintura simples',
      'Elevada humidade marítima que ataca interiores em moradias de praia e segundas habitações sazonais',
    ],
    notableFreguesias: [
      { name: 'Ovar', context: 'Sede do concelho, com o centro histórico, igreja matriz e maior densidade de azulejaria de fachada.' },
      { name: 'Esmoriz', context: 'Zona costeira a norte, com alojamentos de férias e residências de forte exposição salina que exigem manutenção exterior frequente.' },
      { name: 'Válega', context: 'Conhecida pela Igreja Matriz, com fachada revestida a azulejos policromados da Fábrica Aleluia.' },
    ],
    localEconomy: 'Indústria transformadora, comércio, turismo de praia e indústria do calçado.',
    landmarks: [
      'Igreja Matriz de São Cristóvão',
      'Sete Capelas dos Passos (Imóvel de Interesse Público)',
      'Praia do Furadouro',
      'Igreja Matriz de Válega (fachada em azulejo)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Ovar adaptados ao ambiente costeiro, com experiência em moradias de praia, alojamentos sazonais e edifícios históricos. Quadros e caixas com proteção reforçada contra a maresia.',
      },
      'canalizador': {
        intro: 'Canalizadores em Ovar disponíveis para urgências em casas de praia, residências e estabelecimentos comerciais. Tubagens e materiais resistentes à corrosão salina prolongada.',
      },
      'pintor': {
        intro: 'Pintores em Ovar com formação em restauro de azulejaria, aplicação de tintas contra a salinidade e pintura exterior de moradias costeiras. Trabalho compatível com a estética da Cidade-Museu do Azulejo.',
      },
    },
  },
  {
    slug: 'matosinhos',
    name: 'Matosinhos',
    distrito: 'Porto',
    population: 172557,
    lat: 41.1833,
    lng: -8.7000,
    freguesias: ['Matosinhos', 'Leça da Palmeira', 'Custóias', 'Leça do Balio', 'Guifões', 'Perafita', 'Lavra', 'Santa Cruz do Bispo', 'São Mamede de Infesta', 'Senhora da Hora'],
    nearby: ['porto', 'maia', 'vila-nova-de-gaia'],
    specialty: 'Concelho costeiro do norte da Área Metropolitana do Porto, onde fica o Porto de Leixões, segundo maior porto artificial do país. Reconhecido pela tradição piscatória, pela sardinhada à beira-mar e pela arquitetura moderna de Siza Vieira na Casa de Chá da Boa Nova.',
    climateChallenges: [
      'Salinidade atlântica intensa que ataca metais expostos, gradeamentos, portões e fixações em janelas',
      'Ventos marítimos fortes que aceleram a degradação de tintas exteriores e fachadas',
      'Humidade salina que provoca infiltrações em coberturas e paredes orientadas a oeste',
      'Edifícios industriais e armazéns portuários antigos que requerem manutenção especializada para resistir ao ambiente corrosivo',
    ],
    notableFreguesias: [
      { name: 'Matosinhos e Leça da Palmeira', context: 'Centro urbano denso com edifícios residenciais junto à praia e à frente portuária, forte procura de canalizadores e pintores especializados em ambiente costeiro.' },
      { name: 'Perafita, Lavra e Santa Cruz do Bispo', context: 'Zona mista residencial e industrial perto do Porto de Leixões, com armazéns, pavilhões industriais e moradias unifamiliares.' },
      { name: 'São Mamede de Infesta e Senhora da Hora', context: 'Coração comercial do interior do concelho com habitação coletiva densa, alvo regular de obras de remodelação e instalações elétricas.' },
    ],
    localEconomy: 'Porto de Leixões, indústria alimentar, pesca tradicional, turismo costeiro e feiras na Exponor.',
    landmarks: [
      'Casa de Chá da Boa Nova (Siza Vieira)',
      'Igreja do Senhor Bom Jesus de Matosinhos (Nicolau Nasoni)',
      'Mosteiro de Leça do Balio',
      'Escultura She Changes de Janet Echelman',
      'Tanques Romanos de Angeiras',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Matosinhos com experiência em instalações expostas ao ambiente atlântico salino. Utilização de material com proteção IP65 ou superior em zonas costeiras como Leça da Palmeira e Perafita.',
      },
      'canalizador': {
        intro: 'Canalizadores em Matosinhos disponíveis para urgências em moradias costeiras, alojamentos turísticos e estabelecimentos da frente portuária. Conhecimento das particularidades das tubagens em zonas próximas do mar.',
      },
      'pintor': {
        intro: 'Pintores em Matosinhos especializados em fachadas expostas ao Atlântico, com aplicação de tintas resistentes à salinidade e tratamentos antibolor para paredes orientadas a oeste.',
      },
    },
  },
  {
    slug: 'gondomar',
    name: 'Gondomar',
    distrito: 'Porto',
    population: 164257,
    lat: 41.1500,
    lng: -8.5333,
    freguesias: ['Gondomar (São Cosme), Valbom e Jovim', 'Rio Tinto', 'Fânzeres e São Pedro da Cova', 'Foz do Sousa e Covelo', 'Baguim do Monte', 'Lomba', 'Melres e Medas'],
    nearby: ['valongo', 'vila-nova-de-gaia', 'porto'],
    specialty: 'Capital portuguesa da ourivesaria e da filigrana tradicional, atravessada pelos rios Douro, Tinto, Torto, Sousa e Ferreira. Concelho da Área Metropolitana do Porto com forte identidade artesanal.',
    climateChallenges: [
      'Rios que sobem em invernos chuvosos, exigindo impermeabilização cuidada de caves nas zonas ribeirinhas',
      'Edifícios industriais antigos das oficinas de ourives que requerem reabilitação técnica',
      'Habitação coletiva densa em Rio Tinto e Baguim do Monte com necessidades constantes de manutenção elétrica',
      'Pavimentos em granito gasto nas zonas históricas que dificultam o acesso para grandes obras',
    ],
    notableFreguesias: [
      { name: 'Gondomar (São Cosme), Valbom e Jovim', context: 'Centro do concelho e capital simbólica da ourivesaria portuguesa, com oficinas tradicionais que requerem instalações elétricas adaptadas.' },
      { name: 'Rio Tinto', context: 'Zona urbana mais populosa, com habitação coletiva intensa e forte procura de canalizadores e pintores residenciais.' },
      { name: 'Foz do Sousa e Covelo', context: 'Margens do Douro com moradias e quintas, exposição às cheias fluviais a gerir com impermeabilização robusta.' },
    ],
    localEconomy: 'Ourivesaria e joalharia tradicional (capital nacional), indústria transformadora e serviços metropolitanos.',
    landmarks: [
      'Monte Crasto e miradouro sobre Gondomar e o Porto',
      'Centro histórico de São Cosme e oficinas de ourives',
      'Praia fluvial da Lomba',
      'Praia fluvial de Zebreiros',
      'Igreja Matriz de Rio Tinto',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Gondomar com experiência em oficinas de ourivesaria, edifícios residenciais coletivos e moradias junto ao Douro. Diagnóstico técnico em instalações antigas, frequentes em São Cosme e Valbom.',
      },
      'canalizador': {
        intro: 'Canalizadores em Gondomar disponíveis para urgências em apartamentos urbanos de Rio Tinto, moradias junto ao Douro e oficinas de ourives. Atenção especial às tubagens em zonas com lençol freático elevado nas margens fluviais.',
      },
      'pintor': {
        intro: 'Pintores em Gondomar especializados em interiores residenciais, fachadas de edifícios coletivos e restauro pontual de oficinas tradicionais no centro histórico.',
      },
    },
  },
  {
    slug: 'valongo',
    name: 'Valongo',
    distrito: 'Porto',
    population: 94672,
    lat: 41.1875,
    lng: -8.4878,
    freguesias: ['Valongo', 'Ermesinde', 'Alfena', 'Campo', 'Sobrado'],
    nearby: ['gondomar', 'maia', 'porto'],
    specialty: 'Concelho oriental da Área Metropolitana do Porto, conhecido pela extração tradicional de lousa (ardósia) e pela Serra de Santa Justa, parte do Parque das Serras do Porto. Distinguido com o prémio European Green Leaf 2022. Famoso pela regueifa e pelos biscoitos de Valongo.',
    climateChallenges: [
      'Solos rochosos com lousa xistosa que dificultam a abertura de caboucos para obras novas',
      'Edifícios antigos do centro de Valongo e Ermesinde com humidade ascendente nas paredes em pedra',
      'Pavilhões industriais antigos em Alfena com necessidade de impermeabilização de coberturas',
      'Zona de serra com humidade matinal persistente que afeta acabamentos exteriores',
    ],
    notableFreguesias: [
      { name: 'Ermesinde', context: 'Maior freguesia em população do concelho, com habitação coletiva muito densa e forte procura de canalizadores em prédios antigos.' },
      { name: 'Valongo', context: 'Centro histórico com edifícios em pedra de lousa que requerem técnicas específicas de restauro e tratamento anti-humidade.' },
      { name: 'Alfena', context: 'Zona industrial e residencial em expansão, com pavilhões e moradias unifamiliares recentes.' },
    ],
    localEconomy: 'Extração e transformação de lousa, indústria têxtil e metalomecânica, padaria tradicional (regueifa, biscoitos), agroalimentar.',
    landmarks: [
      'Serra de Santa Justa',
      'Ponte de São Lázaro em Alfena',
      'Parque das Serras do Porto',
      'Centro histórico de Valongo',
      'Aldeia de Couce',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Valongo com experiência em edifícios antigos com paredes em pedra, em pavilhões industriais de Alfena e em habitação coletiva densa em Ermesinde.',
      },
      'canalizador': {
        intro: 'Canalizadores em Valongo disponíveis para urgências em apartamentos de Ermesinde, em moradias antigas em pedra do centro e em estabelecimentos comerciais. Conhecimento das particularidades das tubagens em zona com solos rochosos.',
      },
      'pintor': {
        intro: 'Pintores em Valongo especializados em interiores de edifícios em pedra, fachadas com humidade ascendente e pavilhões industriais. Tratamento antibolor adaptado ao clima da serra de Santa Justa.',
      },
    },
  },
  {
    slug: 'vila-do-conde',
    name: 'Vila do Conde',
    distrito: 'Porto',
    population: 80825,
    lat: 41.3528,
    lng: -8.7444,
    freguesias: ['Vila do Conde', 'Árvore', 'Azurara', 'Bagunte, Ferreiró, Outeiro Maior e Parada', 'Canidelo', 'Fajozes', 'Fornelo', 'Vairão', 'Gião', 'Guilhabreu', 'Junqueira', 'Labruge', 'Macieira da Maia', 'Malta', 'Mindelo', 'Modivas', 'Retorta', 'Tougues', 'Rio Mau', 'Arcos', 'Touguinha e Touguinhó', 'Vila Chã', 'Vilar e Mosteiró', 'Aveleda', 'Vilar de Pinheiro'],
    nearby: ['povoa-de-varzim', 'trofa', 'maia'],
    specialty: 'Cidade costeira histórica a norte do Porto, com porto pesqueiro ativo e foral concedido em 1516 por D. Manuel I. Conhecida pela tradição da renda de bilros e pela festa de São João em junho.',
    climateChallenges: [
      'Salinidade atlântica que ataca portões metálicos, varandas e tubagens exteriores em zonas da frente marítima',
      'Ventos costeiros fortes que aceleram a degradação de tintas e revestimentos exteriores',
      'Humidade salina que provoca infiltrações em coberturas mal estanques',
      'Edifícios históricos do centro com fachadas que exigem restauro especializado e não pintura corrente',
    ],
    notableFreguesias: [
      { name: 'Vila do Conde', context: 'Centro histórico com Mosteiro de Santa Clara e edifícios manuelinos, alvo regular de restauro patrimonial.' },
      { name: 'Mindelo', context: 'Zona residencial costeira com forte procura de manutenção exterior contra a salinidade.' },
      { name: 'Vila Chã', context: 'Aldeia piscatória tradicional com pequenos edifícios em pedra e madeira que requerem cuidados específicos.' },
    ],
    localEconomy: 'Pesca tradicional, indústria têxtil, fábrica de canoas, turismo costeiro e comércio local.',
    landmarks: [
      'Mosteiro de Santa Clara',
      'Aqueduto de Santa Clara',
      'Igreja Matriz de São João Baptista',
      'Paisagem Protegida do Litoral de Vila do Conde',
      'Renda de Bilros (artesanato tradicional)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Vila do Conde com experiência em edifícios históricos do centro, moradias costeiras de Mindelo e Vila Chã, e instalações de unidades de turismo. Material com proteção IP65 em zonas da frente marítima.',
      },
      'canalizador': {
        intro: 'Canalizadores em Vila do Conde disponíveis para urgências em moradias costeiras, alojamentos turísticos e estabelecimentos de restauração junto ao porto pesqueiro. Conhecimento das tubagens em ambiente salino.',
      },
      'pintor': {
        intro: 'Pintores em Vila do Conde especializados em fachadas costeiras, restauro de edifícios manuelinos e pintura de moradias com exposição salina. Tintas antimaresia e tratamento prévio das paredes orientadas a oeste.',
      },
    },
  },
  {
    slug: 'santo-tirso',
    name: 'Santo Tirso',
    distrito: 'Porto',
    population: 67709,
    lat: 41.3447,
    lng: -8.4742,
    freguesias: ['Santo Tirso, Couto (Santa Cristina e São Miguel) e Burgães', 'Vila das Aves', 'Roriz', 'Vila Nova do Campo', 'Negrelos (São Tomé)', 'Areias, Sequeiró, Lama e Palmeira', 'Carreira e Refojos de Riba de Ave', 'Rebordões', 'Vilarinho', 'Monte Córdova', 'Reguenga', 'Agrela', 'Água Longa', 'Lamelas e Guimarei'],
    nearby: ['trofa', 'pacos-de-ferreira', 'maia'],
    specialty: 'Berço da industrialização têxtil do Vale do Ave, com a primeira fábrica da região (Fábrica do Rio Vizela, 1845). Concelho histórico com Mosteiro Beneditino do século X e Museu Internacional de Escultura Contemporânea desenhado por Siza Vieira e Souto de Moura.',
    climateChallenges: [
      'Pavilhões têxteis e de calçado antigos que requerem instalações elétricas modernizadas e impermeabilização',
      'Humidade do vale do Ave que afeta paredes em pedra de edifícios antigos',
      'Cheias pontuais nas margens do rio Ave em invernos rigorosos',
      'Edifícios industriais reconvertidos em habitação que exigem reforço estrutural e acústico',
    ],
    notableFreguesias: [
      { name: 'Vila das Aves', context: 'Vila de tradição têxtil, com antigas fábricas (Rio Vizela, Fiatece) recuperadas para novas empresas.' },
      { name: 'Santo Tirso, Couto e Burgães', context: 'Centro do concelho com Mosteiro Beneditino e MIEC, mistura património histórico e habitação moderna.' },
      { name: 'Roriz', context: 'Igreja românica reconhecida nacionalmente, freguesia com forte tradição rural e património a preservar.' },
    ],
    localEconomy: 'Indústria têxtil e do vestuário, plásticos e borracha, berço da industrialização do Vale do Ave.',
    landmarks: [
      'Mosteiro de Santo Tirso (século X)',
      'Museu Internacional de Escultura Contemporânea (Siza Vieira + Souto de Moura)',
      'Igreja de Roriz (românica)',
      'Fábrica do Rio Vizela (primeira têxtil do Vale do Ave, 1845)',
      'Confeitaria Moura (fundada em 1892, famosa pelos jesuítas)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Santo Tirso especializados em instalações de pavilhões têxteis modernizados, fábricas em reconversão e edifícios habitacionais antigos. Diagnóstico técnico em instalações industriais de elevada potência.',
      },
      'canalizador': {
        intro: 'Canalizadores em Santo Tirso disponíveis para urgências em pavilhões industriais, habitação coletiva em reabilitação e moradias rurais nas freguesias periféricas.',
      },
      'pintor': {
        intro: 'Pintores em Santo Tirso especializados em pavilhões industriais, restauro de edifícios fabris reconvertidos e pintura de habitação coletiva. Aplicação de tintas técnicas de longa duração para ambiente industrial.',
      },
    },
  },
  {
    slug: 'povoa-de-varzim',
    name: 'Póvoa de Varzim',
    distrito: 'Porto',
    population: 64255,
    lat: 41.3800,
    lng: -8.7608,
    freguesias: ['Póvoa de Varzim', 'Beiriz', 'Argivai', 'Aguçadoura', 'Navais', 'Aver-o-Mar', 'Amorim', 'Terroso', 'Balazar', 'Estela', 'Laúndos', 'Rates'],
    nearby: ['vila-do-conde', 'trofa', 'maia'],
    specialty: 'Estância balnear do norte de Portugal desde o século XIX, com Casino histórico desde 1934 e uma das maiores praças de pescado do país nos séculos XVIII e XIX. Concelho costeiro com forte identidade piscatória e turística.',
    climateChallenges: [
      'Salinidade atlântica intensa em zonas da frente marítima como Aver-o-Mar e Aguçadoura',
      'Ventos marítimos fortes que afetam fachadas, telhados e estruturas exteriores',
      'Humidade salina que provoca corrosão de portões, gradeamentos e portas exteriores',
      'Alojamento local e segundas habitações que ficam vazias parte do ano e requerem manutenção sazonal',
    ],
    notableFreguesias: [
      { name: 'Póvoa de Varzim', context: 'Centro urbano e turístico com Casino, Praça do Almada e habitação coletiva densa, alvo regular de remodelação interior.' },
      { name: 'Aver-o-Mar', context: 'Zona residencial costeira com tradição piscatória, manutenção exterior antimaresia constante.' },
      { name: 'Estela', context: 'Freguesia turística com campo de golfe e moradias de segunda habitação que exigem inspeção sazonal.' },
    ],
    localEconomy: 'Turismo balnear, jogo (Casino da Póvoa), pesca (porto histórico), comércio e hotelaria.',
    landmarks: [
      'Praça do Almada (centro cívico, com os Paços do Concelho inaugurados em 1807)',
      'Casino da Póvoa (desde 1934)',
      'Igreja Matriz da Póvoa (barroca do século XVIII)',
      'Pelourinho (Monumento Nacional)',
      'Igreja de São Pedro de Rates (românica)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas na Póvoa de Varzim especializados em alojamentos locais, hotéis costeiros e moradias de segunda habitação. Material com proteção IP65 nas zonas da frente marítima e diagnóstico de instalações sazonais.',
      },
      'canalizador': {
        intro: 'Canalizadores na Póvoa de Varzim disponíveis para urgências em alojamentos turísticos, hotéis e moradias costeiras. Conhecimento das tubagens em ambiente salino e gestão de fugas em propriedades sazonais.',
      },
      'pintor': {
        intro: 'Pintores na Póvoa de Varzim especializados em fachadas costeiras, restauro de edifícios históricos do centro e pintura de moradias sazonais. Aplicação de tintas antimaresia adaptadas ao clima atlântico.',
      },
    },
  },
  {
    slug: 'trofa',
    name: 'Trofa',
    distrito: 'Porto',
    population: 38548,
    lat: 41.3363,
    lng: -8.5585,
    freguesias: ['Bougado (São Martinho e Santiago)', 'Coronado (São Romão e São Mamede)', 'Alvarelhos', 'Covelas', 'Guidões', 'Muro'],
    nearby: ['santo-tirso', 'maia', 'pacos-de-ferreira'],
    specialty: 'Concelho jovem (criado em 1998) com posição estratégica entre Porto, Braga, Santo Tirso e Vila do Conde. Forte ligação ferroviária histórica e tradição industrial transformadora, com Castro de Alvarelhos como sítio arqueológico pré-romano de referência.',
    climateChallenges: [
      'Pavilhões industriais e logísticos em Coronado que requerem manutenção elétrica e impermeabilização regular',
      'Humidade interior persistente em moradias antigas das freguesias rurais como Covelas e Muro',
      'Edifícios antigos do centro urbano que exigem reabilitação especializada',
      'Solos de aluvião nas zonas baixas junto ao rio Ave que dificultam fundações e canalizações exteriores',
    ],
    notableFreguesias: [
      { name: 'Bougado (São Martinho e Santiago)', context: 'Centro urbano da Trofa com Igreja de Nicolau Nasoni e habitação coletiva, principal núcleo de procura de serviços.' },
      { name: 'Coronado (São Romão e São Mamede)', context: 'Zona industrial e logística com pavilhões e indústria transformadora, manutenção elétrica e canalização industrial frequente.' },
      { name: 'Alvarelhos', context: 'Freguesia rural com Castro pré-romano, casario antigo em pedra que exige restauro com técnicas tradicionais.' },
    ],
    localEconomy: 'Indústria transformadora, logística (eixo Porto-Braga), serviços e comércio local.',
    landmarks: [
      'Castro de Alvarelhos (sítio pré-romano)',
      'Igreja de Santiago de Bougado (Nicolau Nasoni)',
      'Estação Ferroviária da Trofa',
      'Parque Nossa Senhora das Dores',
      'Monte e Capela de São Gens (Cidai)',
    ],
    contentUpdatedAt: DATA_FACTOS_CIDADES,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas na Trofa com experiência em pavilhões industriais e logísticos de Coronado, moradias rurais nas freguesias periféricas e edifícios de habitação no centro de Bougado.',
      },
      'canalizador': {
        intro: 'Canalizadores na Trofa disponíveis para urgências em pavilhões industriais, moradias rurais e habitação coletiva no centro. Conhecimento das particularidades das tubagens nos solos de aluvião das zonas baixas.',
      },
      'pintor': {
        intro: 'Pintores na Trofa especializados em pavilhões industriais, fachadas de habitação coletiva e restauro pontual de edifícios em pedra das freguesias rurais.',
      },
    },
  },
  {
    // Ponte de Lima (06/12/2026, demande du propriétaire : « tout ce qu'on fait sur Porto ») : concelho seul, pas le distrito
    // de Viana do Castelo. Faits sourcés (base géographique et sources : data/seo/geo/ponte-de-lima.json) : population INE
    // Censos 2021 ; 41 freguesias de la CAOP 2025 (DGT, 31/12/2025), Gaifar, Sandiães et Vilar das Almas repostas par la
    // Lei n.º 25-A/2025, rangées par population 2021 (les trois repostas à la fin, par population 2011, l'INE 2021 ne les
    // séparant pas) ; coordonnées de la vila (OpenStreetMap, nœud 25278432) ; climat : normales IPMA 1991-2020, station
    // Ponte de Lima / Escola Agrícola (cn_91-20_PONTE_DE_LIMA_ESCOLA_AGRARIA.pdf ; « série híbrida » : on écrit « a normal
    // dá », jamais « a estação registou ») ; histoire et patrimoine : Câmara Municipal (cm-pontedelima.pt/visitar/ponte-de-lima,
    // 13/11/2026) ; TURIHAB (solaresdeportugal.pt) ; Lagoas de Bertiandos e São Pedro d'Arcos (lagoas.cm-pontedelima.pt,
    // Decreto Regulamentar n.º 19/2000, Regulamento n.º 274/2025) ; Serra d'Arga, environ 8 % dans le concelho (Lusa,
    // Agroportal, 17/11/2021). URL : fontes_factos du JSON. Faits vérifiés contre ces sources le 06/12/2026 : la Câmara
    // dit « a vila mais antiga », on écrit « uma das » ; la ponte « única passagem segura » lui est attribuée.
    // Pas d'économie locale : aucune source lue ne la décrit. Une seule ville voisine du site à moins de 30 km : Braga.
    slug: 'ponte-de-lima',
    name: 'Ponte de Lima',
    distrito: 'Viana do Castelo',
    population: 41164,
    lat: 41.7675,
    lng: -8.5831,
    freguesias: ['Arca e Ponte de Lima', 'Arcozelo', 'Correlhã', 'Refóios do Lima', 'Fornelos e Queijada', 'Feitosa', 'Ribeira', 'Ardegão, Freixo e Mato', 'Navió e Vitorino dos Piães', 'Facha', 'Fontão', 'Gandra', 'Anais', 'Rebordões (Souto)', 'Vitorino das Donas', 'Rebordões (Santa Maria)', 'Calheiros', 'Cabração e Moreira do Lima', 'Cabaços e Fojo Lobal', 'Bárrio e Cepões', 'Poiares', 'Seara', 'Calvelo', 'Gemieira', 'São Pedro d\'Arcos', 'Santa Comba', 'Beiral do Lima', 'Friastelas', 'Serdedelo', 'Gondufe', 'Brandara', 'Estorãos', 'Santa Cruz do Lima', 'Labruja', 'Bertiandos', 'Sá', 'Labrujó, Rendufe e Vilar do Monte', 'Boalhosa', 'Sandiães', 'Vilar das Almas', 'Gaifar'],
    nearby: ['braga', 'viana-do-castelo'],
    specialty: 'Uma das vilas mais antigas de Portugal, com foral de 4 de março de 1125, no vale do rio Lima (Alto Minho). O burgo medieval era cercado de muralhas e nove torres, das quais restam duas; a ponte foi, segundo a Câmara Municipal, a única passagem segura do rio Lima até aos finais da Idade Média. Concelho de 320 km² e 41 freguesias, com casas senhoriais e solares: a TURIHAB, associação do turismo de habitação que criou a marca Solares de Portugal, foi fundada em 1983 e tem sede em Ponte de Lima.',
    climateChallenges: [
      'Chuva abundante: 1 592,5 mm por ano em média, em 117 dias, com outubro, novembro, dezembro e janeiro acima de 200 mm cada (normal IPMA 1991-2020 da estação de Ponte de Lima), o que põe à prova telhados, caleiras e fachadas',
      'Chuvadas fortes: 26,6 dias por ano com 20 mm de chuva ou mais na mesma estação, que testam a impermeabilização de terraços e a capacidade de caleiras e tubos de queda',
      'Geada no inverno: 15,5 dias por ano com mínima abaixo de 0 °C na mesma estação, sobretudo em janeiro e dezembro (a mais baixa da normal: −6,1 °C), num ciclo de gelo e degelo que degrada rebocos e juntas húmidas',
      'Verões quentes no vale: 38,8 dias por ano com máxima de 30 °C ou mais na mesma estação (a mais alta da normal: 40,6 °C, em agosto de 2016), o que pede isolamento térmico pensado para o frio e para o calor',
      'Paisagem Protegida Regional das Lagoas de Bertiandos e São Pedro d\'Arcos, na Rede Natura 2000 e sítio Ramsar n.º 1613, com regulamento de gestão próprio (Regulamento n.º 274/2025) a consultar antes de obras na sua área',
    ],
    notableFreguesias: [
      { name: 'Arca e Ponte de Lima', context: 'Freguesia da vila e a mais populosa do concelho (3 925 habitantes em 2021), com o burgo medieval, as torres que restam das muralhas e a ponte sobre o Lima.' },
      { name: 'Arcozelo', context: 'Segunda freguesia mais populosa (3 562 habitantes em 2021), com a vila de Arcozelo.' },
      { name: 'Bertiandos', context: 'Freguesia que dá nome, com São Pedro d\'Arcos, à paisagem protegida regional das lagoas, criada em 2000 (Decreto Regulamentar n.º 19/2000), integrada na Rede Natura 2000 e sítio Ramsar n.º 1613.' },
      { name: 'Gaifar', context: 'Freguesia reposta pela Lei n.º 25-A/2025, com Sandiães e Vilar das Almas: as três estiveram agrupadas de 2013 a 2025 numa só, a Associação de Freguesias do Vale do Neiva.' },
    ],
    landmarks: [
      'Ponte sobre o rio Lima, única passagem segura do rio até aos finais da Idade Média, segundo a Câmara Municipal',
      'Torres e troços das muralhas do burgo medieval (restam duas das nove torres)',
      'Lagoas de Bertiandos e São Pedro d\'Arcos (paisagem protegida regional, sítio Ramsar n.º 1613)',
      'Solares e casas senhoriais do turismo de habitação',
      'Serra d\'Arga, em parte no concelho',
    ],
    contentUpdatedAt: DATA_PONTE_DE_LIMA,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Ponte de Lima, da vila medieval às freguesias rurais do vale do Lima: quadros elétricos, circuitos, tomadas e iluminação em casas antigas, moradias e solares. A normal 1991-2020 do IPMA para Ponte de Lima (Escola Agrícola) dá 117 dias de chuva por ano: as caixas e tomadas exteriores estanques evitam as fugas de corrente que fazem disparar o diferencial.',
      },
      'canalizador': {
        intro: 'Canalizadores em Ponte de Lima para fugas de água, esquentadores, autoclismos e esgotos entupidos, na vila e nas freguesias do concelho. Com 15,5 dias de geada por ano e uma mínima de −6,1 °C na normal IPMA 1991-2020 da estação de Ponte de Lima, os tubos exteriores sem isolamento e os contadores expostos são os primeiros a sofrer no inverno.',
      },
      'pintor': {
        intro: 'Pintores em Ponte de Lima para fachadas, muros e interiores, das casas da vila às moradias das freguesias rurais. Com 1 592,5 mm de chuva por ano em média na estação do IPMA de Ponte de Lima (normal 1991-2020), as fachadas pedem primários e tintas adequados à humidade, e os interiores mal ventilados, tintas antibolor.',
      },
      'telhador': {
        intro: 'Telhadores em Ponte de Lima para telhas partidas, infiltrações, caleiras e rufos. Na estação do IPMA de Ponte de Lima chovem em média mais de 200 mm por mês de outubro a janeiro, e o ano conta 26,6 dias com 20 mm ou mais (normal 1991-2020): caleiras e tubos de queda entupidos transbordam para as paredes. A limpeza e a impermeabilização de telhados são feitas pela própria equipa VITFIX.',
      },
      'impermeabilizacao': {
        intro: 'Impermeabilização de terraços, coberturas planas, caves e paredes enterradas em Ponte de Lima. A normal 1991-2020 do IPMA para Ponte de Lima (Escola Agrícola) dá 1 592,5 mm de chuva por ano, em 117 dias, com outubro, novembro, dezembro e janeiro acima de 200 mm cada: fissuras e telas gastas tratam-se antes do outono.',
      },
      'isolamento-termico': {
        intro: 'Isolamento térmico em Ponte de Lima: capoto (ETICS) aplicado pela própria equipa VITFIX, isolamento de coberturas e correção de pontes térmicas. Na estação do IPMA de Ponte de Lima, a normal 1991-2020 dá 15,5 dias de geada e 38,8 dias com 30 °C ou mais por ano: isolar as paredes pelo exterior corta o frio do inverno e o calor do verão.',
        respostas: {
          'Quanto custa aplicar capoto por m²?': 'No concelho de Ponte de Lima, como nos distritos do Porto, Braga e Aveiro, a equipa VITFIX aplica capoto (sistema ETICS) por 53 a 58 € por m², sem IVA, com material e mão de obra, ou seja, entre 56,18 € e 71,34 € por m² com IVA, conforme a taxa aplicável à obra (preços de outubro de 2026). A taxa é de 23% (taxa normal) ou de 6% em certas obras da Lista I do Código do IVA, como as da verba 2.27 (empreitadas de beneficiação, remodelação, renovação, restauro, reparação ou conservação de imóveis ou partes autónomas destes afetos à habitação; os materiais incorporados pagam 23% quando excedem 20% do valor global da prestação de serviços) ou as da verba 2.23 (reabilitação de edifícios em área de reabilitação urbana). Para 150 m² de fachada, a simples multiplicação dá 7 950 a 8 700 €, sem IVA (8 427 a 10 701 € com IVA); é uma conta, não um orçamento. O preço final depende da espessura do isolamento, do estado da fachada e das condições de acesso, e o orçamento é gratuito.',
        },
      },
    },
  },
  {
    // Viana do Castelo (15/12/2026, demande du propriétaire : les neuf autres concelhos du distrito, Ponte de Lima déjà fait) :
    // capitale du distrito, seul autre concelho du distrito dans la grille ; les huit autres sont couverts par les pages de
    // district, sans page propre (aucune page par concelho, freguesia ou lugar sans chantier réel documenté). Faits sourcés
    // (base géographique et sources : data/seo/geo/viana-do-castelo.json) : population INE Censos 2021 ; 30 freguesias de
    // la CAOP 2025 (DGT), Barroselas, Carvoeiro, Cardielos, Serreleis, Mazarefes et Vila Fria repostas par la Lei n.º 25-A/2025,
    // rangées par population 2021 (les six repostas à la fin, par population 2011, l'INE 2021 ne les séparant pas) ;
    // coordonnées de la ville (OpenStreetMap, nœud 5057838422) ; climat : normale IPMA 1981-2010 de la station Viana do
    // Castelo / Meadela (cn_81-10_VIANA_CASTELO.pdf ; aucune normale 1991-2020 dans le concelho ; données de la station
    // jusqu'en 2005, complétées par le modèle WRF : on écrit « a normal dá », jamais « a estação registou ») ; littoral :
    // Programa da Orla Costeira Caminha-Espinho (RCM n.º 111/2021) ; zones inondables : Aviso n.º 8101/2025/2 (PDM) ;
    // centre historique : rapport 2024 de la Câmara Municipal sur l'ORU (ARU par l'Aviso n.º 9320/2013, ORU par l'Aviso
    // n.º 6164/2016) ; granite de Santa Luzia, estuaire du Lima et sites Natura 2000 : Geoparque Litoral de Viana do Castelo.
    // Pas d'économie locale : aucune source lue ne la décrit. Villes voisines de la grille : Ponte de Lima, Póvoa de Varzim
    // (par la côte), Braga.
    slug: 'viana-do-castelo',
    name: 'Viana do Castelo',
    distrito: 'Viana do Castelo',
    population: 85778,
    lat: 41.6935,
    lng: -8.8283,
    freguesias: ['Viana do Castelo (Santa Maria Maior e Monserrate) e Meadela', 'Darque', 'Areosa', 'Santa Marta de Portuzelo', 'Chafé', 'Geraz do Lima (Santa Maria, Santa Leocádia e Moreira) e Deão', 'Perre', 'Castelo do Neiva', 'Alvarães', 'Anha', 'Subportela, Deocriste e Portela Susã', 'Vila de Punhe', 'Carreço', 'Vila Franca', 'Afife', 'Lanheses', 'Nogueira, Meixedo e Vilar de Murteda', 'Mujães', 'Torre e Vila Mou', 'Outeiro', 'São Romão de Neiva', 'Freixieiro de Soutelo', 'Montaria', 'Amonde', 'Barroselas', 'Mazarefes', 'Vila Fria', 'Cardielos', 'Carvoeiro', 'Serreleis'],
    nearby: ['ponte-de-lima', 'povoa-de-varzim', 'braga'],
    specialty: 'Capital do distrito e o concelho mais populoso do Alto Minho (85 778 habitantes em 2021, 319 km² e 30 freguesias), na foz do rio Lima, entre o Atlântico e a serra de Santa Luzia, de granito. A vila recebeu o primeiro foral de D. Afonso III a 18 de junho de 1258; D. Maria II elevou-a a cidade a 20 de janeiro de 1848, com o nome de Viana do Castelo (até então Viana da Foz do Lima). O centro histórico é área de reabilitação urbana desde 2013 (Aviso n.º 9320/2013), com uma operação de reabilitação urbana aprovada em 2016 para 15 anos: no levantamento de 2024 da Câmara Municipal, 54 edifícios tinham graves problemas estruturais (84 em 2017) e 18 estavam em colapso estrutural (58 em 2017), com 83 obras em curso com alvará válido.',
    climateChallenges: [
      'Chuva abundante: 1 466,3 mm por ano em média, em 121 dias, com dezembro (213,3 mm), novembro (199,9 mm) e outubro (190,0 mm) como os meses mais chuvosos (normal IPMA 1981-2010 de Viana do Castelo, Meadela), o que põe à prova telhados, caleiras e fachadas',
      'Chuvadas fortes: 22,2 dias por ano com 20 mm de chuva ou mais na mesma normal, que dá como maior valor diário 176,7 mm, a 22 de setembro de 1999: caleiras, tubos de queda e terraços têm de escoar muita água de uma vez',
      'Clima ameno junto ao mar: temperatura média de 15,2 °C e 7,9 dias de geada por ano na mesma normal; o desgaste vem mais da humidade e da chuva do que do gelo',
      'Orla costeira com troços de elevado risco de galgamento, inundação e erosão costeira, segundo o Programa da Orla Costeira Caminha-Espinho (Resolução do Conselho de Ministros n.º 111/2021), que fixa faixas de risco com regras próprias para obras',
      'Zonas inundáveis junto ao rio e ao mar com regime próprio no PDM, adaptado em 2025 ao Plano de Gestão de Riscos de Inundações (Aviso n.º 8101/2025/2): a consultar antes de obras em caves e rés do chão',
    ],
    notableFreguesias: [
      { name: 'Viana do Castelo (Santa Maria Maior e Monserrate) e Meadela', context: 'Freguesia da cidade e a mais populosa do concelho (25 157 habitantes em 2021), com o centro histórico, área de reabilitação urbana desde 2013.' },
      { name: 'Darque', context: 'Segunda freguesia mais populosa (8 002 habitantes em 2021), na margem esquerda do rio Lima, em frente à cidade.' },
      { name: 'Barroselas', context: 'Freguesia reposta pela Lei n.º 25-A/2025, como Carvoeiro, Cardielos, Serreleis, Mazarefes e Vila Fria: de 2013 a 2025, as seis estiveram agrupadas duas a duas.' },
    ],
    landmarks: [
      'Centro histórico, área de reabilitação urbana desde 2013',
      'Chafariz, antigos Paços do Concelho e conjunto da Misericórdia, na Praça da República, Monumentos Nacionais desde 1910',
      'Forte de Santiago da Barra, na margem direita da foz do Lima, Imóvel de Interesse Público desde 1967',
      'Ponte Eiffel, ponte metálica sobre o rio Lima inaugurada a 30 de junho de 1878',
      'Serra de Santa Luzia, de granitos variscos',
      'Rio Lima, Serra de Arga e Litoral Norte, três sítios da Rede Natura 2000 no concelho',
      'Pavimentos graníticos da Gatenha, monumento natural local junto à costa',
    ],
    contentUpdatedAt: DATA_VIANA_DO_CASTELO,
    serviceCityOverrides: {
      'eletricista': {
        intro: 'Eletricistas em Viana do Castelo, do centro histórico às freguesias do litoral e do vale do Lima: quadros elétricos, circuitos, tomadas e iluminação em prédios, moradias e casas antigas. A normal 1981-2010 do IPMA para Viana do Castelo (Meadela) dá 121 dias de chuva por ano: iluminação de jardim, portões automáticos e tomadas exteriores pedem caixas estanques e um diferencial que funcione.',
      },
      'canalizador': {
        intro: 'Canalizadores em Viana do Castelo para fugas de água, esquentadores, autoclismos e esgotos entupidos, na cidade e nas freguesias do concelho. Junto ao mar a geada é rara (7,9 dias por ano na normal 1981-2010 do IPMA para Viana do Castelo), mas as chuvadas não: 22,2 dias por ano com 20 mm ou mais, em que ralos exteriores e esgotos pluviais entupidos fazem a água voltar para dentro de casa.',
      },
      'pintor': {
        intro: 'Pintores em Viana do Castelo para fachadas, muros e interiores, dos prédios da cidade às moradias das freguesias. Na normal 1981-2010 do IPMA para Viana do Castelo (Meadela), julho dá 29,1 mm de chuva e dezembro dá 213,3 mm: a pintura exterior faz-se de preferência no verão, com a fachada seca. No centro histórico, área de reabilitação urbana, a Câmara Municipal criou para as operações urbanísticas de reabilitação um regime de incentivos nas taxas: redução em 50% do valor final das taxas de urbanização e edificação e de 100% nas taxas de ocupação de domínio público.',
      },
      'telhador': {
        intro: 'Telhadores em Viana do Castelo para telhas partidas, infiltrações, caleiras e rufos. A normal 1981-2010 do IPMA para Viana do Castelo (Meadela) dá 10 dias por ano com 30 mm de chuva ou mais e um máximo diário de 176,7 mm: caleiras e tubos de queda subdimensionados ou entupidos transbordam para as paredes. A limpeza e a impermeabilização de telhados são feitas pela própria equipa VITFIX.',
      },
      'impermeabilizacao': {
        intro: 'Impermeabilização de terraços, coberturas planas, caves e paredes enterradas em Viana do Castelo. Com 1 466,3 mm de chuva por ano na normal 1981-2010 do IPMA, e zonas inundáveis junto ao Lima e ao mar com regime próprio no PDM desde 2025 (Aviso n.º 8101/2025/2), caves e rés do chão destas zonas pedem uma impermeabilização feita antes das chuvas de outono.',
      },
      'isolamento-termico': {
        intro: 'Isolamento térmico em Viana do Castelo: capoto (ETICS) aplicado pela própria equipa VITFIX, isolamento de coberturas e correção de pontes térmicas. Junto ao mar a geada é rara e o calor é moderado (7,9 dias de geada e 72,7 dias com 25 °C ou mais por ano na normal 1981-2010 do IPMA para Viana do Castelo): o capoto serve sobretudo para guardar o calor no inverno húmido e evitar a condensação nas paredes frias.',
        respostas: {
          'Quanto custa aplicar capoto por m²?': 'Nos distritos do Porto, Braga, Aveiro e Viana do Castelo, a equipa VITFIX aplica capoto (sistema ETICS) por 53 a 58 € por m², sem IVA, com material e mão de obra, ou seja, entre 56,18 € e 71,34 € por m² com IVA, conforme a taxa aplicável à obra (preços de outubro de 2026). A taxa é de 23% (taxa normal) ou de 6% em certas obras da Lista I do Código do IVA, como as da verba 2.27 (empreitadas de beneficiação, remodelação, renovação, restauro, reparação ou conservação de imóveis ou partes autónomas destes afetos à habitação; os materiais incorporados pagam 23% quando excedem 20% do valor global da prestação de serviços) ou as da verba 2.23 (reabilitação de edifícios em área de reabilitação urbana, como o centro histórico de Viana do Castelo). Para 150 m² de fachada, a simples multiplicação dá 7 950 a 8 700 €, sem IVA (8 427 a 10 701 € com IVA); é uma conta, não um orçamento. O preço final depende da espessura do isolamento, do estado da fachada e das condições de acesso, e o orçamento é gratuito.',
        },
      },
    },
  },
]

// ============================================================
// SERVICES - Focused on what the user's artisans do
// ============================================================

export const SERVICES: ServiceData[] = [
  {
    slug: 'eletricista',
    name: 'Eletricista',
    icon: '⚡',
    metaTitle: 'Eletricista em {city} : Urgências e Reparações Elétricas | VITFIX',
    metaDesc: 'Precisa de um eletricista em {city}? Intervenção rápida para curtos-circuitos, quadros elétricos, avarias elétricas. Orçamento grátis. Serviço todos os dias.',
    heroTitle: 'Eletricista em {city}',
    heroSubtitle: 'Intervenção rápida para todas as suas urgências elétricas. Profissionais verificados, orçamento gratuito.',
    features: [
      'Curtos-circuitos e avarias elétricas',
      'Instalação e reparação de quadros elétricos',
      'Substituição de tomadas e interruptores',
      'Instalação de iluminação interior e exterior',
      'Diagnóstico de problemas elétricos',
      'Colocação de disjuntores e proteções',
      'Certificação de instalações elétricas',
      'Urgências elétricas, resposta rápida',
    ],
    urgencyText: 'Tem uma urgência elétrica? Não toque na instalação! Ligue-nos para uma intervenção segura e rápida.',
    problemsWeSolve: [
      'O disjuntor dispara constantemente',
      'Tomadas ou interruptores que não funcionam',
      'Luzes que piscam ou falham',
      'Cheiro a queimado na instalação elétrica',
      'Quadro elétrico antigo ou danificado',
      'Curto-circuito em casa',
    ],
    faqs: [
      { question: 'Quanto custa um eletricista em média?', answer: 'O preço depende do tipo de trabalho: uma pequena reparação (trocar uma tomada ou um interruptor) não se compara com a substituição de um quadro elétrico. Contam também o material, o acesso e a urgência. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'O eletricista trabalha ao fim de semana?', answer: 'Sim, os eletricistas VITFIX estão disponíveis 7 dias por semana, incluindo feriados. Para urgências elétricas (curtos-circuitos, falhas de eletricidade), temos profissionais de serviço permanente.' },
      { question: 'Quanto tempo demora uma intervenção elétrica?', answer: 'Uma reparação simples (trocar uma tomada ou um interruptor) demora 30 a 60 minutos. O diagnóstico de uma avaria mais complexa pode levar 1 a 2 horas. A substituição completa de um quadro elétrico pode demorar meio dia a um dia completo.' },
      { question: 'Como sei se a minha instalação elétrica precisa de ser atualizada?', answer: 'Se a sua casa tem mais de 20 anos e a instalação nunca foi revista, se ainda tem fusíveis em vez de disjuntores, se os disjuntores disparam frequentemente, ou se tem tomadas de modelo antigo sem terra, é recomendável uma atualização.' },
    ],
    urgency: {
      metaTitle: 'Eletricista Urgente em {city} : Disponível 24h | VITFIX',
      metaDesc: 'Precisa de um eletricista urgente em {city}? Curto-circuito, falha elétrica, disjuntor que dispara? Intervenção rápida 7 dias por semana. Ligue agora!',
      heroTitle: 'Eletricista Urgente em {city}',
      heroSubtitle: 'Tem uma urgência elétrica? Não toque na instalação! Os nossos eletricistas intervêm rapidamente em {city} e arredores para resolver qualquer emergência elétrica em segurança.',
      immediateSteps: [
        'Não toque nos fios ou equipamentos elétricos molhados',
        'Desligue o disjuntor geral do quadro elétrico',
        'Afaste-se de qualquer zona com cheiro a queimado',
        'Se houver fumo ou faíscas, saia de casa e ligue 112',
        'Desligue todos os aparelhos das tomadas',
        'Contacte um eletricista profissional VITFIX',
      ],
      whenToCall: [
        'Curto-circuito: o disjuntor geral disparou e não religa',
        'Cheiro a queimado na instalação elétrica',
        'Faíscas ou fumo numa tomada ou num interruptor',
        'Toda a casa sem eletricidade (e os vizinhos têm luz)',
        'Quadro elétrico faz ruídos ou está quente ao toque',
        'Fio elétrico exposto ou danificado',
      ],
      avgResponseTime: '30 a 60 minutos',
      availableSchedule: '7 dias por semana, incluindo feriados',
    },
  },
  {
    slug: 'canalizador',
    name: 'Canalizador',
    icon: '🔧',
    metaTitle: 'Canalizador / Picheleiro em {city} : Urgências e Reparações | VITFIX',
    metaDesc: 'Canalizador e picheleiro profissional em {city}. Fugas de água, entupimentos, reparação de esquentadores e caldeiras. Serviço todos os dias. Orçamento grátis.',
    heroTitle: 'Canalizador em {city}',
    heroSubtitle: 'Canalizador (picheleiro) profissional em {city}, resolução rápida de fugas, entupimentos e avarias de canalização. Profissionais de confiança, disponíveis 7 dias por semana.',
    features: [
      'Reparação de fugas de água',
      'Desentupimento de canos e esgotos',
      'Reparação e instalação de torneiras',
      'Manutenção de esquentadores e caldeiras',
      'Reparação de autoclismos',
      'Deteção de fugas ocultas',
      'Instalação de sistemas de canalização',
      'Picheleiro disponível, serviços completos de canalização',
      'Urgências de canalização 24h',
    ],
    urgencyText: 'Fuga de água? Feche a torneira de segurança e contacte-nos imediatamente para minimizar os danos. Canalizador (picheleiro) disponível 24h.',
    problemsWeSolve: [
      'Fuga de água na parede ou no teto',
      'Canos entupidos ou obstruídos',
      'Esquentador que não liga ou não aquece',
      'Torneira que pinga ou está avariada',
      'Humidade nas paredes',
      'Cano rebentado',
    ],
    faqs: [
      { question: 'Quanto custa chamar um canalizador?', answer: 'O preço depende do tipo de intervenção (trocar uma torneira, reparar um autoclismo, desentupir, reparar um esquentador), do tempo de trabalho, das peças e da urgência. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Fazem desentupimentos de urgência?', answer: 'Sim, os canalizadores VITFIX fazem desentupimentos de urgência em {city} e em toda a região. Temos equipamento profissional para desobstruir qualquer tipo de canalização.' },
      { question: 'De quanto em quanto tempo devo fazer manutenção ao esquentador?', answer: 'Recomenda-se uma revisão anual do esquentador, idealmente antes do inverno. A manutenção inclui limpeza do queimador, verificação de segurança do gás e limpeza de calcário. Isto prolonga a vida do aparelho e evita avarias inesperadas.' },
      { question: 'Como sei se tenho uma fuga de água oculta?', answer: 'Os sinais incluem: aumento inexplicável na conta de água, manchas de humidade que crescem nas paredes, som de água a correr com tudo fechado, pavimento que incha e bolhas na pintura. Um canalizador pode confirmar com equipamento de deteção.' },
      { question: 'O que é um picheleiro? É diferente de um canalizador?', answer: 'No Norte de Portugal (e especialmente no Tâmega e Sousa), "picheleiro" é o nome regional para canalizador. Os dois nomes referem-se ao mesmo profissional, que trata de reparações de canalização, fugas, entupimentos e instalações de água. Na VITFIX, os nossos canalizadores/picheleiros trabalham em {city} e em toda a região.' },
    ],
    urgency: {
      metaTitle: 'Canalizador Urgente em {city} : Picheleiro 24h | VITFIX',
      metaDesc: 'Fuga de água urgente em {city}? Cano rebentado, inundação, esquentador avariado? Canalizador / picheleiro disponível 24h, 7 dias por semana. Intervenção rápida!',
      heroTitle: 'Canalizador Urgente em {city}',
      heroSubtitle: 'Fuga de água? Cano rebentado? Não espere que os danos aumentem! Os nossos canalizadores (picheleiros) intervêm rapidamente em {city} e arredores, 24 horas por dia.',
      immediateSteps: [
        'Feche imediatamente a torneira de segurança geral',
        'Se não sabe onde fica, feche a torneira do contador',
        'Coloque baldes e toalhas para conter a água',
        'Desligue a eletricidade se a água tocar em tomadas',
        'Não tente reparar sozinho, pode piorar a situação',
        'Ligue para a VITFIX, estamos disponíveis 24h',
      ],
      whenToCall: [
        'Cano rebentado, água a jorrar',
        'Inundação ativa que não consegue parar',
        'Fuga de gás (cheiro a gás): ligue 112 primeiro',
        'Esgoto a transbordar dentro de casa',
        'Fuga de água no teto ou nas paredes',
        'Esquentador com fuga de água ou gás',
      ],
      avgResponseTime: '20 a 45 minutos',
      availableSchedule: '24 horas por dia, 7 dias por semana',
    },
  },
  {
    slug: 'pintor',
    name: 'Pintor',
    icon: '🎨',
    metaTitle: 'Pintor em {city} : Pintura Interior e Exterior | VITFIX',
    metaDesc: 'Pintor profissional em {city}. Pintura interior e exterior, remodelação, tratamento de humidade. Orçamento grátis e trabalho de qualidade.',
    heroTitle: 'Pintor em {city}',
    heroSubtitle: 'Pintura profissional para renovar a sua casa ou escritório. Acabamento cuidado.',
    features: [
      'Pintura interior de paredes e tetos',
      'Pintura exterior de fachadas',
      'Tratamento de humidade e bolores',
      'Aplicação de estuque e massa de acabamento',
      'Pintura decorativa e efeitos especiais',
      'Lacagem de portas e janelas',
      'Impermeabilização de paredes',
      'Preparação e lixagem de superfícies',
    ],
    urgencyText: 'Pintura a descascar após uma fuga de água, bolor extenso ou fachada danificada? Pintor disponível para intervenções urgentes em {city}.',
    problemsWeSolve: [
      'Paredes com manchas de humidade',
      'Pintura descascada ou a estalar',
      'Bolor no teto ou nas paredes',
      'Fachada degradada',
      'Paredes amareladas ou sujas',
      'Necessidade de renovação do espaço',
    ],
    faqs: [
      { question: 'Quanto custa pintar uma divisão?', answer: 'O preço varia conforme a área, o estado das paredes, o tipo de tinta escolhido e a preparação necessária (massa, lixagem). Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Quanto tempo demora a pintar uma casa?', answer: 'Um apartamento T2 completo demora entre 3 e 5 dias, incluindo preparação das paredes, aplicação de primário e duas demãos de tinta. Uma só divisão pode ser pintada em 1 a 2 dias.' },
      { question: 'Que tipo de tinta usar para paredes com humidade?', answer: 'Para paredes com histórico de humidade, recomendamos tintas antimofo e anti-humidade. É essencial tratar primeiro a causa da humidade antes de pintar, caso contrário o problema reaparece. Usamos tintas profissionais específicas para cada situação.' },
      { question: 'Preciso de sair de casa durante a pintura?', answer: 'Não é necessário. Usamos tintas de baixo odor e base aquosa. Recomendamos apenas manter boa ventilação durante e após a pintura. As divisões podem ser utilizadas 24 horas após a última demão.' },
    ],
    urgency: {
      metaTitle: 'Pintor Urgente em {city} : Reparação Rápida | VITFIX',
      metaDesc: 'Precisa de um pintor urgente em {city}? Danos causados pela água, manchas de humidade, pintura descascada? Intervenção rápida e trabalho de qualidade.',
      heroTitle: 'Pintor Urgente em {city}',
      heroSubtitle: 'Danos causados pela água nas paredes? Manchas de humidade que se espalham? Os nossos pintores intervêm rapidamente em {city} para reparar e proteger as suas paredes.',
      immediateSteps: [
        'Identifique a causa da mancha (fuga, condensação, infiltração)',
        'Ventile bem a divisão afetada',
        'Não pinte por cima de manchas de humidade, o problema volta',
        'Se há bolor, evite tocar sem proteção (luvas, máscara)',
        'Documente os danos com fotos para o seguro',
        'Contacte a VITFIX para diagnóstico e reparação completa',
      ],
      whenToCall: [
        'Manchas de humidade que crescem rapidamente',
        'Pintura a descascar em grandes áreas após fuga de água',
        'Bolor extenso no teto ou nas paredes',
        'Preparação urgente para venda ou arrendamento',
        'Danos causados pela água após inundação',
        'Fachada danificada que precisa de reparação imediata',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, resposta no próprio dia',
    },
  },
  {
    slug: 'pladur',
    name: 'Pladur e Tetos Falsos',
    icon: '🏗️',
    metaTitle: 'Pladur em {city} : Tetos Falsos e Divisórias | VITFIX',
    metaDesc: 'Instalação de pladur em {city}. Tetos falsos, divisórias, isolamento acústico e térmico. Profissionais experientes. Orçamento grátis.',
    heroTitle: 'Pladur e Tetos Falsos em {city}',
    heroSubtitle: 'Especialistas em pladur para divisórias, tetos falsos e isolamento. Trabalho limpo e rápido.',
    features: [
      'Montagem de tetos falsos em pladur',
      'Construção de divisórias interiores',
      'Isolamento acústico e térmico',
      'Reparação de tetos e paredes em pladur',
      'Criação de nichos e prateleiras',
      'Revestimento de paredes e pilares',
      'Instalação de sancas para iluminação',
      'Acabamento e pintura de pladur',
    ],
    urgencyText: 'Teto falso a ceder, infiltração através do pladur ou placa partida? Reparação urgente em {city}.',
    problemsWeSolve: [
      'Necessidade de dividir um espaço grande',
      'Teto danificado ou com infiltrações',
      'Isolamento insuficiente (frio/barulho)',
      'Paredes irregulares a esconder',
      'Renovação de escritório ou loja',
      'Esconder tubagens ou instalações',
    ],
    faqs: [
      { question: 'Quanto custa instalar pladur?', answer: 'O preço depende da área, do tipo de trabalho (teto falso, divisória, revestimento de parede), da complexidade e dos acabamentos. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'O pladur é resistente?', answer: 'Sim, o pladur moderno é bastante resistente. Existem diferentes tipos: standard (para divisórias normais), hidrófugo (para casas de banho e cozinhas) e corta-fogo. Pode suportar peso nas paredes usando buchas específicas para pladur.' },
      { question: 'Quanto tempo demora a montar uma divisória em pladur?', answer: 'Uma divisória simples pode ser montada em 1 a 2 dias. Um teto falso de uma divisão demora 1 dia. Os projetos maiores (divisão completa de um espaço, isolamento acústico) podem demorar 3 a 5 dias.' },
      { question: 'O pladur isola do barulho?', answer: 'Sim, especialmente se combinado com lã mineral no interior da estrutura. Uma divisória em pladur com isolamento acústico pode reduzir o ruído em 35-45 dB, o equivalente a tornar uma conversa alta praticamente inaudível do outro lado.' },
    ],
    urgency: {
      metaTitle: 'Pladur Urgente em {city} : Reparação de Tetos e Paredes | VITFIX',
      metaDesc: 'Precisa de reparação urgente de pladur em {city}? Teto danificado, infiltração, divisória partida? Profissionais experientes, intervenção rápida.',
      heroTitle: 'Pladur Urgente em {city}',
      heroSubtitle: 'Teto em pladur danificado? Infiltração que afetou as placas? Os nossos profissionais de pladur intervêm rapidamente em {city} para reparar e substituir painéis danificados.',
      immediateSteps: [
        'Se o teto está inchado ou a ceder, saia da divisão',
        'Coloque um balde debaixo de cada goteira',
        'Não toque em pladur molhado, pode ceder sem aviso',
        'Desligue a eletricidade se houver focos de luz no teto afetado',
        'Ventile a divisão para secar o mais rápido possível',
        'Contacte a VITFIX para avaliação e reparação',
      ],
      whenToCall: [
        'Teto em pladur a ceder ou com bolhas de água',
        'Infiltração ativa através do teto falso',
        'Placa de pladur partida ou com buraco grande',
        'Divisória danificada por impacto',
        'Pladur com bolor extenso',
        'Reparação necessária antes de pintura urgente',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, resposta no próprio dia',
    },
  },
  {
    slug: 'obras-remodelacao',
    name: 'Obras e Remodelação',
    icon: '🏠',
    metaTitle: 'Obras e Remodelação em {city} : Renovação de Casas e Apartamentos | VITFIX',
    metaDesc: 'Obras e remodelação em {city}. Renovação de cozinhas, casas de banho, apartamentos completos. Orçamento grátis. Profissionais verificados.',
    heroTitle: 'Obras e Remodelação em {city}',
    heroSubtitle: 'Renovação completa ou parcial da sua casa. Cozinhas, casas de banho, apartamentos, tudo com profissionais verificados e orçamento gratuito.',
    features: [
      'Remodelação completa de apartamentos',
      'Renovação de cozinhas e casas de banho',
      'Obras de ampliação e divisão de espaços',
      'Demolição e reconstrução interior',
      'Substituição de pavimentos e revestimentos',
      'Instalação de caixilharia e janelas',
      'Impermeabilização de terraços e varandas',
      'Gestão integral de obras, chave na mão',
    ],
    urgencyText: 'Danos extensos causados pela água? Fissuras? Obras de emergência após uma tempestade? Avaliação urgente em {city} e orçamento em 24 horas.',
    problemsWeSolve: [
      'Casa antiga que precisa de renovação total',
      'Cozinha ou casa de banho desatualizada',
      'Problemas de humidade e infiltrações',
      'Pavimento danificado ou desatualizado',
      'Necessidade de reorganizar o espaço',
      'Preparação de imóvel para venda ou arrendamento',
    ],
    faqs: [
      { question: 'Quanto custam as obras de remodelação em média?', answer: 'O custo de uma remodelação depende da dimensão e da complexidade da obra: das divisões a remodelar (casa de banho, cozinha, apartamento completo), do estado atual, dos materiais e dos acabamentos escolhidos. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Quanto tempo demoram as obras de remodelação?', answer: 'Uma casa de banho demora entre 2 e 4 semanas. Uma cozinha, entre 3 e 6 semanas. A remodelação completa de um apartamento pode levar de 2 a 4 meses, dependendo da complexidade e das licenças necessárias.' },
      { question: 'Preciso de licença para fazer obras em casa?', answer: 'As obras no interior do imóvel que não alterem a estrutura geralmente não precisam de licença. No entanto, as obras que modifiquem a fachada ou a estrutura, ou que aumentem a área construída, necessitam de licença camarária. A VITFIX ajuda-o com todo o processo.' },
      { question: 'Posso continuar a viver em casa durante as obras?', answer: 'Na maioria dos casos sim, especialmente em remodelações parciais (uma divisão de cada vez). Em remodelações completas, pode ser necessário arranjar alojamento temporário durante 1 a 2 semanas na fase mais intensa. Planeamos as obras para minimizar o transtorno.' },
    ],
    urgency: {
      metaTitle: 'Obras Urgentes em {city} : Reparação e Remodelação Rápida | VITFIX',
      metaDesc: 'Precisa de obras urgentes em {city}? Danos causados pela água, reparações estruturais, preparação urgente de imóvel? Intervenção rápida com profissionais verificados.',
      heroTitle: 'Obras Urgentes em {city}',
      heroSubtitle: 'Danos causados pela água? Problemas estruturais? Precisa de preparar um imóvel rapidamente? Os nossos profissionais intervêm com urgência em {city} e arredores para obras de reparação e remodelação.',
      immediateSteps: [
        'Documente todos os danos com fotos e vídeos',
        'Se houver danos causados pela água, feche a torneira geral',
        'Se houver problemas elétricos, desligue o quadro',
        'Não faça reparações provisórias que possam piorar a situação',
        'Contacte o seguro se os danos forem cobertos',
        'Ligue para a VITFIX para avaliação e orçamento urgente',
      ],
      whenToCall: [
        'Danos extensos causados pela água (inundação, cano rebentado)',
        'Problemas estruturais visíveis (fissuras, cedências)',
        'Preparação urgente de imóvel para venda ou arrendamento',
        'Obras de emergência após tempestade ou intempéries',
        'Reparação urgente antes de uma inspeção',
        'Necessidade de habitabilidade rápida após incidente',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, avaliação no próprio dia',
    },
  },
  {
    slug: 'isolamento-termico',
    name: 'Isolamento Térmico e Capoto',
    icon: '🧱',
    metaTitle: 'Isolamento Térmico e Capoto em {city} : ETICS e Eficiência Energética | VITFIX',
    metaDesc: 'Isolamento térmico e capoto (ETICS) em {city}. Reduza a conta de energia, elimine pontes térmicas e melhore o conforto da sua casa. IVA a 6% em certas obras. Orçamento grátis.',
    heroTitle: 'Isolamento Térmico e Capoto em {city}',
    heroSubtitle: 'Melhore a eficiência energética da sua casa com isolamento térmico pelo exterior (capoto/ETICS). Reduza a fatura de energia. Orçamento gratuito.',
    features: [
      'Aplicação de sistema ETICS (capoto) em fachadas',
      'Isolamento térmico pelo interior com pladur',
      'Isolamento de coberturas e telhados',
      'Isolamento de pavimentos e lajes',
      'Substituição de caixilharia com corte térmico',
      'Isolamento acústico de paredes e tetos',
      'Correção de pontes térmicas',
      'Certificação energética, melhoria de classe',
    ],
    urgencyText: 'Condensação com água a escorrer pelas paredes, bolor extenso ou capoto descolado após uma tempestade? Avaliação urgente em {city}.',
    problemsWeSolve: [
      'Casa muito fria no inverno apesar do aquecimento',
      'Fatura de energia excessivamente alta',
      'Condensação e bolor nas paredes interiores',
      'Fachada degradada com fissuras',
      'Casa muito quente no verão',
      'Necessidade de melhorar a classe energética',
    ],
    faqs: [
      // Prix réel donné par le propriétaire (octobre 2026) : pose complète de capoto neuf par l'équipe VITFIX, 53 à 58 €/m²,
      // matériel et main-d'œuvre compris, sans IVA. Affichage au consommateur : prix « incluindo taxas e impostos » (DL 138/90,
      // art. 1.º n.º 5 et 6.º n.º 1 ; DL 57/2008, art. 10.º c)) ; le taux d'IVA dépend de l'obra (CIVA art. 18.º, Lista I,
      // verbas 2.23 et 2.27), d'où le prix avec IVA donné entre ses deux bornes (6 % et 23 %), dès la première phrase. Zone
      // de l'équipe dite dans la réponse : distritos do Porto, Braga e Aveiro, tous leurs concelhos (zone et mêmes prix
      // partout confirmés par le propriétaire le 28/10/2026 ; plus de réponse sans prix à Braga, Aveiro et Ovar).
      // Verba 2.27 citée d'après le texte de la Lista I (informação vinculativa AT 29260 du 29/01/2026). Journal du 27/10/2026
      // (prix) et du 28/10/2026 (zone).
      { question: 'Quanto custa aplicar capoto por m²?', answer: 'Nos distritos do Porto, Braga e Aveiro, a equipa VITFIX aplica capoto (sistema ETICS) por 53 a 58 € por m², sem IVA, com material e mão de obra, ou seja, entre 56,18 € e 71,34 € por m² com IVA, conforme a taxa aplicável à obra (preços de outubro de 2026). A taxa é de 23% (taxa normal) ou de 6% em certas obras da Lista I do Código do IVA, como as da verba 2.27 (empreitadas de beneficiação, remodelação, renovação, restauro, reparação ou conservação de imóveis ou partes autónomas destes afetos à habitação; os materiais incorporados pagam 23% quando excedem 20% do valor global da prestação de serviços) ou as da verba 2.23 (reabilitação de edifícios em área de reabilitação urbana). Para 150 m² de fachada, a simples multiplicação dá 7 950 a 8 700 €, sem IVA (8 427 a 10 701 € com IVA); é uma conta, não um orçamento. O preço final depende da espessura do isolamento, do estado da fachada e das condições de acesso, e o orçamento é gratuito.' },
      // Délai de retour (« 6 a 10 anos », calculé sur l'ancienne fourchette 40-80 €/m²) retiré le 27/10/2026 : il contredisait le
      // prix réel affiché juste au-dessus, comme la phrase équivalente retirée de l'article capoto.
      { question: 'O isolamento térmico paga-se a si próprio?', answer: 'Sim, o isolamento térmico pode reduzir a fatura energética entre 25% e 40%. Além disso, valoriza o imóvel ao melhorar a sua classe energética, o que é cada vez mais importante na compra e venda de casas em Portugal.' },
      { question: 'Posso aplicar capoto sem licença da câmara?', answer: 'A aplicação de capoto altera o aspeto exterior do edifício, pelo que em muitos municípios é necessária uma comunicação prévia à Câmara Municipal. No entanto, o processo é geralmente simples e rápido. Em edifícios de apartamentos, é necessária a aprovação do condomínio. A VITFIX ajuda em todo o processo burocrático.' },
      { question: 'Qual a diferença entre EPS e lã mineral no capoto?', answer: 'O EPS (poliestireno expandido) é mais económico, leve e fácil de aplicar, e é a escolha mais comum. A lã mineral oferece melhor isolamento acústico e é incombustível (classe A1 de reação ao fogo), sendo recomendada para edifícios altos ou zonas com requisitos especiais de proteção contra incêndio. Ambos oferecem excelente desempenho térmico.' },
    ],
    urgency: {
      metaTitle: 'Isolamento Térmico Urgente em {city} : Capoto e ETICS Rápido | VITFIX',
      metaDesc: 'Precisa de isolamento térmico urgente em {city}? Problemas de condensação, bolor, fachada danificada? Intervenção rápida. IVA a 6% em certas obras.',
      heroTitle: 'Isolamento Térmico Urgente em {city}',
      heroSubtitle: 'Problemas graves de condensação ou bolor? Fachada degradada que precisa de intervenção imediata? Os nossos especialistas em isolamento térmico intervêm rapidamente em {city} para proteger a sua casa.',
      immediateSteps: [
        'Ventile bem as divisões afetadas por condensação',
        'Limpe o bolor com produto antifúngico adequado',
        'Afaste móveis das paredes afetadas para melhorar a circulação de ar',
        'Não tape as grelhas de ventilação existentes',
        'Documente os danos com fotos para o seguro ou condomínio',
        'Contacte a VITFIX para diagnóstico térmico e orçamento',
      ],
      whenToCall: [
        'Condensação severa com água a escorrer pelas paredes',
        'Bolor extenso em várias divisões da casa',
        'Fachada com capoto danificado ou descolado',
        'Necessidade urgente de certificação energética para venda',
        'Danos de isolamento após tempestade ou intempéries',
        'Fissuras na fachada que permitem infiltrações',
      ],
      avgResponseTime: '48 a 72 horas',
      availableSchedule: 'Segunda a sábado, avaliação no próprio dia',
    },
  },
  {
    slug: 'impermeabilizacao',
    name: 'Impermeabilização',
    icon: '🛡️',
    metaTitle: 'Impermeabilização em {city} : Telhados, Terraços e Caves | VITFIX',
    metaDesc: 'Impermeabilização profissional em {city}. Telhados, terraços, varandas, caves e fachadas. Acabe definitivamente com as infiltrações. Orçamento grátis.',
    heroTitle: 'Impermeabilização em {city}',
    heroSubtitle: 'Soluções definitivas contra infiltrações e humidade. Impermeabilização de telhados, terraços, varandas, caves e fachadas com garantia.',
    features: [
      'Impermeabilização de telhados e coberturas',
      'Impermeabilização de terraços e varandas',
      'Impermeabilização de caves e garagens',
      'Tratamento de fachadas contra infiltrações',
      'Aplicação de membranas betuminosas e líquidas',
      'Reparação de caleiras e rufos',
      'Impermeabilização de casas de banho e cozinhas',
      'Drenagem periférica de fundações',
    ],
    urgencyText: 'Infiltrações ativas? Cada dia que passa aumenta os danos. Não espere, a impermeabilização de urgência evita reparações muito mais caras.',
    problemsWeSolve: [
      'Infiltrações pelo telhado durante a chuva',
      'Terraço ou varanda com infiltrações para o andar de baixo',
      'Cave ou garagem com humidade e água',
      'Fachada que deixa passar água',
      'Manchas de humidade no teto do último andar',
      'Caleiras e rufos danificados ou entupidos',
    ],
    faqs: [
      { question: 'Quanto custa impermeabilizar um telhado?', answer: 'O custo depende do tipo e do estado atual do telhado, da área e da solução necessária: reparação pontual de telhas e rufos, membrana impermeabilizante sobre o telhado existente ou substituição da subtelha. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Quanto tempo dura uma impermeabilização?', answer: 'Uma impermeabilização profissional bem executada dura entre 10 e 20 anos, dependendo do tipo de material e da exposição. As membranas betuminosas duram 15-20 anos. As membranas líquidas (de poliuretano ou acrílicas) duram 10-15 anos. A telha cerâmica bem mantida pode durar 30-50 anos. A manutenção regular (limpeza de caleiras, verificação anual) prolonga significativamente a vida útil.' },
      { question: 'Posso impermeabilizar um terraço sem levantar o pavimento?', answer: 'Sim, existem sistemas de impermeabilização que podem ser aplicados sobre o pavimento existente. As membranas líquidas (poliuretano ou resinas acrílicas) são aplicadas como uma tinta e criam uma barreira impermeável sem necessidade de demolição. No entanto, se o pavimento está muito danificado ou se a impermeabilização existente falhou estruturalmente, pode ser necessário levantá-lo para garantir uma solução duradoura.' },
      { question: 'A impermeabilização resolve problemas de humidade nas paredes?', answer: 'Depende da causa da humidade. Se a humidade vem de infiltrações exteriores (telhado, fachada), a impermeabilização resolve o problema. Se é condensação (falta de ventilação e isolamento), a solução passa por melhorar a ventilação e o isolamento térmico. Se é capilaridade (humidade que sobe do solo), é necessário um tratamento específico com barreiras químicas. Um diagnóstico profissional identifica a causa correta.' },
    ],
    urgency: {
      metaTitle: 'Impermeabilização Urgente em {city} : Infiltrações e Telhados | VITFIX',
      metaDesc: 'Infiltração urgente em {city}? Telhado a deixar entrar água, terraço inundado, cave alagada? Impermeabilização de emergência. Contacte-nos agora!',
      heroTitle: 'Impermeabilização Urgente em {city}',
      heroSubtitle: 'Infiltração ativa? Telhado danificado pela tempestade? Os nossos especialistas intervêm com urgência em {city} para parar as infiltrações e proteger a sua casa de danos maiores.',
      immediateSteps: [
        'Coloque baldes e recipientes sob os pontos de infiltração',
        'Proteja móveis e objetos de valor das zonas afetadas',
        'Se possível, cubra a zona do telhado com lona impermeável',
        'Desligue a eletricidade se a água atingir instalações elétricas',
        'Documente os danos com fotos para o seguro',
        'Contacte a VITFIX para impermeabilização de emergência',
      ],
      whenToCall: [
        'Infiltração ativa com água a entrar durante a chuva',
        'Telhado danificado por tempestade ou vento forte',
        'Terraço inundado com infiltrações para o andar inferior',
        'Cave ou garagem alagada após chuvas intensas',
        'Caleira rebentada ou entupida a causar infiltrações',
        'Necessidade de impermeabilização antes da estação das chuvas',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, urgências atendidas no próprio dia',
    },
  },
  {
    slug: 'desentupimento',
    name: 'Desentupimento',
    icon: '🚿',
    metaTitle: 'Desentupimento em {city} : Esgotos, Canos e Sarjetas | VITFIX',
    metaDesc: 'Desentupimento profissional em {city}. Canos, esgotos, sarjetas, fossas e colunas de esgoto. Equipamento especializado. Disponível 24h. Orçamento grátis.',
    heroTitle: 'Desentupimento em {city}',
    heroSubtitle: 'Desentupimento rápido e eficaz de canos, esgotos e sarjetas. Equipamento profissional e intervenção urgente disponível.',
    features: [
      'Desentupimento de canos e tubagens',
      'Desentupimento de esgotos e colunas',
      'Limpeza de sarjetas e caleiras',
      'Desobstrução de fossas sépticas',
      'Desentupimento com máquina de alta pressão',
      'Inspeção vídeo de canalizações',
      'Desentupimento de sanitas e lavatórios',
      'Manutenção preventiva de esgotos',
    ],
    urgencyText: 'Esgoto entupido ou a transbordar? Não use produtos químicos! Contacte-nos para uma intervenção imediata com equipamento profissional.',
    problemsWeSolve: [
      'Sanita entupida que não se consegue desentupir',
      'Água estagnada no lavatório ou na banheira',
      'Esgoto a transbordar dentro de casa',
      'Cheiro forte a esgoto na casa de banho ou na cozinha',
      'Sarjeta exterior bloqueada',
      'Fossa séptica cheia ou entupida',
    ],
    faqs: [
      { question: 'Quanto custa um desentupimento?', answer: 'O preço depende do tipo de obstrução e do local (sanita, lavatório, esgoto, fossa séptica), do acesso e do equipamento necessário, como a máquina de alta pressão. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Posso usar produtos químicos para desentupir?', answer: 'Desaconselhamos fortemente os produtos químicos de desentupimento. Podem danificar as tubagens (especialmente as mais antigas), são perigosos para a saúde e para o ambiente, e geralmente não resolvem obstruções graves. Um desentupimento profissional com equipamento mecânico ou de alta pressão é mais eficaz e seguro.' },
      { question: 'Quanto tempo demora um desentupimento?', answer: 'Um desentupimento simples (sanita, lavatório) demora 30 a 60 minutos. O desentupimento de um esgoto exterior ou de uma coluna pode demorar 1 a 3 horas. A inspeção por vídeo adiciona cerca de 30 minutos, mas permite identificar a causa exata do problema.' },
      { question: 'Como prevenir entupimentos?', answer: 'Para prevenir entupimentos: não deite gorduras ou óleos pelo ralo da cozinha, use um ralo com filtro para apanhar cabelos na banheira, não deite toalhitas húmidas pela sanita (mesmo as "biodegradáveis"), faça uma limpeza preventiva dos ralos mensalmente com água a ferver, e considere uma manutenção profissional anual dos esgotos.' },
    ],
    urgency: {
      metaTitle: 'Desentupimento Urgente em {city} : Disponível 24h | VITFIX',
      metaDesc: 'Esgoto entupido em {city}? Sanita bloqueada, água estagnada, cheiro a esgoto? Desentupimento urgente 24h com equipamento profissional.',
      heroTitle: 'Desentupimento Urgente em {city}',
      heroSubtitle: 'Esgoto a transbordar? Sanita bloqueada? Não espere que a situação piore! Os nossos técnicos intervêm rapidamente em {city} com equipamento profissional de desentupimento.',
      immediateSteps: [
        'Não deite mais água no ralo ou na sanita entupida',
        'Não use produtos químicos de desentupimento',
        'Se o esgoto transborda, feche a torneira geral de água',
        'Ventile a divisão se houver cheiro forte a esgoto',
        'Proteja o chão com toalhas ou panos absorventes',
        'Contacte a VITFIX para desentupimento profissional urgente',
      ],
      whenToCall: [
        'Esgoto a transbordar pela sanita ou pelo ralo',
        'Água estagnada em vários pontos da casa',
        'Cheiro forte a esgoto que não passa',
        'Sanita completamente bloqueada',
        'Inundação por obstrução de esgoto',
        'Sarjeta exterior bloqueada a causar alagamento',
      ],
      avgResponseTime: '30 a 60 minutos',
      availableSchedule: '24 horas por dia, 7 dias por semana',
    },
  },
  {
    slug: 'faz-tudo',
    name: 'Faz Tudo',
    icon: '🔨',
    metaTitle: 'Faz Tudo em {city} : Pequenas Reparações e Manutenção | VITFIX',
    metaDesc: 'Faz-tudo em {city}. Pequenas reparações, montagem de móveis, bricolage, manutenção doméstica. Profissional de confiança. Orçamento grátis.',
    heroTitle: 'Faz Tudo em {city}',
    heroSubtitle: 'Um profissional para todas as pequenas reparações e para a manutenção da sua casa. Prático, rápido e de confiança.',
    features: [
      'Montagem e desmontagem de móveis',
      'Reparação de portas e janelas',
      'Fixação de prateleiras e quadros',
      'Pequenas reparações de canalização',
      'Substituição de fechaduras e puxadores',
      'Reparação de estores e persianas',
      'Vedação de juntas com silicone',
      'Manutenção geral da habitação',
    ],
    urgencyText: 'Precisa de uma reparação rápida em casa? O nosso faz-tudo resolve pequenos problemas no próprio dia.',
    problemsWeSolve: [
      'Porta que não fecha ou range',
      'Estore partido ou encravado',
      'Torneira que pinga (reparação simples)',
      'Prateleira solta ou a cair',
      'Fechadura avariada',
      'Silicone degradado na banheira ou no duche',
    ],
    faqs: [
      { question: 'O que faz um faz-tudo?', answer: 'Um faz-tudo (ou marido de aluguer) resolve pequenas reparações e tarefas de manutenção doméstica que não exigem um especialista certificado. Inclui montagem de móveis, reparação de portas e estores, fixação de prateleiras, substituição de fechaduras, vedação de juntas e muitas outras pequenas intervenções.' },
      { question: 'Quanto custa o serviço de faz-tudo?', answer: 'O preço depende da tarefa (montagem de móveis, reparação de portas e estores, fixação de prateleiras), do tempo necessário e do material. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Qual a diferença entre faz-tudo e canalizador/eletricista?', answer: 'O faz-tudo resolve pequenas tarefas gerais (montar móveis, reparar portas, fixar prateleiras). Para trabalhos especializados que envolvam eletricidade (quadros elétricos, instalações) ou canalização complexa (fugas, entupimentos graves), é necessário um profissional da especialidade. Na VITFIX temos os dois tipos de profissionais.' },
      { question: 'O faz-tudo traz as ferramentas?', answer: 'Sim, os profissionais faz-tudo da VITFIX trazem o seu próprio equipamento e as suas ferramentas. Para tarefas que necessitem de materiais específicos (fechaduras, parafusos, silicone), o profissional pode comprá-los antecipadamente ou incluí-los no orçamento.' },
    ],
    urgency: {
      metaTitle: 'Faz Tudo Urgente em {city} : Reparações Rápidas | VITFIX',
      metaDesc: 'Precisa de um faz-tudo urgente em {city}? Porta partida, estore encravado, fechadura avariada? Intervenção rápida no próprio dia.',
      heroTitle: 'Faz Tudo Urgente em {city}',
      heroSubtitle: 'Uma reparação urgente em casa? Porta que não fecha, estore partido, fechadura avariada? O nosso faz-tudo intervém rapidamente em {city} para resolver o problema no próprio dia.',
      immediateSteps: [
        'Se é uma porta exterior que não fecha, improvise um fecho provisório',
        'Se o estore está encravado, não force, pode piorar',
        'Se a fechadura bloqueou, não tente forçar com objetos',
        'Tire fotos do problema para facilitar o diagnóstico',
        'Contacte a VITFIX para uma reparação rápida',
        'Descreva o problema com o máximo de detalhe possível',
      ],
      whenToCall: [
        'Porta de entrada que não fecha ou não tranca',
        'Estore completamente partido ou encravado',
        'Fechadura avariada: não consegue entrar ou sair',
        'Vidro partido que precisa de proteção imediata',
        'Fuga de água simples (torneira, autoclismo)',
        'Necessidade urgente de montagem (ex.: berço, cama)',
      ],
      avgResponseTime: '2 a 4 horas',
      availableSchedule: 'Segunda a sábado, 8h às 20h',
    },
  },
  {
    slug: 'serralheiro',
    name: 'Serralheiro',
    icon: '🔐',
    metaTitle: 'Serralheiro em {city} : Abertura de Portas e Fechaduras | VITFIX',
    metaDesc: 'Serralheiro profissional em {city}. Abertura de portas fechadas, mudança de fechaduras, cofres, portões. Disponível 24h. Orçamento grátis.',
    heroTitle: 'Serralheiro em {city}',
    heroSubtitle: 'Ficou fechado fora de casa? Precisa de mudar a fechadura? Os nossos serralheiros intervêm rapidamente em {city}, 24 horas por dia.',
    features: [
      'Abertura de portas sem danos',
      'Mudança e substituição de fechaduras',
      'Instalação de fechaduras de segurança',
      'Reparação e manutenção de fechaduras',
      'Abertura e reparação de cofres',
      'Instalação de fechaduras de alta segurança',
      'Duplicação de chaves',
      'Portões e automatismos',
    ],
    urgencyText: 'Fechado fora de casa? Fechadura partida? Ligue agora: serralheiro disponível 24h em {city}.',
    problemsWeSolve: [
      'Fechado fora de casa ou do carro',
      'Chave partida na fechadura',
      'Fechadura avariada ou bloqueada',
      'Porta batida sem chave',
      'Necessidade de trocar fechadura após assalto',
      'Portão automático avariado',
    ],
    faqs: [
      { question: 'Quanto custa chamar um serralheiro?', answer: 'O preço depende do trabalho (abertura de uma porta, substituição de uma fechadura), do tipo de fechadura, das peças e da hora da intervenção: à noite e ao fim de semana pode ser mais alto. Na VITFIX, o orçamento é gratuito e comunicado antes da intervenção.' },
      { question: 'Quanto tempo demora a abrir uma porta?', answer: 'Uma porta standard com fechadura normal pode ser aberta em 5 a 15 minutos sem danos. Portas com fechaduras de alta segurança (Mul-T-Lock, Yale, EVVA) podem demorar mais. O nosso serralheiro avalia no local e indica sempre o tempo estimado e o custo antes de avançar.' },
      { question: 'O serralheiro abre a porta sem a danificar?', answer: 'Sim, os serralheiros profissionais VITFIX utilizam técnicas não destrutivas (picking, bump key, descodificação) para abrir a maioria das fechaduras sem danos. Só em casos extremos (fechaduras muito danificadas ou bloqueadas) é necessário destruir a fechadura, o que é sempre comunicado previamente.' },
      { question: 'Posso mudar a fechadura da minha porta?', answer: 'Sim. Recomendamos mudar a fechadura quando muda de casa, após um assalto ou uma tentativa de assalto, quando perde a chave ou simplesmente por segurança. Os nossos serralheiros instalam fechaduras certificadas de classe 3 e 4, com certificação europeia, em qualquer tipo de porta.' },
    ],
    urgency: {
      metaTitle: 'Serralheiro Urgente em {city} : Abertura de Portas 24h | VITFIX',
      metaDesc: 'Serralheiro urgente em {city}: fechado fora de casa, chave partida, porta bloqueada. Intervenção rápida 24h, 7 dias por semana. Ligue agora!',
      heroTitle: 'Serralheiro Urgente em {city}',
      heroSubtitle: 'Emergência de serralharia em {city}? Os nossos serralheiros intervêm em menos de 30 minutos, 24 horas por dia, incluindo fins de semana e feriados.',
      immediateSteps: [
        'Mantenha a calma, não force a porta ou a fechadura',
        'Verifique se há outra entrada disponível (janela, porta traseira)',
        'Tenha à mão o seu documento de identificação para mostrar ao serralheiro',
        'Avise um vizinho se necessário',
        'Não tente abrir a porta com objetos improvisados (pode danificar a fechadura)',
        'Ligue para a VITFIX, estamos disponíveis 24h',
      ],
      whenToCall: [
        'Fechado fora de casa ou do escritório',
        'Chave partida dentro da fechadura',
        'Fechadura bloqueada ou avariada',
        'Porta batida acidentalmente (sem chave)',
        'Após tentativa de arrombamento',
        'Portão elétrico bloqueado',
      ],
      avgResponseTime: '15 a 30 minutos',
      availableSchedule: '24 horas por dia, 7 dias por semana',
    },
  },
  {
    slug: 'telhador',
    name: 'Telhado e Cobertura',
    icon: '🏠',
    metaTitle: 'Telhador em {city} : Reparação e Impermeabilização de Telhados | VITFIX',
    metaDesc: 'Telhador profissional em {city}. Reparação de telhas, impermeabilização, limpeza e manutenção de coberturas. Orçamento grátis. Profissionais verificados.',
    heroTitle: 'Telhador em {city}',
    heroSubtitle: 'Especialistas em reparação e manutenção de telhados em {city}. Telhas partidas, infiltrações, impermeabilização: resolução rápida e duradoura.',
    features: [
      'Reparação e substituição de telhas',
      'Impermeabilização de coberturas',
      'Limpeza e desobstrução de caleiras',
      'Instalação de rufos e remates',
      'Reparação de telhados planos e inclinados',
      'Deteção e reparação de infiltrações',
      'Tratamento e pintura de telhados',
      'Isolamento térmico de coberturas',
    ],
    urgencyText: 'Infiltração no telhado? Não espere, a água pode danificar toda a estrutura. Intervenção urgente disponível.',
    problemsWeSolve: [
      'Infiltração de água pelo teto',
      'Telhas partidas ou deslocadas após tempestade',
      'Caleiras entupidas a transbordar',
      'Manchas de humidade no teto interior',
      'Musgo e vegetação no telhado',
      'Telhado plano com bolhas ou fissuras',
    ],
    faqs: [
      { question: 'Quanto custa reparar um telhado?', answer: 'O preço depende do tamanho do telhado, do tipo de telha, do estado da estrutura e do trabalho necessário: substituir algumas telhas partidas, impermeabilizar um telhado plano ou substituir a cobertura. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Com que frequência devo fazer manutenção ao telhado?', answer: 'Recomendamos uma inspeção anual do telhado, preferencialmente no outono antes das chuvas. Após tempestades fortes é sempre boa ideia verificar o estado das telhas. A limpeza de caleiras deve ser feita pelo menos uma vez por ano para evitar entupimentos e infiltrações.' },
      { question: 'O que fazer quando a água começa a infiltrar-se pelo telhado?', answer: 'Coloque imediatamente recipientes para recolher a água e proteja os móveis e o pavimento. Localize a zona de infiltração no interior (mancha no teto) e assinale-a. Evite subir ao telhado sem equipamento de segurança. Contacte um telhador profissional VITFIX o mais rapidamente possível para evitar danos estruturais.' },
      { question: 'Qual é o tipo de telha mais durável?', answer: 'As telhas cerâmicas (barro) e as telhas de betão têm uma durabilidade de 40 a 80 anos se bem mantidas. As telhas de ardósia podem durar mais de 100 anos. Para telhados planos, as membranas de PVC e betuminosas de alta qualidade têm garantias de 20 a 25 anos. O nosso telhador recomenda a melhor solução para cada situação.' },
    ],
    urgency: {
      metaTitle: 'Telhador Urgente em {city} : Reparação de Infiltrações 24h | VITFIX',
      metaDesc: 'Telhado com infiltração urgente em {city}? Telhas partidas, cobertura danificada após tempestade? Telhador disponível rapidamente. Orçamento imediato.',
      heroTitle: 'Telhador Urgente em {city}',
      heroSubtitle: 'Tempestade danificou o seu telhado? Infiltração ativa no interior? Os nossos telhadores intervêm com urgência em {city} para proteger a sua casa.',
      immediateSteps: [
        'Afaste-se das zonas com risco de queda de materiais',
        'Coloque recipientes para recolher a água que entra',
        'Proteja móveis e equipamentos com plásticos',
        'Documente os danos com fotos para o seguro',
        'Contacte o seu seguro habitação para reportar os danos',
        'Ligue para a VITFIX para intervenção urgente em {city}',
      ],
      whenToCall: [
        'Infiltração ativa com água a entrar em casa',
        'Telhas arrancadas ou partidas após tempestade',
        'Caleira partida ou deslocada',
        'Telhado plano com bolha de água (risco de cedência)',
        'Ruídos na cobertura durante o vento',
        'Manchas de humidade que crescem rapidamente no teto',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, resposta urgente no próprio dia',
    },
  },
  {
    slug: 'vidraceiro',
    name: 'Vidraceiro',
    icon: '🪟',
    metaTitle: 'Vidraceiro em {city} : Substituição de Vidros e Janelas | VITFIX',
    metaDesc: 'Vidraceiro profissional em {city}. Substituição de vidros partidos, instalação de vidro duplo, espelhos, claraboias. Intervenção rápida. Orçamento grátis.',
    heroTitle: 'Vidraceiro em {city}',
    heroSubtitle: 'Vidro partido? Janela com condensação? Os nossos vidraceiros substituem e instalam vidros de todos os tipos em {city} com rapidez e profissionalismo.',
    features: [
      'Substituição de vidros partidos (urgência)',
      'Instalação de vidro duplo e vidro triplo',
      'Substituição de vidros com isolamento acústico',
      'Instalação de espelhos',
      'Reparação de claraboias',
      'Vidros laminados e de segurança',
      'Corte e instalação de vidros à medida',
      'Substituição de perfis e vedantes de janelas',
    ],
    urgencyText: 'Vidro partido? Frio em casa ou falta de segurança? Chamamos um vidraceiro com urgência em {city}.',
    problemsWeSolve: [
      'Vidro partido por acidente ou vandalismo',
      'Condensação entre os vidros (vidro duplo danificado)',
      'Janela que não isola (frio e ruído)',
      'Espelho partido ou deslocado',
      'Claraboia com infiltração ou vidro rachado',
      'Necessidade de substituir vidros simples por vidro duplo',
    ],
    faqs: [
      { question: 'Quanto custa substituir um vidro?', answer: 'O preço depende do tamanho e do tipo de vidro (simples, duplo, laminado, temperado, acústico) e do caixilho. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Vale a pena trocar vidro simples por vidro duplo?', answer: 'Sim, o vidro duplo (janela com duas folhas de vidro separadas por câmara de ar) reduz as perdas de calor em 50% e melhora significativamente o isolamento acústico. Em Portugal, os gastos de aquecimento e arrefecimento podem reduzir-se em 20 a 30%. O investimento recupera-se tipicamente em 5 a 8 anos através da poupança energética.' },
      { question: 'Porque há condensação entre os vidros de uma janela de vidro duplo?', answer: 'A condensação entre os vidros significa que a câmara de árgon ou de ar ficou comprometida: o vedante periférico falhou e a humidade entrou. Neste caso, o vidro duplo tem de ser substituído; não é possível reparar. O nosso vidraceiro substitui apenas o painel de vidro, mantendo o caixilho existente se estiver em boas condições.' },
      { question: 'Fazem substituição de vidros ao fim de semana?', answer: 'Sim, especialmente em situações de urgência (vidro partido com risco de segurança). Para substituições programadas, trabalhamos de segunda a sábado. Em caso de vandalismo ou acidente, podemos colocar um painel temporário de proteção imediatamente e agendar a substituição definitiva para o dia seguinte.' },
    ],
    urgency: {
      metaTitle: 'Vidraceiro Urgente em {city} : Vidro Partido 24h | VITFIX',
      metaDesc: 'Vidro partido urgente em {city}? Janela partida por vandalismo ou acidente? Vidraceiro disponível rapidamente. Painel provisório e substituição definitiva.',
      heroTitle: 'Vidraceiro Urgente em {city}',
      heroSubtitle: 'Vidro partido em {city}? Os nossos vidraceiros intervêm com urgência para proteger a sua propriedade com um painel provisório e proceder à substituição definitiva.',
      immediateSteps: [
        'Afaste-se dos vidros partidos: os cacos podem causar cortes graves',
        'Use luvas e calçado fechado para apanhar os cacos',
        'Proteja a abertura com cartão ou plástico resistente',
        'Se foi vandalismo, apresente queixa na PSP antes da intervenção',
        'Tire fotos dos danos para o seguro',
        'Contacte a VITFIX para intervenção urgente em {city}',
      ],
      whenToCall: [
        'Vidro partido que expõe o interior ao tempo ou a intrusos',
        'Janela partida após tempestade ou granizo',
        'Vandalismo: vidro da montra ou da entrada partido',
        'Claraboia com vidro rachado ou partido',
        'Espelho de grande dimensão a ceder da parede',
        'Porta de vidro partida',
      ],
      avgResponseTime: '2 a 4 horas',
      availableSchedule: '7 dias por semana para urgências',
    },
  },
  {
    slug: 'azulejador',
    name: 'Azulejador e Ladrilhador',
    icon: '🏗️',
    metaTitle: 'Azulejador em {city} : Colocação de Azulejos e Ladrilhos | VITFIX',
    metaDesc: 'Azulejador profissional em {city}. Colocação de azulejos, ladrilhos, mosaicos para casas de banho, cozinhas e terraços. Orçamento grátis.',
    heroTitle: 'Azulejador em {city}',
    heroSubtitle: 'Especialistas em colocação de azulejos e ladrilhos em {city}. Casas de banho, cozinhas, terraços e pavimentos, com acabamento cuidado.',
    features: [
      'Colocação de azulejos para paredes de casa de banho',
      'Assentamento de ladrilhos em pavimentos interiores e exteriores',
      'Colocação de mosaicos e pedra natural',
      'Reparação de azulejos partidos ou descolados',
      'Revestimento de terraços e varandas',
      'Colocação de bases de duche e banheiras',
      'Preenchimento e impermeabilização de juntas',
      'Remoção de revestimentos antigos',
    ],
    urgencyText: 'Azulejos a cair, ladrilhos soltos ou base de duche com fuga? Reparação urgente em {city} para evitar infiltrações e quedas.',
    problemsWeSolve: [
      'Azulejos partidos ou fissurados',
      'Azulejos descolados (a cair)',
      'Juntas escuras e difíceis de limpar',
      'Casa de banho ou cozinha a precisar de renovação',
      'Pavimento exterior com ladrilhos partidos',
      'Infiltrações através de juntas danificadas',
    ],
    faqs: [
      { question: 'Quanto custa colocar azulejos por m²?', answer: 'O preço por m² depende do formato e do tipo de azulejo, da complexidade do padrão, da preparação da superfície e da remoção do revestimento antigo; o próprio azulejo varia muito conforme a qualidade. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Quanto tempo demora a azulejar uma casa de banho?', answer: 'Uma casa de banho pequena a média (5 a 10 m²) demora entre 3 e 5 dias para paredes e pavimento completos, incluindo o tempo de cura da cola e do betume das juntas. Casas de banho maiores ou com azulejos especiais (grandes formatos, mármore) podem demorar 1 a 2 semanas.' },
      { question: 'Que azulejo escolher para o exterior?', answer: 'Para terraços e varandas use sempre azulejos com classe R10 ou superior (antiderrapante) e adequados a uso exterior (resistentes ao gelo se necessário). O grés porcelânico é a melhor opção: muito resistente, impermeável e disponível em grandes formatos que imitam madeira ou pedra natural.' },
      { question: 'Posso colocar azulejos novos por cima dos antigos?', answer: 'Em alguns casos sim, se o revestimento antigo estiver firme, nivelado e em boas condições. No entanto, isso aumenta a espessura da parede ou do pavimento e pode causar problemas com portas e rodapés. O nosso azulejador avalia sempre no local e recomenda a melhor opção para o seu caso.' },
    ],
    urgency: {
      metaTitle: 'Azulejador Urgente em {city} : Reparação de Azulejos | VITFIX',
      metaDesc: 'Azulejos partidos ou a cair em {city}? Infiltração por juntas danificadas? Reparação urgente de azulejos e ladrilhos. Profissionais verificados.',
      heroTitle: 'Azulejador Urgente em {city}',
      heroSubtitle: 'Azulejos descolados com risco de queda? Infiltração ativa por juntas partidas? Os nossos azulejadores intervêm rapidamente em {city}.',
      immediateSteps: [
        'Se um azulejo da parede estiver a ceder, sinalize a área com fita',
        'Não puxe os azulejos soltos, podem partir e criar cacos perigosos',
        'Se houver infiltração, coloque proteção no pavimento abaixo',
        'Documente os danos com fotos',
        'Evite utilizar a zona afetada até à reparação',
        'Contacte a VITFIX para avaliação e reparação urgente em {city}',
      ],
      whenToCall: [
        'Azulejos a cair da parede ou ladrilhos soltos no pavimento',
        'Infiltração ativa através de juntas partidas',
        'Azulejo partido em zona de passagem (risco de corte)',
        'Terraço com ladrilhos soltos (risco de queda)',
        'Base de duche fissurada com fuga de água',
        'Reparação urgente antes de venda ou arrendamento',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, avaliação no próprio dia',
    },
  },
  {
    slug: 'pedreiro',
    name: 'Pedreiro e Alvenaria',
    icon: '🧱',
    metaTitle: 'Pedreiro em {city} : Obras de Alvenaria e Construção | VITFIX',
    metaDesc: 'Pedreiro em {city}. Construção de muros e paredes, reparação de fachadas, betonagem, demolições interiores. Profissionais verificados. Orçamento grátis.',
    heroTitle: 'Pedreiro em {city}',
    heroSubtitle: 'Obras de alvenaria e construção em {city}. Muros, paredes, fachadas e betonagem: trabalho sólido, materiais de qualidade e profissionais experientes.',
    features: [
      'Construção e reparação de muros e paredes',
      'Reboco e estuque de paredes',
      'Reparação de fachadas exteriores',
      'Demolição interior e remoção de entulho',
      'Betonagem de pavimentos e lajes',
      'Construção de degraus e escadas',
      'Reparação de fissuras estruturais',
      'Trabalhos de betão armado',
    ],
    urgencyText: 'Fissuras na parede? Muro a ameaçar cair? Intervimos com urgência para garantir a segurança da sua propriedade.',
    problemsWeSolve: [
      'Fissuras nas paredes ou na fachada',
      'Muro com risco de colapso',
      'Rebocos a cair ou com bolhas',
      'Humidade estrutural nas paredes',
      'Necessidade de demolição de parede interior',
      'Pavimento danificado que precisa de betonagem',
    ],
    faqs: [
      { question: 'Quanto custa reparar uma fissura na parede?', answer: 'Depende da fissura. Uma fissura superficial, sem causa estrutural, repara-se com preenchimento, rede de fibra de vidro e reboco. Uma fissura estrutural exige primeiro um diagnóstico, e o custo da reparação varia muito conforme a causa. A VITFIX oferece orçamento gratuito com avaliação no local.' },
      { question: 'Posso abrir uma parede sem licença?', answer: 'A abertura de paredes não estruturais (divisórias) em obras de remodelação interior normalmente não requer licença. A demolição de paredes estruturais requer sempre projeto de engenharia e licença camarária. A remoção de paredes exteriores também requer licença. O nosso pedreiro orienta-o sobre os requisitos legais antes de avançar.' },
      { question: 'Como sei se uma fissura é estrutural?', answer: 'As fissuras superficiais são geralmente em ziguezague ou diagonais de 45° nas paredes de reboco, sem profundidade. As fissuras estruturais são verticais ou diagonais extensas, atravessam a parede de lado a lado, aumentam de tamanho ao longo do tempo, ou estão acompanhadas de outros sinais como portas que emperram ou pavimentos a ceder. Em caso de dúvida, chame um profissional.' },
      { question: 'Quanto custa rebocar uma parede?', answer: 'O preço depende da área, do estado da parede, da preparação necessária e do acabamento: os revestimentos decorativos (estanhado, marmorite) custam mais do que um reboco simples. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
    ],
    urgency: {
      metaTitle: 'Pedreiro Urgente em {city} : Reparação Estrutural Rápida | VITFIX',
      metaDesc: 'Pedreiro urgente em {city}: muro com risco de colapso, fissura estrutural, rebocos a cair. Intervenção rápida para garantir a segurança da sua propriedade.',
      heroTitle: 'Pedreiro Urgente em {city}',
      heroSubtitle: 'Muro em risco de colapso? Fissura estrutural preocupante? Rebocos a cair de fachada? Os nossos pedreiros intervêm com urgência em {city}.',
      immediateSteps: [
        'Se o muro ameaça cair, afaste pessoas e veículos da zona de risco',
        'Sinalize a área com fita de segurança',
        'Não tente reparar estruturas em risco sem equipamento adequado',
        'Se a fachada está a cair sobre a via pública, contacte a Câmara Municipal',
        'Documente os danos com fotos antes de qualquer intervenção',
        'Ligue para a VITFIX para avaliação de urgência em {city}',
      ],
      whenToCall: [
        'Muro com risco imediato de colapso',
        'Fissura estrutural nova e a crescer rapidamente',
        'Rebocos de fachada a cair sobre área pública',
        'Parede interior a abrir (separação visível)',
        'Danos estruturais após sismo ou inundação',
        'Betonagem urgente para estabilizar terreno',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, avaliação urgente no próprio dia',
    },
  },
  {
    slug: 'ar-condicionado',
    name: 'Ar Condicionado',
    icon: '❄️',
    metaTitle: 'Ar Condicionado em {city} : Instalação e Manutenção | VITFIX',
    metaDesc: 'Instalação e manutenção de ar condicionado em {city}. Split, multi-split, bomba de calor. Técnicos verificados. Orçamento grátis. Serviço 7 dias por semana.',
    heroTitle: 'Ar Condicionado em {city}',
    heroSubtitle: 'Instalação, manutenção e reparação de sistemas de ar condicionado em {city}. Split, multi-split e bomba de calor.',
    features: [
      'Instalação de ar condicionado split e multi-split',
      'Instalação de bomba de calor ar-ar e ar-água',
      'Manutenção anual preventiva',
      'Reparação de avarias de ar condicionado',
      'Limpeza e desinfeção de unidades interiores',
      'Carga de gás refrigerante (gases fluorados)',
      'Instalação de climatização em escritórios',
      'Substituição de equipamentos antigos',
    ],
    urgencyText: 'Ar condicionado avariado em dia de calor extremo? Aquecimento parado no frio? Técnico disponível para urgências em {city}.',
    problemsWeSolve: [
      'Ar condicionado que não arrefece ou não aquece',
      'Unidade interior a verter água',
      'Ar condicionado com barulho estranho',
      'Equipamento que não liga ou que se desliga sozinho',
      'Cheiro a queimado ou a mofo no ar condicionado',
      'Filtros entupidos e perda de eficiência',
    ],
    faqs: [
      { question: 'Quanto custa instalar ar condicionado?', answer: 'O preço depende do equipamento, da potência e da configuração: um split para uma divisão, um multi-split para várias divisões ou uma bomba de calor ar-água para o aquecimento central. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Com que frequência fazer manutenção ao ar condicionado?', answer: 'A manutenção anual é essencial para garantir o bom funcionamento, a eficiência energética e a qualidade do ar. Inclui limpeza dos filtros e do evaporador, verificação do gás refrigerante, controlo elétrico e limpeza do condensador exterior. Um equipamento bem mantido tem uma vida útil de 15 a 20 anos e consome 20 a 30% menos energia.' },
      { question: 'O ar condicionado pode ser usado para aquecer?', answer: 'Sim, os aparelhos de ar condicionado modernos do tipo bomba de calor (inverter) funcionam tanto em modo frio como em modo calor, com eficiências (COP) de 3 a 5, ou seja, produzem 3 a 5 vezes mais energia do que consomem. São muito mais eficientes que radiadores elétricos e mais práticos que sistemas de gás para o aquecimento de divisões individuais.' },
      { question: 'Quais as marcas de ar condicionado mais fiáveis?', answer: 'As marcas com melhor relação qualidade-preço são Daikin, Mitsubishi Electric, Fujitsu e Panasonic. Para uma gama mais económica, LG e Samsung oferecem bom desempenho. Instalamos e reparamos equipamentos de todas estas marcas. Recomendamos sempre equipamentos com inverter e classe energética A++.' },
    ],
    urgency: {
      metaTitle: 'Ar Condicionado Urgente em {city} : Reparação Rápida | VITFIX',
      metaDesc: 'Ar condicionado avariado em {city}? Verão com calor intenso, inverno sem aquecimento? Técnico disponível rapidamente para reparação urgente.',
      heroTitle: 'Ar Condicionado Urgente em {city}',
      heroSubtitle: 'Ar condicionado avariado no pico do verão ou do inverno em {city}? Os nossos técnicos intervêm rapidamente para repor o conforto.',
      immediateSteps: [
        'Desligue o equipamento no quadro elétrico se houver cheiro a queimado',
        'Se houver fuga de água, coloque um balde para recolher o líquido',
        'Verifique se o filtro está entupido (limpá-lo pode resolver o problema)',
        'Verifique se o termostato está na temperatura correta',
        'Reinicie o equipamento após 5 minutos desligado (pode resolver erros simples)',
        'Se nada resultar, contacte a VITFIX para intervenção urgente em {city}',
      ],
      whenToCall: [
        'Ar condicionado não arrefece em dia de calor extremo',
        'Aquecimento que não funciona em dia de frio intenso',
        'Fuga de água do equipamento interior',
        'Cheiro a queimado ou fumo no equipamento',
        'Barulho anormal (ranger, vibração excessiva)',
        'Equipamento que desliga sozinho em loop',
      ],
      avgResponseTime: '24 a 48 horas',
      availableSchedule: 'Segunda a sábado, urgências no próprio dia',
    },
  },
  {
    slug: 'carpinteiro',
    name: 'Carpinteiro',
    icon: '🪵',
    metaTitle: 'Carpinteiro em {city} : Marcenaria e Carpintaria | VITFIX',
    metaDesc: 'Carpinteiro em {city}. Móveis, portas, janelas, armários, soalhos de madeira. Profissionais de marcenaria verificados. Orçamento grátis.',
    heroTitle: 'Carpinteiro em {city}',
    heroSubtitle: 'Carpinteiro profissional em {city}. Móveis personalizados, armários, portas de madeira, soalhos e reparações estruturais: trabalho de qualidade em madeira.',
    features: [
      'Móveis personalizados e armários de madeira',
      'Instalação e reparação de portas de madeira',
      'Reparação e instalação de janelas de madeira',
      'Armários de cozinha e closets por medida',
      'Soalhos de madeira: instalação e reparação',
      'Estruturas de madeira para pergolados e telheiros',
      'Reparação de móveis danificados',
      'Prateleiras e móveis fixos personalizados',
    ],
    urgencyText: 'Porta partida? Móvel a reparar com urgência? Contacte um carpinteiro para reparação rápida.',
    problemsWeSolve: [
      'Móvel ou armário danificado que precisa de reparação',
      'Portas de madeira que não fecham bem ou estão empenadas',
      'Janelas de madeira com vidro partido ou caixilho apodrecido',
      'Soalho com tábuas levantadas ou a ranger',
      'Necessidade de armários ou móveis personalizados',
      'Reparação de estruturas de madeira em edifícios históricos',
    ],
    faqs: [
      { question: 'Quanto custa um armário ou móvel por medida?', answer: 'O preço depende das medidas, dos materiais e da complexidade: armários de cozinha por medida, closets e armários embutidos ou móveis de madeira maciça. O carpinteiro, também chamado marceneiro para trabalhos de acabamento, oferece orçamento gratuito com medições no local.' },
      { question: 'Quanto custa instalar uma porta de madeira?', answer: 'O preço depende do tipo de porta (simples ou de madeira maciça), dos acabamentos, das ferragens (dobradiças, fechadura) e do trabalho no vão, como um reforço. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Qual é a diferença entre carpinteiro e marceneiro?', answer: 'O carpinteiro trabalha em estruturas maiores (telhados, soalhos, varandas, estruturas de madeira). O marceneiro especializa-se em mobiliário fino e acabamentos (móveis, armários, portas, caixilhos). Muitos profissionais em Portugal dominam ambas as técnicas e chamam-se carpinteiros. Quando nos contactar, pergunte pela especialidade do profissional.' },
      { question: 'Quanto custa reparar um soalho de madeira?', answer: 'O preço depende da área, do tipo de madeira, do estado estrutural e do trabalho: reparação pontual de uma tábua, lixagem de uma divisão, substituição de uma secção com infiltração ou revestimento de madeira nova. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'É possível reparar uma porta de madeira empenada?', answer: 'Portas ligeiramente empenadas podem ser ajustadas com cintas ou reforços internos. Se o empenamento é severo, a porta pode ser substituída. Portas históricas valiosas podem ser restauradas por um marceneiro especializado. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
    ],
    urgency: {
      metaTitle: 'Carpinteiro Urgente em {city} : Reparação Rápida | VITFIX',
      metaDesc: 'Porta partida, soalho danificado ou móvel a reparar com urgência em {city}? Carpinteiro profissional para reparação rápida. Orçamento grátis.',
      heroTitle: 'Carpinteiro Urgente em {city}',
      heroSubtitle: 'Porta partida? Soalho com tábua levantada? Móvel danificado? Os nossos carpinteiros intervêm rapidamente em {city}.',
      immediateSteps: [
        'Se a porta estiver danificada, feche-a, se possível, ou coloque fita de segurança',
        'Documente o dano com fotos para o orçamento',
        'Se houver lascas ou bordos perigosos, evite o contacto direto',
        'Se uma janela tem vidro partido, não tente remover os fragmentos',
        'Verifique se há risco de infiltração se a estrutura está aberta',
        'Contacte a VITFIX para diagnóstico e reparação em {city}',
      ],
      whenToCall: [
        'Porta ou janela de madeira danificada',
        'Soalho com tábuas levantadas ou a ranger',
        'Móvel ou armário que precisa de reparação urgente',
        'Estrutura de madeira danificada após tempestade',
        'Caixilho de janela apodrecido ou infiltrações de água',
        'Trabalho de marcenaria ou personalização urgente',
      ],
      avgResponseTime: '24 a 72 horas',
      availableSchedule: 'Segunda a sábado, orçamento no próprio dia',
    },
  },
  {
    slug: 'jardineiro',
    name: 'Jardineiro e Paisagismo',
    icon: '🌿',
    metaTitle: 'Jardineiro em {city} : Manutenção Jardins e Paisagismo | VITFIX',
    metaDesc: 'Jardineiro profissional em {city}: corte de relva, poda de sebes, plantação, rega automática. Manutenção mensal ou pontual. Orçamento grátis.',
    heroTitle: 'Jardineiro em {city}: Manutenção e paisagismo',
    heroSubtitle: 'Jardineiros qualificados para todos os seus espaços verdes em {city}: corte, poda, plantação, limpeza. Disponíveis 7 dias por semana.',
    features: [
      'Corte de relva e manutenção',
      'Poda de sebes e arbustos',
      'Plantação e sementeira',
      'Instalação de rega automática',
      'Limpeza de terrenos e quintais',
      'Tratamento fitossanitário',
      'Paisagismo e design de jardins',
      'Contratos de manutenção mensal',
    ],
    urgencyText: 'Jardineiro disponível para intervenções urgentes',
    problemsWeSolve: [
      'Jardim abandonado ou descuidado',
      'Terreno por limpar',
      'Árvores e sebes demasiado crescidas',
      'Pragas e doenças nas plantas',
      'Rega manual ineficiente',
      'Preparação de jardim para venda',
      'Manutenção de espaços de condomínio',
      'Criação de jardim do zero',
    ],
    faqs: [
      { question: 'Quanto custa um jardineiro em {city}?', answer: 'O preço de um jardineiro em {city} depende do tipo de trabalho, da área do jardim e da frequência, de uma intervenção pontual a uma manutenção mensal. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Fazem contratos de manutenção?', answer: 'Sim, muitos jardineiros VITFIX oferecem contratos mensais ou quinzenais para manutenção regular do jardim, com preço fixo.' },
      { question: 'Quando é a melhor época para podar sebes?', answer: 'A poda de sebes em Portugal faz-se idealmente no final do inverno (fevereiro-março) e no verão (julho-agosto). Evitar podar durante a nidificação de aves (abril-junho).' },
      { question: 'Instalam rega automática?', answer: 'Sim, os nossos jardineiros instalam sistemas de rega automática (gota a gota, aspersores, programadores) adaptados ao seu jardim.' },
    ],
    urgency: {
      metaTitle: 'Jardineiro Urgente em {city} : Limpeza de Terrenos | VITFIX',
      metaDesc: 'Jardineiro para intervenções urgentes em {city}: limpeza pós-tempestade, árvore caída, terreno a limpar. Orçamento rápido.',
      heroTitle: 'Jardineiro urgente em {city}',
      heroSubtitle: 'Intervenção rápida para limpeza de terrenos e situações urgentes de jardinagem.',
      immediateSteps: [
        'Avaliar se existe perigo imediato (árvore instável)',
        'Fotografar os danos',
        'Não tentar cortar ramos grandes sozinho',
        'Contactar a VITFIX para intervenção rápida',
        'Se necessário, contactar bombeiros (112)',
        'Guardar registos para seguro',
      ],
      whenToCall: [
        'Árvore caída após tempestade',
        'Ramos a ameaçar estrutura ou viaturas',
        'Limpeza urgente de terreno para obra',
        'Preparação rápida de jardim para evento',
        'Inundação por rega avariada',
        'Praga severa a destruir plantação',
      ],
      avgResponseTime: '24-48h',
      availableSchedule: 'Seg–Sáb, 7h–19h',
    },
  },
  {
    slug: 'limpeza-espacos',
    name: 'Limpeza e Remoção de Entulho',
    icon: '🗑️',
    metaTitle: 'Limpeza e Remoção de Entulho em {city} : Despejos e Limpezas | VITFIX',
    metaDesc: 'Limpeza de espaços e remoção de entulho em {city}: despejo de casas, caves, garagens. Remoção de resíduos de obra. Orçamento grátis.',
    heroTitle: 'Limpeza e remoção de entulho em {city}',
    heroSubtitle: 'Profissionais para despejo de casas, remoção de entulho de obra, limpeza de caves e garagens em {city}.',
    features: [
      'Despejo de casas e apartamentos',
      'Remoção de entulho de obra',
      'Limpeza de caves e garagens',
      'Limpeza pós-obra',
      'Remoção de monos e eletrodomésticos',
      'Transporte a centro de reciclagem',
      'Limpeza de terrenos',
      'Despejo por herança ou mudança',
    ],
    urgencyText: 'Despejo urgente, entulho a bloquear a passagem ou lixo com risco sanitário? Intervenção urgente em {city} para limpeza e remoção.',
    problemsWeSolve: [
      'Casa cheia de objetos a despejar',
      'Entulho de obra a remover',
      'Cave ou garagem a limpar',
      'Herança com despejo necessário',
      'Mudança com resíduos a eliminar',
      'Terreno com lixo acumulado',
      'Eletrodomésticos velhos a descartar',
      'Limpeza após a saída do inquilino',
    ],
    faqs: [
      { question: 'Quanto custa um despejo de casa em {city}?', answer: 'O preço de um despejo em {city} depende do volume, da acessibilidade e do tipo de resíduos. Orçamento grátis após visita.' },
      { question: 'Fazem separação e reciclagem?', answer: 'Sim, todos os nossos profissionais fazem separação de resíduos e transporte a centros de reciclagem autorizados, conforme a legislação portuguesa.' },
      { question: 'Quanto tempo demora um despejo?', answer: 'Um despejo de apartamento T2 demora em média 4-6 horas. Casas maiores ou com muito conteúdo podem necessitar de 1-2 dias.' },
      { question: 'Removem entulho de obra?', answer: 'Sim, removemos todo o tipo de entulho de obra: caliça, azulejo partido, madeira, ferro, gesso. Transporte a aterro autorizado incluído.' },
    ],
    urgency: {
      metaTitle: 'Remoção Urgente de Entulho em {city} | VITFIX',
      metaDesc: 'Remoção urgente de entulho e despejo rápido em {city}. Resposta em 24-48h.',
      heroTitle: 'Remoção urgente de entulho em {city}',
      heroSubtitle: 'Intervenção rápida para remoção de entulho e despejo urgente.',
      immediateSteps: [
        'Identificar o volume de resíduos',
        'Verificar acessibilidade para camião',
        'Separar objetos de valor a manter',
        'Contactar a VITFIX para orçamento rápido',
        'Verificar regulamento do condomínio',
        'Fotografar o espaço antes do despejo',
      ],
      whenToCall: [
        'Despejo urgente antes de mudança',
        'Entulho de obra a bloquear passagem',
        'Herança com prazo legal de despejo',
        'Limpeza para nova obra que vai começar',
        'Inquilino saiu e deixou pertences',
        'Lixo acumulado com risco sanitário',
      ],
      avgResponseTime: '24-48h',
      availableSchedule: 'Seg–Sáb, 7h–19h',
    },
  },
  {
    slug: 'poda-arvores',
    name: 'Poda e Abate de Árvores',
    icon: '🌲',
    metaTitle: 'Poda e Abate de Árvores em {city} : Remoção de Cepos | VITFIX',
    metaDesc: 'Poda, abate e remoção de árvores em {city}. Profissionais verificados, com equipamento adequado. Remoção de cepos, limpeza de terrenos.',
    heroTitle: 'Poda e abate de árvores em {city}',
    heroSubtitle: 'Poda controlada, abate seguro e remoção de cepos em {city}.',
    features: [
      'Poda de formação e manutenção',
      'Abate controlado de árvores',
      'Remoção de cepos e raízes',
      'Limpeza pós-abate',
      'Poda em altura com plataforma',
      'Tratamento fitossanitário',
      'Desramação e destronca',
      'Relatório técnico para a câmara municipal',
    ],
    urgencyText: 'Intervenção urgente para árvores em risco de queda',
    problemsWeSolve: [
      'Árvore a ameaçar estrutura',
      'Ramos sobre telhado ou viaturas',
      'Árvore doente ou morta',
      'Raízes a danificar pavimento',
      'Copa a impedir passagem de luz',
      'Árvore danificada após tempestade',
      'Terreno com vegetação densa',
      'Limpeza florestal',
    ],
    faqs: [
      // Corrigé le 21/10/2026 : il n'existe pas d'autorisation municipale générale pour abattre un arbre privé (DL 169/2001,
      // DL 123/2015, Lei 53/2012, Lei 59/2021) ; « os nossos profissionais tratam da burocracia » n'était pas confirmé.
      { question: 'Preciso de autorização para cortar uma árvore?', answer: 'Depende da árvore e do local. Sobreiros e azinheiras precisam de autorização do ICNF. Para abater, desramar ou transportar pinheiros e outras coníferas hospedeiras do nemátodo da madeira do pinheiro é obrigatório o manifesto de abate (MADC) na plataforma do ICNF. Árvores classificadas de interesse público, árvores do domínio municipal e espécies protegidas também precisam de autorização, e algumas câmaras têm regras próprias. Derrubar árvores de alto porte ou em maciço para construir, ou para dar ao terreno um uso que não seja só agrícola, pecuário, florestal ou mineiro, precisa de licença da câmara (ou de comunicação prévia num loteamento ou plano de pormenor que já o preveja). Fora destes casos, numa árvore comum de um terreno privado não há em regra autorização a pedir: na dúvida, confirme com a câmara do concelho.' },
      { question: 'Quanto custa podar uma árvore?', answer: 'O preço depende do porte da árvore, do acesso e do trabalho: uma poda não custa o mesmo que um abate completo com remoção do cepo. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Fazem poda em altura?', answer: 'Sim, os nossos profissionais fazem poda em altura com equipamento adequado: plataforma elevatória, equipamento de escalada e arnês de segurança.' },
      { question: 'Removem o cepo da árvore?', answer: 'Sim, fazemos remoção de cepos com fresadora de cepos ou escavação manual. O terreno fica pronto para nova plantação ou pavimentação.' },
    ],
    urgency: {
      metaTitle: 'Árvore Caída Urgente em {city} : Remoção Rápida | VITFIX',
      metaDesc: 'Remoção urgente de árvore caída em {city}. Intervenção rápida após tempestade. Equipamento profissional.',
      heroTitle: 'Árvore caída, intervenção urgente em {city}',
      heroSubtitle: 'Remoção rápida de árvores caídas ou em risco após tempestade.',
      immediateSteps: [
        'Afastar-se da zona de perigo',
        'Contactar os bombeiros se houver risco imediato (112)',
        'Fotografar e documentar os danos',
        'Contactar a VITFIX para remoção',
        'Avisar vizinhos se necessário',
        'Contactar seguro se houver danos materiais',
      ],
      whenToCall: [
        'Árvore caída sobre estrada ou veículo',
        'Ramos a ameaçar telhado ou fachada',
        'Árvore inclinada após tempestade',
        'Ramos partidos pendentes (risco de queda)',
        'Bloqueio de acesso por vegetação',
        'Perigo para peões ou trânsito',
      ],
      avgResponseTime: '4-12h',
      availableSchedule: '24h, 7 dias por semana (urgências)',
    },
  },
  {
    slug: 'limpeza-condominio',
    name: 'Limpeza de Condomínio',
    icon: '🏢',
    metaTitle: 'Limpeza de Condomínio em {city} : Partes Comuns e Garagens | VITFIX',
    metaDesc: 'Limpeza de partes comuns de condomínio em {city}: escadas, halls, garagens, pátios. Contratos mensais, faturação ao administrador.',
    heroTitle: 'Limpeza de condomínio em {city}',
    heroSubtitle: 'Profissionais especializados na limpeza de partes comuns: escadas, halls, garagens e espaços exteriores em {city}.',
    features: [
      'Limpeza de escadas e halls',
      'Limpeza de garagens e estacionamentos',
      'Limpeza de pátios e jardins',
      'Lavagem de fachadas',
      'Recolha de lixo e reciclagem',
      'Desinfeção de espaços comuns',
      'Limpeza de elevadores',
      'Contratos de manutenção mensal',
    ],
    urgencyText: 'Inundação nas partes comuns, desinfeção urgente ou empresa que abandonou o contrato? Intervenção urgente em {city} e limpeza regular com contrato mensal.',
    problemsWeSolve: [
      'Escadas sujas ou mal mantidas',
      'Garagem com lixo acumulado',
      'Fachada com manchas ou musgo',
      'Administrador sem empresa de limpeza',
      'Mudança de empresa de limpeza',
      'Limpeza após obra no condomínio',
      'Desinfeção sanitária urgente',
      'Espaços verdes sem manutenção',
    ],
    faqs: [
      { question: 'Quanto custa a limpeza de um condomínio?', answer: 'O preço depende da dimensão do prédio e do número de frações, da frequência (por exemplo, limpeza semanal das escadas) e dos espaços incluídos, como a garagem e os espaços exteriores. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Fazem contratos com faturação ao administrador?', answer: 'Sim, emitimos fatura mensal ao condomínio ou ao administrador. Relatório de limpeza disponível.' },
      { question: 'Com que frequência devem ser limpas as escadas?', answer: 'Recomendamos limpeza semanal para condomínios residenciais e 2-3 vezes por semana para edifícios com muito movimento.' },
      { question: 'Limpam também as garagens?', answer: 'Sim, fazemos limpeza e lavagem de garagens, incluindo remoção de óleo, varrimento e lavagem à pressão.' },
    ],
    urgency: {
      metaTitle: 'Limpeza Urgente Condomínio em {city} | VITFIX',
      metaDesc: 'Limpeza urgente de partes comuns em {city}: desinfeção, limpeza pós-obra, situações sanitárias.',
      heroTitle: 'Limpeza urgente de condomínio em {city}',
      heroSubtitle: 'Intervenção rápida para situações de limpeza urgente em condomínio.',
      immediateSteps: [
        'Contactar o administrador do condomínio',
        'Identificar a área que necessita de limpeza urgente',
        'Documentar com fotografias',
        'Contactar a VITFIX para orçamento rápido',
        'Isolar a área se necessário',
        'Informar os condóminos',
      ],
      whenToCall: [
        'Inundação nas partes comuns',
        'Desinfeção urgente (praga, contaminação)',
        'Limpeza após obra ou sinistro',
        'Empresa anterior que abandonou o contrato',
        'Acumulação de lixo nas áreas comuns',
        'Preparação para assembleia ou vistoria',
      ],
      avgResponseTime: '24-48h',
      availableSchedule: 'Seg–Sáb, 7h–19h',
    },
  },
  {
    slug: 'estores-portoes',
    name: 'Estores e Portões Automáticos',
    icon: '🪟',
    metaTitle: 'Reparação Estores e Portões em {city} : Instalação e Manutenção | VITFIX',
    metaDesc: 'Reparação e instalação de estores e portões automáticos em {city}. Estores elétricos, portões de garagem, grades de segurança. Orçamento grátis.',
    heroTitle: 'Estores e portões automáticos em {city}',
    heroSubtitle: 'Reparação, instalação e manutenção de estores, portões automáticos e grades em {city}.',
    features: [
      'Reparação de estores manuais e elétricos',
      'Instalação de estores novos',
      'Motorização de estores',
      'Reparação de portões de garagem',
      'Instalação de portões automáticos',
      'Grades de segurança',
      'Mosquiteiras e redes',
      'Manutenção preventiva',
    ],
    urgencyText: 'Reparação urgente de estores e portões',
    problemsWeSolve: [
      'Estore bloqueado ou partido',
      'Portão de garagem avariado',
      'Motor de estore queimado',
      'Lâminas de estore danificadas',
      'Portão que não abre/fecha',
      'Comando de portão sem funcionar',
      'Estore que não sobe',
      'Grades de segurança a instalar',
    ],
    faqs: [
      { question: 'Quanto custa reparar um estore?', answer: 'O preço da reparação de um estore em {city} depende do problema (fita, mola, lâminas) e do tipo de estore; a motorização de um estore existente orça-se à parte. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.' },
      { question: 'Fazem motorização de estores antigos?', answer: 'Sim, é possível motorizar a maioria dos estores de caixa existentes. O técnico avalia a viabilidade e instala um motor tubular com comando.' },
      { question: 'Reparam portões automáticos de garagem?', answer: 'Sim, reparamos todos os tipos (basculantes, seccionados, de correr), incluindo motor, calhas, molas, comandos e automatismos.' },
      { question: 'Quanto tempo demora uma reparação?', answer: 'Reparação simples de estore: 30 minutos a 1 hora. Substituição de motor ou portão: meio dia a 1 dia, dependendo do tipo.' },
    ],
    urgency: {
      metaTitle: 'Estore Partido Urgente em {city} : Reparação Rápida | VITFIX',
      metaDesc: 'Reparação urgente de estore partido ou portão bloqueado em {city}. Intervenção rápida.',
      heroTitle: 'Estore partido ou portão bloqueado em {city}',
      heroSubtitle: 'Reparação urgente de estores e portões, intervenção rápida.',
      immediateSteps: [
        'Não forçar o mecanismo',
        'Verificar se o problema é elétrico (disjuntor)',
        'Se o portão estiver bloqueado na posição aberta, proteger o acesso',
        'Contactar a VITFIX para reparação urgente',
        'Se estore exterior, verificar condições meteorológicas',
        'Documentar o problema com foto',
      ],
      whenToCall: [
        'Estore bloqueado aberto (segurança)',
        'Portão de garagem que não fecha',
        'Motor de estore a fazer ruído anormal',
        'Estore caído ou desprendido',
        'Comando de portão inoperante',
        'Urgência por condições meteorológicas',
      ],
      avgResponseTime: '4-24h',
      availableSchedule: 'Seg–Sáb, 8h–20h',
    },
  },
]

// ============================================================
// Generate all page combinations (slug format: service-city)
// ============================================================

export interface PageCombo {
  slug: string
  service: ServiceData
  city: CityData
  nearbyCities: CityData[]
}

export function getAllPageCombos(): PageCombo[] {
  return SERVICES.flatMap(service =>
    CITIES.map(city => ({
      slug: `${service.slug}-${city.slug}`,
      service,
      city,
      nearbyCities: city.nearby
        .map(ns => CITIES.find(c => c.slug === ns))
        .filter((c): c is CityData => !!c),
    }))
  )
}

export function getPageCombo(slug: string): PageCombo | undefined {
  return getAllPageCombos().find(p => p.slug === slug)
}

// ============================================================
// Urgency page combos (same structure, different slug pattern)
// URL: /pt/urgencia/canalizador-urgente-marco-de-canaveses/
// ============================================================

export function getAllUrgencyCombos(): PageCombo[] {
  return SERVICES.flatMap(service =>
    CITIES.map(city => ({
      slug: `${service.slug}-urgente-${city.slug}`,
      service,
      city,
      nearbyCities: city.nearby
        .map(ns => CITIES.find(c => c.slug === ns))
        .filter((c): c is CityData => !!c),
    }))
  )
}

export function getUrgencyCombo(slug: string): PageCombo | undefined {
  return getAllUrgencyCombos().find(p => p.slug === slug)
}

// ============================================================
// BLOG ARTICLES - Problem-based content for SEO
// ============================================================

export const BLOG_ARTICLES: BlogArticle[] = [
  {
    slug: 'curto-circuito-o-que-fazer',
    title: 'Curto-Circuito em Casa: O Que Fazer?',
    metaTitle: 'Curto-Circuito em Casa: O Que Fazer e Como Resolver | VITFIX',
    metaDesc: 'O que fazer quando há um curto-circuito em casa? Saiba como agir em segurança, identificar a causa e quando chamar um eletricista profissional.',
    category: 'eletricidade',
    icon: '⚡',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'Um curto-circuito é uma das avarias elétricas mais comuns e potencialmente perigosas em casa. Pode causar o disparo dos disjuntores, deixar divisões sem eletricidade, ou até provocar um incêndio. Saiba como reagir de forma segura, identificar as causas e prevenir futuros incidentes.',
    sections: [
      {
        heading: 'O que é um curto-circuito?',
        content: 'Um curto-circuito ocorre quando a corrente elétrica segue um caminho não previsto, geralmente devido a um contacto direto entre dois condutores (fase e neutro) ou a um isolamento danificado. Isto provoca um pico súbito de corrente, podendo atingir centenas de amperes em milissegundos, que faz disparar as proteções do quadro elétrico. Em instalações sem proteções adequadas, este pico pode gerar calor suficiente para derreter condutores e iniciar um incêndio. É por isso que um quadro elétrico moderno e bem dimensionado é essencial para a segurança de qualquer habitação.',
      },
      {
        heading: 'Tipos de curto-circuito',
        content: 'Existem vários tipos de curto-circuito. O curto-circuito franco ocorre quando dois condutores entram em contacto direto, provocando um disparo imediato do disjuntor: é o mais fácil de detetar. O curto-circuito intermitente acontece quando o contacto entre condutores é esporádico, por exemplo devido a um cabo mal fixado que se move com vibrações ou vento. Este tipo é mais difícil de diagnosticar porque o problema aparece e desaparece. O curto-circuito por defeito de isolamento ocorre quando o isolamento dos cabos se deteriora com o tempo, a humidade ou o calor, permitindo fugas de corrente para a terra. Neste caso, é o diferencial (e não o disjuntor) que dispara.',
      },
      {
        heading: 'O que fazer imediatamente?',
        content: 'Primeiro, mantenha a calma. Se o disjuntor geral disparou, não tente religá-lo de imediato. Siga estes passos: desligue todos os aparelhos elétricos das tomadas e apague todos os interruptores. Verifique se há algum cheiro a queimado, fumo, ou marcas escuras em tomadas ou interruptores. Se tudo parecer normal, tente religar o disjuntor geral. Se o disjuntor se mantiver ligado, ligue os circuitos um a um para identificar qual está com problema. Se voltar a disparar imediatamente ao religar, o problema está na instalação fixa e precisa de um eletricista profissional. Nunca tente contornar ou bloquear um disjuntor que dispara: ele está a proteger a sua casa de um perigo real.',
      },
      {
        heading: 'Causas mais comuns em casas portuguesas',
        content: 'As causas mais frequentes de curto-circuito incluem cabos elétricos danificados ou envelhecidos, o que é particularmente comum em casas com mais de 30 anos no Norte de Portugal, onde muitas instalações nunca foram atualizadas. Aparelhos eletrodomésticos defeituosos, especialmente máquinas de lavar, esquentadores elétricos e aquecedores, são outra causa frequente. Tomadas ou interruptores danificados pela humidade, um problema recorrente na região do Tâmega e Sousa devido ao clima húmido, também provocam curtos-circuitos. Infiltrações de água que atingem a instalação elétrica são particularmente perigosas. A sobrecarga de circuitos, quando se ligam demasiados aparelhos de alta potência num mesmo circuito, pode danificar os condutores ao longo do tempo. Extensões e tomadas múltiplas em cascata são uma causa frequente mas evitável.',
      },
      {
        heading: 'Perigos de um curto-circuito não resolvido',
        content: 'Ignorar um curto-circuito, mesmo que intermitente, pode ter consequências graves. O risco mais sério é o incêndio elétrico: segundo dados dos bombeiros portugueses, os incêndios de origem elétrica representam uma parte significativa dos incêndios domésticos. Um curto-circuito repetido pode danificar progressivamente a cablagem dentro das paredes, tornando a reparação mais complexa e dispendiosa. Há também risco de eletrocussão se o diferencial não atuar corretamente, especialmente em instalações antigas sem ligação à terra. Os aparelhos eletrodomésticos ligados durante um curto-circuito podem sofrer danos permanentes nos seus componentes eletrónicos.',
      },
      {
        heading: 'Quanto custa reparar um curto-circuito?',
        content: 'O custo de reparação depende da causa e da complexidade: um diagnóstico elétrico, a substituição de uma tomada ou de um interruptor danificado, a reparação ou substituição de um troço de cablagem (conforme o comprimento e a acessibilidade) ou, nos casos mais graves, a substituição do quadro elétrico por um quadro moderno com todas as proteções. Na VITFIX, o orçamento é sempre gratuito e sem compromisso.',
      },
      {
        heading: 'Prevenção: como evitar curtos-circuitos',
        content: 'A melhor forma de prevenir curtos-circuitos é manter a instalação elétrica em bom estado. Faça uma inspeção profissional a cada 10 anos, ou sempre que fizer obras. Evite utilizar extensões e adaptadores múltiplos em permanência: se precisa de mais tomadas, peça a instalação de novas. Não ligue aparelhos de alta potência (aquecedores, máquinas de lavar) a tomadas múltiplas. Substitua imediatamente qualquer tomada ou interruptor que apresente sinais de deterioração, como descoloração, aquecimento ou faíscas. Em zonas húmidas como casas de banho e cozinhas, certifique-se de que as tomadas são do tipo adequado com proteção contra salpicos.',
      },
      {
        heading: 'Quando chamar um eletricista?',
        content: 'Deve chamar um eletricista profissional se o disjuntor continua a disparar depois de desligar todos os aparelhos, se sente cheiro a queimado perto de tomadas, interruptores ou do quadro elétrico, se vê marcas de queimadura ou descoloração em qualquer componente elétrico, se ouve zumbidos ou estalidos vindos do quadro elétrico, se nota que tomadas ou interruptores aquecem anormalmente, ou se a sua instalação tem mais de 20 anos sem ter sido revista por um profissional. Não tente fazer reparações elétricas sozinho: o risco de eletrocussão é real e as reparações mal feitas podem criar problemas mais graves.',
      },
    ],
    ctaText: 'Tem um curto-circuito em casa? Contacte um eletricista VITFIX para uma intervenção segura e rápida.',
    relatedServices: ['eletricista'],
    searchVolume: '50-100/mois, en hausse',
  },
  {
    slug: 'quadro-eletrico-problemas-solucoes',
    title: 'Quadro Elétrico: Problemas Comuns e Soluções',
    metaTitle: 'Quadro Elétrico: Problemas Comuns e Como Resolver | VITFIX',
    metaDesc: 'O seu quadro elétrico tem problemas? Disjuntor que dispara, fusíveis queimados, quadro antigo? Saiba como identificar e resolver cada situação.',
    category: 'eletricidade',
    icon: '🔌',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'O quadro elétrico é o coração da instalação elétrica da sua casa. Quando há um problema no quadro, toda a casa é afetada. Saiba identificar os sinais de alerta, entender cada componente e quando é necessário intervir para garantir a segurança da sua família.',
    sections: [
      {
        heading: 'O que é o quadro elétrico e para que serve?',
        content: 'O quadro elétrico é o ponto central que recebe a eletricidade da rede pública e a distribui pelos diferentes circuitos da casa: iluminação, tomadas, cozinha, casa de banho, etc. Contém dispositivos de proteção que cortam automaticamente a corrente em caso de anomalia, protegendo as pessoas contra choques elétricos e os equipamentos contra sobrecargas. Um quadro bem dimensionado e atualizado é fundamental para a segurança elétrica de qualquer habitação. Em Portugal, as normas elétricas (RTIEBT, Regras Técnicas das Instalações Elétricas de Baixa Tensão) definem os requisitos mínimos que cada quadro deve cumprir.',
      },
      {
        heading: 'Componentes do quadro elétrico',
        content: 'Um quadro elétrico moderno contém vários componentes essenciais. O disjuntor geral (ou interruptor de corte geral) permite desligar toda a instalação de uma só vez; é o primeiro componente depois do contador. Os disjuntores individuais protegem cada circuito contra sobrecargas e curtos-circuitos, desligando-se automaticamente quando a corrente excede o valor nominal. O diferencial (ou interruptor diferencial) deteta fugas de corrente à terra e corta a alimentação para prevenir eletrocussões; é obrigatório em todas as instalações em Portugal. Os barramentos de ligação distribuem a corrente do disjuntor geral para os vários circuitos. Pode ainda incluir descarregadores de sobretensão para proteger contra raios, e relés de controlo para sistemas específicos.',
      },
      {
        heading: 'Sinais de alerta no quadro elétrico',
        content: 'Esteja atento a estes sinais que indicam problemas no seu quadro elétrico. Disjuntores que disparam frequentemente sem causa aparente podem indicar sobrecarga, curto-circuito ou defeito de isolamento. Zumbidos, estalidos ou ruídos contínuos vindos do quadro são sinal de ligações soltas ou componentes defeituosos. Cheiro a queimado é um sinal grave que exige ação imediata: desligue o disjuntor geral e chame um eletricista. Descoloração, marcas escuras ou deformação de componentes indicam sobreaquecimento passado ou presente. Aquecimento excessivo do quadro ou de disjuntores individuais ao toque é sinal de sobrecarga ou mau contacto. Se notar qualquer destes sinais, não os ignore: podem evoluir para situações perigosas.',
      },
      {
        heading: 'Disjuntor que dispara: o que fazer',
        content: 'Se um disjuntor específico dispara repetidamente, o problema está geralmente no circuito que ele protege, não no próprio disjuntor. Comece por desligar todos os aparelhos ligados a esse circuito. Religue o disjuntor. Se se mantiver ligado, ligue os aparelhos um a um para identificar qual está a causar o problema. Se o disjuntor dispara mesmo sem aparelhos ligados, há provavelmente um defeito de isolamento na cablagem dentro das paredes: esta situação exige intervenção profissional. Se é o diferencial que dispara (e não um disjuntor individual), a fuga de corrente pode ser mais perigosa e deve ser diagnosticada com urgência, pois pode representar risco de eletrocussão.',
      },
      {
        heading: 'Diferença entre disjuntor e diferencial',
        content: 'É importante distinguir estes dois dispositivos porque protegem contra riscos diferentes. O disjuntor protege a instalação contra sobrecargas e curtos-circuitos: quando a corrente excede o limite, ele desliga-se. Protege os cabos e equipamentos, não as pessoas diretamente. O diferencial compara a corrente que entra num circuito com a que sai. Se houver uma diferença (fuga de corrente à terra, por exemplo através do corpo de uma pessoa), desliga-se em milissegundos. O diferencial de 30mA é o que protege efetivamente as pessoas contra eletrocussão. Ambos são obrigatórios e complementares: um não substitui o outro. Se o seu quadro não tem diferencial, a atualização é urgente.',
      },
      {
        heading: 'Quadro elétrico antigo: quando substituir?',
        content: 'Se o seu quadro ainda tem fusíveis em vez de disjuntores, a substituição é fortemente recomendada. Os fusíveis oferecem proteção limitada e não podem ser reutilizados após atuarem. Se a casa tem mais de 30 anos e o quadro nunca foi atualizado, provavelmente não cumpre as normas atuais de segurança. Os quadros modernos oferecem proteções muito mais eficazes, incluindo disjuntores diferenciais de alta sensibilidade que protegem contra choques elétricos, descarregadores de sobretensão que protegem os seus equipamentos eletrónicos contra picos de tensão, e disjuntores dimensionados para as necessidades reais de cada circuito. O custo de substituição de um quadro completo depende do número de circuitos e das proteções necessárias, e o orçamento é gratuito. A substituição é um investimento que protege a sua casa e a sua família durante as próximas décadas.',
      },
      {
        heading: 'Potência contratada: está adequada?',
        content: 'Muitas casas no distrito do Porto ainda têm potências contratadas de 3,45 kVA ou 6,9 kVA, que eram suficientes há 30 anos mas hoje podem ser insuficientes. Com a multiplicação de aparelhos elétricos (máquinas de lavar roupa e louça, forno, micro-ondas, aquecedor, ar condicionado), é comum exceder a potência contratada, causando o disparo do disjuntor geral. Se o seu disjuntor geral dispara frequentemente quando liga vários aparelhos em simultâneo, pode ser necessário aumentar a potência contratada junto da EDP ou de outro comercializador. Um eletricista pode avaliar o consumo real da sua habitação e recomendar a potência adequada.',
      },
      {
        heading: 'Manutenção preventiva do quadro',
        content: 'Recomenda-se uma verificação profissional do quadro elétrico a cada 10 anos, ou sempre que fizer obras de remodelação. Um eletricista qualificado pode apertar ligações que se soltaram com o tempo, verificar o estado dos disjuntores e diferenciais, testar o diferencial com equipamento adequado (o botão de teste no próprio diferencial deve ser pressionado mensalmente pelo proprietário), verificar se a instalação de terra está em boas condições, e identificar circuitos sobrecarregados. Esta manutenção simples pode prevenir problemas graves e dar-lhe tranquilidade sobre a segurança elétrica da sua casa.',
      },
    ],
    ctaText: 'Precisa de verificar ou substituir o seu quadro elétrico? Os eletricistas VITFIX fazem diagnóstico gratuito.',
    relatedServices: ['eletricista'],
    searchVolume: '50-100/mois, en hausse',
  },
  {
    slug: 'humidade-parede-causas-reparacao',
    title: 'Humidade na Parede: Causas e Reparação',
    metaTitle: 'Humidade na Parede: Causas, Soluções e Reparação | VITFIX',
    metaDesc: 'Manchas de humidade nas paredes? Descubra as causas (infiltração, condensação, capilaridade) e como resolver definitivamente com profissionais.',
    category: 'canalizacao',
    icon: '💧',
    datePublished: '2026-03-18',
    // Prix de façade retirés (décision du propriétaire du 23/10/2026, « Pas de prix, devis ») ; prix réel du capoto à la place
    // de la fourchette 40-80 € (27/10/2026) ; zone du capoto et de la page renovação de fachadas étendue aux distritos do Porto,
    // Braga e Aveiro (DATA_ZONA_DISTRITOS, à aligner sur le jour de la mise en production, docs/seo/journal-pt.md). Puis coûts
    // sans source retirés (décision du propriétaire du 19/12/2026) : DATA_PRECOS_SEM_FONTE. Puis introduction sourcée (INE).
    dateModified: DATA_FONTES_BLOG,
    intro: 'A humidade é um problema frequente nas casas portuguesas: segundo o INE, infiltrações no teto, humidade nas paredes ou apodrecimento das janelas ou do soalho afetavam, em 2026, as casas de 34,9% da população. Além de ser antiestética, a humidade pode causar problemas sérios de saúde e danificar a estrutura do edifício. Saiba como identificar a causa, escolher a solução adequada e prevenir que o problema regresse.',
    sections: [
      {
        heading: 'Tipos de humidade nas paredes',
        content: 'Existem três tipos principais de humidade que afetam as casas. A infiltração ocorre quando a água entra do exterior por fissuras nas paredes, juntas deterioradas, ou defeitos no telhado. É mais evidente durante períodos de chuva intensa e aparece frequentemente no topo das paredes ou junto a janelas. A condensação acontece quando o vapor de água presente no ar se deposita em superfícies frias, formando gotas de água. É muito comum em casas com pouca ventilação, especialmente em casas de banho, cozinhas e quartos onde se seca roupa. A capilaridade é a absorção de água do solo pelas paredes, que sobe por efeito capilar. É frequente em rés do chão e caves, especialmente em construções antigas sem barreiras impermeabilizantes adequadas. Cada tipo exige um tratamento diferente, por isso o diagnóstico correto é fundamental.',
      },
      {
        heading: 'A humidade no Norte de Portugal',
        content: 'A região do Tâmega e Sousa, incluindo Marco de Canaveses, Penafiel, Amarante e Baião, é particularmente afetada por problemas de humidade devido ao seu clima. A precipitação anual na região ultrapassa frequentemente os 1200mm, concentrada entre outubro e março. Muitas casas foram construídas nas décadas de 1960-1980 sem isolamento térmico adequado nem barreiras contra humidade, tornando-as vulneráveis a condensação e infiltrações. As casas em granito, tradicionais da região, são particularmente suscetíveis a capilaridade. Além disso, a proximidade dos rios Tâmega e Douro aumenta os níveis de humidade ambiente em muitas freguesias. Tratar a humidade nestas casas exige frequentemente uma combinação de soluções: não basta pintar por cima.',
      },
      {
        heading: 'Como identificar a causa da humidade',
        content: 'O diagnóstico correto é essencial para evitar gastar dinheiro em soluções que não resolvem o problema. Observe a localização das manchas: manchas no topo das paredes ou junto ao teto sugerem infiltração pelo telhado ou terraço. Manchas na base das paredes, que sobem de forma uniforme, indicam capilaridade ascendente. Manchas dispersas com bolor, especialmente em cantos e atrás de móveis, sugerem condensação. Manchas junto a janelas ou marcos de portas indicam infiltração por deficiente vedação. Um profissional pode complementar a observação visual com equipamento especializado como higrómetros de profundidade, câmaras termográficas e testes de pressão para determinar a causa exata.',
      },
      {
        heading: 'Consequências para a saúde',
        content: 'A humidade prolongada nas paredes não é apenas um problema estético: pode ter consequências sérias para a saúde. O bolor que se desenvolve em ambientes húmidos liberta esporos microscópicos que são inalados pelos ocupantes da casa. Estes esporos podem causar ou agravar problemas respiratórios como asma, bronquite, rinite alérgica e sinusite. Crianças, idosos e pessoas com sistemas imunitários comprometidos são particularmente vulneráveis. A exposição prolongada ao bolor está associada a infeções respiratórias recorrentes e pode contribuir para o desenvolvimento de alergias. Além dos esporos, a humidade elevada favorece a proliferação de ácaros, outro alérgeno comum. Por estas razões, tratar problemas de humidade deve ser considerado uma prioridade de saúde, não apenas uma questão estética.',
      },
      {
        heading: 'Soluções para infiltrações',
        content: 'O tratamento de infiltrações exige identificar e reparar o ponto de entrada da água. Para infiltrações pelo telhado, é necessário verificar e substituir telhas partidas ou deslocadas, reparar rufos e caleiras, e aplicar impermeabilização. Para infiltrações pelas paredes exteriores, as soluções incluem reparação de fissuras com argamassas flexíveis, aplicação de revestimentos hidrófugos que repelem a água sem impedir a parede de respirar, e, em casos mais graves, aplicação de sistemas de impermeabilização por membrana. Para infiltrações em janelas, a substituição das vedações (silicone ou borracha) é geralmente suficiente. Em casos de infiltrações persistentes, pode ser necessário rever toda a fachada.',
      },
      {
        heading: 'Soluções para condensação e capilaridade',
        content: 'Para resolver problemas de condensação, a chave é melhorar a ventilação e o isolamento térmico. Instalar extratores em casas de banho e cozinhas, criar grelhas de ventilação em janelas, e manter uma ventilação regular da casa são medidas essenciais. O isolamento térmico das paredes pelo exterior (sistema ETICS/capoto) elimina as pontes térmicas que provocam condensação. Para a capilaridade, as soluções são mais especializadas. A injeção de resinas hidrófugas na base das paredes cria uma barreira química que impede a água de subir; é o método mais eficaz e menos invasivo. Em alternativa, podem ser aplicadas membranas impermeabilizantes no exterior das fundações, embora isto exija escavação. Em caves, sistemas de drenagem periférica e bombas de água podem ser necessários.',
      },
      {
        heading: 'Reparação das paredes danificadas',
        content: 'Após resolver a causa da humidade, é essencial tratar as paredes afetadas corretamente para evitar que o problema volte a manifestar-se. O processo inclui várias etapas: remoção completa do reboco danificado até encontrar material são, limpeza e tratamento antifúngico da parede para eliminar esporos de bolor, aplicação de primário bloqueador de sais (para paredes afetadas por capilaridade), reboco novo com argamassa adequada (resistente à humidade em zonas de risco), e finalmente pintura com tinta antimofo de qualidade profissional. Pintar diretamente sobre paredes com humidade, sem tratar a causa nem preparar a superfície, é o erro mais comum: as manchas reaparecem em poucas semanas ou meses.',
      },
      {
        heading: 'Custos de tratamento da humidade',
        content: 'Os custos variam conforme o tipo e a extensão do problema. O tratamento de condensação (ventilação, extratores) e a injeção contra capilaridade não têm preço de tabela: dependem da causa, da área a tratar e do acesso. Isolamento térmico pelo exterior (capoto): nos distritos do Porto, Braga e Aveiro, a equipa VITFIX aplica-o por 53 a 58 € por m², sem IVA, com material e mão de obra, a que acresce o IVA aplicável à obra: 23%, 6% em certas obras, ou 6% sobre a mão de obra e 23% sobre os materiais (com IVA, entre 56,18 € e 71,34 € por m²); o preço final depende da espessura do isolamento, do estado da fachada e das condições de acesso. Na fachada, a reparação de fissuras e de infiltrações, a impermeabilização e a pintura não têm preço de tabela: o valor depende da área, do acesso (andaime ou acesso por corda), do estado do reboco e das infiltrações a tratar, e o orçamento é gratuito, feito depois de uma visita (página Renovação de fachadas da VITFIX, nos distritos do Porto, Braga e Aveiro). Na VITFIX, fazemos diagnóstico gratuito e apresentamos orçamento detalhado com as diferentes opções de tratamento, para que possa tomar uma decisão informada.',
      },
    ],
    ctaText: 'Problemas de humidade em casa? Os profissionais VITFIX fazem diagnóstico e reparação completa.',
    relatedServices: ['canalizador', 'pintor'],
    searchVolume: '40-75/mois, forte hausse',
  },
  {
    slug: 'esquentador-nao-liga-diagnostico',
    title: 'Esquentador Não Liga: Diagnóstico e Reparação',
    metaTitle: 'Esquentador Não Liga: Causas e Como Resolver | VITFIX',
    metaDesc: 'O seu esquentador não liga ou não aquece água? Saiba as causas mais comuns e quando chamar um técnico. Reparação rápida na zona de Marco de Canaveses.',
    category: 'canalizacao',
    icon: '🔥',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'Ficar sem água quente é um dos problemas domésticos mais incómodos, especialmente durante os invernos frios do Norte de Portugal. Se o seu esquentador não liga, não aquece a água suficientemente, ou faz ruídos estranhos, este guia completo ajuda-o a identificar possíveis causas e a tomar a decisão certa entre reparar e substituir.',
    sections: [
      {
        heading: 'Verificações básicas antes de chamar um técnico',
        content: 'Antes de chamar um técnico, faça estas verificações simples que resolvem muitos casos. Primeiro, verifique se o gás está aberto: a torneira de gás junto ao esquentador e a torneira geral devem estar ambas abertas. Confirme que a água chega ao esquentador abrindo uma torneira de água fria. Verifique se a pilha ou o sistema de ignição funciona: deve ouvir o "clique" de ignição quando abre uma torneira de água quente. Inspecione o tubo de exaustão para verificar se não está obstruído por ninhos de pássaros, folhas ou outros detritos. Se o esquentador tem visor de chama, verifique se a chama aparece quando abre água quente. Estas verificações são seguras e não requerem conhecimentos técnicos.',
      },
      {
        heading: 'Tipos de esquentadores em Portugal',
        content: 'Existem vários tipos de esquentadores no mercado português. O esquentador a gás (natural ou butano/propano) é o mais comum nas casas portuguesas, aquecendo a água instantaneamente quando se abre a torneira. O termoacumulador elétrico armazena água quente num reservatório isolado e é comum em apartamentos sem ligação a gás. A caldeira mural combina aquecimento central e água quente sanitária, sendo cada vez mais popular em construções novas. O esquentador ventilado tem sistema de exaustão forçada, obrigatório em determinadas situações de instalação. Cada tipo tem as suas particularidades de funcionamento e avaria, e nem todos os técnicos trabalham com todos os tipos.',
      },
      {
        heading: 'Causas comuns de avaria',
        content: 'As causas mais frequentes de um esquentador que não liga ou funciona mal incluem vários componentes. A membrana do corpo de água é uma peça de borracha que, ao desgastar-se, impede o esquentador de detetar o fluxo de água e acender. É uma das avarias mais comuns e tem reparação relativamente económica. O sensor de chama (termopar ou elétrodo de ionização) pode ficar sujo com resíduos de combustão, impedindo o esquentador de detetar que a chama está acesa e cortando o gás por segurança. A válvula de gás pode desenvolver defeitos que impedem a passagem de gás ao queimador. A calcificação interna é especialmente problemática em zonas com água dura, como acontece em partes do distrito do Porto: o calcário acumula-se no permutador de calor, reduzindo a eficiência e eventualmente bloqueando o fluxo de água. Problemas no sistema de exaustão, como obstruções ou mau funcionamento do ventilador em modelos ventilados, ativam os sensores de segurança que impedem o esquentador de funcionar.',
      },
      {
        heading: 'Esquentador liga mas a água não aquece o suficiente',
        content: 'Se o esquentador liga mas a água sai morna em vez de quente, a causa mais provável é o acúmulo de calcário no permutador de calor, que reduz a transferência de calor para a água. A água morna pode também indicar que o queimador está sujo ou com chama irregular, que a pressão de gás está baixa (verifique se a botija está a acabar, em caso de gás butano), ou que o regulador de temperatura do esquentador está mal ajustado. Em casas com vários pontos de água quente distantes do esquentador, a água pode perder calor no percurso pelas tubagens, especialmente se estas não estão isoladas. A instalação de isolamento nas tubagens de água quente é uma solução simples e económica.',
      },
      {
        heading: 'Manutenção preventiva',
        content: 'A manutenção regular do esquentador é essencial para garantir o seu bom funcionamento e prolongar a sua vida útil. Recomenda-se uma revisão anual, idealmente antes do início do inverno. A manutenção profissional inclui limpeza completa do queimador e remoção de resíduos de combustão, verificação e eventual substituição da membrana do corpo de água, teste de segurança do circuito de gás e deteção de fugas, limpeza de calcário do permutador de calor, verificação do sistema de exaustão, e teste do termopar e de outros sensores de segurança. Uma revisão anual é um investimento que evita avarias dispendiosas e garante que o esquentador funciona com segurança e eficiência máxima.',
      },
      {
        heading: 'Reparar ou substituir?',
        content: 'A decisão entre reparar e substituir depende de vários fatores. Se o esquentador tem menos de 8 anos e a avaria é pontual, a reparação é geralmente a melhor opção. Se tem mais de 10-12 anos e precisa de reparações frequentes (duas ou mais por ano), é provavelmente mais económico substituí-lo. Os esquentadores modernos são significativamente mais eficientes: um modelo novo de classe A pode reduzir o consumo de gás em 20-30% face a um modelo antigo, o que representa uma poupança considerável ao longo dos anos. Além disso, os modelos novos têm sistemas de segurança mais avançados, incluindo corte automático por falta de chama, proteção contra congelamento e controlo eletrónico de temperatura. Peça um orçamento gratuito para comparar o custo da reparação com o de um esquentador novo, com a instalação.',
      },
      {
        heading: 'Segurança: quando há perigo real',
        content: 'Algumas situações relacionadas com o esquentador exigem ação imediata. Se sentir cheiro a gás, feche imediatamente a torneira de gás, abra janelas para ventilar, não acenda qualquer tipo de chama ou interruptor elétrico, saia de casa e ligue para o 112. Se notar manchas pretas ou fuligem à volta do esquentador, isso pode indicar uma combustão incompleta com produção de monóxido de carbono, um gás inodoro e potencialmente mortal. Se o esquentador está instalado numa divisão sem ventilação adequada, o risco de intoxicação por monóxido de carbono é real. Em Portugal, é obrigatório que os esquentadores a gás sejam instalados em locais ventilados ou sejam do tipo estanque com exaustão forçada. Se o seu esquentador não cumpre estas condições, consulte um profissional urgentemente.',
      },
      {
        heading: 'O que conta no custo da reparação',
        content: 'O custo depende da peça a substituir e do tempo de trabalho. As intervenções mais comuns são a deslocação e o diagnóstico, a substituição da membrana, a limpeza do queimador e dos sensores, a limpeza de calcário do permutador, a substituição da válvula de gás, a substituição do corpo de água completo e a revisão anual. Na VITFIX, os canalizadores apresentam sempre o orçamento antes de iniciar qualquer reparação, sem surpresas.',
      },
    ],
    ctaText: 'Esquentador avariado? Os canalizadores VITFIX fazem diagnóstico e reparação no próprio dia.',
    relatedServices: ['canalizador'],
    searchVolume: '25-75/mois, saisonnier (hiver)',
  },
  {
    slug: 'fuga-agua-como-agir',
    title: 'Fuga de Água: Como Agir Rapidamente',
    metaTitle: 'Fuga de Água em Casa: O Que Fazer de Imediato | VITFIX',
    metaDesc: 'Descobriu uma fuga de água? Saiba os passos imediatos para minimizar danos e quando chamar um canalizador de urgência. Atuamos em Marco de Canaveses.',
    category: 'canalizacao',
    icon: '🚿',
    datePublished: '2026-03-18',
    dateModified: DATA_FONTES_BLOG,
    intro: 'Uma fuga de água pode causar danos significativos em poucas horas se não for tratada rapidamente. Saber como agir nos primeiros minutos ajuda a limitar os estragos e o custo das reparações. Este guia explica os passos imediatos, como identificar a origem, o que fazer com o seguro e como prevenir futuros problemas.',
    sections: [
      {
        heading: 'Ação imediata: os primeiros 5 minutos',
        content: 'Os primeiros minutos após descobrir uma fuga de água são críticos para minimizar os danos. Feche imediatamente a torneira de segurança geral, geralmente localizada junto ao contador de água, na entrada da casa ou no rés do chão do prédio. Se não sabe onde está, procure junto ao contador ou na cave do edifício. Se a fuga é visível, coloque baldes, bacias e toalhas para recolher e absorver a água. Desligue a eletricidade na zona afetada se houver qualquer risco de contacto entre água e instalação elétrica: esta precaução é especialmente importante se a água está a escorrer por paredes onde existem tomadas ou interruptores. Se tem vizinhos por baixo, avise-os imediatamente para que possam proteger os seus bens. Documente os danos com fotografias e vídeos enquanto espera pelo canalizador: estas provas serão importantes para o seguro.',
      },
      {
        heading: 'Tipos de fugas de água',
        content: 'As fugas de água podem ser classificadas em vários tipos, cada um com causas e soluções diferentes. A fuga visível e ativa é a mais urgente: um cano rebentado ou uma ligação que cedeu com água a jorrar. Exige ação imediata e canalizador de urgência. A fuga lenta e contínua, como uma torneira que pinga ou um autoclismo que corre, pode parecer insignificante mas ao longo de um ano pode desperdiçar milhares de litros de água e causar danos cumulativos. A fuga oculta ocorre dentro de paredes, sob pavimentos ou em canalizações enterradas. É a mais difícil de detetar e frequentemente só se manifesta quando os danos já são significativos. A fuga por condensação não é tecnicamente uma fuga de canalização, mas a água que se acumula em tubagens frias pode causar os mesmos danos: manchar paredes, estragar pavimentos e criar condições para o bolor.',
      },
      {
        heading: 'Identificar a origem da fuga',
        content: 'Encontrar a origem exata da fuga é essencial para uma reparação eficaz. Comece pelas zonas mais comuns: ligações de torneiras (por baixo de lavatórios e lava-loiças), autoclismos (a ligação de entrada de água e o mecanismo interior), mangueiras de máquinas de lavar roupa e louça, esquentador ou caldeira (ligações de água e válvula de segurança), e juntas de tubagem visíveis na cave ou arrecadação. Se a fuga vem da parede ou do teto, a origem pode estar num andar superior, numa tubagem embutida na parede, ou numa infiltração exterior que se confunde com uma fuga. Para fugas ocultas, um canalizador profissional pode utilizar equipamento especializado como câmaras termográficas que detetam diferenças de temperatura causadas pela água, equipamento de deteção acústica que ouve o som da água a escapar dentro das paredes, e gás traçador que é injetado na tubagem para localizar o ponto exato da fuga.',
      },
      {
        heading: 'Fugas ocultas: sinais de alerta',
        content: 'Nem todas as fugas são visíveis, e as fugas ocultas podem causar danos estruturais graves antes de serem detetadas. Esteja atento a estes sinais: manchas de humidade que crescem progressivamente em paredes ou tetos, bolhas ou descamação na pintura, aumento inexplicável na conta de água (compare com meses anteriores), sons de água a correr quando todas as torneiras estão fechadas, pavimento que incha, descola ou apresenta manchas escuras, bolor ou cheiro a mofo persistente, e pressão de água que diminuiu sem explicação. Um teste simples para verificar se tem fugas ocultas: feche todas as torneiras e desligue todos os aparelhos que usam água, verifique o contador de água e anote a leitura. Espere 2 horas sem usar água e verifique novamente. Se o contador avançou, tem uma fuga algures na instalação.',
      },
      {
        heading: 'Seguro de habitação e fugas de água',
        content: 'A maioria dos seguros multirriscos de habitação cobre danos causados por fugas de água, mas é importante conhecer as condições da sua apólice. Em Portugal, o seguro obrigatório de condomínio cobre danos causados por água em frações vizinhas, mas pode não cobrir a reparação da canalização em si. O seguro facultativo multirriscos geralmente cobre pesquisa de fugas (incluindo abertura e reposição de paredes), reparação dos danos causados pela água (pintura, pavimentos, móveis), e custos de canalização para reparar a fuga. Para acionar o seguro, documente os danos antes de qualquer intervenção, contacte a seguradora antes de autorizar reparações não urgentes, guarde todas as faturas de reparação, e peça ao canalizador um relatório que descreva a causa e a extensão da fuga. Se a fuga causou danos a um vizinho, a responsabilidade depende da origem: se o problema está na sua fração, o seu seguro deve cobrir os danos ao vizinho.',
      },
      {
        heading: 'Custos de reparação de fugas',
        content: 'Os custos variam conforme a gravidade e a localização da fuga: uma reparação simples (substituir o vedante de uma torneira, reparar uma ligação), a substituição de uma torneira, a reparação de um autoclismo, de um cano rebentado acessível ou de uma fuga embutida (com abertura e reposição da parede), ou a pesquisa de uma fuga oculta com equipamento especializado. Uma deslocação de urgência fora de horas custa mais. Na VITFIX, o orçamento é gratuito e o diagnóstico inclui-se no preço da reparação: não paga duas vezes.',
      },
      {
        heading: 'Prevenção de fugas de água',
        content: 'A prevenção é sempre mais económica do que a reparação. Faça verificações periódicas das torneiras e ligações visíveis, apertando ligações que pingam. Substitua mangueiras de máquinas de lavar roupa e louça a cada 5 anos, mesmo que pareçam em bom estado: a borracha deteriora-se com o tempo. Verifique regularmente o mecanismo do autoclismo e substitua vedantes desgastados. Em casas com mais de 20 anos, peça uma inspeção profissional da canalização para avaliar o estado das tubagens. Se as tubagens são em ferro galvanizado (comum em casas das décadas de 1960-1980), considere a substituição por tubagem em multicamadas ou PPR, que não se corrói. Instale válvulas de segurança nos pontos críticos para poder isolar zonas específicas sem cortar a água a toda a casa. No inverno, proteja as tubagens exteriores ou em zonas não aquecidas contra congelamento com isolamento térmico.',
      },
    ],
    ctaText: 'Fuga de água urgente? Contacte os canalizadores VITFIX: intervenção rápida em Marco de Canaveses e arredores.',
    relatedServices: ['canalizador'],
    searchVolume: '10-30/mois, sporadique',
  },
  {
    slug: 'disjuntor-dispara-causas',
    title: 'O Disjuntor Dispara: Porquê e Como Resolver',
    metaTitle: 'Disjuntor Dispara Constantemente? Causas e Soluções | VITFIX',
    metaDesc: 'O disjuntor da sua casa dispara frequentemente? Descubra as causas (sobrecarga, curto-circuito, defeito de isolamento) e como resolver o problema.',
    category: 'eletricidade',
    icon: '🔋',
    datePublished: '2026-03-18',
    dateModified: DATA_ENUNCIADOS_CORRIGIDOS,
    intro: 'Quando o disjuntor dispara, está a cumprir a sua função: proteger-nos de uma situação perigosa. Mas se dispara repetidamente, há um problema subjacente que precisa de ser resolvido. Este guia completo explica todas as causas possíveis, como diagnosticar o problema e quando precisa de um eletricista.',
    sections: [
      {
        heading: 'Porque é que o disjuntor dispara?',
        content: 'O disjuntor é um dispositivo de segurança que corta automaticamente a corrente elétrica quando deteta uma anomalia. Existem três razões principais para o disparo: sobrecarga (a corrente excede a capacidade do circuito), curto-circuito (contacto direto entre condutores) e fuga de corrente à terra (detetada pelo diferencial). Cada causa tem sintomas e soluções diferentes, por isso é importante identificar qual dos cenários se aplica à sua situação. O comportamento do disjuntor ao disparar dá pistas valiosas: veja se dispara imediatamente ao religar, gradualmente após alguns minutos, ou apenas quando liga determinados aparelhos.',
      },
      {
        heading: 'Sobrecarga: a causa mais comum',
        content: 'A sobrecarga é a causa mais frequente de disparo do disjuntor, especialmente em casas mais antigas onde os circuitos foram dimensionados para consumos muito inferiores aos atuais. Se o disjuntor dispara quando liga vários aparelhos de alta potência em simultâneo, por exemplo aquecedor elétrico (2000W) + máquina de lavar (2200W) + micro-ondas (1000W), o circuito está em sobrecarga. Os sinais de sobrecarga incluem o disjuntor que dispara após algum tempo de uso (não imediatamente), luzes que diminuem momentaneamente quando liga um aparelho, e aquecimento dos cabos ou das tomadas. A solução pode ser redistribuir os aparelhos por diferentes circuitos, evitar ligar vários aparelhos de alta potência no mesmo circuito, ou, em último caso, pedir ao eletricista a instalação de circuitos dedicados para os aparelhos mais exigentes.',
      },
      {
        heading: 'Curto-circuito: disparo imediato',
        content: 'Se o disjuntor dispara instantaneamente ao ser ligado, em menos de um segundo, há provavelmente um curto-circuito no circuito que ele protege. Isto pode ser causado por um aparelho eletrodoméstico defeituoso (motor queimado, cabo danificado), uma tomada ou interruptor danificado com contactos internos em curto-circuito, cablagem deteriorada dentro das paredes (isolamento danificado por humidade, roedores ou envelhecimento), ou uma ligação mal feita (por exemplo após uma reparação amadora). Para diagnosticar, desligue todos os aparelhos ligados ao circuito afetado e religue o disjuntor, mas só se não houver fumo, faíscas, cheiro a queimado, marcas escuras nem humidade (veja "Como testar e diagnosticar"). Se se mantiver ligado, vá ligando os aparelhos um a um até identificar qual causa o disparo. Se dispara mesmo sem nenhum aparelho ligado, o problema está na cablagem fixa ou numa tomada: precisa de um eletricista.',
      },
      {
        heading: 'Diferencial vs. disjuntor: qual disparou?',
        content: 'É fundamental distinguir qual dos dispositivos disparou, pois indicam problemas diferentes. O disjuntor individual protege um circuito específico contra sobrecargas e curtos-circuitos. Quando dispara, apenas o circuito afetado fica sem eletricidade. O diferencial (interruptor diferencial) deteta fugas de corrente à terra e protege as pessoas contra eletrocussão. Quando dispara, todos os circuitos que ele protege ficam sem eletricidade. Se é o diferencial que dispara, a situação é potencialmente mais perigosa porque significa que há corrente a escapar para a terra, possivelmente através de um aparelho com defeito de isolamento que poderia causar um choque elétrico a alguém que lhe tocasse. Neste caso, a intervenção profissional é urgente. O diferencial tem um botão de teste (geralmente marcado com T) que deve ser pressionado mensalmente para verificar o seu correto funcionamento.',
      },
      {
        heading: 'Potência contratada em Portugal',
        content: 'Um problema frequente em Portugal, especialmente em casas mais antigas, é ter uma potência contratada insuficiente para as necessidades atuais. Se é o disjuntor geral (limitador de potência) que dispara, pode simplesmente estar a exceder a potência contratada. As potências mais comuns em Portugal são 3,45 kVA (mínima, para casas pequenas com consumo baixo), 4,6 kVA (a mais comum em apartamentos antigos), 6,9 kVA (adequada para a maioria das habitações modernas), e 10,35 kVA ou superior (para casas com equipamentos de alta potência como bombas de calor ou carregadores de veículos elétricos). Para alterar a potência contratada, contacte o seu comercializador de energia (EDP, Galp, Endesa, etc.). O aumento de potência pode implicar uma alteração no quadro elétrico que deve ser feita por um eletricista certificado.',
      },
      {
        heading: 'Como testar e diagnosticar',
        content: 'Se o seu disjuntor dispara repetidamente, siga este processo de diagnóstico sistemático. Primeiro, identifique que disjuntor disparou (individual ou geral). Antes de o religar, verifique, sem abrir nada, as tomadas, os interruptores e o quadro. Se houver fumo ou faíscas, não toque em nada, saia de casa e ligue 112. Se houver cheiro a queimado, marcas escuras ou humidade, não religue nada, desligue o disjuntor geral (só se o quadro estiver seco e sem sinais de queimado) e chame um eletricista. Se foi um disjuntor individual, desligue todos os aparelhos e todas as luzes desse circuito. Religue o disjuntor. Se se mantiver ligado, ligue os aparelhos um a um, esperando alguns minutos entre cada um. O aparelho que causa o disparo é provavelmente o culpado: desligue-o e não o use até ser verificado. Se o disjuntor dispara mesmo sem aparelhos, não abra as tomadas: deixe o disjuntor desligado e chame um eletricista, porque o defeito pode estar na cablagem, numa tomada ou no próprio disjuntor. Se é o diferencial que dispara, desligue todos os disjuntores individuais, religue o diferencial, e ligue os disjuntores um a um. O circuito que causa o disparo do diferencial tem uma fuga de corrente à terra: deixe-o desligado e chame um eletricista. Se não consegue identificar a causa, um eletricista pode usar equipamento como um megóhmetro para medir a resistência de isolamento de cada circuito.',
      },
      {
        heading: 'Disjuntor antigo ou defeituoso',
        content: 'Os disjuntores não duram para sempre. Após 15-20 anos de serviço, os mecanismos internos podem degradar-se, tornando o disjuntor mais sensível e causando disparos sem motivo aparente. Outros sinais de um disjuntor defeituoso incluem dificuldade em religar (a alavanca não fica na posição ligado), aquecimento excessivo do corpo do disjuntor, marcas de descoloração ou queimadura, e disparo intermitente sem padrão identificável. Um disjuntor defeituoso pode ser substituído individualmente. Se o quadro completo está desatualizado, pode ser mais vantajoso substituir o quadro inteiro por um modelo moderno com disjuntores e diferenciais de última geração.',
      },
      {
        heading: 'Custos de diagnóstico e reparação',
        content: 'Os custos de resolução de problemas com disjuntores dependem da causa: um diagnóstico elétrico, a substituição de um disjuntor, a redistribuição de circuitos sobrecarregados, a reparação de cablagem danificada, a substituição completa do quadro elétrico ou a parte elétrica de um aumento de potência contratada. O orçamento é gratuito e, na VITFIX, o diagnóstico é gratuito quando seguido de reparação: não paga duas vezes pelo mesmo serviço.',
      },
    ],
    ctaText: 'Disjuntor que dispara sem parar? Os eletricistas VITFIX diagnosticam e resolvem o problema.',
    relatedServices: ['eletricista'],
    searchVolume: '10-25/mois, stable',
  },
  {
    slug: 'canalizador-24-horas-quando-chamar',
    title: 'Canalizador 24 Horas: Quando Chamar?',
    metaTitle: 'Canalizador 24 Horas: Quando é Realmente Urgente? | VITFIX',
    metaDesc: 'Quando é que precisa realmente de um canalizador de urgência 24 horas? Saiba distinguir uma emergência de uma situação que pode esperar.',
    category: 'canalizacao',
    icon: '🆘',
    datePublished: '2026-03-18',
    dateModified: DATA_ENUNCIADOS_CORRIGIDOS,
    intro: 'Nem todos os problemas de canalização são urgências que justifiquem chamar um canalizador a meio da noite. Mas algumas situações exigem ação imediata para evitar danos graves e dispendiosos. Este guia completo ajuda-o a distinguir uma verdadeira urgência de uma situação que pode esperar, e explica como escolher o profissional certo.',
    sections: [
      {
        heading: 'Situações de urgência real: chame imediatamente',
        content: 'Algumas situações de canalização exigem intervenção imediata, independentemente da hora. Deve chamar um canalizador de urgência se tem um cano rebentado com água a jorrar: cada minuto que passa aumenta os danos. Se sentir cheiro a gás, não acione interruptores nem aparelhos elétricos, não acenda chamas, abra portas e janelas, feche a torneira do gás, saia de casa e ligue de fora para o 112 e para a empresa de gás; a reparação cabe a uma entidade instaladora de gás autorizada pela DGEG (Lei n.º 15/2015, artigos 2.º e 4.º). Uma inundação ativa que não consegue parar fechando a torneira geral é uma emergência que pode causar danos estruturais. Esgoto a transbordar dentro de casa é não só uma emergência de canalização mas também um risco sanitário grave. Se há água a escorrer para instalações elétricas, deve desligar a eletricidade (só se o quadro estiver seco e se conseguir lá chegar sem pisar água) e chamar canalizador e eletricista. Nestas situações, cada minuto conta: os danos causados pela água aumentam exponencialmente com o tempo.',
      },
      {
        heading: 'Situações que podem esperar até ao dia seguinte',
        content: 'Muitos problemas de canalização, embora inconvenientes, não são verdadeiras urgências e podem esperar pelo horário normal de trabalho, poupando-lhe o acréscimo de uma chamada fora de horas. Uma torneira que pinga pode ser controlada fechando a torneira de segurança específica dessa torneira. Um autoclismo que corre um pouco desperdiça água mas não causa danos imediatos: feche a torneira de entrada do autoclismo se possível. A pressão da água que baixou ligeiramente pode indicar um problema na rede pública que se resolve sozinho. A substituição de acessórios de casa de banho (chuveiro, bica, ralo) é um trabalho de rotina. Entupimentos parciais que ainda permitem algum escoamento podem geralmente esperar. A regra geral é: se consegue fechar uma torneira e conter a situação sem danos contínuos, pode esperar por uma intervenção em horário normal.',
      },
      {
        heading: 'O que fazer enquanto espera pelo canalizador',
        content: 'Se a situação está controlada e aguarda a intervenção de um profissional, tome estas medidas para minimizar danos. Se fechou a torneira geral, informe os outros ocupantes da casa para que não tentem abrir água. Coloque toalhas e baldes nas zonas onde há água acumulada ou a escorrer. Afaste móveis e objetos de valor das zonas húmidas. Abra janelas para promover a ventilação e evitar acumulação de humidade. Se há água no pavimento, limpe o mais rápido possível para evitar danos no material (especialmente em pavimentos de madeira). Documente todos os danos com fotografias e vídeos: serão fundamentais para o seguro. Se mora num apartamento e a fuga pode afetar vizinhos dos andares inferiores, avise-os imediatamente. Anote a leitura do contador de água para referência.',
      },
      {
        heading: 'Como escolher um canalizador de confiança',
        content: 'Escolher o canalizador certo, especialmente numa urgência quando não há tempo para pesquisar, pode ser difícil. Eis os critérios a considerar. Verifique se o profissional tem alvará ou certificado do IMPIC e confirme o número em www.impic.pt. Peça sempre um orçamento antes da intervenção, mesmo que seja uma estimativa verbal. Desconfie de preços demasiado baixos: podem significar trabalho de má qualidade ou materiais baratos. Pergunte se dá garantia sobre o trabalho realizado: um profissional de confiança garante o seu trabalho. Verifique se tem seguro de responsabilidade civil, que o protege em caso de danos adicionais durante a reparação. Peça referências ou consulte avaliações online. Na VITFIX, todos os canalizadores são verificados, dão garantia sobre o trabalho e apresentam orçamento antes de iniciar.',
      },
      {
        heading: 'Urgência ou horário normal: o que muda no preço',
        content: 'O preço de uma intervenção depende do trabalho (deslocação e diagnóstico, reparação de torneira ou de autoclismo, desentupimento, reparação de cano rebentado) e do momento em que é feita: fora de horas (noites, fins de semana e feriados), uma chamada de urgência custa mais do que em horário normal, nos dias úteis. Peça sempre o orçamento antes da intervenção e avalie se a situação justifica este custo adicional ou se pode esperar pelo horário normal. Se tiver dúvidas, ligue para a VITFIX: ajudamos a avaliar a urgência gratuitamente por telefone.',
      },
      {
        heading: 'Entupimentos: o que funciona e o que não funciona',
        content: 'Os entupimentos são um dos motivos mais frequentes de chamadas de urgência, mas muitos podem ser resolvidos ou pelo menos atenuados sem chamar um profissional. O que funciona: um desentupidor de borracha (ventosa) é a primeira ferramenta a experimentar, funcionando bem em entupimentos parciais. Água a ferver pode dissolver acumulações de gordura em canos de cozinha. Bicarbonato de sódio com vinagre pode ajudar em entupimentos ligeiros. O que não funciona e pode piorar: produtos químicos desentupidores agressivos podem corroer tubagens, especialmente as mais antigas, e criar fugas. Arames ou objetos improvisados podem empurrar a obstrução para mais longe e danificar os canos. Pressão excessiva com mangueira pode rebentar juntas em tubagens envelhecidas. Se o entupimento resiste aos métodos simples, é melhor chamar um profissional que tem equipamento adequado como molas profissionais e hidropressão.',
      },
      {
        heading: 'Direitos do consumidor',
        content: 'Ao contratar um canalizador, tem direitos que deve conhecer. Antes de fechar o contrato, o profissional é obrigado a dizer-lhe o preço total com IVA ou, se ainda não o puder calcular, como o vai calcular (Lei n.º 24/96, artigo 8.º). Tem direito a uma fatura com NIF (contribuinte) pela prestação do serviço. O trabalho tem garantia legal: 5 anos a contar da entrega para os defeitos das obras de construção, modificação ou reparação do edifício (artigo 1225.º do Código Civil) e pelo menos 3 anos para os equipamentos novos que o profissional fornece, como uma torneira ou um esquentador (Decreto-Lei n.º 84/2021, artigo 12.º). Se o trabalho não ficar bem feito, tem direito à reparação gratuita. Comunique o defeito por escrito logo que o descubra: se esperar, pode perder esse direito. Em caso de danos causados pelo profissional durante a intervenção, o seu seguro de responsabilidade civil deve cobri-los. Nunca pague a totalidade antes de o trabalho estar concluído: o habitual é pagar apenas os materiais antecipadamente (se necessário) e o restante após conclusão satisfatória.',
      },
      {
        heading: 'Manutenção preventiva da canalização',
        content: 'A melhor forma de evitar chamadas de urgência é fazer manutenção preventiva regular. Limpe os ralos e sifões de lavatórios e banheiras a cada 2-3 meses, removendo cabelos e resíduos acumulados. Evite deitar gordura e óleo usado pelo ralo da cozinha: são a principal causa de entupimentos. Verifique periodicamente as mangueiras de ligação de máquinas de lavar e substitua-as a cada 5 anos. Faça revisão anual do esquentador ou da caldeira, incluindo verificação das ligações de água. Em casas com mais de 20 anos, peça uma inspeção das tubagens: as tubagens em ferro galvanizado deterioram-se com o tempo e devem ser substituídas preventivamente por materiais modernos como multicamadas ou PPR. No inverno, proteja as tubagens exteriores contra congelamento: embora as temperaturas na região do Porto raramente atinjam o ponto de congelação, nas zonas mais altas de Amarante ou Baião pode acontecer. Esta manutenção simples pode evitar-lhe milhares de euros em reparações de emergência.',
      },
    ],
    ctaText: 'Precisa de um canalizador urgente? A VITFIX atua em Marco de Canaveses, Penafiel e arredores.',
    relatedServices: ['canalizador'],
    searchVolume: 'canalizador 24 horas +450% crescimento',
  },
  {
    slug: 'quanto-custa-remodelar-casa-portugal',
    title: 'Quanto Custa Remodelar uma Casa em Portugal? Guia Completo 2026',
    metaTitle: 'Quanto Custa Remodelar uma Casa em Portugal? Guia 2026 | VITFIX',
    metaDesc: 'O que faz variar o preço de uma remodelação em Portugal: cozinha, casa de banho, apartamento completo e acabamentos. Orçamento gratuito e detalhado.',
    category: 'obras',
    icon: '💰',
    datePublished: '2026-03-18',
    dateModified: DATA_REGRAS_DIREITO,
    intro: 'Está a pensar remodelar a sua casa mas não sabe quanto vai custar? Os custos de remodelação variam muito conforme o tipo de obra, a qualidade dos materiais e a região. Este guia explica o que faz variar o custo de uma remodelação, com foco na região do Porto e do Tâmega e Sousa, e como pedir um orçamento gratuito e detalhado.',
    sections: [
      {
        heading: 'O que conta no preço de cada divisão',
        content: 'Os custos de remodelação dependem do tipo de divisão e do nível de acabamento. Numa casa de banho completa entram a demolição, a impermeabilização, a canalização, os revestimentos, as louças e os acessórios; numa cozinha completa, os móveis, os eletrodomésticos, a canalização e a eletricidade; num quarto ou numa sala, sobretudo a pintura, o pavimento e a eletricidade. Os materiais e a mão de obra pesam conforme a gama de acabamentos escolhida.',
      },
      {
        heading: 'Custo por m²: o que o faz variar',
        content: 'O custo por m² depende do tipo de remodelação: uma remodelação básica (pintura, pavimento, eletricidade) custa menos por m² do que uma remodelação intermédia, com cozinha e casa de banho, ou do que uma remodelação premium, com tudo novo e materiais topo de gama. Contam também o estado da casa, o acesso e a localização da obra. Peça um orçamento gratuito e detalhado para saber o custo da sua obra.',
      },
      {
        heading: 'Remodelação completa de apartamento',
        content: 'O custo de uma remodelação completa depende da tipologia e da área (T1, T2, T3 ou moradia), do estado de origem e das escolhas de acabamento. Inclui, em regra, demolições, canalização nova, eletricidade nova, reboco, pavimentos, revestimentos, cozinha e casas de banho completas, pintura e limpeza final; os eletrodomésticos, o mobiliário e eventuais reforços estruturais ficam à parte. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.',
      },
      {
        heading: 'O que encarece e o que poupa numa remodelação',
        content: 'Vários fatores podem aumentar ou reduzir significativamente o custo final. O que encarece: alterações na disposição de paredes (exigem projeto de arquitetura e, eventualmente, de engenharia), mudança de localização da cozinha ou das casas de banho (canalização e esgotos novos), materiais importados ou de gama alta, imprevistos estruturais (especialmente em casas antigas), e necessidade de licenciamento camarário. O que permite poupar: manter a disposição original (sem mexer em paredes estruturais), escolher materiais nacionais de boa qualidade (cerâmicas, torneiras, louças portuguesas), reaproveitar elementos em bom estado (caixilharia, portas interiores), planear bem antes de começar para evitar alterações durante a obra, e contratar um empreiteiro com orçamento fechado em vez de preço por hora.',
      },
      {
        heading: 'IVA de 6% em remodelações: como beneficiar',
        content: 'Em Portugal, as obras de remodelação e conservação em imóveis usados como habitação podem beneficiar de uma taxa de IVA reduzida de 6%, em vez dos habituais 23% (verba 2.27 da Lista I anexa ao Código do IVA). Esta redução aplica-se à mão de obra e pode representar uma poupança significativa: em 20 000€ de mão de obra, a diferença entre 23% e 6% de IVA representa 3 400€. Para beneficiar desta taxa, o imóvel deve ser usado como habitação antes e depois das obras; a lei não exige uma idade mínima nem que seja habitação própria. Os trabalhos de limpeza, a manutenção dos espaços verdes e as obras em piscinas, saunas, campos de ténis ou golfe não têm a taxa reduzida. O empreiteiro deve aplicar a taxa correta na fatura. Os materiais fornecidos pelo empreiteiro também pagam 6% se não ultrapassarem 20% do valor total da obra; acima desse limite, todos os materiais pagam 23%, e a fatura tem de os separar da mão de obra para que esta pague 6%. Materiais comprados separadamente pelo proprietário pagam IVA a 23%.',
      },
      {
        heading: 'Prazos típicos de remodelação',
        content: 'Os prazos dependem da dimensão e complexidade da obra. Uma casa de banho completa demora entre 2 e 4 semanas. Uma cozinha completa, entre 3 e 6 semanas. A remodelação completa de um apartamento T2 demora entre 2 e 4 meses. Uma moradia completa pode levar de 4 a 8 meses. Estes prazos podem ser afetados pela disponibilidade dos materiais (especialmente importados), pela necessidade de licenciamento (que pode adicionar 1 a 3 meses), por imprevistos encontrados durante a demolição (humidade, problemas estruturais, canalização antiga), e pela coordenação entre diferentes profissionais (canalizador, eletricista, pedreiro, pintor). Um bom planeamento inicial e a contratação de um empreiteiro geral que coordene todos os trabalhos são a melhor forma de evitar atrasos.',
      },
      {
        heading: 'Como pedir orçamentos corretamente',
        content: 'Para obter orçamentos realistas e comparáveis, siga estas recomendações. Peça pelo menos 3 orçamentos a empresas diferentes. Defina claramente o que pretende antes de pedir orçamento: quanto mais detalhado for o seu pedido, mais preciso será o orçamento. Peça orçamentos discriminados (com detalhe de cada trabalho e material) em vez de um valor global. Verifique se o orçamento inclui tudo: demolições, remoção de entulho, materiais, mão de obra, IVA, e se há custos extra previsíveis. Pergunte sobre o prazo de execução e as condições de pagamento. Verifique se a empresa tem seguro e alvará ou certificado do IMPIC para o valor da obra. Desconfie de orçamentos demasiado baixos: podem significar materiais de qualidade inferior ou trabalho apressado. Na VITFIX, todos os orçamentos são detalhados, gratuitos e sem compromisso.',
      },
      {
        heading: 'Remodelar no Tâmega e Sousa e no Porto',
        content: 'O preço de uma remodelação depende da obra, dos materiais, do acesso e da localização. Na região do Tâmega e Sousa, como no Porto, a VITFIX apresenta um orçamento gratuito e detalhado, antes de qualquer trabalho. Marco de Canaveses, Penafiel e Amarante beneficiam de uma boa rede de fornecedores de materiais de construção e de profissionais experientes em remodelação de casas tradicionais do Norte de Portugal, incluindo casas em granito que exigem conhecimentos específicos.',
      },
    ],
    ctaText: 'Precisa de um orçamento para a sua remodelação? Na VITFIX, o orçamento é gratuito, detalhado e sem compromisso.',
    relatedServices: ['obras-remodelacao'],
    searchVolume: '1000-3000/mois, forte hausse',
  },
  {
    slug: 'obras-sem-licenca-portugal',
    title: 'Obras Sem Licença em Portugal: O Que Pode Fazer Legalmente',
    metaTitle: 'Obras Sem Licença em Portugal: Guia Legal Completo 2026 | VITFIX',
    metaDesc: 'Que obras pode fazer sem licença da câmara em Portugal? Guia completo sobre obras isentas, comunicação prévia e licenciamento. Evite multas.',
    category: 'obras',
    icon: '📋',
    datePublished: '2026-03-18',
    // Article relu le 23/10/2026 contre le texte officiel en vigueur : RJUE (DL 555/99) republié en annexe du DL 108/2026
    // (DR, 1.ª série, n.º 104, 29/05/2026), en vigueur le 01/10/2026 (art. 13.º n.º 1 réécrit par le DL 155-B/2026), avec la
    // Declaração de Retificação n.º 29-A/2026/1 (art. 4.º n.º 2 f) cité dans sa version rectifiée ; aucun autre article cité
    // n'est rectifié). Articles cités : 2.º c), d), f) ; 4.º n.º 2 c), d), f), i), n.º 4 d), e), j), n.os 5 et 6 ; 4.º-A n.º 2 ;
    // 6.º n.º 1 a), b), e), n.os 8 et 12 ; 6.º-A n.º 1 a), b), g), h), i), j) et n.º 2 ; 23.º n.os 1 et 2 ; 34.º n.º 2 ; 35.º
    // n.os 1 et 8 ; 80.º-A n.os 1, 3 et 5 ; 98.º n.º 1 b), c), j), r) et n.os 2, 3, 4 et 6 ; 102.º-A n.os 1 à 3 et 5 à 9 ; 102.º-B ;
    // 105.º ; 106.º n.os 1, 2 et 4. Code civil art. 1422.º n.os 2 et 3 et Regulamento Geral do Ruído (DL 9/2007) art. 16.º :
    // versions consolidées de la PGDL. Climatisation : aucune règle propre dans le RJUE, renvoi à la câmara. Corrigé : couleur
    // de façade (obra de alteração, licença ou comunicação prévia et non « comunicação prévia »), coimas (500 € à 5 000 €
    // faux), délais, reconstrução et changement d'usage (plus de licença), mur porteur, fenêtres, horaires de bruit.
    // Relecture du même jour : réserve du règlement municipal sur la couleur de façade et la fenêtre (6.º n.º 1 c) et 6.º-A
    // n.º 1 i)) ; comunicação prévia « por via eletrónica, na plataforma que a câmara indicar » (8.º-A n.os 1 et 2 : la
    // plateforme nationale n'est obligatoire qu'« a partir da sua disponibilização », sa mise en service n'est pas
    // vérifiable au 23/10/2026) ; « tem de declarar » (35.º n.º 8 : « deve ») ; « pintar com a mesma cor » (2.º d) et f)).
    // Intro inchangée (exacte, et reprise en extrait sur /pt/blog/, les pages ville et les pages obras-remodelacao : pas
    // de modification en cascade). dateModified à aligner sur le jour de la mise en production (docs/seo/journal-pt.md).
    dateModified: '2026-10-23',
    intro: 'Uma das dúvidas mais comuns de quem quer fazer obras em casa é saber se precisa de licença da câmara municipal. A legislação portuguesa distingue vários tipos de procedimentos conforme a natureza e dimensão da obra. Fazer obras sem a devida autorização pode resultar em multas pesadas e até na obrigação de demolir o que foi construído. Saiba exatamente o que pode e não pode fazer.',
    sections: [
      {
        heading: 'Obras isentas de licenciamento',
        content: 'Segundo o Regime Jurídico da Urbanização e Edificação (RJUE, Decreto-Lei n.º 555/99, revisto pelo Decreto-Lei n.º 108/2026, em vigor desde 1 de outubro de 2026), estão isentas de licença e de comunicação prévia, entre outras, as seguintes obras (artigo 6.º, n.º 1): as obras de conservação, que mantêm o edifício como estava, como pintar com a mesma cor ou reparar a canalização, a eletricidade ou um pavimento; as obras de alteração no interior da casa que não mudem o exterior (alturas, fachadas, telhados) e não afetem a estabilidade do edifício, ou que, se mexerem na estrutura, sejam acompanhadas de projeto de estabilidade e de termo de responsabilidade de um técnico habilitado; as obras de reconstrução; e as obras de escassa relevância urbanística (artigo 6.º-A). Estas incluem, por exemplo, pequenas construções junto à casa que não confinem com a via pública, dentro de limites de altura (2,2 m ou a altura do rés do chão) e de área (10 m²), muros de vedação até 1,8 m que não confinem com a via pública, painéis solares fotovoltaicos que não excedam a área da cobertura nem ultrapassem a altura do edifício em mais de 1 m, a troca do revestimento exterior, do telhado ou das janelas por outros que melhorem a eficiência energética com um acabamento exterior idêntico ao original, e outras obras que o regulamento municipal qualifique como tal. Em imóveis classificados ou em vias de classificação, e em obras no exterior de imóveis situados na zona de proteção de um imóvel classificado, as regras são mais exigentes e pode ser precisa licença (artigo 4.º, n.º 2, alínea d), e artigo 6.º-A, n.º 2). Importante: uma obra isenta tem de cumprir na mesma os planos municipais e as normas técnicas de construção, e pode ser fiscalizada (artigo 6.º, n.º 8). E, salvo as obras de conservação feitas só no interior, quem promove a obra tem de informar a câmara municipal até cinco dias antes do início dos trabalhos, identificando quem os executa (artigo 80.º-A, n.os 1 e 3), e o proprietário ou o diretor da obra tem de afixar no local, no mesmo prazo, um aviso visível da via pública (artigo 80.º-A, n.º 5).',
      },
      {
        heading: 'Comunicação prévia: quando é necessária',
        content: 'A comunicação prévia é uma declaração dirigida ao presidente da câmara municipal e apresentada por via eletrónica (artigo 35.º, n.º 1), na plataforma que a câmara indicar. Se estiver corretamente instruída, permite fazer a obra depois de pagar as taxas devidas e de informar a câmara do início dos trabalhos, sem esperar por uma decisão (artigo 34.º, n.º 2). A câmara verifica depois, em controlo sucessivo, e, se as normas não forem cumpridas, tem de declarar a comunicação inepta, impedir a obra e mandar repor a legalidade (artigo 35.º, n.º 8). Estão sujeitas a comunicação prévia, entre outras operações (artigo 4.º, n.º 4): a construção de uma piscina associada à casa (alínea j)); as obras de construção, alteração, ampliação ou demolição numa área abrangida por plano de pormenor, unidade de execução ou loteamento que já defina os alinhamentos, as alturas, o número de pisos e a área de construção (alínea d)); e as obras de construção, alteração ou ampliação numa zona urbana consolidada que respeitem os planos municipais, de que não resulte um edifício mais alto do que a altura mais frequente das fachadas desse lado da rua e que não estejam sujeitas a cedências (alínea e)). Quando a obra está sujeita a comunicação prévia, não se pode optar pela licença (artigo 4.º, n.º 6). A comunicação prévia com prazo é um procedimento diferente, para a utilização ou a mudança de uso de um edifício ou de uma fração que não seja precedida de obras sujeitas a licença, a comunicação prévia ou a informação prévia favorável (artigo 4.º, n.º 5).',
      },
      {
        heading: 'Licença de obras: quando é obrigatória',
        content: 'Estão sujeitas a licença, nomeadamente (artigo 4.º, n.º 2): as obras de construção, de alteração ou de ampliação que não estejam sujeitas a comunicação prévia (alínea c)), o que abrange, fora dos casos de comunicação prévia, as obras que mudam o exterior de um edifício, como pode ser o caso de abrir uma janela numa parede exterior ou de mudar a cor da fachada, salvo se o regulamento municipal qualificar a obra como de escassa relevância urbanística (artigo 6.º-A, n.º 1, alínea i)); em regra, as obras de conservação, reconstrução, ampliação, alteração ou demolição de imóveis classificados ou em vias de classificação, e as obras de construção, ampliação, alteração exterior ou demolição de imóveis situados na zona de proteção de um imóvel classificado (alínea d)); as demolições que não façam parte de uma obra de reconstrução (alínea f)); e as obras de que resulte a remoção de azulejos de fachada (alínea i)). Pelo contrário, a reconstrução de um edifício que reponha a composição de todas as fachadas e a cobertura está isenta de licença e de comunicação prévia (artigo 2.º, alínea c), e artigo 6.º, n.º 1, alínea e)), e mudar o uso de uma fração sem obras, por exemplo de habitação para comércio, passa por comunicação prévia com prazo e não por licença (artigo 4.º, n.º 5). O pedido de licença é instruído com os projetos de arquitetura e das especialidades. Nas obras de edificação, a câmara municipal tem 20 dias para a deliberação final, contados da entrega dos projetos das especialidades ou, se estes foram entregues com o pedido, da aprovação do projeto de arquitetura; se não decidir nesse prazo, o pedido considera-se deferido tacitamente (artigo 23.º, n.os 1 e 2). A licença é titulada, entre outros documentos, pelo comprovativo do pagamento das taxas devidas (artigo 4.º-A, n.º 2).',
      },
      {
        heading: 'Multas por obras ilegais',
        content: 'Fazer obras sem o procedimento devido é uma contraordenação, punida com coima. Fazer uma obra sujeita a licença ou a comunicação prévia sem esse título é punível com coima de 500€ a 200 000€ para uma pessoa singular e de 1 500€ a 450 000€ para uma pessoa coletiva (artigo 98.º, n.º 1, alínea r), e n.º 2). Fazer a obra em desconformidade com o projeto ou com as condições da licença ou da comunicação prévia dá coima de 1 500€ a 200 000€ para uma pessoa singular e de 3 000€ a 450 000€ para uma pessoa coletiva (alínea b) e n.º 3). Começar os trabalhos sem ter informado a câmara municipal, mesmo numa obra isenta, é punível com coima de 500€ a 100 000€ para uma pessoa singular e de 1 500€ a 250 000€ para uma pessoa coletiva (alínea c) e n.º 4), e não afixar o aviso da obra, com coima de 250€ a 50 000€ para uma pessoa singular e de 1 000€ a 100 000€ para uma pessoa coletiva (alínea j) e n.º 6). Além da coima, o presidente da câmara municipal pode embargar a obra, isto é, mandar suspender os trabalhos (artigo 102.º-B), ordenar trabalhos de correção ou alteração (artigo 105.º) e ordenar a demolição total ou parcial da obra ou a reposição do terreno; se a ordem não for cumprida no prazo fixado, a demolição ou a reposição é feita por conta do infrator (artigo 106.º, n.os 1 e 4). Seguir o procedimento certo desde o início evita estes riscos.',
      },
      {
        heading: 'Obras em apartamentos: regras de condomínio',
        content: 'Se vive num apartamento, além das regras da câmara municipal há as regras da propriedade horizontal e do condomínio. Os condóminos não podem prejudicar, com obras novas ou por falta de reparação, a segurança, a linha arquitetónica ou o arranjo estético do edifício, e as obras que modifiquem a linha arquitetónica ou o arranjo estético, como pode ser o caso de fechar uma varanda, só podem ser feitas com autorização prévia da assembleia de condóminos, aprovada por maioria que represente dois terços do valor total do prédio (Código Civil, artigo 1422.º, n.os 2 e 3). As obras de recuperação, remodelação ou conservação feitas no interior de edifícios de habitação, comércio ou serviços que façam ruído só podem ser realizadas em dias úteis, entre as 8 e as 20 horas, e o responsável pela obra tem de afixar, em local acessível aos utilizadores do edifício, a duração prevista dos trabalhos (Regulamento Geral do Ruído, artigo 16.º). Leia também o regulamento do condomínio, que pode ter regras próprias, e combine com a administração do condomínio a proteção das escadas, do elevador e da entrada durante a obra.',
      },
      {
        heading: 'Como legalizar obras já feitas',
        content: 'Se já fez obras sem o procedimento devido, a lei prevê a legalização sempre que seja possível pôr a obra em conformidade com as regras em vigor: a câmara municipal notifica os interessados para a legalizar e fixa um prazo (artigo 102.º-A, n.º 1). Antes de avançar, pode pedir à câmara que lhe diga em que termos a legalização se deve fazer, e a câmara tem 15 dias para responder (n.º 6). O pedido é instruído com os elementos exigíveis para o caso concreto, e a câmara pode pedir os projetos das especialidades e os termos de responsabilidade, nomeadamente para garantir a segurança e a saúde públicas (n.os 2 e 3). Pode ser dispensado o cumprimento de normas técnicas que se tornaram impossíveis de cumprir ou que não seja razoável exigir, se se provar que a obra cumpria as condições técnicas em vigor à data em que foi feita (n.º 5). Se os interessados não promoverem a legalização, a câmara pode fazê-la oficiosamente, cobrando as taxas do regulamento municipal, quando a obra não implique cálculos de estabilidade (n.os 8 e 9). A demolição pode ser evitada se a obra puder ser licenciada ou objeto de comunicação prévia, ou ficar conforme com trabalhos de correção ou alteração (artigo 106.º, n.º 2). Cada município aprova regulamentos próprios para a legalização (artigo 102.º-A, n.º 7): consulte o serviço de urbanismo da sua câmara municipal sobre o seu caso.',
      },
      {
        heading: 'Exemplos práticos: preciso de licença para isto?',
        content: 'Para esclarecer as dúvidas mais comuns, eis alguns exemplos práticos, fora de imóveis classificados e das suas zonas de proteção, onde as regras são mais exigentes. Pintar o interior da casa: isento, e nem é preciso informar a câmara. Pintar a fachada com a mesma cor: é uma obra de conservação, isenta de licença e de comunicação prévia, mas a câmara tem de ser informada até cinco dias antes e o aviso da obra tem de ser afixado no local. Pintar a fachada com uma cor diferente: mudar a cor do revestimento exterior é uma obra de alteração, que pode precisar de licença ou de comunicação prévia; confirme na câmara municipal antes de começar. Substituir o pavimento interior: isento de licença e de comunicação prévia. Trocar as janelas: isento se as novas melhorarem a eficiência energética, mantiverem a geometria e tiverem o mesmo acabamento exterior, mas a câmara tem de ser informada antes; se mudarem a cor, o material ou o desenho, é uma obra de alteração que pode precisar de licença ou de comunicação prévia. Remodelar a cozinha sem mexer em paredes: isento de licença e de comunicação prévia. Demolir uma parede divisória que não seja estrutural: isento de licença e de comunicação prévia, desde que não mude o exterior, mas a câmara tem de ser informada até cinco dias antes. Demolir ou alterar uma parede estrutural no interior: só fica isento se a obra for acompanhada de projeto de estabilidade e de termo de responsabilidade de um técnico habilitado (e, quando exigido, de projeto de reforço sísmico), entregues à câmara com a informação de início dos trabalhos; sem eles, precisa de licença ou de comunicação prévia. Instalar ar condicionado com unidade exterior: o RJUE não tem uma regra própria para estes aparelhos; depende do regulamento municipal e, num prédio, das regras do condomínio, por isso confirme na câmara municipal. Construir uma piscina junto à casa: comunicação prévia. Fechar uma varanda com vidro: muda a fachada e pode aumentar a área de construção, por isso é em regra uma obra de alteração ou de ampliação, sujeita a licença ou a comunicação prévia; num prédio, pode precisar também da autorização da assembleia de condóminos.',
      },
    ],
    ctaText: 'Vai fazer obras e não sabe se precisa de licença? Contacte a VITFIX: ajudamos em todo o processo.',
    relatedServices: ['obras-remodelacao'],
    searchVolume: '300-1000/mois, stable',
  },
  {
    slug: 'iva-6-obras-remodelacao-portugal',
    title: 'IVA de 6% em Obras de Remodelação: Como Beneficiar',
    metaTitle: 'IVA de 6% em Obras de Remodelação: Guia Completo | VITFIX',
    metaDesc: 'Saiba como beneficiar do IVA reduzido de 6% em obras de remodelação em Portugal. Condições, requisitos e quanto pode poupar. Guia atualizado 2026.',
    category: 'obras',
    icon: '🧾',
    datePublished: '2026-03-18',
    dateModified: DATA_REGRAS_DIREITO,
    intro: 'Em Portugal, as obras de remodelação e conservação em habitações podem beneficiar de uma taxa de IVA reduzida de 6%, em vez dos habituais 23%. Esta diferença pode representar milhares de euros de poupança. Mas nem todas as obras têm direito a essa taxa e há condições específicas a cumprir. Este guia explica tudo o que precisa de saber para beneficiar desta vantagem fiscal.',
    sections: [
      {
        heading: 'O que diz a lei sobre o IVA reduzido',
        content: 'A aplicação da taxa reduzida de IVA, de 6% no continente, a obras de remodelação está prevista na verba 2.27 da Lista I anexa ao Código do IVA. Aplica-se a empreitadas de beneficiação, remodelação, renovação, restauro, reparação ou conservação de imóveis, ou de partes autónomas destes, afetos à habitação, com exceção dos trabalhos de limpeza, da manutenção dos espaços verdes e das obras que abranjam piscinas, saunas, campos de ténis, golfe ou minigolfe e instalações similares. A condição principal é que o imóvel seja usado como habitação: a lei não exige uma idade mínima nem que seja habitação própria. Esta medida visa incentivar a reabilitação do parque habitacional português, que inclui muitos edifícios antigos a necessitar de obras.',
      },
      {
        heading: 'Condições para beneficiar do IVA de 6%',
        content: 'Para ter a taxa reduzida, a obra tem de cumprir todas estas condições. O imóvel não pode estar licenciado para outros fins, tem de ser usado como habitação quando as obras começam e tem de continuar a sê-lo depois: ficam de fora os espaços comerciais, os escritórios e as casas devolutas (vazias) antes ou depois das obras, incluindo as compradas vazias para remodelar. Sair de casa só durante as obras não retira a taxa reduzida. Os trabalhos têm de ser de conservação, remodelação ou reparação, e não de construção nova. Tem de ser uma empreitada, ou seja, uma obra com um preço total combinado à partida, e não trabalho pago ao dia. A fatura é passada ao dono da obra, que pode ser o proprietário, o inquilino ou o condomínio. São as regras da Autoridade Tributária: Ofício-Circulado n.º 30135, de 26 de setembro de 2012, e informações vinculativas n.º 27048, de 28 de novembro de 2024, e n.º 28005, de 30 de maio de 2025. A taxa aplica-se à mão de obra e aos materiais fornecidos pelo empreiteiro, desde que estes não ultrapassem 20% do valor total da obra; acima disso, todos os materiais pagam 23%.',
      },
      {
        heading: 'Quanto pode poupar com o IVA de 6%',
        content: 'A diferença entre pagar 23% e 6% de IVA pode ser muito significativa. Numa obra de 10 000€ (sem IVA), pagaria 2 300€ de IVA a 23% mas apenas 600€ a 6%, uma poupança de 1 700€. Numa obra de 20 000€, a poupança sobe para 3 400€. Numa remodelação completa de 40 000€, a poupança atinge 6 800€. Para uma moradia completa de 80 000€, pode poupar até 13 600€ em IVA. São as poupanças máximas, quando os materiais não passam de 20% do valor total e toda a fatura paga 6%; acima desse limite, só se poupa na mão de obra. Estes valores demonstram a importância de garantir que a taxa correta é aplicada. Se o empreiteiro aplicar 23% numa obra com direito a 6%, está a pagar a mais.',
      },
      {
        heading: 'Que obras têm direito ao IVA de 6%',
        content: 'Têm direito à taxa reduzida as seguintes obras em imóveis usados como habitação: remodelação de cozinhas e casas de banho, pintura interior e exterior, substituição de pavimentos e revestimentos, reparação e substituição de canalização e eletricidade, aplicação de isolamento térmico (capoto/ETICS), impermeabilização de telhados e terraços, reparação de telhados e coberturas, substituição de caixilharia e janelas, e construção de divisórias interiores em pladur. O fornecimento de aparelhos de aquecimento ou de ar condicionado, de cozinhas, de eletrodomésticos e de móveis fica fora da verba 2.27, mesmo numa habitação (Ofício-Circulado n.º 30135). Ficam também fora da verba 2.27 as ampliações (aumento da área), a reconstrução, a construção nova (mesmo em terreno com edifício demolido), as obras em imóveis comerciais, a limpeza, a manutenção de espaços verdes e as obras em piscinas, saunas, campos de ténis ou golfe. Outras verbas da mesma lista dão a taxa reduzida a certas obras, com condições próprias. A 2.23 abrange a reabilitação de edifícios em área de reabilitação urbana (ARU): pergunte à câmara municipal se a morada fica numa ARU. A 2.42, criada pelo Decreto-Lei n.º 97/2026, de 20 de maio, abrange a construção ou a reabilitação de habitação para venda ou arrendamento, com limites de preço e de renda.',
      },
      {
        heading: 'Materiais: a regra dos 20%',
        content: 'Um ponto que gera muita confusão é a regra dos materiais. Os materiais fornecidos e incorporados pelo empreiteiro beneficiam da taxa de 6% desde que não ultrapassem 20% do valor total da obra. Se ultrapassarem este limite, todos os materiais pagam 23%, e não apenas a parte acima dos 20%. Por exemplo, numa obra de 10 000€ em que os materiais representam 1 500€ (15%), tudo é faturado a 6%. Mas se os materiais representam 3 000€ (30%), os 3 000€ de materiais pagam 23% e só os 7 000€ de mão de obra pagam 6%, desde que a fatura separe os dois valores: se só indicar o preço global, toda a obra paga 23%. Os materiais comprados diretamente pelo proprietário numa loja pagam sempre 23% de IVA, independentemente de serem para uma remodelação. Por isso, pode ser vantajoso que o empreiteiro forneça os materiais, desde que o total fique dentro dos 20%.',
      },
      {
        heading: 'Erros comuns e como evitá-los',
        content: 'Os erros mais comuns na aplicação do IVA reduzido incluem o empreiteiro aplicar 23% por desconhecimento ou para simplificar: peça sempre a aplicação dos 6% se a obra tem direito à taxa reduzida. Outro erro é aceitar uma fatura só com o preço global quando os materiais passam de 20%: sem os materiais separados da mão de obra, toda a obra paga 23%. A fatura deve ainda indicar "Taxa reduzida ao abrigo da verba 2.27 da Lista I anexa ao CIVA" e identificar o dono da obra e o imóvel. Misturar obras em partes habitacionais e comerciais do mesmo edifício sem separar corretamente a faturação também é problemático. Em caso de dúvida, consulte um contabilista ou peça informação vinculativa às Finanças.',
      },
    ],
    ctaText: 'Vai fazer obras de remodelação? Na VITFIX, aplicamos sempre a taxa de IVA correta, sem surpresas na fatura.',
    relatedServices: ['obras-remodelacao'],
    searchVolume: '200-600/mois, forte hausse',
  },
  {
    slug: 'quanto-custa-remodelar-cozinha',
    title: 'Quanto Custa Remodelar uma Cozinha em Portugal?',
    metaTitle: 'Quanto Custa Remodelar uma Cozinha em Portugal? | VITFIX',
    metaDesc: 'O que faz variar o preço de uma cozinha em Portugal: renovação ligeira, intermédia ou completa, móveis, bancada e eletrodomésticos. Orçamento gratuito.',
    category: 'obras',
    icon: '🍳',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'A cozinha é uma das divisões mais importantes da casa e também uma das mais caras de remodelar. Os custos variam enormemente conforme o que se pretende, desde uma simples renovação de portas e bancada até uma remodelação completa com alteração de layout. Este guia explica o que faz variar o custo e como pedir um orçamento gratuito e detalhado.',
    sections: [
      {
        heading: 'Níveis de remodelação',
        content: 'A remodelação de uma cozinha pode ser dividida em três níveis, e o custo e a duração crescem de um para o outro. A renovação ligeira inclui pintura, substituição de portas de armários, nova bancada e troca de torneira. A remodelação intermédia traz móveis novos, eletrodomésticos, revestimentos e iluminação, mantendo a disposição. A remodelação completa inclui demolição total, alteração de layout, canalização nova e eletricidade nova: tudo novo.',
      },
      {
        heading: 'Decomposição dos custos',
        content: 'Numa remodelação completa, os custos distribuem-se por várias rubricas: demolição e remoção de entulho; canalização (água e esgotos); eletricidade (pontos de luz, tomadas, quadro); revestimento de paredes e chão (azulejos ou outro); móveis de cozinha, a rubrica que mais varia; bancada, conforme o material (laminado, granito, quartzo, Silestone); eletrodomésticos de encastre; torneira e lava-loiça; iluminação; pintura e acabamentos finais. Peça um orçamento gratuito e detalhado.',
      },
      {
        heading: 'Bancadas: comparação de materiais',
        content: 'A bancada é um dos elementos mais visíveis e utilizados da cozinha, e o preço varia muito conforme o material. O laminado (tipo Formica) é a opção mais económica, resistente ao uso diário mas vulnerável a cortes e calor intenso. O granito é uma opção clássica e durável, que resiste ao calor e aos riscos. O quartzo compacto (Silestone, Caesarstone) é a escolha mais popular em remodelações modernas, muito resistente, higiénico e disponível em muitas cores. O Dekton é uma opção premium ultrarresistente. A madeira maciça oferece um visual quente e natural, mas requer manutenção regular.',
      },
      {
        heading: 'Dicas para poupar na remodelação da cozinha',
        content: 'É possível obter uma cozinha bonita e funcional sem gastar uma fortuna. Considere renovar as portas dos armários em vez de substituir os móveis inteiros: se a estrutura está em bom estado, novas portas e puxadores transformam completamente o aspeto por uma fração do custo. Mantenha a disposição existente se possível: mover a posição do lava-loiça, fogão ou frigorífico implica mexer em canalização e eletricidade, o que aumenta muito o custo. Compare preços de eletrodomésticos online e em várias lojas antes de comprar. Escolha azulejos nacionais de boa qualidade em vez de importados: a cerâmica portuguesa tem excelente relação qualidade-preço. Peça orçamento a pelo menos 3 empresas diferentes para garantir que obtém o melhor preço.',
      },
      {
        heading: 'Erros comuns na remodelação de cozinhas',
        content: 'Evite estes erros frequentes que encarecem ou complicam a obra. Não planear a iluminação adequadamente: uma cozinha precisa de luz geral, luz de trabalho sobre a bancada e luz ambiente. Esquecer as tomadas: uma cozinha moderna precisa de muitas tomadas para pequenos eletrodomésticos. Escolher materiais bonitos mas pouco práticos: o pavimento da cozinha deve ser resistente à água e fácil de limpar. Não prever espaço de arrumação suficiente: este é o erro mais lamentado após a obra. Não considerar a ventilação e a exaustão: o exaustor deve ter potência adequada e saída para o exterior. Começar a obra sem ter todos os materiais disponíveis: atrasos na entrega de um material podem parar toda a obra.',
      },
    ],
    ctaText: 'Quer remodelar a sua cozinha? Peça um orçamento gratuito e detalhado à VITFIX.',
    relatedServices: ['obras-remodelacao'],
    searchVolume: '500-1500/mois, forte hausse',
  },
  {
    slug: 'quanto-custa-remodelar-casa-de-banho',
    title: 'Quanto Custa Remodelar uma Casa de Banho em Portugal?',
    metaTitle: 'Quanto Custa Remodelar uma Casa de Banho em Portugal? | VITFIX',
    metaDesc: 'O que faz variar o preço de uma casa de banho em Portugal: base de duche, banheira, impermeabilização e revestimentos. Orçamento gratuito e detalhado.',
    category: 'obras',
    icon: '🚿',
    datePublished: '2026-03-18',
    dateModified: DATA_FONTES_BLOG,
    intro: 'Há várias razões para remodelar uma casa de banho: louças datadas, problemas de humidade, vontade de substituir a banheira por base de duche, ou simplesmente modernizar o espaço. Este guia explica o que faz variar o custo da remodelação e como pedir um orçamento gratuito e detalhado.',
    sections: [
      {
        heading: 'Tipos de remodelação',
        content: 'O preço e a duração variam conforme a extensão da remodelação. Uma renovação simples substitui as louças, as torneiras e os acessórios, mantendo os revestimentos. Uma remodelação intermédia acrescenta novos revestimentos de parede e chão e uma torneira nova. Uma remodelação completa inclui demolição total, impermeabilização, canalização e eletricidade: tudo novo. Os materiais topo de gama encarecem qualquer uma delas.',
      },
      {
        heading: 'Substituir banheira por base de duche',
        content: 'A substituição simples consiste em remover a banheira, colocar a base de duche e o resguardo e revestir a parede exposta. Esta opção é ideal quando não se quer fazer uma remodelação completa. Os benefícios são significativos: maior acessibilidade (especialmente para idosos), mais espaço útil na casa de banho, menor consumo de água, e aspeto mais moderno. A base de duche pode ser em acrílico (mais económica), em resina (mais durável e estética), ou embutida no pavimento com sistema de calha (mais cara mas visualmente limpa).',
      },
      {
        heading: 'Decomposição dos custos',
        content: 'Numa remodelação completa de uma casa de banho, os custos distribuem-se por várias rubricas: demolição e remoção de entulho; impermeabilização (essencial para evitar infiltrações); canalização; eletricidade; revestimentos cerâmicos de parede e chão, que dependem muito do tipo de cerâmica; louças sanitárias (sanita, lavatório, base de duche ou banheira); torneiras e acessórios; móvel de casa de banho; resguardo de duche; espelho e iluminação; e a mão de obra. Peça um orçamento gratuito e detalhado.',
      },
      {
        heading: 'Impermeabilização: o passo que não pode falhar',
        content: 'A impermeabilização é o passo mais importante na remodelação de uma casa de banho, mas infelizmente é muitas vezes negligenciada para poupar tempo ou dinheiro. Uma impermeabilização mal feita resulta em infiltrações que danificam o andar de baixo, bolor nas paredes e, eventualmente, na necessidade de refazer toda a obra. A impermeabilização deve ser aplicada em todas as paredes da zona de banho (até pelo menos 1,80m de altura), em todo o pavimento, e nas junções parede-pavimento. Os materiais mais utilizados são membranas líquidas (aplicadas como tinta) e bandas impermeabilizantes nas junções. O custo é relativamente baixo comparado com o de reparar infiltrações depois.',
      },
      {
        heading: 'Tendências de design 2026',
        content: 'As casas de banho em Portugal estão a seguir várias tendências em 2026. Os revestimentos de grande formato (60x120cm ou maiores) são cada vez mais populares: menos juntas significa menos manutenção e aspeto mais limpo. As cores neutras e naturais dominam: tons de bege, cinza suave e branco quente em vez do branco frio tradicional. Os móveis suspensos são preferidos por facilitarem a limpeza do chão. A iluminação LED integrada em espelhos e nichos substitui as tradicionais lâmpadas de teto. Torneiras de cor preta ou dourada escovada substituem o cromado clássico. Bases de duche niveladas com o pavimento (walk-in) são a escolha premium. Nichos embutidos na parede do duche substituem as tradicionais prateleiras para produtos.',
      },
    ],
    ctaText: 'Quer remodelar a sua casa de banho? Orçamento gratuito e detalhado na VITFIX.',
    relatedServices: ['obras-remodelacao', 'canalizador', 'impermeabilizacao'],
    searchVolume: '500-1500/mois, forte hausse',
  },
  {
    slug: 'capoto-isolamento-termico-quanto-custa',
    title: 'Capoto e Isolamento Térmico: Quanto Custa e Vale a Pena?',
    metaTitle: 'Capoto (ETICS) em Portugal: Preços 2026, Vantagens e Poupança | VITFIX',
    metaDesc: 'Quanto custa aplicar capoto (ETICS) em Portugal? Preços por m², poupança energética, materiais e tudo o que precisa de saber. Guia completo 2026.',
    category: 'isolamento',
    icon: '🏠',
    datePublished: '2026-03-18',
    // Prix réel de l'équipe VITFIX (53 à 58 €/m² sans IVA, matériel et main-d'œuvre, octobre 2026) à la place des fourchettes
    // de référence non sourcées (40-80 €/m² et totaux qui en découlaient, dont l'investissement de la section sur la poupança) ;
    // phrase d'IVA des incentivos alignée sur la Lista I du CIVA, taux du continent (art. 18.º n.º 1 et 3). Prix rattaché à la zone
    // de l'équipe (distritos do Porto, Braga e Aveiro, tous leurs concelhos, confirmés par le propriétaire le 28/10/2026), avec
    // IVA dès la première phrase. DATA_ZONA_DISTRITOS : à aligner sur le jour de la mise en production (docs/seo/journal-pt.md).
    // Puis poupança et écarts de prix sans source (EPS, lã mineral) retirés (décision du propriétaire du 19/12/2026) :
    // DATA_PRECOS_SEM_FONTE. Puis introduction sans affirmation non sourcée.
    dateModified: DATA_FONTES_BLOG,
    intro: 'O capoto, tecnicamente conhecido como sistema ETICS (External Thermal Insulation Composite System), melhora a eficiência energética de uma casa: o isolamento, aplicado pelo exterior das paredes, reduz as perdas de calor no inverno e a entrada de calor no verão. Este guia explica como funciona, quanto custa e como é aplicado.',
    sections: [
      {
        heading: 'O que é o capoto e como funciona',
        content: 'O capoto é um sistema de isolamento térmico aplicado pelo exterior das paredes de um edifício. Consiste em placas de material isolante (EPS, lã mineral ou XPS) coladas e fixadas mecanicamente à fachada existente, revestidas com uma armadura de fibra de vidro e um reboco final de acabamento. Funciona como um casaco para a casa: cria uma camada contínua de isolamento que elimina as pontes térmicas, os pontos onde o calor escapa mais facilmente. No inverno, mantém o calor dentro da casa, reduzindo a necessidade de aquecimento. No verão, impede o calor exterior de entrar, mantendo a casa mais fresca. Além do conforto térmico, protege a fachada das intempéries e dá ao edifício um aspeto renovado.',
      },
      {
        heading: 'Preços do capoto em 2026',
        content: 'Nos distritos do Porto, Braga e Aveiro, a equipa VITFIX aplica capoto (sistema ETICS) por 53 a 58 € por m², sem IVA, com material e mão de obra, ou seja, entre 56,18 € e 71,34 € por m² com IVA, conforme a taxa aplicável à obra (preços de outubro de 2026). A taxa é de 23% (taxa normal) ou de 6% em certas obras da Lista I do Código do IVA, como as da verba 2.27 (empreitadas de beneficiação, remodelação, renovação, restauro, reparação ou conservação de imóveis ou partes autónomas destes afetos à habitação; os materiais incorporados pagam 23% quando excedem 20% do valor global da prestação de serviços) ou as da verba 2.23 (reabilitação de edifícios em área de reabilitação urbana). Para uma moradia com 150 m² de fachada, a simples multiplicação dá 7 950 a 8 700 €, sem IVA (8 427 a 10 701 € com IVA); é uma conta, não um orçamento. O preço final depende da espessura do isolamento, do estado da fachada e das condições de acesso, e o orçamento é gratuito.',
      },
      {
        heading: 'Poupança energética',
        content: 'O capoto reduz as perdas de calor pelas paredes e, com elas, os custos de aquecimento no inverno e de arrefecimento no verão. A poupança depende do isolamento atual da casa, da espessura do isolamento, da exposição e dos hábitos de consumo da família. Além da poupança direta, o isolamento valoriza o imóvel ao melhorar a classe energética, um fator cada vez mais importante na compra e venda de casas.',
      },
      {
        heading: 'EPS vs. lã mineral: qual escolher',
        content: 'Os dois materiais isolantes mais utilizados em sistemas ETICS são o EPS (poliestireno expandido) e a lã mineral. O EPS é mais económico, mais leve e mais fácil de trabalhar. Tem excelente desempenho térmico e é a escolha mais comum para moradias e edifícios baixos. A sua principal limitação é o comportamento ao fogo (classe E) e o facto de não oferecer isolamento acústico significativo. A lã mineral é incombustível (classe A1 ao fogo), o que a torna obrigatória em edifícios com mais de 28 metros de altura e recomendada para zonas com requisitos específicos de proteção contra incêndio. Oferece também melhor isolamento acústico. O seu custo é superior ao do EPS. Para a maioria das moradias e edifícios baixos na região de Marco de Canaveses, o EPS é a escolha mais adequada e económica.',
      },
      {
        heading: 'Incentivos fiscais e apoios',
        content: 'Existem vários incentivos que tornam o isolamento térmico mais acessível em Portugal. No continente, a taxa reduzida de IVA de 6% só se aplica a certas obras (Código do IVA, Lista I, por exemplo as verbas 2.23 e 2.27, nas condições indicadas na secção dos preços); nas restantes, a taxa é a normal, de 23%. Nos Açores e na Madeira, as Assembleias Legislativas regionais podem fixar taxas reduzidas próprias (Código do IVA, artigo 18.º, n.º 3). O Fundo Ambiental disponibiliza periodicamente apoios para eficiência energética residencial, que podem cobrir até 70% do custo do isolamento (com limites máximos por habitação). O PRR (Plano de Recuperação e Resiliência) inclui programas de eficiência energética para edifícios. Alguns municípios oferecem isenções ou reduções de taxas para obras que melhorem a eficiência energética. Consulte a ADENE (Agência para a Energia) e a sua câmara municipal para informação atualizada sobre os apoios disponíveis.',
      },
      {
        heading: 'O processo de aplicação',
        content: 'A aplicação de capoto segue um processo estruturado que demora geralmente entre 1 e 3 semanas para uma moradia. Primeiro, faz-se a preparação da fachada: limpeza, reparação de fissuras e tratamento de eventuais problemas de humidade. Depois, aplicam-se os perfis de arranque na base e os perfis de canto. As placas de isolamento são coladas com argamassa e fixadas mecanicamente com buchas. A camada de base (argamassa armada com rede de fibra de vidro) é aplicada sobre as placas. Após secagem, aplica-se o primário e o revestimento final de acabamento. O processo deve ser executado em condições climatéricas adequadas, sem chuva e com temperaturas entre 5°C e 35°C. A qualidade da aplicação é determinante para a durabilidade do sistema, que pode ultrapassar os 25 anos se bem executado.',
      },
    ],
    ctaText: 'Quer aplicar capoto na sua casa? Orçamento gratuito e sem compromisso na VITFIX.',
    relatedServices: ['isolamento-termico'],
    searchVolume: '100-400/mois, forte hausse',
  },
  {
    slug: 'como-escolher-empreiteiro-confianca',
    title: 'Como Escolher um Empreiteiro de Confiança em Portugal',
    metaTitle: 'Como Escolher um Empreiteiro de Confiança? Guia Completo | VITFIX',
    metaDesc: 'Como escolher um empreiteiro de confiança para obras em Portugal? Critérios, sinais de alerta, garantias e direitos do consumidor. Guia prático.',
    category: 'obras',
    icon: '🤝',
    datePublished: '2026-03-18',
    dateModified: DATA_ENUNCIADOS_CORRIGIDOS,
    intro: 'Escolher o empreiteiro certo é provavelmente a decisão mais importante de qualquer obra. Um bom empreiteiro transforma a experiência de remodelar numa operação tranquila. Um mau empreiteiro pode transformá-la num pesadelo de atrasos, custos adicionais e trabalho mal feito. Este guia ajuda-o a tomar a decisão certa.',
    sections: [
      {
        heading: 'Critérios essenciais de seleção',
        content: 'Antes de contratar um empreiteiro, verifique estes critérios fundamentais. O alvará ou certificado do IMPIC (Instituto dos Mercados Públicos, do Imobiliário e da Construção) é obrigatório para quem está estabelecido em Portugal e executa obras para clientes, seja empresa ou profissional por conta própria. Peça o número e verifique no site do IMPIC. O seguro de responsabilidade civil protege-o em caso de danos causados durante a obra. O seguro de acidentes de trabalho é obrigatório e protege os trabalhadores na sua obra. Referências de trabalhos anteriores: peça contactos de clientes anteriores e, se possível, visite obras já concluídas. Experiência documentada no tipo de obra que pretende: uma empresa especializada em construção nova pode não ser a melhor para uma remodelação, e vice-versa.',
      },
      {
        heading: 'Sinais de alerta: quando não contratar',
        content: 'Esteja atento a estes sinais que indicam potenciais problemas. Recusa em apresentar orçamento detalhado por escrito: um profissional sério formaliza sempre a proposta. Pedido de pagamento integral ou maioritário antes de começar a obra: o habitual é um adiantamento de 10-20% e pagamentos faseados conforme o progresso. Preço muito abaixo dos outros orçamentos: pode significar que vai usar materiais inferiores, subcontratar a preços muito baixos, ou que não incluiu tudo no orçamento. Sem NIF ou empresa registada: significa que não pode emitir fatura e que, sem ela, será mais difícil provar a obra e fazer valer a garantia legal. Indisponibilidade para assinar contrato: um contrato protege ambas as partes e é essencial para obras de valor significativo. Pressão para decidir rapidamente: um profissional de confiança dá-lhe tempo para pensar e comparar.',
      },
      {
        heading: 'O orçamento: o que deve incluir',
        content: 'Um bom orçamento deve ser detalhado e incluir a descrição pormenorizada de todos os trabalhos a realizar (por item ou por divisão), os materiais a utilizar (marca, modelo, quantidade), o custo da mão de obra separado dos materiais, o prazo de execução previsto (data de início e de conclusão), as condições de pagamento (faseamento, meios de pagamento), o prazo de validade do orçamento, a taxa de IVA aplicável (6% ou 23%), o que está e o que não está incluído (remoção de entulho, limpeza final, licenças), e as condições de revisão de preço em caso de imprevistos. Compare orçamentos item a item, não apenas o total: o mais barato no total pode ter os mesmos serviços a preços diferentes, com alguns itens subvalorizados que serão cobrados como extra durante a obra.',
      },
      {
        heading: 'O contrato de empreitada',
        content: 'Para obras acima de 5 000€, um contrato escrito é altamente recomendado; acima de 20 000€, é obrigatório (Lei n.º 41/2015, artigo 26.º). O contrato deve incluir a identificação completa das partes (nome, NIF, morada), o número do alvará ou certificado do empreiteiro, a descrição detalhada dos trabalhos (pode remeter para o orçamento como anexo), o preço total e as condições de pagamento, o prazo de execução e as penalizações por atraso, a garantia sobre os trabalhos (a legal é de 5 anos para os defeitos da obra e de pelo menos 3 anos para os equipamentos novos), as condições de resolução do contrato por ambas as partes, a responsabilidade por imprevistos e trabalhos adicionais, e o seguro de responsabilidade civil e acidentes de trabalho. Um contrato bem feito previne a maioria dos conflitos e dá-lhe proteção legal em caso de problemas.',
      },
      {
        heading: 'Pagamentos: como estruturar',
        content: 'A estrutura de pagamento mais segura para o cliente é a seguinte: 10-20% como adiantamento na assinatura do contrato ou no início da obra (para o empreiteiro comprar materiais iniciais), pagamentos faseados conforme marcos da obra (por exemplo, 20% após demolição e trabalhos de preparação, 20% após canalização e eletricidade, 20% após revestimentos, 20% na conclusão), e 5-10% retidos durante 30 dias após conclusão para garantir que não surgem problemas. Nunca pague a totalidade antecipadamente. Nunca pague em dinheiro sem recibo. Exija sempre fatura com IVA. Condicione cada pagamento à conclusão satisfatória da fase correspondente. Se o empreiteiro pedir adiantamentos muito elevados, isso pode indicar problemas de tesouraria, um sinal de alerta.',
      },
      {
        heading: 'Garantias e direitos do consumidor',
        content: 'Em Portugal, os seus direitos como consumidor em obras de construção e remodelação são protegidos pela lei. A garantia legal das obras numa casa é de 5 anos a contar da entrega e não cobre só a estrutura (artigo 1225.º do Código Civil). Os equipamentos novos que o empreiteiro fornece, como uma torneira ou um esquentador, têm garantia de pelo menos 3 anos (Decreto-Lei n.º 84/2021, artigo 12.º). Antes de aceitar a obra, verifique-a e comunique por escrito os defeitos visíveis: quem a aceita sem reserva pode perder a garantia quanto a eles (artigo 1219.º do Código Civil). Se descobrir um defeito mais tarde, comunique-o logo por escrito ao empreiteiro: tem 1 ano após a descoberta para o fazer, sempre dentro dos 5 anos. Em ambos os casos, tem 1 ano a contar da comunicação para agir em tribunal. O empreiteiro é obrigado a reparar os defeitos gratuitamente; se não o fizer, o cliente pode exigir a redução do preço ou, se a obra ficar inadequada ao fim a que se destina, a resolução do contrato. Antes de exigir a redução do preço, de resolver o contrato ou de contratar outro profissional e pedir o reembolso, dê ao empreiteiro, por escrito, um último prazo razoável e avise-o de que, passado esse prazo, considera a obrigação definitivamente não cumprida: sem esse aviso, o tribunal pode não lhe dar razão, salvo se o empreiteiro recusar claramente a reparação ou se esta falhar. Em caso de urgência manifesta, para evitar um dano maior, também pode mandar reparar sem dar esse prazo. Se mandar construir a casa a um profissional, a proteção é maior (Decreto-Lei n.º 84/2021, artigos 23.º a 25.º): 10 anos nos elementos estruturais, direito a escolher, em regra, entre a reparação, a redução do preço e a resolução do contrato, e 3 anos para agir depois de comunicar o defeito. Em caso de litígio, pode recorrer ao Centro de Arbitragem de Conflitos de Consumo da sua região. Guarde sempre toda a documentação: contrato, orçamento, faturas, e comunicações escritas (email, mensagens).',
      },
    ],
    ctaText: 'Procura um empreiteiro de confiança? Na VITFIX, todos os profissionais são verificados e dão garantia.',
    relatedServices: ['obras-remodelacao'],
    searchVolume: '200-500/mois, stable',
  },
  {
    slug: 'substituir-banheira-base-duche-preco',
    title: 'Substituir Banheira por Base de Duche: Guia Completo',
    metaTitle: 'Substituir Banheira por Base de Duche em Portugal | VITFIX',
    metaDesc: 'Quanto custa substituir a banheira por base de duche em Portugal? O que faz variar o preço, materiais, vantagens e processo completo.',
    category: 'canalizacao',
    icon: '🛁',
    datePublished: '2026-03-18',
    dateModified: DATA_FONTES_BLOG,
    intro: 'Substituir a banheira por uma base de duche tem várias vantagens: mais espaço, maior acessibilidade, menos consumo de água e um aspeto mais moderno. Mas quanto custa? Este guia explica o que faz variar o preço e como pedir um orçamento gratuito e detalhado.',
    sections: [
      {
        heading: 'Tipos de substituição',
        content: 'O custo varia conforme a complexidade da intervenção. A substituição simples consiste em remover a banheira, colocar uma base de duche standard em acrílico e um resguardo de vidro simples e revestir a parede exposta. A substituição intermédia junta uma base de duche em resina, um resguardo de vidro temperado fixo, revestimento cerâmico novo na zona do duche e uma torneira nova. A substituição premium inclui uma base de duche encastrada no pavimento (walk-in), um painel de vidro à medida, revestimento cerâmico em toda a casa de banho, um nicho embutido e uma torneira termostática nova. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.',
      },
      {
        heading: 'Tipos de bases de duche',
        content: 'A escolha da base de duche influencia significativamente o preço final. A base em acrílico é a mais económica. É leve, fácil de instalar e disponível em muitas dimensões. A sua principal desvantagem é que pode amarelecer com o tempo e risca com relativa facilidade. A base em resina (tipo Stonex ou equivalente) é mais resistente, disponível em cores e texturas variadas e tem uma aparência premium. A base em cerâmica é durável e fácil de limpar, mas mais pesada e frágil a impactos. A base embutida no pavimento (walk-in) exige um trabalho de encastramento. Oferece o visual mais moderno e elimina a necessidade de entrada elevada, sendo ideal para acessibilidade.',
      },
      {
        heading: 'Resguardos de duche: opções',
        content: 'O resguardo é o segundo componente mais importante (e visível) da substituição. A cortina de duche é a opção mais económica, mas menos estética e durável. O resguardo em acrílico é leve e económico, mas pode tornar-se opaco com o tempo. O painel fixo de vidro temperado é a opção mais popular em remodelações modernas, com visual limpo e manutenção fácil. A porta de vidro de correr é ideal para espaços reduzidos. A porta de vidro pivotante oferece maior abertura, mas necessita de espaço para abrir. O vidro temperado com tratamento anticalcário facilita a limpeza e mantém a transparência.',
      },
      {
        heading: 'Vantagens da base de duche vs. banheira',
        content: 'A substituição oferece múltiplas vantagens. Em termos de espaço, uma base de duche ocupa geralmente menos área do que uma banheira, libertando espaço na casa de banho. A acessibilidade melhora significativamente, especialmente para idosos ou pessoas com mobilidade reduzida: entrar e sair de um duche é muito mais fácil e seguro do que de uma banheira. O consumo de água reduz-se drasticamente: um duche de 5 minutos consome cerca de 50 litros, enquanto encher uma banheira requer 150 a 200 litros. A limpeza é mais fácil e rápida. E o aspeto da casa de banho moderniza-se instantaneamente.',
      },
      {
        heading: 'O processo passo a passo',
        content: 'O processo típico de substituição segue estas etapas. No primeiro dia, o profissional remove a banheira (cortando-a se necessário para facilitar a remoção), desliga e ajusta a canalização para a nova posição da base de duche, e prepara o pavimento (nivelamento, impermeabilização). No segundo dia, instala a base de duche com o ralo e a ligação ao esgoto, reveste a parede exposta (onde antes estava a banheira) com azulejo ou outro material impermeável, e instala a torneira do duche. No terceiro dia (se aplicável), monta o resguardo de vidro, faz os acabamentos finais (silicone, perfis, acessórios), e limpa o espaço. O processo pode ser mais rápido (1 dia) para substituições simples ou mais longo (4-5 dias) se incluir remodelação completa da casa de banho.',
      },
      {
        heading: 'Orçamento e garantia',
        content: 'O preço de uma substituição de banheira depende da base de duche, do resguardo, dos revestimentos e do estado da canalização. Na VITFIX, todos os canalizadores são verificados, dão garantia de 2 anos sobre o trabalho e apresentam orçamento detalhado antes de iniciar, sem surpresas no final.',
      },
    ],
    ctaText: 'Quer substituir a banheira por base de duche? Orçamento gratuito na VITFIX.',
    relatedServices: ['canalizador', 'obras-remodelacao'],
    searchVolume: '1000-3000/mois, forte hausse',
  },
  {
    slug: 'trocar-caixilharia-preco-portugal',
    title: 'Trocar Caixilharia: PVC vs Alumínio em 2026',
    metaTitle: 'Trocar Caixilharia: PVC vs Alumínio em Portugal | VITFIX',
    metaDesc: 'Quanto custa trocar a caixilharia em Portugal? Comparação PVC vs alumínio, o que faz variar o preço, poupança energética e quando vale a pena.',
    category: 'obras',
    icon: '🪟',
    datePublished: '2026-03-18',
    dateModified: DATA_REGRAS_DIREITO,
    intro: 'As janelas são um dos pontos mais críticos para o conforto térmico e acústico de uma casa. Segundo a ADENE (Agência para a Energia), as perdas de calor pelas janelas explicam cerca de 25% a 30% das necessidades de aquecimento (Guia da Eficiência Energética, 2013). Trocar a caixilharia é um investimento que se paga em conforto e poupança energética. Mas quanto custa e qual o material certo para si?',
    sections: [
      {
        heading: 'Caixilharia por material',
        content: 'O preço varia significativamente conforme o material e as dimensões da janela. O alumínio com corte térmico é o material mais popular em Portugal, resistente à corrosão e disponível em muitas cores. O PVC oferece excelente isolamento térmico e acústico, baixa manutenção e boa relação qualidade-preço. A madeira oferece o melhor aspeto estético e isolamento natural, mas exige manutenção periódica (envernizamento a cada 3-5 anos). O alumínio-madeira (exterior em alumínio, interior em madeira) combina a resistência do alumínio com a estética da madeira. O vidro duplo e a instalação entram no orçamento, que na VITFIX é gratuito e detalhado.',
      },
      {
        heading: 'PVC vs Alumínio: comparação detalhada',
        content: 'A escolha entre PVC e alumínio depende das suas prioridades. Em isolamento térmico, o PVC é superior: o material é naturalmente isolante, enquanto o alumínio conduz calor e necessita de corte térmico para ser eficaz. Em resistência e durabilidade, o alumínio é mais resistente a impactos e deformação, especialmente em janelas de grandes dimensões. Em manutenção, ambos são de baixa manutenção, mas o PVC pode amarelecer com exposição solar intensa ao longo de muitos anos. Em estética, o alumínio oferece perfis mais finos e elegantes, permitindo mais entrada de luz. O PVC tem perfis mais grossos. Em preço, o PVC é geralmente mais económico. Em reciclabilidade, ambos são recicláveis. Para a região do Tâmega e Sousa, onde os invernos são frios e húmidos, ambos os materiais com corte térmico e vidro duplo oferecem excelente desempenho.',
      },
      {
        heading: 'Vidro: simples, duplo ou triplo?',
        content: 'O tipo de vidro é tão importante quanto o material do caixilho. O vidro simples (4mm) está presente nas janelas mais antigas e oferece isolamento térmico e acústico mínimo: se ainda tem vidro simples, a substituição é altamente recomendada. O vidro duplo (4+16+4mm com câmara de ar ou árgon) é o standard atual, reduzindo as perdas térmicas em 50-60% face ao vidro simples. Com câmara de árgon em vez de ar, o desempenho melhora mais 10-15%. O vidro duplo com controlo solar inclui uma camada metalizada que reduz o ganho de calor no verão, ideal para fachadas expostas a sul e oeste. O vidro triplo oferece o melhor isolamento possível mas é significativamente mais caro e pesado: geralmente só se justifica em climas muito frios ou em edifícios passivos.',
      },
      {
        heading: 'Quanto se poupa com caixilharia nova?',
        content: 'A substituição de caixilharia antiga por moderna com vidro duplo reduz as perdas de calor e, com elas, a fatura de aquecimento; a poupança depende do estado das janelas antigas, da orientação da casa e do aquecimento utilizado. Em arrefecimento, vidros com controlo solar podem reduzir a necessidade de ar condicionado em 15-25%. Em conforto acústico, a redução de ruído exterior pode atingir 30-40 dB, transformando completamente a qualidade de vida em casas junto a estradas. A eliminação de correntes de ar frio junto às janelas melhora imediatamente o conforto térmico, mesmo sem alterar o sistema de aquecimento. Além da poupança energética, a caixilharia nova valoriza o imóvel.',
      },
      {
        heading: 'Processo de substituição e prazos',
        content: 'A substituição de caixilharia é um processo relativamente rápido e limpo. Para uma casa com 8-10 janelas, o trabalho demora geralmente 2 a 3 dias. O processo inclui medição exata de todas as janelas (feita antecipadamente, com fabricação por medida em 2-4 semanas), remoção cuidadosa da caixilharia antiga sem danificar as paredes, instalação da nova caixilharia com fixação mecânica e vedação com espuma e silicone, teste de funcionamento (abertura, fecho, estanquidade), e limpeza e recolha dos materiais antigos. A substituição de caixilharia não exige obras de alvenaria significativas na maioria dos casos, o que significa menos pó, menos barulho e menos transtorno. Em edifícios de apartamentos, pode ser necessária aprovação do condomínio se se alterar o aspeto exterior.',
      },
      {
        heading: 'Incentivos e IVA reduzido',
        content: 'A substituição de caixilharia num imóvel usado como habitação pode beneficiar de IVA reduzido a 6% (em vez de 23%), ao abrigo da verba 2.27 da Lista I anexa ao Código do IVA. As janelas novas contam como materiais: só pagam 6% se os materiais não ultrapassarem 20% do valor total da obra. Acima desse limite, todos os materiais pagam 23% e a taxa reduzida fica só para a mão de obra, que a fatura tem de separar. Além disso, o Fundo Ambiental disponibiliza periodicamente apoios para eficiência energética que podem incluir a substituição de janelas. As novas janelas melhoram a classe energética do imóvel na certificação, o que é cada vez mais importante para venda e arrendamento. Na região de Marco de Canaveses e Penafiel, existem bons fabricantes e instaladores locais, o que permite preços competitivos e prazos de entrega mais curtos do que na cidade do Porto.',
      },
    ],
    ctaText: 'Quer trocar a caixilharia? Peça orçamento gratuito na VITFIX: medição ao domicílio sem compromisso.',
    relatedServices: ['obras-remodelacao', 'isolamento-termico'],
    searchVolume: '500-2000/mois, forte hausse',
  },
  {
    slug: 'desentupir-canos-preco',
    title: 'Desentupir Canos: Métodos e Quando Chamar um Profissional',
    metaTitle: 'Desentupir Canos em Portugal: Métodos e Dicas | VITFIX',
    metaDesc: 'Quanto custa desentupir canos em Portugal? O que faz variar o preço, métodos profissionais vs. caseiros e quando chamar um canalizador.',
    category: 'canalizacao',
    icon: '🔧',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'Os entupimentos são um dos problemas de canalização mais comuns e incómodos. Podem afetar lavatórios, sanitas, banheiras, ralos de chuveiro e até a canalização principal do edifício. Saber quando pode resolver sozinho e quando precisa de um profissional pode poupar-lhe tempo e dinheiro.',
    sections: [
      {
        heading: 'O que faz variar o preço de um desentupimento',
        content: 'O preço depende do tipo e da localização do entupimento e do método necessário: desentupimento simples de lavatório ou lava-loiça (com ventosa ou mola manual), de sanita, de banheira ou base de duche, com mola elétrica profissional (para obstruções mais profundas) ou com hidropressão (jato de água a alta pressão, para esgotos e canalizações principais), e uma eventual inspeção com câmara de vídeo para localizar obstruções ou danos na canalização. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.',
      },
      {
        heading: 'Métodos caseiros que funcionam',
        content: 'Antes de chamar um profissional, experimente estes métodos caseiros para entupimentos ligeiros. O desentupidor de borracha (ventosa) é a primeira ferramenta a usar: funciona por pressão e sucção alternadas para deslocar a obstrução. Coloque-o sobre o ralo, cubra com água e faça movimentos vigorosos de bombeamento. Para entupimentos causados por gordura no lava-loiça, deite água a ferver em abundância: a água quente dissolve a gordura acumulada. O bicarbonato de sódio com vinagre pode ajudar: deite meia chávena de bicarbonato pelo ralo, seguido de meia chávena de vinagre branco. Espere 30 minutos e depois lave com água quente. Para ralos de chuveiro ou lavatório, frequentemente o problema é a acumulação de cabelos: use um gancho fino ou uma ferramenta própria para remover os cabelos acumulados no sifão.',
      },
      {
        heading: 'O que NÃO fazer: erros comuns',
        content: 'Alguns métodos populares podem piorar a situação ou danificar a canalização. Os produtos químicos desentupidores agressivos (tipo ácido ou soda cáustica) podem corroer as tubagens, especialmente se forem antigas em PVC ou ferro. Se o produto não resolver o entupimento, fica retido na canalização e pode ser perigoso quando o canalizador intervém. Nunca use arames improvisados ou objetos pontiagudos: podem perfurar os canos ou empurrar a obstrução para uma zona mais difícil de alcançar. Não aplique pressão excessiva com mangueira de jardim: pode rebentar juntas ou ligações em tubagens envelhecidas. Não despeje grandes quantidades de lixívia: além de ineficaz contra a maioria dos entupimentos, é tóxica e danifica as juntas de borracha dos sifões.',
      },
      {
        heading: 'Quando chamar um profissional',
        content: 'Algumas situações exigem intervenção profissional. Se o entupimento não cede com ventosa e água quente após 2-3 tentativas, é provável que a obstrução seja mais profunda ou mais sólida do que métodos caseiros conseguem resolver. Se vários ralos entopem simultaneamente (lavatório e sanita, por exemplo), o problema está na canalização principal e necessita de equipamento profissional. Se ouve sons de borbulhar quando usa um ralo diferente do entupido, há uma obstrução na ventilação ou na canalização partilhada. Se há mau cheiro persistente de esgoto, isso pode indicar uma obstrução parcial ou um problema no sifão. Se nota que a água do esgoto volta a subir pelo ralo ou pela sanita, o entupimento pode ser na canalização do edifício e requer intervenção urgente.',
      },
      {
        heading: 'Prevenção: como evitar entupimentos',
        content: 'A maioria dos entupimentos é evitável com hábitos simples. Nunca deite gordura, óleo de cozinha ou restos de comida pelo ralo do lava-loiça: são a causa número um de entupimentos em cozinhas. Use um filtro ou rede no ralo para reter resíduos sólidos. Nos chuveiros e lavatórios, instale um filtro de cabelos, pequeno investimento que evita o problema mais comum nestas divisões. Não deite toalhitas húmidas, cotonetes, fio dental ou pensos na sanita: mesmo os que dizem ser biodegradáveis podem causar entupimentos. Faça uma limpeza preventiva mensal: deite água a ferver pelos ralos da cozinha para dissolver acumulações de gordura. Limpe os sifões dos lavatórios a cada 3-4 meses, removendo detritos acumulados. Se vive numa casa com canalização antiga (pré-1980), considere uma inspeção profissional com câmara de vídeo para avaliar o estado das tubagens.',
      },
    ],
    ctaText: 'Canos entupidos? Os canalizadores VITFIX resolvem no próprio dia. Orçamento gratuito.',
    relatedServices: ['canalizador'],
    searchVolume: '500-1500/mois, stable',
  },
  {
    slug: 'reparar-telhado-preco-portugal',
    title: 'Reparar Telhado: Quanto Custa em Portugal? Guia 2026',
    metaTitle: 'Reparar Telhado em Portugal: Tipos de Reparação | VITFIX',
    metaDesc: 'Quanto custa reparar um telhado em Portugal? O que faz variar o preço, tipos de reparação, materiais e quando substituir. Orçamento gratuito.',
    category: 'impermeabilizacao',
    icon: '🏠',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'O telhado é a primeira linha de defesa da sua casa contra as intempéries. Quando começa a falhar (goteiras, telhas partidas, caleiras entupidas), os danos podem escalar rapidamente se não forem tratados a tempo. Mas quanto custa reparar um telhado em Portugal? Este guia explica o que faz variar o preço e como pedir um orçamento gratuito e detalhado.',
    sections: [
      {
        heading: 'Tipos de reparação de telhado',
        content: 'O custo depende do tipo e da extensão da reparação necessária: substituição pontual de telhas partidas ou deslocadas, reparação de rufos (peças metálicas nas junções), limpeza e desentupimento de caleiras, substituição de caleiras, reparação de subtelha danificada, retelhamento completo (substituir todas as telhas mantendo a estrutura) ou substituição completa do telhado (estrutura, subtelha, telhas e isolamento). Contam também a área, o acesso e a necessidade de andaime. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.',
      },
      {
        heading: 'Tipos de telha',
        content: 'Em Portugal, existem vários tipos de telha utilizados. A telha cerâmica (Lusa, Marselha, canudo) é a mais tradicional e comum. É durável (30-50 anos), disponível em várias cores e com excelente relação qualidade-preço. A telha de betão é mais pesada mas mais resistente a impactos. A sua principal desvantagem é o peso, que pode exigir uma estrutura mais robusta. A telha metálica (painel sandwich) é ideal para coberturas de garagens, armazéns e anexos, com instalação rápida e boa impermeabilização. A telha fotovoltaica é a novidade: integra painéis solares no próprio telhado, mas o custo é significativamente mais alto. Para a maioria das casas na região do Tâmega e Sousa, a telha cerâmica continua a ser a melhor escolha.',
      },
      {
        heading: 'Sinais de que o telhado precisa de reparação',
        content: 'Alguns sinais indicam que o seu telhado precisa de atenção. Manchas de humidade no teto interior, especialmente após chuva, são o sinal mais óbvio de uma infiltração ativa. Telhas visíveis partidas, deslocadas ou em falta: podem ser vistas do chão ou, melhor, com binóculos. Caleiras com vegetação a crescer ou visivelmente desalinhadas: caleiras entupidas causam transbordo que danifica fachadas e fundações. Bolor ou manchas escuras na face interior do telhado (visíveis do sótão) indicam humidade persistente. Luz visível através do telhado quando se está no sótão significa telhas partidas ou deslocadas. Acumulação de pequenos fragmentos de telha nas caleiras indica deterioração. Aumento inexplicável da fatura de aquecimento pode indicar perda de isolamento no telhado.',
      },
      {
        heading: 'Reparar vs. substituir: quando vale a pena',
        content: 'A decisão entre reparar e substituir o telhado depende de vários fatores. Se o telhado tem menos de 20 anos e os problemas são pontuais (telhas partidas, rufos danificados), a reparação é quase sempre a melhor opção. Se tem entre 20 e 40 anos com problemas recorrentes (infiltrações em vários pontos, várias reparações nos últimos anos), considere o retelhamento: substituir as telhas mantendo a estrutura de madeira se esta estiver em bom estado. Se tem mais de 40 anos, especialmente com estrutura de madeira deteriorada, a substituição completa pode ser a opção mais económica a longo prazo. Como referência, se o custo acumulado de reparações nos últimos 5 anos ultrapassa 30% do custo de um telhado novo, a substituição é provavelmente a decisão mais inteligente.',
      },
      {
        heading: 'Manutenção preventiva do telhado',
        content: 'A manutenção regular é a melhor forma de prolongar a vida do telhado e evitar reparações caras. Limpe as caleiras e os ralos pelo menos duas vezes por ano, no outono (após a queda das folhas) e na primavera. Inspecione visualmente o telhado após tempestades ou ventos fortes, procurando telhas deslocadas ou partidas. Corte ramos de árvores que toquem no telhado ou se aproximem dele: podem deslocar telhas e acumular folhas. Verifique os rufos e as vedações à volta de chaminés, claraboias e ventilações. No sótão (se acessível), verifique a estrutura de madeira à procura de sinais de humidade, bolor ou insetos xilófagos (caruncho). Considere uma inspeção profissional a cada 5 anos, especialmente em telhados com mais de 20 anos. O custo de uma inspeção é pequeno comparado com o custo de danos de infiltração não detetados a tempo.',
      },
    ],
    ctaText: 'Precisa de reparar o telhado? Na VITFIX, fazemos diagnóstico gratuito e orçamento sem compromisso.',
    relatedServices: ['impermeabilizacao'],
    searchVolume: '500-1500/mois, stable',
  },
  {
    slug: 'microcimento-casa-de-banho-preco',
    title: 'Microcimento na Casa de Banho: Vantagens e Aplicação',
    metaTitle: 'Microcimento na Casa de Banho: Vantagens e Guia | VITFIX',
    metaDesc: 'Quanto custa aplicar microcimento na casa de banho? O que faz variar o preço, vantagens vs. azulejo, manutenção e processo de aplicação.',
    category: 'obras',
    icon: '✨',
    datePublished: '2026-03-18',
    dateModified: DATA_FONTES_BLOG,
    intro: 'O microcimento é um revestimento contínuo, sem juntas, com um visual moderno e minimalista que transforma completamente o espaço. Mas será que é a escolha certa para a sua casa de banho? E quanto custa?',
    sections: [
      {
        heading: 'O que faz variar o preço do microcimento',
        content: 'O custo de aplicação de microcimento em casa de banho varia conforme a área, a marca e a complexidade: paredes e chão ou apenas o chão, estado da superfície e acabamento. A aplicação sobre azulejos existentes (sem demolição) é possível e poupa significativamente no custo de preparação. As marcas premium, como Topciment, Luxury Concrete ou Sika, custam mais, mas oferecem melhor durabilidade e acabamento. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.',
      },
      {
        heading: 'Microcimento vs. azulejo: comparação',
        content: 'A decisão entre microcimento e azulejo depende das suas prioridades. Em estética, o microcimento oferece um visual contínuo sem juntas, moderno e minimalista. O azulejo oferece maior variedade de padrões e cores, incluindo opções decorativas tradicionais. Em durabilidade, o azulejo de boa qualidade dura décadas sem manutenção. O microcimento dura 15-20 anos com manutenção adequada. Em impermeabilidade, o azulejo é naturalmente impermeável. O microcimento necessita de selante protetor que deve ser reaplicado a cada 2-3 anos para manter a impermeabilidade. Em preço, o microcimento é geralmente mais caro do que um azulejo de qualidade média. Em manutenção, o azulejo exige limpeza das juntas. O microcimento exige reaplicação periódica de selante.',
      },
      {
        heading: 'Processo de aplicação',
        content: 'A aplicação de microcimento é um trabalho especializado que exige experiência. O processo demora geralmente 5 a 7 dias para uma casa de banho completa, incluindo tempos de secagem. Primeiro, prepara-se a superfície: sobre azulejos existentes, aplica-se um primário de aderência; sobre reboco, verifica-se a planimetria e corrigem-se irregularidades. Depois aplicam-se duas camadas de microcimento base, com secagem entre camadas. Seguem-se duas camadas de microcimento de acabamento, com lixagem entre camadas para obter a textura desejada. Finalmente, aplicam-se duas a três camadas de selante impermeabilizante. É fundamental que a aplicação seja feita por um profissional experiente: um aplicador inexperiente pode provocar fissuras, descolamento ou problemas de impermeabilidade. Peça sempre para ver trabalhos anteriores antes de contratar.',
      },
      {
        heading: 'Manutenção e cuidados',
        content: 'O microcimento requer cuidados específicos para manter o seu aspeto e impermeabilidade. A limpeza diária deve ser feita com produtos neutros: evite produtos abrasivos, lixívia concentrada ou ácidos. O selante protetor deve ser reaplicado a cada 2 a 3 anos. Evite deixar água parada sobre o microcimento durante longos períodos. Limpe imediatamente manchas de produtos corados (vinho, café, tinta de cabelo). Não arraste objetos pesados sobre o pavimento em microcimento. Com manutenção adequada, o microcimento mantém o seu aspeto durante 15 a 20 anos. Sem manutenção, pode começar a apresentar manchas e perda de impermeabilidade após 3 a 5 anos.',
      },
      {
        heading: 'É adequado para todas as casas de banho?',
        content: 'O microcimento é versátil mas não é ideal para todas as situações. É uma excelente escolha para casas de banho modernas onde se pretende um visual contínuo e minimalista, para remodelações onde se quer evitar demolição de azulejos (pode ser aplicado por cima), e para quem valoriza a estética acima de tudo. Pode não ser a melhor escolha para casas de banho muito húmidas sem ventilação adequada (a manutenção será mais frequente), para quem não quer preocupar-se com manutenção periódica (o azulejo é mais prático), para orçamentos reduzidos (o azulejo oferece melhor relação custo-durabilidade), e para zonas com muito uso e desgaste (chão de duche walk-in, por exemplo).',
      },
    ],
    ctaText: 'Quer aplicar microcimento na sua casa de banho? Peça orçamento gratuito na VITFIX.',
    relatedServices: ['obras-remodelacao', 'pintor'],
    searchVolume: '500-2000/mois, forte hausse',
  },

  // ── Problem-specific articles (low competition, high conversion) ──

  {
    slug: 'torneira-a-pingar-como-reparar',
    title: 'Torneira a Pingar: Causas e Como Reparar (Guia 2026)',
    metaTitle: 'Torneira a Pingar: Causas e Como Reparar | VITFIX',
    metaDesc: 'A sua torneira pinga constantemente? Descubra as causas mais comuns (vedante, cartucho, pressão) e quando chamar um canalizador. Guia prático.',
    category: 'canalizacao',
    icon: '💧',
    datePublished: '2026-03-18',
    dateModified: DATA_FONTES_BLOG,
    intro: 'Uma torneira a pingar é um dos problemas domésticos mais comuns, e mais ignorados. E não é só o ruído irritante: segundo a Agência Portuguesa do Ambiente (APA), uma torneira a pingar pode desperdiçar 30 litros de água por dia, ou seja, mais de 10 000 litros por ano, que se pagam na conta de água. Neste guia, explicamos as causas mais frequentes, como diagnosticar o problema e quando vale a pena reparar ou substituir.',
    sections: [
      {
        heading: 'Porque é que a torneira pinga?',
        content: 'As causas mais comuns de uma torneira a pingar são: vedante (O-ring) desgastado, a causa mais frequente, especialmente em torneiras com mais de 5 anos. O vedante de borracha que sela a passagem de água perde elasticidade e começa a deixar passar água. Cartucho cerâmico danificado: nas torneiras monocomando (as mais comuns hoje em dia), o cartucho cerâmico interior controla o fluxo de água. Com o tempo, depósitos de calcário ou desgaste natural fazem com que o cartucho perca vedação. Sede da válvula corroída: a superfície metálica onde o vedante assenta pode ficar corroída ou irregular, impedindo uma vedação correta. Pressão de água excessiva: se a pressão na rede for superior a 4 bar, as torneiras podem começar a pingar, especialmente durante a noite, quando a pressão tende a aumentar. Instalação incorreta: torneiras mal instaladas ou com peças incompatíveis podem apresentar fugas desde o início.'
      },
      {
        heading: 'Torneira da cozinha vs. casa de banho',
        content: 'Na cozinha, as torneiras sofrem mais desgaste porque são usadas dezenas de vezes por dia e frequentemente com movimentos bruscos. O contacto com resíduos alimentares e produtos de limpeza também acelera a deterioração dos vedantes. As torneiras de cozinha com chuveiro extensível têm peças adicionais (mangueira, ligações) que são pontos frequentes de fuga. Na casa de banho, o problema mais comum é o calcário: a água quente do duche deposita calcário no cartucho cerâmico, reduzindo a sua capacidade de vedação ao longo do tempo. Torneiras de bidé e lavatório antigas (tipo torneira de cruzeta) usam vedantes de borracha que se desgastam facilmente. A torneira do duche ou da banheira pode pingar pelo manípulo, pela saída de água ou pela ligação à mangueira do chuveiro: cada caso tem uma causa diferente.'
      },
      {
        heading: 'Reparar ou substituir?',
        content: 'A regra geral é: se a torneira tem menos de 8-10 anos e é de qualidade razoável, vale a pena reparar, substituindo o vedante ou o cartucho. Se a torneira tem mais de 10-12 anos, é de gama baixa, ou se o problema requer peças difíceis de encontrar, geralmente compensa substituir a torneira completa; o preço depende então do modelo escolhido e da instalação. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.'
      },
      {
        heading: 'Posso reparar a torneira sozinho?',
        content: 'Algumas reparações simples podem ser feitas sem chamar um profissional, se tiver alguma habilidade manual. Para trocar um vedante de torneira clássica (de cruzeta): feche a água, desmonte o manípulo, retire o vedante antigo e substitua por um novo do mesmo tamanho (encontra-se em qualquer loja de bricolage). Para trocar o cartucho de uma torneira monocomando: feche a água, retire a tampa decorativa do manípulo, desaperte o parafuso de fixação, retire o manípulo e desaperte o cartucho com uma chave adequada. Leve o cartucho antigo à loja para garantir que compra o modelo correto. Atenção: se não conseguir identificar o problema, se a torneira tem ligações complexas, ou se, ao desmontar, verificar corrosão na sede da válvula, é melhor chamar um canalizador profissional para evitar danos maiores.'
      },
      {
        heading: 'Quanto desperdiça uma torneira a pingar?',
        content: 'O desperdício é maior do que parece. Segundo a Agência Portuguesa do Ambiente (APA), uma torneira a pingar pode desperdiçar 30 litros de água por dia, ou seja, mais de 10 000 litros por ano. Esta água paga-se na fatura e, se tiver várias torneiras a pingar, o desperdício multiplica-se rapidamente. Para além do desperdício financeiro, há o impacto ambiental. Em Portugal, onde a escassez de água é uma preocupação crescente, cada litro conta. Reparar uma torneira a pingar é um gesto simples com impacto real na sustentabilidade.'
      },
      {
        heading: 'Prevenção: como evitar que as torneiras pinguem',
        content: 'Para prolongar a vida das suas torneiras e evitar fugas: não force as torneiras ao fechar, feche com suavidade, sem apertar com força. Instale um redutor de pressão se a pressão da rede for superior a 4 bar. Limpe periodicamente o filtro (arejador) na ponta da torneira: acumula calcário e impurezas. Use um descalcificador de água se viver numa zona com água muito calcária (comum na região do Tâmega e Sousa). Escolha torneiras de qualidade de marcas reconhecidas (Grohe, Roca, Hansgrohe): custam mais mas duram muito mais tempo. Faça uma revisão anual da canalização com um profissional: previne problemas maiores.'
      },
      {
        heading: 'Quando chamar um canalizador',
        content: 'Deve chamar um canalizador profissional quando: a torneira pinga mesmo completamente fechada e não consegue identificar a causa. A fuga é na base da torneira ou na ligação à parede (pode indicar problemas na canalização). Ao desmontar a torneira, verificou corrosão ou danos na sede da válvula. A torneira é embutida (encastrada na parede): a reparação requer acesso à canalização interior. A fuga está a causar danos (humidade, manchas na parede ou no armário inferior). Não consegue encontrar peças de substituição compatíveis. Na VITFIX, os nossos canalizadores na região do Tâmega e Sousa diagnosticam e reparam torneiras a pingar no próprio dia. Orçamento gratuito e sem compromisso.'
      },
    ],
    ctaText: 'Tem uma torneira a pingar? Peça orçamento gratuito a um canalizador VITFIX.',
    relatedServices: ['canalizador', 'desentupimento'],
    searchVolume: '200-500/mois, très faible concurrence',
  },
  {
    slug: 'autoclismo-nao-enche-causas',
    title: 'Autoclismo Não Enche: Causas, Diagnóstico e Soluções',
    metaTitle: 'Autoclismo Não Enche: Causas e Soluções | VITFIX',
    metaDesc: 'O autoclismo não enche ou enche muito devagar? Descubra as causas mais comuns (boia, válvula, pressão), como resolver e quando chamar um canalizador.',
    category: 'canalizacao',
    icon: '🚽',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'Um autoclismo que não enche é um problema frustrante que afeta o conforto diário de toda a família. Pode manifestar-se de várias formas: o autoclismo não enche de todo, enche muito devagar, ou enche mas perde água constantemente. Neste guia, explicamos as causas mais comuns, como diagnosticar o problema e quando vale a pena reparar ou substituir o mecanismo.',
    sections: [
      {
        heading: 'Causas mais comuns',
        content: 'Os problemas de autoclismo dividem-se em duas categorias: o autoclismo não enche (ou enche devagar) e o autoclismo perde água. No primeiro caso, as causas mais frequentes são: torneira de esquadria fechada ou parcialmente fechada, a causa mais simples e mais esquecida. Verifique se a torneira que alimenta o autoclismo está completamente aberta. Boia desajustada ou avariada: a boia controla o nível de água no autoclismo. Se estiver mal regulada (demasiado baixa), o autoclismo enche pouco. Se estiver presa ou avariada, pode não deixar entrar água. Válvula de entrada obstruída: depósitos de calcário ou detritos podem bloquear parcial ou totalmente a entrada de água. Problema de pressão na rede: se a pressão de água for baixa (comum em andares altos ou zonas rurais), o autoclismo pode demorar muito a encher.'
      },
      {
        heading: 'Autoclismo que perde água',
        content: 'Se o autoclismo enche mas perde água constantemente (ouve-se a água a correr), as causas mais comuns são: válvula de descarga (flapper) deteriorada (a borracha que sela o fundo do autoclismo desgasta-se com o tempo e começa a deixar passar água). É a reparação mais comum e mais simples. Boia ajustada demasiado alta: se a boia estiver regulada para um nível de água acima do tubo de ladrão (overflow), a água escorre constantemente pelo ladrão para a sanita. Mecanismo de descarga partido: nos autoclismos mais modernos com botão duplo, o mecanismo central pode partir-se ou desalinhar-se. Calcário acumulado: depósitos de calcário na sede da válvula impedem uma vedação correta. Um autoclismo a perder água pode desperdiçar 100 a 400 litros por dia, muito mais do que uma torneira a pingar.'
      },
      {
        heading: 'Diagnóstico rápido em casa',
        content: 'Pode fazer um diagnóstico básico antes de chamar um canalizador. Para verificar se o autoclismo perde água: coloque algumas gotas de corante alimentar (ou café) na água do autoclismo. Espere 15 a 20 minutos sem puxar o autoclismo. Se a água na sanita ficar corada, significa que o autoclismo está a perder água pela válvula de descarga. Para verificar problemas na boia: retire a tampa do autoclismo e observe. Se a boia não sobe com o nível de água, pode estar furada ou presa. Se sobe mas não corta a entrada de água, a válvula de entrada pode estar avariada. Para verificar a pressão: se outros pontos de água (torneiras, chuveiro) também têm pressão baixa, o problema pode ser na rede e não no autoclismo.'
      },
      {
        heading: 'Reparação vs. substituição do mecanismo',
        content: 'A boa notícia é que a maioria dos problemas de autoclismo são reparáveis a baixo custo. Substituir a válvula de descarga (flapper): pode ser feito sem canalizador em muitos casos. Substituir a boia ou a válvula de entrada: requer alguma habilidade manual. Substituir o mecanismo completo: o kit completo (entrada + descarga) pode ser instalado por um canalizador. Substituir o autoclismo inteiro: justifica-se se estiver fissurado ou for muito antigo. Os autoclismos embutidos (de parede) são mais caros de reparar: o acesso ao mecanismo requer a abertura do painel.'
      },
      {
        heading: 'Autoclismos embutidos vs. exteriores',
        content: 'Os autoclismos embutidos (de parede, marca Geberit ou OLI) são cada vez mais populares em casas modernas e remodelações. No entanto, quando avariam, o acesso ao mecanismo é mais complicado: é necessário abrir o painel de inspeção (se existir) ou, em alguns casos, partir azulejos para aceder ao mecanismo. Por isso, recomendamos sempre instalar autoclismos embutidos com painel de inspeção acessível. Os mecanismos Geberit são de alta qualidade e raramente avariam, mas, quando o fazem, as peças são específicas e mais caras. Os autoclismos exteriores (de cerâmica, montados sobre a sanita) são mais fáceis de reparar: a tampa retira-se facilmente e todas as peças são acessíveis. Os mecanismos são mais universais e mais baratos.'
      },
      {
        heading: 'Prevenção e manutenção',
        content: 'Para evitar problemas no autoclismo: não use pastilhas de limpeza dentro do autoclismo, pois os químicos deterioram as borrachas mais rapidamente. Faça uma limpeza anual do mecanismo: retire a tampa e limpe os depósitos de calcário com vinagre branco. Verifique periodicamente se há fugas (teste do corante). Se notar que o autoclismo demora cada vez mais a encher, verifique a válvula de entrada antes que bloqueie completamente. Em zonas com água muito calcária (como partes da região do Tâmega e Sousa), considere instalar um filtro na entrada de água do autoclismo.'
      },
      {
        heading: 'Quando chamar um canalizador',
        content: 'Chame um canalizador profissional quando: não consegue identificar a causa do problema após o diagnóstico básico. O autoclismo é embutido (de parede) e não tem painel de inspeção fácil. O problema persiste após substituir a válvula de descarga. Há sinais de fuga de água na parede ou no chão à volta da sanita. Precisa de substituir o autoclismo completo. Na VITFIX, os nossos canalizadores na região do Tâmega e Sousa reparam autoclismos de todas as marcas e modelos. O orçamento é gratuito e detalhado, antes de qualquer reparação.'
      },
    ],
    ctaText: 'Autoclismo avariado? Peça orçamento gratuito a um canalizador VITFIX.',
    relatedServices: ['canalizador', 'desentupimento'],
    searchVolume: '200-600/mois, très faible concurrence',
  },
  {
    slug: 'teto-a-pingar-o-que-fazer',
    title: 'Teto a Pingar: O Que Fazer e Como Resolver (Guia Urgente)',
    metaTitle: 'Teto a Pingar: O Que Fazer e Como Resolver | VITFIX',
    metaDesc: 'Tem o teto a pingar? Saiba o que fazer imediatamente, as causas possíveis (infiltração, fuga, condensação) e como resolver. Guia urgente.',
    category: 'canalizacao',
    icon: '🏠',
    datePublished: '2026-03-18',
    dateModified: DATA_ENUNCIADOS_CORRIGIDOS,
    intro: 'Um teto a pingar é uma situação urgente que exige ação imediata. Quanto mais tempo se espera, maiores são os danos: a água pode danificar a estrutura, o mobiliário e os equipamentos elétricos e favorecer o aparecimento de bolores prejudiciais à saúde. Neste guia urgente, explicamos o que fazer nos primeiros minutos, como identificar a causa e como resolver definitivamente o problema.',
    sections: [
      {
        heading: 'O que fazer imediatamente',
        content: 'Se o teto está a pingar, aja nos primeiros minutos. Antes de mais, e só se o quadro elétrico estiver seco, desligue a eletricidade dessa divisão (ou o disjuntor geral, se não souber qual é o circuito): água e eletricidade são uma combinação perigosa. Se o quadro estiver molhado, não lhe toque e chame um eletricista; se houver fumo ou faíscas, saia de casa e ligue 112. Se a fuga puder vir da sua canalização, feche também a torneira de segurança geral, geralmente junto ao contador de água. Se o teto estiver inchado ou a ceder, sobretudo se for de pladur, não lhe toque e saia da divisão: pode cair sem aviso. Aproxime-se só com a eletricidade desligada e o teto firme: coloque um balde ou recipiente sob o ponto de fuga para conter a água. Proteja o mobiliário e os equipamentos elétricos que estejam por baixo: afaste-os ou cubra-os com plástico, sem tocar nos que estiverem molhados. Se houver uma bolha de água na tinta, NÃO a rebente: pode libertar uma grande quantidade de água de uma vez. Em vez disso, se tiver a certeza de que o teto não é de pladur, fure-a com um prego fino sobre o balde para deixar a água escorrer de forma controlada. Verifique se há algum vizinho de cima (em apartamentos) que possa ter uma fuga: muitas vezes o problema vem do andar superior. Contacte um profissional o mais rapidamente possível: cada hora conta.'
      },
      {
        heading: 'Causas mais comuns de teto a pingar',
        content: 'As causas dividem-se em três categorias principais. Fuga de água na canalização: é a causa mais comum em apartamentos. Um cano furado, uma junta deteriorada, ou um autoclismo a perder água no andar de cima podem provocar pingos no teto de baixo. A água pode percorrer vários metros pela laje antes de aparecer: o ponto de fuga no teto pode não ser diretamente abaixo do cano danificado. Infiltração pelo telhado ou terraço: em moradias ou últimos andares, a causa mais provável é infiltração de água da chuva. Telhas partidas, membrana de impermeabilização danificada, ou caleiras entupidas são as origens mais frequentes. A infiltração intensifica-se nos dias de chuva forte. Condensação: em casos menos graves, o "pingar" pode ser condensação, especialmente em divisões húmidas (cozinha, casa de banho) mal ventiladas, durante o inverno. A condensação forma gotículas que pingam do teto, mas não é uma fuga.'
      },
      {
        heading: 'Teto a pingar em apartamento',
        content: 'Em apartamentos, o problema mais frequente é uma fuga de água na canalização do andar superior. Os passos a seguir são: contacte imediatamente o vizinho de cima e peça-lhe para verificar se tem alguma fuga visível na casa de banho, cozinha ou lavandaria. Contacte a administração do condomínio: se a fuga vem de partes comuns (coluna de esgoto, canalização geral), a reparação é responsabilidade do condomínio. Documente os danos com fotografias e vídeos: serão necessários para o seguro e para eventual responsabilização. Se o vizinho não está em casa ou não colabora, peça à administração que o contacte e que corte a água da coluna do prédio; se houver perigo para alguém, ligue 112. O condomínio não pode autorizar a entrada no apartamento do vizinho: contra a vontade de quem lá vive, só um tribunal a pode ordenar (artigo 34.º da Constituição). Quem tem a seu cargo o apartamento de onde vem a fuga responde pelos danos que ela causar, salvo se provar que não teve culpa (artigo 493.º do Código Civil).'
      },
      {
        heading: 'Teto a pingar em moradia',
        content: 'Numa moradia, o teto a pingar pode ter origens diferentes. Se pinga de um teto interior (não é o último piso), provavelmente é uma fuga na canalização do piso superior. Verifique a casa de banho, cozinha, ou qualquer ponto de água que fique acima da zona da fuga. Se pinga do teto do último piso ou sótão, a causa mais provável é infiltração pelo telhado. Verifique (sem subir ao telhado em dias de chuva) se há telhas partidas ou deslocadas visíveis do chão. Verifique se as caleiras estão limpas e a drenar corretamente. Se a casa tem terraço ou cobertura plana, a membrana de impermeabilização pode estar danificada: normalmente dura 10 a 15 anos antes de precisar de ser refeita. A reparação do telhado deve ser feita por um profissional: trabalhos em altura são perigosos e requerem equipamento adequado.'
      },
      {
        heading: 'Custos de reparação',
        content: 'O custo depende da causa e da extensão do dano: reparação de uma fuga na canalização (diagnóstico e reparação do cano ou da junta), substituição de telhas partidas (com acesso ao telhado), impermeabilização de um terraço, reparação de caleiras entupidas e, depois de resolvida a causa, reparação do teto danificado pela água (pintura anti-humidade ou substituição do pladur danificado). Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho. Importante: resolva SEMPRE a causa antes de reparar os danos estéticos. Pintar sobre manchas de humidade sem resolver a origem é deitar dinheiro fora: o problema reaparece sempre.'
      },
      {
        heading: 'O seguro cobre danos causados pela água?',
        content: 'A maioria dos seguros multirriscos habitação cobre danos causados por água, incluindo fugas de canalização e infiltrações. No entanto, há condições a cumprir: o seguro geralmente cobre os danos causados pela água (pintura, mobiliário, equipamentos danificados) mas NÃO cobre a reparação da causa (o cano ou a telha que provocou a fuga). Deve comunicar o sinistro à seguradora o mais rapidamente possível: muitas exigem comunicação nas primeiras 48 a 72 horas. Documente tudo com fotografias, vídeos e, se possível, um relatório do profissional que fez a reparação. Se o dano é causado por falta de manutenção (caleiras nunca limpas, telhado em mau estado evidente), a seguradora pode recusar a cobertura. Guarde todas as faturas de reparação: são necessárias para a reclamação ao seguro.'
      },
      {
        heading: 'Como prevenir futuros problemas',
        content: 'Para evitar que o teto volte a pingar: faça uma revisão anual da canalização com um canalizador profissional. Limpe as caleiras pelo menos duas vezes por ano (primavera e outono). Inspecione o telhado visualmente uma vez por ano (após o inverno é o momento ideal). Em terraços e coberturas planas, verifique o estado da impermeabilização a cada 2-3 anos. Mantenha boa ventilação nas divisões húmidas para evitar condensação. Em apartamentos, mantenha contacto com os vizinhos e o condomínio para resolver problemas rapidamente. Na região do Tâmega e Sousa, os invernos chuvosos são particularmente exigentes para telhados e impermeabilizações: a manutenção preventiva é ainda mais importante.'
      },
    ],
    ctaText: 'Teto a pingar? Contacte a VITFIX para diagnóstico e reparação urgente.',
    relatedServices: ['canalizador', 'impermeabilizacao', 'pintor'],
    searchVolume: '100-300/mois, très faible concurrence, urgence',
  },
  {
    slug: 'cano-entupido-como-resolver',
    title: 'Cano Entupido: Como Resolver e Quando Chamar um Profissional',
    metaTitle: 'Cano Entupido: Como Resolver e Quando Chamar | VITFIX',
    metaDesc: 'Cano entupido? Descubra métodos caseiros seguros, o que NÃO fazer e quando chamar um profissional de desentupimento. Dicas práticas.',
    category: 'desentupimento',
    icon: '🔧',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'Um cano entupido é um dos problemas domésticos mais frequentes e desagradáveis. Pode manifestar-se como água que escorre devagar, água estagnada no lavatório ou na banheira ou, no pior dos casos, esgoto a transbordar. Neste guia, explicamos os métodos caseiros que realmente funcionam, os que deve evitar, e quando é necessário chamar um profissional de desentupimento.',
    sections: [
      {
        heading: 'Tipos de entupimento e causas',
        content: 'Os entupimentos dividem-se por localização e causa. Na cozinha, a causa número um é a gordura: ao despejar gordura pelo ralo, esta solidifica ao arrefecer e acumula-se nas paredes interiores dos canos, apanhando restos de comida e formando uma obstrução cada vez maior. Na casa de banho, os culpados habituais são cabelos (no lavatório e ralo do duche), restos de sabão que se acumulam com os cabelos formando uma pasta densa, e toalhitas húmidas deitadas pela sanita. No esgoto exterior, as causas mais comuns são raízes de árvores que penetram nas juntas dos tubos, acumulação de terra e detritos, e colapso parcial de tubos antigos em cerâmica ou fibrocimento. Na sanita, os entupimentos são geralmente causados por objetos estranhos (toalhitas, pensos, brinquedos de crianças) ou excesso de papel higiénico.'
      },
      {
        heading: 'Métodos caseiros que funcionam',
        content: 'Antes de chamar um profissional, pode tentar resolver o entupimento com métodos simples. Água a ferver: eficaz para entupimentos parciais causados por gordura (apenas na cozinha). Ferva um litro de água e despeje diretamente pelo ralo. Repita 2-3 vezes com intervalos de 30 segundos. Não use em tubos de PVC se a água estiver a mais de 80°C. Desentupidor de borracha (ventosa): o método mecânico mais simples e eficaz. Tape o orifício de transbordo com um pano húmido, encha o lavatório com 5cm de água, coloque o desentupidor sobre o ralo e faça movimentos vigorosos para cima e para baixo durante 30 segundos. Repita 3-4 vezes. Bicarbonato + vinagre: despeje meio copo de bicarbonato de sódio pelo ralo, seguido de meio copo de vinagre branco. Tape o ralo e espere 30 minutos. Depois despeje água quente. Funciona para obstruções parciais e como manutenção preventiva. Mola de desentupimento manual: uma mola flexível de 3-5 metros que se introduz pelo ralo e desobstrui mecanicamente. É útil para ter em casa.'
      },
      {
        heading: 'O que NÃO fazer',
        content: 'Atenção: alguns métodos populares podem piorar a situação ou causar danos. NÃO use produtos químicos de desentupimento: contêm ácido sulfúrico ou soda cáustica concentrada. Podem corroer tubos antigos (especialmente metálicos), danificar juntas de borracha, e são perigosos para a saúde e para o ambiente. Se já usou e não funcionou, avise o canalizador: o contacto com estes produtos durante a reparação pode causar queimaduras. NÃO use arames ou objetos improvisados: podem perfurar tubos de PVC, ficar presos nos canos, ou empurrar a obstrução para mais fundo. NÃO despeje mais água: se o cano está completamente entupido, adicionar água só vai causar transbordo. NÃO misture produtos químicos: a combinação de diferentes produtos de desentupimento pode criar gases tóxicos. NÃO tente desmontar sifões ou tubos sem experiência: pode causar inundações se não souber remontar corretamente.'
      },
      {
        heading: 'Quando chamar um profissional',
        content: 'Chame um profissional de desentupimento quando: os métodos caseiros não funcionaram após 2-3 tentativas. A água está completamente estagnada (não escorre de todo). Vários pontos de água da casa estão com escoamento lento ao mesmo tempo, o que indica um entupimento na coluna de esgoto ou no coletor. Há cheiro forte a esgoto na casa, o que pode indicar obstrução no tubo de ventilação ou na fossa séptica. A sanita transborda quando se puxa o autoclismo. Há água a sair por ralos de chão ou de outros pontos inesperados. O profissional de desentupimento dispõe de equipamento que os métodos caseiros não podem substituir: máquinas de alta pressão (hidrojato) que eliminam qualquer tipo de entupimento, molas elétricas profissionais que alcançam obstruções a dezenas de metros, e câmaras de inspeção vídeo que permitem ver o interior dos canos e identificar a causa exata.'
      },
      {
        heading: 'Desentupimento profissional: o que conta no preço',
        content: 'O preço depende do local e do método: desentupimento de lavatório ou banheira, de sanita, de esgoto de cozinha (com gordura), de coluna de esgoto, com hidrojato (alta pressão), inspeção vídeo da canalização ou limpeza de fossa séptica. Se for necessário substituir tubos ou reparar a canalização, o custo adicional é orçamentado separadamente. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.'
      },
      {
        heading: 'Prevenção de entupimentos',
        content: 'A prevenção é sempre mais barata do que a reparação. Na cozinha: nunca deite gordura ou óleo pelo ralo, guarde num frasco e deposite no oleão. Use um filtro de ralo para apanhar restos de comida. Despeje água quente pelo ralo uma vez por semana para dissolver acumulações de gordura. Na casa de banho: instale um filtro de cabelos no ralo do duche e do lavatório (evita a maioria dos entupimentos). Não deite toalhitas húmidas pela sanita: mesmo as que dizem ser "biodegradáveis" não se dissolvem na canalização. Na sanita: ensine às crianças que a sanita não é caixote do lixo (apenas papel higiénico e necessidades fisiológicas). No exterior: limpe as sarjetas e caleiras duas vezes por ano. Se tem árvores perto da canalização, faça uma inspeção a cada 2-3 anos para detetar intrusão de raízes.'
      },
    ],
    ctaText: 'Cano entupido que não consegue resolver? Peça desentupimento profissional VITFIX.',
    relatedServices: ['desentupimento', 'canalizador'],
    searchVolume: '200-500/mois, très faible concurrence',
  },
  {
    slug: 'cheiro-a-esgoto-em-casa',
    title: 'Cheiro a Esgoto em Casa: Causas e Como Eliminar',
    metaTitle: 'Cheiro a Esgoto em Casa: Causas e Soluções | VITFIX',
    metaDesc: 'Cheiro a esgoto em casa? Descubra as 6 causas mais comuns (sifão seco, fuga, ventilação) e como eliminar o mau cheiro definitivamente.',
    category: 'desentupimento',
    icon: '🏠',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE,
    intro: 'Um cheiro a esgoto em casa é mais do que desagradável: pode indicar um problema na canalização que afeta a saúde e o conforto da família. Os gases de esgoto contêm metano, sulfeto de hidrogénio e outros compostos que, em concentrações elevadas, podem causar dores de cabeça, náuseas e irritação das vias respiratórias. Neste guia, explicamos as causas mais comuns e como resolver cada uma.',
    sections: [
      {
        heading: 'As 6 causas mais comuns',
        content: 'O cheiro a esgoto dentro de casa tem quase sempre uma destas origens. Sifão seco: a causa mais frequente e mais fácil de resolver. Cada ralo (lavatório, banheira, duche, máquina de lavar) tem um sifão em forma de U que mantém uma pequena quantidade de água que bloqueia a passagem dos gases do esgoto. Se um ponto de água não é usado durante semanas, a água do sifão evapora e os gases sobem. Sifão obstruído ou sujo: mesmo com água, um sifão muito sujo (acumulação de cabelos, gordura, detritos) pode não bloquear eficazmente os odores. Tampa de ralo danificada ou ausente: ralos de chão sem tampa adequada permitem a passagem direta dos gases. Falha no sistema de ventilação: a canalização de esgoto tem tubos de ventilação que saem pelo telhado. Se estão obstruídos (por ninhos, detritos, folhas), a pressão negativa pode aspirar a água dos sifões. Fuga ou fissura no tubo de esgoto: um tubo rachado ou uma junta deteriorada permite a fuga de gases para dentro de casa. Fossa séptica cheia: em casas com fossa séptica (sem ligação à rede pública), uma fossa cheia provoca mau cheiro e pode causar refluxo.'
      },
      {
        heading: 'Diagnóstico: como identificar a origem',
        content: 'Para encontrar a fonte do cheiro, siga estes passos. Identifique a divisão: o cheiro é mais forte na casa de banho, cozinha, lavandaria ou zona exterior? Isso ajuda a localizar o problema. Verifique os sifões: abra todas as torneiras e todos os ralos que não são usados regularmente. Deixe correr água durante 30 segundos em cada um para encher os sifões. Se o cheiro desaparece, o problema era um sifão seco. Inspecione as tampas de ralo: verifique se todos os ralos de chão têm tampa e se as tampas estão bem encaixadas. Verifique a máquina de lavar: a mangueira de descarga da máquina de lavar roupa ou loiça deve estar ligada ao esgoto com um sifão adequado. Uma ligação direta (sem sifão) permite a passagem de odores. Procure manchas de humidade: uma fuga no tubo de esgoto geralmente acompanha-se de manchas de humidade na parede ou no chão. Se sente cheiro na zona exterior, verifique tampas de caixas de visita, sarjetas e o estado da fossa séptica.'
      },
      {
        heading: 'Soluções para cada causa',
        content: 'Sifão seco: simplesmente abra a torneira e deixe correr água durante 30 segundos. Em pontos de água raramente usados (casa de banho de hóspedes, por exemplo), despeje meio copo de óleo mineral pelo ralo: o óleo flutua sobre a água e retarda a evaporação. Sifão sujo: desmonte o sifão (a maioria desenrosca-se à mão), limpe-o bem e volte a montar. Em ralos de chão, retire a grelha e limpe o sifão com uma escova. Tampa de ralo: substitua tampas danificadas ou ausentes. As tampas com vedação são as mais eficazes e encontram-se em lojas de bricolage. Ventilação: a desobstrução do tubo de ventilação requer acesso ao telhado; chame um profissional. Fuga ou fissura: a reparação exige um canalizador profissional. Dependendo da localização e gravidade, pode ser necessário abrir paredes ou pavimentos. O orçamento é gratuito. Fossa séptica: necessita de limpeza profissional e deve ser esvaziada periodicamente (cada 2-4 anos dependendo do uso).'
      },
      {
        heading: 'Cheiro a esgoto na casa de banho',
        content: 'A casa de banho é o local mais frequente para cheiro a esgoto. As causas específicas incluem: base de duche ou banheira com sifão inadequado (muitos ralos de duche modernos têm sifões muito rasos que secam rapidamente). Considere substituir por um modelo com sifão mais profundo. Ligação da sanita à coluna de esgoto com fuga: se o cheiro vem da base da sanita, o anel de vedação (anel de cera ou borracha) pode estar deteriorado. A substituição deve ser feita por um canalizador. Silicone degradado à volta da base da sanita ou do duche: o silicone antigo pode criar espaços por onde passam os odores. A reaplicação de silicone é simples e económica. Ventilação insuficiente: uma casa de banho sem janela e sem extrator gera condensação e potencia odores. A solução é instalar um extrator.'
      },
      {
        heading: 'Cheiro a esgoto na cozinha',
        content: 'Na cozinha, o cheiro a esgoto tem causas específicas. Sifão do lava-loiça com acumulação de gordura: a gordura acumula-se no sifão e nas paredes dos canos, decompõe-se e produz mau cheiro. Limpeza: desmonte o sifão, limpe com água quente e detergente desengordurante, e volte a montar. Faça isto a cada 3-6 meses. Máquina de lavar loiça mal ligada: se a mangueira de descarga está ligada diretamente ao esgoto sem sifão, os gases sobem pela mangueira. Solução: instalar um sifão antirretorno na ligação. Ralo de chão da cozinha seco: em cozinhas com ralo de chão (comum em cozinhas mais antigas), o sifão seca se não é usado regularmente. Trituradores de resíduos alimentares, se mal mantidos, acumulam restos de comida que se decompõem e produzem odores. Deixe correr água fria durante 30 segundos após cada uso.'
      },
      {
        heading: 'Prevenção e manutenção',
        content: 'Para prevenir o cheiro a esgoto: mantenha todos os sifões com água; se tem pontos de água que não usa regularmente, abra a torneira uma vez por semana durante 30 segundos. Limpe os sifões a cada 6 meses, especialmente na cozinha (gordura) e na casa de banho (cabelos). Não deite gordura pelo ralo, guarde num frasco e deposite no oleão. Use bicarbonato + vinagre mensalmente como manutenção: despeje um copo de bicarbonato seguido de um copo de vinagre em cada ralo. Espere 15 minutos e enxague com água quente. Verifique as juntas e os silicones anualmente. Limpe as caleiras e verifique os tubos de ventilação no telhado. Em casas com fossa séptica, programe a limpeza a cada 2-4 anos.'
      },
      {
        heading: 'Quando é urgente chamar um profissional',
        content: 'Chame um profissional imediatamente se: o cheiro é muito forte e persistente (mesmo com todos os sifões cheios). Há sinais de fuga de esgoto: manchas de humidade escuras no chão ou nas paredes, pavimento que incha. Vários pontos de água borbulham quando se puxa o autoclismo, o que indica um problema na ventilação ou uma obstrução parcial da coluna de esgoto. Há refluxo de água pelo ralo de chão. A fossa séptica está a transbordar. O cheiro surge após obras ou remodelação: pode ter sido danificado um tubo durante as obras. Na VITFIX, os nossos canalizadores na região do Tâmega e Sousa diagnosticam e resolvem problemas de mau cheiro de esgoto rapidamente. O diagnóstico inclui inspeção de sifões, ventilação e, se necessário, inspeção vídeo da canalização.'
      },
    ],
    ctaText: 'Cheiro a esgoto persistente? Contacte a VITFIX para diagnóstico profissional.',
    relatedServices: ['desentupimento', 'canalizador'],
    searchVolume: '50-150/mois, très faible concurrence, forte intention',
  },
  {
    slug: 'manutencao-alojamento-local-airbnb-portugal',
    title: 'Manutenção de Alojamento Local e Airbnb no Porto: Guia para Proprietários 2026',
    metaTitle: 'Manutenção de Alojamento Local e Airbnb no Porto | VITFIX',
    metaDesc: 'Guia completo: como gerir a manutenção do teu Airbnb ou alojamento local no Porto. Profissionais verificados, reparações rápidas. Vitfix.io',
    category: 'manutencao',
    icon: '🏘️',
    datePublished: '2026-03-18',
    dateModified: DATA_PRECOS_SEM_FONTE, // audit SEO de décembre 2026 (avaliações, chiffres de marché), puis prix sans source retirés
    intro: 'Tens um Airbnb no Porto e acordaste com uma fuga de água na cozinha às 3 da manhã. A manutenção de alojamento local é um desafio constante em Portugal, especialmente numa cidade como o Porto com tanta rotação de hóspedes. Este guia foi criado especificamente para proprietários de alojamentos locais em Portugal que gerem a manutenção dos seus imóveis.',
    sections: [
      {
        heading: 'Porque a Manutenção Pesa Tanto num Alojamento Local',
        content: 'No Porto, a rotação de hóspedes é elevada: cada reserva traz contactos com hóspedes, limpezas entre estadias e, por vezes, reparações urgentes. Uma torneira a pingar ou um esquentador avariado durante uma estadia podem acabar mencionados na avaliação do hóspede. A qualidade da manutenção pesa, por isso, na classificação do anúncio e nas reservas seguintes.'
      },
      {
        heading: 'Os 10 Problemas de Manutenção Mais Comuns em Alojamentos Locais',
        content: 'Canalização, que sofre um uso mais intenso: fugas, torneiras, autoclismos. Eletricidade: tomadas, interruptores, disjuntores. Pintura, que se desgasta mais depressa: quartos, sala. Eletrodomésticos usados intensamente: máquina de lavar, esquentador, frigorífico. Fechaduras, que sofrem com a rotação de hóspedes: cilindro, fechadura inteligente. Humidade, um problema no Porto: infiltrações, bolor. Ar condicionado, crítico: limpeza, recarga. Mobiliário: colchões, limpeza de sofás. Limpeza profunda. Renovações para competir. O custo de cada reparação depende do problema e do imóvel: na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.'
      },
      {
        heading: 'Como Garantir Manutenção Rápida Entre Hóspedes',
        content: 'Ter profissionais "on call" é essencial: 1-2 canalizadores, 1-2 eletricistas, reparador de eletrodomésticos, pintor/renovador, serralheiro. Manutenção preventiva entre temporadas: inspecionar tomadas, torneiras, paredes, filtros do ar condicionado, aquecimento. Sistema de alerta rápido: treinar hóspedes a reportar problemas imediatamente. Margem de tempo entre reservas: 4 horas entre check-out e check-in permitem resolver problemas calmamente.'
      },
      {
        heading: 'Quanto Custa a Manutenção de um Alojamento Local no Porto?',
        content: 'O custo depende do imóvel, da idade das instalações e da rotação de hóspedes. A manutenção preventiva entre temporadas (filtros do ar condicionado, vedantes, tomadas, pintura) evita parte das reparações de urgência, mais caras. Com a VITFIX, cada intervenção tem orçamento grátis antes de começar.'
      },
      {
        heading: 'Como a Vitfix.io Resolve a Manutenção do Teu Airbnb',
        content: 'Profissionais verificados (identidade, qualificações e seguro RC) e atendimento 24 horas por dia, 7 dias por semana. Resposta rápida para urgências: menos de 2 horas no Porto e arredores. Orçamento grátis por WhatsApp ou telefone antes de cada intervenção.'
      },
    ],
    ctaText: 'Gerir um Airbnb no Porto? A Vitfix.io simplifica toda a manutenção. Contacta-nos para saber como.',
    relatedServices: ['canalizador', 'eletricista', 'pintor', 'obras-remodelacao'],
    searchVolume: '100-200/mois, crescimento forte',
  },
  {
    slug: 'empreiteiro-certificado-portugal-alvara-verificar',
    title: 'Empreiteiro Certificado em Portugal: Como Verificar o Alvará e a Documentação',
    metaTitle: 'Empreiteiro Certificado em Portugal: Verificar o Alvará | VITFIX',
    metaDesc: 'Como verificar se um empreiteiro é certificado em Portugal. Alvará ou certificado do IMPIC, seguros e referências. Guia completo de segurança. Vitfix.io',
    category: 'obras',
    icon: '✅',
    datePublished: '2026-03-18',
    dateModified: DATA_REGRAS_DIREITO,
    intro: 'Contrataste um empreiteiro para fazer obras no apartamento. Trabalha bem, o preço é bom. Mas, uma semana depois, há um problema na eletricidade instalada. O responsável desaparece. Descobres que não tem alvará de construção civil registado. Este guia foi criado para particulares que querem contratar um empreiteiro de forma segura.',
    sections: [
      {
        heading: 'O Que é um Alvará de Construção Civil em Portugal?',
        content: 'O alvará é a autorização que o IMPIC (Instituto dos Mercados Públicos, do Imobiliário e da Construção) dá a uma empresa, ou a um profissional por conta própria, para executar obras até ao valor máximo da sua classe (Lei n.º 41/2015, de 3 de junho). Quem está estabelecido em Portugal e faz obras para particulares precisa de um de dois títulos: o certificado de empreiteiro de obras particulares, que chega para obras até 40 000€ sem IVA, ou o alvará, para obras de valor superior (artigos 23.º a 25.º). Os dois valem por tempo indeterminado, enquanto a empresa cumprir os requisitos e pagar as taxas devidas. Trabalhar sem título é uma contraordenação muito grave, com coima de 2 000€ a 8 350,40€ para uma pessoa singular e de 7 500€ a 100 000€ para uma pessoa coletiva (artigo 37.º). As empresas de outro Estado do Espaço Económico Europeu têm regras próprias: as que se estabelecem em Portugal com a autorização do seu país têm um registo no IMPIC (artigo 27.º); as que só fazem obras cá de forma ocasional trabalham em livre prestação de serviços (artigo 28.º).'
      },
      {
        heading: 'As 9 Classes de Alvará em Portugal',
        content: 'As classes não são tipos de trabalho: cada uma fixa o valor máximo, sem IVA, das obras que a empresa pode executar (Portaria n.º 212/2022, de 23 de agosto). Classe 1: até 200 000€. Classe 2: até 400 000€. Classe 3: até 800 000€. Classe 4: até 1 600 000€. Classe 5: até 3 200 000€. Classe 6: até 6 400 000€. Classe 7: até 12 500 000€. Classe 8: até 19 000 000€. Classe 9: acima de 19 000 000€. Numa obra particular, a classe tem de cobrir o valor global da obra. Por exemplo, para renovar uma casa de banho basta o certificado, se a obra não passar de 40 000€ sem IVA; acima disso é preciso alvará, e a classe 1 vai até 200 000€. Compara sempre a classe com o valor da tua obra.'
      },
      {
        heading: 'Como Verificar se um Empreiteiro Tem Alvará Válido',
        content: 'Forma 1 (Mais rápida): vai ao site do IMPIC (www.impic.pt), abre "Consultar Empresas Licenciadas" e escolhe os alvarás ou os certificados de empreiteiro de obras particulares. A consulta é pública e a pesquisa faz-se por denominação, NIF/NIPC ou número do título. Se a empresa não aparecer, procura também nas listas de obras públicas, porque esses títulos valem igualmente para obras particulares (Lei n.º 41/2015, artigos 6.º e 7.º). O IMPIC publica ainda a lista dos alvarás e certificados cancelados há menos de um ano. Forma 2: pede diretamente à empresa o número do alvará ou do certificado, que ela tem de indicar nos contratos, na publicidade e na placa da obra (artigo 17.º), cópia das apólices de seguro e NIF. Recusa = bandeira vermelha. Se a obra estiver isenta de licença e de comunicação prévia, cabe-te a ti, dono da obra, confirmar no site do IMPIC que a empresa está habilitada e guardar o comprovativo dessa consulta (artigo 29.º).'
      },
      {
        heading: 'O Alvará Não É o Único Documento',
        content: 'Seguro de acidentes de trabalho: é obrigatório para ter alvará ou certificado (Lei n.º 41/2015, artigos 24.º e 25.º). Seguro de Responsabilidade Civil: não faz parte dessas condições, por isso pede cópia da apólice e confirma validade, montante e tipo (responsabilidade civil profissional). Impostos e contribuições: pede a certidão de não dívida das Finanças e a declaração de situação contributiva da Segurança Social. Registo de acidentes e multas: pede referências de clientes anteriores. Contacta-os diretamente.'
      },
      {
        heading: 'Sinais de Alerta: Quando NÃO Contratar',
        content: 'Recusa mostrar alvará ou certificado. Alvará ou certificado suspenso ou cancelado. Sem seguro RC. Preço mais de 30% abaixo do mercado. Trabalha só com dinheiro vivo (sem recibos). Sem contacto permanente. Trabalha como "amigo", sem atividade aberta nem título do IMPIC. Promete acabar muito mais depressa do que é realista.'
      },
    ],
    ctaText: 'Vais contratar um empreiteiro? Antes de assinar, confirma o alvará ou o certificado no site do IMPIC. A Vitfix.io já faz isto por ti.',
    relatedServices: ['obras-remodelacao'],
    searchVolume: '50-100/mois, crescimento médio',
  },
  {
    slug: 'programa-gestao-obras-empreiteiro-portugal',
    title: 'Programa de Gestão de Obras para Empreiteiros em Portugal: Comparação 2026',
    metaTitle: 'Programa de Gestão de Obras para Empreiteiros 2026 | VITFIX',
    metaDesc: 'Compara os melhores programas de gestão de obras para empreiteiros em Portugal. Faturação, agenda, orçamentos. Qual escolher? Vitfix.io',
    category: 'obras',
    icon: '📋',
    datePublished: '2026-03-18',
    dateModified: DATA_FONTES_BLOG,
    intro: 'Tens 5 obras em curso. Três clientes ligam a perguntar pelo estado. Uma fatura ficou perdida num email. O orçamento que enviaste há 2 meses sumiu. Sem um sistema de gestão, a administração rouba tempo à obra. Este guia compara as principais opções disponíveis em 2026.',
    sections: [
      {
        heading: 'O Problema: Porque Precisas de um Programa de Gestão',
        content: 'Sem sistema, estás a perder dinheiro diariamente. Obras perdidas: 15-20% dos trabalhos ficam perdidos em emails. Tempo desperdiçado: se 2 horas de 8 são de administração, perdes 25% da receita. Pagamentos atrasados: faturas perdidas, clientes que não recebem aviso. Má reputação: o cliente não sabe quando o trabalho começa. Erros e retrabalho: orçamentos errados, datas confundidas.'
      },
      {
        heading: 'Opção 1: Excel / Google Sheets (Grátis, Mas Limitado)',
        content: 'Vantagens: grátis, simples, controlo total. Desvantagens: sem acesso real por telemóvel, sem avisos, sem integração de pagamentos, é fácil perder dados, sem histórico seguro, não gere múltiplas obras com eficiência, o cliente não vê o estado. Recomendação: OK se tens 1-2 obras/mês. Com mais de 5, falha rapidamente.'
      },
      {
        heading: 'Opção 2: Software Genérico de Faturação',
        content: 'Vantagens: fácil de usar, cumpre obrigações fiscais, integra-se com as Finanças. Desvantagens: não foi desenhado para construção, sem gestão de equipas em obra, sem rastreamento de materiais, sem avaliação do progresso, sem integração de subcontratados. Recomendação: bom para a contabilidade, insuficiente para a gestão de obras. Usas isto + Excel (o pior dos dois mundos).'
      },
      {
        heading: 'Opção 3: Software Especializado em Construção',
        content: 'Vantagens: desenhado para construção, gestão de equipas, rastreamento de materiais, fotos integradas, comunicação com o cliente, relatórios profissionais, integração de subcontratados. Desvantagens: caro, complexo (leva tempo), excessivo para pequenas obras, suporte PT fraco, muitas funcionalidades não usadas, contrato longo. Recomendação: bom para grandes obras com múltiplas equipas. Para um profissional individual ou uma pequena empresa, é um exagero.'
      },
      {
        heading: 'Opção 4: Vitfix.io, Plataforma de Ligação + Gestão Integrada',
        content: 'Receber encomendas: os clientes publicam "preciso de um empreiteiro", tu recebes uma notificação em tempo real e respondes com um orçamento em minutos. Gerir orçamentos: crias em 5 minutos, o cliente vê online e a aceitação fica confirmada. Gestão de obras: data confirmada, contacto direto com o cliente, fotos integradas, alertas automáticos. Faturação: gerada automaticamente quando a obra termina. Histórico: todas as obras registadas, avaliações públicas. Vantagens: completo, simples (desenhado para quem não é tech), mensalidade previsível, funciona bem no telemóvel, suporte PT, integrado em Portugal, sem comissão por obra. Desvantagens: novo em PT mas a crescer, precisas de estar na plataforma.'
      },
    ],
    ctaText: 'Gere melhor as tuas obras com um programa dedicado. Vitfix.io foi construído para o mercado português.',
    relatedServices: ['obras-remodelacao'],
    searchVolume: '50-100/mois, crescimento médio',
  },
]

export function getBlogArticle(slug: string): BlogArticle | undefined {
  return BLOG_ARTICLES.find(a => a.slug === slug)
}

export function getCityBySlug(slug: string): CityData | undefined {
  return CITIES.find(c => c.slug === slug)
}
