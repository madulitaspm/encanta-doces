import type { D1Database } from '@cloudflare/workers-types';
import { analisarRecompra } from '../clientes/analise';
import { datasDePedidosPorCliente } from '../clientes/analise';

/**
 * R04/R08: inteligência comercial DETERMINÍSTICA (SQL + TypeScript, sem modelo estatístico, sem IA).
 * Cada número é contagem ou soma de fatos já registrados. Regra de honestidade:
 *  - `comprovado`: contado diretamente nos registros;
 *  - `estimativa`: conta feita a partir de uma hipótese explícita (ex.: ritmo linear);
 *  - `correlacao`: coincidência de datas — NUNCA vira venda atribuída a campanha sem vínculo registrado.
 * Nada é gravado nem proposto aqui; é só leitura.
 */
const ESTADOS_VALIDOS = `('confirmado', 'em_producao', 'pronto', 'entregue', 'encerrado')`;
const DIA = 86_400_000;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dias = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA);
const somarDias = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10);
const pb = (n: number, d: number) => (d > 0 ? Math.round((n * 10_000) / d) : null);

export interface PeriodoComercial {
  inicio?: string;
  fim?: string;
}
export const periodoValido = (p: PeriodoComercial) =>
  (p.inicio === undefined || DATA.test(p.inicio)) &&
  (p.fim === undefined || DATA.test(p.fim)) &&
  (p.inicio === undefined || p.fim === undefined || p.fim >= p.inicio);

export interface ParCombo {
  produto_a: string;
  nome_a: string;
  produto_b: string;
  nome_b: string;
  pedidos_juntos: number;
  pedidos_a: number;
  pedidos_b: number;
  /** De cada 10.000 pedidos do período, quantos têm os dois produtos. */
  suporte_pb: number | null;
  /** Dos pedidos com A, quantos também têm B (pontos-base). */
  confianca_a_para_b_pb: number | null;
  confianca_b_para_a_pb: number | null;
  evidencia: 'comprovado';
}

interface LinhaItem {
  pedido_id: string;
  produto_id: string;
  nome: string;
  categoria: string | null;
}

async function itensDosPedidos(db: D1Database, empresaId: string, p: PeriodoComercial) {
  const r = await db
    .prepare(
      `SELECT DISTINCT i.pedido_id AS pedido_id, i.produto_id AS produto_id, pr.nome AS nome, pr.categoria AS categoria
         FROM pedido_itens i
         JOIN pedidos p ON p.id = i.pedido_id AND p.empresa_id = i.empresa_id
         JOIN produtos pr ON pr.id = i.produto_id AND pr.empresa_id = i.empresa_id
        WHERE i.empresa_id = ?1 AND p.estado IN ${ESTADOS_VALIDOS}
          AND (?2 IS NULL OR p.data_pedido >= ?2) AND (?3 IS NULL OR p.data_pedido <= ?3)`,
    )
    .bind(empresaId, p.inicio ?? null, p.fim ?? null)
    .all<LinhaItem>();
  return r.results;
}

/** Co-ocorrência de produtos no MESMO pedido (pedidos vigentes: sem rascunho, cancelados ou devolvidos). */
export async function coocorrencia(
  db: D1Database,
  empresaId: string,
  p: PeriodoComercial = {},
  minimoPedidos = 2,
) {
  const itens = await itensDosPedidos(db, empresaId, p);
  const porPedido = new Map<string, string[]>();
  const nomes = new Map<string, string>();
  const categorias = new Map<string, string | null>();
  const contagem = new Map<string, number>();
  for (const i of itens) {
    porPedido.set(i.pedido_id, [...(porPedido.get(i.pedido_id) ?? []), i.produto_id]);
    nomes.set(i.produto_id, i.nome);
    categorias.set(i.produto_id, i.categoria);
    contagem.set(i.produto_id, (contagem.get(i.produto_id) ?? 0) + 1);
  }
  const pares = new Map<string, number>();
  for (const ids of porPedido.values()) {
    const u = [...new Set(ids)].sort();
    for (let x = 0; x < u.length; x++)
      for (let y = x + 1; y < u.length; y++) {
        const k = `${u[x]}|${u[y]}`;
        pares.set(k, (pares.get(k) ?? 0) + 1);
      }
  }
  const totalPedidos = porPedido.size;
  const lista: ParCombo[] = [...pares.entries()]
    .filter(([, n]) => n >= minimoPedidos)
    .map(([k, n]) => {
      const [a, b] = k.split('|') as [string, string];
      return {
        produto_a: a,
        nome_a: nomes.get(a) ?? a,
        produto_b: b,
        nome_b: nomes.get(b) ?? b,
        pedidos_juntos: n,
        pedidos_a: contagem.get(a) ?? 0,
        pedidos_b: contagem.get(b) ?? 0,
        suporte_pb: pb(n, totalPedidos),
        confianca_a_para_b_pb: pb(n, contagem.get(a) ?? 0),
        confianca_b_para_a_pb: pb(n, contagem.get(b) ?? 0),
        evidencia: 'comprovado' as const,
      };
    })
    .sort(
      (x, y) =>
        y.pedidos_juntos - x.pedidos_juntos ||
        x.produto_a.localeCompare(y.produto_a) ||
        x.produto_b.localeCompare(y.produto_b),
    )
    .slice(0, 50);
  return {
    total_pedidos: totalPedidos,
    minimo_pedidos: minimoPedidos,
    pares: lista,
    nomes,
    categorias,
    contagem,
  };
}

