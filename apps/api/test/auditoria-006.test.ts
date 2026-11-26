/**
 * Regressões da Auditoria 006 (D1 LOCAL, dados FICTÍCIOS):
 * 1) revalidação de identidade equivalente à inicial (nome, composição, origem), também atômica;
 * 2) consistência das fichas entre leitura, cálculo e gravação;
 * 3) execução: conjunto inseparável, guardas de falha/invalidação, auditoria só com alteração
 *    efetiva, fechamento, concorrência e retomada;
 * + isolamento por empresa em consultas, referências, eventos, tarefas e auditoria.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  receitaFicticia,
  type GrupoResposta,
  type Mundo,
} from './apoio-02a';
import { executarLote } from '../src/db/lote';
import { instrucoesEfeito } from '../src/central/efeitos';
import { carregarEfeitos, carregarProposta } from '../src/central/consultas';
import { calcularFicha, versaoCalculavelDoBanco } from '../src/fichas/calculo';
import { guardasConsistenciaFicha } from '../src/fichas/consistencia';
import { MemoriaEmpresa } from '../src/memoria/memoria';
import { persistirGrupo } from '../src/central/grupos';
import { aprovarConjunto } from '../src/central/decisoes';
import { enfileirar, processarPendentes } from '../src/engine/tarefas';
import { criarManipuladores } from '../src/engine/manipuladores';
import { validarConfiguracao } from '../src/config';
import type { PropostaRascunho } from '../src/central/tipos';
import type { PrincipalUsuario } from '../src/auth/rbac';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const DONA: PrincipalUsuario = {
  tipo: 'usuario',
  id: 'usr-dona',
  perfil: 'proprietaria',
  empresaId: 'emp-a',
};
const prop = (g: GrupoResposta, action: string) =>
  g.propostas.find((p) => p.action_type === action)!;
const estado = async (id: string) => (await carregarProposta(m.db, 'emp-a', id))!;
const lote = (g: GrupoResposta) =>
  m.json('POST', '/api/aprovacoes/lote', 'dona', {
    propostas: g.propostas
      .filter((p) => p.individual === 0)
      .map((p) => ({ id: p.id, versao: p.versao })),
  });

/** Receita sobre insumos JÁ cadastrados (para comparar composição sem insumos novos). */
async function base() {
  const g = await enviarEProcessar(m, receitaFicticia({ produto: undefined }));
  await aprovarGrupo(m, g);
  return (await m.db.prepare(`SELECT id FROM receitas`).first<{ id: string }>())!.id;
}
const variante = (nome: string, preparo: string) =>
  receitaFicticia({
    nome,
    produto: undefined,
    preparo,
    itens: [
      { nome: 'Mistura fictícia', quantidade: '2', unidade: 'kg' },
      { nome: 'Pote fictício', quantidade: '10', unidade: 'un', tipo: 'embalagem' },
    ],
  });

