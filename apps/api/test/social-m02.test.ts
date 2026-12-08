/** M04/M06/M12 + D06: caixa unificada, busca FTS5, roteiro de legenda e tendências. DADOS FICTÍCIOS. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { montarCopy } from '../src/social/copy';
import { cenarioProduto } from './apoio-02c';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo({ SOCIAL_MODO: 'simulado' });
});
afterEach(async () => m.fechar());

describe('central unificada e busca FTS5', () => {
  it('reúne mensagens das redes e atendimentos; busca sem acento/plural; deduplica; produção não acessa', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'social',
        acao: 'conta',
        plataforma: 'whatsapp',
        nome: 'Zap fictício',
      }),
    );
    const conta = (await m.json<{ contas: { id: string }[] }>('GET', '/api/social/contas')).corpo
      .contas[0]!.id;
    const msg = (id: string, texto: string) => ({
      plataforma: 'whatsapp',
      conta_id: conta,
      contato: 'contato-1',
      texto,
      id_externo: id,
    });
    expect(
      (
        await m.json(
          'POST',
          '/api/social/simulador/mensagem',
          'dona',
          msg('e1', 'Quero encomendar brigadeiros para sábado'),
        )
      ).status,
    ).toBe(201);
    await m.json(
      'POST',
      '/api/social/simulador/mensagem',
      'dona',
      msg('e2', 'Qual o horário de retirada?'),
    );
    const repetida = await m.json<{ criada: boolean }>(
      'POST',
      '/api/social/simulador/mensagem',
      'dona',
      msg('e1', 'Quero encomendar brigadeiros para sábado'),
    );
    expect(repetida.corpo.criada).toBe(false);
    const todas = await m.json<{ mensagens_rede: unknown[]; atendimentos: unknown[] }>(
      'GET',
      '/api/atendimento/central',
    );
    expect(todas.corpo.mensagens_rede).toHaveLength(2);
    const achou = await m.json<{ mensagens_rede: { texto: string }[] }>(
      'GET',
      '/api/atendimento/central?q=brigadeiro',
    );
    expect(achou.corpo.mensagens_rede.map((x) => x.texto)).toEqual([
      'Quero encomendar brigadeiros para sábado',
    ]);
    expect(
      (await m.json<{ mensagens_rede: unknown[] }>('GET', '/api/atendimento/central?q=sabado'))
        .corpo.mensagens_rede,
    ).toHaveLength(1);
    expect((await m.req('GET', '/api/atendimento/central', 'dev-producao')).status).toBe(403);
  });

  it('busca FTS5 também no histórico de atendimento', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'cliente',
        cliente_nome: 'Cliente Fictícia',
        cliente_contato: '11 90000-0000',
        canal: 'whatsapp',
        ativo: true,
      }),
    );
    const cli = (await m.json<{ clientes: { id: string }[] }>('GET', '/api/clientes')).corpo
      .clientes[0]!.id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'atendimento',
        cliente_id: cli,
        canal: 'whatsapp',
        data: '2027-01-10',
        observacoes: 'Pediu orçamento de docinhos para festa infantil',
        status: 'aberto',
      }),
    );
    const r = await m.json<{ atendimentos: { observacoes: string }[] }>(
      'GET',
      '/api/atendimento/central?q=docinho',
    );
    expect(r.corpo.atendimentos).toHaveLength(1);
    expect(
      (await m.json<{ atendimentos: unknown[] }>('GET', '/api/atendimento/central?q=inexistente'))
        .corpo.atendimentos,
    ).toHaveLength(0);
  });

  it('simulador não existe com integração desativada', async () => {
    const x = await criarMundo();
    expect(
      (
        await x.req('POST', '/api/social/simulador/mensagem', 'dona', {
          plataforma: 'whatsapp',
          conta_id: 'c',
          contato: 'a',
          texto: 'b',
          id_externo: 'z',
        })
      ).status,
    ).toBe(404);
    await x.fechar();
  });
});

describe('roteiro de legenda e tendências', () => {
  it('não inventa oferta: promoção exige o detalhe informado; respeita o limite', () => {
    const base = {
      plataforma: 'instagram',
      produto: 'Brigadeiro fictício',
      empresa: 'Doces Fictícios',
      tom: 'festivo',
      detalhe: null,
    } as const;
    expect(montarCopy({ ...base, objetivo: 'promocao' })).toMatchObject({ disponivel: false });
    const ok = montarCopy({
      ...base,
      objetivo: 'promocao',
      detalhe: 'Condição informada pela dona: 10 unidades por R$ 1,00 (fictício).',
    });
    expect(ok).toMatchObject({ disponivel: true, origem: 'modelo_simulado' });
    if (ok.disponivel) expect(ok.legenda).toContain('10 unidades');
    expect(montarCopy({ ...base, objetivo: 'divulgar', produto: null })).toMatchObject({
      disponivel: false,
    });
    expect(
      montarCopy({
        ...base,
        objetivo: 'divulgar',
        plataforma: 'whatsapp',
        detalhe: 'x'.repeat(1200),
      }),
    ).toMatchObject({ disponivel: false });
  });

  it('rota de copy e tendências indisponíveis sem Tavily', async () => {
    const r = await m.json<{ disponivel: boolean }>('POST', '/api/social/copy', 'dev-marketing', {
      objetivo: 'recompra',
      plataforma: 'instagram',
    });
    expect(r.corpo.disponivel).toBe(false);
    const t = await m.json<{ disponivel: boolean; explicacao: string }>(
      'GET',
      '/api/social/tendencias',
      'dona',
    );
    expect(t.corpo.disponivel).toBe(false);
    expect(t.corpo.explicacao).toMatch(/Tavily/);
  });
});

describe('M10 — sugestões por regras (fila D1 + Cron)', () => {
  it('abre sugestões determinísticas, não duplica no mesmo dia e resolve quando deixam de valer', async () => {
    const { enfileirarSugestoesDoDia } = await import('../src/social/automacao');
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'social',
        acao: 'conta',
        plataforma: 'whatsapp',
        nome: 'Zap fictício',
      }),
    );
    const conta = (await m.json<{ contas: { id: string }[] }>('GET', '/api/social/contas')).corpo
      .contas[0]!.id;
    await m.json('POST', '/api/social/simulador/mensagem', 'dona', {
      plataforma: 'whatsapp',
      conta_id: conta,
      contato: 'c1',
      texto: 'Oi',
      id_externo: 'x1',
    });
    await m.db
      .prepare(`UPDATE social_mensagens SET recebida_em = ?`)
      .bind(m.relogio.agora - 3 * 86_400_000)
      .run();
    const hoje = new Date(m.relogio.agora + 3 * 86_400_000).toISOString().slice(0, 10);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'conteudo',
        categoria: 'publicacao',
        titulo: 'Post sem agenda',
        plataforma: 'instagram',
        formato: 'imagem',
        data_prevista: hoje,
        legenda: 'Legenda',
        status: 'aprovado',
      }),
    );
    // Sem limite configurado as duas regras ficam INATIVAS (nada é presumido).
    await enfileirarSugestoesDoDia(m.db, m.relogio.agora);
    await m.cron(3);
    expect(await m.contar('social_sugestoes')).toBe(0);
    // Limites definidos pela proprietária, pela Central de Aprovações.
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'limite_automacao',
        chave: 'mensagem_sem_resposta_horas',
        acao: 'definir',
        valor: 24,
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'limite_automacao',
        chave: 'conteudo_sem_agenda_dias',
        acao: 'definir',
        valor: 7,
      }),
    );
    const lim = await m.json<{
      limites: { chave: string; valor: number | null; ativo: boolean }[];
    }>('GET', '/api/automacao/limites', 'dona');
    expect(lim.corpo.limites.map((l) => [l.chave, l.valor, l.ativo])).toEqual([
      ['mensagem_sem_resposta_horas', 24, true],
      ['conteudo_sem_agenda_dias', 7, true],
    ]);
    m.relogio.agora += 1000; // nova tarefa do dia (a chave de dedupe é por dia)
    await m.db.prepare(`DELETE FROM tarefas WHERE tipo = 'social.sugerir'`).run();
    await enfileirarSugestoesDoDia(m.db, m.relogio.agora);
    await enfileirarSugestoesDoDia(m.db, m.relogio.agora); // idempotente
    await m.cron(3);
    const tipos = async () =>
      (await m.json<{ sugestoes: { tipo: string }[] }>('GET', '/api/social/painel')).corpo.sugestoes
        .map((s) => s.tipo)
        .sort();
    expect(await tipos()).toEqual(['conteudo_sem_agenda', 'mensagem_sem_resposta']);
    expect(await m.contar('social_sugestoes')).toBe(2);
    await m.db.prepare(`UPDATE social_mensagens SET estado = 'tratada'`).run();
    m.relogio.agora += 86_400_000;
    await enfileirarSugestoesDoDia(m.db, m.relogio.agora);
    await m.cron(3);
    expect(await tipos()).toEqual(['conteudo_sem_agenda']);
  });
});

describe('F01 — Estúdio de Copywriting', () => {
  const post = (corpo: unknown, u = 'dona') =>
    m.json<{
      disponivel: boolean;
      faltantes: string[];
      aprovado: boolean;
      problemas: string[];
      partes: { rotulo: string; texto: string }[];
      texto: string;
      dados_usados: string[];
      variacoes: { tom: string }[];
    }>('POST', '/api/social/copy/estudio', u, corpo);

  it('exige dados informados, revisa texto e recusa campos desconhecidos e preço sem permissão', async () => {
    expect((await post({ formato: 'reels' })).corpo.disponivel).toBe(false);
    expect((await post({ estrutura: 'fab' })).corpo.faltantes.join()).toMatch(/produto/);
    const rev = await post({
      acao: 'revisar',
      texto: 'PROMOÇÃO 30% PROMOÇÃO PROMOÇÃO PROMOÇÃO',
      plataforma: 'instagram',
    });
    expect(rev.corpo.aprovado).toBe(false);
    expect(rev.corpo.problemas.join(' ')).toMatch(/chamada/);
    expect(rev.corpo.problemas.join(' ')).toMatch(/preço ou desconto/);
    expect((await post({ formato: 'reels', extra: 1 })).status).toBe(400);
    expect((await post({ incluir_preco: true }, 'dev-marketing')).status).toBe(403);
  });

  it('usa produto e preço reais do sistema; formatos e estruturas; variação em três tons', async () => {
    const { produto } = await cenarioProduto(m, 5);
    const r = await post({
      produto_id: produto,
      formato: 'carrossel',
      estrutura: 'aida',
      publico: 'festas infantis',
      incluir_preco: true,
      detalhe: 'Feito sob encomenda.',
    });
    expect(r.corpo.disponivel).toBe(true);
    expect(r.corpo.partes.map((x: { rotulo: string }) => x.rotulo)).toEqual(
      expect.arrayContaining(['Capa', 'Slide 2 (Interesse)', 'Slide 4 (Ação)']),
    );
    expect(r.corpo.texto).toContain('R$ 12,90');
    expect(r.corpo.dados_usados).toEqual(
      expect.arrayContaining(['preço vigente', 'público informado']),
    );
    const semPreco = await post({ produto_id: produto, formato: 'whatsapp' });
    expect(semPreco.corpo.texto).not.toContain('R$');
    const v = await post({
      produto_id: produto,
      acao: 'variar',
      formato: 'stories',
      estrutura: 'pas',
    });
    expect(v.corpo.variacoes.map((x: { tom: string }) => x.tom)).toEqual([
      'carinhoso',
      'direto',
      'festivo',
    ]);
    const ob = await post({
      produto_id: produto,
      formato: 'objecao',
      detalhe: 'Sob encomenda.',
      objecao: 'Está caro',
    });
    expect(ob.corpo.partes[0]?.texto).toContain('Está caro');
  });
});
