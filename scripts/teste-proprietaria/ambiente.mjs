#!/usr/bin/env node
// Ambiente LOCAL e ISOLADO para os testes de utilização da proprietária.
// Dados 100% FICTÍCIOS. Sem deploy, sem serviço externo, sem IA real, sem D1 remoto.
// Uso:  node scripts/teste-proprietaria/ambiente.mjs <comando> [opções]
//   preparar            cria o banco de teste (migrações) e o cadastro fictício de usuários
//   iniciar [--rede]    sobe a API (8787, só neste computador) e a interface (5173); com --rede, a interface
//                       também abre no celular/tablet, protegida por um código de acesso
//   semear              (re)cria os dados fictícios de exemplo no ambiente em execução
//   backup [nome]       exporta o banco de teste para um arquivo .sql
//   restaurar <arquivo> recria o banco de teste a partir de um backup
//   verificar           confere a consistência dos dados do banco de teste
//   zerar               apaga o banco de teste (recomeço limpo)
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const API = join(RAIZ, 'apps/api');
const BASE = join(RAIZ, '.teste-proprietaria');
const ESTADO = join(BASE, 'estado');
const BACKUPS = join(BASE, 'backups');
const PORTA = 8787;
const PORTA_WEB = 5173;
const ambienteWrangler = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
const wrangler = (args, opcoes = {}) =>
  spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd: API,
    env: ambienteWrangler,
    encoding: 'utf8',
    ...opcoes,
  });
const d1 = (...args) => ['d1', ...args, '--local', '--env', 'local', '--persist-to', ESTADO];
const falhar = (msg) => {
  console.error(`\nERRO: ${msg}`);
  process.exit(1);
};
const etapa = (msg) => console.log(`\n▶ ${msg}`);

function enderecosDaRede() {
  const privado = (a) =>
    /^10\./.test(a) || /^192\.168\./.test(a) || /^172\.(1[6-9]|2\d|3[01])\./.test(a);
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal && privado(i.address))
    .map((i) => i.address);
}

function migrar() {
  etapa('Aplicando as migrações no banco de teste (local)');
  const r = wrangler(d1('migrations', 'apply', 'encanta-dev'), { stdio: 'inherit' });
  if (r.status !== 0) falhar('as migrações não foram aplicadas');
}

async function aguardar(url, statusEsperado = 200, tentativas = 90) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(url);
      if (r.status === statusEsperado) return;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  falhar(`o serviço não respondeu a tempo: ${url}`);
}

async function semear() {
  const { semearMundoDeExemplo } = await import('./semear.mjs');
  const arquivoCodigo = join(BASE, 'codigo-da-sessao.txt');
  const codigo = existsSync(arquivoCodigo) ? readFileSync(arquivoCodigo, 'utf8').trim() : null;
  await semearMundoDeExemplo(`http://127.0.0.1:${PORTA}`, codigo);
}

function arquivoDoBanco() {
  const pasta = join(ESTADO, 'v3/d1/miniflare-D1DatabaseObject');
  const achados = existsSync(pasta)
    ? readdirSync(pasta).filter((f) => f.endsWith('.sqlite') && !f.startsWith('metadata'))
    : [];
  if (achados.length !== 1) falhar('banco de teste não encontrado. Execute o comando "preparar".');
  return join(pasta, achados[0]);
}

async function abrirBanco(arquivo, somenteLeitura = true) {
  const { DatabaseSync } = await import('node:sqlite');
  return new DatabaseSync(arquivo, { readOnly: somenteLeitura });
}

async function sql(comando) {
  const banco = await abrirBanco(arquivoDoBanco());
  try {
    return banco.prepare(comando).all();
  } finally {
    banco.close();
  }
}

const servidorNoAr = async () => {
  try {
    await fetch(`http://127.0.0.1:${PORTA}/api/saude`);
    return true;
  } catch {
    return false;
  }
};

const comando = process.argv[2];
const args = process.argv.slice(3);