describe('1) revalidação de identidade equivalente à identificação inicial', () => {
  it('composição igual aprovada em concorrência: só uma é criada, a outra é invalidada (sem mesclar)', async () => {
    await base();
    const a = await enviarEProcessar(m, variante('Torta fictícia A', 'Assar.'));
    const b = await enviarEProcessar(m, variante('Torta fictícia B', 'Gelar.'));
    expect(prop(a, 'receita.criar').bloqueios).toEqual([]); // sem candidatos na proposta
    expect(prop(b, 'receita.criar').bloqueios).toEqual([]);
    expect((await lote(a)).status).toBe(200);
    expect((await lote(b)).status).toBe(200);
    await m.cron(3);
    expect(await m.contar('receitas')).toBe(2); // base + uma das variantes
    const finais = [
      await estado(prop(a, 'receita.criar').id),
      await estado(prop(b, 'receita.criar').id),
    ];
    expect(finais.map((p) => p.estado_decisao).sort()).toEqual(['aprovada', 'invalidada']);
    const inv = finais.find((p) => p.estado_decisao === 'invalidada')!;
    expect(inv.motivo_estado).toMatch(/NOVOS_CANDIDATOS/);
    expect(inv.motivo_estado).toContain('itens_iguais');
  });

  it('candidato por nome surgido após a proposta também invalida antes de executar', async () => {
    const a = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        itens: [
          { nome: 'Farinha fictícia', quantidade: '1', unidade: 'kg', novo_confirmado: true },
        ],
      }),
    );
    const b = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        itens: [{ nome: 'Fubá fictício', quantidade: '1', unidade: 'kg', novo_confirmado: true }],
      }),
    );
    await lote(a);
    await lote(b);
    await m.cron(3);
    expect(await m.contar('receitas')).toBe(1);
  });

  it('guarda ATÔMICA no lote recusa novo candidato por nome, composição ou origem', async () => {
    await base();
    const g = await enviarEProcessar(m, variante('Torta fictícia C', 'Assar.'));
    const p = (await carregarProposta(m.db, 'emp-a', prop(g, 'receita.criar').id))!;
    const efeitos = await carregarEfeitos(m.db, 'emp-a', [p.id]);
    const criar = efeitos.find((e) => e.tipo === 'receita.criar')!;
    const dados = JSON.parse(criar.dados) as { assinatura?: string };
    const versao = JSON.parse(efeitos.find((e) => e.tipo === 'receita_versao.criar')!.dados) as {
      assinatura: string;
    };
    expect(versao.assinatura).toBeTruthy();
    expect(dados.assinatura ?? versao.assinatura).toBeTruthy();
    // Simula a corrida: outra receita com a MESMA composição é gravada após a revalidação de leitura.
    const outra = await m.db.prepare(`SELECT id FROM receitas`).first<{ id: string }>();
    await m.db
      .prepare(`UPDATE receitas SET nome_normalizado = nome_normalizado WHERE id = ?`)
      .bind(outra!.id)
      .run();
    await m.db
      .prepare(
        `INSERT INTO receitas (id, empresa_id, nome, nome_normalizado, versao_vigente_id, versao, proposta_id, criado_em) VALUES ('rx', 'emp-a', 'Outra', 'outra', NULL, 1, 'p', 0)`,
      )
      .run();
    await m.db
      .prepare(
        `INSERT INTO receita_versoes (id, empresa_id, receita_id, numero, preparo_qualidade, rendimento_unidades, rendimento_qualidade, tempo_qualidade,
           perda_qualidade, energia_qualidade, qtd_itens, status, proposta_id, criada_em, assinatura)
         VALUES ('vx', 'emp-a', 'rx', 1, 'a_confirmar', 10, 'confirmado', 'a_confirmar', 'a_confirmar', 'a_confirmar', 1, 'vigente', 'p', 0, ?)`,
      )
      .bind(versao.assinatura)
      .run();
    await m.db.prepare(`UPDATE receitas SET versao_vigente_id = 'vx' WHERE id = 'rx'`).run();
    const r = await executarLote(
      m.db,
      instrucoesEfeito(
        { db: m.db, proposta: p, componente: [p.id], correlacaoId: 'c', agora: 0 },
        criar,
      ),
    );
    expect(r).toMatchObject({ ok: false, motivo: 'GUARDA_FALHOU' });
    expect(await m.contar('receitas', `id = ?`, JSON.parse(criar.dados).id)).toBe(0);
  });

  it('confirmação "nova" vale para os candidatos conhecidos; um candidato NOVO exige reconfirmação', async () => {
    await base();
    const g = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        nome: 'Bolo de pote fictício',
        preparo: 'Outro preparo.',
        identidade: { tipo: 'nova' },
      }),
    );
    expect(prop(g, 'receita.criar').bloqueios).toEqual([]);
    // Antes da aprovação, surge outra receita com o mesmo nome (candidato novo).
    const outro = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        nome: 'Bolo de pote fictício',
        preparo: 'Terceiro.',
        identidade: { tipo: 'nova' },
        itens: [{ nome: 'Mistura fictícia', quantidade: '3', unidade: 'kg' }],
        embalagem_dispensada: true,
      }),
    );
    await lote(outro);
    await m.cron(2);
    const r = await lote(g);
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.corpo)).toContain('NOVOS_CANDIDATOS');
  });
});

