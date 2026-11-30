#!/usr/bin/env node
/**
 * Essai de l'intégration InvoiceXpress (lib/invoicexpress/) sur un COMPTE D'ESSAI, avant toute mise en production.
 *
 *   node scripts/invoicexpress-essai.mjs                         lecture seule : séries (code AT), taxes du compte
 *   node scripts/invoicexpress-essai.mjs --emitir --serie-demo   émet UNE fatura de test (10 € + IVA 23 %) dans la série
 *                                                                de démonstration INVOICEXPRESSDEMO (sans valeur fiscale),
 *                                                                par le même code que « Validar e guardar », puis la
 *                                                                renvoie une seconde fois (contrôle d'idempotence)
 *   node scripts/invoicexpress-essai.mjs --emitir                émet UNE fatura de test dans la série réelle (document
 *                                                                fiscal : confirmation par le nom du compte)
 *
 * Le nom du compte et la clé sont demandés au clavier (la clé ne s'affiche pas) ou lus dans INVOICEXPRESS_ACCOUNT_NAME
 * et INVOICEXPRESS_API_KEY. Rien n'est enregistré : ni la clé, ni un fichier .env. Sortie (QR, résultat et journal des
 * appels, sans la clé) : dossier temporaire, ou --saida <dossier>.
 */
import { build } from 'esbuild'
import { createInterface } from 'node:readline'
import { mkdtempSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const emitir = args.includes('--emitir')
const demo = args.includes('--serie-demo')
const iSaida = args.indexOf('--saida')
const saida = iSaida >= 0 ? resolve(args[iSaida + 1]) : mkdtempSync(join(tmpdir(), 'invoicexpress-essai-'))

function perguntar(texto, oculto = false) {
  return new Promise(res => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (oculto) {
      rl._writeToOutput = s => { if (s.includes(texto)) rl.output.write(s) }
    }
    rl.question(texto, resposta => { rl.close(); if (oculto) process.stdout.write('\n'); res(resposta.trim()) })
  })
}

// Le code TypeScript de l'application, empaqueté pour Node (alias « @/ » → racine du dépôt).
async function carregarModulos() {
  const alias = {
    name: 'alias-racine',
    setup(b) {
      b.onResolve({ filter: /^@\// }, a => {
        const base = join(racine, a.path.slice(2))
        const candidato = [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), base].find(c => existsSync(c) && statSync(c).isFile())
        return { path: candidato ?? `${base}.ts` }
      })
    },
  }
  const sortie = join(mkdtempSync(join(tmpdir(), 'invoicexpress-mod-')), 'modulos.mjs')
  await build({
    stdin: {
      contents: `export * from '@/lib/invoicexpress/api'; export * from '@/lib/invoicexpress/emissao'; export { totaisDoDocumento } from '@/lib/invoicexpress/fatura'`,
      resolveDir: racine, loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'esm', outfile: sortie, plugins: [alias], logLevel: 'error',
  })
  return import(pathToFileURL(sortie).href)
}

// Journal des appels : méthode, chemin (jamais la requête, qui porte la clé), statut HTTP, état du document rendu.
const journal = []
async function fetchJournal(url, init = {}) {
  const res = await fetch(url, init)
  const u = new URL(url)
  let estado = ''
  try { const c = await res.clone().json(); estado = c?.invoice?.status ?? '' } catch { /* corps non JSON (PNG du QR) */ }
  journal.push(`${(init.method || 'GET').padEnd(4)} ${u.hostname.endsWith('.invoicexpress.com') ? u.pathname : `${u.hostname} (PNG do QR)`} → ${res.status}${estado ? ` [${estado}]` : ''}`)
  return res
}

const m = await carregarModulos()
const conta = process.env.INVOICEXPRESS_ACCOUNT_NAME || await perguntar('Nome da conta InvoiceXpress (subdomínio): ')
const chave = process.env.INVOICEXPRESS_API_KEY || await perguntar('Chave da API (não aparece no ecrã): ', true)
const config = m.lerConfigInvoiceXpress({ INVOICEXPRESS_ACCOUNT_NAME: conta, INVOICEXPRESS_API_KEY: chave, INVOICEXPRESS_SEQUENCE_ID: process.env.INVOICEXPRESS_SEQUENCE_ID })
if (!config) { console.error('Conta ou chave em falta (ou nome de conta inválido).'); process.exit(1) }

