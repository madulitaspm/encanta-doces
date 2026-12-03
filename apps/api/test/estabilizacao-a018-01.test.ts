import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { numeroPermitido, valorTextualValido } from '../src/protecao/classificacao';
import { projetar } from '../src/protecao/filtro';
import { politicaDoPerfil } from '../src/protecao/politica';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, pedido, pedidoCriado } from './apoio-02c';

/**
 * A018-01: o valor e a forma dos campos classificados são conferidos (não só o nome da chave), e os
 * números também têm classificação. Valores SENTINELA, dados FICTÍCIOS.
 */
const nada = politicaDoPerfil('producao');
const ctx = { rota: '/api/qualquer', perfil: 'producao' };
const SENT = 'SENT18_valor_p3';

describe('forma do valor por classe (unidade)', () => {
  it.each([
    ['id', 'Maria Souza telefone 11999990000'],
    ['id', 'mariasouza,11999990000'],
    ['proposta_id', `${SENT} com espaço`],
    ['estado', 'cliente pediu desconto'],
    ['tipo', 'Texto livre digitado pelo cliente'],
    ['modalidade', 'retirada\nSENT'],
    ['prazo', 'amanhã com a Joana'],
    ['data_pedido', '2027-01-15 e o cliente Maria'],
    ['nome', `linha1\nlinha2 ${SENT}`],
    ['nome', 'x'.repeat(201)],
    ['empresa', 'emp a / drop table'],
    ['usuario', 'dona; select 1'],
    ['janela', 'proximos 7 dias'],
  ])('descarta %s = %j (valor sem a forma da classe)', (chave, valor) => {
    expect(valorTextualValido(chave, valor)).toBe(false);
    expect(projetar({ [chave]: valor }, nada, ctx)).toEqual({});
  });

  it.each([
    ['id', 'bc9d24ec-09bf-4eed-b1b0-cf0b0808af7f'],
    ['proposta_id', 'prop-1'],
    ['estado', 'em_producao'],
    ['perfil', 'producao'],
    ['permissao', 'alertas:ler'],
    ['fuso', 'America/Sao_Paulo'],
    ['prazo', '2027-02-10'],
    ['criado_em_texto_data', '2027-02-10T10:00:00Z'],
    ['nome', 'Brigadeiro de colher (fictício)'],
    ['assinatura', '34a01a7c-3bb8-42ae-b701-efd50213b65c:100'],
    ['causa', 'proposta:bf90d088-e92e-4702-8348-e6c9263f1e00'],
  ])('mantém %s = %j', (chave, valor) => {
    expect(projetar({ [chave]: valor }, nada, ctx)).toEqual(
      chave === 'criado_em_texto_data' ? {} : { [chave]: valor },
    );
  });

  it('listas de textos: um elemento fora da forma derruba a chave inteira', () => {
    expect(projetar({ acoes: ['avisar', 'bloquear_oferta'] }, nada, ctx)).toEqual({
      acoes: ['avisar', 'bloquear_oferta'],
    });
    expect(projetar({ acoes: ['avisar', `${SENT} com espaço`] }, nada, ctx)).toEqual({});
    expect(projetar({ aliases: ['lacre azul', 'lacre'] }, nada, ctx)).toEqual({
      aliases: ['lacre azul', 'lacre'],
    });
  });

  it('JSON serializado (impressao): só se for JSON; o conteúdo continua passando pela projeção', () => {
    const ok = projetar(
      { impressao: JSON.stringify({ itens: [['a', 'b']], cliente_nome: SENT }) },
      nada,
      ctx,
    ) as { impressao: string };
    expect(ok.impressao).not.toContain(SENT);
    expect(projetar({ impressao: `${SENT} texto solto` }, nada, ctx)).toEqual({});
  });

  it('título seguro e texto de domínio por rota: forma obrigatória', () => {
    const rota = { rota: '/api/entradas/:id', perfil: 'producao' };
    expect(projetar({ titulo: 'Proposta: compromisso.registrar' }, nada, rota)).toEqual({
      titulo: 'Proposta: compromisso.registrar',
    });
    expect(projetar({ titulo: `Compromisso: ${SENT}` }, nada, rota)).toEqual({});
    expect(projetar({ titulo: 'Proposta: ' + SENT }, nada, rota)).toEqual({}); // maiúsculas/identificadores fora do padrão
  });
});