describe('2) consistência das fichas entre leitura, cálculo e gravação', () => {
  it('ficha calculada com preço antigo não é gravada depois que um preço novo foi registrado', async () => {
    await base();
    const v = (await m.db
      .prepare(`SELECT id FROM receita_versoes WHERE status = 'vigente'`)
      .first<{ id: string }>())!.id;
    const memoria = new MemoriaEmpresa(m.db, 'emp-a').paraGuardiao('precificacao');
    const ficha = await calcularFicha(
      memoria,
      versaoCalculavelDoBanco((await memoria.versao(v))!, await memoria.itensDaVersao(v)),
    );
    const insumo = (await m.db
      .prepare(`SELECT id FROM insumos WHERE tipo = 'ingrediente'`)
      .first<{ id: string }>())!.id;
    await m.db
      .prepare(
        `INSERT INTO precos_insumo (id, empresa_id, insumo_id, preco_centavos, conteudo_milesimos, dimensao, data_referencia, qualidade, registrado_em)
         VALUES ('novo-preco', 'emp-a', ?, 4000, 1000000, 'massa', '2026-11-25', 'confirmado', 1)`,
      )
      .bind(insumo)
      .run();
    const r = await executarLote(m.db, guardasConsistenciaFicha(m.db, 'emp-a', v, ficha));
    expect(r).toMatchObject({ ok: false, motivo: 'GUARDA_FALHOU' });
  });

  it('parâmetros alterados ou versão substituída também invalidam a gravação', async () => {
    const receitaId = await base();
    const v = (await m.db
      .prepare(`SELECT id FROM receita_versoes WHERE status = 'vigente'`)
      .first<{ id: string }>())!.id;
    const memoria = new MemoriaEmpresa(m.db, 'emp-a').paraGuardiao('precificacao');
    const ficha = await calcularFicha(
      memoria,
      versaoCalculavelDoBanco((await memoria.versao(v))!, await memoria.itensDaVersao(v)),
    );
    expect((await executarLote(m.db, guardasConsistenciaFicha(m.db, 'emp-a', v, ficha))).ok).toBe(
      true,
    );
    const gp = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    await aprovarGrupo(m, gp);
    expect((await executarLote(m.db, guardasConsistenciaFicha(m.db, 'emp-a', v, ficha))).ok).toBe(
      false,
    );
    const fichaNova = await calcularFicha(
      memoria,
      versaoCalculavelDoBanco((await memoria.versao(v))!, await memoria.itensDaVersao(v)),
    );
    const gr = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        rendimento_unidades: 20,
        identidade: { tipo: 'revisar', receita_id: receitaId },
      }),
    );
    await aprovarGrupo(m, gr);
    expect(
      (await executarLote(m.db, guardasConsistenciaFicha(m.db, 'emp-a', v, fichaNova))).ok,
    ).toBe(false); // v substituída
  });

  it('na execução, a ficha da proposta é recalculada com os custos atuais (não vira referência com dados antigos)', async () => {
    const receitaId = await base();
    const gr = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        rendimento_unidades: 20,
        identidade: { tipo: 'revisar', receita_id: receitaId },
      }),
    );
    // Entre a proposta e a execução, entra um custo novo.
    const gc = await enviarEProcessar(m, {
      tipo: 'preco_insumo',
      insumo: 'Mistura fictícia',
      preco_centavos: 4000,
      conteudo: '1',
      unidade: 'kg',
      data_referencia: '2026-11-20',
    });
    await aprovarGrupo(m, gc);
    await aprovarGrupo(m, gr);
    const v2 = (await m.db
      .prepare(`SELECT id FROM receita_versoes WHERE numero = 2`)
      .first<{ id: string }>())!.id;
    const fichas = await m.db
      .prepare(
        `SELECT origem, precos_usados, premissas FROM fichas_tecnicas WHERE receita_versao_id = ? ORDER BY calculada_em, rowid`,
      )
      .bind(v2)
      .all<{ origem: string; precos_usados: string; premissas: string }>();
    expect(fichas.results[0]!.origem).toBe('aprovacao');
    expect(JSON.parse(fichas.results[0]!.precos_usados)).toHaveLength(1); // usou o preço novo
    expect(fichas.results[0]!.premissas).toContain('recalculada no momento da execução');
    expect(
      await m.contar(
        'auditoria',
        `acao = 'ficha.registrada' AND depois LIKE '%"recalculada_na_execucao":true%'`,
      ),
    ).toBeGreaterThan(0);
  });
});