/** Combos sugeridos = pares frequentes; venda cruzada = "quem leva A costuma levar B". */
export async function sugestoesDeVenda(
  db: D1Database,
  empresaId: string,
  p: PeriodoComercial = {},
) {
  const co = await coocorrencia(db, empresaId, p);
  const combos = co.pares.slice(0, 10).map((x) => ({
    produtos: [x.produto_a, x.produto_b],
    nomes: [x.nome_a, x.nome_b],
    pedidos_juntos: x.pedidos_juntos,
    evidencia: x.evidencia,
    frase: `${x.nome_a} + ${x.nome_b}: apareceram juntos em ${x.pedidos_juntos} pedidos.`,
  }));
  const venda_cruzada: Array<{
    ao_levar: string;
    nome: string;
    oferecer: string;
    nome_oferta: string;
    confianca_pb: number | null;
    pedidos_juntos: number;
    evidencia: 'comprovado';
  }> = [];
  const visto = new Set<string>();
  for (const x of co.pares) {
    for (const [de, nomeDe, para, nomePara, conf] of [
      [x.produto_a, x.nome_a, x.produto_b, x.nome_b, x.confianca_a_para_b_pb],
      [x.produto_b, x.nome_b, x.produto_a, x.nome_a, x.confianca_b_para_a_pb],
    ] as const) {
      const k = `${de}>${para}`;
      if (visto.has(k)) continue;
      visto.add(k);
      venda_cruzada.push({
        ao_levar: de,
        nome: nomeDe,
        oferecer: para,
        nome_oferta: nomePara,
        confianca_pb: conf,
        pedidos_juntos: x.pedidos_juntos,
        evidencia: 'comprovado',
      });
    }
  }
  venda_cruzada.sort(
    (a, b) => (b.confianca_pb ?? 0) - (a.confianca_pb ?? 0) || a.ao_levar.localeCompare(b.ao_levar),
  );

  // Upsell: mesma categoria, preço vigente maior; é uma SUGESTÃO por regra (não prova que o cliente aceitaria).
  const precos = await db
    .prepare(
      `SELECT p.id AS id, p.nome AS nome, p.categoria AS categoria,
              (SELECT pp.preco_centavos FROM precos_produto pp WHERE pp.empresa_id = p.empresa_id AND pp.produto_id = p.id
                ORDER BY pp.registrado_em DESC, pp.id DESC LIMIT 1) AS preco
         FROM produtos p WHERE p.empresa_id = ? AND p.ativo = 1 AND p.categoria IS NOT NULL`,
    )
    .bind(empresaId)
    .all<{ id: string; nome: string; categoria: string; preco: number | null }>();
  const upsell: Array<{
    de: string;
    nome: string;
    para: string;
    nome_oferta: string;
    categoria: string;
    diferenca_centavos: number;
    evidencia: 'estimativa';
  }> = [];
  for (const base of precos.results) {
    if (base.preco === null || !(co.contagem.get(base.id) ?? 0)) continue;
    const acima = precos.results
      .filter((o) => o.categoria === base.categoria && o.preco !== null && o.preco > base.preco!)
      .sort((a, b) => a.preco! - b.preco! || a.id.localeCompare(b.id))[0];
    if (acima)
      upsell.push({
        de: base.id,
        nome: base.nome,
        para: acima.id,
        nome_oferta: acima.nome,
        categoria: base.categoria,
        diferenca_centavos: acima.preco! - base.preco,
        evidencia: 'estimativa',
      });
  }
  return {
    base: 'pedidos vigentes (sem rascunho, cancelados ou devolvidos)',
    total_pedidos: co.total_pedidos,
    combos,
    venda_cruzada: venda_cruzada.slice(0, 20),
    upsell: upsell.slice(0, 20),
    aviso:
      co.total_pedidos < 5
        ? 'Poucos pedidos: o padrão ainda não é confiável. Nada foi inventado.'
        : null,
  };
}

