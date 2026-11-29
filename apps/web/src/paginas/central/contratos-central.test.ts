import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ErroApi, extrairExtraErro, tipoPorStatus } from '../../api/erros';
import {
  ESTADOS_DECISAO,
  validarDetalheProposta,
  validarGrupo,
  validarResultadoDecisao,
  validarResumos,
} from '../../api/validadores';
import { contrato } from '../../testes/contratos';
import {
  ACOES_POR_ESTADO,
  descreverRecusa,
  mensagemDeErro,
  nomeDaAcao,
  NOME_GUARDIAO,
  ROTULO_DECISAO,
  ROTULO_EXECUCAO,
  TOM_DECISAO,
  TOM_EXECUCAO,
  type AcaoDecisao,
} from './rotulos';

const RAIZ = join(__dirname, '../../../../..');
const lerTexto = (relativo: string) => readFileSync(join(RAIZ, relativo), 'utf8');

/**
 * Contratos da Central (03B) com as respostas REAIS do Worker e com os textos do backend.
 * Nenhum arquivo do backend é importado nem alterado: só lidos como texto, como no contrato do RBAC.
 */
describe('contrato real: grupo, proposta e decisões', () => {
  it.each(['grupo-a', 'grupo-b', 'grupo-a-apos-lote', 'grupo-b-apos-decisoes'])(
    '%s é aceito pelo validador de grupo',
    (nome) => {
      const { status, corpo } = contrato(nome);
      expect(status).toBe(200);
      const g = validarGrupo(corpo);
      expect(g.propostas.length).toBeGreaterThan(2);
      expect(g.grupo.titulo.length).toBeGreaterThan(0);
    },
  );

  it('o grupo real tem dependências inseparáveis e perguntas', () => {
    const g = validarGrupo(contrato('grupo-a').corpo);
    expect(g.dependencias.some((d) => d.inseparavel)).toBe(true);
    expect(g.grupo.perguntas.length).toBeGreaterThan(0);
  });

  it('a proposta real traz premissas/cálculos/fontes do payload quando existem, e o resto como estruturado', () => {
    const g = validarGrupo(contrato('grupo-a').corpo);
    const p = g.propostas[0]!;
    expect(p.fontes.length).toBeGreaterThan(0);
    expect(typeof p.versao).toBe('number');
    expect(p.estadoExecucao).toBe('nao_iniciada');
  });

  it.each([
    'proposta-detalhe-pendente',
    'proposta-detalhe-adiada',
    'proposta-detalhe-em-revisao',
    'proposta-detalhe-antes-rejeitar',
    'proposta-individual-antes',
    'proposta-individual-executada',
  ])('%s é aceito pelo validador de detalhe', (nome) => {
    const { status, corpo } = contrato(nome);
    expect(status).toBe(200);
    const d = validarDetalheProposta(corpo);
    expect(d.efeitos.length).toBeGreaterThan(0);
  });

  it('proposta executada: decisão aprovada e execução concluída são ESTADOS DISTINTOS, com histórico da decisão humana', () => {
    const d = validarDetalheProposta(contrato('proposta-individual-executada').corpo);
    expect(d.proposta.estadoDecisao).toBe('aprovada');
    expect(d.proposta.estadoExecucao).toBe('concluida');
    expect(d.decisoes).toHaveLength(1);
    expect(d.decisoes[0]).toMatchObject({ acao: 'aprovar', versaoProposta: 1 });
    expect(d.efeitos.some((e) => e.excluivel && e.estado === 'concluido')).toBe(true);
  });

  it('proposta invalidada pela cascata guarda o motivo estruturado', () => {
    const g = validarGrupo(contrato('grupo-b-apos-decisoes').corpo);
    const invalidadas = g.propostas.filter((p) => p.estadoDecisao === 'invalidada');
    expect(invalidadas.length).toBeGreaterThan(0);
    expect(invalidadas.every((p) => p.motivoEstado?.startsWith('DEPENDENCIA_INVALIDA: '))).toBe(
      true,
    );
  });

  it.each([
    'decisao-adiar',
    'decisao-retomar',
    'decisao-revisar',
    'decisao-rejeitar',
    'decisao-lote',
    'decisao-individual-preco',
  ])('%s: resposta real aceita (status "decidida")', (nome) => {
    const r = validarResultadoDecisao(contrato(nome).corpo);
    expect(r.status).toBe('decidida');
    expect(r.propostas.length).toBeGreaterThan(0);
  });

  it('repetição idempotente do lote: o servidor responde "ja_decidida" sem duplicar', () => {
    const original = validarResultadoDecisao(contrato('decisao-lote').corpo);
    const repetida = validarResultadoDecisao(contrato('decisao-lote-repetida').corpo);
    expect(repetida.status).toBe('ja_decidida');
    expect(repetida.propostas.map((p) => `${p.id}:${p.versao}`).sort()).toEqual(
      original.propostas.map((p) => `${p.id}:${p.versao}`).sort(),
    );
  });

  it('lista real depois das decisões: aprovadas e pendentes são consultas separadas e consistentes', () => {
    const aprovadas = validarResumos(contrato('aprovacoes-aprovadas').corpo);
    const pendentes = validarResumos(contrato('aprovacoes-pendentes-depois').corpo);
    expect(aprovadas.length).toBeGreaterThan(0);
    expect(aprovadas.every((p) => p.estadoDecisao === 'aprovada')).toBe(true);
    expect(pendentes.every((p) => p.estadoDecisao === 'pendente')).toBe(true);
    const idsAprovados = new Set(aprovadas.map((p) => p.id));
    expect(pendentes.some((p) => idsAprovados.has(p.id))).toBe(false);
  });
});