describe('3) execução da Central: guardas, auditoria efetiva, concorrência e retomada', () => {
  it('membro do conjunto invalidado após a aprovação: o restante NÃO executa sozinho', async () => {
    const g = await enviarEProcessar(m, receitaFicticia());
    expect((await lote(g)).status).toBe(200);
    const ficha = prop(g, 'ficha_tecnica.salvar');
    await m.db
      .prepare(
        `UPDATE propostas SET estado_decisao = 'invalidada', versao = versao + 1 WHERE id = ?`,
      )
      .bind(ficha.id)
      .run();
    await m.cron(2);
    expect(await m.contar('receitas')).toBe(0);
    expect(await m.contar('insumos')).toBe(0);
    for (const p of g.propostas.filter((x) => x.individual === 0 && x.id !== ficha.id)) {
      const e = await estado(p.id);
      expect(e.estado_decisao).toBe('invalidada');
      expect(e.motivo_estado).toContain('CONJUNTO_INSEPARAVEL_INCOMPLETO');
    }
  });

  it('tarefas duplicadas executadas em paralelo: efeitos e auditoria de conclusão uma única vez', async () => {
    const g = await enviarEProcessar(m, receitaFicticia());
    await lote(g);
    const t = (await m.db
      .prepare(`SELECT payload FROM tarefas WHERE tipo = 'aprovacao.executar'`)
      .first<{ payload: string }>())!;
    await enfileirar(
      m.db,
      {
        id: 'duplicada',
        tipo: 'aprovacao.executar',
        payload: JSON.parse(t.payload),
        empresaId: 'emp-a',
      },
      m.relogio.agora,
    );
    const cfg = validarConfiguracao(m.env);
    if (!cfg.ok) throw new Error();
    m.relogio.agora += 1000;
    await Promise.all(
      ['x', 'y', 'z'].map((d) =>
        processarPendentes({
          db: m.db,
          dono: d,
          agora: () => m.relogio.agora,
          manipuladores: criarManipuladores(m.db, cfg.config),
          limiteTarefas: 10,
        }),
      ),
    );
    await m.cron(3);
    expect(await m.contar('receitas')).toBe(1);
    expect(await m.contar('receita_itens')).toBe(2);
    expect(await m.contar('fichas_tecnicas', `origem = 'aprovacao'`)).toBe(1);
    for (const p of g.propostas.filter((x) => x.individual === 0)) {
      expect(
        await m.contar('auditoria', `acao = 'execucao.concluida' AND entidade_id = ?`, p.id),
      ).toBe(1);
      expect(
        await m.contar('auditoria', `acao = 'execucao.falhou' AND entidade_id = ?`, p.id),
      ).toBe(0);
    }
  });

  it('retomada solicitada duas vezes: conclui uma vez, sem efeito nem auditoria duplicados', async () => {
    const g = await enviarEProcessar(m, receitaFicticia());
    await m.db
      .prepare(
        `CREATE TRIGGER falha BEFORE INSERT ON receita_itens BEGIN SELECT RAISE(ABORT, 'FALHA_INJETADA'); END`,
      )
      .run();
    await lote(g);
    await m.cron(2);
    const rec = prop(g, 'receita.criar');
    expect(
      await m.contar('auditoria', `acao = 'execucao.falhou' AND entidade_id = ?`, rec.id),
    ).toBe(1);
    // Nova falha com a proposta já em "falhou": sem novo registro de auditoria (transição não efetiva).
    await m.json('POST', `/api/aprovacoes/propostas/${rec.id}/execucao/retomar`);
    await m.cron(2);
    expect(
      await m.contar('auditoria', `acao = 'execucao.falhou' AND entidade_id = ?`, rec.id),
    ).toBe(1);
    await m.db.prepare(`DROP TRIGGER falha`).run();
    await Promise.all([
      m.json('POST', `/api/aprovacoes/propostas/${rec.id}/execucao/retomar`),
      m.json('POST', `/api/aprovacoes/propostas/${rec.id}/execucao/retomar`),
    ]);
    await m.cron(3);
    expect(await m.contar('receitas')).toBe(1);
    expect(await m.contar('receita_itens')).toBe(2);
    expect(
      await m.contar('auditoria', `acao = 'execucao.concluida' AND entidade_id = ?`, rec.id),
    ).toBe(1);
  });

  it('revalidação a cada etapa: mudança entre etapas → falhou após efeitos, decisão preservada', async () => {
    const saida = (id: string) => ({
      event_id: 'c',
      agent_id: 'precificacao' as const,
      action_type: 'parametros.definir',
      object_id: id,
      source_ids: ['t'],
      expected_version: 0,
      proposed_changes: [{ campo: 'x', antes: null, depois: 1 }],
      calculations: {},
      missing_fields: [],
      assumptions: [],
      confidence: 1,
      blockers: [],
      approval_required: true,
      status: 'proposta' as const,
    });
    const r: PropostaRascunho = {
      chave: 'x',
      agente: 'precificacao',
      actionType: 'parametros.definir',
      nivel: 'aprovacao',
      individual: false,
      objetoTipo: 'parametros',
      objetoId: 'parametros',
      expectedVersion: 0,
      saida: saida('parametros'),
      antes: null,
      depois: null,
      bloqueios: [],
      faltantes: [],
      dependencias: [],
      ferramentas: ['propor_ficha_tecnica'],
      efeitos: [
        {
          etapa: 1,
          tipo: 'produto.criar',
          obrigatorio: true,
          dados: {
            id: 'prod-x',
            nome: 'Produto fictício X',
            nomeNormalizado: 'produto ficticio x',
            sabor: null,
            categoria: null,
          },
        },
        {
          etapa: 2,
          tipo: 'parametros.definir',
          obrigatorio: true,
          dados: {
            id: 'par-x',
            numero: 1,
            numeroVigenteEsperado: null,
            valorHoraCentavos: 1,
            taxaPercentualPb: null,
            tarifaFixaCentavos: null,
          },
        },
      ],
    };
    const g = await persistirGrupo(m.db, {
      empresaId: 'emp-a',
      correlacaoId: 'etapas-006',
      entradaId: null,
      titulo: 't',
      perguntas: [],
      rascunhos: [r],
      agora: m.relogio.agora,
    });
    const id = g.propostas.x!;
    await m.db
      .prepare(
        `CREATE TRIGGER falha2 BEFORE INSERT ON parametros_custo BEGIN SELECT RAISE(ABORT, 'FALHA_INJETADA'); END`,
      )
      .run();
    await aprovarConjunto(m.db, DONA, [{ id, versao: 1 }], {
      acao: 'aprovar',
      emLote: false,
      agora: m.relogio.agora,
    });
    await m.cron(2);
    expect((await estado(id)).estado_execucao).toBe('falhou');
    await m.db.prepare(`DROP TRIGGER falha2`).run();
    // Outro conjunto de parâmetros vira vigente antes da retomada: etapa 2 ficou obsoleta.
    const gp = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    await aprovarGrupo(m, gp);
    await m.json('POST', `/api/aprovacoes/propostas/${id}/execucao/retomar`);
    await m.cron(2);
    const e = await estado(id);
    expect(e).toMatchObject({ estado_decisao: 'aprovada', estado_execucao: 'falhou' });
    expect(e.motivo_estado).toMatch(/^REVALIDACAO_FALHOU_APOS_EFEITOS/);
    expect(await m.contar('produtos', `id = 'prod-x'`)).toBe(1); // etapa 1 preservada, não repetida
    expect(await m.contar('parametros_custo')).toBe(1);
  });

  it('invalidações em massa por nova versão são auditadas só para as linhas alteradas', async () => {
    const receitaId = await base();
    const pendente = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        rendimento_unidades: 12,
        identidade: { tipo: 'revisar', receita_id: receitaId },
      }),
    );
    const aprovada = await enviarEProcessar(
      m,
      receitaFicticia({
        produto: undefined,
        rendimento_unidades: 15,
        identidade: { tipo: 'revisar', receita_id: receitaId },
      }),
    );
    const antes = await m.contar('auditoria', `acao = 'proposta.invalidada'`);
    await aprovarGrupo(m, aprovada);
    expect(await m.contar('auditoria', `acao = 'proposta.invalidada'`)).toBe(
      antes + pendente.propostas.length,
    );
    for (const p of pendente.propostas)
      expect((await estado(p.id)).estado_decisao).toBe('invalidada');
  });
});