console.log(`\nConta: https://${config.conta}.app.invoicexpress.com`)
try {
  const { corpo } = await m.pedidoInvoiceXpress(config, 'sequences.json')
  console.log('\nSéries:')
  for (const s of corpo?.sequences ?? []) {
    const codigo = s.current_invoice_validation_code
    console.log(`  id ${s.id}  série ${s.serie}${s.default_sequence ? '  (por defeito)' : ''}  faturas: código AT ${codigo ?? '—'} ${m.codigoValidacaoAusente(codigo) || s.serie === m.SERIE_DEMONSTRACAO ? '→ NÃO comunicada: emissão bloqueada no Vitfix Pro' : '→ comunicada'}`)
  }
  const taxas = await m.pedidoInvoiceXpress(config, 'taxes.json')
  console.log('\nTaxas:')
  for (const t of taxas.corpo?.taxes ?? []) console.log(`  ${t.name}  ${t.value} %  região ${t.region ?? '—'}`)
} catch (e) {
  console.error(`\nErro: ${e instanceof Error ? e.message : e}`)
  process.exit(1)
}

if (!emitir) {
  console.log('\nLeitura terminada. Fatura de teste: --emitir --serie-demo (série de demonstração) ou --emitir (série real).')
  process.exit(0)
}

if (demo) {
  console.log(`\nModo demonstração: série ${m.SERIE_DEMONSTRACAO} (não comunicada à AT, sem valor fiscal).`)
} else {
  const confirmacao = await perguntar(`\nEmitir UMA fatura de teste REAL (10,00 € + IVA 23 %) na conta « ${config.conta} »? Escreva o nome da conta para confirmar: `)
  if (confirmacao !== config.conta) { console.log('Cancelado: nada foi emitido.'); process.exit(0) }
}

const doc = {
  id: randomUUID(), docType: 'facture', factureSubType: 'standard', docNumber: '', status: 'brouillon',
  clientName: 'Cliente de teste Vitfix Pro', clientCountry: 'Portugal', regimeTva: 'classique', paymentDelay: 'Comptant à réception',
  lines: [{ id: 1, description: 'Teste de integração Vitfix Pro', qty: 1, unit: 'u', priceHT: 10, tvaRate: 23, totalHT: 10 }],
  materialLines: [], fraisLines: [], customTables: [],
}
const deps = { config, fetchImpl: fetchJournal, serieDemonstracao: demo }
let codigoSaida = 0
try {
  const fatura = await m.emitirFaturaInvoiceXpress(doc, deps)
  const { qrPng, ...resto } = fatura
  if (qrPng) writeFileSync(join(saida, 'qr.png'), Buffer.from(qrPng.split(',')[1], 'base64'))
  console.log(`\nFatura emitida: ${fatura.numero}`)
  console.log(`  ATCUD: ${fatura.atcud}`)
  console.log(`  Assinatura (saft_hash): ${fatura.saftHash || '—'}  → 4 caracteres: ${fatura.hash4 || '—'}`)
  console.log(`  Total: ${fatura.total} €   data: ${fatura.data}`)
  console.log(`  QR: ${qrPng ? `recebido (${join(saida, 'qr.png')})` : 'ainda em geração (pedido de novo antes do PDF)'}`)

  // Documento tal como o InvoiceXpress o guarda (estado, número, ATCUD, linhas), para comparar com o que o Vitfix Pro imprime.
  const bruto = await m.pedidoInvoiceXpress(config, `invoices/${fatura.id}.json`)
  let idempotencia = null
  if (demo) {
    // Mesmo documento (mesma chave) enviado de novo: deve devolver a MESMA fatura, nunca uma segunda.
    const repeticao = await m.emitirFaturaInvoiceXpress(doc, deps)
    idempotencia = repeticao.id === fatura.id && repeticao.numero === fatura.numero
    console.log(`\nIdempotência (mesmo documento enviado 2 vezes): ${idempotencia ? 'OK, mesma fatura' : `FALHOU, segunda fatura ${repeticao.numero}`}`)
    if (!idempotencia) codigoSaida = 2
  }
  writeFileSync(join(saida, 'resultado.json'), JSON.stringify({ fatura: { ...resto, qrPng: qrPng ? '(qr.png)' : null }, invoicexpress: bruto.corpo, idempotencia, journal }, null, 2))
} catch (e) {
  console.error(`\nEmissão recusada (${e?.codigo ?? 'erro'}): ${e instanceof Error ? e.message : e}`)
  writeFileSync(join(saida, 'resultado.json'), JSON.stringify({ erro: { codigo: e?.codigo ?? null, mensagem: e instanceof Error ? e.message : String(e) }, journal }, null, 2))
  codigoSaida = 1
}
console.log('\nChamadas à API:')
for (const linha of journal) console.log(`  ${linha}`)
console.log(`\nResultado: ${join(saida, 'resultado.json')}`)
process.exitCode = codigoSaida