if (comando === 'preparar') {
  mkdirSync(BASE, { recursive: true });
  migrar();
  const r = wrangler(d1('execute', 'encanta-dev', '--file', 'seed/dev.sql'), { stdio: 'inherit' });
  if (r.status !== 0) falhar('o cadastro fictício de usuários não foi criado');
  console.log('\nPronto. Agora execute:  node scripts/teste-proprietaria/ambiente.mjs iniciar');
} else if (comando === 'iniciar') {
  // A interface roda no servidor de DESENVOLVIMENTO do Vite (porta 5173), que contém o seletor de
  // perfil de teste; o build de produção NÃO o contém, de propósito. A API (porta 8787) fica só no
  // próprio computador; com --rede, somente a interface é aberta à rede e repassa /api.
  const rede = args.includes('--rede');
  // --ia: guardiões com Workers AI REAL (plano gratuito). Exige TUDO por variável de ambiente.
  const ia = args.includes('--ia');
  const varsIA = [];
  if (ia) {
    const obrig = [
      'IA_MODELO',
      'IA_CONFIRMA_PLANO_GRATUITO',
      'IA_LIMITE_NEURONS_DIA',
      'IA_LIMITE_CHAMADAS_DIA',
      'IA_NEURONS_ENTRADA_POR_MILHAO',
      'IA_NEURONS_SAIDA_POR_MILHAO',
    ];
    const faltas = obrig.filter((k) => !process.env[k]);
    if (faltas.length)
      falhar(`--ia exige as variáveis: ${faltas.join(', ')} (veja docs/IA_GUARDIOES.md)`);
    for (const k of [...obrig, 'IA_MAX_TOKENS_SAIDA', 'IA_MAX_PASSOS'])
      if (process.env[k]) varsIA.push('--var', `${k}:${process.env[k]}`);
  }
  const codigo = rede ? randomBytes(5).toString('hex') : null; // 10 caracteres, novo a cada início
  mkdirSync(BASE, { recursive: true });
  if (codigo) writeFileSync(join(BASE, 'codigo-da-sessao.txt'), codigo);
  else rmSync(join(BASE, 'codigo-da-sessao.txt'), { force: true });
  const vars = rede
    ? ['--var', 'TESTE_REDE_LOCAL:1', '--var', `CODIGO_ACESSO_TESTE:${codigo}`]
    : [];
  const api = spawn(
    'pnpm',
    [
      'exec',
      'wrangler',
      'dev',
      '--local',
      '--env',
      'local',
      '--ip',
      '127.0.0.1',
      '--port',
      String(PORTA),
      '--test-scheduled',
      '--persist-to',
      ESTADO,
      ...vars,
    ],
    { cwd: API, env: ambienteWrangler, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const web = spawn(
    'pnpm',
    [
      'exec',
      'vite',
      '--port',
      String(PORTA_WEB),
      '--strictPort',
      ...(rede ? ['--host', '0.0.0.0'] : []),
    ],
    { cwd: join(RAIZ, 'apps/web'), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  for (const p of [api, web]) {
    p.stdout.on('data', (d) => process.env.TESTE_VERBOSO && process.stdout.write(d));
    p.stderr.on('data', (d) => process.env.TESTE_VERBOSO && process.stderr.write(d));
  }
  const encerrar = () => {
    api.kill('SIGTERM');
    web.kill('SIGTERM');
    process.exit(0);
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
  await aguardar(`http://127.0.0.1:${PORTA}/api/saude`, rede ? 401 : 200);
  await aguardar(`http://127.0.0.1:${PORTA_WEB}/`);
  // Processamento automático: no ambiente real o Cron faz isto a cada 10 minutos; no teste,
  // a cada poucos segundos, para a proprietária não esperar.
  setInterval(
    () => fetch(`http://127.0.0.1:${PORTA}/__scheduled?cron=*/10+*+*+*+*`).catch(() => {}),
    4000,
  );
  console.log('\n══════════ AMBIENTE DE TESTE — DADOS FICTÍCIOS ══════════');
  console.log(
    ia
      ? 'IA REAL (Workers AI, plano gratuito, com limites) · dados FICTÍCIOS · sem deploy'
      : 'IA SIMULADA · sem dados reais · sem deploy · sem internet necessária',
  );
  if (!rede) {
    console.log(`\nNo próprio computador, abra:  http://127.0.0.1:${PORTA_WEB}`);
  } else {
    console.log(
      '\nAbra UMA VEZ este endereço em cada aparelho (celular, tablet ou este computador):',
    );
    console.log(
      `  este computador:  http://127.0.0.1:${PORTA_WEB}/api/teste/entrar?codigo=${codigo}`,
    );
    const ips = enderecosDaRede();
    for (const ip of ips)
      console.log(
        `  celular/tablet:   http://${ip}:${PORTA_WEB}/api/teste/entrar?codigo=${codigo}`,
      );
    if (ips.length === 0)
      console.log('  (nenhuma rede privada encontrada: conecte o computador ao Wi-Fi da casa)');
    console.log(`\nCódigo de acesso desta sessão: ${codigo}   (muda a cada início)`);
    console.log('Use só em rede doméstica de confiança. Não é a autenticação do sistema real.');
  }
  console.log('\nPara encerrar: Ctrl+C.\n');
} else if (comando === 'semear') {
  await semear();
} else if (comando === 'backup') {
  mkdirSync(BACKUPS, { recursive: true });
  const nome = args[0] ?? `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const destino = join(BACKUPS, nome.endsWith('.sqlite') ? nome : `${nome}.sqlite`);
  if (existsSync(destino)) falhar(`já existe um backup com esse nome: ${destino}`);
  // Cópia consistente (VACUUM INTO) mesmo com o ambiente em uso.
  const banco = await abrirBanco(arquivoDoBanco());
  try {
    banco.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
  } finally {
    banco.close();
  }
  console.log(`Backup gerado: ${destino}`);
} else if (comando === 'restaurar') {
  const origem = args[0] ? resolve(args[0]) : null;
  if (!origem || !existsSync(origem)) falhar('informe o arquivo de backup (.sqlite)');
  if (await servidorNoAr()) falhar('encerre o ambiente de teste (Ctrl+C) antes de restaurar.');
  const copia = await abrirBanco(origem);
  try {
    const ok = copia.prepare('PRAGMA integrity_check').all()[0]?.integrity_check;
    if (ok !== 'ok') falhar(`o backup está corrompido (${ok})`);
  } finally {
    copia.close();
  }
  const alvo = arquivoDoBanco();
  etapa(
    'Restaurando (o banco atual é descartado; uma cópia dele fica em backups/antes-da-restauracao)',
  );
  mkdirSync(BACKUPS, { recursive: true });
  copyFileSync(alvo, join(BACKUPS, `antes-da-restauracao-${Date.now()}.sqlite`));
  for (const extra of ['-wal', '-shm']) rmSync(alvo + extra, { force: true });
  copyFileSync(origem, alvo);
  console.log('Banco restaurado. Execute "verificar" e depois "iniciar".');
} else if (comando === 'verificar') {
  const { VERIFICACOES } = await import('./verificacoes.mjs');
  let falhas = 0;
  for (const v of VERIFICACOES) {
    const linhas = await sql(v.sql);
    const n = linhas.length === 1 && 'n' in linhas[0] ? linhas[0].n : linhas.length;
    const ok = v.esperado === undefined ? n === 0 : n === v.esperado;
    if (!ok) falhas++;
    console.log(`${ok ? 'OK ' : 'ERRO'}  ${v.nome}${ok ? '' : `  (encontrado: ${n})`}`);
  }
  console.log(falhas === 0 ? '\nTudo consistente.' : `\n${falhas} verificação(ões) com problema.`);
  process.exit(falhas === 0 ? 0 : 1);
} else if (comando === 'zerar') {
  rmSync(BASE, { recursive: true, force: true });
  console.log('Banco de teste apagado. Execute "preparar" para recomeçar.');
} else {
  console.log(
    readFileSync(fileURLToPath(import.meta.url), 'utf8')
      .split('\n')
      .slice(1, 14)
      .join('\n'),
  );
  process.exit(comando ? 1 : 0);
}