describe('isolamento por empresa: consultas, referências, eventos, tarefas e auditoria', () => {
  it('toda SQL de dados de negócio da Fase 02A filtra por empresa_id', () => {
    const raiz = new URL('../src/', import.meta.url).pathname;
    const pastas = ['central', 'memoria', 'fichas', 'entradas', 'guardioes', 'http/rotas-02a.ts'];
    const arquivos = pastas.flatMap((p) => {
      const c = join(raiz, p);
      return statSync(c).isDirectory()
        ? readdirSync(c)
            .filter((f) => f.endsWith('.ts'))
            .map((f) => join(c, f))
        : [c];
    });
    const tabelas =
      /\b(insumos|insumo_aliases|precos_insumo|parametros_custo|produtos|precos_produto|receitas|receita_versoes|receita_itens|fichas_tecnicas|grupos_aprovacao|propostas|proposta_dependencias|decisoes|proposta_efeitos|entradas|eventos|usuarios)\b/;
    const violacoes: string[] = [];
    for (const arq of arquivos) {
      for (const sql of readFileSync(arq, 'utf8').match(/`[^`]*`/g) ?? []) {
        if (
          /\b(SELECT|UPDATE|INSERT|DELETE)\b/.test(sql) &&
          tabelas.test(sql) &&
          !/empresa_id/.test(sql)
        )
          violacoes.push(`${arq.replace(raiz, '')}: ${sql.slice(0, 80)}`);
      }
    }
    expect(violacoes).toEqual([]);
  });

  it('tarefas, eventos e auditoria gerados pela 02A carregam a empresa correta', async () => {
    const ga = await enviarEProcessar(m, receitaFicticia());
    await aprovarGrupo(m, ga);
    const gb = await enviarEProcessar(m, receitaFicticia(), 'dona-b');
    await aprovarGrupo(m, gb, 'dona-b');
    await m.cron(2);
    expect(await m.contar('tarefas', `empresa_id IS NULL AND tipo <> 'sistema.diagnostico'`)).toBe(
      0,
    );
    expect(await m.contar('eventos', `empresa_id IS NULL`)).toBe(0);
    expect(
      await m.contar('auditoria', `empresa_id IS NULL AND acao <> 'diagnostico.executado'`),
    ).toBe(0);
    // Nenhum registro de auditoria aponta para entidade de outra empresa.
    expect(
      await m.contar(
        'auditoria a',
        `a.entidade = 'propostas' AND NOT EXISTS (SELECT 1 FROM propostas p WHERE p.id = a.entidade_id AND p.empresa_id = a.empresa_id)`,
      ),
    ).toBe(0);
    expect(
      await m.contar(
        'auditoria a',
        `a.entidade = 'receitas' AND NOT EXISTS (SELECT 1 FROM receitas r WHERE r.id = a.entidade_id AND r.empresa_id = a.empresa_id)`,
      ),
    ).toBe(0);
    // Mesmo nome nas duas empresas não gera candidato cruzado (identidade por empresa).
    expect(prop(gb, 'receita.criar').bloqueios).toEqual([]);
    expect(await m.contar('receitas', `empresa_id = 'emp-a'`)).toBe(1);
    expect(await m.contar('receitas', `empresa_id = 'emp-b'`)).toBe(1);
  });
});