describe('contrato real: erros do servidor e mensagens da tela', () => {
  const erros = [
    'erro-decisao-versao-obsoleta',
    'erro-decisao-corpo-invalido',
    'erro-decisao-nao-encontrada',
    'erro-decisao-sem-permissao',
    'erro-lote-recusado',
    'erro-retomada-nao-aplicavel',
    'erro-transicao-invalida',
    'erro-aprovacoes-sem-permissao',
  ];

  it.each(erros)(
    '%s: o código e os campos estruturados são extraídos; nenhum texto livre passa',
    (nome) => {
      const { status, corpo } = contrato(nome);
      const extra = extrairExtraErro(corpo);
      expect(extra.codigo).toMatch(/^[A-Z][A-Z0-9_]+$/);
      const e = new ErroApi(tipoPorStatus(status), status, extra);
      expect(JSON.stringify(e.detalhes)).not.toContain('Invalid enum value'); // texto livre do validador do servidor
      const m = mensagemDeErro(e);
      expect(m.titulo.length).toBeGreaterThan(5);
      expect(m.orientacao.length).toBeGreaterThan(5);
    },
  );

  it.each([
    ['erro-decisao-versao-obsoleta', 'VERSAO_OBSOLETA', true],
    ['erro-transicao-invalida', 'TRANSICAO_INVALIDA', true],
    ['erro-lote-recusado', 'LOTE_RECUSADO', true],
    ['erro-retomada-nao-aplicavel', 'RETOMADA_NAO_APLICAVEL', true],
    ['erro-decisao-nao-encontrada', 'PROPOSTA_NAO_ENCONTRADA', true],
  ])('%s → mensagem específica de %s (recarrega: %s)', (nome, codigo, recarregar) => {
    const { status, corpo } = contrato(nome);
    const m = mensagemDeErro(new ErroApi(tipoPorStatus(status), status, extrairExtraErro(corpo)));
    expect(m.codigo).toBe(codigo);
    expect(m.recarregar).toBe(recarregar);
    expect(m.titulo).not.toMatch(/O servidor recusou a decisão\.$/); // não caiu na mensagem genérica
  });

  it('rejeitar sem motivo: o servidor real recusa (400) e a mensagem pede o motivo, sem recarregar', () => {
    const { status, corpo } = contrato('erro-rejeitar-sem-motivo');
    expect(status).toBe(400);
    expect(corpo.erro).toBe('MOTIVO_OBRIGATORIO');
    const m = mensagemDeErro(new ErroApi(tipoPorStatus(status), status, extrairExtraErro(corpo)));
    expect(m.codigo).toBe('MOTIVO_OBRIGATORIO');
    expect(m.titulo).toContain('motivo');
    expect(m.recarregar).toBe(false);
  });

  it('sem permissão: mensagem própria e sem recarregar', () => {
    const { status, corpo } = contrato('erro-decisao-sem-permissao');
    const m = mensagemDeErro(new ErroApi(tipoPorStatus(status), status, extrairExtraErro(corpo)));
    expect(m.titulo).toContain('não tem permissão');
    expect(m.recarregar).toBe(false);
  });

  it('recusas reais do lote têm descrição em português (nenhuma aparece como código cru)', () => {
    const recusas = (contrato('erro-lote-recusado').corpo as { recusas: { motivo: string }[] })
      .recusas;
    expect(recusas.length).toBeGreaterThan(0);
    for (const r of recusas) expect(descreverRecusa(r.motivo)).not.toBe(r.motivo);
  });

  it('versão obsoleta real traz a versão atual e o estado (campos estruturados)', () => {
    const extra = extrairExtraErro(contrato('erro-decisao-versao-obsoleta').corpo);
    expect(extra.detalhes).toMatchObject({ versao_atual: 1, estado_decisao: 'pendente' });
  });
});

