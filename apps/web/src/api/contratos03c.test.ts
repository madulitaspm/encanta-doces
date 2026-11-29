import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatarMilesimos, unidadeDaDimensao } from '../formato/quantidade';
import {
  rotuloEstadoLote,
  rotuloEstadoPedido,
  rotuloEstadoProducao,
  rotuloModalidade,
  rotuloOrigemPedido,
  rotuloTipoMovimentoEstoque,
} from '../paginas/comum/rotulos03c';
import {
  exibicaoReduzidaPermitida,
  veDadosDeCliente,
  vePrecoDeVenda,
  veTextoLivre,
} from '../seguranca';
import { PERFIS } from '../sessao/permissoes';
import { contrato } from '../testes/contratos';
import {
  criarValidadorPedido,
  criarValidadorPaginaPedidos,
  criarValidadorPedidos,
  criarValidadorReceita,
  validarContaDetalhe,
  validarContas,
  validarInsumos,
  validarLoteDetalhe,
  validarLotes,
  validarMovimentosEstoque,
  validarMovimentosFinanceiros,
  validarProducaoDetalhe,
  validarProducoes,
  validarReceitas,
  validarSaldos,
  validarTituloDetalhe,
  validarTitulos,
} from './validadores03c';

const c = <T = Record<string, unknown>>(nome: string) => contrato<T>(`03c/${nome}`).corpo;
const RAIZ = join(__dirname, '../../../..');