/** Frequência de recompra e retenção, por cliente VINCULADO a pedidos (nada inferido sem vínculo). */
export async function recompraERetencao(db: D1Database, empresaId: string, hoje: string) {
  const mapa = await datasDePedidosPorCliente(db, empresaId);
  let comUm = 0;
  let recorrentes = 0;
  const intervalos: number[] = [];
  const emAtraso: Array<{
    cliente_id: string;
    ultimo_pedido: string;
    recompra_esperada_em: string;
  }> = [];
  for (const [id, datas] of mapa) {
    const r = analisarRecompra(datas, hoje);
    if (r.pedidos >= 1) comUm++;
    if (r.pedidos >= 2) {
      recorrentes++;
      if (r.intervalo_medio_dias !== null) intervalos.push(r.intervalo_medio_dias);
    }
    if (r.recompra_em_atraso && r.ultimo_pedido && r.recompra_esperada_em)
      emAtraso.push({
        cliente_id: id,
        ultimo_pedido: r.ultimo_pedido,
        recompra_esperada_em: r.recompra_esperada_em,
      });
  }
  emAtraso.sort(
    (a, b) =>
      a.recompra_esperada_em.localeCompare(b.recompra_esperada_em) ||
      a.cliente_id.localeCompare(b.cliente_id),
  );
  return {
    clientes_com_pedido: comUm,
    clientes_recorrentes: recorrentes,
    retencao_pb: pb(recorrentes, comUm),
    intervalo_medio_dias:
      intervalos.length === 0
        ? null
        : Math.round((intervalos.reduce((s, n) => s + n, 0) / intervalos.length) * 10) / 10,
    em_atraso: emAtraso.slice(0, 30),
    evidencia: 'comprovado' as const,
    observacao: 'Só entram clientes com pedidos vinculados; sem vínculo nada é suposto.',
  };
}

export interface MetaParaRitmo {
  id: string;
  nome: string;
  categoria: string;
  inicio: string;
  fim: string;
  alvo: number;
  progresso: number;
  status: string;
}

/**
 * Ritmo de vendas × meta. `previsto_ate_hoje` = alvo proporcional aos dias corridos (ritmo necessário);
 * `projecao_linear` = progresso mantido no mesmo ritmo até o fim — ESTIMATIVA, não promessa.
 */
export function ritmoContraMeta(metas: readonly MetaParaRitmo[], hoje: string) {
  return metas
    .filter(
      (m) => m.status === 'ativa' && (m.categoria === 'faturamento' || m.categoria === 'vendas'),
    )
    .map((m) => {
      const total = dias(m.inicio, m.fim) + 1;
      const decorridos = Math.min(Math.max(dias(m.inicio, hoje) + 1, 0), total);
      const previsto = Math.round((m.alvo * decorridos) / total);
      const projecao = decorridos > 0 ? Math.round((m.progresso / decorridos) * total) : null;
      return {
        meta_id: m.id,
        nome: m.nome,
        categoria: m.categoria,
        alvo: m.alvo,
        dias_total: total,
        dias_decorridos: decorridos,
        realizado: m.progresso,
        previsto_ate_hoje: previsto,
        diferenca_para_previsto: m.progresso - previsto,
        projecao_linear: projecao,
        projecao_atinge_alvo: projecao === null ? null : projecao >= m.alvo,
        evidencia_realizado: 'comprovado' as const,
        evidencia_projecao: 'estimativa' as const,
        situacao:
          decorridos === 0
            ? ('nao_iniciada' as const)
            : m.progresso >= m.alvo
              ? ('atingida' as const)
              : m.progresso >= previsto
                ? ('no_ritmo' as const)
                : ('abaixo_do_ritmo' as const),
      };
    });
}

