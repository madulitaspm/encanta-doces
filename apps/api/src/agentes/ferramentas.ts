import { z } from 'zod';
import { ConteudoEntrada } from '@encanta/schemas';
import { GUARDIOES, type EscopoLeitura, type IdGuardiao } from '@encanta/guardians';
import type { Perfil, PrincipalUsuario } from '../auth/rbac';
import { escopoPermitidoAoPerfil } from '../protecao/escopos';
import { TIPOS_POR_SALA, tipoPermitidoNaSala } from '../conversas/salas';
import { podeNaSala } from '../conversas/servico';
import type { PesquisaExterna } from './pesquisa';
import { buscarMetodos, ESPECIALIDADES } from '../conhecimento/marketing';

/**
 * Ferramentas dos agentes. REGRA: o modelo nunca toca o banco. Cada ferramenta de LEITURA é uma
 * rota GET da própria API executada COMO A PESSOA que conversa (mesma autenticação, RBAC, projeção
 * de saída N4/N6, `no-store`, controles C1–C11). Antes de cada execução o servidor confere:
 *   1. a ferramenta existe e está na lista do guardião (escopos do guardião);
 *   2. o escopo é permitido ao PERFIL da pessoa (C1: guardião ∩ perfil);
 *   3. os argumentos passam no esquema (zod, estrito);
 *   4. e só então a rota é chamada, onde o RBAC e a projeção voltam a valer (defesa em camadas).
 * Cálculos usam as rotas determinísticas existentes; PROPOSTAS entram como entrada estruturada na
 * Central (nada é gravado direto). O texto devolvido ao modelo é DADO NÃO CONFIÁVEL.
 */
export type TipoFerramenta =
  | 'leitura'
  | 'calculo'
  | 'proposta'
  | 'guardiao'
  | 'memoria'
  | 'pesquisa';

export interface ExecutorInterno {
  (
    usuario: PrincipalUsuario,
    metodo: 'GET' | 'POST',
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; json: unknown }>;
}

export interface ContextoFerramenta {
  usuario: PrincipalUsuario;
  guardiao: IdGuardiao;
  interno: ExecutorInterno;
  pesquisa: PesquisaExterna;
  /** Só para testes: substitui a lista (padrão VAZIA) de Guardiões que podem pesquisar na internet. */
  guardioesComPesquisa?: readonly IdGuardiao[];
  /** Chave estável para idempotência de propostas (resposta + ordem da chamada). */
  chaveBase: string;
  lembrar: (nota: string) => Promise<void>;
  consultarGuardiao: (alvo: IdGuardiao, pergunta: string) => Promise<string | ParecerDelegado>;
  somenteLeitura?: boolean;
  bloquearConsulta?: boolean;
}

export interface ParecerDelegado {
  guardiao: IdGuardiao;
  execucao: string;
  estado: 'respondida' | 'esclarecimento';
  resposta: string;
  fontes: string[];
}

export interface DefinicaoFerramenta {
  nome: string;
  tipo: TipoFerramenta;
  descricao: string;
  /** Quem pode: guardiões que têm ALGUM destes escopos (e a pessoa também). `null` = sem escopo. */
  escopos: readonly EscopoLeitura[] | null;
  /** Se presente, só estes perfis recebem a ferramenta (além da regra de escopos). */
  soPerfis?: readonly Perfil[];
  /** Se presente, só estes guardiões recebem a ferramenta (além da regra de escopos). */
  soGuardioes?: readonly IdGuardiao[];
  /** `true`: o guardião (e a pessoa) precisam de TODOS os escopos, não só de um (C1 estrito). */
  exigeTodos?: boolean;
  parametros: z.ZodTypeAny;
  /** Forma dos parâmetros para o prompt (texto curto). */
  forma: string;
  executar: (ctx: ContextoFerramenta, args: never) => Promise<unknown>;
}

export type ResultadoFerramenta =
  | { estado: 'ok'; dados: unknown; resumo: string; entradaId?: string }
  | { estado: 'negada' | 'erro' | 'indisponivel'; dados: { erro: string }; resumo: string };

const id = z.string().trim().min(1).max(64);
const busca = z.string().trim().min(1).max(100).optional();
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const vazio = z.object({}).strict();

const qs = (o: Record<string, string | undefined>): string => {
  const p = Object.entries(o).filter((e): e is [string, string] => e[1] !== undefined);
  return p.length ? `?${new URLSearchParams(p).toString()}` : '';
};

/** Dica curta para o modelo corrigir a chamada (os erros mais comuns observados com o modelo real). */
export const dicaDeErro = (ferramenta: string, status: number): string => {
  if (status !== 404 && status !== 400) return '';
  const base =
    ferramenta === 'ver_receita'
      ? ': use o campo "id" da RECEITA devolvido por listar_receitas (não o produto_id nem o id da versão)'
      : ferramenta === 'calcular_ficha_tecnica'
        ? ': use "versao_vigente_id" devolvido por listar_receitas'
        : ': confira o id (use o campo "id" devolvido pela listagem correspondente)';
  return base;
};

const rota = (
  nome: string,
  descricao: string,
  escopos: readonly EscopoLeitura[],
  parametros: z.ZodTypeAny,
  forma: string,
  caminho: (a: never) => string,
): DefinicaoFerramenta => ({
  nome,
  tipo: 'leitura',
  descricao,
  escopos,
  parametros,
  forma,
  executar: async (ctx, a) => {
    const r = await ctx.interno(ctx.usuario, 'GET', caminho(a));
    if (r.status !== 200)
      throw new ErroFerramenta(
        r.status === 403 ? 'negada' : 'erro',
        `HTTP ${r.status}${dicaDeErro(nome, r.status)}`,
      );
    return r.json;
  },
});