describe('contratos reais da 03C × validadores', () => {
  it.each(PERFIS.filter((p) => p !== 'marketing'))(
    'pedidos (%s): lista e detalhe reais são aceitos',
    (perfil) => {
      expect(criarValidadorPedidos(perfil)(c(`pedidos-lista-${perfil}`))).toHaveLength(1);
      const d = criarValidadorPedido(perfil)(c(`pedido-detalhe-${perfil}`));
      expect(d.itens).toHaveLength(1);
      expect(d.entregas).toHaveLength(1);
      expect(d.itensEntregues).toHaveLength(1);
    },
  );

  it('pedidos: o servidor SÓ envia valores a quem tem pedidos:valores; o validador reflete isso (null, nunca zero)', () => {
    const prod = criarValidadorPedido('producao')(c('pedido-detalhe-producao'));
    expect(prod.itens[0]?.precoUnitarioCentavos).toBeNull();
    expect(prod.itens[0]?.totalCentavos).toBeNull();
    expect(prod.situacaoPagamento).toBeNull();
    const dono = criarValidadorPedido('proprietaria')(c('pedido-detalhe-proprietaria'));
    expect(dono.itens[0]).toMatchObject({ precoUnitarioCentavos: 1290, totalCentavos: 5160 });
    expect(dono.situacaoPagamento).toBe('parcial');
  });

  it('PROTEÇÃO NO SERVIDOR: a resposta REAL a Produção já não traz cliente, contato nem observações', () => {
    const bruto =
      JSON.stringify(c('pedidos-lista-producao')) + JSON.stringify(c('pedido-detalhe-producao'));
    for (const s of ['SENTINELA_NOME', 'SENTINELA_CONTATO', 'SENTINELA_OBSERVACOES'])
      expect(bruto).not.toContain(s);
    for (const chave of ['cliente_nome', 'cliente_contato', 'observacoes'])
      expect(bruto).not.toContain(`"${chave}"`);
    // A proprietária continua recebendo (acesso legítimo preservado).
    expect(JSON.stringify(c('pedidos-lista-proprietaria'))).toContain('SENTINELA_NOME');
  });

  it('DEFESA EM PROFUNDIDADE: se um servidor enviasse os campos, o validador de Produção ainda não os copia', () => {
    const lista = c('pedidos-lista-producao') as { pedidos: Record<string, unknown>[] };
    const detalhe = c('pedido-detalhe-producao') as { pedido: Record<string, unknown> };
    const injetados = {
      cliente_nome: 'SENTINELA_NOME',
      cliente_contato: 'SENTINELA_CONTATO',
      observacoes: 'SENTINELA_OBSERVACOES',
    };
    const saida = JSON.stringify([
      criarValidadorPedidos('producao')({
        pedidos: lista.pedidos.map((p) => ({ ...p, ...injetados })),
      }),
      criarValidadorPedido('producao')({
        ...detalhe,
        pedido: { ...detalhe.pedido, ...injetados },
      }),
    ]);
    for (const s of ['SENTINELA_NOME', 'SENTINELA_CONTATO', 'SENTINELA_OBSERVACOES'])
      expect(saida).not.toContain(s);
  });

  it('paginação real de pedidos: total e cursor do servidor; filtro por estado; cliente só para quem pode', () => {
    const p = criarValidadorPaginaPedidos('proprietaria')(c('pedidos-pagina-1-proprietaria'));
    expect(p.itens).toHaveLength(1);
    expect(p.total).toBeGreaterThanOrEqual(1);
    expect(p.itens[0]?.clienteNome).toContain('SENTINELA_NOME');
    const f = criarValidadorPaginaPedidos('proprietaria')(c('pedidos-filtro-estado-proprietaria'));
    expect(f.itens.every((x) => x.estado === 'entregue')).toBe(true);
    expect(f.total).toBe(f.itens.length);
    const prod = criarValidadorPaginaPedidos('producao')(c('pedidos-pagina-1-producao'));
    expect(prod.itens[0]?.clienteNome).toBeNull();
    expect(JSON.stringify(c('pedidos-pagina-1-producao'))).not.toContain('SENTINELA');
  });

  it('atendimento recebe cliente (permissão dele); nenhum outro perfil restrito', () => {
    expect(
      criarValidadorPedidos('atendimento')(c('pedidos-lista-atendimento'))[0]?.clienteNome,
    ).toContain('SENTINELA_NOME');
    expect(
      criarValidadorPedidos('marketing')(c('pedidos-lista-producao'))[0]?.clienteNome,
    ).toBeNull();
  });

  it('financeiro: contas, saldo conhecido, detalhe, títulos e movimentos reais são aceitos', () => {
    const contas = validarContas(c('fin-contas-proprietaria'));
    expect(contas[0]?.saldo).toMatchObject({ conhecido: true, saldoCentavos: 21290 });
    const d = validarContaDetalhe(c('fin-conta-detalhe'));
    expect(d.saldoInicial?.vigente).toBe(true);
    expect(validarTitulos(c('fin-titulos-proprietaria'))).toHaveLength(1);
    expect(validarTituloDetalhe(c('fin-titulo-detalhe')).parcelas).toHaveLength(1);
    expect(validarMovimentosFinanceiros(c('fin-movimentos-proprietaria'))).toHaveLength(1);
  });

  it('financeiro: saldo desconhecido nunca vira número', () => {
    const [conta] = validarContas({
      contas: [
        {
          id: 'c',
          nome: 'n',
          tipo: 't',
          natureza: 'empresarial',
          ativa: 1,
          saldo: { conhecido: false, saldoCentavos: 0 },
        },
      ],
    });
    expect(conta?.saldo.saldoCentavos).toBeNull();
  });

  it('financeiro: perfis sem financeiro:ler recebem 403 reais', () => {
    for (const n of [
      'fin-contas-producao',
      'fin-titulos-producao',
      'fin-movimentos-producao',
      'fin-contas-atendimento',
    ])
      expect(contrato(`03c/${n}`)).toMatchObject({ status: 403, corpo: { erro: 'SEM_PERMISSAO' } });
  });

  it('receitas: lista, detalhe, versões, itens e ficha incompleta (custo null)', () => {
    expect(validarReceitas(c('receitas-lista-producao'))).toHaveLength(1);
    const d = criarValidadorReceita('proprietaria')(c('receita-detalhe-proprietaria'));
    expect(d.precoVigenteCentavos).toBe(1290);
    expect(d.versoes[0]?.itens[0]).toMatchObject({
      insumoNome: 'Mistura fictícia',
      quantidadeMilesimos: 1_000_000,
    });
    expect(d.versoes[0]?.fichas[0]).toMatchObject({
      status: 'incompleta',
      totalCentavos: null,
      unitarioCentavos: null,
    });
    expect(d.versoes[0]?.fichas[0]?.faltantes.length).toBeGreaterThan(0);
  });

  it('receitas: o servidor real NÃO envia o preço de venda a Produção (D5/N2); o validador também não o copia', () => {
    expect(c('receita-detalhe-producao')).not.toHaveProperty('preco_vigente_centavos');
    expect(
      (c('receita-detalhe-proprietaria') as { preco_vigente_centavos: number })
        .preco_vigente_centavos,
    ).toBe(1290);
    // Defesa em profundidade: mesmo que viesse, não é copiado para Produção nem Atendimento.
    const injetado = { ...(c('receita-detalhe-producao') as object), preco_vigente_centavos: 1290 };
    expect(criarValidadorReceita('producao')(injetado).precoVigenteCentavos).toBeNull();
    expect(criarValidadorReceita('atendimento')(injetado).precoVigenteCentavos).toBeNull();
  });

  it('produção e estoque reais são aceitos', () => {
    expect(validarProducoes(c('producoes-lista-producao'))).toHaveLength(1);
    expect(validarProducaoDetalhe(c('producao-detalhe-producao')).consumos).toHaveLength(1);
    expect(validarInsumos(c('insumos-lista-proprietaria')).length).toBeGreaterThan(0);
    expect(validarSaldos(c('estoque-producao')).itens).toHaveLength(2);
    expect(validarLotes(c('estoque-lotes-producao')).lotes).toHaveLength(2);
    expect(validarMovimentosEstoque(c('estoque-movimentos-producao')).length).toBeGreaterThan(0);
    const l = validarLoteDetalhe(c('estoque-lote-detalhe'));
    expect(l.lote.alergenicos.ausenciaComprovada).toBe(false);
    expect(l.lote.alergenicos.incertos.length).toBeGreaterThan(0);
  });

  it('Atendimento não tem estoque, produção, receitas nem financeiro (403 reais)', () => {
    for (const n of [
      'estoque-atendimento',
      'estoque-lotes-atendimento',
      'producoes-lista-atendimento',
      'receitas-lista-atendimento',
      'receita-detalhe-atendimento',
    ])
      expect(contrato(`03c/${n}`).status).toBe(403);
  });

  it('forma inesperada vira erro (fail-closed), não tela com dado inventado', () => {
    expect(() =>
      validarSaldos({
        hoje: '2027-01-15',
        itens: [{ item_tipo: 'insumo', item_id: 'x', fisico_milesimos: '4' }],
      }),
    ).toThrow();
    expect(() => validarContas({ contas: [{ id: 1 }] })).toThrow();
  });
});

