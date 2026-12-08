/** D05: pedido↔cliente por identificador, histórico, recorrência/recompra e duplicidades. FICTÍCIO. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, HOJE, pedido, pedidoCriado, um } from './apoio-02c';
import { analisarRecompra, chaveDeContato, possiveisDuplicidades } from '../src/clientes/analise';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const cadastrar = async (nome: string, contato?: string) => {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'cliente',
      cliente_nome: nome,
      ...(contato ? { cliente_contato: contato } : {}),
      ativo: true,
    }),
  );
  return (
    await m.json<{ clientes: { id: string; cliente_nome: string }[] }>('GET', '/api/clientes')
  ).corpo.clientes.find((c) => c.cliente_nome === nome)!.id;
};

describe('análises puras (sem banco)', () => {
  it('recompra: média entre pedidos, esperada e atraso; sem pedidos nada é inferido', () => {
    expect(analisarRecompra([], '2027-01-15')).toMatchObject({
      pedidos: 0,
      intervalo_medio_dias: null,
      recompra_esperada_em: null,
      recompra_em_atraso: null,
    });
    const um = analisarRecompra(['2027-01-01'], '2027-01-15');
    expect(um.intervalo_medio_dias).toBeNull();
    expect(um.dias_desde_ultimo).toBe(14);
    const r = analisarRecompra(['2026-12-01', '2026-12-11', '2026-12-31'], '2027-01-15');
    expect(r.intervalo_medio_dias).toBe(15);
    expect(r.recompra_esperada_em).toBe('2027-01-15');
    expect(r.recompra_em_atraso).toBe(false);
    expect(analisarRecompra(['2026-12-01', '2026-12-11'], '2027-01-15').recompra_em_atraso).toBe(
      true,
    );
  });

  it('duplicidades são só sinais: mesmo contato (telefone/e-mail) ou mesmo nome normalizado', () => {
    const c = (id: string, nome: string, contato: string | null) => ({
      id,
      cliente_nome: nome,
      cliente_contato: contato,
      ativo: 1,
    });
    const g = possiveisDuplicidades([
      c('1', 'Maria Souza', '(11) 99999-1111'),
      c('2', 'M. Souza', '11999991111'),
      c('3', 'JOÃO  da Silva', null),
      c('4', 'joao da silva', null),
      c('5', 'Maria Souzinha', '12 3456'), // contato curto não gera chave
    ]);
    expect(g.map((x) => x.motivo).sort()).toEqual(['mesmo_contato', 'mesmo_nome']);
    expect(g.find((x) => x.motivo === 'mesmo_contato')!.clientes.map((x) => x.id)).toEqual([
      '1',
      '2',
    ]);
    expect(chaveDeContato('Ana@Ex.com')).toBe('email:ana@ex.com');
    expect(chaveDeContato('123')).toBeNull();
  });
});

describe('vínculo pedido ↔ cliente', () => {
  it('pedido criado com cliente_id grava o vínculo; nome parecido nunca vincula', async () => {
    const c = await cenarioProduto(m, 20);
    const cid = await cadastrar('Maria Fictícia', '11999990000');
    await cadastrar('Maria Fictícia Parecida');
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(c.produto, 2, { cliente_id: cid })));
    const p = await pedidoCriado(m);
    expect(p.estado).toBe('confirmado');
    const v = await um<{ cliente_id: string }>(
      m,
      `SELECT cliente_id FROM pedido_clientes WHERE pedido_id = ?`,
      p.id,
    );
    expect(v.cliente_id).toBe(cid);
    // o pedido herdou nome/contato do CADASTRO (dado do sistema, não inventado)
    expect(
      (await um<{ cliente_nome: string }>(m, `SELECT cliente_nome FROM pedidos WHERE id = ?`, p.id))
        .cliente_nome,
    ).toBe('Maria Fictícia');
    // pedido só com nome igual, sem cliente_id: nenhum vínculo
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, pedido(c.produto, 1, { cliente: { nome: 'Maria Fictícia' } })),
    );
    const sem = await m.contar('pedido_clientes');
    expect(sem).toBe(1);
  });

  it('cliente inexistente ou inativo bloqueia; vínculo é imutável', async () => {
    const c = await cenarioProduto(m, 20);
    const g = await enviarEProcessar(m, pedido(c.produto, 1, { cliente_id: crypto.randomUUID() }));
    expect(JSON.stringify(g.propostas)).toContain('Cliente inexistente');
    const cid = await cadastrar('Cliente Fictício');
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(c.produto, 1, { cliente_id: cid })));
    await expect(m.db.prepare('DELETE FROM pedido_clientes').run()).rejects.toThrow(
      /VINCULO_IMUTAVEL/,
    );
    await expect(m.db.prepare(`UPDATE pedido_clientes SET cliente_id = 'x'`).run()).rejects.toThrow(
      /VINCULO_IMUTAVEL/,
    );
  });

  it('vincula pedido antigo a cliente uma única vez, só com aprovação', async () => {
    const c = await cenarioProduto(m, 20);
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(c.produto, 1)));
    const p = await pedidoCriado(m);
    const cid = await cadastrar('Cliente Fictício');
    const g = await enviarEProcessar(m, {
      tipo: 'pedido_cliente',
      pedido_id: p.id,
      cliente_id: cid,
    });
    expect(await m.contar('pedido_clientes')).toBe(0);
    await aprovarGrupo(m, g);
    expect(await m.contar('pedido_clientes')).toBe(1);
    const outro = await cadastrar('Outro Cliente');
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, { tipo: 'pedido_cliente', pedido_id: p.id, cliente_id: outro }),
    );
    expect(
      (await um<{ cliente_id: string }>(m, `SELECT cliente_id FROM pedido_clientes`)).cliente_id,
    ).toBe(cid);
  });
});

describe('leituras', () => {
  it('histórico e análise por identificador; permissões', async () => {
    const c = await cenarioProduto(m, 30);
    const cid = await cadastrar('Maria Fictícia', '11 98888-7777');
    await cadastrar('Maria F.', '(11) 98888-7777');
    for (const dia of ['2027-01-02', '2027-01-09'])
      await aprovarGrupo(
        m,
        await enviarEProcessar(m, pedido(c.produto, 1, { cliente_id: cid, data_pedido: dia })),
      );
    const h = (
      await m.json<{
        pedidos: unknown[];
        recompra: { pedidos: number; intervalo_medio_dias: number };
      }>('GET', `/api/clientes/${cid}/historico`)
    ).corpo;
    expect(h.pedidos).toHaveLength(2);
    expect(h.recompra).toMatchObject({ pedidos: 2, intervalo_medio_dias: 7 });
    const a = (
      await m.json<{
        clientes: { id: string; recorrente: boolean; pedidos: number }[];
        duplicidades: { motivo: string }[];
        sem_vinculo: number;
        hoje: string;
      }>('GET', '/api/clientes/analise')
    ).corpo;
    expect(a.clientes.find((x) => x.id === cid)).toMatchObject({ recorrente: true, pedidos: 2 });
    expect(a.sem_vinculo).toBe(1);
    expect(a.duplicidades.map((d) => d.motivo)).toContain('mesmo_contato');
    expect(HOJE).toBeTruthy();
    expect((await m.req('GET', `/api/clientes/${cid}/historico`, 'dev-producao')).status).toBe(403);
    expect((await m.req('GET', '/api/clientes/analise', 'dev-marketing')).status).toBe(403);
    expect((await m.req('GET', '/api/clientes/00000000-x/historico')).status).toBe(404);
  });
});

describe('D06 — configuração dos canais', () => {
  type Canais = {
    canais: {
      canal: string;
      tom: string | null;
      horario_atendimento: string | null;
      versao: number;
    }[];
    nao_configurados: string[];
  };
  const ler = async () => (await m.json<Canais>('GET', '/api/canais')).corpo;

  it('começa vazio (nada inventado) e só vale depois da aprovação', async () => {
    expect((await ler()).nao_configurados).toEqual(['whatsapp', 'instagram', 'email']);
    const g = await enviarEProcessar(m, {
      tipo: 'canal_config',
      canal: 'whatsapp',
      tom: 'Caloroso e curto',
    });
    expect((await ler()).canais).toHaveLength(0);
    await aprovarGrupo(m, g);
    const r = await ler();
    expect(r.canais[0]).toMatchObject({ canal: 'whatsapp', tom: 'Caloroso e curto', versao: 1 });
    expect(r.canais[0]!.horario_atendimento).toBeNull(); // horário não informado: continua vazio
    expect(r.nao_configurados).toEqual(['instagram', 'email']);
  });

  it('alteração mantém campos omitidos, limpa com texto vazio e guarda histórico imutável', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'canal_config',
        canal: 'email',
        tom: 'Formal',
        horario_atendimento: 'Seg a sex, 9h às 17h',
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'canal_config',
        canal: 'email',
        versao_esperada: 1,
        mensagem_saudacao: 'Olá! Obrigada pelo contato.',
        horario_atendimento: '',
      }),
    );
    const e = (await ler()).canais.find((x) => x.canal === 'email')!;
    expect(e).toMatchObject({ tom: 'Formal', horario_atendimento: null, versao: 2 });
    expect(await m.contar('canais_config_historico')).toBe(2);
    await expect(m.db.prepare('DELETE FROM canais_config_historico').run()).rejects.toThrow(
      /HISTORICO_IMUTAVEL/,
    );
  });

  it('versão desatualizada, canal fora da lista e entrada vazia são recusados; sem envio', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, { tipo: 'canal_config', canal: 'instagram', tom: 'Alegre' }),
    );
    const g = await enviarEProcessar(m, {
      tipo: 'canal_config',
      canal: 'instagram',
      versao_esperada: 9,
      tom: 'X',
    });
    expect(g.propostas.some((p) => p.bloqueios.length > 0)).toBe(true);
    await expect(
      enviarEProcessar(m, { tipo: 'canal_config', canal: 'telefone', tom: 'x' }),
    ).rejects.toThrow(/400/);
    await expect(enviarEProcessar(m, { tipo: 'canal_config', canal: 'email' })).rejects.toThrow(
      /400/,
    );
    expect(await m.contar('mensagens_saida').catch(() => 0)).toBe(0);
  });

  it('permissões: só quem lê clientes; Mensageiro tem ver_canais, os demais não', async () => {
    expect((await m.req('GET', '/api/canais', 'dev-producao')).status).toBe(403);
    expect((await m.req('GET', '/api/canais', 'dev-marketing')).status).toBe(403);
    const { ferramentasDisponiveis } = await import('../src/agentes/ferramentas');
    const nomes = (g: string, p: string) =>
      ferramentasDisponiveis(g as never, p as never).map((f) => f.nome);
    expect(nomes('atendimento', 'proprietaria')).toEqual(
      expect.arrayContaining(['ver_canais', 'ver_historico_cliente']),
    );
    for (const g of ['conteudo', 'financeiro', 'producao', 'vendas'])
      expect(nomes(g, 'proprietaria')).not.toContain('ver_canais');
  });
});

describe('D06 — respostas rápidas e variáveis autorizadas', () => {
  it('cria por proposta, prepara com dados reais autorizados e nunca envia; variável fora da lista é recusada', async () => {
    const m = await criarMundo();
    try {
      const rec = await m.json('POST', '/api/entradas', 'dona', {
        conteudo: { tipo: 'resposta_rapida', titulo: 'Confirmação', texto: 'Oi {{cpf}}' },
      });
      expect(rec.status).toBe(400);
      await aprovarGrupo(
        m,
        await enviarEProcessar(m, {
          tipo: 'resposta_rapida',
          titulo: 'Confirmação',
          texto:
            'Oi {{nome_cliente}}! Seu pedido ({{produto}}) está confirmado para {{data_entrega}}.',
          canal: 'whatsapp',
        }),
      );
      const lista = await m.json<{ respostas: { id: string; titulo: string }[] }>(
        'GET',
        '/api/respostas-rapidas',
      );
      expect(lista.corpo.respostas).toHaveLength(1);
      const id = lista.corpo.respostas[0]!.id;
      const sem = await m.json<{ texto: string; faltando: string[]; preparado_sem_envio: boolean }>(
        'GET',
        `/api/respostas-rapidas/${id}/preparar`,
      );
      expect(sem.corpo.preparado_sem_envio).toBe(true);
      expect(sem.corpo.faltando.sort()).toEqual(['data_entrega', 'nome_cliente', 'produto']);
      expect(sem.corpo.texto).toContain('{{nome_cliente}}');
      // título repetido é bloqueado; alteração exige a versão
      const dup = await enviarEProcessar(m, {
        tipo: 'resposta_rapida',
        titulo: 'Confirmação',
        texto: 'Outro texto fictício',
      });
      expect(JSON.stringify(dup)).toMatch(/Já existe uma resposta rápida/);
      expect(await m.contar('respostas_rapidas_historico')).toBe(1);
    } finally {
      await m.fechar();
    }
  });
  it('prepara apenas o cliente vinculado ao pedido e não usa modelo desativado', async () => {
    const c = await cenarioProduto(m, 20);
    const ana = await cadastrar('Ana Fictícia');
    const bia = await cadastrar('Bia Fictícia');
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(c.produto, 1, { cliente_id: ana })));
    const vinculado = await pedidoCriado(m);
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(c.produto, 1)));
    const semVinculo = await um<{ id: string }>(
      m,
      'SELECT id FROM pedidos WHERE id <> ?',
      vinculado.id,
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'resposta_rapida',
        titulo: 'Aviso fictício',
        texto: 'Oi {{nome_cliente}}, {{produto}} para {{data_entrega}}.',
      }),
    );
    const { id, versao } = await um<{ id: string; versao: number }>(
      m,
      'SELECT id, versao FROM respostas_rapidas',
    );
    const rota = `/api/respostas-rapidas/${id}/preparar`;
    const comPedido = `${rota}?pedido_id=${vinculado.id}`;
    const sem = `${rota}?pedido_id=${semVinculo.id}`;
    const certo = await m.req('GET', `${comPedido}&cliente_id=${ana}`);
    expect(certo.status).toBe(200);
    expect(certo.headers.get('cache-control')).toBe('no-store');
    expect(await certo.json()).toMatchObject({ texto: expect.stringContaining('Ana Fictícia') });
    expect((await m.json('GET', comPedido)).corpo.texto).toContain('Ana Fictícia');
    expect((await m.json('GET', `${rota}?cliente_id=${bia}`)).corpo.texto).toContain(
      'Bia Fictícia',
    );
    expect((await m.json('GET', sem)).corpo).toMatchObject({
      preparado_sem_envio: true,
      texto: expect.stringContaining('{{nome_cliente}}'),
      faltando: ['nome_cliente'],
    });
    for (const url of [`${comPedido}&cliente_id=${bia}`, `${sem}&cliente_id=${ana}`]) {
      const r = await m.json('GET', url);
      expect(r.status).toBe(404);
      expect(r.corpo).not.toHaveProperty('texto');
    }
    expect((await m.req('GET', comPedido, 'dev-marketing')).status).toBe(403);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'resposta_rapida',
        resposta_id: id,
        versao_esperada: versao,
        ativa: false,
      }),
    );
    const desativada = await m.json('GET', comPedido);
    expect(desativada.status).toBe(404);
    expect(desativada.corpo).not.toHaveProperty('texto');
  });
});