export class ErroFerramenta extends Error {
  constructor(
    readonly estado: 'negada' | 'erro' | 'indisponivel',
    mensagem: string,
  ) {
    super(mensagem);
  }
}

const FERRAMENTAS: readonly DefinicaoFerramenta[] = [
  rota(
    'ver_produtos',
    'Produtos do cardápio pelo NOME (busca parcial), com o preço de venda vigente se você puder vê-lo e o id exigido por simular_promocao. Leitura.',
    ['cardapio'],
    z.object({ busca }).strict(),
    '{"busca"?: parte do nome do produto}',
    (a: { busca?: string }) => `/api/memoria/produtos${qs({ busca: a.busca })}`,
  ),
  rota(
    'ver_conteudos',
    'Lista o calendário editorial: publicações e campanhas planejadas (título, plataforma, formato, data prevista, situação). Somente leitura; nada é publicado.',
    ['conteudo'],
    vazio,
    '{}',
    () => '/api/conteudos',
  ),
  rota(
    'ver_social',
    'Redes (simuladas): publicações por estado, próximas, mensagens novas e sugestões automáticas. Não publica nem atribui vendas. Leitura.',
    ['conteudo'],
    vazio,
    '{}',
    () => '/api/social/painel',
  ),
  {
    // F05: AUTORIZADA pela proprietária (rodada final, 2026-12-08): só o Estrategista (`vendas`).
    // Usa a rota de leitura existente; a permissão `financeiro:ler` da pessoa continua valendo no servidor.
    ...rota(
      'ver_inteligencia_comercial',
      'Inteligência comercial calculada pelo servidor (sem IA): combos, venda cruzada, recompra, ritmo × meta, estoque × margem e campanhas. Cada bloco separa o COMPROVADO (pedido com origem registrada), a ESTIMATIVA e a CORRELAÇÃO (coincidência de datas, nunca conversão provada). Leitura.',
      ['vendas'],
      z
        .object({
          inicio: data.optional(),
          fim: data.optional(),
          janela: z.number().int().min(1).max(31).optional(),
        })
        .strict(),
      '{"inicio"?: AAAA-MM-DD, "fim"?: AAAA-MM-DD, "janela"?: dias 1-31}',
      (a: { inicio?: string; fim?: string; janela?: number }) =>
        `/api/comercial/inteligencia${qs({ inicio: a.inicio, fim: a.fim, janela: a.janela === undefined ? undefined : String(a.janela) })}`,
    ),
    soGuardioes: ['vendas'],
  },
  rota(
    'ver_conferencia_campanhas',
    'Conferência feita pelo servidor: campanha × meta × resultados informados, com sinais do que falta. Nunca atribui vendas à campanha. Leitura.',
    ['conteudo', 'campanhas'],
    vazio,
    '{}',
    () => '/api/campanhas/conferencia',
  ),
  rota(
    'ver_metricas_conteudo',
    'Métricas MANUAIS de conteúdo/campanha (alcance, visualizações, curtidas, comentários, compartilhamentos, conversões), somadas pelo sistema. Campo vazio = não informado, nunca zero. Leitura.',
    ['conteudo'],
    z
      .object({
        conteudo_id: id.optional(),
        campanha_id: id.optional(),
        plataforma: z.string().trim().min(1).max(60).optional(),
        de: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        ate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        agrupar: z.enum(['conteudo', 'campanha', 'plataforma', 'periodo']).optional(),
      })
      .strict(),
    '{"conteudo_id"?, "campanha_id"?, "plataforma"?, "de"?: AAAA-MM-DD, "ate"?, "agrupar"?: conteudo|campanha|plataforma|periodo}',
    (a: Record<string, string | undefined>) => `/api/metricas-conteudo${qs(a)}`,
  ),
  {
    nome: 'listar_materiais',
    tipo: 'leitura',
    descricao:
      'Biblioteca de materiais (logos, fotos, artes, mascotes): nome, categoria, REFERÊNCIA ou ATIVO APROVADO, etiquetas. Só o catálogo, sem abrir arquivos.',
    escopos: ['conteudo'],
    parametros: z
      .object({
        busca: z.string().trim().min(1).max(100).optional(),
        categoria: z.string().trim().min(1).max(40).optional(),
        natureza: z.enum(['referencia', 'aprovado']).optional(),
        conteudo_id: id.optional(),
      })
      .strict(),
    forma: '{"busca"?, "categoria"?, "natureza"?: referencia|aprovado, "conteudo_id"?}',
    executar: async (ctx, a: Record<string, string | undefined>) => {
      const r = await ctx.interno(
        ctx.usuario,
        'GET',
        `/api/materiais${qs({ ...a, status: 'ativo' })}`,
      );
      if (r.status !== 200)
        throw new ErroFerramenta(
          r.status === 403 ? 'negada' : 'erro',
          `HTTP ${r.status}${dicaDeErro('listar_materiais', r.status)}`,
        );
      const lista = (r.json as { materiais?: Record<string, unknown>[] }).materiais ?? [];
      // Projeção: o Guardião não recebe localização do arquivo nem hash (sem acesso a arquivos).
      return {
        materiais: lista.map((m) => ({
          id: m.id,
          nome: m.nome,
          categoria: m.categoria,
          natureza: m.natureza,
          etiquetas: m.etiquetas,
          formato_arquivo: m.formato_arquivo,
          descricao: m.descricao,
        })),
      };
    },
  },
  rota(
    'ver_metas',
    'Lista as metas com o progresso e as conquistas CALCULADOS pelo sistema a partir de resultados registrados. Somente leitura; use estes números, nunca invente progresso.',
    ['metas'],
    vazio,
    '{}',
    () => '/api/metas',
  ),
  rota(
    'listar_receitas',
    'Lista as receitas cadastradas (nome, versão).',
    ['receitas'],
    z.object({ busca }).strict(),
    '{"busca"?: texto}',
    (a: { busca?: string }) => `/api/memoria/receitas${qs({ busca: a.busca })}`,
  ),
  rota(
    'ver_receita',
    'Detalha uma receita: versões, itens e fichas técnicas já calculadas.',
    ['receitas'],
    z.object({ id }).strict(),
    '{"id": id da receita}',
    (a: { id: string }) => `/api/memoria/receitas/${encodeURIComponent(a.id)}`,
  ),
  rota(
    'listar_insumos',
    'Lista os insumos (ingredientes e embalagens) cadastrados.',
    ['receitas'],
    z.object({ busca }).strict(),
    '{"busca"?: texto}',
    (a: { busca?: string }) => `/api/memoria/insumos${qs({ busca: a.busca })}`,
  ),
  rota(
    'ver_estoque',
    'Resume o estoque por item (saldo, reservado, disponível).',
    ['estoque'],
    vazio,
    '{}',
    () => '/api/estoque',
  ),
  rota(
    'listar_lotes',
    'Lista os lotes de estoque (insumos e produtos) com validade e saldo.',
    ['lotes'],
    vazio,
    '{}',
    () => '/api/estoque/lotes',
  ),
  rota(
    'listar_compras',
    'Lista as compras registradas.',
    ['compras'],
    vazio,
    '{}',
    () => '/api/compras',
  ),
  rota(
    'listar_fornecedores',
    'Lista os fornecedores cadastrados.',
    ['fornecedores'],
    vazio,
    '{}',
    () => '/api/fornecedores',
  ),
  rota(
    'listar_producoes',
    'Lista as produções registradas.',
    ['producao'],
    vazio,
    '{}',
    () => '/api/producoes',
  ),
  rota(
    'listar_pedidos',
    'Lista os pedidos (os dados de cliente só aparecem a quem tem permissão).',
    ['pedidos'],
    vazio,
    '{}',
    () => '/api/pedidos',
  ),
  rota(
    'ver_pedido',
    'Detalha um pedido: itens, entregas, situação.',
    ['pedidos'],
    z.object({ id }).strict(),
    '{"id": id do pedido}',
    (a: { id: string }) => `/api/pedidos/${encodeURIComponent(a.id)}`,
  ),
  rota(
    'ver_contas',
    'Lista as contas financeiras da empresa com saldo.',
    ['financeiro'],
    vazio,
    '{}',
    () => '/api/financeiro/contas',
  ),
  rota(
    'ver_titulos',
    'Lista contas a pagar e a receber (títulos).',
    ['financeiro'],
    vazio,
    '{}',
    () => '/api/financeiro/titulos',
  ),
  rota(
    'ver_movimentos_financeiros',
    'Lista os movimentos financeiros recentes.',
    ['financeiro'],
    vazio,
    '{}',
    () => '/api/financeiro/movimentos',
  ),
  rota(
    'ver_lucro_produtos',
    'Q7 por produto: custo, margem de contribuição, lucro, equilíbrio hipotético, ranking histórico e parâmetros faltantes; "indisponivel" = falta dado, nunca zero.',
    ['custos'],
    z.object({}).strict(),
    '{}',
    () => '/api/precificacao/lucro',
  ),
  rota(
    'ver_indicadores',
    'Indicadores gerenciais de um período (faturamento, caixa, margem quando houver).',
    ['financeiro', 'vendas'],
    z.object({ inicio: data, fim: data }).strict(),
    '{"inicio": "AAAA-MM-DD", "fim": "AAAA-MM-DD"}',
    (a: { inicio: string; fim: string }) =>
      `/api/indicadores${qs({ inicio: a.inicio, fim: a.fim })}`,
  ),
  // D08 (autorizada em 03/12/2026): leitura restrita de clientes. O escopo `clientes` pertence só ao
  // Mensageiro; a rota ainda exige `clientes:ler` da pessoa (interseção guardião ∩ perfil).
  rota(
    'listar_clientes',
    'Clientes (busca pelo nome), para evitar duplicidade; nunca unifique por semelhança de nome. Leitura.',
    ['clientes'],
    z.object({ busca: busca }).strict(),
    '{"busca"?: parte do nome}',
    (a: { busca?: string }) => `/api/clientes${qs({ busca: a.busca })}`,
  ),
  rota(
    'listar_atendimentos',
    'Histórico de atendimentos (de um cliente, se informar cliente_id). Leitura.',
    ['clientes'],
    z.object({ cliente_id: id.optional() }).strict(),
    '{"cliente_id"?: id do cliente}',
    (a: { cliente_id?: string }) => `/api/atendimentos${qs({ cliente_id: a.cliente_id })}`,
  ),
  rota(
    'ver_inventario',
    'Inventário físico: lista ou, com id, retrato, contagens e divergências. Lote não contado não é zero.',
    ['producao'],
    z.object({ inventario_id: id.optional() }).strict(),
    '{"inventario_id"?: id}',
    (a: { inventario_id?: string }) =>
      a.inventario_id
        ? `/api/estoque/inventarios/${encodeURIComponent(a.inventario_id)}`
        : '/api/estoque/inventarios',
  ),
  rota(
    'ver_respostas_rapidas',
    'Modelos de resposta. Sem id lista; com resposta_id (+cliente_id/pedido_id) devolve o rascunho preenchido. Nada é enviado.',
    ['clientes'],
    z
      .object({ resposta_id: id.optional(), cliente_id: id.optional(), pedido_id: id.optional() })
      .strict(),
    '{"resposta_id"?: id, "cliente_id"?: id, "pedido_id"?: id}',
    (a: { resposta_id?: string; cliente_id?: string; pedido_id?: string }) =>
      a.resposta_id
        ? `/api/respostas-rapidas/${encodeURIComponent(a.resposta_id)}/preparar${qs({ cliente_id: a.cliente_id, pedido_id: a.pedido_id })}`
        : '/api/respostas-rapidas',
  ),
  rota(
    'ver_canais',
    'Canais (tom, horário, mensagens padrão, orientações) para os rascunhos; nada é enviado. Sem configuração: diga que falta.',
    ['clientes'],
    vazio,
    '{}',
    () => '/api/canais',
  ),
  rota(
    'ver_historico_cliente',
    'Histórico de UM cliente: pedidos, atendimentos e recompra (intervalo médio). Leitura.',
    ['clientes'],
    z.object({ cliente_id: id }).strict(),
    '{"cliente_id": id do cliente}',
    (a: { cliente_id: string }) => `/api/clientes/${encodeURIComponent(a.cliente_id)}/historico`,
  ),
  {
    nome: 'ver_fechamentos',
    tipo: 'leitura',
    descricao:
      'Fechamentos semanais/mensais APROVADOS. Sem "id" lista; com "id" traz só as seções da sua especialidade: "aprovado" (imutável) e "complemento_operacional" (calculado depois). Com "comparar_com" compara 2 fechamentos (cálculo do servidor). Ausente = pendência, nunca zero. Leitura.',
    escopos: ['financeiro', 'vendas', 'producao', 'estoque'],
    soPerfis: ['proprietaria'],
    // Fechamento é leitura de gestão: Financeiro, Vendas, Planner (visão geral) e Produção (só o
    // complemento operacional do seu domínio).
    soGuardioes: ['financeiro', 'vendas', 'planner', 'producao'],
    parametros: z.object({ id: id.optional(), comparar_com: id.optional() }).strict(),
    forma: '{"id"?: id, "comparar_com"?: id do fechamento-base}',
    executar: async (ctx, a: { id?: string; comparar_com?: string }) => {
      const leitura = GUARDIOES[ctx.guardiao].leitura as readonly string[];
      const get = async (caminho: string) => {
        const r = await ctx.interno(ctx.usuario, 'GET', caminho);
        if (r.status !== 200)
          throw new ErroFerramenta(r.status === 403 ? 'negada' : 'erro', `HTTP ${r.status}`);
        return r.json as Record<string, unknown>;
      };
      if (!a.id) {
        const l = (await get('/api/fechamentos')) as { fechamentos?: Record<string, unknown>[] };
        return {
          fechamentos: (l.fechamentos ?? []).map((f) => ({
            id: f.id,
            periodicidade: f.periodicidade,
            inicio: f.inicio,
            fim: f.fim,
            numero: f.numero,
            completo: f.completo === 1 || f.completo === true,
            pendencias: Array.isArray(f.pendencias) ? f.pendencias.length : 0,
          })),
        };
      }
      const eid = encodeURIComponent(a.id);
      if (a.comparar_com) {
        if (!leitura.includes('financeiro') && !leitura.includes('vendas'))
          throw new ErroFerramenta('negada', 'comparação fora da sua leitura');
        return get(
          `/api/fechamentos-comparar?base=${encodeURIComponent(a.comparar_com)}&atual=${eid}`,
        );
      }
      const f = (await get(`/api/fechamentos/${eid}`)) as { fechamento: Record<string, unknown> };
      const op = (await get(`/api/fechamentos/${eid}/operacao`)) as Record<string, unknown>;
      return projetarFechamento(leitura, f.fechamento, op);
    },
  },
  rota(
    'listar_compromissos',
    'Lista compromissos e prazos (tarefas, entregas, obrigações).',
    ['prazos', 'combinados'],
    vazio,
    '{}',
    () => '/api/compromissos',
  ),
  rota(
    'ver_alertas_de_prazo',
    'Alertas de prazos e compromissos.',
    ['prazos'],
    z.object({ dominio: z.enum(['compromisso', 'financeiro', 'validade']).optional() }).strict(),
    '{"dominio"?: "compromisso"|"financeiro"|"validade"}',
    (a: { dominio?: string }) => `/api/alertas/prazos${qs({ dominio: a.dominio })}`,
  ),
  rota(
    'ver_alertas_de_estoque',
    'Alertas de validade e de estoque mínimo.',
    ['estoque', 'lotes'],
    vazio,
    '{}',
    () => '/api/alertas',
  ),
  {
    nome: 'calcular_ficha_tecnica',
    tipo: 'calculo',
    descricao:
      'Calcula (sem gravar) a ficha técnica de uma versão de receita pelo código determinístico: custo, custo unitário e o que falta informar. O modelo NUNCA faz a conta.',
    escopos: ['receitas', 'custos'],
    // C1 estrito: ficha técnica mostra custos; só quem tem receitas E custos (Precificação).
    exigeTodos: true,
    parametros: z.object({ versao_id: id }).strict(),
    forma: '{"versao_id": id da versão (campo versao_vigente_id da receita)}',
    executar: async (ctx, a: { versao_id: string }) => {
      const r = await ctx.interno(ctx.usuario, 'POST', '/api/calculos/ficha', {
        versao_id: a.versao_id,
      });
      if (r.status !== 200)
        throw new ErroFerramenta(
          r.status === 403 ? 'negada' : 'erro',
          `HTTP ${r.status}${dicaDeErro('calcular_ficha_tecnica', r.status)}`,
        );
      return r.json;
    },
  },
  {
    nome: 'simular_promocao',
    tipo: 'calculo',
    descricao:
      'Simula (sem gravar) o efeito de uma promoção no resultado pelo código determinístico.',
    escopos: ['custos', 'vendas'],
    parametros: z
      .object({
        produto_id: id,
        preco_promocional_centavos: z.number().int().nonnegative().max(100_000_000),
        quantidade: z.number().int().positive().max(100_000),
      })
      .strict(),
    forma: '{"produto_id": id, "preco_promocional_centavos": inteiro, "quantidade": inteiro}',
    executar: async (ctx, a: object) => {
      const r = await ctx.interno(ctx.usuario, 'POST', '/api/simulacoes/promocao', a);
      if (r.status !== 200)
        throw new ErroFerramenta(r.status === 403 ? 'negada' : 'erro', `HTTP ${r.status}`);
      return r.json;
    },
  },
  {
    nome: 'propor_entrada',
    tipo: 'proposta',
    descricao:
      'Encaminha à Central uma entrada ESTRUTURADA (ex.: pedido, compra, produção, recebimento, receita, compromisso, fornecedor). NADA é gravado: o servidor valida e a proprietária decide. Use só dados informados ou consultados; faltou dado, peça esclarecimento.',
    escopos: null,
    parametros: z.object({ conteudo: z.record(z.unknown()) }).strict(),
    forma: '{"conteudo": {"tipo": "...", ...campos do tipo}}',
    executar: async (ctx, a: { conteudo: Record<string, unknown> }) => {
      const tipo = a.conteudo['tipo'];
      if (typeof tipo !== 'string' || !tipoPermitidoNaSala(ctx.guardiao, tipo))
        throw new ErroFerramenta('negada', 'tipo de entrada fora do domínio deste guardião');
      const r = await ctx.interno(ctx.usuario, 'POST', '/api/entradas', {
        tipo: 'estruturada',
        conteudo: a.conteudo,
        chave_idempotencia: `agente:${ctx.chaveBase}:${await resumoCurto(JSON.stringify(a.conteudo))}`,
      });
      if (r.status === 403)
        throw new ErroFerramenta('negada', 'sem permissão para este tipo de entrada');
      if (r.status !== 202 && r.status !== 200)
        throw new ErroFerramenta(
          'erro',
          `o servidor recusou o conteúdo (HTTP ${r.status}): ${JSON.stringify(r.json).slice(0, 400)}` +
            (camposDoTipo(tipo)
              ? ` | campos válidos do tipo "${tipo}": ${camposDoTipo(tipo)}`
              : ''),
        );
      return r.json;
    },
  },
  {
    nome: 'consultar_guardiao',
    tipo: 'guardiao',
    descricao:
      'Pede a opinião de OUTRO guardião (responde dentro do que a pessoa pode ver). Limite por conversa; sem encadeamento.',
    escopos: null,
    parametros: z
      .object({
        guardiao: z.enum([
          'precificacao',
          'financeiro',
          'producao',
          'atendimento',
          'conteudo',
          'vendas',
          'planner',
        ]),
        pergunta: z.string().trim().min(3).max(600),
      })
      .strict(),
    forma: '{"guardiao": id, "pergunta": texto}',
    executar: async (ctx, a: { guardiao: IdGuardiao; pergunta: string }) => {
      if (a.guardiao === ctx.guardiao)
        throw new ErroFerramenta('negada', 'não consulte a si mesmo');
      const parecer = await ctx.consultarGuardiao(a.guardiao, a.pergunta);
      return typeof parecer === 'string' ? { resposta: parecer } : parecer;
    },
  },
  {
    nome: 'consultar_metodo',
    tipo: 'calculo',
    descricao:
      'Método de marketing (texto, oferta, objeção, recompra). Só método; fatos vêm das consultas.',
    escopos: null,
    soGuardioes: ['conteudo', 'vendas', 'atendimento', 'planner'],
    parametros: z
      .object({
        tarefa: z.string().trim().min(3).max(200),
        especialidade: z.enum(ESPECIALIDADES).optional(),
      })
      .strict(),
    forma: '{"tarefa": texto}',
    executar: async (
      ctx,
      a: { tarefa: string; especialidade?: (typeof ESPECIALIDADES)[number] },
    ) => {
      const achados = buscarMetodos(ctx.guardiao, a.tarefa, {
        ...(a.especialidade ? { especialidade: a.especialidade } : {}),
      });
      if (!achados.length)
        return { metodos: [], aviso: 'nenhum método específico; use o bom senso e as consultas' };
      return {
        metodos: achados.map((c) => ({ especialidade: c.id, titulo: c.titulo, metodo: c.texto })),
      };
    },
  },
  {
    nome: 'lembrar',
    tipo: 'memoria',
    descricao:
      'Guarda uma nota curta na SUA memória (só desta pessoa) para conversas futuras, quando ela pedir explicitamente.',
    escopos: null,
    parametros: z.object({ nota: z.string().trim().min(3).max(500) }).strict(),
    forma: '{"nota": texto curto}',
    executar: async (ctx, a: { nota: string }) => {
      await ctx.lembrar(a.nota);
      return { guardado: true };
    },
  },
  {
    nome: 'pesquisar_web',
    tipo: 'pesquisa',
    descricao:
      'Pesquisa externa (internet). Se estiver indisponível, a resposta diz isso: nunca invente resultados.',
    escopos: null,
    parametros: z.object({ consulta: z.string().trim().min(3).max(200) }).strict(),
    forma: '{"consulta": texto}',
    executar: async (ctx, a: { consulta: string }) => {
      // Defesa em profundidade: mesmo chamada direta respeita a lista de Guardiões autorizados.
      if (!(ctx.guardioesComPesquisa ?? GUARDIOES_COM_PESQUISA).includes(ctx.guardiao))
        throw new ErroFerramenta(
          'negada',
          'a pesquisa externa não está autorizada a este guardião',
        );
      const r = await ctx.pesquisa.buscar(a.consulta);
      if (!r.disponivel) throw new ErroFerramenta('indisponivel', r.motivo);
      return r;
    },
  },
];

