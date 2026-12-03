/**
 * Condicionante 6 (Auditoria 002): preservar integralmente os sete guardiões, suas
 * responsabilidades, ferramentas, permissões e referências documentais.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as dominio from '@encanta/domain';
import {
  FERRAMENTAS,
  ferramentaPorId,
  GUARDIOES,
  guardioesAtivados,
  IDS_GUARDIOES,
  REGRAS_DOCUMENTO,
  RESPONSAVEL_PRAZO,
  ROTEAMENTO,
  TIPOS_EVENTO,
} from './index';

const raiz = new URL('../../../', import.meta.url);
const mestre = JSON.parse(readFileSync(new URL('docs/documento_mestre.json', raiz), 'utf8')) as {
  guardioes: {
    id: string;
    nome: string;
    pagina: number;
    regras_e_etapas: { id: string; texto: string }[];
  }[];
};
const visual = JSON.parse(readFileSync(new URL('docs/VISUAL_IDENTITY.json', raiz), 'utf8')) as {
  guardians: { id: string; title: string; color: string; props: string }[];
};

describe('sete guardiões, sem oitavo agente', () => {
  it('há exatamente os 7 guardiões do Documento Mestre, na mesma ordem e com os mesmos códigos', () => {
    expect(IDS_GUARDIOES).toHaveLength(7);
    expect(Object.keys(GUARDIOES)).toEqual([...IDS_GUARDIOES]);
    expect(mestre.guardioes.map((g) => g.nome)).toEqual([...IDS_GUARDIOES]);
    for (const g of mestre.guardioes) {
      const cfg = GUARDIOES[g.nome as (typeof IDS_GUARDIOES)[number]];
      expect(cfg.codigo).toBe(g.id);
      expect(cfg.pagina).toBe(g.pagina);
    }
  });

  it('regras geradas são idênticas ao texto literal do documento_mestre.json', () => {
    const esperado = Object.fromEntries(
      mestre.guardioes.map((g) => [
        g.id,
        { nome: g.nome, pagina: g.pagina, regras: g.regras_e_etapas },
      ]),
    );
    expect(JSON.parse(JSON.stringify(REGRAS_DOCUMENTO))).toEqual(esperado);
  });

  it('cada guardião referencia TODAS as suas regras, sem omissão', () => {
    for (const g of mestre.guardioes) {
      const cfg = GUARDIOES[g.nome as (typeof IDS_GUARDIOES)[number]];
      expect(cfg.regras).toEqual(g.regras_e_etapas.map((r) => r.id));
    }
  });

  it('título, cor e artefatos seguem VISUAL_IDENTITY.json', () => {
    for (const v of visual.guardians) {
      const cfg = GUARDIOES[v.id as (typeof IDS_GUARDIOES)[number]];
      expect({ titulo: cfg.titulo, cor: cfg.cor, artefatos: cfg.artefatos }).toEqual({
        titulo: v.title,
        cor: v.color,
        artefatos: v.props,
      });
    }
  });

  it('referências a regras (G-xx-yy) apontam para regras existentes', () => {
    const existentes = new Set(
      Object.values(REGRAS_DOCUMENTO).flatMap((g) => g.regras.map((r) => r.id)),
    );
    for (const cfg of Object.values(GUARDIOES)) {
      for (const p of [...cfg.proibicoes, ...cfg.responsabilidadesAdicionais]) {
        for (const ref of p.fonte.match(/G-\d{2}-\d{2}/g) ?? [])
          expect(existentes.has(ref), `${cfg.id}: ${ref}`).toBe(true);
      }
      expect(cfg.proibicoes.length).toBeGreaterThan(0);
      expect(cfg.referencias).toContain(`p.${cfg.pagina}`);
    }
  });

  it('responsabilidades adicionais de p.17 estão distribuídas conforme aprovado', () => {
    const temas = (id: (typeof IDS_GUARDIOES)[number]) =>
      GUARDIOES[id].responsabilidadesAdicionais.map((r) => r.regra.split(/[:(]/)[0]!.trim());
    expect(temas('producao')).toEqual(
      expect.arrayContaining([
        'Qualidade e segurança alimentar',
        'Gestão de fornecedores',
        'Capacidade produtiva',
      ]),
    );
    expect(temas('precificacao')).toContain('Gestão de fornecedores');
    expect(temas('financeiro')).toEqual(
      expect.arrayContaining(['Planejamento financeiro', 'Obrigações e regularização']),
    );
    expect(temas('atendimento')).toContain('Fidelização');
    expect(temas('vendas')).toContain('Fidelização');
    expect(temas('planner')).toEqual(
      expect.arrayContaining(['Capacidade produtiva', 'Obrigações e regularização']),
    );
  });
});

describe('ferramentas e permissões', () => {
  it('ids de ferramenta são únicos e nenhuma ferramenta grava diretamente', () => {
    const ids = FERRAMENTAS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of FERRAMENTAS)
      expect(['leitura', 'calculo', 'proposta', 'redacao']).toContain(f.tipo);
  });

  it('ferramentas de cálculo implementadas existem como funções em @encanta/domain', () => {
    const exportados = dominio as unknown as Record<string, unknown>;
    for (const f of FERRAMENTAS) {
      if (f.tipo === 'calculo') expect(typeof exportados[f.implementacao!], f.id).toBe('function');
      else expect(f.implementacao).toBeNull();
    }
  });

  it('cada guardião usa apenas ferramentas do catálogo, sem repetição', () => {
    for (const cfg of Object.values(GUARDIOES)) {
      expect(new Set(cfg.ferramentas).size).toBe(cfg.ferramentas.length);
      for (const id of cfg.ferramentas)
        expect(ferramentaPorId(id), `${cfg.id}: ${id}`).toBeDefined();
    }
    expect(ferramentaPorId('inexistente')).toBeUndefined();
  });

  it('acesso mínimo por função: só Precificação e Vendas calculam preço; só o Planner consolida aprovações', () => {
    const com = (t: string) =>
      Object.values(GUARDIOES)
        .filter((g) => (g.ferramentas as readonly string[]).includes(t))
        .map((g) => g.id);
    expect(com('avaliar_preco').sort()).toEqual(['precificacao', 'vendas']);
    expect(com('consolidar_grupo_aprovacao')).toEqual(['planner']);
    expect(com('propor_lancamento_financeiro')).toEqual(['financeiro']);
    expect(com('propor_lote_producao')).toEqual(['producao']);
    expect(GUARDIOES.vendas.acoesPropostas).not.toContain('preco.alterar');
    expect(GUARDIOES.atendimento.leitura).not.toContain('financeiro');
    expect(GUARDIOES.conteudo.leitura).not.toContain('financeiro');
  });

  it('toda ferramenta do catálogo é usada por ao menos um guardião', () => {
    const usadas = new Set(
      Object.values(GUARDIOES).flatMap((g) => g.ferramentas as readonly string[]),
    );
    for (const f of FERRAMENTAS) expect(usadas.has(f.id), f.id).toBe(true);
  });
});

describe('eventos (p.28)', () => {
  it('todo consumidor de um evento o assina, e toda assinatura tem origem no roteamento', () => {
    for (const tipo of TIPOS_EVENTO) {
      for (const g of [...ROTEAMENTO[tipo].consumidores, ...ROTEAMENTO[tipo].quandoPertinente]) {
        expect(GUARDIOES[g].eventosAssinados, `${g} ← ${tipo}`).toContain(tipo);
      }
    }
    const responsaveisPrazo = new Set<string>([
      RESPONSAVEL_PRAZO.validade_alimentar,
      RESPONSAVEL_PRAZO.vencimento_financeiro,
      ...Object.values(RESPONSAVEL_PRAZO.compromisso),
    ]);
    for (const cfg of Object.values(GUARDIOES)) {
      for (const tipo of cfg.eventosAssinados) {
        const r = ROTEAMENTO[tipo];
        const legitimo =
          cfg.id === 'planner' ||
          (r.consumidores as readonly string[]).includes(cfg.id) ||
          (r.quandoPertinente as readonly string[]).includes(cfg.id) ||
          (tipo.startsWith('prazo.') && responsaveisPrazo.has(cfg.id));
        expect(legitimo, `${cfg.id} → ${tipo}`).toBe(true);
      }
    }
  });

  it('apenas guardiões necessários são ativados, sempre com o Planner', () => {
    expect(guardioesAtivados('venda.confirmada')).toEqual([
      'atendimento',
      'financeiro',
      'producao',
      'planner',
    ]);
    expect(guardioesAtivados('receita.aprovada', ['conteudo', 'atendimento'])).toEqual([
      'producao',
      'precificacao',
      'conteudo',
      'planner',
    ]);
    expect(guardioesAtivados('correcao.confirmada')).toEqual(['planner']);
  });
});

/** Escopos de leitura da main antes da 02B (Fase 02A, PR #2) — inalterados. */
const LEITURAS_ANTES_02B = {
  precificacao: [
    'receitas',
    'custos',
    'cardapio',
    'compras',
    'fornecedores',
    'vendas',
    'propostas',
  ],
  financeiro: ['financeiro', 'compras', 'vendas', 'pedidos', 'prazos', 'propostas'],
  producao: [
    'receitas',
    'estoque',
    'lotes',
    'producao',
    'compras',
    'fornecedores',
    'pedidos',
    'prazos',
    'propostas',
  ],
  atendimento: [
    'cardapio',
    'estoque',
    'lotes',
    'pedidos',
    'vendas',
    'clientes',
    'prazos',
    'marca',
    'propostas',
  ],
  conteudo: ['cardapio', 'marca', 'campanhas', 'conteudo', 'estoque', 'propostas'],
  vendas: ['cardapio', 'custos', 'estoque', 'lotes', 'vendas', 'metas', 'campanhas', 'propostas'],
  planner: [
    'propostas',
    'eventos',
    'prazos',
    'combinados',
    'metas',
    'receitas',
    'financeiro',
    'estoque',
    'lotes',
    'vendas',
    'pedidos',
  ],
};

