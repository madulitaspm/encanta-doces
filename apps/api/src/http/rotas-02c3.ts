import type { Context, Hono, MiddlewareHandler } from 'hono';
import { ocorrenciasEntre, somarDiasData, textoParaDiasSemana } from '../planner/rotinas';
import { z } from 'zod';
import { fracao, POLITICA_PROVISORIA, simularPromocao } from '@encanta/domain';
import type { Configuracao, Env } from '../config';
import { pode, type Permissao, type PrincipalUsuario } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { hojeDaEmpresa } from '../central/consultas';
import { ContextoGuardiao } from '../guardioes/contexto';
import { complementoOperacional } from '../fechamentos/operacao';
import { compararFechamentos, type GrupoMetrica } from '../fechamentos/comparacao';
import { apurarPeriodo } from '../indicadores/consultas';
import { MemoriaEmpresa } from '../memoria/memoria';
import { apurarLucro } from '../lucro/servico';
import { equilibrioEmpresarial } from '../lucro/equilibrio-mix';

/**
 * Rotas de LEITURA da Fase 02C-3: indicadores (sem IA), fechamentos, compromissos, alertas por
 * domínio e simulação de promoção (T-10: só calcula; nada é executado nem proposto).
 * `indicadores:ler` é RBAC mínimo da proprietária (não é ferramenta de agente).
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const parse = (s: unknown) => (typeof s === 'string' ? JSON.parse(s) : s);
/** Tipos de compromisso sem conteúdo financeiro (visíveis a quem lê pedidos/alertas). */
const COMPROMISSOS_OPERACIONAIS = `('entrega', 'pedido', 'fornecedor', 'tarefa')`;