async function resumoCurto(t: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(h)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * PREPARADA, NÃO AUTORIZADA (aguarda aprovação expressa da proprietária): `ver_rotinas`, para o Sábio do
 * Tempo e da Memória (`planner`). Fica FORA de `FERRAMENTAS` (o catálogo autorizado não muda) e nenhum
 * Guardião a recebe. Para autorizar: registrar em docs/DECISIONS.md, incluir esta definição em `FERRAMENTAS`
 * com `soGuardioes: ['planner']` e atualizar os testes de catálogo. Leitura da rota `/api/rotinas`
 * (`alertas:ler`, já exigida do servidor); nenhuma permissão nova.
 */
export const FERRAMENTA_PREPARADA_ROTINAS: DefinicaoFerramenta = rota(
  'ver_rotinas',
  'Rotinas recorrentes (tarefas e lembretes) e as ocorrências dos próximos dias, calculadas pelo servidor: hoje, atrasadas e previstas. Só leitura; nada é criado nem concluído.',
  ['prazos'],
  z.object({ data: data.optional(), dias: z.number().int().min(1).max(60).optional() }).strict(),
  '{"data"?: AAAA-MM-DD, "dias"?: 1-60}',
  (a: { data?: string; dias?: number }) =>
    `/api/rotinas${qs({ data: a.data, dias: a.dias === undefined ? undefined : String(a.dias) })}`,
);

export const TODAS_AS_FERRAMENTAS = FERRAMENTAS;

/**
 * DECISÃO PENDENTE (B05): quais Guardiões podem pesquisar na internet NÃO foi aprovado pela
 * proprietária. Enquanto não houver decisão registrada em docs/DECISIONS.md, a lista é VAZIA: a
 * ferramenta `pesquisar_web` fica indisponível para os sete Guardiões, mesmo com o provedor ligado.
 * Não é configurável por variável de ambiente de propósito (só muda por código revisado).
 */
export const GUARDIOES_COM_PESQUISA: readonly IdGuardiao[] = [];

/**
 * Argumentos como vão para o REGISTRO de auditoria. A consulta de `pesquisar_web` nunca é gravada
 * (pode conter dado privado, mesmo recusada): só tamanho e hash curto, em qualquer estado.
 */
export async function argumentosParaRegistro(nome: string, args: unknown): Promise<unknown> {
  if (nome === 'pesquisar_web') {
    const q =
      args && typeof args === 'object' ? (args as Record<string, unknown>)['consulta'] : null;
    return typeof q === 'string'
      ? { consulta_ref: await resumoCurto(q), tamanho: q.length }
      : { consulta_ref: null };
  }
  if (nome === 'consultar_guardiao' && args && typeof args === 'object') {
    const a = args as Record<string, unknown>;
    const destino = Object.keys(GUARDIOES).find((id) => id === a.guardiao) ?? null;
    return { destino };
  }
  // Argumentos de ferramentas podem conter notas excluíveis, PII, segredos ou texto de propostas.
  return undefined;
}

/** Ferramentas que o guardião pode usar PARA ESTA PESSOA (guardião ∩ perfil, C1). */
export function ferramentasDisponiveis(
  guardiao: IdGuardiao,
  perfil: Perfil,
  comPesquisa: readonly IdGuardiao[] = GUARDIOES_COM_PESQUISA,
): DefinicaoFerramenta[] {
  // D1: quem não conversa com este guardião (sala fora do perfil) não recebe ferramenta alguma.
  if (!podeNaSala(perfil, guardiao)) return [];
  const leitura = GUARDIOES[guardiao].leitura;
  return FERRAMENTAS.filter((f) => {
    if (f.soPerfis && !f.soPerfis.includes(perfil)) return false;
    if (f.soGuardioes && !f.soGuardioes.includes(guardiao)) return false;
    if (f.escopos !== null) {
      const ok = (e: EscopoLeitura) => leitura.includes(e) && escopoPermitidoAoPerfil(perfil, e);
      return f.exigeTodos ? f.escopos.every(ok) : f.escopos.some(ok);
    }
    // Sem escopo de leitura: depende de haver o que fazer.
    if (f.nome === 'propor_entrada') {
      const t = TIPOS_POR_SALA[guardiao];
      return t === 'todos' || t.length > 0;
    }
    if (f.nome === 'pesquisar_web') return comPesquisa.includes(guardiao);
    if (f.nome === 'consultar_guardiao') return guardioesConsultaveis(perfil, guardiao).length > 0;
    return true;
  });
}

/** Guardiões que a pessoa pode consultar: só os das salas a que o perfil tem acesso (D1). */
export const guardioesConsultaveis = (perfil: Perfil, de: IdGuardiao): IdGuardiao[] =>
  (Object.keys(GUARDIOES) as IdGuardiao[]).filter((g) => g !== de && podeNaSala(perfil, g));

const SECOES_FINANCEIRAS = [
  'faturamento',
  'caixa',
  'contas_a_receber',
  'contas_a_pagar',
  'despesas_competencia_centavos',
  'nao_alocado',
  'resultado',
] as const;
const SECOES_VENDAS = ['faturamento', 'relatado', 'previsao', 'pedidos_no_corte', 'metas'] as const;

/**
 * D13: projeta o fechamento para UM guardião, só com as seções compatíveis com a sua leitura.
 * Financeiro enxerga o resultado financeiro completo; vendas, só faturamento/pedidos; produção e
 * estoque, só o complemento operacional do seu domínio. O resultado aprovado (imutável) é sempre
 * separado do complemento operacional (calculado depois, fora do aprovado).
 */
export function projetarFechamento(
  leitura: readonly string[],
  f: Record<string, unknown>,
  op: Record<string, unknown>,
): Record<string, unknown> {
  const snap = (f.snapshot ?? {}) as Record<string, unknown>;
  const fin = leitura.includes('financeiro');
  const ven = leitura.includes('vendas');
  const secoes: readonly string[] = fin ? SECOES_FINANCEIRAS : ven ? SECOES_VENDAS : [];
  const aprovado: Record<string, unknown> = {};
  for (const k of secoes) if (k in snap) aprovado[k] = snap[k];
  const pend = (Array.isArray(f.pendencias) ? f.pendencias : []) as string[];
  const visiveis = pend.filter((p) => (fin ? true : ven ? p.startsWith('OCORRENCIA_') : false));
  const pode = {
    producao: leitura.includes('producao'),
    estoque: leitura.includes('estoque') || leitura.includes('lotes'),
    compras: leitura.includes('compras'),
  };
  const comp: Record<string, unknown> = {};
  for (const k of ['producao', 'estoque', 'compras'] as const)
    if (pode[k] && op[k] != null) comp[k] = op[k];
  const pendOp = ((Array.isArray(op.pendencias) ? op.pendencias : []) as string[]).filter(
    (p) =>
      (p.startsWith('PRODUCAO_') && pode.producao) || (p.startsWith('ESTOQUE_') && pode.estoque),
  );
  return {
    periodo: { inicio: f.inicio, fim: f.fim, tipo: f.periodicidade },
    versao: f.numero,
    aprovado: {
      fonte: 'fechamento aprovado e imutável (revisões criam nova versão)',
      completo: f.completo === 1 || f.completo === true,
      ...aprovado,
      pendencias: visiveis,
    },
    complemento_operacional: {
      fonte:
        'calculado depois, fora do fechamento aprovado; lotes (validade e saldo) refletem a situação atual',
      ...comp,
      pendencias: pendOp,
    },
  };
}

const LIMITE_DADOS = 4_500;

/** Decimal exato (sem ponto flutuante) de `n / 10^escala`, com vírgula e sem zeros à direita. */
const decimal = (n: number, escala: number): string => {
  const neg = n < 0;
  const abs = Math.abs(Math.trunc(n));
  const f = 10 ** escala;
  const inteiro = Math.floor(abs / f);
  const resto = String(abs % f)
    .padStart(escala, '0')
    .replace(/0+$/, '');
  return `${neg ? '-' : ''}${inteiro.toLocaleString('pt-BR')}${resto ? `,${resto}` : ''}`;
};
/** Milésimos da unidade-base → texto pronto com unidade: massa (g→kg a partir de 1 kg), volume (ml→l) e unidades. */
export function textoDeMilesimos(milesimos: number, dimensao: string): string | null {
  if (!Number.isFinite(milesimos)) return null;
  if (dimensao === 'unidade') return `${decimal(milesimos, 3)} un`;
  if (dimensao === 'massa')
    return Math.abs(milesimos) >= 1_000_000
      ? `${decimal(milesimos, 6)} kg`
      : `${decimal(milesimos, 3)} g`;
  if (dimensao === 'volume')
    return Math.abs(milesimos) >= 1_000_000
      ? `${decimal(milesimos, 6)} l`
      : `${decimal(milesimos, 3)} ml`;
  return null;
}

/**
 * Acrescenta, SEM remover nada, `<campo>_legivel` ("2 kg", "10 un") a todo campo `*_milesimos` cuja
 * dimensão se conhece (campo `dimensao` do próprio objeto ou o cadastro do insumo) e `insumo_nome` quando
 * só há o id. Conta determinística no servidor: o modelo só copia o texto pronto.
 */
export function legibilizar(
  v: unknown,
  insumos: ReadonlyMap<string, { nome: string; dimensao: string }> = new Map(),
  prof = 0,
): unknown {
  if (Array.isArray(v)) return v.map((x) => legibilizar(x, insumos, prof + 1));
  if (!v || typeof v !== 'object' || prof > 8) return v;
  const o = v as Record<string, unknown>;
  const idInsumo =
    typeof o['insumo_id'] === 'string'
      ? o['insumo_id']
      : o['item_tipo'] === 'insumo' && typeof o['item_id'] === 'string'
        ? o['item_id']
        : undefined;
  const cad = idInsumo ? insumos.get(idInsumo) : undefined;
  const dimensao = typeof o['dimensao'] === 'string' ? o['dimensao'] : cad?.dimensao;
  const saida: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) {
    saida[k] = legibilizar(x, insumos, prof + 1);
    if (k.endsWith('_milesimos') && typeof x === 'number' && dimensao) {
      const t = textoDeMilesimos(x, dimensao);
      if (t) saida[`${k.slice(0, -'_milesimos'.length)}_legivel`] = t;
    }
  }
  if (cad && typeof o['insumo_nome'] !== 'string') saida['insumo_nome'] = cad.nome;
  return saida;
}

