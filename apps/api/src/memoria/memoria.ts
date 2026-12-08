import { GUARDIOES, type EscopoLeitura, type IdGuardiao } from '@encanta/guardians';
import {
  fracao,
  normalizarNome,
  POLITICA_PROVISORIA,
  variacaoCustoPb,
  type Qualidade,
} from '@encanta/domain';
import type { Perfil } from '../auth/rbac';
import {
  escopoPermitidoAoPerfil,
  excecaoDeOperacao,
  type OperacaoComExcecao,
} from '../protecao/escopos';
import { removerCampos } from '../protecao/filtro';
import { politicaDoPerfil, semRestricao } from '../protecao/politica';

/**
 * Memória empresarial COMPARTILHADA pelos sete guardiões (Fase 02A).
 * - Toda consulta é restrita à empresa do contexto autenticado (nunca ao payload).
 * - Guardiões só leem escopos da sua configuração (acesso mínimo por função — p.29).
 * - Somente leitura: gravações ocorrem apenas pela execução de propostas aprovadas.
 */
export type Leitor = { tipo: 'usuario' } | { tipo: 'guardiao'; id: IdGuardiao };

export class AcessoNegadoError extends Error {
  constructor(
    readonly guardiao: string,
    readonly escopo: EscopoLeitura,
  ) {
    super(`Guardião ${guardiao} não pode ler o escopo "${escopo}"`);
  }
}

export interface InsumoMemoria {
  id: string;
  nome: string;
  nome_normalizado: string;
  tipo: 'ingrediente' | 'embalagem';
  dimensao: 'massa' | 'volume' | 'unidade';
  versao: number;
}

export interface PrecoInsumoMemoria {
  id: string;
  insumo_id: string;
  preco_centavos: number;
  conteudo_milesimos: number;
  dimensao: 'massa' | 'volume' | 'unidade';
  data_referencia: string;
  qualidade: Qualidade;
  fornecedor_texto: string | null;
  registrado_em: number;
}

interface PrecoComFornecedor extends PrecoInsumoMemoria {
  fornecedor_id: string | null;
  fornecedor_nome: string | null;
}

export interface VersaoMemoria {
  id: string;
  receita_id: string;
  numero: number;
  preparo: string | null;
  preparo_qualidade: string;
  rendimento_unidades: number | null;
  rendimento_qualidade: string;
  tempo_minutos: number | null;
  tempo_qualidade: string;
  perda_pb: number | null;
  perda_qualidade: string;
  energia_centavos: number | null;
  energia_qualidade: string;
  embalagem_dispensada: number;
  status: string;
  criada_em: number;
}

export interface ItemMemoria {
  insumo_id: string;
  ordem: number;
  quantidade_milesimos: number;
  dimensao: 'massa' | 'volume' | 'unidade';
  insumo_tipo: 'ingrediente' | 'embalagem';
  insumo_nome: string;
}

export interface ReceitaMemoria {
  id: string;
  nome: string;
  produto_id: string | null;
  versao: number;
  versao_vigente_id: string | null;
}

export interface ParametrosMemoria {
  id: string;
  numero: number;
  valor_hora_centavos: number | null;
  taxa_percentual_pb: number | null;
  tarifa_fixa_centavos: number | null;
  provisorio: number;
  imposto_pb: number | null;
  criterio_rateio: 'por_unidade' | 'por_hora' | 'percentual_receita' | null;
  unidades_mes: number | null;
  horas_mes: number | null;
  limite_alerta_pb: number;
  /** JSON validado na entrada: [{id, nome, valorMensalCentavos, jaContadaNoCusto}]. */
  despesas_fixas: string;
}

export class MemoriaEmpresa {
  constructor(
    private readonly db: D1Database,
    readonly empresaId: string,
    private readonly leitor: Leitor = { tipo: 'usuario' },
    /** Perfil de quem originou o contexto (C1/C2); ausente = contexto de sistema sem restrição. */
    private readonly perfilDoContexto?: Perfil,
    private readonly interseccaoDeEscopos = false,
    /** Operação nomeada em curso (só ela pode usar uma exceção de C1). */
    private readonly operacao?: OperacaoComExcecao,
  ) {}

  /** Memória no contexto de quem originou a entrada: guardiões herdam as restrições do PERFIL. */
  paraPerfil(perfil: Perfil): MemoriaEmpresa {
    return new MemoriaEmpresa(this.db, this.empresaId, this.leitor, perfil, false);
  }

  /**
   * Visão da mesma memória para um guardião, com seus escopos.
   * C1: escopos = os do guardião ∩ os permitidos ao perfil do contexto, para TODOS os guardiões
   * (exceções só por operação nomeada: `paraOperacao`).
   * C2: para perfil restrito, toda leitura passa pela remoção dos campos protegidos ANTES de
   * entrar no contexto do guardião (mesma lista da proteção de saída).
   */
  paraGuardiao(id: IdGuardiao): MemoriaEmpresa {
    return this.protegida(
      new MemoriaEmpresa(
        this.db,
        this.empresaId,
        { tipo: 'guardiao', id },
        this.perfilDoContexto,
        this.perfilDoContexto !== undefined,
      ),
    );
  }

  /**
   * Habilita UMA exceção nomeada do C1 (ex.: `ficha_tecnica`) para os leitores que a declaram.
   * Sem exceção cadastrada para (perfil, guardião, operação, escopo), nada muda.
   */
  paraOperacao(operacao: OperacaoComExcecao): MemoriaEmpresa {
    return this.protegida(
      new MemoriaEmpresa(
        this.db,
        this.empresaId,
        this.leitor,
        this.perfilDoContexto,
        this.interseccaoDeEscopos,
        operacao,
      ),
    );
  }

  /** C2: para perfil restrito, envolve a visão para remover campos protegidos de toda leitura. */
  private protegida(visao: MemoriaEmpresa): MemoriaEmpresa {
    if (!this.perfilDoContexto) return visao;
    const politica = politicaDoPerfil(this.perfilDoContexto);
    if (semRestricao(politica)) return visao;
    return new Proxy(visao, {
      get(alvo, prop) {
        const v: unknown = Reflect.get(alvo, prop, alvo);
        if (typeof v !== 'function') return v;
        return (...args: unknown[]) => {
          const r: unknown = (v as (...a: unknown[]) => unknown).apply(alvo, args);
          return r instanceof Promise
            ? r.then((x) => removerCampos(x, politica))
            : removerCampos(r, politica);
        };
      },
    });
  }

  private exigir(escopo: EscopoLeitura, operacao?: OperacaoComExcecao): void {
    if (this.leitor.tipo !== 'guardiao') return;
    if (!GUARDIOES[this.leitor.id].leitura.includes(escopo))
      throw new AcessoNegadoError(this.leitor.id, escopo);
    if (
      this.interseccaoDeEscopos &&
      this.perfilDoContexto &&
      !escopoPermitidoAoPerfil(this.perfilDoContexto, escopo) &&
      !(
        operacao !== undefined &&
        operacao === this.operacao &&
        excecaoDeOperacao(this.perfilDoContexto, this.leitor.id, operacao, escopo)
      )
    )
      throw new AcessoNegadoError(this.leitor.id, escopo);
  }