describe('formatador de milésimos e política de exibição', () => {
  it.each([
    [4_900_000, 'g', '4.900 g'],
    [100_000, 'g', '100 g'],
    [8_000, 'un', '8 un'],
    [1_500, 'kg', '1,5 kg'],
    [250, '', '0,25'],
    [-2_000, 'un', '−2 un'],
    [0, 'un', '0 un'],
  ])('%s %s → %s', (v, u, esperado) => {
    expect(formatarMilesimos(v, u)).toBe(esperado);
  });
  it.each([null, undefined, Number.NaN, 1.5, 2 ** 60])(
    '%s → "Sem informação" (nunca zero)',
    (v) => {
      expect(formatarMilesimos(v as number, 'g')).toBe('Sem informação');
    },
  );
  it('unidade por dimensão', () => {
    expect(unidadeDaDimensao('massa')).toBe('g');
    expect(unidadeDaDimensao('volume')).toBe('ml');
    expect(unidadeDaDimensao('unidade')).toBe('un');
    expect(unidadeDaDimensao('desconhecida')).toBe('');
  });

  it('portão fail-closed: só abre com dados fictícios declarados ou com a proteção do servidor', () => {
    expect(exibicaoReduzidaPermitida({}, false)).toBe(false); // build comum de produção
    expect(exibicaoReduzidaPermitida({ DEV: false, VITE_DADOS_FICTICIOS: 'false' }, false)).toBe(
      false,
    );
    expect(exibicaoReduzidaPermitida({ DEV: true }, false)).toBe(true);
    expect(exibicaoReduzidaPermitida({ VITE_DADOS_FICTICIOS: 'true' }, false)).toBe(true);
    expect(exibicaoReduzidaPermitida({}, true)).toBe(true); // só quando N4/N6 existirem e forem auditadas
  });

  it('o padrão da constante de proteção do servidor é FALSO (N4/N6 não implementadas)', async () => {
    const { PROTECAO_N4_NO_SERVIDOR } = await import('../seguranca');
    expect(PROTECAO_N4_NO_SERVIDOR).toBe(false);
  });

  it('as listas fixas por perfil seguem a matriz V6 (proprietária integral; atendimento só cliente; produção nada protegido)', () => {
    expect(PERFIS.filter(veDadosDeCliente)).toEqual(['proprietaria', 'atendimento']);
    expect(PERFIS.filter(vePrecoDeVenda)).toEqual(['proprietaria']);
    expect(PERFIS.filter(veTextoLivre)).toEqual(['proprietaria']);
  });
});