describe('contrato com o código-fonte do servidor (lido como texto)', () => {
  it('as ações oferecidas por estado coincidem com as transições da migração 0004 e com DESTINO_ACAO', () => {
    const sql = lerTexto('apps/api/migrations/0004_central_aprovacoes.sql');
    const bloco =
      /INSERT INTO _transicoes_decisao \(de, para\) VALUES([\s\S]*?);/.exec(sql)?.[1] ?? '';
    const transicoes = [...bloco.matchAll(/\('(\w+)',\s*'(\w+)'\)/g)].map(
      (m) => [m[1], m[2]] as const,
    );
    expect(transicoes.length).toBeGreaterThan(10);

    const dominio = lerTexto('packages/domain/src/aprovacao.ts');
    const destinos = Object.fromEntries(
      [
        ...(/DESTINO_ACAO[^=]*=\s*{([\s\S]*?)};/.exec(dominio)?.[1] ?? '').matchAll(
          /(\w+):\s*'(\w+)'/g,
        ),
      ].map((m) => [m[1], m[2]]),
    ) as Record<string, string>;
    expect(Object.keys(destinos).sort()).toEqual([
      'adiar',
      'aprovar',
      'manter_preco',
      'rejeitar',
      'retomar',
      'revisar',
    ]);

    for (const estado of ESTADOS_DECISAO) {
      // Ações que o servidor PERMITE a partir deste estado = destino alcançável pela tabela.
      const permitidas = Object.entries(destinos)
        .filter(
          ([acao, destino]) =>
            acao !== 'manter_preco' &&
            transicoes.some(([de, para]) => de === estado && para === destino),
        )
        .map(([acao]) => acao)
        .sort();
      const oferecidas = [...ACOES_POR_ESTADO[estado]].sort();
      // A tela oferece só ações que o servidor permite; "aprovar" aparece com o mesmo destino.
      for (const a of oferecidas) expect(permitidas, `${estado} → ${a}`).toContain(a);
      // …e não esconde nenhuma ação humana permitida (invalidar/expirar não são decisões humanas).
      expect(oferecidas, estado).toEqual(permitidas);
    }
  });

  it('as ações de decisão da tela são exatamente as aceitas pelo corpo do servidor (sem "corrigir"/"invalidar")', () => {
    const rotas = lerTexto('apps/api/src/http/rotas-02a.ts');
    const enumAcoes = /acao:\s*z\.enum\(\[([^\]]+)\]\)/.exec(rotas)?.[1] ?? '';
    const aceitas = [...enumAcoes.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
    const usadas = new Set<AcaoDecisao>(Object.values(ACOES_POR_ESTADO).flat());
    usadas.add('manter_preco');
    expect(aceitas).toEqual([...usadas].sort());
  });

  it('as rotas de escrita permitidas existem no servidor e exigem aprovacoes:decidir', () => {
    const rotas = lerTexto('apps/api/src/http/rotas-02a.ts');
    for (const trecho of [
      '/api/aprovacoes/propostas/:id/decisao',
      '/api/aprovacoes/lote',
      '/api/aprovacoes/propostas/:id/execucao/retomar',
    ]) {
      const i = rotas.indexOf(trecho);
      expect(i, trecho).toBeGreaterThan(0);
      expect(rotas.slice(i, i + 160)).toContain("permissao('aprovacoes:decidir')");
    }
  });

  it('todo tipo de ação de guardião do servidor tem nome legível na tela', () => {
    const pasta = join(RAIZ, 'apps/api/src/guardioes');
    const tipos = new Set<string>();
    for (const f of readdirSync(pasta).filter((x) => x.endsWith('.ts')))
      for (const m of readFileSync(join(pasta, f), 'utf8').matchAll(/actionType:\s*'([a-z_.]+)'/g))
        tipos.add(m[1] as string);
    expect(tipos.size).toBeGreaterThan(20);
    const semNome = [...tipos].filter((t) => nomeDaAcao(t) === t);
    expect(semNome).toEqual([]);
  });

  it('todo guardião do servidor tem nome na tela', () => {
    const ids = [
      'precificacao',
      'financeiro',
      'producao',
      'atendimento',
      'conteudo',
      'vendas',
      'planner',
    ];
    for (const id of ids) expect(NOME_GUARDIAO[id]).toBeTruthy();
  });

  it('todos os estados de decisão e de execução têm rótulo e tom', () => {
    for (const e of ESTADOS_DECISAO) {
      expect(ROTULO_DECISAO[e]).toBeTruthy();
      expect(TOM_DECISAO[e]).toBeTruthy();
    }
    for (const e of ['nao_iniciada', 'executando', 'concluida', 'parcial', 'falhou'] as const) {
      expect(ROTULO_EXECUCAO[e]).toBeTruthy();
      expect(TOM_EXECUCAO[e]).toBeTruthy();
    }
  });

  it('os estados da interface coincidem com os CHECK da migração', () => {
    const sql = lerTexto('apps/api/migrations/0004_central_aprovacoes.sql');
    const dec = /estado_decisao TEXT[\s\S]*?IN\s*\(([^)]*)\)/.exec(sql)?.[1] ?? '';
    expect([...dec.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort()).toEqual(
      [...ESTADOS_DECISAO].sort(),
    );
  });
});