describe('Auditoria 008: exceção explícita e única ao catálogo (Fase 02B)', () => {
  it('allowlist EXATA de ferramentas de proposta por guardião', () => {
    const propostas = (id: (typeof IDS_GUARDIOES)[number]) =>
      [...GUARDIOES[id].ferramentas].filter((f) => ferramentaPorId(f)?.tipo === 'proposta').sort();
    expect(Object.fromEntries(IDS_GUARDIOES.map((id) => [id, propostas(id)]))).toEqual({
      precificacao: ['propor_ficha_tecnica', 'propor_fornecedor'],
      financeiro: ['propor_compra', 'propor_lancamento_financeiro', 'propor_prazo'],
      producao: [
        'propor_fornecedor',
        'propor_lote_producao',
        'propor_movimento_estoque',
        'propor_plano_producao',
        'propor_prazo',
        'propor_receita_versao',
      ],
      atendimento: ['propor_cliente', 'propor_pedido_venda', 'propor_prazo'],
      conteudo: ['propor_conteudo'],
      vendas: ['propor_campanha'],
      planner: ['consolidar_grupo_aprovacao', 'propor_prazo'],
    });
  });

  it('catálogo: apenas propor_compra e propor_fornecedor adicionadas (39 → 41 → 42, propor_cliente só no Mensageiro), ambas de proposta, sem escrita', () => {
    expect(FERRAMENTAS).toHaveLength(42);
    for (const id of ['propor_compra', 'propor_fornecedor'])
      expect(ferramentaPorId(id)?.tipo).toBe('proposta');
    const comCompra = IDS_GUARDIOES.filter((g) =>
      GUARDIOES[g].ferramentas.includes('propor_compra' as never),
    );
    const comFornecedor = IDS_GUARDIOES.filter((g) =>
      GUARDIOES[g].ferramentas.includes('propor_fornecedor' as never),
    );
    expect(comCompra).toEqual(['financeiro']);
    expect([...comFornecedor].sort()).toEqual(['precificacao', 'producao']);
  });

  it('nenhum escopo de leitura novo nem regra alterada pela 02B', () => {
    expect(Object.fromEntries(IDS_GUARDIOES.map((id) => [id, [...GUARDIOES[id].leitura]]))).toEqual(
      LEITURAS_ANTES_02B,
    );
    expect(Object.values(REGRAS_DOCUMENTO).flatMap((g) => g.regras)).toHaveLength(81);
  });
});