describe('números: classificação por chave e por perfil (unidade)', () => {
  it('chave numérica desconhecida é descartada, qualquer que seja o valor (telefone, CPF, valores)', () => {
    const entrada = {
      telefone_num: 11999990000,
      cpf: 12345678901,
      preco_extra_centavos: 4242,
      segredo: 7,
      versao: 3,
      quantidade_milesimos: 2500,
    };
    expect(projetar(entrada, nada, ctx)).toEqual({ versao: 3, quantidade_milesimos: 2500 });
  });

  it('números financeiros: de pedido só Atendimento; de custo (D5) só Produção; marketing nenhum', () => {
    const v = {
      preco_unitario_centavos: 1290,
      total_centavos: 5160,
      valor_centavos: 100,
      faturamento_liquido_centavos: 9,
      energia_centavos: 300,
      preco_total_centavos: 5000,
    };
    expect(
      Object.keys(projetar(v, nada, { rota: '/x', perfil: 'producao' }) as object).sort(),
    ).toEqual(['energia_centavos', 'preco_total_centavos']);
    expect(
      Object.keys(
        projetar(v, politicaDoPerfil('atendimento'), {
          rota: '/x',
          perfil: 'atendimento',
        }) as object,
      ).sort(),
    ).toEqual([
      'faturamento_liquido_centavos',
      'preco_unitario_centavos',
      'total_centavos',
      'valor_centavos',
    ]);
    expect(projetar(v, politicaDoPerfil('marketing'), { rota: '/x', perfil: 'marketing' })).toEqual(
      {},
    );
    expect(numeroPermitido('total_centavos', undefined)).toBe(false); // sem perfil: o mais restrito
    expect(numeroPermitido('versao', undefined)).toBe(true);
  });

  it('listas de números seguem a regra da chave', () => {
    expect(projetar({ valores_ocultos: [1, 2, 3], ordem: [1, 2] }, nada, ctx)).toEqual({
      ordem: [1, 2],
    });
  });
});

describe('colunas novas NÃO classificadas nas rotas reais (texto e número)', () => {
  let m: Mundo;
  let pedidoId: string;
  beforeAll(async () => {
    m = await criarMundo();
    const c = await cenarioProduto(m, 5);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, pedido(c.produto, 1, { cliente: { nome: 'Cliente Legitimo' } })),
    );
    pedidoId = (await pedidoCriado(m)).id;
    await m.db
      .prepare(
        `ALTER TABLE pedidos ADD COLUMN estado_extra TEXT DEFAULT 'texto livre ${SENT} com espaços'`,
      )
      .run();
    await m.db
      .prepare(`ALTER TABLE pedidos ADD COLUMN telefone_num INTEGER DEFAULT 11999990000`)
      .run();
    await m.db
      .prepare(`ALTER TABLE pedidos ADD COLUMN preco_extra_centavos INTEGER DEFAULT 4242`)
      .run();
    await m.db
      .prepare(
        `ALTER TABLE pedidos ADD COLUMN codigo_extra TEXT DEFAULT 'frase ${SENT} fora da forma'`,
      )
      .run();
  }, 120_000);
  afterAll(async () => m?.fechar());

  const corpo = async (u: string) =>
    (await (await m.req('GET', `/api/pedidos/${pedidoId}`, u)).text()) +
    (await (await m.req('GET', '/api/pedidos', u)).text());

  it('Produção e Atendimento: nenhuma das colunas novas chega (texto fora da forma, número desconhecido, preço)', async () => {
    for (const u of ['dev-producao', 'dev-atendimento']) {
      // UUIDs aleatórios podem conter "4242" por acaso: só o texto fora deles é conferido.
      const t = (await corpo(u)).replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
        'UUID',
      );
      for (const proibido of [
        SENT,
        '11999990000',
        '4242',
        'estado_extra',
        'telefone_num',
        'preco_extra_centavos',
        'codigo_extra',
      ])
        expect(t, `${u} ${proibido}`).not.toContain(proibido);
    }
  });

  it('a proprietária continua vendo tudo (acesso legítimo preservado)', async () => {
    const t = await corpo('dona');
    for (const k of ['estado_extra', 'telefone_num', '11999990000', '4242', 'preco_extra_centavos'])
      expect(t).toContain(k);
  });

  it('o que cada perfil restrito PRECISA continua chegando: estado, datas e (Atendimento) valores do pedido', async () => {
    const atend = JSON.parse(
      await (await m.req('GET', `/api/pedidos/${pedidoId}`, 'dev-atendimento')).text(),
    );
    expect(atend.pedido).toMatchObject({ id: pedidoId });
    expect(JSON.stringify(atend)).toContain('preco_unitario_centavos');
    const prod = JSON.parse(
      await (await m.req('GET', `/api/pedidos/${pedidoId}`, 'dev-producao')).text(),
    );
    expect(JSON.stringify(prod)).not.toContain('preco_unitario_centavos');
    expect(prod.itens[0]).toHaveProperty('quantidade');
  });
});
