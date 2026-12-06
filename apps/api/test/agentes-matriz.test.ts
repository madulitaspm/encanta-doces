import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GUARDIOES, IDS_GUARDIOES, type IdGuardiao } from '@encanta/guardians';
import { PERMISSOES_POR_PERFIL, type Perfil } from '../src/auth/rbac';
import {
  ferramentasDisponiveis,
  guardioesConsultaveis,
  projetarFechamento,
  TODAS_AS_FERRAMENTAS,
} from '../src/agentes/ferramentas';
import { personaDe } from '../src/agentes/persona';
import { salasDoPerfil } from '../src/conversas/servico';

/**
 * Matriz de ferramentas × guardião × perfil (regressão de C1: guardião ∩ perfil) e inventário dos
 * sete guardiões. Com GERAR_MATRIZ=<arquivo.md> grava a matriz para a documentação/relatório.
 */
const PERFIS: Perfil[] = ['proprietaria', 'producao', 'atendimento', 'marketing'];
const nomes = (g: IdGuardiao, p: Perfil) => ferramentasDisponiveis(g, p).map((f) => f.nome);

describe('matriz de ferramentas dos agentes', () => {
  it('as 39 ferramentas existem, sem repetição', () => {
    expect(TODAS_AS_FERRAMENTAS.map((f) => f.nome)).toHaveLength(39);
    expect(new Set(TODAS_AS_FERRAMENTAS.map((f) => f.nome)).size).toBe(39);
  });

  it('Produção (perfil) no guardião de Produção: só escopos do núcleo D2; nada de financeiro, custos, pedidos de valor, clientes', () => {
    const n = nomes('producao', 'producao');
    for (const ok of [
      'listar_receitas',
      'ver_receita',
      'listar_insumos',
      'ver_estoque',
      'listar_lotes',
      'listar_compras',
      'listar_fornecedores',
      'listar_producoes',
      'listar_pedidos',
      'ver_pedido',
      'lembrar',
      'propor_entrada',
    ])
      expect(n, ok).toContain(ok);
    for (const no of [
      'ver_contas',
      'ver_titulos',
      'ver_movimentos_financeiros',
      'ver_indicadores',
      'ver_fechamentos',
      'listar_clientes',
      'listar_atendimentos',
      'ver_historico_cliente',
      'ver_canais',
      'ver_respostas_rapidas',
      'calcular_ficha_tecnica',
      'simular_promocao',
      'consultar_guardiao',
    ])
      expect(n, no).not.toContain(no);
  });

  it('perfis sem acesso ao Conselho (Atendimento, Marketing) não têm ferramenta alguma em guardião nenhum', () => {
    for (const p of ['atendimento', 'marketing'] as Perfil[])
      for (const g of IDS_GUARDIOES) expect(nomes(g, p), `${p}/${g}`).toEqual([]);
  });

  it('Produção só tem ferramentas no guardião da sua sala; nos demais, nenhuma', () => {
    for (const g of IDS_GUARDIOES.filter((x) => x !== 'producao'))
      expect(nomes(g, 'producao'), g).toEqual([]);
  });

  it('um guardião nunca recebe ferramenta cujo escopo não está na sua lista de leitura', () => {
    for (const g of IDS_GUARDIOES)
      for (const p of PERFIS)
        for (const f of ferramentasDisponiveis(g, p))
          if (f.escopos !== null)
            expect(
              f.escopos.some((e) => GUARDIOES[g].leitura.includes(e)),
              `${g}/${p}/${f.nome}`,
            ).toBe(true);
  });

  it('consulta entre guardiões só para salas a que o perfil tem acesso (D1)', () => {
    expect(guardioesConsultaveis('producao', 'producao')).toEqual([]);
    expect(guardioesConsultaveis('proprietaria', 'planner').sort()).toEqual(
      IDS_GUARDIOES.filter((g) => g !== 'planner').sort(),
    );
    expect(salasDoPerfil('atendimento')).toEqual([]);
  });

  it('personas: cada guardião tem nome, área, tom próprio e regras literais do Documento Mestre', () => {
    const tons = new Set<string>();
    for (const g of IDS_GUARDIOES) {
      const p = personaDe(g);
      expect(p.nome).toBe(GUARDIOES[g].titulo);
      expect(p.regras.length).toBeGreaterThan(3);
      tons.add(p.tom);
    }
    expect(tons.size).toBe(7);
  });

  it.skipIf(!process.env['GERAR_MATRIZ'])('grava a matriz em markdown', () => {
    const L: string[] = [
      '# Matriz de ferramentas × guardião × perfil (gerada do código)',
      '',
      'Legenda: ✔ disponível ao guardião PARA aquele perfil (guardião ∩ perfil). O servidor ainda confere RBAC e projeção em cada chamada.',
      '',
    ];
    for (const p of PERFIS) {
      L.push(
        `## Perfil: ${p}`,
        '',
        `Permissões: ${PERMISSOES_POR_PERFIL[p].join(', ')}`,
        '',
        `| Ferramenta | Tipo | ${IDS_GUARDIOES.join(' | ')} |`,
        `|---|---|${IDS_GUARDIOES.map(() => '---').join('|')}|`,
      );
      for (const f of TODAS_AS_FERRAMENTAS)
        L.push(
          `| \`${f.nome}\` | ${f.tipo} | ${IDS_GUARDIOES.map((g) => (nomes(g, p).includes(f.nome) ? '✔' : '·')).join(' | ')} |`,
        );
      L.push('');
    }
    L.push(
      '## Inventário dos sete guardiões',
      '',
      '| Guardião | Nome | Área | Escopos de leitura | Tipos de entrada que pode propor | Tom (persona) |',
      '|---|---|---|---|---|---|',
    );
    for (const g of IDS_GUARDIOES) {
      const pe = personaDe(g);
      L.push(
        `| ${g} | ${pe.nome} | ${pe.area} | ${GUARDIOES[g].leitura.join(', ')} | ${g === 'planner' ? 'todos' : g === 'vendas' || g === 'conteudo' ? '(nenhum nesta versão)' : '(ver salas.ts)'} | ${pe.tom} |`,
      );
    }
    writeFileSync(process.env['GERAR_MATRIZ']!, L.join('\n') + '\n');
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('D08 e D13: leitura de clientes e de fechamentos', () => {
  it('listar_clientes e listar_atendimentos: só o Mensageiro (escopo clientes) e só quem pode ler clientes', () => {
    for (const g of IDS_GUARDIOES)
      for (const p of PERFIS) {
        const tem = nomes(g, p).includes('listar_clientes');
        expect(tem, `${g}/${p}`).toBe(g === 'atendimento' && p === 'proprietaria');
      }
  });

  it('ver_fechamentos: só a proprietária; Produção e perfis sem acesso nunca recebem', () => {
    for (const g of IDS_GUARDIOES)
      for (const p of PERFIS.filter((x) => x !== 'proprietaria'))
        expect(nomes(g, p)).not.toContain('ver_fechamentos');
    expect(nomes('financeiro', 'proprietaria')).toContain('ver_fechamentos');
    expect(nomes('producao', 'proprietaria')).toContain('ver_fechamentos');
    for (const g of ['precificacao', 'atendimento', 'conteudo'] as IdGuardiao[])
      expect(nomes(g, 'proprietaria')).not.toContain('ver_fechamentos');
  });

  it('projeção por guardião: cada um vê só as seções da sua especialidade', () => {
    const f = {
      inicio: '2026-11-01',
      fim: '2026-11-30',
      periodicidade: 'mensal',
      numero: 1,
      completo: 0,
      pendencias: ['OCORRENCIA_ENTREGA_PENDENTE:1', 'MOVIMENTO_NAO_CONCILIADO:2'],
      snapshot: {
        faturamento: { liquido_centavos: 1 },
        caixa: { variacao_centavos: 2 },
        contas_a_pagar: { aberto_centavos: 3 },
        previsao: { pedidos_a_entregar: 4 },
      },
    };
    const op = {
      producao: { realizadas: 3 },
      estoque: { perdas: 1 },
      compras: { quantidade: 2 },
      pendencias: ['PRODUCAO_SEM_PERDAS_INFORMADAS:1', 'ESTOQUE_VALIDADE_A_CONFIRMAR:1'],
    };
    const leitura = (g: IdGuardiao) => GUARDIOES[g].leitura as readonly string[];
    const fin = projetarFechamento(leitura('financeiro'), f, op) as any;
    expect(fin.aprovado.caixa).toBeDefined();
    expect(fin.aprovado.pendencias).toHaveLength(2);
    expect(fin.complemento_operacional.producao).toBeUndefined();
    expect(fin.complemento_operacional.compras).toBeDefined();
    const ven = projetarFechamento(leitura('vendas'), f, op) as any;
    expect(ven.aprovado.faturamento).toBeDefined();
    expect(ven.aprovado.caixa).toBeUndefined();
    expect(ven.aprovado.contas_a_pagar).toBeUndefined();
    expect(ven.aprovado.pendencias).toEqual(['OCORRENCIA_ENTREGA_PENDENTE:1']);
    const pro = projetarFechamento(leitura('producao'), f, op) as any;
    expect(pro.aprovado.faturamento).toBeUndefined();
    expect(pro.complemento_operacional.producao).toBeDefined();
    expect(pro.complemento_operacional.pendencias).toContain('PRODUCAO_SEM_PERDAS_INFORMADAS:1');
    expect(pro.aprovado.fonte).toMatch(/imutável/);
    expect(pro.complemento_operacional.fonte).toMatch(/fora do fechamento aprovado/);
  });
});