/** Leituras de estoque que só trazem o id do insumo: buscam nome e dimensão no cadastro (só com o escopo `receitas`). */
const COM_CADASTRO_DE_INSUMOS = new Set(['ver_estoque', 'listar_lotes', 'ver_alertas_de_estoque']);
async function cadastroDeInsumos(
  ctx: ContextoFerramenta,
): Promise<ReadonlyMap<string, { nome: string; dimensao: string }>> {
  const vazio = new Map<string, { nome: string; dimensao: string }>();
  if (
    !(GUARDIOES[ctx.guardiao].leitura as readonly string[]).includes('receitas') ||
    !escopoPermitidoAoPerfil(ctx.usuario.perfil, 'receitas')
  )
    return vazio;
  try {
    const r = await ctx.interno(ctx.usuario, 'GET', '/api/memoria/insumos');
    const lista = (r.json as { insumos?: { id: string; nome: string; dimensao: string }[] })
      ?.insumos;
    if (r.status !== 200 || !Array.isArray(lista)) return vazio;
    return new Map(lista.map((i) => [i.id, { nome: i.nome, dimensao: i.dimensao }]));
  } catch {
    return vazio;
  }
}

/**
 * Enxuga o resultado enviado ao modelo SEM mudar o significado de nenhum campo: textos longos são
 * cortados e listas grandes mostram os primeiros itens e quantos faltam. `null` (valor desconhecido)
 * e listas vazias ("nada faltando") são preservados — nunca viram ausência nem zero.
 */