describe('rótulos × enumerações do servidor (leitura das migrações como texto)', () => {
  const sql = readdirSync(join(RAIZ, 'apps/api/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .map((f) => readFileSync(join(RAIZ, 'apps/api/migrations', f), 'utf8'))
    .join('\n');
  const valores = (regex: RegExp): string[] =>
    [...(regex.exec(sql)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1] as string);

  it('estados de pedido, modalidades e origens têm rótulo próprio', () => {
    const estados = valores(
      /CREATE TABLE pedidos[\s\S]*?estado TEXT NOT NULL CHECK \(estado IN \(([^)]*)\)/,
    );
    expect(estados.length).toBeGreaterThan(5);
    for (const e of estados) expect(rotuloEstadoPedido(e), e).not.toBe(e.replace(/_/g, ' '));
    for (const m of valores(/modalidade TEXT NOT NULL CHECK \(modalidade IN \(([^)]*)\)/))
      expect(rotuloModalidade(m), m).toBeTruthy();
    for (const o of valores(/origem TEXT NOT NULL CHECK \(origem IN \(('pedido', 'balcao')\)/))
      expect(rotuloOrigemPedido(o), o).toBeTruthy();
  });

  it('todo tipo de movimento de estoque do servidor tem rótulo legível', () => {
    const bloco =
      /INSERT INTO _efeito_movimento \(tipo[^)]*\) VALUES([\s\S]*?);/.exec(sql)?.[1] ?? '';
    const tipos = [...bloco.matchAll(/\('(\w+)',/g)].map((m) => m[1] as string);
    expect(tipos.length).toBe(14);
    for (const t of tipos) expect(rotuloTipoMovimentoEstoque(t), t).not.toBe(t.replace(/_/g, ' '));
  });

  it('estados de lote e de produção conhecidos têm rótulo', () => {
    for (const e of valores(
      /CREATE TABLE lotes[\s\S]*?estado TEXT NOT NULL[^(]*\(estado IN \(([^)]*)\)/,
    ))
      expect(rotuloEstadoLote(e), e).toBeTruthy();
    for (const e of valores(
      /CREATE TABLE producoes[\s\S]*?estado TEXT NOT NULL CHECK \(estado IN \(([^)]*)\)/,
    ))
      expect(rotuloEstadoProducao(e), e).toBeTruthy();
  });
});
