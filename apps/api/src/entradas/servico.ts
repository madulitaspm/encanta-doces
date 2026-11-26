import { executarComOrcamento, ProvedorSimulado } from '@encanta/ai';
import { dataLocal, paraBase } from '@encanta/domain';
import { ConteudoEntrada, type ReceitaEntrada } from '@encanta/schemas';
import type { PrincipalUsuario } from '../auth/rbac';
import type { Configuracao } from '../config';
import { RegistroConsumoD1 } from '../ai/registro-d1';
import { FIXTURES_SIMULADAS } from '../ai/fixtures-simuladas';
import { executarLote, guardaCondicao } from '../db/lote';
import { instrucaoEnfileirar, type Manipulador } from '../engine/tarefas';
import { auditoria } from '../central/auditar';
import { persistirGrupo } from '../central/grupos';
import { ErroCentral, type PropostaRascunho } from '../central/tipos';
import { MemoriaEmpresa } from '../memoria/memoria';
import { ContextoGuardiao, type MetaEntrada } from '../guardioes/contexto';
import { proporInsumoNovo, proporReceita } from '../guardioes/producao';
import {
  proporFicha,
  proporParametros,
  proporPreco,
  proporPrecoInsumo,
  proporCustosCompra,
  proporPrecoProduto,
  resolverProduto,
} from '../guardioes/precificacao';
import { proporCompra } from '../guardioes/financeiro';
import {
  proporConfirmacaoLote,
  proporEstoqueInicial,
  proporEstorno,
  proporLiberacaoReserva,
  proporLotesCompra,
  proporMovimentoLote,
  proporParametrosInsumo,
  proporPlanejamento,
  proporRealizacao,
  proporReserva,
  resolverFornecedor,
  resolverItensCompra,
} from '../guardioes/estoque';
import { hojeDaEmpresa } from '../central/consultas';
import { consolidar } from '../guardioes/planner';

/**
 * Entrada única (Fase 02A). HTTP apenas REGISTRA e ENFILEIRA (202); a interpretação roda na
 * fila. Empresa e autoria vêm do usuário autenticado. Hash é só indício de reenvio; a
 * mesma chave de idempotência devolve a mesma entrada (reenvio confirmado).
 */
export interface PedidoEntrada {
  tipo: 'estruturada' | 'texto';
  conteudo?: unknown;
  texto?: string;
  chave_idempotencia?: string;
  /** Correção de um grupo existente: as propostas abertas dele são invalidadas. */
  corrige?: { grupoId: string; versoes: Record<string, number> };
}

async function sha256(texto: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(v);
}

