import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useConsulta } from '../../api/useConsulta';
import {
  criarValidadorPedido,
  criarValidadorPedidos,
  validarContas,
  validarMovimentosFinanceiros,
  validarInsumos,
  validarReceitas,
  type PedidoDetalhe,
} from '../../api/validadores03c';
import { validarFornecedores } from '../../api/validadores03d';
import {
  validarClientes,
  validarConteudos,
  validarContasSociais,
  validarPublicacoesSociais,
  validarMateriais,
  validarMetas,
  validarRespostasRapidas,
} from '../../api/validadoresConclusao';
import { veDadosDeCliente } from '../../seguranca';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { formatarCentavos } from '../../formato/centavos';
import { idCurto, rotuloEstadoPedido, rotuloTipoMovimento } from '../comum/rotulos03c';
import { formatarData } from '../minha-empresa/periodo';
import type { ContextoMontagem, OpcaoCampo, TipoCampo } from './formularios';

/**
 * Listas de cadastros que os formulários usam como seletores (receitas, insumos, fornecedores,
 * contas, pedidos). Vêm das MESMAS rotas de leitura das telas, já com as permissões e a projeção
 * por perfil do servidor; a interface só lista e repassa o identificador escolhido. Só consulta o
 * que o formulário aberto usa e o que o perfil pode ler.
 */
export type TipoDeLista =
  | 'receita'
  | 'produto'
  | 'insumo'
  | 'fornecedor'
  | 'conta'
  | 'pedido'
  | 'cliente'
  | 'respostaRapida'
  | 'conteudoItem'
  | 'material'
  | 'meta'
  | 'movimento'
  | 'contaSocial'
  | 'publicacaoSocial';
export const TIPOS_DE_LISTA: readonly TipoCampo[] = [
  'receita',
  'produto',
  'insumo',
  'fornecedor',
  'conta',
  'pedido',
  'cliente',
  'respostaRapida',
  'conteudoItem',
  'material',
  'meta',
  'movimento',
  'contaSocial',
  'publicacaoSocial',
];

export interface EstadoDeLista {
  situacao: 'nao-usada' | 'sem-permissao' | 'carregando' | 'erro' | 'ok';
  opcoes: OpcaoCampo[];
  recarregar: () => void;
}

interface Valor {
  lista: (t: TipoDeLista) => EstadoDeLista;
  montagem: ContextoMontagem;
}
const Contexto = createContext<Valor | null>(null);

export const useOpcoes = (): Valor => {
  const v = useContext(Contexto);
  if (!v) throw new Error('Uso fora do provedor de opções');
  return v;
};

