/** Conteúdo editorial e metas via Central (DADOS FICTÍCIOS; D1 local; sem IA real). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ModeloRoteirizado } from '../src/agentes/modelo';
import { PesquisaIndisponivel } from '../src/agentes/pesquisa';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const pub = (extra: Record<string, unknown> = {}) => ({
  tipo: 'conteudo',
  categoria: 'publicacao',
  titulo: 'Post fictício de Páscoa',
  plataforma: 'instagram',
  formato: 'carrossel',
  data_prevista: '2027-03-20',
  legenda: 'Legenda fictícia',
  objetivo: 'Divulgar a linha de Páscoa',
  status: 'rascunho',
  ...extra,
});
const meta = (extra: Record<string, unknown> = {}) => ({
  tipo: 'meta',
  categoria: 'personalizada',
  nome: 'Meta fictícia de indicações',
  status: 'ativa',
  inicio: '2027-01-01',
  fim: '2027-01-31',
  alvo: 10,
  unidade: 'indicações',
  ...extra,
});

describe('conteúdo', () => {
  it('só aparece depois da aprovação, com histórico versionado', async () => {
    const g = await enviarEProcessar(m, pub());
    expect(
      (await m.json<{ conteudos: unknown[] }>('GET', '/api/conteudos')).corpo.conteudos,
    ).toHaveLength(0);
    await aprovarGrupo(m, g);
    const l = (
      await m.json<{ conteudos: { id: string; status: string }[] }>('GET', '/api/conteudos')
    ).corpo.conteudos;
    expect(l).toHaveLength(1);
    const id = l[0]!.id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, pub({ conteudo_id: id, versao_esperada: 1, status: 'aprovado' })),
    );
    const h = await m.json<{ versoes: unknown[] }>('GET', `/api/conteudos/${id}/historico`);
    expect(h.corpo.versoes.length).toBeGreaterThanOrEqual(2);
  });

  it('versão desatualizada não é aplicada em silêncio', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, pub()));
    const id = (await m.json<{ conteudos: { id: string }[] }>('GET', '/api/conteudos')).corpo
      .conteudos[0]!.id;
    const g = await enviarEProcessar(m, pub({ conteudo_id: id, versao_esperada: 7 }));
    expect(g.propostas.some((p) => p.bloqueios.length > 0)).toBe(true);
  });

  it('permissões: produção não lê; marketing lê', async () => {
    expect((await m.req('GET', '/api/conteudos', 'dev-producao')).status).toBe(403);
    expect((await m.req('GET', '/api/conteudos', 'dev-marketing')).status).toBe(200);
  });
});

describe('D02/D01/D09 — calendário, produto e meta', () => {
  it('aceita os seis estados do calendário e recusa os antigos', async () => {
    for (const status of ['ideia', 'rascunho', 'revisao', 'aprovado', 'programado', 'publicado'])
      await enviarEProcessar(m, pub({ status, titulo: `Post ${status}` }));
    await expect(enviarEProcessar(m, pub({ status: 'publicado_manualmente' }))).rejects.toThrow(
      /400/,
    );
  });

  it('campanha liga a uma meta existente; meta inexistente não é aplicada', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, meta()));
    const metaId = (await m.json<{ metas: { id: string }[] }>('GET', '/api/metas')).corpo.metas[0]!
      .id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        pub({ categoria: 'campanha', titulo: 'Campanha fictícia', meta_id: metaId }),
      ),
    );
    const l = (
      await m.json<{ conteudos: { meta_id: string | null; produto_id: string | null }[] }>(
        'GET',
        '/api/conteudos',
      )
    ).corpo.conteudos;
    expect(l[0]!.meta_id).toBe(metaId);
    expect(l[0]!.produto_id).toBeNull();
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        pub({
          titulo: 'Com meta fantasma',
          meta_id: crypto.randomUUID(),
          data_prevista: '2027-04-01',
        }),
      ),
    );
    const depois = (await m.json<{ conteudos: { titulo: string }[] }>('GET', '/api/conteudos'))
      .corpo.conteudos;
    expect(depois.some((c) => c.titulo === 'Com meta fantasma')).toBe(false);
  });
});

describe('D04 — métricas manuais', () => {
  const metrica = (conteudoId: string, extra: Record<string, unknown> = {}) => ({
    tipo: 'metrica_conteudo',
    conteudo_id: conteudoId,
    periodo_inicio: '2027-03-20',
    periodo_fim: '2027-03-27',
    alcance: 1000,
    curtidas: 80,
    evidencia: 'Painel do Instagram (fictício)',
    ...extra,
  });
  type Resp = {
    registros: { id: string }[];
    total: Record<string, number | null>;
    informado_em: Record<string, number>;
    grupos?: { chave: string; total: Record<string, number | null> }[];
  };
  const novoConteudo = async (extra: Record<string, unknown> = {}) => {
    await aprovarGrupo(m, await enviarEProcessar(m, pub(extra)));
    const l = (
      await m.json<{ conteudos: { id: string; titulo: string }[] }>('GET', '/api/conteudos')
    ).corpo.conteudos;
    return l.find((x) => x.titulo === (extra.titulo ?? 'Post fictício de Páscoa'))!.id;
  };

  it('só vale depois da aprovação; campo não informado não vira zero', async () => {
    const id = await novoConteudo();
    const g = await enviarEProcessar(m, metrica(id));
    expect((await m.json<Resp>('GET', '/api/metricas-conteudo')).corpo.registros).toHaveLength(0);
    await aprovarGrupo(m, g);
    const r = (await m.json<Resp>('GET', `/api/metricas-conteudo?conteudo_id=${id}`)).corpo;
    expect(r.registros).toHaveLength(1);
    expect(r.total.alcance).toBe(1000);
    expect(r.total.visualizacoes).toBeNull();
    expect(r.total.conversoes).toBeNull();
    expect(r.informado_em.visualizacoes).toBe(0);
  });

  it('exige ao menos uma métrica e evidência; conversões exigem evidência de atribuição', async () => {
    const id = await novoConteudo();
    for (const ruim of [
      { alcance: undefined, curtidas: undefined },
      { conversoes: 3 },
      { evidencia_conversoes: 'sem número' },
      { evidencia: '' },
      { periodo_fim: '2027-03-01' },
      { curtidas: -1 },
    ])
      await expect(enviarEProcessar(m, metrica(id, ruim))).rejects.toThrow(/400/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        metrica(id, { conversoes: 3, evidencia_conversoes: 'Cliente disse que veio pelo post' }),
      ),
    );
    expect(
      (await m.json<Resp>('GET', `/api/metricas-conteudo?conteudo_id=${id}`)).corpo.total
        .conversoes,
    ).toBe(3);
  });

  it('conteúdo inexistente é bloqueado; correção substitui sem apagar o original', async () => {
    const g = await enviarEProcessar(m, metrica(crypto.randomUUID()));
    expect(g.propostas.some((p) => p.bloqueios.length > 0)).toBe(true);
    const id = await novoConteudo();
    await aprovarGrupo(m, await enviarEProcessar(m, metrica(id)));
    const antigo = (await m.json<Resp>('GET', '/api/metricas-conteudo')).corpo.registros[0]!.id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, metrica(id, { alcance: 1200, substitui_id: antigo })),
    );
    const r = (await m.json<Resp>('GET', '/api/metricas-conteudo')).corpo;
    expect(r.registros).toHaveLength(1);
    expect(r.total.alcance).toBe(1200); // não soma original + correção
    expect(await m.contar('metricas_conteudo')).toBe(2); // o original continua guardado
    await expect(m.db.prepare('DELETE FROM metricas_conteudo').run()).rejects.toThrow(
      /METRICA_IMUTAVEL/,
    );
  });

  it('agrupa por plataforma, campanha e período; filtra por período', async () => {
    const camp = await novoConteudo({ categoria: 'campanha', titulo: 'Campanha fictícia' });
    const a = await novoConteudo({ titulo: 'Post A', plataforma: 'instagram', campanha_id: camp });
    const b = await novoConteudo({ titulo: 'Post B', plataforma: 'whatsapp', campanha_id: camp });
    await aprovarGrupo(m, await enviarEProcessar(m, metrica(a, { alcance: 100 })));
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        metrica(b, { alcance: 50, periodo_inicio: '2027-04-01', periodo_fim: '2027-04-07' }),
      ),
    );
    const porPlat = (await m.json<Resp>('GET', '/api/metricas-conteudo?agrupar=plataforma')).corpo;
    expect(porPlat.grupos!.map((g) => g.chave).sort()).toEqual(['instagram', 'whatsapp']);
    const porCamp = (
      await m.json<Resp>('GET', `/api/metricas-conteudo?campanha_id=${camp}&agrupar=campanha`)
    ).corpo;
    expect(porCamp.grupos![0]!.total.alcance).toBe(150);
    const marco = (await m.json<Resp>('GET', '/api/metricas-conteudo?de=2027-03-01&ate=2027-03-31'))
      .corpo;
    expect(marco.total.alcance).toBe(100);
    expect((await m.req('GET', '/api/metricas-conteudo?de=ontem')).status).toBe(422);
  });

  it('permissão: só quem lê conteúdo; produção não vê; Feiticeiro tem a ferramenta, outros não', async () => {
    expect((await m.req('GET', '/api/metricas-conteudo', 'dev-producao')).status).toBe(403);
    expect((await m.req('GET', '/api/metricas-conteudo', 'dev-marketing')).status).toBe(200);
    const { ferramentasDisponiveis } = await import('../src/agentes/ferramentas');
    const nomes = (g: string, p: string) =>
      ferramentasDisponiveis(g as never, p as never).map((f) => f.nome);
    expect(nomes('conteudo', 'proprietaria')).toContain('ver_metricas_conteudo');
    expect(nomes('conteudo', 'producao')).not.toContain('ver_metricas_conteudo');
    expect(nomes('financeiro', 'proprietaria')).not.toContain('ver_metricas_conteudo');
    expect(nomes('conteudo', 'proprietaria')).toContain('ver_conferencia_campanhas');
    expect(nomes('vendas', 'proprietaria')).toContain('ver_conferencia_campanhas');
    expect(nomes('financeiro', 'proprietaria')).not.toContain('ver_conferencia_campanhas');
  });
});

describe('D03 — biblioteca de materiais', () => {
  const HASH = 'a'.repeat(64);
  const mat = (extra: Record<string, unknown> = {}) => ({
    tipo: 'material',
    categoria: 'referencia',
    natureza: 'referencia',
    nome: 'Referência fictícia de embalagem',
    etiquetas: 'embalagem, pascoa',
    status: 'ativo',
    ...extra,
  });
  type Lista = { materiais: { id: string; nome: string; natureza: string; versao: number }[] };
  const lista = async (q = '') =>
    (await m.json<Lista>('GET', `/api/materiais${q}`)).corpo.materiais;

  it('só existe após a aprovação; referência e ativo aprovado são distintos', async () => {
    const g = await enviarEProcessar(m, mat());
    expect(await lista()).toHaveLength(0);
    await aprovarGrupo(m, g);
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mat({
          categoria: 'mascote',
          natureza: 'aprovado',
          nome: 'Potinho (arte oficial fictícia)',
          localizacao: 'assets/identidade-visual/referencias/04.webp',
          sha256: HASH,
          formato_arquivo: 'WEBP',
          etiquetas: 'oficial',
        }),
      ),
    );
    expect(await lista('?natureza=aprovado')).toHaveLength(1);
    expect(await lista('?natureza=referencia')).toHaveLength(1);
    expect(await lista('?categoria=mascote')).toHaveLength(1);
    expect((await lista('?busca=PASCOA'))[0]!.nome).toContain('Referência');
    expect(await lista('?busca=%25')).toHaveLength(0); // curinga não é interpretado
    expect((await m.req('GET', '/api/materiais?categoria=xyz')).status).toBe(422);
  });

  it('ativo aprovado exige localização e hash SHA-256; hash inválido é recusado', async () => {
    await expect(enviarEProcessar(m, mat({ natureza: 'aprovado' }))).rejects.toThrow(/400/);
    await expect(
      enviarEProcessar(m, mat({ natureza: 'aprovado', localizacao: 'x', sha256: 'abc' })),
    ).rejects.toThrow(/400/);
    await expect(
      m.db
        .prepare(
          `INSERT INTO materiais (id, empresa_id, categoria, natureza, nome, status, proposta_id, criado_em, atualizado_em) VALUES ('x','emp-a','arte','aprovado','n','ativo','p',1,1)`,
        )
        .run(),
    ).rejects.toThrow();
  });

  it('alteração guarda histórico imutável e destaca troca de hash de ativo aprovado', async () => {
    const aprov = mat({ natureza: 'aprovado', localizacao: 'assets/a.png', sha256: HASH });
    await aprovarGrupo(m, await enviarEProcessar(m, aprov));
    const id = (await lista())[0]!.id;
    const g = await enviarEProcessar(m, {
      ...aprov,
      material_id: id,
      versao_esperada: 1,
      sha256: 'b'.repeat(64),
    });
    expect(JSON.stringify(g.propostas)).toContain('muda o hash de um ativo aprovado');
    await aprovarGrupo(m, g);
    const det = (
      await m.json<{ versoes: { versao: number }[]; material: { versao: number } }>(
        'GET',
        `/api/materiais/${id}`,
      )
    ).corpo;
    expect(det.material.versao).toBe(2);
    expect(det.versoes.map((v) => v.versao)).toEqual([2, 1]);
    await expect(m.db.prepare('DELETE FROM materiais_historico').run()).rejects.toThrow(
      /HISTORICO_IMUTAVEL/,
    );
    const velha = await enviarEProcessar(m, { ...aprov, material_id: id, versao_esperada: 1 });
    expect(velha.propostas.some((p) => p.bloqueios.length > 0)).toBe(true);
  });

  it('vincula e desvincula de conteúdo; arquivado e inexistente são bloqueados', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, pub()));
    const cid = (await m.json<{ conteudos: { id: string }[] }>('GET', '/api/conteudos')).corpo
      .conteudos[0]!.id;
    await aprovarGrupo(m, await enviarEProcessar(m, mat()));
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, mat({ nome: 'Arquivado', status: 'arquivado' })),
    );
    const todos = await lista();
    const ativo = todos.find((x) => x.nome.startsWith('Referência'))!.id;
    const arq = todos.find((x) => x.nome === 'Arquivado')!.id;
    const vinc = (material_id: string, acao = 'vincular') => ({
      tipo: 'material_vinculo',
      conteudo_id: cid,
      material_id,
      acao,
    });
    expect(
      (await enviarEProcessar(m, vinc(arq))).propostas.some((p) => p.bloqueios.length > 0),
    ).toBe(true);
    expect(
      (await enviarEProcessar(m, vinc(crypto.randomUUID()))).propostas.some(
        (p) => p.bloqueios.length > 0,
      ),
    ).toBe(true);
    await aprovarGrupo(m, await enviarEProcessar(m, vinc(ativo)));
    expect(await lista(`?conteudo_id=${cid}`)).toHaveLength(1);
    // F03: organização por campanha/produto vem do vínculo com o conteúdo (sem tabela nova)
    expect(await lista(`?campanha_id=${cid}`)).toHaveLength(1);
    expect(await lista(`?campanha_id=${crypto.randomUUID()}`)).toHaveLength(0);
    expect(await lista(`?produto_id=${crypto.randomUUID()}`)).toHaveLength(0);
    await aprovarGrupo(m, await enviarEProcessar(m, vinc(ativo, 'desvincular')));
    expect(await lista(`?conteudo_id=${cid}`)).toHaveLength(0);
    expect(await lista()).toHaveLength(2); // o material continua na biblioteca
  });

  it('permissões; o Feiticeiro só recebe o catálogo (sem localização nem hash)', async () => {
    expect((await m.req('GET', '/api/materiais', 'dev-producao')).status).toBe(403);
    expect((await m.req('GET', '/api/materiais', 'dev-marketing')).status).toBe(200);
    const { ferramentasDisponiveis } = await import('../src/agentes/ferramentas');
    const nomes = (g: string, p: string) =>
      ferramentasDisponiveis(g as never, p as never).map((f) => f.nome);
    expect(nomes('conteudo', 'proprietaria')).toContain('listar_materiais');
    expect(nomes('conteudo', 'producao')).not.toContain('listar_materiais');
    expect(nomes('financeiro', 'proprietaria')).not.toContain('listar_materiais');
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mat({ natureza: 'aprovado', localizacao: 'assets/segredo.png', sha256: HASH }),
      ),
    );
    const f = ferramentasDisponiveis('conteudo' as never, 'proprietaria' as never).find(
      (x) => x.nome === 'listar_materiais',
    )!;
    const saida = await f.executar(
      {
        usuario: { empresaId: 'emp-a' },
        interno: async (_u: unknown, metodo: string, caminho: string) => {
          const r = await m.json('GET', caminho);
          void metodo;
          return { status: r.status, json: r.corpo };
        },
      } as never,
      {} as never,
    );
    const texto = JSON.stringify(saida);
    expect(texto).toContain('Referência fictícia');
    expect(texto).not.toContain('segredo.png');
    expect(texto).not.toContain(HASH);
  });
});

describe('metas', () => {
  it('meta personalizada: progresso só por registros aprovados; conquista ao atingir', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, meta()));
    const r0 = (
      await m.json<{ metas: { id: string; progresso_pb: number }[]; conquistas: unknown[] }>(
        'GET',
        '/api/metas',
      )
    ).corpo;
    expect(r0.metas).toHaveLength(1);
    expect(r0.metas[0]!.progresso_pb).toBe(0);
    expect(r0.conquistas).toHaveLength(0);
    const id = r0.metas[0]!.id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'meta_registro',
        meta_id: id,
        data: '2027-01-10',
        valor: 10,
        evidencia: 'Relato fictício',
      }),
    );
    const r1 = (
      await m.json<{ metas: { progresso_pb: number; atingida: boolean }[]; conquistas: unknown[] }>(
        'GET',
        '/api/metas',
      )
    ).corpo;
    expect(r1.metas[0]!.progresso_pb).toBe(10000);
    expect(r1.metas[0]!.atingida).toBe(true);
    expect(r1.conquistas).toHaveLength(1);
  });

  it('metas são exclusivas da proprietária', async () => {
    for (const u of ['dev-producao', 'dev-atendimento', 'dev-marketing'])
      expect((await m.req('GET', '/api/metas', u)).status).toBe(403);
    expect((await m.req('GET', '/api/metas', 'dona')).status).toBe(200);
  });
});

describe('ferramentas de leitura dos Guardiões (sem ampliar permissões)', () => {
  it('ver_metas só existe para guardiões com o escopo metas e só para a proprietária', async () => {
    const { ferramentasDisponiveis } = await import('../src/agentes/ferramentas');
    const nomes = (g: string, p: string) =>
      ferramentasDisponiveis(g as never, p as never).map((f) => f.nome);
    expect(nomes('vendas', 'proprietaria')).toContain('ver_metas');
    expect(nomes('conteudo', 'proprietaria')).not.toContain('ver_metas');
    for (const p of ['producao', 'atendimento', 'marketing'])
      expect(nomes('vendas', p)).not.toContain('ver_metas');
    expect(nomes('conteudo', 'proprietaria')).toContain('ver_conteudos');
    expect(nomes('conteudo', 'marketing')).toEqual([]); // sem sala do Conselho
    expect(nomes('conteudo', 'producao')).not.toContain('ver_conteudos');
  });
});

describe('gestão de usuários (configuracoes:alterar, só a proprietária, só a própria empresa)', () => {
  it('a proprietária vê usuários e perfis da PRÓPRIA empresa, sem segredos', async () => {
    const r = await m.json<{ usuarios: { identificador: string; perfil: string }[] }>(
      'GET',
      '/api/acesso/usuarios',
      'dona',
    );
    expect(r.status).toBe(200);
    const ids = r.corpo.usuarios.map((x) => x.identificador);
    expect(ids).toContain('dev-producao');
    expect(ids).not.toContain('dona-b'); // outra empresa
    expect(JSON.stringify(r.corpo)).not.toMatch(/token|hash|chave/i);
  });
  it('os demais perfis recebem 403, também com cabeçalho de perfil forjado', async () => {
    for (const u of ['dev-producao', 'dev-atendimento', 'dev-marketing'])
      expect((await m.req('GET', '/api/acesso/usuarios', u)).status).toBe(403);
    // perfil forjado por cabeçalho nunca concede acesso (a identidade vem do banco)
    const forjada = await m.req('GET', '/api/acesso/usuarios', 'dev-marketing', undefined, {
      'x-dev-perfil': 'proprietaria',
    });
    expect([401, 403]).toContain(forjada.status);
  });
});

describe('clientes e atendimento (Mensageiro: propor_cliente, só via Central)', () => {
  const cli = {
    tipo: 'cliente',
    cliente_nome: 'Cliente Fictícia',
    cliente_contato: '11 90000-0000',
    canal: 'whatsapp',
    ativo: true,
  };
  it('cliente e atendimento só existem após a aprovação; leitura restrita a clientes:ler', async () => {
    const g = await enviarEProcessar(m, cli);
    expect(g.propostas[0]!.agente_id).toBe('atendimento');
    const antes = await m.json<{ clientes: unknown[] }>('GET', '/api/clientes', 'dona');
    expect(antes.corpo.clientes).toHaveLength(0);
    await aprovarGrupo(m, g);
    const lista = (
      await m.json<{ clientes: { id: string; cliente_nome: string }[] }>(
        'GET',
        '/api/clientes',
        'dona',
      )
    ).corpo.clientes;
    expect(lista).toHaveLength(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'atendimento',
        cliente_id: lista[0]!.id,
        canal: 'whatsapp',
        data: '2027-01-10',
        observacoes: 'Pediu orçamento de bolo (registro manual)',
        cliente_mensagem_rascunho: 'Olá! Segue o orçamento.',
        status: 'aberto',
      }),
    );
    const at = await m.json<{ atendimentos: { cliente_nome: string; status: string }[] }>(
      'GET',
      '/api/atendimentos',
      'dev-atendimento',
    );
    expect(at.status).toBe(200);
    expect(at.corpo.atendimentos[0]).toMatchObject({
      cliente_nome: 'Cliente Fictícia',
      status: 'aberto',
    });
    for (const u of ['dev-producao', 'dev-marketing']) {
      expect((await m.req('GET', '/api/clientes', u)).status).toBe(403);
      expect((await m.req('GET', '/api/atendimentos', u)).status).toBe(403);
    }
  });
  it('atendimento de cliente inexistente é bloqueado; Produção não cadastra cliente', async () => {
    const g = await enviarEProcessar(m, {
      tipo: 'atendimento',
      cliente_id: 'nao-existe',
      canal: 'telefone',
      data: '2027-01-10',
      observacoes: 'x registro',
      status: 'aberto',
    });
    expect(g.propostas[0]!.bloqueios.length).toBeGreaterThan(0);
    const r = await m.req('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: cli,
    });
    expect([403, 400]).toContain(r.status);
  });
});

describe('Tábula: registro persistente da rodada', () => {
  // Abrir uma rodada exige IA habilitada (aqui, o modelo roteirizado de teste: nenhuma chamada real).
  beforeEach(async () => {
    await m.fechar();
    m = await criarMundo(
      {},
      {
        agentes: {
          config: {
            modelo: 'roteirizado-de-teste',
            limiteNeuronsDia: 1_000_000,
            limiteChamadasDia: 100,
            neuronsEntradaPorMilhao: 26_668,
            neuronsSaidaPorMilhao: 204_805,
            maxTokensSaida: 700,
            maxPassos: 5,
            formato: 'chat',
            esforco: 'low',
            timeoutMs: 45_000,
            jsonNativo: true,
            enviarEsforco: false,
            limiteNeuronsEmpresaDia: 1_000_000,
          },
          modelo: new ModeloRoteirizado([]),
          pesquisa: PesquisaIndisponivel,
        },
      },
    );
  });
  async function conversaComResposta(sala: string) {
    const c = await m.json<{ id: string }>('POST', '/api/conversas', 'dona', { sala });
    const msg = await m.json<{ mensagem_id: string }>(
      'POST',
      `/api/conversas/${c.corpo.id}/mensagens`,
      'dona',
      {
        texto: 'Pergunta da Tábula (teste)',
        chave_idempotencia: `k-${sala}`,
      },
    );
    await m.cron(3);
    return { conversa: c.corpo.id, mensagem: msg.corpo.mensagem_id };
  }
  it('abre, registra falas copiadas do servidor, conclui e só o autor lê', async () => {
    const r = await m.json<{ id: string }>('POST', '/api/tabula/rodadas', 'dona', {
      pergunta: 'Vale a pena a promoção?',
      participantes: ['financeiro', 'vendas'],
      sintese: true,
    });
    expect(r.status).toBe(201);
    const a = await conversaComResposta('financeiro');
    const f1 = await m.json('POST', `/api/tabula/rodadas/${r.corpo.id}/falas`, 'dona', {
      sala: 'financeiro',
      conversa_id: a.conversa,
      mensagem_id: a.mensagem,
    });
    expect(f1.status).toBe(201);
    // falha individual: segue sem resposta
    expect(
      (await m.json('POST', `/api/tabula/rodadas/${r.corpo.id}/falas`, 'dona', { sala: 'vendas' }))
        .status,
    ).toBe(201);
    // repetida, fora da lista e síntese sem autorização são recusadas
    expect(
      (await m.req('POST', `/api/tabula/rodadas/${r.corpo.id}/falas`, 'dona', { sala: 'vendas' }))
        .status,
    ).toBe(409);
    expect(
      (await m.req('POST', `/api/tabula/rodadas/${r.corpo.id}/falas`, 'dona', { sala: 'producao' }))
        .status,
    ).toBe(404);
    // texto vem do servidor: conversa de outra pessoa/sala errada é recusada
    expect(
      (
        await m.req('POST', `/api/tabula/rodadas/${r.corpo.id}/falas`, 'dona', {
          sala: 'planner',
          sintese: true,
          conversa_id: a.conversa,
          mensagem_id: a.mensagem,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await m.json('POST', `/api/tabula/rodadas/${r.corpo.id}/concluir`, 'dona', {
          estado: 'concluida',
        })
      ).status,
    ).toBe(200);
    const det = await m.json<{ estado: string; falas: { sala: string; estado: string }[] }>(
      'GET',
      `/api/tabula/rodadas/${r.corpo.id}`,
      'dona',
    );
    expect(det.corpo.estado).toBe('concluida');
    expect(det.corpo.falas.map((x) => x.sala)).toEqual(['financeiro', 'vendas']);
    expect(det.corpo.falas[1]!.estado).toBe('sem_resposta');
    // isolamento: outra pessoa da mesma empresa recebe 404 uniforme
    expect(
      (await m.req('GET', `/api/tabula/rodadas/${r.corpo.id}`, 'dev-proprietaria')).status,
    ).toBe(404);
  });
  it('limites: participantes repetidos, vazio e mais de 7 são recusados; Produção não abre rodada com outras salas', async () => {
    const abrir = (usuario: string, participantes: string[]) =>
      m.req('POST', '/api/tabula/rodadas', usuario, {
        pergunta: 'x',
        participantes,
        sintese: false,
      });
    expect((await abrir('dona', ['financeiro', 'financeiro'])).status).toBe(400);
    // Contrato atual da rota: 1 a 7 participantes distintos (a rodada com um só é válida).
    expect((await abrir('dona', [])).status).toBe(400);
    expect(
      (
        await abrir('dona', [
          'precificacao',
          'financeiro',
          'producao',
          'atendimento',
          'conteudo',
          'vendas',
          'planner',
          'extra',
        ])
      ).status,
    ).toBe(400);
    expect((await abrir('dev-producao', ['producao', 'financeiro'])).status).toBe(404);
    expect((await abrir('dev-marketing', ['conteudo', 'vendas'])).status).toBe(403);
  });
});

describe('Relatório financeiro', () => {
  it('só a proprietária lê; período inválido é recusado; sem dados devolve zeros', async () => {
    expect((await m.req('GET', '/api/financeiro/relatorio', 'dev-producao')).status).toBe(403);
    expect((await m.req('GET', '/api/financeiro/relatorio?de=ontem', 'dona')).status).toBe(422);
    const r = await m.json<{
      entradas_centavos: number;
      saidas_centavos: number;
      resultado_centavos: number;
    }>('GET', '/api/financeiro/relatorio?de=2020-01-01&ate=2020-01-31', 'dona');
    expect(r.status).toBe(200);
    expect(r.corpo.resultado_centavos).toBe(r.corpo.entradas_centavos - r.corpo.saidas_centavos);
  });
});

describe('Gestão da memória dos Guardiões (só as notas da própria pessoa)', () => {
  it('lista e apaga só as próprias; a nota de outra pessoa é 404 e continua existindo', async () => {
    const id = async (ident: string) =>
      (await m.db
        .prepare('SELECT id, empresa_id FROM usuarios WHERE identificador = ?')
        .bind(ident)
        .first<{ id: string; empresa_id: string }>())!;
    const dona = await id('dona');
    const outra = await id('dev-producao');
    const nota = (uid: string, empresa: string, nid: string, texto: string) =>
      m.db
        .prepare(
          'INSERT INTO agente_memorias (id, empresa_id, usuario_id, guardiao, conteudo, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind(nid, empresa, uid, 'financeiro', texto, 1)
        .run();
    await nota(dona.id, dona.empresa_id, 'mem-dona', 'Nota fictícia da proprietária');
    await nota(outra.id, outra.empresa_id, 'mem-outra', 'Nota fictícia de outra pessoa');
    const l = await m.json<{ memorias: { id: string }[] }>('GET', '/api/minha-memoria', 'dona');
    expect(l.corpo.memorias.map((x) => x.id)).toEqual(['mem-dona']);
    expect((await m.req('POST', '/api/minha-memoria/mem-outra/esquecer', 'dona')).status).toBe(404);
    expect(await m.contar('agente_memorias')).toBe(2);
    expect((await m.req('POST', '/api/minha-memoria/mem-dona/esquecer', 'dona')).status).toBe(200);
    expect(await m.contar('agente_memorias')).toBe(1);
    expect((await m.req('POST', '/api/minha-memoria/mem-dona/esquecer', 'dona')).status).toBe(404);
  });
});