export async function registrarEntrada(
  db: D1Database,
  u: PrincipalUsuario,
  pedido: PedidoEntrada,
  agora: number,
) {
  let conteudoTexto: string | null = null;
  let texto: string | null = null;
  if (pedido.tipo === 'estruturada') {
    const c = ConteudoEntrada.safeParse(pedido.conteudo);
    if (!c.success)
      throw new ErroCentral(400, 'CONTEUDO_INVALIDO', { problemas: c.error.issues.slice(0, 10) });
    conteudoTexto = canonico(c.data);
  } else {
    if (!pedido.texto?.trim() || pedido.texto.length > 20_000)
      throw new ErroCentral(400, 'TEXTO_INVALIDO');
    texto = pedido.texto.trim();
  }
  if (pedido.chave_idempotencia) {
    const existente = await db
      .prepare(
        `SELECT id, status, correlacao_id, sha256 FROM entradas WHERE empresa_id = ? AND chave_idempotencia = ?`,
      )
      .bind(u.empresaId, pedido.chave_idempotencia)
      .first<{ id: string; status: string; correlacao_id: string; sha256: string }>();
    // Chave presa ao conteúdo (Auditoria 008): reuso com conteúdo diferente é recusado.
    if (existente && existente.sha256 !== (await sha256(conteudoTexto ?? texto ?? '')))
      throw new ErroCentral(409, 'CHAVE_IDEMPOTENCIA_CONFLITANTE', { entrada_id: existente.id });
    if (existente)
      return {
        entrada_id: existente.id,
        correlacao_id: existente.correlacao_id,
        reenvio: true,
        possivel_reenvio_de: [],
      };
  }
  const hash = await sha256(conteudoTexto ?? texto ?? '');
  const anteriores = await db
    .prepare(
      `SELECT id FROM entradas WHERE empresa_id = ? AND sha256 = ? ORDER BY recebida_em LIMIT 5`,
    )
    .bind(u.empresaId, hash)
    .all<{ id: string }>();
  const id = crypto.randomUUID();
  const correlacao = crypto.randomUUID();
  const instrucoes: D1PreparedStatement[] = [];

  if (pedido.corrige) {
    // Correção: invalida as propostas abertas do grupo (com guarda de versão) e reprocessa.
    const abertas = await db
      .prepare(
        `SELECT id, versao, estado_decisao, estado_execucao FROM propostas WHERE empresa_id = ? AND grupo_id = ?
          AND (estado_decisao IN ('pendente', 'em_revisao', 'adiada') OR (estado_decisao = 'aprovada' AND estado_execucao = 'nao_iniciada'))`,
      )
      .bind(u.empresaId, pedido.corrige.grupoId)
      .all<{ id: string; versao: number }>();
    if (abertas.results.length === 0) throw new ErroCentral(409, 'GRUPO_SEM_PROPOSTAS_ABERTAS');
    for (const p of abertas.results) {
      if (pedido.corrige.versoes[p.id] !== p.versao)
        throw new ErroCentral(409, 'VERSAO_OBSOLETA', { proposta: p.id, versao_atual: p.versao });
      instrucoes.push(
        guardaCondicao(
          db,
          'correcao_versao',
          `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ?
             AND (estado_decisao IN ('pendente', 'em_revisao', 'adiada') OR (estado_decisao = 'aprovada' AND estado_execucao = 'nao_iniciada'))`,
          u.empresaId,
          p.id,
          p.versao,
        ),
        db
          .prepare(
            `UPDATE propostas SET estado_decisao = 'invalidada', versao = versao + 1, atualizado_em = ?, motivo_estado = ?
              WHERE empresa_id = ? AND id = ? AND versao = ?`,
          )
          .bind(agora, `CORRIGIDA_POR_ENTRADA:${id}`, u.empresaId, p.id, p.versao),
        db
          .prepare(
            `INSERT INTO decisoes (id, empresa_id, proposta_id, acao, usuario_id, versao_proposta, escopo, impressao, criado_em)
             VALUES (?, ?, ?, 'corrigir', ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            u.empresaId,
            p.id,
            u.id,
            p.versao,
            JSON.stringify({ entrada: id }),
            hash,
            agora,
          ),
      );
    }
  }
  instrucoes.push(
    db
      .prepare(
        `INSERT INTO entradas (id, empresa_id, tipo, texto_original, conteudo, sha256, chave_idempotencia, autor_id, recebida_em,
           simulacao, status, correlacao_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'recebida', ?)`,
      )
      .bind(
        id,
        u.empresaId,
        pedido.tipo,
        texto,
        conteudoTexto,
        hash,
        pedido.chave_idempotencia ?? null,
        u.id,
        agora,
        correlacao,
      ),
    instrucaoEnfileirar(
      db,
      {
        id: crypto.randomUUID(),
        tipo: 'entrada.interpretar',
        payload: { entradaId: id, ...(pedido.corrige ? { corrige: pedido.corrige.grupoId } : {}) },
        chaveDedupe: `entrada:${id}`,
        empresaId: u.empresaId,
      },
      agora,
    ),
    auditoria(db, {
      empresaId: u.empresaId,
      agora,
      atorTipo: 'usuario',
      atorId: u.id,
      acao: pedido.corrige ? 'entrada.correcao' : 'entrada.recebida',
      entidade: 'entradas',
      entidadeId: id,
      depois: { tipo: pedido.tipo, possivel_reenvio_de: anteriores.results.map((a) => a.id) },
    }),
  );
  const r = await executarLote(db, instrucoes);
  if (!r.ok) {
    if (r.motivo === 'RESTRICAO' || r.motivo === 'GUARDA_FALHOU')
      throw new ErroCentral(409, 'CONCORRENCIA');
    throw new Error(r.erro);
  }
  return {
    entrada_id: id,
    correlacao_id: correlacao,
    reenvio: false,
    possivel_reenvio_de: anteriores.results.map((a) => a.id),
  };
}

/**
 * Orquestração determinística (código, não um oitavo guardião):
 * Produção → Financeiro → Precificação → Planner. A proprietária não transfere dados entre agentes.
 */
async function montarRascunhos(
  memoria: MemoriaEmpresa,
  meta: MetaEntrada,
  c: ConteudoEntrada,
  hoje: string,
) {
  const producao = new ContextoGuardiao('producao', memoria, meta);
  const precificacao = new ContextoGuardiao('precificacao', memoria, meta);
  const financeiro = new ContextoGuardiao('financeiro', memoria, meta);
  const rascunhos: PropostaRascunho[] = [];
  let titulo = '';
  let nota: string | undefined;
  switch (c.tipo) {
    case 'receita': {
      titulo = `Receita: ${c.nome}`;
      const produto = await resolverProduto(precificacao, c.produto);
      if (produto.rascunho) rascunhos.push(produto.rascunho);
      const rec = await proporReceita(producao, c as ReceitaEntrada, produto.resolvido);
      rascunhos.push(...rec.rascunhos);
      nota = rec.nota;
      let ficha = null;
      if (rec.receitaChave && rec.versao && rec.versaoId && rec.receitaId) {
        const r = rascunhos.find((x) => x.chave === rec.receitaChave)!;
        const f = await proporFicha(
          precificacao,
          rec.receitaChave,
          rec.receitaId,
          rec.versaoId,
          rec.versao,
          r.expectedVersion,
        );
        rascunhos.push(f.rascunho);
        ficha = f.ficha;
      }
      if (c.preco_venda_centavos !== undefined) {
        if (!produto.resolvido)
          nota = [nota, 'Preço informado sem produto: informe o produto do cardápio.']
            .filter(Boolean)
            .join(' ');
        else
          rascunhos.push(
            await proporPreco(
              precificacao,
              produto.resolvido.id,
              produto.resolvido.chave,
              produto.versao,
              c.preco_venda_centavos,
              ficha,
            ),
          );
      }
      break;
    }
    case 'preco_insumo': {
      titulo = `Custo de insumo: ${c.insumo}`;
      const q = paraBase(c.conteudo, c.unidade);
      producao.usar('ler_receitas');
      const insumo = c.insumo_id
        ? await producao.memoria.insumoPorId(c.insumo_id)
        : await producao.memoria.insumoPorNomeOuAlias(c.insumo);
      if (insumo)
        rascunhos.push(
          await proporPrecoInsumo(precificacao, c, {
            id: insumo.id,
            dimensao: insumo.dimensao,
            chave: null,
          }),
        );
      else if (c.novo_confirmado && c.tipo_insumo && q.ok) {
        const novo = proporInsumoNovo(producao, c.insumo, c.tipo_insumo, q.valor.dimensao);
        rascunhos.push(
          novo,
          await proporPrecoInsumo(precificacao, c, {
            id: novo.objetoId,
            dimensao: q.valor.dimensao,
            chave: novo.chave,
          }),
        );
      } else
        nota = `Insumo "${c.insumo}" não encontrado: informe insumo_id, ou novo_confirmado com tipo_insumo.`;
      break;
    }
    case 'parametros':
      titulo = 'Parâmetros de custo';
      rascunhos.push(await proporParametros(precificacao, c));
      break;
    case 'preco_produto': {
      titulo = `Preço: ${c.produto}`;
      const r = await proporPrecoProduto(precificacao, c);
      if (typeof r === 'string') nota = r;
      else rascunhos.push(...r);
      break;
    }
    // ---------------- Fase 02B ----------------
    case 'fornecedor': {
      titulo = `Fornecedor: ${c.nome}`;
      const f = await resolverFornecedor(producao, c);
      if (f.rascunho) rascunhos.push(f.rascunho);
      else nota = f.bloqueio ?? `Fornecedor "${c.nome}" já cadastrado (${f.id}).`;
      break;
    }
    case 'compra': {
      titulo = `Compra: ${c.fornecedor} (${c.data_compra})`;
      const f = await resolverFornecedor(producao, {
        nome: c.fornecedor,
        id: c.fornecedor_id,
        novo_confirmado: c.novo_fornecedor_confirmado,
      });
      const itens = await resolverItensCompra(producao, c);
      if (f.bloqueio) itens.bloqueios.unshift(f.bloqueio);
      if (f.rascunho) rascunhos.push(f.rascunho);
      const compraId = crypto.randomUUID();
      const compra = await proporCompra(financeiro, c, f, itens.itens, compraId);
      compra.bloqueios.push(...itens.bloqueios);
      rascunhos.push(compra);
      // Lotes e movimentos: inseparáveis da compra. Custos: etapa separável e retomável.
      rascunhos.push(proporLotesCompra(producao, itens.itens, compra.chave, compraId));
      rascunhos.push(
        ...(await proporCustosCompra(
          precificacao,
          compra.chave,
          c.data_compra,
          c.fornecedor,
          itens.itens,
        )),
      );
      break;
    }
    case 'estoque_inicial':
      titulo = 'Contagem de estoque inicial';
      rascunhos.push(...(await proporEstoqueInicial(producao, c)));
      break;
    case 'perda':
    case 'descarte':
    case 'ajuste_positivo':
    case 'ajuste_negativo':
      titulo = `Estoque: ${c.tipo.replace('_', ' ')}`;
      rascunhos.push(await proporMovimentoLote(producao, c));
      break;
    case 'estorno':
      titulo = 'Estorno de movimento';
      rascunhos.push(await proporEstorno(producao, c));
      break;
    case 'confirmacao_lote':
      titulo = 'Validade e conservação do lote';
      rascunhos.push(await proporConfirmacaoLote(producao, c));
      break;
    case 'insumo_parametros':
      titulo = `Parâmetros do insumo: ${c.insumo}`;
      rascunhos.push(await proporParametrosInsumo(producao, c));
      break;
    case 'producao_planejada':
      titulo = `Produção planejada (${c.data})`;
      rascunhos.push(await proporPlanejamento(producao, c, hoje));
      break;
    case 'producao_realizada':
      titulo = `Produção realizada (${c.data_fabricacao})`;
      rascunhos.push(await proporRealizacao(producao, c, hoje));
      break;
    case 'reserva':
      titulo = 'Reserva de lotes para produção';
      rascunhos.push(await proporReserva(producao, c, hoje));
      break;
    case 'liberacao_reserva':
      titulo = 'Liberação de reserva';
      rascunhos.push(await proporLiberacaoReserva(producao, c));
      break;
  }
  return { rascunhos, titulo, nota };
}

export function criarManipuladorEntrada(db: D1Database, config: Configuracao): Manipulador {
  return async (ctx) => {
    const empresaId = ctx.tarefa.empresa_id;
    if (!empresaId) throw new Error('TAREFA_SEM_ESCOPO_DE_EMPRESA');
    const { entradaId, corrige } = JSON.parse(ctx.tarefa.payload) as {
      entradaId: string;
      corrige?: string;
    };
    const e = await db
      .prepare(`SELECT * FROM entradas WHERE empresa_id = ? AND id = ?`)
      .bind(empresaId, entradaId)
      .first<{
        id: string;
        tipo: string;
        conteudo: string | null;
        texto_original: string | null;
        sha256: string;
        correlacao_id: string;
        status: string;
      }>();
    if (!e || e.status !== 'recebida') return;
    const falhar = (erro: string) =>
      db
        .prepare(
          `UPDATE entradas SET status = 'falhou', erro = ? WHERE empresa_id = ? AND id = ? AND status = 'recebida'`,
        )
        .bind(erro, empresaId, e.id)
        .run();

    let conteudo: ConteudoEntrada;
    let simulacao = false;
    if (e.tipo === 'estruturada') conteudo = ConteudoEntrada.parse(JSON.parse(e.conteudo!));
    else {
      if (config.provedorIA !== 'simulado') {
        await falhar('INTERPRETACAO_INDISPONIVEL: IA desativada; use entrada estruturada.');
        return;
      }
      const agora = ctx.agora();
      try {
        const r = await executarComOrcamento(
          {
            provedor: new ProvedorSimulado(config.ambiente, FIXTURES_SIMULADAS),
            registro: new RegistroConsumoD1(db),
            orcamento: config.orcamentoIA,
            periodo: {
              dia: dataLocal(agora, config.fuso),
              mes: dataLocal(agora, config.fuso).slice(0, 7),
            },
            agora: ctx.agora,
            novoId: () => crypto.randomUUID(),
          },
          { proposito: 'extrair', entrada: e.texto_original!, maxTokensSaida: 2_000 },
        );
        conteudo = ConteudoEntrada.parse((r.resposta.conteudo as { dados: unknown }).dados);
        simulacao = true;
      } catch (erro) {
        await falhar(
          `INTERPRETACAO_FALHOU: ${erro instanceof Error ? erro.message : String(erro)}`.slice(
            0,
            500,
          ),
        );
        return;
      }
    }
    const memoria = new MemoriaEmpresa(db, empresaId);
    const meta: MetaEntrada = {
      entradaId: e.id,
      correlacaoId: e.correlacao_id,
      hash: e.sha256,
      simulacao,
    };
    const hoje = await hojeDaEmpresa(db, empresaId, ctx.agora());
    const { rascunhos, titulo, nota } = await montarRascunhos(memoria, meta, conteudo, hoje);
    const planner = new ContextoGuardiao('planner', memoria, meta);
    const consolidado = consolidar(planner, rascunhos, titulo || 'Entrada');
    let revisaoDe: Record<string, string> | undefined;
    if (corrige) {
      const antigas = await db
        .prepare(`SELECT id, action_type FROM propostas WHERE empresa_id = ? AND grupo_id = ?`)
        .bind(empresaId, corrige)
        .all<{ id: string; action_type: string }>();
      revisaoDe = {};
      for (const r of rascunhos) {
        const a = antigas.results.find(
          (x) =>
            x.action_type === r.actionType ||
            (x.action_type.startsWith('receita.') && r.actionType.startsWith('receita.')),
        );
        if (a) revisaoDe[r.chave] = a.id;
      }
    }
    await persistirGrupo(db, {
      empresaId,
      correlacaoId: e.correlacao_id,
      entradaId: e.id,
      titulo: consolidado.titulo,
      perguntas: nota ? [nota, ...consolidado.perguntas] : consolidado.perguntas,
      rascunhos,
      ...(revisaoDe ? { revisaoDe } : {}),
      agora: ctx.agora(),
    });
    await db
      .prepare(
        `UPDATE entradas SET status = 'processada', simulacao = ? WHERE empresa_id = ? AND id = ? AND status = 'recebida'`,
      )
      .bind(simulacao ? 1 : 0, empresaId, e.id)
      .run();
  };
}