/** Estoque de produto pronto (disponível e não reservado) × margem bruta histórica já calculada. */
export async function oportunidadesDeEstoque(
  db: D1Database,
  empresaId: string,
  margens: ReadonlyMap<string, { nome: string; margem_bruta_pb: number | null }>,
) {
  const r = await db
    .prepare(
      `SELECT l.produto_id AS produto_id, pr.nome AS nome,
              SUM(l.saldo_milesimos - l.reservado_milesimos) AS livre_milesimos
         FROM lotes l JOIN produtos pr ON pr.id = l.produto_id AND pr.empresa_id = l.empresa_id
        WHERE l.empresa_id = ? AND l.item_tipo = 'produto' AND l.estado = 'disponivel'
        GROUP BY l.produto_id, pr.nome
       HAVING livre_milesimos > 0`,
    )
    .bind(empresaId)
    .all<{ produto_id: string; nome: string; livre_milesimos: number }>();
  return r.results
    .map((x) => {
      const m = margens.get(x.produto_id);
      return {
        produto_id: x.produto_id,
        nome: x.nome,
        livre_unidades: Math.floor(x.livre_milesimos / 1000),
        margem_bruta_pb: m?.margem_bruta_pb ?? null,
        margem_conhecida: m?.margem_bruta_pb != null,
        evidencia: 'comprovado' as const,
        sugestao:
          m?.margem_bruta_pb != null
            ? 'Há estoque disponível e margem histórica conhecida: vale destacar na divulgação.'
            : 'Há estoque disponível, mas a margem ainda é desconhecida (nunca tratada como zero).',
      };
    })
    .sort(
      (a, b) =>
        (b.margem_bruta_pb ?? -1) - (a.margem_bruta_pb ?? -1) ||
        a.produto_id.localeCompare(b.produto_id),
    );
}

/**
 * Campanhas × pedidos: compara a janela após a data prevista com a janela anterior de mesmo tamanho.
 * As janelas são CORRELAÇÃO temporal. Só pedidos com origem verificável registrada (`pedido_origens`: cupom,
 * referência ou link rastreado) entram em `vendas_atribuidas_centavos`; sem eles vale 0 e 'nao_comprovada'.
 */
export async function analiseDeCampanhas(db: D1Database, empresaId: string, janelaDias = 7) {
  const camp = await db
    .prepare(
      `SELECT id, titulo, data_prevista, status FROM conteudos
        WHERE empresa_id = ? AND categoria = 'campanha' AND data_prevista IS NOT NULL AND status <> 'cancelado'
        ORDER BY data_prevista DESC, id LIMIT 30`,
    )
    .bind(empresaId)
    .all<{ id: string; titulo: string; data_prevista: string; status: string }>();
  const out = [];
  for (const c of camp.results) {
    const fimDepois = somarDias(c.data_prevista, janelaDias - 1);
    const iniAntes = somarDias(c.data_prevista, -janelaDias);
    const antesFim = somarDias(c.data_prevista, -1);
    const [antes, depois] = await Promise.all(
      [
        [iniAntes, antesFim],
        [c.data_prevista, fimDepois],
      ].map(([i, f]) =>
        db
          .prepare(
            `SELECT COUNT(DISTINCT p.id) AS pedidos, COALESCE(SUM(it.total_centavos), 0) AS valor
               FROM pedidos p LEFT JOIN pedido_itens it ON it.pedido_id = p.id AND it.empresa_id = p.empresa_id
              WHERE p.empresa_id = ? AND p.estado IN ${ESTADOS_VALIDOS} AND p.data_pedido >= ? AND p.data_pedido <= ?`,
          )
          .bind(empresaId, i, f)
          .first<{ pedidos: number; valor: number }>(),
      ),
    );
    const prova = await db
      .prepare(
        `SELECT COUNT(DISTINCT p.id) AS pedidos, COALESCE(SUM(it.total_centavos), 0) AS valor
           FROM pedido_origens o
           JOIN pedidos p ON p.id = o.pedido_id AND p.empresa_id = o.empresa_id
           LEFT JOIN pedido_itens it ON it.pedido_id = p.id AND it.empresa_id = p.empresa_id
          WHERE o.empresa_id = ? AND o.campanha_id = ? AND p.estado IN ${ESTADOS_VALIDOS}`,
      )
      .bind(empresaId, c.id)
      .first<{ pedidos: number; valor: number }>();
    const comprovados = prova?.pedidos ?? 0;
    out.push({
      campanha_id: c.id,
      titulo: c.titulo,
      data_prevista: c.data_prevista,
      status: c.status,
      janela_dias: janelaDias,
      pedidos_antes: antes?.pedidos ?? 0,
      pedidos_depois: depois?.pedidos ?? 0,
      valor_antes_centavos: antes?.valor ?? 0,
      valor_depois_centavos: depois?.valor ?? 0,
      pedidos_com_evidencia: comprovados,
      vendas_atribuidas_centavos: comprovados > 0 ? (prova?.valor ?? 0) : 0,
      atribuicao:
        comprovados > 0 ? ('comprovada_por_evidencia' as const) : ('nao_comprovada' as const),
      evidencia: 'correlacao' as const,
      leitura:
        'Coincidência de datas, não prova de que a campanha causou as vendas. Para comprovar, registre a origem no pedido.',
    });
  }
  return out;
}
