/**
 * Regressões da Auditoria 003, pontos 3 e 4: valores financeiros seguros, fuso válido e
 * restrição efetiva da identidade DEV em TODAS as rotas.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoSemeado, type BancoTeste } from './d1';
import { criarApp } from '../src/http/app';
import { fusoValido, validarConfiguracao, type Env } from '../src/config';
import { ehHostLocal, resolverIdentidade } from '../src/auth/identidade';

let banco: BancoTeste;
let env: Env;
beforeEach(async () => {
  banco = await criarBancoSemeado();
  env = { DB: banco.db, APP_ENV: 'development', AUTH_MODE: 'dev', AI_PROVIDER: 'simulado' };
});
afterEach(async () => banco.fechar());

const app = criarApp(() => 1_000);
const dona = { 'x-dev-usuario': 'dona', 'x-dev-perfil': 'proprietaria' };

describe('ponto 3: configuração financeira e fuso', () => {
  it.each([
    ['9007199254740993', /inteiro não negativo e seguro/], // 2^53 + 1
    ['99999999999999999999', /inteiro não negativo e seguro/],
    ['1e3', /inteiro não negativo e seguro/],
    ['1.5', /inteiro não negativo e seguro/],
    [' 10', /inteiro não negativo e seguro/],
  ])('orçamento "%s" é rejeitado', (valor, motivo) => {
    for (const chave of [
      'AI_ORCAMENTO_DIARIO_MICRO_USD',
      'AI_ORCAMENTO_MENSAL_MICRO_USD',
    ] as const) {
      const r = validarConfiguracao({ ...env, [chave]: valor });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.erros.join('|')).toMatch(motivo);
    }
  });

  it('aceita o maior inteiro seguro e rejeita diário acima do mensal', () => {
    const max = String(Number.MAX_SAFE_INTEGER);
    expect(
      validarConfiguracao({
        ...env,
        AI_ORCAMENTO_DIARIO_MICRO_USD: max,
        AI_ORCAMENTO_MENSAL_MICRO_USD: max,
      }).ok,
    ).toBe(true);
    const r = validarConfiguracao({
      ...env,
      AI_ORCAMENTO_DIARIO_MICRO_USD: '10',
      AI_ORCAMENTO_MENSAL_MICRO_USD: '5',
    });
    expect(!r.ok && r.erros.join('|')).toMatch(/não pode exceder o mensal/);
  });

  it.each(['Marte/Olympus', 'America/Nao_Existe', 'America/Sao_Paulo; DROP', '../../etc', ' '])(
    'fuso inválido "%s" → configuração recusada (503)',
    async (fuso) => {
      expect(fusoValido(fuso)).toBe(false);
      const r = await app.request('/api/saude', {}, { ...env, FUSO: fuso });
      expect(r.status).toBe(503);
    },
  );

  it('fusos válidos e padrão America/Sao_Paulo', () => {
    for (const f of ['America/Sao_Paulo', 'UTC', 'America/Argentina/Buenos_Aires', 'Etc/GMT+3'])
      expect(fusoValido(f)).toBe(true);
    expect(validarConfiguracao(env)).toMatchObject({
      ok: true,
      config: { fuso: 'America/Sao_Paulo' },
    });
    expect(validarConfiguracao({ ...env, FUSO: '' })).toMatchObject({
      ok: true,
      config: { fuso: 'America/Sao_Paulo' },
    });
  });
});

describe('ponto 4: identidade DEV restrita em todas as rotas', () => {
  // app.routes tem uma entrada por handler (middlewares incluídos): deduplicar método + caminho.
  const rotas = [
    ...new Map(
      app.routes
        .filter((r) => r.path.startsWith('/api/') && r.method !== 'ALL')
        .map((r) => [`${r.method} ${r.path}`, { method: r.method, path: r.path }]),
    ).values(),
  ];
  const remotos = [
    'https://encanta-doces.exemplo.workers.dev',
    'https://encanta.exemplo.com.br',
    'http://192.168.0.10',
    'http://localhost.evil.test',
  ];

  it('o teste enumera as rotas reais da API (atualizado na Fase 03E)', () => {
    expect(rotas.map((r) => `${r.method} ${r.path}`).sort()).toEqual(
      [
        'GET /api/acesso/aparelhos',
        'GET /api/administracao/chamados',
        'GET /api/administracao/chamados/:id',
        'GET /api/administracao/empresas',
        'GET /api/administracao/metricas',
        'GET /api/administracao/comercial',
        'POST /api/administracao/usuarios/:id/codigo-redefinicao',
        'POST /api/acesso/senha/redefinir',
        'GET /api/administracao/resumo',
        'GET /api/suporte/chamados',
        'GET /api/suporte/chamados/:id',
        'POST /api/administracao/chamados/:id/classificar',
        'POST /api/administracao/chamados/:id/responder',
        'POST /api/administracao/empresas/:id/cota',
        'POST /api/suporte/chamados',
        'POST /api/suporte/chamados/:id/respostas',
        'GET /api/acesso/google',
        'GET /api/acesso/opcoes',
        'GET /api/acesso/usuarios',
        'GET /api/agentes',
        'GET /api/agentes/consumo',
        'GET /api/alertas',
        'GET /api/alertas/prazos',
        'GET /api/aprovacoes',
        'GET /api/aprovacoes/grupos/:id',
        'GET /api/aprovacoes/propostas/:id',
        'GET /api/auditoria',
        'GET /api/auditoria/leituras',
        'GET /api/conselho/salas',
        'GET /api/conselho/sinais',
        'GET /api/conversas',
        'GET /api/conversas/:id',
        'GET /api/compras',
        'GET /api/compras/:id',
        'GET /api/compromissos',
        'GET /api/rotinas',
        'GET /api/entradas/:id',
        'GET /api/entregas/:id',
        'GET /api/estoque',
        'GET /api/estoque/lotes',
        'GET /api/estoque/lotes/:id',
        'GET /api/estoque/movimentos',
        'GET /api/fechamentos',
        'GET /api/campanhas/conferencia',
        'GET /api/social/contas',
        'GET /api/social/publicacoes',
        'GET /api/social/painel',
        'GET /api/social/whatsapp/resumo',
        'GET /api/social/whatsapp/conversa',
        'GET /api/materiais/arquivos/:sha256/url',
        'GET /api/social/metricas',
        'GET /api/social/tendencias',
        'GET /api/atendimento/central',
        'GET /api/caderneta',
        'GET /api/caderneta/clientes/:id',
        'GET /api/caderneta/lembretes',
        'GET /api/caderneta/pix',
        'GET /api/fechamentos-comparar',
        'GET /api/fechamentos/:id',
        'GET /api/fechamentos/:id/operacao',
        'GET /api/financeiro/contas',
        'GET /api/financeiro/contas/:id',
        'GET /api/financeiro/movimentos',
        'GET /api/financeiro/relatorio',
        'GET /api/minha-memoria',
        'POST /api/minha-memoria/:id/esquecer',
        'GET /api/financeiro/titulos',
        'GET /api/financeiro/titulos/:id',
        'GET /api/fornecedores',
        'GET /api/indicadores',
        'GET /api/memoria/insumos',
        'GET /api/memoria/insumos/:id',
        'GET /api/memoria/produtos',
        'GET /api/memoria/receitas',
        'GET /api/memoria/receitas/:id',
        'GET /api/ocorrencias-entrega',
        'GET /api/pedidos',
        'GET /api/pedidos/:id',
        'GET /api/precificacao/lucro',
        'GET /api/atendimentos',
        'GET /api/clientes',
        'GET /api/conteudos',
        'GET /api/producao/execucoes',
        'GET /api/producao/execucoes/:id',
        'GET /api/tabula/rodadas',
        'GET /api/tabula/rodadas/:id',
        'GET /api/anexos',
        'GET /api/anexos/:id',
        'GET /api/conteudos/:id/historico',
        'GET /api/estoque/lotes/:id/rastreio',
        'GET /api/canais',
        'GET /api/respostas-rapidas',
        'GET /api/respostas-rapidas/:id/preparar',
        'GET /api/estoque/inventarios',
        'GET /api/estoque/inventarios/:id',
        'GET /api/empresa/configuracao',
        'GET /api/empresa/perfil',
        'GET /api/empresa/logo',
        'GET /api/clientes/analise',
        'GET /api/clientes/:id/historico',
        'GET /api/materiais',
        'GET /api/materiais/:id',
        'GET /api/metricas-conteudo',
        'GET /api/metas',
        'GET /api/comercial/inteligencia',
        'GET /api/automacao/historico',
        'GET /api/automacao/limites',
        'GET /api/metas/:id/historico',
        'GET /api/producoes',
        'GET /api/producoes/:id',
        'GET /api/saude',
        'GET /api/sessao',
        'GET /api/teste/entrar',
        'POST /api/acesso/convites',
        'POST /api/acesso/credenciais/:id/revogar',
        'POST /api/acesso/passkey/entrada/opcoes',
        'POST /api/acesso/passkey/entrada/verificar',
        'POST /api/acesso/passkey/registro/opcoes',
        'POST /api/acesso/passkey/registro/verificar',
        'POST /api/acesso/primeiro-acesso',
        'POST /api/acesso/senha/definir',
        'POST /api/acesso/senha/entrar',
        'POST /api/acesso/senha/recuperar',
        'POST /api/acesso/senha/solicitar',
        'POST /api/fundadora/situacao',
        'POST /api/fundadora/recuperar',
        'POST /api/acesso/cadastro',
        'POST /api/acesso/access/entrar',
        'POST /api/acesso/access/concluir',
        'POST /api/acesso/senha/esqueci',
        'POST /api/acesso/senha/nova',
        'POST /api/acesso/cadastro/verificar',
        'POST /api/acesso/cadastro/concluir',
        'POST /api/acesso/cadastro/reenviar',
        'POST /api/acesso/senha/trocar',
        'POST /api/acesso/sair',
        'POST /api/acesso/sair-todos',
        'POST /api/acesso/sessoes/:id/revogar',
        'POST /api/acesso/usuarios/:identificador/revogar-tudo',
        'POST /api/sessao/nome',
        'POST /api/empresa/perfil',
        'POST /api/empresa/logo',
        'POST /api/empresa/logo/remover',
        'POST /api/aprovacoes/grupos/:id/correcao',
        'POST /api/aprovacoes/lote',
        'POST /api/aprovacoes/propostas/:id/decisao',
        'POST /api/aprovacoes/propostas/:id/execucao/retomar',
        'POST /api/conversas',
        'POST /api/producao/execucoes',
        'POST /api/producao/execucoes/:id/pausar',
        'POST /api/producao/execucoes/:id/retomar',
        'POST /api/producao/execucoes/:id/itens/:tipo/:ordem',
        'POST /api/producao/execucoes/:id/finalizar',
        'POST /api/producao/execucoes/:id/cancelar',
        'POST /api/tabula/rodadas',
        'POST /api/anexos',
        'POST /api/anexos/:id/excluir',
        'POST /api/tabula/rodadas/:id/concluir',
        'POST /api/tabula/rodadas/:id/falas',
        'POST /api/tabula/rodadas/:id/falas/:ordem/lida',
        'POST /api/conversas/:id/mensagens',
        'POST /api/conversas/:id/retomar/:resposta',
        'POST /api/minha-memoria',
        'POST /api/minha-memoria/:id/corrigir',
        'POST /api/tabula/rodadas/:id/avancar',
        'POST /api/calculos/ficha',
        'POST /api/calculos/rendimento',
        'POST /api/entradas',
        'POST /api/fundadora/reivindicar',
        'POST /api/simulacoes/equilibrio-mix',
        'POST /api/social/copy',
        'POST /api/social/copy/estudio',
        'POST /api/social/simulador/mensagem',
        'POST /api/social/simulador/webhook-whatsapp',
        'POST /api/social/whatsapp/enviar',
        'POST /api/social/whatsapp/atendimento',
        'POST /api/social/simulador/token',
        'POST /api/materiais/arquivos/validar',
        'POST /api/materiais/arquivos/confirmar',
        'POST /api/simulacoes/promocao',
        'POST /api/tarefas',
      ].sort(),
    );
  });

  it('toda rota responde 503 em host não local, mesmo com cabeçalhos DEV e cabeçalhos de encaminhamento forjados', async () => {
    for (const host of remotos) {
      for (const r of rotas) {
        const resp = await app.request(
          `${host}${r.path}`,
          {
            method: r.method,
            headers: {
              ...dona,
              host: 'localhost',
              'x-forwarded-host': 'localhost',
              'x-forwarded-for': '127.0.0.1',
              'content-type': 'application/json',
            },
            ...(r.method === 'POST' ? { body: '{"tipo":"sistema.diagnostico"}' } : {}),
          },
          env,
        );
        expect(resp.status, `${r.method} ${host}${r.path}`).toBe(503);
      }
    }
    expect(await banco.db.prepare('SELECT COUNT(*) AS n FROM tarefas').first()).toEqual({ n: 0 });
  });

  it('variações de caminho não contornam a proteção', async () => {
    for (const caminho of [
      '/API/sessao',
      '/api/sessao/',
      '/api//sessao',
      '/%61pi/sessao',
      '/api/./sessao',
    ]) {
      const resp = await app.request(
        `https://encanta.exemplo.com.br${caminho}`,
        { headers: dona },
        env,
      );
      expect([404, 503], caminho).toContain(resp.status);
      expect(resp.status === 200).toBe(false);
    }
  });

  it('resolverIdentidade recusa host não local mesmo se chamada sem o middleware', () => {
    const cfg = validarConfiguracao(env);
    if (!cfg.ok) throw new Error('config');
    const h = new Headers(dona);
    expect(resolverIdentidade(cfg.config, 'http://localhost/api/sessao', h)).toMatchObject({
      perfil: 'proprietaria',
    });
    expect(resolverIdentidade(cfg.config, 'https://x.workers.dev/api/sessao', h)).toBeNull();
    expect(
      resolverIdentidade(
        { ...cfg.config, ambiente: 'production' },
        'http://localhost/api/sessao',
        h,
      ),
    ).toBeNull();
    expect(ehHostLocal('não é url')).toBe(false);
    expect(ehHostLocal('http://[::1]:8787/')).toBe(true);
  });

  it('configuração remota indevida: ambiente padrão sem variáveis e [env.local] preso a um D1 inexistente', () => {
    const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    const [padrao, local] = toml.split('[env.local]') as [string, string];
    expect(padrao).not.toMatch(/APP_ENV|AUTH_MODE|AI_PROVIDER|\[vars\]/);
    expect(local).toMatch(/database_id = "00000000-0000-0000-0000-000000000000"/);
    expect(toml).not.toMatch(/routes?\s*=|workers_dev\s*=\s*true|account_id/);
  });

  it('sem nenhuma variável (ex.: deploy acidental do ambiente padrão) tudo responde 503', async () => {
    for (const r of rotas) {
      const resp = await app.request(r.path, { method: r.method, headers: dona }, { DB: banco.db });
      expect(resp.status).toBe(503);
    }
  });
});
