import { executarComOrcamento, ProvedorSimulado } from '@encanta/ai';
import { dataLocal, paraBase } from '@encanta/domain';
import { ConteudoEntrada, type ReceitaEntrada } from '@encanta/schemas';
import { ehPerfil, pode, type Perfil, type Permissao, type PrincipalUsuario } from '../auth/rbac';

/**
 * Isolamento financeiro (Auditoria 012): tipos de entrada que exigem permissão própria, além de
 * `entradas:criar` — vale para entrada estruturada e para texto interpretado.
 */
const TIPOS_FINANCEIROS = new Set([
  'conta_financeira',
  'saldo_inicial',
  'recebimento',
  'pagamento',
  'aporte',
  'retirada',
  'taxa',
  'reembolso',
  'transferencia',
  'conciliacao',
  'estorno_financeiro',
  'titulo',
  'parcelamento_compra',
  'renegociacao',
  'fechamento',
]);
const TIPOS_COMERCIAIS = new Set([
  'pedido',
  'venda_balcao',
  'entrega',
  'pedido_cancelamento',
  'devolucao',
]);
export function permissaoDoTipo(tipo: string): Permissao | null {
  if (['conteudo', 'metrica_conteudo', 'material', 'material_vinculo', 'social'].includes(tipo))
    return 'conteudo:ler';
  if (
    tipo === 'cliente' ||
    tipo === 'atendimento' ||
    tipo === 'pedido_cliente' ||
    tipo === 'pedido_origem' ||
    tipo === 'canal_config' ||
    tipo === 'limite_automacao' ||
    tipo === 'resposta_rapida'
  )
    return 'clientes:ler';
  if (tipo === 'meta' || tipo === 'meta_registro') return 'financeiro:ler';
  if (TIPOS_FINANCEIROS.has(tipo)) return 'financeiro:ler';
  if (TIPOS_COMERCIAIS.has(tipo)) return 'pedidos:valores';
  return null;
}
const podeTipo = (perfil: Perfil, tipo: string) => {
  const p = permissaoDoTipo(tipo);
  return !p || pode({ perfil }, p);
};
import type { Configuracao } from '../config';
import { RegistroConsumoD1 } from '../ai/registro-d1';
import { FIXTURES_SIMULADAS } from '../ai/fixtures-simuladas';
import { executarLote, guardaCondicao } from '../db/lote';
import { instrucaoEnfileirar, type Manipulador } from '../engine/tarefas';
import { auditoria } from '../central/auditar';
import { proporSocial } from '../guardioes/social';
import {
  proporInventarioAbertura,
  proporInventarioContagem,
  proporInventarioEncerramento,
} from '../guardioes/inventario';
import { persistirGrupo } from '../central/grupos';
import { ErroCentral, type PropostaRascunho } from '../central/tipos';
import { AcessoNegadoError, MemoriaEmpresa } from '../memoria/memoria';
import { salaDaEntrada, tipoPermitidoNaSala } from '../conversas/salas';
import { ContextoGuardiao, type MetaEntrada } from '../guardioes/contexto';
import { proporInsumoNovo, proporReceita } from '../guardioes/producao';
import {
  proporFicha,
  proporParametros,
  proporPreco,
  proporPrecoInsumo,
  proporComposicao,
  proporCustosCompra,
  proporPrecoProduto,
  resolverProduto,
} from '../guardioes/precificacao';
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
import {
  proporCancelamento,
  proporDevolucao,
  proporEntrega,
  proporOcorrencia,
  proporPedido,
  resolverItensPedido,
  type ItemPedidoResolvido,
} from '../guardioes/atendimento';
import {
  alocarEntrega,
  proporBaixaVenda,
  proporLiberacaoReservaPedido,
  proporReservaPedido,
} from '../guardioes/estoque-pedidos';
import { proporAjusteTitulo, proporCompra, proporTituloReceber } from '../guardioes/financeiro';
import { proporPrecoAcordado } from '../guardioes/precificacao';
import { proporCompromisso, proporEncerramentoCompromisso } from '../guardioes/compromissos';
import { proporRotina } from '../guardioes/rotinas';
import {
  proporAtendimento,
  proporPedidoCliente,
  proporPedidoOrigem,
  proporCanalConfig,
  proporLimiteAutomacao,
  proporEmpresaConfig,
  proporRespostaRapida,
  proporCliente,
  proporConteudo,
  proporMeta,
  proporMetaRegistro,
  proporMetricaConteudo,
  proporMaterial,
  proporMaterialVinculo,
} from '../guardioes/registros';
import { fimDoPeriodo, rascunhoFechamento } from '../fechamentos/servico';
import {
  proporConciliacao,
  proporContaFinanceira,
  proporEstornoFinanceiro,
  proporMovimento,
  proporParcelamentoCompra,
  proporRenegociacao,
  proporSaldoInicial,
  proporTitulo,
  proporTransferencia,
} from '../guardioes/financeiro-caixa';
import type { PedidoItemMemoria } from '../memoria/memoria';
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
  /** Mensagem de conversa tratada por um agente: não enfileira a interpretação simulada. */
  semInterpretar?: boolean;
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
  /** Instruções extras gravadas NA MESMA transação da entrada (ex.: a mensagem do Conselho). */
  extras?: (entradaId: string) => D1PreparedStatement[],
) {
  let conteudoTexto: string | null = null;
  let texto: string | null = null;
  if (pedido.tipo === 'estruturada') {
    const c = ConteudoEntrada.safeParse(pedido.conteudo);
    if (!c.success)
      throw new ErroCentral(400, 'CONTEUDO_INVALIDO', { problemas: c.error.issues.slice(0, 10) });
    if (!podeTipo(u.perfil, c.data.tipo)) throw new ErroCentral(403, 'SEM_PERMISSAO_PARA_O_TIPO');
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
    ...(pedido.semInterpretar
      ? []
      : [
          instrucaoEnfileirar(
            db,
            {
              id: crypto.randomUUID(),
              tipo: 'entrada.interpretar',
              payload: {
                entradaId: id,
                ...(pedido.corrige ? { corrige: pedido.corrige.grupoId } : {}),
              },
              chaveDedupe: `entrada:${id}`,
              empresaId: u.empresaId,
            },
            agora,
          ),
        ]),
    ...(extras ? extras(id) : []),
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
  extra: { db: D1Database; empresaId: string; agora: number; fuso: string },
) {
  const producao = new ContextoGuardiao('producao', memoria, meta);
  const plannerCtx = new ContextoGuardiao('planner', memoria, meta);
  const precificacao = new ContextoGuardiao('precificacao', memoria, meta);
  const financeiro = new ContextoGuardiao('financeiro', memoria, meta);
  const atendimento = new ContextoGuardiao('atendimento', memoria, meta);
  const conteudoCtx = new ContextoGuardiao('conteudo', memoria, meta);
  const vendasCtx = new ContextoGuardiao('vendas', memoria, meta);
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
      const compra = await proporCompra(financeiro, c, f, itens.itens, compraId, itens.bloqueios);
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
    // ---------------- Fase 02C-1 ----------------
    case 'pedido': {
      titulo = `Pedido (${c.data_pedido}, entrega ${c.data_entrega_prevista})`;
      const r = await resolverItensPedido(atendimento, c.itens);
      const pedidoId = crypto.randomUUID();
      excecoes(r.itens, rascunhos, precificacao);
      // D05: cliente cadastrado, por identificador único (nunca por semelhança de nome).
      const cadastro = c.cliente_id ? await atendimento.memoria.clientePorId(c.cliente_id) : null;
      if (c.cliente_id && !cadastro) r.bloqueios.push('Cliente inexistente nesta empresa.');
      else if (cadastro && !cadastro.ativo) r.bloqueios.push('Cliente inativo.');
      const pedido = proporPedido(
        atendimento,
        {
          id: pedidoId,
          origem: 'pedido',
          clienteId: cadastro ? c.cliente_id : undefined,
          clienteNome: c.cliente?.nome ?? (cadastro ? String(cadastro.cliente_nome) : undefined),
          clienteContato:
            c.cliente?.contato ??
            (cadastro?.cliente_contato ? String(cadastro.cliente_contato) : undefined),
          canal: c.canal,
          dataPedido: c.data_pedido,
          dataEntregaPrevista: c.data_entrega_prevista,
          modalidade: c.modalidade,
          observacoes: c.observacoes,
        },
        r.itens,
        r.bloqueios,
      );
      rascunhos.push(
        pedido,
        proporTituloReceber(
          financeiro,
          pedido.chave,
          pedidoId,
          total(r.itens),
          c.data_pedido,
          c.parcelas,
          c.data_entrega_prevista,
          c.cliente?.nome ?? (cadastro ? String(cadastro.cliente_nome) : null),
        ),
      );
      if (c.reservar && !r.bloqueios.length) {
        const reserva = await proporReservaPedido(
          producao,
          { id: pedidoId, data_entrega_prevista: c.data_entrega_prevista },
          sinteticos(r.itens),
          r.itens.map((i) => ({ pedidoItemId: i.id })),
          [],
          hoje,
          pedido.chave,
        );
        if (reserva.efeitos.length) rascunhos.push(reserva);
        else
          nota =
            'Sem lote liberado para reservar até a entrega prevista: produção necessária (nada foi reservado).';
      }
      break;
    }
    case 'venda_balcao': {
      titulo = `Venda de balcão (${c.data_efetiva})`;
      const r = await resolverItensPedido(atendimento, c.itens);
      if (c.data_efetiva > hoje)
        r.bloqueios.push('Data efetiva futura: venda de balcão só para fato já ocorrido.');
      const pedidoId = crypto.randomUUID();
      excecoes(r.itens, rascunhos, precificacao);
      const pedido = proporPedido(
        atendimento,
        {
          id: pedidoId,
          origem: 'balcao',
          clienteNome: c.cliente?.nome,
          clienteContato: c.cliente?.contato,
          canal: c.canal,
          dataPedido: c.data_efetiva,
          dataEntregaPrevista: c.data_efetiva,
          modalidade: 'retirada',
        },
        r.itens,
        r.bloqueios,
      );
      rascunhos.push(
        pedido,
        proporTituloReceber(
          financeiro,
          pedido.chave,
          pedidoId,
          total(r.itens),
          c.data_efetiva,
          undefined,
          c.data_efetiva,
          c.cliente?.nome ?? null,
        ),
      );
      const itens = sinteticos(r.itens);
      const pedidosEntrega = r.itens.map((i, k) => ({
        pedidoItemId: i.id,
        quantidade: i.q,
        lotes: c.itens[k]?.lotes,
      }));
      const a = await alocarEntrega(producao, itens, [], pedidosEntrega, c.data_efetiva);
      if (!a.problemas.length) {
        const entregaId = crypto.randomUUID();
        const baixa = proporBaixaVenda(producao, pedidoId, entregaId, c.data_efetiva, a);
        rascunhos.push(
          baixa,
          proporEntrega(
            atendimento,
            { id: pedidoId, versao: 1, estado: 'confirmado' },
            itens,
            entregaId,
            c.data_efetiva,
            c.evidencia,
            a,
            { baixaChave: baixa.chave, pedidoChave: pedido.chave },
          ),
        );
      } else
        rascunhos.push(
          await proporOcorrencia(
            atendimento,
            pedidoId,
            r.itens.map((i) => ({
              pedidoItemId: i.id,
              produtoNome: i.produtoNome,
              q: i.q,
              preco: i.preco,
            })),
            c.data_efetiva,
            c.evidencia,
            a.problemas,
            pedido.chave,
          ),
        );
      break;
    }
    case 'entrega': {
      titulo = 'Entrega de pedido';
      const pedido = await atendimento.memoria.pedido(c.pedido_id);
      if (!pedido) {
        nota = 'Pedido inexistente nesta empresa.';
        break;
      }
      if (!['confirmado', 'em_producao', 'pronto'].includes(pedido.estado)) {
        nota = `Pedido "${pedido.estado}": nada a entregar.`;
        break;
      }
      const oc = c.ocorrencia_id
        ? await atendimento.memoria.ocorrenciaEntrega(c.ocorrencia_id)
        : null;
      if (c.ocorrencia_id && (!oc || oc.pedido_id !== pedido.id || oc.estado !== 'pendente')) {
        nota = 'Ocorrência inexistente, de outro pedido ou já regularizada.';
        break;
      }
      const dataEfetiva = oc?.data_efetiva ?? c.data_efetiva;
      if (dataEfetiva > hoje) {
        nota = 'Entrega com data efetiva futura não pode ser confirmada.';
        break;
      }
      const itens = await atendimento.memoria.itensDoPedido(pedido.id);
      const solicitados =
        c.itens?.map((i) => ({
          pedidoItemId: i.pedido_item_id,
          quantidade: i.quantidade,
          lotes: i.lotes,
        })) ??
        (JSON.parse(oc!.itens) as { pedidoItemId: string; q: number }[]).map((i) => ({
          pedidoItemId: i.pedidoItemId,
          quantidade: i.q,
        }));
      const reservas = await producao.memoria.reservasAtivasDoPedido(pedido.id);
      const a = await alocarEntrega(producao, itens, reservas, solicitados, dataEfetiva);
      if (!a.problemas.length) {
        const entregaId = crypto.randomUUID();
        const baixa = proporBaixaVenda(producao, pedido.id, entregaId, dataEfetiva, a);
        rascunhos.push(
          baixa,
          proporEntrega(atendimento, pedido, itens, entregaId, dataEfetiva, c.evidencia, a, {
            baixaChave: baixa.chave,
            ocorrencia: oc ? { id: oc.id, versao: oc.versao } : undefined,
          }),
        );
      } else if (oc)
        nota = `Regularização impossível sem inventar lote ou saldo (${a.problemas.join(' | ')}). A ocorrência ${oc.id} continua PENDENTE: decida (produção/ajuste com evidência ou outra regularização).`;
      else
        rascunhos.push(
          await proporOcorrencia(
            atendimento,
            pedido.id,
            solicitados.map((s) => {
              const i = itens.find((x) => x.id === s.pedidoItemId);
              return {
                pedidoItemId: s.pedidoItemId,
                produtoNome: i?.produto_nome ?? '?',
                q: s.quantidade,
                preco: i?.preco_unitario_centavos ?? 0,
              };
            }),
            dataEfetiva,
            c.evidencia,
            a.problemas,
            null,
          ),
        );
      break;
    }
    case 'pedido_cancelamento': {
      titulo = 'Cancelamento de saldo do pedido';
      const pedido = await atendimento.memoria.pedido(c.pedido_id);
      if (!pedido) {
        nota = 'Pedido inexistente nesta empresa.';
        break;
      }
      const itens = await atendimento.memoria.itensDoPedido(pedido.id);
      const reservas = await atendimento.memoria.reservasAtivasDoPedido(pedido.id);
      const dataCancelamento = c.data_efetiva ?? hoje;
      if (dataCancelamento > hoje || dataCancelamento < pedido.data_pedido) {
        nota = 'Data efetiva do cancelamento inválida (futura ou anterior ao pedido).';
        break;
      }
      const { rascunho, reducao } = proporCancelamento(
        atendimento,
        pedido,
        itens,
        c,
        reservas,
        dataCancelamento,
      );
      rascunhos.push(rascunho);
      const ajuste = await proporAjusteTitulo(
        financeiro,
        { tipo: 'pedido', id: pedido.id },
        reducao,
        'cancelamento',
        { tipo: 'pedido', id: pedido.id },
        rascunho.chave,
        dataCancelamento,
      );
      if (ajuste) rascunhos.push(ajuste);
      break;
    }
    case 'devolucao': {
      titulo = 'Devolução';
      const d = await proporDevolucao(atendimento, c, hoje);
      rascunhos.push(d.rascunho);
      if (d.pedidoId) {
        const ajuste = await proporAjusteTitulo(
          financeiro,
          { tipo: 'pedido', id: d.pedidoId },
          d.reducao,
          'devolucao',
          { tipo: 'devolucao', id: d.devolucaoId },
          d.rascunho.chave,
          c.data_efetiva,
        );
        if (ajuste) rascunhos.push(ajuste);
      }
      break;
    }
    case 'reserva_pedido': {
      titulo = 'Reserva de produto para pedido';
      const pedido = await producao.memoria.pedido(c.pedido_id);
      if (!pedido) {
        nota = 'Pedido inexistente nesta empresa.';
        break;
      }
      const itens = await producao.memoria.itensDoPedido(pedido.id);
      const reservas = await producao.memoria.reservasAtivasDoPedido(pedido.id);
      rascunhos.push(
        await proporReservaPedido(
          producao,
          pedido,
          itens,
          c.itens.map((i) => ({ pedidoItemId: i.pedido_item_id, lotes: i.lotes })),
          reservas,
          hoje,
          null,
        ),
      );
      break;
    }
    case 'liberacao_reserva_pedido':
      titulo = 'Liberação de reserva de pedido';
      rascunhos.push(await proporLiberacaoReservaPedido(producao, c.reserva_id, c.motivo));
      break;
    // ---------------- Fase 02C-2: financeiro empresarial ----------------
    case 'conta_financeira':
      titulo = `Conta empresarial: ${c.nome}`;
      rascunhos.push(await proporContaFinanceira(financeiro, c));
      break;
    case 'saldo_inicial':
      titulo = `Saldo inicial (${c.data_referencia})`;
      rascunhos.push(await proporSaldoInicial(financeiro, c));
      break;
    case 'recebimento':
    case 'pagamento':
    case 'aporte':
    case 'retirada':
    case 'taxa':
    case 'reembolso':
      titulo = `Financeiro: ${c.tipo} (${c.data})`;
      rascunhos.push(await proporMovimento(financeiro, c));
      break;
    case 'transferencia':
      titulo = `Transferência entre contas (${c.data})`;
      rascunhos.push(await proporTransferencia(financeiro, c));
      break;
    case 'conciliacao':
      titulo = 'Conciliação';
      rascunhos.push(await proporConciliacao(financeiro, c));
      break;
    case 'estorno_financeiro':
      titulo = 'Estorno financeiro';
      rascunhos.push(await proporEstornoFinanceiro(financeiro, c, hoje));
      break;
    case 'titulo':
      titulo = `Conta a ${c.natureza}: ${c.descricao}`;
      rascunhos.push(await proporTitulo(financeiro, c));
      break;
    case 'parcelamento_compra':
      titulo = 'Parcelamento de compra';
      rascunhos.push(await proporParcelamentoCompra(financeiro, c));
      break;
    case 'renegociacao':
      titulo = 'Renegociação de título';
      rascunhos.push(await proporRenegociacao(financeiro, c, hoje));
      break;
    // ---------------- Fase 02C-3 ----------------
    case 'compromisso':
      titulo = `Compromisso: ${c.descricao}`;
      rascunhos.push(proporCompromisso(plannerCtx, c));
      break;
    case 'compromisso_conclusao':
    case 'compromisso_cancelamento':
      titulo = 'Encerramento de compromisso';
      rascunhos.push(await proporEncerramentoCompromisso(plannerCtx, c));
      break;
    case 'rotina':
      titulo = `Rotina: ${c.titulo ?? c.acao}`;
      rascunhos.push(await proporRotina(plannerCtx, c));
      break;
    case 'conteudo':
      titulo = `${c.categoria === 'campanha' ? 'Campanha' : 'Publicação'}: ${c.titulo}`;
      rascunhos.push(await proporConteudo(conteudoCtx, c));
      break;
    case 'metrica_conteudo':
      titulo = 'Métricas de conteúdo';
      rascunhos.push(await proporMetricaConteudo(conteudoCtx, c));
      break;
    case 'material':
      titulo = `Material: ${c.nome}`;
      rascunhos.push(await proporMaterial(conteudoCtx, c));
      break;
    case 'material_vinculo':
      titulo = c.acao === 'vincular' ? 'Vincular material' : 'Desvincular material';
      rascunhos.push(await proporMaterialVinculo(conteudoCtx, c));
      break;
    case 'inventario_abertura':
      titulo = 'Abertura de inventário';
      rascunhos.push(await proporInventarioAbertura(producao, c));
      break;
    case 'inventario_contagem':
      titulo = 'Contagem de inventário';
      rascunhos.push(await proporInventarioContagem(producao, c));
      break;
    case 'inventario_encerramento':
      titulo = 'Encerramento de inventário';
      rascunhos.push(...(await proporInventarioEncerramento(producao, c)));
      break;
    case 'empresa_config':
      titulo = `Configuração da empresa: ${c.dominio}`;
      rascunhos.push(await proporEmpresaConfig(plannerCtx, c));
      break;
    case 'resposta_rapida':
      titulo = `Resposta rápida: ${c.titulo ?? c.resposta_id ?? ''}`;
      rascunhos.push(await proporRespostaRapida(atendimento, c));
      break;
    case 'social':
      titulo = `Redes sociais: ${c.acao}`;
      rascunhos.push(await proporSocial(conteudoCtx, c));
      break;
    case 'receita_composicao':
      titulo = 'Receita composta (sub-receitas)';
      rascunhos.push(await proporComposicao(precificacao, c));
      break;
    case 'canal_config':
      titulo = `Configuração do canal ${c.canal}`;
      rascunhos.push(await proporCanalConfig(atendimento, c));
      break;
    case 'limite_automacao':
      titulo =
        c.acao === 'definir'
          ? 'Definir limite de sugestão automática'
          : 'Desativar sugestão automática';
      rascunhos.push(await proporLimiteAutomacao(atendimento, c));
      break;
    case 'pedido_cliente':
      titulo = 'Vincular pedido a cliente';
      rascunhos.push(await proporPedidoCliente(atendimento, c));
      break;
    case 'pedido_origem':
      titulo = 'Origem verificável do pedido';
      rascunhos.push(await proporPedidoOrigem(atendimento, c));
      break;
    case 'cliente':
      titulo = 'Cadastro de cliente';
      rascunhos.push(await proporCliente(atendimento, c));
      break;
    case 'atendimento':
      titulo = 'Registro de atendimento';
      rascunhos.push(await proporAtendimento(atendimento, c));
      break;
    case 'meta':
      titulo = `Meta: ${c.nome}`;
      rascunhos.push(await proporMeta(vendasCtx, c));
      break;
    case 'meta_registro':
      titulo = 'Progresso de meta';
      rascunhos.push(await proporMetaRegistro(vendasCtx, c));
      break;
    case 'fechamento': {
      titulo = `Fechamento ${c.periodicidade} (${c.inicio})`;
      const fim = fimDoPeriodo(c.periodicidade, c.inicio);
      const segunda = new Date(`${c.inicio}T00:00:00Z`).getUTCDay() === 1;
      if (
        (c.periodicidade === 'semanal' && !segunda) ||
        (c.periodicidade === 'mensal' && !c.inicio.endsWith('-01'))
      ) {
        nota = 'Início de período inválido: semana começa na segunda-feira; mês, no dia 01.';
        break;
      }
      if (fim >= hoje) {
        nota = 'Período ainda não encerrado: o fechamento só é preparado depois do último dia.';
        break;
      }
      const r = await rascunhoFechamento(
        financeiro,
        extra.db,
        extra.empresaId,
        { periodicidade: c.periodicidade, inicio: c.inicio, fim },
        extra.agora,
        extra.fuso,
      );
      if (r.rascunho) rascunhos.push(r.rascunho);
      else
        nota =
          r.motivo === 'SEM_FATOS'
            ? 'Período sem fatos registrados: nada a fechar.'
            : 'O último fechamento aprovado já reflete todos os fatos do período.';
      break;
    }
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
        // Texto interpretado também respeita a permissão do tipo de quem enviou.
        const autor = await db
          .prepare(
            `SELECT u.perfil FROM entradas e JOIN usuarios u ON u.id = e.autor_id AND u.empresa_id = e.empresa_id WHERE e.empresa_id = ? AND e.id = ?`,
          )
          .bind(empresaId, e.id)
          .first<{ perfil: string }>();
        if (!autor || !ehPerfil(autor.perfil) || !podeTipo(autor.perfil, conteudo.tipo)) {
          await falhar('SEM_PERMISSAO_PARA_O_TIPO');
          return;
        }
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
    // A018-02: texto enviado numa SALA só segue se o tipo interpretado é do domínio dessa sala.
    const sala = await salaDaEntrada(db, empresaId, e.id);
    if (sala !== null && !tipoPermitidoNaSala(sala, conteudo.tipo)) {
      await falhar('SALA_INCOMPATIVEL');
      return;
    }
    // C1/C2: os guardiões trabalham no contexto do PERFIL de quem originou a entrada.
    const autorDoContexto = await db
      .prepare(
        `SELECT u.perfil FROM entradas e JOIN usuarios u ON u.id = e.autor_id AND u.empresa_id = e.empresa_id WHERE e.empresa_id = ? AND e.id = ?`,
      )
      .bind(empresaId, e.id)
      .first<{ perfil: string }>();
    if (!autorDoContexto || !ehPerfil(autorDoContexto.perfil)) {
      await falhar('AUTOR_INVALIDO');
      return;
    }
    const memoria = new MemoriaEmpresa(db, empresaId).paraPerfil(autorDoContexto.perfil);
    const meta: MetaEntrada = {
      entradaId: e.id,
      correlacaoId: e.correlacao_id,
      hash: e.sha256,
      simulacao,
    };
    const hoje = await hojeDaEmpresa(db, empresaId, ctx.agora());
    const fuso =
      (
        await db
          .prepare(`SELECT fuso FROM empresas WHERE id = ?`)
          .bind(empresaId)
          .first<{ fuso: string | null }>()
      )?.fuso ?? 'America/Sao_Paulo';
    let montado: Awaited<ReturnType<typeof montarRascunhos>>;
    try {
      montado = await montarRascunhos(memoria, meta, conteudo, hoje, {
        db,
        empresaId,
        agora: ctx.agora(),
        fuso,
      });
    } catch (erro) {
      // C1: leitura fora da interseção perfil × guardião falha FECHADO, de forma visível.
      if (erro instanceof AcessoNegadoError) {
        await falhar('ESCOPO_NEGADO');
        return;
      }
      throw erro;
    }
    const { rascunhos, titulo, nota } = montado;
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

// ---------------- auxiliares da Fase 02C-1 ----------------
const total = (itens: readonly ItemPedidoResolvido[]) =>
  itens.reduce((t, i) => t + i.q * i.preco, 0);

/** Itens ainda não gravados, no formato de leitura (para alocar/reservar no mesmo grupo). */
const sinteticos = (itens: readonly ItemPedidoResolvido[]): PedidoItemMemoria[] =>
  itens.map((i) => ({
    id: i.id,
    pedido_id: '',
    ordem: i.ordem,
    produto_id: i.produtoId,
    produto_nome: i.produtoNome,
    quantidade: i.q,
    preco_unitario_centavos: i.preco,
    total_centavos: i.q * i.preco,
    entregue: 0,
    cancelado: 0,
    devolvido: 0,
  }));

/** Preço de exceção: proposta INDIVIDUAL da Precificação, da qual o pedido depende. */
function excecoes(
  itens: readonly (ItemPedidoResolvido & { motivo?: string | undefined })[],
  rascunhos: PropostaRascunho[],
  precificacao: ContextoGuardiao,
) {
  for (const i of itens)
    if (i.excecaoChave && i.precoAcordadoId)
      rascunhos.push(
        proporPrecoAcordado(precificacao, i.excecaoChave, {
          precoAcordadoId: i.precoAcordadoId,
          produtoId: i.produtoId,
          produtoNome: i.produtoNome,
          preco: i.preco,
          precoVigente: i.precoVigente,
          motivo: i.motivo,
        }),
      );
}
