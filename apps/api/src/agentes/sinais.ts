import { dataLocal } from '@encanta/domain';
import type { IdGuardiao } from '@encanta/guardians';
import { pode, type Permissao, type PrincipalUsuario } from '../auth/rbac';
import { fusoDaEmpresa } from '../central/consultas';
import { podeNaSala } from '../conversas/servico';
import { apurarLucro } from '../lucro/servico';
import { apurarMetas } from '../metas/servico';
import { analisarRecompra, datasDePedidosPorCliente } from '../clientes/analise';
import { MemoriaEmpresa } from '../memoria/memoria';

type Contagem = {
  guardiao: IdGuardiao;
  tipo: string;
  permissao: Permissao;
  sql: string;
  temData?: boolean;
};
const CONTAGENS: readonly Contagem[] = [
  {
    guardiao: 'financeiro',
    tipo: 'prazos_financeiros',
    permissao: 'financeiro:ler',
    sql: "SELECT COUNT(*) AS n FROM alertas_financeiros WHERE empresa_id = ? AND estado = 'aberto'",
  },
  {
    guardiao: 'producao',
    tipo: 'estoque',
    permissao: 'alertas:ler',
    sql: "SELECT COUNT(*) AS n FROM alertas WHERE empresa_id = ? AND estado = 'aberto'",
  },
  {
    guardiao: 'atendimento',
    tipo: 'atendimentos',
    permissao: 'clientes:ler',
    sql: "SELECT COUNT(*) AS n FROM atendimentos WHERE empresa_id = ? AND status = 'aberto'",
  },
  {
    guardiao: 'conteudo',
    tipo: 'publicacoes_atrasadas',
    permissao: 'conteudo:ler',
    temData: true,
    sql: "SELECT COUNT(*) AS n FROM conteudos WHERE empresa_id = ? AND status IN ('rascunho', 'revisao', 'aprovado', 'programado') AND data_prevista < ?",
  },
  {
    guardiao: 'conteudo',
    tipo: 'campanhas_proximas',
    permissao: 'conteudo:ler',
    temData: true,
    sql: `SELECT COUNT(*) AS n FROM conteudos WHERE empresa_id = ?1 AND categoria = 'campanha'
      AND status IN ('rascunho', 'revisao', 'aprovado', 'programado')
      AND data_prevista BETWEEN ?2 AND date(?2, '+7 days')`,
  },
  {
    guardiao: 'planner',
    tipo: 'compromissos_atrasados',
    permissao: 'alertas:ler',
    temData: true,
    sql: "SELECT COUNT(*) AS n FROM compromissos WHERE empresa_id = ? AND estado = 'pendente' AND prazo < ?",
  },
];

/** Resumo de fatos já autorizados. Os alertas de domínio continuam no Cron e não há novos envios. */
export async function sinaisDoConselho(db: D1Database, u: PrincipalUsuario, agora: number) {
  const podeVer = (guardiao: IdGuardiao, permissao: Permissao) =>
    podeNaSala(u.perfil, guardiao) && pode(u, permissao);
  const itens = CONTAGENS.filter((s) => podeVer(s.guardiao, s.permissao));
  const financeiro = podeVer('precificacao', 'financeiro:ler');
  const metas = podeVer('vendas', 'financeiro:ler');
  const recompra = podeVer('atendimento', 'clientes:ler') && pode(u, 'pedidos:ler');
  if (!itens.length && !financeiro && !metas && !recompra) return [];
  const fuso = await fusoDaEmpresa(db, u.empresaId);
  const hoje = dataLocal(agora, fuso);
  const [dados, custos, progresso, historico] = await Promise.all([
    itens.length
      ? db.batch(
          itens.map((i) => db.prepare(i.sql).bind(u.empresaId, ...(i.temData ? [hoje] : []))),
        )
      : [],
    financeiro
      ? new MemoriaEmpresa(db, u.empresaId)
          .parametrosVigentes()
          .then((param) => apurarLucro(db, u.empresaId, hoje, param, false))
      : null,
    metas ? apurarMetas(db, u.empresaId, fuso) : [],
    recompra ? datasDePedidosPorCliente(db, u.empresaId) : null,
  ]);
  const sinais = itens.map(({ guardiao, tipo }, i) => ({
    guardiao,
    tipo,
    quantidade: (dados[i]?.results[0] as { n: number } | undefined)?.n ?? 0,
  }));
  if (custos)
    sinais.push({
      guardiao: 'precificacao',
      tipo: 'aumentos_de_custo',
      quantidade: custos.alertas_aumento_de_custo.length,
    });
  if (metas)
    sinais.push({
      guardiao: 'vendas',
      tipo: 'metas_com_prazo_atingido',
      quantidade: progresso.filter((m) => m.status === 'ativa' && m.fim <= hoje && !m.atingida)
        .length,
    });
  if (historico)
    sinais.push({
      guardiao: 'atendimento',
      tipo: 'referencias_de_recompra',
      quantidade: [...historico.values()].filter(
        (d) => analisarRecompra(d, hoje).recompra_em_atraso === true,
      ).length,
    });
  return sinais.filter((s) => s.quantidade > 0);
}