export function registrarRotas02C3(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  app.get('/api/indicadores', autenticado, permissao('indicadores:ler'), async (c) => {
    const inicio = c.req.query('inicio') ?? '';
    const fim = c.req.query('fim') ?? '';
    if (!DATA.test(inicio) || !DATA.test(fim) || fim < inicio)
      throw new ErroCentral(400, 'PERIODO_INVALIDO');
    return c.json({
      calculado_sem_ia: true,
      ...(await apurarPeriodo(db(c), u(c).empresaId, inicio, fim)),
    });
  });

  // Q7: custo, margem de contribuição, lucro estimado e alertas de aumento de custo (N4: só
  // `financeiro:ler`). Cálculo determinístico no servidor; nada é gravado.
  app.get('/api/precificacao/lucro', autenticado, permissao('financeiro:ler'), async (c) => {
    const hoje = c.req.query('data') ?? new Date().toISOString().slice(0, 10);
    if (!DATA.test(hoje)) throw new ErroCentral(400, 'DATA_INVALIDA');
    const memoria = new MemoriaEmpresa(db(c), u(c).empresaId);
    const ctx = new ContextoGuardiao('precificacao', memoria, {
      entradaId: 'lucro',
      correlacaoId: 'lucro',
      hash: '',
      simulacao: false,
    });
    ctx.usar('ler_custos_insumos');
    const param = await memoria.parametrosVigentes();
    // Filtro opcional do ranking de rentabilidade (datas de entrega, inclusive).
    const inicio = c.req.query('inicio');
    const fim = c.req.query('fim');
    for (const d of [inicio, fim])
      if (d !== undefined && !DATA.test(d)) throw new ErroCentral(400, 'DATA_INVALIDA');
    if (inicio && fim && inicio > fim) throw new ErroCentral(400, 'PERIODO_INVALIDO');
    return c.json({
      calculado_sem_ia: true,
      ...(await apurarLucro(db(c), u(c).empresaId, hoje, param, true, {
        ...(inicio ? { inicio } : {}),
        ...(fim ? { fim } : {}),
      })),
    });
  });

  app.get('/api/fechamentos', autenticado, permissao('indicadores:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT id, periodicidade, inicio, fim, fuso, numero, revisa_id, completo, pendencias, criado_em FROM fechamentos WHERE empresa_id = ? ORDER BY inicio DESC, periodicidade, numero DESC LIMIT 200`,
      )
      .bind(u(c).empresaId)
      .all<{ pendencias: string }>();
    return c.json({
      fechamentos: r.results.map((f) => ({ ...f, pendencias: parse(f.pendencias) })),
    });
  });

  /** D13/D14: comparação determinística entre dois fechamentos aprovados (leitura; sem IA). */
  app.get('/api/fechamentos-comparar', autenticado, permissao('indicadores:ler'), async (c) => {
    const ler = async (id: string | undefined) => {
      if (!id) throw new ErroCentral(400, 'ENTRADA_INVALIDA');
      const f = await db(c)
        .prepare(
          `SELECT id, periodicidade, inicio, fim, numero, completo, snapshot, pendencias FROM fechamentos WHERE empresa_id = ? AND id = ?`,
        )
        .bind(u(c).empresaId, id)
        .first<{
          id: string;
          periodicidade: string;
          inicio: string;
          fim: string;
          numero: number;
          completo: number;
          snapshot: string;
          pendencias: string;
        }>();
      if (!f) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      return {
        ...f,
        completo: f.completo === 1,
        snapshot: parse(f.snapshot) as Record<string, unknown>,
        pendencias: parse(f.pendencias) as string[],
      };
    };
    const grupos: GrupoMetrica[] = [];
    if (pode(u(c), 'pedidos:valores') || pode(u(c), 'financeiro:ler')) grupos.push('vendas');
    if (pode(u(c), 'financeiro:ler')) grupos.push('financeiro');
    if (grupos.length === 0) throw new ErroCentral(403, 'SEM_PERMISSAO');
    return c.json(
      compararFechamentos(await ler(c.req.query('base')), await ler(c.req.query('atual')), grupos),
    );
  });

  app.get('/api/fechamentos/:id', autenticado, permissao('indicadores:ler'), async (c) => {
    const f = await db(c)
      .prepare(`SELECT * FROM fechamentos WHERE empresa_id = ? AND id = ?`)
      .bind(u(c).empresaId, c.req.param('id'))
      .first<{ snapshot: string; pendencias: string }>();
    if (!f) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    return c.json({
      fechamento: { ...f, snapshot: parse(f.snapshot), pendencias: parse(f.pendencias) },
    });
  });

  /** Complemento operacional (produção, estoque, compras) do período do fechamento; por módulo. */
  app.get('/api/fechamentos/:id/operacao', autenticado, permissao('indicadores:ler'), async (c) => {
    const f = await db(c)
      .prepare(`SELECT inicio, fim, fuso FROM fechamentos WHERE empresa_id = ? AND id = ?`)
      .bind(u(c).empresaId, c.req.param('id'))
      .first<{ inicio: string; fim: string; fuso: string }>();
    if (!f) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    return c.json(
      await complementoOperacional(db(c), u(c).empresaId, f, {
        producao: pode(u(c), 'producao:ler'),
        estoque: pode(u(c), 'estoque:ler'),
        compras: pode(u(c), 'compras:ler'),
      }),
    );
  });

  app.get('/api/compromissos', autenticado, permissao('alertas:ler'), async (c) => {
    const todos = pode(u(c), 'financeiro:ler');
    const r = await db(c)
      .prepare(
        `SELECT * FROM compromissos WHERE empresa_id = ? AND (? = 1 OR tipo IN ${COMPROMISSOS_OPERACIONAIS}) ORDER BY estado, prazo IS NULL, prazo, id LIMIT 500`,
      )
      .bind(u(c).empresaId, todos ? 1 : 0)
      .all();
    return c.json({ compromissos: r.results });
  });

  /**
   * F06: rotinas recorrentes e as ocorrências do período (cálculo determinístico, sem IA). `data` = hoje
   * (informado pela tela, no fuso da empresa); a janela de exibição é `dias` (1–60) para frente.
   * Atrasada = ocorrência passada sem conclusão nem dispensa. Lembrete avisa `antecedencia_dias` antes.
   */
  app.get('/api/rotinas', autenticado, permissao('alertas:ler'), async (c) => {
    const hoje = c.req.query('data') ?? (await hojeDaEmpresa(db(c), u(c).empresaId, Date.now()));
    const dias = Number(c.req.query('dias') ?? 14);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hoje) || !Number.isInteger(dias) || dias < 1 || dias > 60)
      throw new ErroCentral(400, 'PERIODO_INVALIDO');
    const e = u(c).empresaId;
    const limite = somarDiasData(hoje, dias);
    const rotinas = await db(c)
      .prepare(`SELECT * FROM rotinas WHERE empresa_id = ? ORDER BY estado, titulo, id LIMIT 200`)
      .bind(e)
      .all<Record<string, string | number | null>>();
    const feitas = await db(c)
      .prepare(
        `SELECT rotina_id, data, estado FROM rotinas_ocorrencias WHERE empresa_id = ? AND data >= ? ORDER BY data LIMIT 2000`,
      )
      .bind(e, somarDiasData(hoje, -60))
      .all<{ rotina_id: string; data: string; estado: string }>();
    const alertas = await db(c)
      .prepare(
        `SELECT rotina_id, data_ocorrencia, janela FROM alertas_rotinas WHERE empresa_id = ? AND estado = 'aberto' ORDER BY data_ocorrencia, id LIMIT 200`,
      )
      .bind(e)
      .all();
    const registro = new Map(feitas.results.map((x) => [`${x.rotina_id}|${x.data}`, x.estado]));
    return c.json({
      calculado_sem_ia: true,
      hoje,
      alertas: alertas.results,
      rotinas: rotinas.results.map((r) => {
        const def = {
          frequencia: r.frequencia as 'diaria' | 'semanal' | 'mensal' | 'personalizada',
          intervalo: Number(r.intervalo),
          diasSemana: textoParaDiasSemana(r.dias_semana as string | null),
          diaDoMes: r.dia_do_mes as number | null,
          inicio: r.inicio as string,
          fim: r.fim as string | null,
        };
        const ocorrencias =
          r.estado === 'ativa'
            ? ocorrenciasEntre(def, somarDiasData(hoje, -60), limite).map((data) => {
                const feito = registro.get(`${r.id as string}|${data}`);
                return {
                  data,
                  situacao:
                    feito ?? (data < hoje ? 'atrasada' : data === hoje ? 'hoje' : 'prevista'),
                  lembrar_em:
                    r.antecedencia_dias === null
                      ? null
                      : somarDiasData(data, -Number(r.antecedencia_dias)),
                };
              })
            : [];
        return {
          id: r.id,
          tipo: r.tipo,
          titulo: r.titulo,
          descricao: r.descricao,
          frequencia: r.frequencia,
          intervalo: r.intervalo,
          dias_semana: r.dias_semana,
          dia_do_mes: r.dia_do_mes,
          inicio: r.inicio,
          fim: r.fim,
          antecedencia_dias: r.antecedencia_dias,
          estado: r.estado,
          versao: r.versao,
          ocorrencias,
        };
      }),
    });
  });

  // Alertas por domínio, mantidos SEPARADOS; financeiro só com financeiro:ler.
  app.get('/api/alertas/prazos', autenticado, permissao('alertas:ler'), async (c) => {
    const dominio = c.req.query('dominio');
    const estado = c.req.query('estado') === 'resolvido' ? 'resolvido' : 'aberto';
    if (dominio === 'vencimento_financeiro') {
      if (!pode(u(c), 'financeiro:ler')) return c.json({ erro: 'SEM_PERMISSAO' }, 403);
      const r = await db(c)
        .prepare(
          `SELECT * FROM alertas_financeiros WHERE empresa_id = ? AND estado = ? ORDER BY criado_em, id LIMIT 500`,
        )
        .bind(u(c).empresaId, estado)
        .all<{ detalhes: string }>();
      return c.json({
        dominio,
        alertas: r.results.map((a) => ({ ...a, detalhes: parse(a.detalhes) })),
      });
    }
    if (dominio === 'compromisso') {
      const todos = pode(u(c), 'financeiro:ler');
      const r = await db(c)
        .prepare(
          `SELECT * FROM alertas_compromissos WHERE empresa_id = ? AND estado = ? AND (? = 1 OR tipo_compromisso IN ${COMPROMISSOS_OPERACIONAIS}) ORDER BY criado_em, id LIMIT 500`,
        )
        .bind(u(c).empresaId, estado, todos ? 1 : 0)
        .all<{ detalhes: string }>();
      return c.json({
        dominio,
        alertas: r.results.map((a) => ({ ...a, detalhes: parse(a.detalhes) })),
      });
    }
    throw new ErroCentral(400, 'DOMINIO_INVALIDO');
  });

  // T-10: simulação sem execução autônoma (Vendas; simular_promocao). Nada é gravado.
  // D15.2: ponto de equilíbrio empresarial por mix (histórico real ou cenário informado). Sem gravação.
  app.post(
    '/api/simulacoes/equilibrio-mix',
    autenticado,
    permissao('financeiro:ler'),
    async (c) => {
      const data = z.string().regex(DATA);
      const b = z
        .discriminatedUnion('origem', [
          z
            .object({
              origem: z.literal('historico'),
              inicio: data.optional(),
              fim: data.optional(),
            })
            .strict(),
          z
            .object({
              origem: z.literal('cenario'),
              itens: z
                .array(
                  z
                    .object({
                      produto_id: z.string().min(1).max(64),
                      peso: z.number().int().positive().max(1_000_000),
                    })
                    .strict(),
                )
                .min(1)
                .max(100),
            })
            .strict(),
        ])
        .safeParse(await c.req.json().catch(() => undefined));
      if (!b.success) throw new ErroCentral(400, 'ENTRADA_INVALIDA');
      const memoria = new MemoriaEmpresa(db(c), u(c).empresaId);
      const ctx = new ContextoGuardiao('precificacao', memoria, {
        entradaId: 'equilibrio-mix',
        correlacaoId: 'equilibrio-mix',
        hash: '',
        simulacao: false,
      });
      ctx.usar('ler_custos_insumos');
      const hoje = new Date().toISOString().slice(0, 10);
      return c.json(
        await equilibrioEmpresarial(
          db(c),
          u(c).empresaId,
          hoje,
          await memoria.parametrosVigentes(),
          b.data,
        ),
      );
    },
  );

  app.post('/api/simulacoes/promocao', autenticado, permissao('indicadores:ler'), async (c) => {
    const b = z
      .object({
        produto_id: z.string().min(1).max(64),
        preco_promocional_centavos: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        quantidade: z.number().int().positive().max(1_000_000),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => undefined));
    if (!b.success) throw new ErroCentral(400, 'ENTRADA_INVALIDA');
    const memoria = new MemoriaEmpresa(db(c), u(c).empresaId);
    const vendas = new ContextoGuardiao('vendas', memoria, {
      entradaId: 'simulacao',
      correlacaoId: 'simulacao',
      hash: '',
      simulacao: false,
    });
    vendas.usar('ler_cardapio');
    vendas.usar('ler_custos_insumos');
    vendas.usar('simular_promocao');
    const ficha = await db(c)
      .prepare(
        `SELECT f.status, f.unitario_exato FROM fichas_tecnicas f JOIN receita_versoes v ON v.id = f.receita_versao_id AND v.empresa_id = f.empresa_id
           JOIN receitas r ON r.id = v.receita_id AND r.empresa_id = v.empresa_id
          WHERE f.empresa_id = ? AND r.produto_id = ? AND v.status = 'vigente' ORDER BY f.calculada_em DESC, f.id DESC LIMIT 1`,
      )
      .bind(u(c).empresaId, b.data.produto_id)
      .first<{ status: string; unitario_exato: string | null }>();
    const param = await memoria.parametrosVigentes();
    if (
      !ficha?.unitario_exato ||
      param?.taxa_percentual_pb == null ||
      param?.tarifa_fixa_centavos == null
    )
      return c.json({
        simulacao_sem_gravacao: true,
        executado: false,
        margem: 'desconhecida',
        oferta_definitiva: 'bloqueada',
        motivo: 'Custo unitário ou parâmetros de venda desconhecidos (nada vira zero; FL-06-02).',
      });
    const [n, d] = ficha.unitario_exato.split('/').map((x) => BigInt(x)) as [bigint, bigint];
    const sim = simularPromocao(
      b.data.preco_promocional_centavos,
      b.data.quantidade,
      {
        custoUnitario: fracao(n, d),
        taxaPercentualPb: param.taxa_percentual_pb,
        tarifaFixaCentavos: param.tarifa_fixa_centavos,
      },
      POLITICA_PROVISORIA,
    );
    return c.json({
      simulacao_sem_gravacao: true,
      executado: false,
      qualidade_custo: ficha.status,
      ...sim,
      decisao: sim.exigeDecisaoExcepcional
        ? 'EXIGE decisão excepcional explícita da proprietária (G-06-05; T-10)'
        : 'dentro do equilíbrio',
      ferramentas: vendas.ferramentas(),
    });
  });
}