  // ---------- insumos (escopo: receitas) ----------
  async insumoPorNomeOuAlias(nome: string): Promise<InsumoMemoria | null> {
    this.exigir('receitas');
    const n = normalizarNome(nome);
    return this.db
      .prepare(
        `SELECT i.id, i.nome, i.nome_normalizado, i.tipo, i.dimensao, i.versao FROM insumos i
          WHERE i.empresa_id = ?1 AND (i.nome_normalizado = ?2 OR i.id IN
            (SELECT a.insumo_id FROM insumo_aliases a WHERE a.empresa_id = ?1 AND a.alias_normalizado = ?2))
          LIMIT 1`,
      )
      .bind(this.empresaId, n)
      .first<InsumoMemoria>();
  }

  async insumoPorId(id: string): Promise<InsumoMemoria | null> {
    this.exigir('receitas');
    return this.db
      .prepare(
        `SELECT id, nome, nome_normalizado, tipo, dimensao, versao FROM insumos WHERE empresa_id = ? AND id = ?`,
      )
      .bind(this.empresaId, id)
      .first<InsumoMemoria>();
  }

  /** Candidatos semelhantes (palavras em comum) — nunca usados para mesclar automaticamente. */
  async insumosSemelhantes(nome: string, limite = 5): Promise<InsumoMemoria[]> {
    this.exigir('receitas');
    const palavras = normalizarNome(nome)
      .split(' ')
      .filter((p) => p.length >= 3);
    if (palavras.length === 0) return [];
    const r = await this.db
      .prepare(
        `SELECT id, nome, nome_normalizado, tipo, dimensao, versao FROM insumos WHERE empresa_id = ?
          AND (${palavras.map(() => `(' ' || nome_normalizado || ' ') LIKE ?`).join(' OR ')})
          ORDER BY nome_normalizado LIMIT ?`,
      )
      .bind(this.empresaId, ...palavras.map((p) => `% ${p} %`), limite)
      .all<InsumoMemoria>();
    return r.results;
  }