export function compactarDados(v: unknown, prof = 0): unknown {
  if (typeof v === 'string') return v.length > 300 ? `${v.slice(0, 300)}…` : v;
  if (Array.isArray(v)) {
    const itens = v.slice(0, 40).map((x) => compactarDados(x, prof + 1));
    return v.length > 40 ? [...itens, { _itens_omitidos: v.length - 40 }] : itens;
  }
  if (v && typeof v === 'object' && prof < 8)
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).map(([k, x]) => [
        k,
        compactarDados(x, prof + 1),
      ]),
    );
  return v;
}

/** Campos de um tipo de entrada (nomes apenas; `?` = opcional) para o modelo corrigir uma proposta recusada. */
export function camposDoTipo(tipo: unknown): string | null {
  if (typeof tipo !== 'string') return null;
  const opcoes = (
    ConteudoEntrada as unknown as {
      _def: { schema: { options: { shape: Record<string, z.ZodTypeAny> }[] } };
    }
  )._def.schema.options;
  const o = opcoes.find(
    (x) => (x.shape['tipo'] as { value?: unknown } | undefined)?.value === tipo,
  );
  if (!o) return null;
  return Object.entries(o.shape)
    .filter(([k]) => k !== 'tipo')
    .map(([k, v]) => (v.isOptional() ? `${k}?` : k))
    .join(', ')
    .slice(0, 700);
}

