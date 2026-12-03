import { useEffect, useId, useMemo, useRef } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { inteiro, lista, obj, texto, textoOuNulo } from '../../api/validadores';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Campos } from '../../componentes/Secao';
import { Tabela } from '../../componentes/Tabela';
import { veDadosDeCliente } from '../../seguranca';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { idCurto, rotuloEstadoPedido } from '../comum/rotulos03c';
import { formatarData } from '../minha-empresa/periodo';

function validarHistorico(bruto: unknown, clienteId: string, verPedidos: boolean) {
  const resposta = obj(bruto);
  const cliente = obj(resposta.cliente);
  if (texto(cliente.id) !== clienteId) throw new Error('Histórico de outro cliente');
  const recompra = verPedidos ? obj(resposta.recompra) : null;
  const intervalo = recompra?.intervalo_medio_dias;
  if (
    intervalo !== null &&
    intervalo !== undefined &&
    (typeof intervalo !== 'number' || !Number.isFinite(intervalo) || intervalo < 0)
  ) {
    throw new Error('Intervalo de recompra inválido');
  }
  return {
    nome: texto(cliente.nome),
    recompra: recompra
      ? {
          pedidos: inteiro(recompra.pedidos),
          ultimoPedido: textoOuNulo(recompra.ultimo_pedido),
          esperadoEm: textoOuNulo(recompra.recompra_esperada_em),
          intervalo: intervalo ?? null,
        }
      : null,
    pedidos: verPedidos
      ? lista(resposta.pedidos).map((linha) => {
          const p = obj(linha);
          return {
            id: texto(p.id),
            data: texto(p.data_pedido),
            entrega: textoOuNulo(p.data_entrega_prevista),
            estado: texto(p.estado),
          };
        })
      : [],
    atendimentos: lista(resposta.atendimentos).map((linha) => {
      const a = obj(linha);
      return {
        id: texto(a.id),
        data: texto(a.data),
        canal: texto(a.canal),
        status: texto(a.status),
      };
    }),
  };
}

const CANAIS = new Map([
  ['whatsapp', 'WhatsApp'],
  ['instagram', 'Instagram'],
  ['email', 'E-mail'],
  ['telefone', 'Telefone'],
  ['presencial', 'Presencial'],
  ['outro', 'Outro'],
]);

export function HistoricoCliente({
  clienteId,
  aoFechar,
}: {
  clienteId: string;
  aoFechar: () => void;
}) {
  const { sessao } = useSessaoAtiva();
  const temAcesso = pode(sessao, 'clientes:ler') && veDadosDeCliente(sessao.perfil);
  const verPedidos = pode(sessao, 'pedidos:ler');
  const validar = useMemo(
    () => (bruto: unknown) => validarHistorico(bruto, clienteId, verPedidos),
    [clienteId, verPedidos],
  );
  const { estado, recarregar } = useConsulta(
    temAcesso ? `/api/clientes/${encodeURIComponent(clienteId)}/historico` : null,
    validar,
  );
  const titulo = useId();
  const cabecalho = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (temAcesso) cabecalho.current?.focus();
  }, [clienteId, temAcesso]);

  if (!temAcesso) return null;
  return (
    <section className="cartao" aria-labelledby={titulo}>
      <h3 id={titulo} ref={cabecalho} tabIndex={-1}>
        Histórico do cliente
      </h3>
      <Botao variante="secundario" onClick={aoFechar}>
        Fechar histórico
      </Botao>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando histórico do cliente">
        {(h) => (
          <>
            <p>{h.nome}</p>
            {h.recompra ? (
              <>
                <h4>Pedidos vinculados e recompra</h4>
                <Campos
                  itens={[
                    ['Pedidos considerados na recompra', String(h.recompra.pedidos)],
                    ['Último pedido considerado', formatarData(h.recompra.ultimoPedido)],
                    [
                      'Intervalo médio',
                      h.recompra.intervalo === null
                        ? 'Sem informação'
                        : `${h.recompra.intervalo.toLocaleString('pt-BR')} dias`,
                    ],
                    ['Referência de próxima compra', formatarData(h.recompra.esperadoEm)],
                  ]}
                />
                {h.pedidos.length === 0 ? (
                  <p className="nota">Nenhum pedido vinculado a este cliente.</p>
                ) : (
                  <Tabela
                    legenda="Pedidos vinculados a este cliente"
                    linhas={h.pedidos}
                    limiteDoServidor={200}
                    chave={(p) => p.id}
                    colunas={[
                      {
                        id: 'pedido',
                        titulo: 'Pedido',
                        celula: (p) => (
                          <Link className="link-alvo" para={`/pedidos/${encodeURIComponent(p.id)}`}>
                            #{idCurto(p.id)}
                          </Link>
                        ),
                      },
                      { id: 'data', titulo: 'Data', celula: (p) => formatarData(p.data) },
                      {
                        id: 'entrega',
                        titulo: 'Entrega prevista',
                        celula: (p) => formatarData(p.entrega),
                      },
                      {
                        id: 'situacao',
                        titulo: 'Situação',
                        celula: (p) => rotuloEstadoPedido(p.estado),
                      },
                    ]}
                  />
                )}
              </>
            ) : null}
            <h4>Atendimentos registrados</h4>
            {h.atendimentos.length === 0 ? (
              <p className="nota">Nenhum atendimento registrado para este cliente.</p>
            ) : (
              <Tabela
                legenda="Atendimentos deste cliente"
                linhas={h.atendimentos}
                limiteDoServidor={200}
                chave={(a) => a.id}
                colunas={[
                  { id: 'data', titulo: 'Data', celula: (a) => formatarData(a.data) },
                  {
                    id: 'canal',
                    titulo: 'Canal',
                    celula: (a) => CANAIS.get(a.canal) ?? 'Não informado',
                  },
                  {
                    id: 'situacao',
                    titulo: 'Situação',
                    celula: (a) =>
                      a.status === 'resolvido'
                        ? 'Resolvido'
                        : a.status === 'aberto'
                          ? 'Em aberto'
                          : 'Não informada',
                  },
                ]}
              />
            )}
          </>
        )}
      </Carga>
    </section>
  );
}