  async listarInsumos(busca?: string): Promise<InsumoMemoria[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT id, nome, nome_normalizado, tipo, dimensao, versao FROM insumos
          WHERE empresa_id = ? AND (?2 IS NULL OR nome_normalizado LIKE ?2) ORDER BY nome_normalizado LIMIT 200`,
      )
      .bind(this.empresaId, busca ? `%${normalizarNome(busca)}%` : null)
      .all<InsumoMemoria>();
    return r.results;
  }

  async aliasesDoInsumo(insumoId: string): Promise<string[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT alias_normalizado FROM insumo_aliases WHERE empresa_id = ? AND insumo_id = ? ORDER BY 1`,
      )
      .bind(this.empresaId, insumoId)
      .all<{ alias_normalizado: string }>();
    return r.results.map((x) => x.alias_normalizado);
  }

  // ---------- custos (escopo: custos) ----------
  async historicoPrecos(insumoId: string) {
    this.exigir('custos');
    const r = await this.db
      .prepare(
        `SELECT p.id, p.insumo_id, p.preco_centavos, p.conteudo_milesimos, p.dimensao,
                p.data_referencia, p.qualidade, p.fornecedor_texto, p.registrado_em,
                f.id AS fornecedor_id, f.nome AS fornecedor_nome
           FROM precos_insumo p
           LEFT JOIN compra_itens i ON i.empresa_id = p.empresa_id AND i.id = p.compra_item_id
           LEFT JOIN compras c ON c.empresa_id = i.empresa_id AND c.id = i.compra_id
           LEFT JOIN fornecedores f ON f.empresa_id = c.empresa_id AND f.id = c.fornecedor_id
          WHERE p.empresa_id = ? AND p.insumo_id = ?
          ORDER BY p.data_referencia, p.registrado_em, p.id`,
      )
      .bind(this.empresaId, insumoId)
      .all<PrecoComFornecedor>();
    const anterior = new Map<string, PrecoComFornecedor>();
    return r.results
      .map((preco) => {
        // Uma referência manual não identifica um fornecedor cadastrado. Compare somente compras
        // confirmadas do mesmo fornecedor e na mesma dimensão, mesmo se o tamanho do pacote variar.
        const chave =
          preco.fornecedor_id && preco.qualidade === 'confirmado'
            ? JSON.stringify([preco.fornecedor_id, preco.dimensao])
            : null;
        const base = chave === null ? undefined : anterior.get(chave);
        if (chave !== null) anterior.set(chave, preco);
        const variacao_pb = base
          ? variacaoCustoPb(
              fracao(base.preco_centavos, base.conteudo_milesimos),
              fracao(preco.preco_centavos, preco.conteudo_milesimos),
              POLITICA_PROVISORIA,
            )
          : null;
        // Preço unitário normalizado (milésimos de centavo por g, mL ou unidade): arredondamento
        // meio-para-cima, calculado só aqui (sem ponto flutuante). Permite comparar pacotes diferentes.
        const conteudo = BigInt(preco.conteudo_milesimos);
        const preco_unitario_milicentavos =
          conteudo > 0n
            ? Number((BigInt(preco.preco_centavos) * 2_000_000n + conteudo) / (2n * conteudo))
            : null;
        return { ...preco, variacao_pb, preco_unitario_milicentavos };
      })
      .reverse();
  }

  /**
   * Preço usado em cálculo enquanto Q7 (política de custo) não é decidida: o de data de
   * referência mais recente. É uma PREMISSA PROVISÓRIA registrada em toda ficha.
   */
  async precoMaisRecente(insumoId: string): Promise<PrecoInsumoMemoria | null> {
    // Exceção de C1 por OPERAÇÃO (`ficha_tecnica`): só o preço mais recente, nunca o histórico.
    this.exigir('custos', 'ficha_tecnica');
    return this.db
      .prepare(
        `SELECT id, insumo_id, preco_centavos, conteudo_milesimos, dimensao, data_referencia, qualidade,
                fornecedor_texto, registrado_em
           FROM precos_insumo WHERE empresa_id = ? AND insumo_id = ?
          ORDER BY data_referencia DESC, registrado_em DESC, id DESC LIMIT 1`,
      )
      .bind(this.empresaId, insumoId)
      .first<PrecoInsumoMemoria>();
  }

  /**
   * Q7: custo médio ponderado do estoque (lotes com saldo e custo de compra conhecido) e custo
   * de reposição (preço mais recente). Exceção de C1 por OPERAÇÃO (`ficha_tecnica`).
   * `semCusto` conta lotes com saldo cujo custo não é conhecido (não entram na média; nunca zero).
   */
  async custoMedioDoEstoque(insumoId: string): Promise<{
    lotes: { saldo: bigint; precoTotalCentavos: bigint; quantidadeCompra: bigint }[];
    semCusto: number;
  }> {
    this.exigir('custos', 'ficha_tecnica');
    const r = await this.db
      .prepare(
        `SELECT l.saldo_milesimos AS saldo, ci.preco_total_centavos AS preco, ci.quantidade_milesimos AS qtd
           FROM lotes l LEFT JOIN compra_itens ci ON ci.id = l.compra_item_id AND ci.empresa_id = l.empresa_id
          WHERE l.empresa_id = ? AND l.insumo_id = ? AND l.item_tipo = 'insumo' AND l.saldo_milesimos > 0
            AND l.estado IN ('disponivel', 'bloqueado') ORDER BY l.id LIMIT 500`,
      )
      .bind(this.empresaId, insumoId)
      .all<{ saldo: number; preco: number | null; qtd: number | null }>();
    const lotes: { saldo: bigint; precoTotalCentavos: bigint; quantidadeCompra: bigint }[] = [];
    let semCusto = 0;
    for (const x of r.results) {
      if (x.preco === null || x.qtd === null) semCusto += 1;
      else
        lotes.push({
          saldo: BigInt(x.saldo),
          precoTotalCentavos: BigInt(x.preco),
          quantidadeCompra: BigInt(x.qtd),
        });
    }
    return { lotes, semCusto };
  }

  /**
   * Parâmetros usados SÓ pela ficha técnica (valor da hora). Não devolve taxa nem tarifa de venda.
   * Exceção de C1 por OPERAÇÃO (`ficha_tecnica`).
   */
  async parametrosDaFicha(): Promise<Pick<
    ParametrosMemoria,
    'id' | 'numero' | 'valor_hora_centavos' | 'provisorio'
  > | null> {
    this.exigir('custos', 'ficha_tecnica');
    return this.db
      .prepare(
        `SELECT id, numero, valor_hora_centavos, provisorio FROM parametros_custo WHERE empresa_id = ? AND vigente = 1`,
      )
      .bind(this.empresaId)
      .first<Pick<ParametrosMemoria, 'id' | 'numero' | 'valor_hora_centavos' | 'provisorio'>>();
  }

  async parametrosVigentes(): Promise<ParametrosMemoria | null> {
    this.exigir('custos');
    return this.db
      .prepare(
        `SELECT id, numero, valor_hora_centavos, taxa_percentual_pb, tarifa_fixa_centavos, provisorio,
                imposto_pb, criterio_rateio, unidades_mes, horas_mes, limite_alerta_pb, despesas_fixas
           FROM parametros_custo WHERE empresa_id = ? AND vigente = 1`,
      )
      .bind(this.empresaId)
      .first<ParametrosMemoria>();
  }

  // ---------- receitas (escopo: receitas) ----------
  async receitaPorId(id: string): Promise<ReceitaMemoria | null> {
    this.exigir('receitas');
    return this.db
      .prepare(
        `SELECT id, nome, produto_id, versao, versao_vigente_id FROM receitas WHERE empresa_id = ? AND id = ?`,
      )
      .bind(this.empresaId, id)
      .first<ReceitaMemoria>();
  }

  async listarReceitas(busca?: string): Promise<ReceitaMemoria[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT id, nome, produto_id, versao, versao_vigente_id FROM receitas
          WHERE empresa_id = ? AND (?2 IS NULL OR nome_normalizado LIKE ?2) ORDER BY nome_normalizado, id LIMIT 200`,
      )
      .bind(this.empresaId, busca ? `%${normalizarNome(busca)}%` : null)
      .all<ReceitaMemoria>();
    return r.results;
  }

  async versao(versaoId: string): Promise<VersaoMemoria | null> {
    this.exigir('receitas');
    return this.db
      .prepare(`SELECT * FROM receita_versoes WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, versaoId)
      .first<VersaoMemoria>();
  }

  async versoesDaReceita(receitaId: string): Promise<VersaoMemoria[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT * FROM receita_versoes WHERE empresa_id = ? AND receita_id = ? ORDER BY numero`,
      )
      .bind(this.empresaId, receitaId)
      .all<VersaoMemoria>();
    return r.results;
  }

  async itensDaVersao(versaoId: string): Promise<ItemMemoria[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT ri.insumo_id, ri.ordem, ri.quantidade_milesimos, ri.dimensao, i.tipo AS insumo_tipo, i.nome AS insumo_nome
           FROM receita_itens ri JOIN insumos i ON i.id = ri.insumo_id AND i.empresa_id = ri.empresa_id
          WHERE ri.empresa_id = ? AND ri.receita_versao_id = ? ORDER BY ri.ordem`,
      )
      .bind(this.empresaId, versaoId)
      .all<ItemMemoria>();
    return r.results;
  }

  /** Receitas com versão vigente e itens, para comparação de identidade. */
  async receitasVigentesComItens(): Promise<
    {
      receita: ReceitaMemoria;
      versao: VersaoMemoria;
      itens: ItemMemoria[];
      hashEntrada: string | null;
    }[]
  > {
    this.exigir('receitas');
    const receitas = await this.db
      .prepare(
        `SELECT r.id, r.nome, r.produto_id, r.versao, r.versao_vigente_id, e.sha256 AS hash_entrada
           FROM receitas r LEFT JOIN receita_versoes v ON v.id = r.versao_vigente_id AND v.empresa_id = r.empresa_id
           LEFT JOIN entradas e ON e.id = v.origem_entrada_id AND e.empresa_id = r.empresa_id
          WHERE r.empresa_id = ? AND r.versao_vigente_id IS NOT NULL`,
      )
      .bind(this.empresaId)
      .all<ReceitaMemoria & { hash_entrada: string | null }>();
    const saida = [];
    for (const r of receitas.results) {
      const versao = await this.versao(r.versao_vigente_id!);
      if (!versao) continue;
      saida.push({
        receita: r,
        versao,
        itens: await this.itensDaVersao(versao.id),
        hashEntrada: r.hash_entrada,
      });
    }
    return saida;
  }

  /** Versões vigentes que usam um insumo (para recálculo após custo atualizado). */
  async versoesVigentesComInsumo(insumoId: string): Promise<string[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT DISTINCT v.id FROM receita_versoes v JOIN receita_itens ri ON ri.receita_versao_id = v.id
          WHERE v.empresa_id = ? AND v.status = 'vigente' AND ri.insumo_id = ? ORDER BY v.id`,
      )
      .bind(this.empresaId, insumoId)
      .all<{ id: string }>();
    return r.results.map((x) => x.id);
  }

  /** D15.1: composição vigente de uma receita (sub-receitas e quantidades em milésimos de rendimento). */
  async composicaoVigente(receitaId: string): Promise<{
    id: string;
    numero: number;
    itens: { sub_receita_id: string; nome: string; quantidade_milesimos: number }[];
  } | null> {
    this.exigir('receitas');
    const c = await this.db
      .prepare(
        `SELECT id, numero FROM receita_composicoes WHERE empresa_id = ? AND receita_id = ? AND status = 'vigente'`,
      )
      .bind(this.empresaId, receitaId)
      .first<{ id: string; numero: number }>();
    if (!c) return null;
    const r = await this.db
      .prepare(
        `SELECT i.sub_receita_id, r.nome, i.quantidade_milesimos FROM receita_composicao_itens i
           JOIN receitas r ON r.id = i.sub_receita_id AND r.empresa_id = i.empresa_id
          WHERE i.empresa_id = ? AND i.composicao_id = ? ORDER BY i.ordem`,
      )
      .bind(this.empresaId, c.id)
      .all<{ sub_receita_id: string; nome: string; quantidade_milesimos: number }>();
    return { ...c, itens: r.results };
  }

  /** Receitas cuja composição vigente usa esta sub-receita (para recalcular em cascata). */
  async receitasQueUsam(subReceitaId: string): Promise<string[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT DISTINCT c.receita_id FROM receita_composicao_itens i
           JOIN receita_composicoes c ON c.id = i.composicao_id AND c.empresa_id = i.empresa_id AND c.status = 'vigente'
          WHERE i.empresa_id = ? AND i.sub_receita_id = ? ORDER BY c.receita_id`,
      )
      .bind(this.empresaId, subReceitaId)
      .all<{ receita_id: string }>();
    return r.results.map((x) => x.receita_id);
  }

  /** Ficha mais recente da versão vigente da receita (custo exato por unidade rendida), se houver. */
  async fichaVigenteDaReceita(receitaId: string): Promise<{
    versao_id: string;
    unitario_exato: string | null;
    contem_estimativa: number;
  } | null> {
    this.exigir('receitas');
    return this.db
      .prepare(
        `SELECT v.id AS versao_id, f.unitario_exato, f.contem_estimativa FROM receitas r
           JOIN receita_versoes v ON v.id = r.versao_vigente_id AND v.empresa_id = r.empresa_id
           LEFT JOIN fichas_tecnicas f ON f.id = (
             SELECT f2.id FROM fichas_tecnicas f2 WHERE f2.empresa_id = v.empresa_id AND f2.receita_versao_id = v.id
              ORDER BY f2.calculada_em DESC, f2.rowid DESC LIMIT 1)
          WHERE r.empresa_id = ? AND r.id = ?`,
      )
      .bind(this.empresaId, receitaId)
      .first();
  }

  async versoesVigentes(): Promise<string[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT id FROM receita_versoes WHERE empresa_id = ? AND status = 'vigente' ORDER BY id`,
      )
      .bind(this.empresaId)
      .all<{ id: string }>();
    return r.results.map((x) => x.id);
  }

  async fichasDaVersao(versaoId: string): Promise<Record<string, unknown>[]> {
    this.exigir('receitas');
    const r = await this.db
      .prepare(
        `SELECT * FROM fichas_tecnicas WHERE empresa_id = ? AND receita_versao_id = ? ORDER BY calculada_em, rowid`,
      )
      .bind(this.empresaId, versaoId)
      .all<Record<string, unknown>>();
    return r.results;
  }

  // ---------- produtos (escopo: cardapio) ----------
  async produtoPorNome(nome: string): Promise<{ id: string; nome: string; versao: number } | null> {
    this.exigir('cardapio');
    return this.db
      .prepare(
        `SELECT id, nome, versao FROM produtos WHERE empresa_id = ? AND nome_normalizado = ?`,
      )
      .bind(this.empresaId, normalizarNome(nome))
      .first();
  }

  async produtoPorId(id: string): Promise<{ id: string; nome: string; versao: number } | null> {
    this.exigir('cardapio');
    return this.db
      .prepare(`SELECT id, nome, versao FROM produtos WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first();
  }

  /** Produtos do cardápio (por nome) com o preço de venda vigente. Somente leitura (escopo: cardapio). */
  async listarProdutos(
    busca?: string,
  ): Promise<{ id: string; nome: string; versao: number; preco_venda_centavos: number | null }[]> {
    this.exigir('cardapio');
    const r = await this.db
      .prepare(
        `SELECT p.id, p.nome, p.versao,
                (SELECT pp.preco_centavos FROM precos_produto pp
                  WHERE pp.empresa_id = p.empresa_id AND pp.produto_id = p.id
                  ORDER BY pp.registrado_em DESC, pp.id DESC LIMIT 1) AS preco_venda_centavos
           FROM produtos p WHERE p.empresa_id = ? AND (?2 IS NULL OR p.nome_normalizado LIKE ?2)
          ORDER BY p.nome_normalizado, p.id LIMIT 100`,
      )
      .bind(this.empresaId, busca ? `%${normalizarNome(busca)}%` : null)
      .all<{ id: string; nome: string; versao: number; preco_venda_centavos: number | null }>();
    return r.results;
  }

  async precoVigenteProduto(produtoId: string): Promise<number | null> {
    this.exigir('cardapio');
    const r = await this.db
      .prepare(
        `SELECT preco_centavos FROM precos_produto WHERE empresa_id = ? AND produto_id = ?
          ORDER BY registrado_em DESC, id DESC LIMIT 1`,
      )
      .bind(this.empresaId, produtoId)
      .first<{ preco_centavos: number }>();
    return r?.preco_centavos ?? null;
  }

  // ================= Fase 02B: fornecedores, compras, estoque e produção =================
  async fornecedorPorNome(nome: string): Promise<FornecedorMemoria | null> {
    this.exigir('fornecedores');
    return this.db
      .prepare(
        `SELECT id, nome, nome_normalizado FROM fornecedores WHERE empresa_id = ? AND nome_normalizado = ?`,
      )
      .bind(this.empresaId, normalizarNome(nome))
      .first<FornecedorMemoria>();
  }

  async fornecedorPorId(id: string): Promise<FornecedorMemoria | null> {
    this.exigir('fornecedores');
    return this.db
      .prepare(
        `SELECT id, nome, nome_normalizado FROM fornecedores WHERE empresa_id = ? AND id = ?`,
      )
      .bind(this.empresaId, id)
      .first<FornecedorMemoria>();
  }

  async fornecedoresSemelhantes(nome: string): Promise<FornecedorMemoria[]> {
    this.exigir('fornecedores');
    const palavras = normalizarNome(nome)
      .split(' ')
      .filter((p) => p.length >= 3);
    if (!palavras.length) return [];
    const r = await this.db
      .prepare(
        `SELECT id, nome, nome_normalizado FROM fornecedores WHERE empresa_id = ?
          AND (${palavras.map(() => `(' ' || nome_normalizado || ' ') LIKE ?`).join(' OR ')}) ORDER BY nome_normalizado LIMIT 5`,
      )
      .bind(this.empresaId, ...palavras.map((p) => `% ${p} %`))
      .all<FornecedorMemoria>();
    return r.results;
  }

  /** Compras para comparação de identidade (todas da empresa; leitura do Financeiro). */
  async comprasParaIdentidade(): Promise<CompraMemoria[]> {
    this.exigir('compras');
    const r = await this.db
      .prepare(
        `SELECT id, fornecedor_id, chave_nfe, numero_normalizado, serie_normalizada, data_compra, total_centavos, hash_documento, entrada_id
           FROM compras WHERE empresa_id = ? ORDER BY criado_em, id`,
      )
      .bind(this.empresaId)
      .all<CompraMemoria>();
    return r.results;
  }

  async compraItens(compraId: string): Promise<Record<string, unknown>[]> {
    this.exigir('compras');
    const r = await this.db
      .prepare(`SELECT * FROM compra_itens WHERE empresa_id = ? AND compra_id = ? ORDER BY ordem`)
      .bind(this.empresaId, compraId)
      .all<Record<string, unknown>>();
    return r.results;
  }

  async insumoDetalhe(id: string): Promise<InsumoDetalhe | null> {
    this.exigir('receitas');
    return this.db
      .prepare(
        `SELECT id, nome, tipo, dimensao, versao, alergenicos, alergenicos_qualidade, validade_aplicavel, estoque_minimo_milesimos
           FROM insumos WHERE empresa_id = ? AND id = ?`,
      )
      .bind(this.empresaId, id)
      .first<InsumoDetalhe>();
  }

  async lote(id: string): Promise<LoteMemoria | null> {
    this.exigir('lotes');
    return this.db
      .prepare(`SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<LoteMemoria>();
  }

  /** Lotes de um item com saldo, ordenados por validade (FEFO: mais próxima primeiro). */
  async lotesDoInsumo(insumoId: string): Promise<LoteMemoria[]> {
    this.exigir('lotes');
    const r = await this.db
      .prepare(
        `SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND item_tipo = 'insumo' AND insumo_id = ? AND saldo_milesimos > 0
          ORDER BY validade IS NULL, validade, criado_em, id`,
      )
      .bind(this.empresaId, insumoId)
      .all<LoteMemoria>();
    return r.results;
  }

  async listarLotes(
    filtro: { insumoId?: string; produtoId?: string } = {},
  ): Promise<LoteMemoria[]> {
    this.exigir('lotes');
    const r = await this.db
      .prepare(
        `SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND (?2 IS NULL OR insumo_id = ?2) AND (?3 IS NULL OR produto_id = ?3)
          ORDER BY item_tipo, validade IS NULL, validade, id LIMIT 500`,
      )
      .bind(this.empresaId, filtro.insumoId ?? null, filtro.produtoId ?? null)
      .all<LoteMemoria>();
    return r.results;
  }

  async movimento(id: string): Promise<MovimentoMemoria | null> {
    this.exigir('estoque');
    return this.db
      .prepare(`SELECT * FROM movimentos_estoque WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<MovimentoMemoria>();
  }

  async movimentosDoLote(loteId: string): Promise<MovimentoMemoria[]> {
    this.exigir('estoque');
    const r = await this.db
      .prepare(
        `SELECT * FROM movimentos_estoque WHERE empresa_id = ? AND lote_id = ? ORDER BY criado_em, rowid`,
      )
      .bind(this.empresaId, loteId)
      .all<MovimentoMemoria>();
    return r.results;
  }

  async producao(id: string): Promise<ProducaoMemoria | null> {
    this.exigir('producao');
    return this.db
      .prepare(`SELECT * FROM producoes WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<ProducaoMemoria>();
  }

  async reservasAtivasDaProducao(producaoId: string): Promise<ReservaMemoria[]> {
    this.exigir('producao');
    const r = await this.db
      .prepare(
        `SELECT * FROM reservas WHERE empresa_id = ? AND producao_id = ? AND estado = 'ativa' ORDER BY id`,
      )
      .bind(this.empresaId, producaoId)
      .all<ReservaMemoria>();
    return r.results;
  }

  async reserva(id: string): Promise<ReservaMemoria | null> {
    this.exigir('producao');
    return this.db
      .prepare(`SELECT * FROM reservas WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<ReservaMemoria>();
  }

  // ================= Fase 02C: pedidos, entregas e títulos =================
  async produtoDetalhe(
    id: string,
  ): Promise<{ id: string; nome: string; versao: number; ativo: number } | null> {
    this.exigir('cardapio');
    return this.db
      .prepare(`SELECT id, nome, versao, ativo FROM produtos WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first();
  }

  async pedido(id: string): Promise<PedidoMemoria | null> {
    this.exigir('pedidos');
    return this.db
      .prepare(`SELECT * FROM pedidos WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<PedidoMemoria>();
  }

  /** Itens com quantidades DERIVADAS dos fatos (entregue, cancelado, devolvido). */
  async itensDoPedido(pedidoId: string): Promise<PedidoItemMemoria[]> {
    this.exigir('pedidos');
    const r = await this.db
      .prepare(
        `SELECT i.*, (SELECT nome FROM produtos pr WHERE pr.empresa_id = i.empresa_id AND pr.id = i.produto_id) AS produto_nome,
                (SELECT COALESCE(SUM(quantidade), 0) FROM entrega_itens e WHERE e.empresa_id = i.empresa_id AND e.pedido_item_id = i.id) AS entregue,
                (SELECT COALESCE(SUM(quantidade), 0) FROM pedido_cancelamentos x WHERE x.empresa_id = i.empresa_id AND x.pedido_item_id = i.id) AS cancelado,
                (SELECT COALESCE(SUM(d.quantidade), 0) FROM devolucoes d JOIN entrega_itens e ON e.id = d.entrega_item_id AND e.empresa_id = d.empresa_id
                   WHERE d.empresa_id = i.empresa_id AND e.pedido_item_id = i.id) AS devolvido
           FROM pedido_itens i WHERE i.empresa_id = ? AND i.pedido_id = ? ORDER BY i.ordem`,
      )
      .bind(this.empresaId, pedidoId)
      .all<PedidoItemMemoria>();
    return r.results;
  }

  async reservasAtivasDoPedido(pedidoId: string): Promise<ReservaPedidoMemoria[]> {
    this.exigir('estoque');
    const r = await this.db
      .prepare(
        `SELECT * FROM reservas_pedido WHERE empresa_id = ? AND pedido_id = ? AND estado = 'ativa' ORDER BY criado_em, id`,
      )
      .bind(this.empresaId, pedidoId)
      .all<ReservaPedidoMemoria>();
    return r.results;
  }

  async reservaPedido(id: string): Promise<ReservaPedidoMemoria | null> {
    this.exigir('estoque');
    return this.db
      .prepare(`SELECT * FROM reservas_pedido WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<ReservaPedidoMemoria>();
  }

  /** Lotes de PRODUTO acabado com saldo (ordem pela validade mais próxima). */
  async lotesDoProduto(produtoId: string): Promise<LoteMemoria[]> {
    this.exigir('lotes');
    const r = await this.db
      .prepare(
        `SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND item_tipo = 'produto' AND produto_id = ? AND saldo_milesimos > 0
          ORDER BY validade IS NULL, validade, criado_em, id`,
      )
      .bind(this.empresaId, produtoId)
      .all<LoteMemoria>();
    return r.results;
  }

  async entregaItem(id: string): Promise<EntregaItemMemoria | null> {
    this.exigir('vendas');
    return this.db
      .prepare(
        `SELECT ei.*, e.pedido_id, e.data_efetiva,
                (SELECT COALESCE(SUM(quantidade), 0) FROM devolucoes d WHERE d.empresa_id = ei.empresa_id AND d.entrega_item_id = ei.id) AS devolvido
           FROM entrega_itens ei JOIN entregas e ON e.id = ei.entrega_id AND e.empresa_id = ei.empresa_id
          WHERE ei.empresa_id = ? AND ei.id = ?`,
      )
      .bind(this.empresaId, id)
      .first<EntregaItemMemoria>();
  }

  async ocorrenciaEntrega(id: string): Promise<OcorrenciaMemoria | null> {
    this.exigir('vendas');
    return this.db
      .prepare(`SELECT * FROM ocorrencias_entrega WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<OcorrenciaMemoria>();
  }

  async ocorrenciaPorChave(chave: string): Promise<OcorrenciaMemoria | null> {
    this.exigir('vendas');
    return this.db
      .prepare(`SELECT * FROM ocorrencias_entrega WHERE empresa_id = ? AND chave_negocio = ?`)
      .bind(this.empresaId, chave)
      .first<OcorrenciaMemoria>();
  }

  async tituloDaOrigem(
    origemTipo: string,
    origemId: string,
    natureza: 'receber' | 'pagar',
  ): Promise<TituloMemoria | null> {
    this.exigir('financeiro');
    return this.db
      .prepare(
        `SELECT * FROM titulos WHERE empresa_id = ? AND origem_tipo = ? AND origem_id = ? AND natureza = ?`,
      )
      .bind(this.empresaId, origemTipo, origemId, natureza)
      .first<TituloMemoria>();
  }

  async titulo(id: string): Promise<TituloMemoria | null> {
    this.exigir('financeiro');
    return this.db
      .prepare(`SELECT * FROM titulos WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<TituloMemoria>();
  }

  /** D07: soma dos reembolsos já registrados para o pedido (impede devolver o excedente duas vezes). */
  async totalReembolsadoDoPedido(pedidoId: string): Promise<number> {
    this.exigir('financeiro');
    const r = await this.db
      .prepare(
        `SELECT COALESCE(SUM(valor_centavos), 0) AS v FROM reembolsos_pedido WHERE empresa_id = ? AND pedido_id = ?`,
      )
      .bind(this.empresaId, pedidoId)
      .first<{ v: number }>();
    return r?.v ?? 0;
  }

  /** Parcelas com valor LÍQUIDO (valor + ajustes) e alocado líquido (quando houver financeiro). */
  async parcelasDoTitulo(tituloId: string): Promise<ParcelaMemoria[]> {
    this.exigir('financeiro');
    const r = await this.db
      .prepare(
        `SELECT pa.*, pa.valor_centavos + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj
                  WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id) AS liquido_centavos,
                (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes al WHERE al.empresa_id = pa.empresa_id AND al.parcela_id = pa.id) AS alocado_centavos
           FROM parcelas pa WHERE pa.empresa_id = ? AND pa.titulo_id = ? ORDER BY pa.vencimento, pa.numero`,
      )
      .bind(this.empresaId, tituloId)
      .all<ParcelaMemoria>();
    return r.results;
  }

  // ---------- financeiro empresarial (escopo: financeiro) ----------
  async contaFinanceira(id: string) {
    this.exigir('financeiro');
    return this.db
      .prepare(`SELECT * FROM contas_financeiras WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<{ id: string; nome: string; tipo: string; ativa: number }>();
  }

  async contaPorNome(nomeNormalizado: string) {
    this.exigir('financeiro');
    return this.db
      .prepare(`SELECT id FROM contas_financeiras WHERE empresa_id = ? AND nome_normalizado = ?`)
      .bind(this.empresaId, nomeNormalizado)
      .first<{ id: string }>();
  }

  async saldoInicialVigente(contaId: string) {
    this.exigir('financeiro');
    return this.db
      .prepare(
        `SELECT * FROM saldos_iniciais WHERE empresa_id = ? AND conta_id = ? AND vigente = 1`,
      )
      .bind(this.empresaId, contaId)
      .first<{ id: string; numero: number; data_referencia: string; valor_centavos: number }>();
  }

  /** Linha de saldo inicial ATIVA (não substituída) da conta numa data de referência. */
  async saldoInicialAtivoNaReferencia(contaId: string, dataReferencia: string) {
    this.exigir('financeiro');
    return this.db
      .prepare(
        `SELECT s.id, s.numero FROM saldos_iniciais s WHERE s.empresa_id = ? AND s.conta_id = ? AND s.data_referencia = ?
            AND NOT EXISTS (SELECT 1 FROM saldos_iniciais x WHERE x.empresa_id = s.empresa_id AND x.substitui_id = s.id)`,
      )
      .bind(this.empresaId, contaId, dataReferencia)
      .first<{ id: string; numero: number }>();
  }

  async ultimoNumeroSaldo(contaId: string): Promise<number> {
    this.exigir('financeiro');
    const r = await this.db
      .prepare(
        `SELECT COALESCE(MAX(numero), 0) AS n FROM saldos_iniciais WHERE empresa_id = ? AND conta_id = ?`,
      )
      .bind(this.empresaId, contaId)
      .first<{ n: number }>();
    return r?.n ?? 0;
  }

  /** Candidatos de identidade: mesma conta e (identificador OU tipo + data + valor). */
  async movimentosParaIdentidade(
    contaId: string,
    identificador: string | null,
    tipo: string,
    data: string,
    valor: number,
  ) {
    this.exigir('financeiro');
    const r = await this.db
      .prepare(
        `SELECT id, conta_id, tipo, data_caixa, valor_centavos, identificador_externo FROM movimentos_financeiros
          WHERE empresa_id = ? AND conta_id = ? AND tipo <> 'estorno'
            AND ((? IS NOT NULL AND identificador_externo = ?) OR (tipo = ? AND data_caixa = ? AND valor_centavos = ?))`,
      )
      .bind(this.empresaId, contaId, identificador, identificador, tipo, data, valor)
      .all<{
        id: string;
        conta_id: string;
        tipo: string;
        data_caixa: string;
        valor_centavos: number;
        identificador_externo: string | null;
      }>();
    return r.results;
  }

  async movimentoFinanceiro(id: string) {
    this.exigir('financeiro');
    return this.db
      .prepare(
        `SELECT m.*, EXISTS (SELECT 1 FROM movimentos_financeiros e WHERE e.empresa_id = m.empresa_id AND e.estorno_de = m.id) AS estornado,
                (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes a WHERE a.empresa_id = m.empresa_id AND a.movimento_id = m.id) AS alocado_centavos
           FROM movimentos_financeiros m WHERE m.empresa_id = ? AND m.id = ?`,
      )
      .bind(this.empresaId, id)
      .first<MovimentoFinanceiroMemoria>();
  }

  /** Alocações positivas ainda não estornadas de um movimento. */
  async alocacoesVivasDoMovimento(movimentoId: string) {
    this.exigir('financeiro');
    const r = await this.db
      .prepare(
        `SELECT a.id, a.parcela_id, a.valor_centavos FROM alocacoes a WHERE a.empresa_id = ? AND a.movimento_id = ? AND a.valor_centavos > 0
            AND NOT EXISTS (SELECT 1 FROM alocacoes e WHERE e.empresa_id = a.empresa_id AND e.estorno_de = a.id) ORDER BY a.id`,
      )
      .bind(this.empresaId, movimentoId)
      .all<{ id: string; parcela_id: string; valor_centavos: number }>();
    return r.results;
  }

  async parcelaDetalhe(id: string) {
    this.exigir('financeiro');
    return this.db
      .prepare(
        `SELECT pa.id, pa.titulo_id, pa.vencimento, t.natureza, t.estado AS titulo_estado,
                pa.valor_centavos + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id) AS liquido_centavos,
                (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes al WHERE al.empresa_id = pa.empresa_id AND al.parcela_id = pa.id) AS alocado_centavos
           FROM parcelas pa JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id WHERE pa.empresa_id = ? AND pa.id = ?`,
      )
      .bind(this.empresaId, id)
      .first<{
        id: string;
        titulo_id: string;
        vencimento: string;
        natureza: string;
        titulo_estado: string;
        liquido_centavos: number;
        alocado_centavos: number;
      }>();
  }

  async compraTotal(compraId: string) {
    this.exigir('compras');
    return this.db
      .prepare(
        `SELECT c.id, c.data_compra, c.fornecedor_id, COALESCE(c.total_centavos, (SELECT SUM(preco_total_centavos) FROM compra_itens i WHERE i.empresa_id = c.empresa_id AND i.compra_id = c.id)) AS total_centavos
           FROM compras c WHERE c.empresa_id = ? AND c.id = ?`,
      )
      .bind(this.empresaId, compraId)
      .first<{ id: string; data_compra: string; fornecedor_id: string; total_centavos: number }>();
  }

  async compromissoDaOrigem(tipo: string, origemTipo: string, origemId: string) {
    this.exigir('prazos');
    return this.db
      .prepare(
        `SELECT * FROM compromissos WHERE empresa_id = ? AND tipo = ? AND origem_tipo = ? AND origem_id = ?`,
      )
      .bind(this.empresaId, tipo, origemTipo, origemId)
      .first<CompromissoMemoria>();
  }

  async compromisso(id: string) {
    this.exigir('prazos');
    return this.db
      .prepare(`SELECT * FROM compromissos WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<CompromissoMemoria>();
  }

  /** F06: rotina recorrente (mesmo escopo `prazos` do compromisso; sem ferramenta nova). */
  async rotina(id: string) {
    this.exigir('prazos');
    return this.db
      .prepare(`SELECT * FROM rotinas WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<{
        id: string;
        estado: 'ativa' | 'pausada' | 'encerrada';
        versao: number;
        inicio: string;
        fim: string | null;
        frequencia: string;
        intervalo: number;
        dias_semana: string | null;
        dia_do_mes: number | null;
      }>();
  }

  // ---------------- conteúdo e metas (leitura por escopo do guardião) ----------------
  private registro(
    tabela:
      | 'conteudos'
      | 'metas'
      | 'clientes'
      | 'atendimentos'
      | 'materiais'
      | 'social_contas'
      | 'social_publicacoes',
    escopo: EscopoLeitura,
    id: string,
  ) {
    this.exigir(escopo);
    return this.db
      .prepare(`SELECT * FROM ${tabela} WHERE empresa_id = ? AND id = ?`)
      .bind(this.empresaId, id)
      .first<Record<string, unknown> & { versao: number }>();
  }
  conteudoPorId(id: string) {
    return this.registro('conteudos', 'conteudo', id);
  }
  // ---------- D11: inventário (escopo: lotes) ----------
  async inventario(id: string) {
    this.exigir('lotes');
    return this.db
      .prepare(
        `SELECT id, estado, observacao, aberto_em, encerrado_em FROM inventarios WHERE empresa_id = ? AND id = ?`,
      )
      .bind(this.empresaId, id)
      .first<{
        id: string;
        estado: 'aberto' | 'encerrado';
        observacao: string | null;
        aberto_em: number;
        encerrado_em: number | null;
      }>();
  }

  async inventarioAberto() {
    this.exigir('lotes');
    return this.db
      .prepare(`SELECT id FROM inventarios WHERE empresa_id = ? AND estado = 'aberto'`)
      .bind(this.empresaId)
      .first<{ id: string }>();
  }

  async baseDoInventario(inventarioId: string) {
    this.exigir('lotes');
    const r = await this.db
      .prepare(
        `SELECT lote_id, item_tipo, insumo_id, produto_id, validade, validade_status, saldo_milesimos, reservado_milesimos
           FROM inventario_base WHERE empresa_id = ? AND inventario_id = ?
          ORDER BY validade IS NULL, validade, lote_id`,
      )
      .bind(this.empresaId, inventarioId)
      .all<{
        lote_id: string;
        item_tipo: string;
        insumo_id: string | null;
        produto_id: string | null;
        validade: string | null;
        validade_status: string;
        saldo_milesimos: number;
        reservado_milesimos: number;
      }>();
    return r.results;
  }

  /** Última contagem de cada lote (recontagem substitui, sem apagar a anterior). */
  async ultimasContagens(inventarioId: string) {
    this.exigir('lotes');
    const r = await this.db
      .prepare(
        `SELECT c.id, c.lote_id, c.numero, c.quantidade_milesimos, c.justificativa, c.evidencia, c.destino,
                c.saldo_referencia_milesimos, c.versao_lote_referencia
           FROM inventario_contagens c
          WHERE c.empresa_id = ? AND c.inventario_id = ?
            AND c.numero = (SELECT MAX(numero) FROM inventario_contagens x WHERE x.inventario_id = c.inventario_id AND x.lote_id = c.lote_id)`,
      )
      .bind(this.empresaId, inventarioId)
      .all<import('../inventario/calculo').ContagemLote & { numero: number }>();
    return r.results;
  }

  /** D10: configuração descritiva de um domínio (escopo do Planner: prazos). */
  empresaConfig(dominio: string) {
    this.exigir('prazos');
    return this.db
      .prepare(
        `SELECT dominio, dados, versao FROM empresa_config WHERE empresa_id = ? AND dominio = ?`,
      )
      .bind(this.empresaId, dominio)
      .first<{ dominio: string; dados: string; versao: number }>();
  }

  respostaRapida(id: string) {
    this.exigir('clientes');
    return this.db
      .prepare(
        `SELECT id, titulo, texto, canal, ativa, versao FROM respostas_rapidas WHERE empresa_id = ? AND id = ?`,
      )
      .bind(this.empresaId, id)
      .first<{
        id: string;
        titulo: string;
        texto: string;
        canal: string | null;
        ativa: number;
        versao: number;
      }>();
  }

  respostaRapidaPorTitulo(titulo: string) {
    this.exigir('clientes');
    return this.db
      .prepare(`SELECT id FROM respostas_rapidas WHERE empresa_id = ? AND titulo = ?`)
      .bind(this.empresaId, titulo)
      .first<{ id: string }>();
  }

  canalConfigPorCanal(canal: string) {
    this.exigir('clientes');
    return this.db
      .prepare(`SELECT * FROM canais_config WHERE empresa_id = ? AND canal = ?`)
      .bind(this.empresaId, canal)
      .first<Record<string, unknown> & { versao: number }>();
  }
  limiteAutomacao(chave: string) {
    this.exigir('clientes');
    return this.db
      .prepare(
        `SELECT chave, valor, versao FROM limites_automaticos WHERE empresa_id = ? AND chave = ?`,
      )
      .bind(this.empresaId, chave)
      .first<{ chave: string; valor: number; versao: number }>();
  }
  // ---------- M01–M14: redes sociais (escopo: conteudo) ----------
  socialContaPorId(id: string) {
    return this.registro('social_contas', 'conteudo', id);
  }
  socialPublicacaoPorId(id: string) {
    return this.registro('social_publicacoes', 'conteudo', id);
  }
  async socialPublicacaoAtiva(conteudoId: string, contaId: string) {
    this.exigir('conteudo');
    return this.db
      .prepare(
        `SELECT id FROM social_publicacoes WHERE empresa_id = ? AND conteudo_id = ? AND conta_id = ?
            AND estado IN ('agendada', 'publicando', 'incerta', 'requer_intervencao')`,
      )
      .bind(this.empresaId, conteudoId, contaId)
      .first<{ id: string }>();
  }
  async fusoDaEmpresa(): Promise<string> {
    const e = await this.db
      .prepare(`SELECT fuso FROM empresas WHERE id = ?`)
      .bind(this.empresaId)
      .first<{ fuso: string }>();
    return e?.fuso ?? 'America/Sao_Paulo';
  }
  materialPorId(id: string) {
    return this.registro('materiais', 'conteudo', id);
  }
  clientePorId(id: string) {
    return this.registro('clientes', 'clientes', id);
  }
  atendimentoPorId(id: string) {
    return this.registro('atendimentos', 'clientes', id);
  }
  metaPorId(id: string) {
    return this.registro('metas', 'metas', id);
  }
}

export interface MovimentoFinanceiroMemoria {
  id: string;
  conta_id: string;
  tipo: string;
  data_caixa: string;
  valor_centavos: number;
  delta_centavos: number;
  transferencia_par_id: string | null;
  estorno_de: string | null;
  estornado: number;
  alocado_centavos: number;
}

export interface PedidoMemoria {
  id: string;
  origem: 'pedido' | 'balcao';
  cliente_nome: string | null;
  data_pedido: string;
  data_entrega_prevista: string;
  modalidade: string;
  estado: string;
  versao: number;
}

export interface PedidoItemMemoria {
  id: string;
  pedido_id: string;
  ordem: number;
  produto_id: string;
  produto_nome: string;
  quantidade: number;
  preco_unitario_centavos: number;
  total_centavos: number;
  entregue: number;
  cancelado: number;
  devolvido: number;
}

export interface ReservaPedidoMemoria {
  id: string;
  lote_id: string;
  pedido_id: string;
  pedido_item_id: string;
  quantidade_milesimos: number;
  restante_milesimos: number;
  estado: string;
  versao: number;
}

export interface EntregaItemMemoria {
  id: string;
  entrega_id: string;
  pedido_id: string;
  pedido_item_id: string;
  lote_id: string;
  quantidade: number;
  preco_unitario_centavos: number;
  valor_centavos: number;
  data_efetiva: string;
  devolvido: number;
}

export interface OcorrenciaMemoria {
  id: string;
  pedido_id: string;
  chave_negocio: string;
  data_efetiva: string;
  evidencia: string;
  itens: string;
  valor_relatado_centavos: number;
  motivo: string;
  estado: 'pendente' | 'regularizada';
  versao: number;
}

export interface TituloMemoria {
  id: string;
  natureza: 'receber' | 'pagar';
  origem_tipo: string;
  origem_id: string;
  competencia: string;
  valor_original_centavos: number;
  estado: string;
  versao: number;
}

export interface ParcelaMemoria {
  id: string;
  titulo_id: string;
  numero: number;
  vencimento: string;
  valor_centavos: number;
  liquido_centavos: number;
  alocado_centavos: number;
}

export interface CompromissoMemoria {
  id: string;
  tipo: string;
  origem_tipo: string;
  origem_id: string;
  responsavel: string;
  descricao: string;
  prazo: string | null;
  estado: string;
  versao: number;
}

export interface FornecedorMemoria {
  id: string;
  nome: string;
  nome_normalizado: string;
}

export interface CompraMemoria {
  id: string;
  fornecedor_id: string;
  chave_nfe: string | null;
  numero_normalizado: string | null;
  serie_normalizada: string | null;
  data_compra: string;
  total_centavos: number | null;
  hash_documento: string | null;
  entrada_id: string | null;
}

export interface InsumoDetalhe {
  id: string;
  nome: string;
  tipo: 'ingrediente' | 'embalagem';
  dimensao: 'massa' | 'volume' | 'unidade';
  versao: number;
  alergenicos: string | null;
  alergenicos_qualidade: 'confirmado' | 'estimado' | 'a_confirmar';
  validade_aplicavel: 'obrigatoria' | 'nao_aplicavel' | null;
  estoque_minimo_milesimos: number | null;
}

/** Colunas do lote + classificação "não aplicável" VIGENTE (embalagem classificada agora). */
export const COLUNAS_LOTE = `lotes.*, EXISTS (SELECT 1 FROM insumos na WHERE na.empresa_id = lotes.empresa_id
  AND na.id = lotes.insumo_id AND na.tipo = 'embalagem' AND na.validade_aplicavel = 'nao_aplicavel') AS nao_aplicavel_vigente`;

export interface LoteMemoria {
  id: string;
  item_tipo: 'insumo' | 'produto';
  insumo_id: string | null;
  produto_id: string | null;
  origem_tipo: string;
  fabricado_em?: string | null;
  validade: string | null;
  validade_status: 'confirmada' | 'a_confirmar' | 'nao_aplicavel';
  conservacao: string | null;
  conservacao_status: 'adequada' | 'inadequada' | 'a_confirmar' | 'nao_aplicavel';
  estado: 'disponivel' | 'bloqueado' | 'descartado' | 'esgotado';
  saldo_milesimos: number;
  reservado_milesimos: number;
  versao: number;
  alergenicos: string | null;
  /** 1 se o insumo é embalagem classificada "não aplicável" agora (Auditoria 009). */
  nao_aplicavel_vigente?: number;
}

export interface MovimentoMemoria {
  id: string;
  lote_id: string;
  tipo: string;
  quantidade_milesimos: number;
  delta_fisico: number;
  delta_reservado: number;
  estorno_de: string | null;
  referencia_tipo: string;
  referencia_id: string;
}

export interface ProducaoMemoria {
  id: string;
  receita_versao_id: string;
  produto_id: string | null;
  unidades_planejadas: number | null;
  estado: 'planejada' | 'realizada' | 'cancelada';
  versao: number;
}

export interface ReservaMemoria {
  id: string;
  lote_id: string;
  producao_id: string;
  quantidade_milesimos: number;
  restante_milesimos: number;
  estado: string;
  versao: number;
}
