// Plurais corretos em português europeu pour les noms de services Vitfix.
//
// Pour les noms de métiers (eletricista, canalizador, picheleiro, etc.),
// retourne le pluriel direct ("eletricistas", "canalizadores", etc.) -
// "profissionais de eletricista" serait du français-à-portugais maladroit.
//
// Pour les spécialités/activités (pladur, obras, isolamento, etc.), retourne
// "profissionais de X" qui est grammaticalement correct car "X" désigne une
// activité ou un matériau, pas un métier.

const PLURAIS: Record<string, string> = {
  // Métiers - plurial direct
  'Eletricista': 'eletricistas',
  'Canalizador': 'canalizadores',
  'Picheleiro': 'picheleiros',
  'Pintor': 'pintores',
  'Serralheiro': 'serralheiros',
  'Vidraceiro': 'vidraceiros',
  'Azulejador e Ladrilhador': 'azulejadores',
  'Pedreiro e Alvenaria': 'pedreiros',
  'Carpinteiro': 'carpinteiros',
  'Telhador': 'telhadores',
  'Jardineiro e Paisagismo': 'jardineiros',
  // Spécialités / activités / matériaux - "profissionais de X" OK
  'Pladur e Tetos Falsos': 'profissionais de pladur',
  'Obras e Remodelação': 'profissionais de obras',
  'Isolamento Térmico e Capoto': 'profissionais de isolamento',
  'Impermeabilização': 'profissionais de impermeabilização',
  'Desentupimento': 'profissionais de desentupimento',
  'Faz Tudo': 'profissionais faz-tudo',
  'Telhado e Cobertura': 'profissionais de telhados',
  'Ar Condicionado': 'profissionais de ar condicionado',
  'Limpeza de Espaços': 'profissionais de limpeza',
  'Poda de Árvores': 'profissionais de poda',
  'Limpeza de Condomínio': 'profissionais de limpeza de condomínios',
  'Estores e Portões': 'profissionais de estores e portões',
}

/**
 * Retourne le label "professionnels" naturel pour un nom de service PT.
 * - Métier (Eletricista) → pluriel direct ("eletricistas")
 * - Spécialité (Pladur) → "profissionais de pladur"
 * - Inconnu → fallback "profissionais de {nome.toLowerCase()}"
 */
export function pluralizarServico(nome: string): string {
  return PLURAIS[nome] || 'profissionais de ' + nome.toLowerCase()
}

/** Noms des titres et des cartes qui s'écrivent autrement au milieu d'une phrase : trait d'union, activité plutôt que personne. */
const EM_FRASE: Record<string, string> = { 'Faz Tudo': 'faz-tudo', 'Jardineiro e Paisagismo': 'jardinagem e paisagismo' }

/** Le nom du service au milieu d'une phrase : « eletricista », « faz-tudo », « jardinagem e paisagismo ». */
export function nomeEmFrase(nome: string): string {
  return EM_FRASE[nome] ?? nome.toLowerCase()
}

/** pluralizarServico au singulier, avec son article : « um eletricista » pour un métier, « um profissional de pladur » pour une activité. */
export function umProfissional(nome: string): string {
  if (nome === 'Faz Tudo') return 'um faz-tudo'
  const plural = pluralizarServico(nome)
  return plural.startsWith('profissionais') ? `um ${plural.replace('profissionais', 'profissional')}` : `um ${nome.split(' ')[0].toLowerCase()}`
}

/** « Pladur e Tetos Falsos », « Estores e Portões Automáticos ». « os » et non « s » : dans « Poda e Abate de Árvores », « urgente » s'accorde avec « abate ». */
export function terminaNoPlural(texto: string): boolean {
  return texto.endsWith('os')
}

/** Un métier ou un ouvrage joint à une activité : l'urgence porte sur le professionnel, « um pedreiro urgente » et non « pedreiro e alvenaria urgente ». */
const NOMES_DUPLOS = new Set(['Telhado e Cobertura', 'Pedreiro e Alvenaria', 'Jardineiro e Paisagismo'])

/** « eletricista urgente », « um profissional de pladur urgente ». Si le tour finit encore au pluriel : « um profissional de telhados com urgência ». */
export function servicoUrgente(nome: string): string {
  const servico = terminaNoPlural(nome) || NOMES_DUPLOS.has(nome) ? umProfissional(nome) : nomeEmFrase(nome)
  return `${servico} ${terminaNoPlural(servico) ? 'com urgência' : 'urgente'}`
}

/**
 * Retourne true si le service est un nom de métier (singulier de personne),
 * pour adapter les phrases comme "Encontre um {servico}" vs
 * "Encontre profissionais de {servico}".
 */
export function isJobName(nome: string): boolean {
  return [
    'Eletricista', 'Canalizador', 'Picheleiro', 'Pintor', 'Serralheiro',
    'Vidraceiro', 'Azulejador e Ladrilhador', 'Pedreiro e Alvenaria',
    'Carpinteiro', 'Telhador', 'Jardineiro',
  ].includes(nome)
}