/** Executa UMA ferramenta com todas as conferências do servidor. Nunca lança: devolve o estado. */
export async function executarFerramenta(
  ctx: ContextoFerramenta,
  nome: string,
  argsBrutos: unknown,
): Promise<ResultadoFerramenta> {
  const disponiveis = ferramentasDisponiveis(
    ctx.guardiao,
    ctx.usuario.perfil,
    ctx.guardioesComPesquisa,
  );
  const def = disponiveis.find((f) => f.nome === nome);
  if (
    !def ||
    (ctx.somenteLeitura && def.tipo !== 'leitura' && def.tipo !== 'calculo') ||
    (ctx.bloquearConsulta && def.tipo === 'guardiao')
  )
    return {
      estado: 'negada',
      dados: { erro: 'ferramenta inexistente ou não autorizada para este guardião e esta pessoa' },
      resumo: def ? `Tentativa negada: ${def.nome}` : 'Ferramenta não catalogada.',
    };
  const a = def.parametros.safeParse(argsBrutos ?? {});
  if (!a.success)
    return {
      estado: 'erro',
      dados: {
        erro: `argumentos inválidos para ${nome}: ${a.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ')}`,
      },
      resumo: `Argumentos inválidos em ${nome}`,
    };
  try {
    const bruto = await def.executar(ctx, a.data as never);
    const dados =
      def.tipo === 'leitura'
        ? legibilizar(
            bruto,
            COM_CADASTRO_DE_INSUMOS.has(def.nome) ? await cadastroDeInsumos(ctx) : undefined,
          )
        : bruto;
    const compacto = compactarDados(dados);
    let texto = JSON.stringify(compacto);
    let enviado: unknown = compacto;
    if (texto.length > LIMITE_DADOS) {
      enviado = {
        truncado: true,
        aviso: 'resultado muito grande; peça um recorte menor',
        inicio: texto.slice(0, LIMITE_DADOS),
      };
      texto = JSON.stringify(enviado);
    }
    const entradaId =
      def.tipo === 'proposta' &&
      typeof dados === 'object' &&
      dados !== null &&
      typeof (dados as Record<string, unknown>)['entrada_id'] === 'string'
        ? ((dados as Record<string, unknown>)['entrada_id'] as string)
        : undefined;
    return {
      estado: 'ok',
      dados: enviado,
      resumo: resumoDe(def, a.data),
      ...(entradaId ? { entradaId } : {}),
    };
  } catch (e) {
    if (e instanceof ErroFerramenta)
      return { estado: e.estado, dados: { erro: e.message }, resumo: `${def.nome}: ${e.estado}` };
    return {
      estado: 'erro',
      dados: { erro: 'falha ao executar a ferramenta' },
      resumo: `${def.nome}: erro`,
    };
  }
}

const resumoDe = (f: DefinicaoFerramenta, a: unknown): string => {
  // A consulta externa nunca entra no resumo de auditoria (ver `argumentosParaRegistro`).
  if (f.tipo === 'pesquisa') return `Pesquisou: ${f.nome} (consulta não registrada)`;
  const base = {
    leitura: 'Consultou',
    calculo: 'Calculou',
    proposta: 'Encaminhou à Central',
    guardiao: 'Consultou o guardião',
    memoria: 'Guardou na memória',
    pesquisa: 'Pesquisou',
  }[f.tipo];
  if (f.tipo === 'guardiao' && a && typeof a === 'object' && 'guardiao' in a)
    return `${base}: ${GUARDIOES[a.guardiao as IdGuardiao].titulo}`;
  return `${base}: ${f.nome}`;
};