export function ProvedorDeOpcoes({
  usadas,
  children,
}: {
  usadas: ReadonlySet<TipoCampo>;
  children: ReactNode;
}) {
  const { sessao } = useSessaoAtiva();
  const caminho = (
    t: TipoDeLista | readonly TipoDeLista[],
    rota: string,
    permissao: Parameters<typeof pode>[1],
  ) =>
    (Array.isArray(t) ? t : [t]).some((x) => usadas.has(x)) && pode(sessao, permissao)
      ? rota
      : null;
  const validarPedidos = useMemo(() => criarValidadorPedidos(sessao.perfil), [sessao.perfil]);

  const receitas = useConsulta(
    caminho(['receita', 'produto'], '/api/memoria/receitas', 'receitas:ler'),
    validarReceitas,
  );
  const insumos = useConsulta(
    caminho('insumo', '/api/memoria/insumos', 'memoria:ler'),
    validarInsumos,
  );
  const fornecedores = useConsulta(
    caminho('fornecedor', '/api/fornecedores', 'compras:ler'),
    validarFornecedores,
  );
  const contas = useConsulta(
    caminho('conta', '/api/financeiro/contas', 'financeiro:ler'),
    validarContas,
  );
  const pedidos = useConsulta(caminho('pedido', '/api/pedidos', 'pedidos:ler'), validarPedidos);
  const clientes = useConsulta(
    caminho('cliente', '/api/clientes', 'clientes:ler'),
    validarClientes,
  );
  const respostasRapidas = useConsulta(
    caminho('respostaRapida', '/api/respostas-rapidas', 'clientes:ler'),
    validarRespostasRapidas,
  );
  const conteudos = useConsulta(
    caminho('conteudoItem', '/api/conteudos', 'conteudo:ler'),
    validarConteudos,
  );
  const materiais = useConsulta(
    caminho('material', '/api/materiais?status=ativo', 'conteudo:ler'),
    validarMateriais,
  );
  const movimentos = useConsulta(
    caminho('movimento', '/api/financeiro/movimentos', 'financeiro:ler'),
    validarMovimentosFinanceiros,
  );
  const contasSociais = useConsulta(
    caminho('contaSocial', '/api/social/contas', 'conteudo:ler'),
    validarContasSociais,
  );
  const publicacoesSociais = useConsulta(
    caminho('publicacaoSocial', '/api/social/publicacoes', 'conteudo:ler'),
    validarPublicacoesSociais,
  );
  const metas = useConsulta(caminho('meta', '/api/metas', 'financeiro:ler'), validarMetas);

  const valor = useMemo<Valor>(() => {
    const cliente = veDadosDeCliente(sessao.perfil);
    const ok = <T,>(c: { estado: { tipo: string; dados?: T } }): T | null =>
      c.estado.tipo === 'ok' ? (c.estado.dados as T) : null;
    const montar = (
      t: TipoDeLista,
      c: { estado: { tipo: string }; recarregar: () => void },
      permissao: Parameters<typeof pode>[1],
      opcoes: () => OpcaoCampo[],
    ): EstadoDeLista => ({
      situacao: !usadas.has(t)
        ? 'nao-usada'
        : !pode(sessao, permissao)
          ? 'sem-permissao'
          : c.estado.tipo === 'ok'
            ? 'ok'
            : c.estado.tipo === 'erro'
              ? 'erro'
              : 'carregando',
      opcoes: c.estado.tipo === 'ok' ? opcoes() : [],
      recarregar: c.recarregar,
    });
    const rec = ok(receitas) ?? [];
    const ins = ok(insumos) ?? [];
    const forn = ok(fornecedores) ?? [];
    const nomes = {
      produto: new Map(rec.map((r) => [r.produtoId, r.nome])),
      insumo: new Map(ins.map((i) => [i.id, i.nome])),
      fornecedor: new Map(forn.map((f) => [f.id, f.nome])),
    };
    const listas: Record<TipoDeLista, EstadoDeLista> = {
      receita: montar('receita', receitas, 'receitas:ler', () =>
        rec.map((r) => ({ valor: r.id, rotulo: r.nome })),
      ),
      // O produto do cardápio é o da receita (identificador de produto).
      produto: montar('produto', receitas, 'receitas:ler', () =>
        rec.map((r) => ({ valor: r.produtoId, rotulo: r.nome })),
      ),
      insumo: montar('insumo', insumos, 'memoria:ler', () =>
        ins.map((i) => ({
          valor: i.id,
          rotulo: i.tipo === 'embalagem' ? `${i.nome} (embalagem)` : i.nome,
        })),
      ),
      fornecedor: montar('fornecedor', fornecedores, 'compras:ler', () =>
        forn.map((f) => ({ valor: f.id, rotulo: f.nome })),
      ),
      conta: montar('conta', contas, 'financeiro:ler', () =>
        (ok(contas) ?? []).filter((c) => c.ativa).map((c) => ({ valor: c.id, rotulo: c.nome })),
      ),
      cliente: montar('cliente', clientes, 'clientes:ler', () =>
        (ok(clientes) ?? [])
          .filter((c) => c.ativo)
          .map((c) => ({ valor: `${c.id}@${c.versao}`, rotulo: c.nome })),
      ),
      respostaRapida: montar('respostaRapida', respostasRapidas, 'clientes:ler', () =>
        (ok(respostasRapidas) ?? []).map((r) => ({
          valor: `${r.id}@${r.versao}`,
          rotulo: `${r.titulo} (${r.ativa ? 'ativa' : 'desativada'}, v${r.versao})`,
        })),
      ),
      conteudoItem: montar('conteudoItem', conteudos, 'conteudo:ler', () =>
        (ok(conteudos) ?? []).map((c) => ({
          valor: `${c.id}@${c.versao}`,
          rotulo: `${c.titulo} (${c.categoria === 'campanha' ? 'campanha' : 'publicação'}, v${c.versao})`,
        })),
      ),
      material: montar('material', materiais, 'conteudo:ler', () =>
        (ok(materiais) ?? []).map((m) => ({
          valor: `${m.id}@${m.versao}`,
          rotulo: `${m.nome} (${m.natureza === 'aprovado' ? 'ativo aprovado' : 'referência'}, v${m.versao})`,
        })),
      ),
      contaSocial: montar('contaSocial', contasSociais, 'conteudo:ler', () =>
        (ok(contasSociais)?.contas ?? [])
          .filter((c) => c.ativa)
          .map((c) => ({ valor: c.id, rotulo: `${c.nome} (${c.plataforma}, simulada)` })),
      ),
      publicacaoSocial: montar('publicacaoSocial', publicacoesSociais, 'conteudo:ler', () =>
        (ok(publicacoesSociais)?.publicacoes ?? [])
          .filter((p) => ['agendada', 'incerta', 'requer_intervencao'].includes(p.estado))
          .map((p) => ({
            valor: p.id,
            rotulo: `${p.titulo ?? 'Publicação'} (${p.plataforma}, ${p.estado})`,
          })),
      ),
      meta: montar('meta', metas, 'financeiro:ler', () =>
        (ok(metas)?.metas ?? []).map((m) => ({ valor: `${m.id}@${m.versao}`, rotulo: m.nome })),
      ),
      movimento: montar('movimento', movimentos, 'financeiro:ler', () =>
        (ok(movimentos) ?? []).map((m) => ({
          valor: m.id,
          rotulo: `${formatarData(m.dataCaixa)} · ${rotuloTipoMovimento(m.tipo)} · ${formatarCentavos(m.valorCentavos)}${m.contraparte ? ` · ${m.contraparte}` : ''} (#${idCurto(m.id)})`,
        })),
      ),
      pedido: montar('pedido', pedidos, 'pedidos:ler', () =>
        (ok(pedidos) ?? []).map((p) => ({
          valor: p.id,
          rotulo: `#${idCurto(p.id)} · ${cliente && p.clienteNome ? `${p.clienteNome} · ` : ''}entrega prevista ${formatarData(p.dataEntregaPrevista)} · ${rotuloEstadoPedido(p.estado)}`,
        })),
      ),
    };
    return {
      lista: (t) => listas[t],
      montagem: { nome: (f, id) => nomes[f].get(id) ?? '' },
    };
  }, [
    sessao,
    usadas,
    receitas,
    insumos,
    fornecedores,
    contas,
    pedidos,
    clientes,
    respostasRapidas,
    conteudos,
    materiais,
    metas,
    movimentos,
    contasSociais,
    publicacoesSociais,
  ]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** Itens do pedido escolhido (para a entrega parcial). Só consulta com um pedido selecionado. */
export function useItensDoPedido(pedidoId: string): {
  situacao: 'sem-pedido' | 'carregando' | 'erro' | 'ok';
  opcoes: OpcaoCampo[];
} {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorPedido(sessao.perfil), [sessao.perfil]);
  const consulta = useConsulta<PedidoDetalhe>(
    pedidoId !== '' && pode(sessao, 'pedidos:ler') ? `/api/pedidos/${pedidoId}` : null,
    validar,
  );
  if (pedidoId === '') return { situacao: 'sem-pedido', opcoes: [] };
  if (consulta.estado.tipo === 'erro') return { situacao: 'erro', opcoes: [] };
  if (consulta.estado.tipo !== 'ok') return { situacao: 'carregando', opcoes: [] };
  return {
    situacao: 'ok',
    opcoes: consulta.estado.dados.itens.map((i) => ({
      valor: i.id,
      rotulo: `${i.produtoNome} · pedido ${i.quantidade} · já entregue ${i.entregue}`,
    })),
  };
}
