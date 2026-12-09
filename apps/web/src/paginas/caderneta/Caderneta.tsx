import QRCode from 'qrcode';
import { useEffect, useId, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarCaderneta, validarExtrato, validarLembretes } from '../../api/validadoresCaderneta';
import { obj, texto } from '../../api/validadores';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { formatarCentavos } from '../../formato/centavos';
import { formatarData } from '../minha-empresa/periodo';

/**
 * Caderneta Encantada (leitura). Só mostra o que o Financeiro já registra: parcelas a receber,
 * ajustes e alocações de recebimento. Nada é calculado ou gravado aqui; o Pix é um código
 * determinístico gerado no aparelho a partir do saldo informado pelo servidor.
 */
function Pix({ saldoCentavos }: { saldoCentavos: number }) {
  const idChave = useId();
  const [chave, setChave] = useState('');
  const [nome, setNome] = useState('Encanta Doces');
  const [cidade, setCidade] = useState('');
  const [qr, setQr] = useState<{ payload: string; svg: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const pronto = chave.trim() !== '' && cidade.trim() !== '' && nome.trim() !== '';
  const consulta = useConsulta(
    pronto
      ? `/api/caderneta/pix?${new URLSearchParams({
          chave: chave.trim(),
          nome,
          cidade,
          valor_centavos: String(saldoCentavos),
          txid: 'CADERNETA',
        }).toString()}`
      : null,
    (b) => texto(obj(b).payload),
  );
  const payload = consulta.estado.tipo === 'ok' ? consulta.estado.dados : null;
  useEffect(() => {
    let vivo = true;
    if (!payload) return;
    void QRCode.toString(payload, { type: 'svg', margin: 1 }).then((svg) => {
      if (vivo) setQr({ payload, svg });
    });
    return () => {
      vivo = false;
    };
  }, [payload]);
  const svg = qr && qr.payload === payload ? qr.svg : null;
  return (
    <div className="caderneta-pix">
      <h4>Pix para este saldo</h4>
      <p className="nota">
        A chave Pix fica só nesta tela (não é gravada). Confira nome, cidade e valor antes de
        compartilhar.
      </p>
      <div className="campo">
        <label htmlFor={idChave}>Chave Pix da Encanta Doces</label>
        <input id={idChave} value={chave} onChange={(e) => setChave(e.target.value)} />
      </div>
      <div className="campo">
        <label htmlFor={`${idChave}-n`}>Nome do recebedor</label>
        <input id={`${idChave}-n`} value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      <div className="campo">
        <label htmlFor={`${idChave}-c`}>Cidade</label>
        <input id={`${idChave}-c`} value={cidade} onChange={(e) => setCidade(e.target.value)} />
      </div>
      {consulta.estado.tipo === 'erro' ? (
        <p role="alert">Dados do Pix inválidos ou indisponíveis.</p>
      ) : null}
      {payload ? (
        <>
          <p>
            Valor do código: <strong>{formatarCentavos(saldoCentavos)}</strong>
          </p>
          {svg ? (
            <img
              className="caderneta-qr"
              alt="QR Code do Pix"
              width={200}
              height={200}
              src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`}
            />
          ) : null}
          <p className="texto-livre caderneta-copia" aria-label="Pix Copia e Cola">
            {payload}
          </p>
          <Botao
            variante="secundario"
            onClick={() => {
              void navigator.clipboard?.writeText(payload).then(() => setCopiado(true));
            }}
          >
            {copiado ? 'Copiado' : 'Copiar Pix Copia e Cola'}
          </Botao>
        </>
      ) : null}
    </div>
  );
}

function Extrato({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/caderneta/clientes/${id}`, validarExtrato);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando o extrato">
      {(e) => (
        <div>
          <h3>Extrato de {e.nome}</h3>
          <p>
            Pendente: <strong>{formatarCentavos(e.resumo.pendenteCentavos)}</strong> · Vencido:{' '}
            <strong>{formatarCentavos(e.resumo.vencidoCentavos)}</strong>
          </p>
          <div className="tab">
            <table>
              <caption>Parcelas a receber</caption>
              <thead>
                <tr>
                  <th scope="col">Vencimento</th>
                  <th scope="col">Valor</th>
                  <th scope="col">Recebido</th>
                  <th scope="col">Saldo</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {e.parcelas.map((p) => (
                  <tr key={p.parcelaId}>
                    <td>{formatarData(p.vencimento)}</td>
                    <td>{formatarCentavos(p.liquidoCentavos)}</td>
                    <td>{formatarCentavos(p.alocadoCentavos)}</td>
                    <td>{formatarCentavos(p.saldoCentavos)}</td>
                    <td>
                      {p.saldoCentavos <= 0 ? (
                        <Etiqueta tom="sucesso">Quitada</Etiqueta>
                      ) : p.vencida ? (
                        <Etiqueta tom="critico">Vencida há {p.diasDeAtraso} dia(s)</Etiqueta>
                      ) : (
                        <Etiqueta tom="atencao">A vencer</Etiqueta>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h4>Histórico de recebimentos</h4>
          {e.recebimentos.length === 0 ? (
            <EstadoVazio>Nenhum recebimento registrado.</EstadoVazio>
          ) : (
            <ul className="lista-simples" aria-label="Recebimentos">
              {e.recebimentos.map((r) => (
                <li key={r.id}>
                  {formatarData(r.dataCaixa)} · {formatarCentavos(r.valorCentavos)}
                  {r.estorno ? ' (estorno)' : ''}
                </li>
              ))}
            </ul>
          )}
          {e.resumo.pendenteCentavos > 0 ? <Pix saldoCentavos={e.resumo.pendenteCentavos} /> : null}
        </div>
      )}
    </Carga>
  );
}

const MOTIVOS: Record<string, string> = {
  SEM_SALDO: 'sem saldo pendente',
  SEM_CONSENTIMENTO: 'sem consentimento registrado',
  AINDA_NAO_VENCEU: 'ainda não venceu',
  JA_ENVIADO: 'lembrete já enviado',
  ATENDIMENTO_HUMANO: 'em atendimento humano',
  ENVIO_TARIFADO_NAO_AUTORIZADO: 'envio tarifado não autorizado',
  SEM_CHAVE_PIX: 'chave Pix não informada',
};

/** Prévia dos lembretes: o servidor decide e monta a mensagem; nada é enviado. */
function Lembretes() {
  const { estado, recarregar } = useConsulta('/api/caderneta/lembretes', validarLembretes);
  return (
    <Secao titulo="Lembretes pelo WhatsApp (prévia)">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando os lembretes">
        {(d) => (
          <>
            <p className="nota">
              Envio {d.envio}. {d.motivoDoEnvioDesativado}
            </p>
            {d.itens.length === 0 ? (
              <EstadoVazio>Nenhum lembrete a preparar.</EstadoVazio>
            ) : (
              <ul className="lista-cartoes" aria-label="Lembretes preparados">
                {d.itens.map((i) => (
                  <li key={i.clienteId} className="cartao">
                    <strong>{i.nome}</strong>
                    <p>
                      Pendente {formatarCentavos(i.pendenteCentavos)}
                      {i.vencidoCentavos > 0
                        ? ` · vencido ${formatarCentavos(i.vencidoCentavos)}`
                        : ''}
                    </p>
                    <p className="nota">{i.mensagem}</p>
                    <Etiqueta tom={i.podeEnviar ? 'sucesso' : 'atencao'}>
                      {i.podeEnviar
                        ? 'Pronto (envio desativado)'
                        : `Bloqueado: ${i.motivos.map((m) => MOTIVOS[m] ?? m).join(', ')}`}
                    </Etiqueta>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Carga>
    </Secao>
  );
}

export function Caderneta() {
  const { estado, recarregar } = useConsulta('/api/caderneta', validarCaderneta);
  const [aberto, setAberto] = useState<string | null>(null);
  return (
    <Secao titulo="Caderneta Encantada">
      <p className="nota">
        Valores pendentes por cliente, a partir das parcelas a receber do Financeiro. Baixas e
        vencimentos personalizados seguem pela Central de Aprovações.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a caderneta">
        {(d) =>
          d.clientes.length === 0 ? (
            <EstadoVazio>Nenhum valor pendente na caderneta.</EstadoVazio>
          ) : (
            <ul className="lista-cartoes" aria-label="Clientes com valores pendentes">
              {d.clientes.map((c) => (
                <li key={c.clienteId} className="cartao">
                  <strong>{c.nome ?? 'Cliente'}</strong>
                  <p>
                    Pendente {formatarCentavos(c.pendenteCentavos)}
                    {c.vencidoCentavos > 0 ? (
                      <>
                        {' '}
                        ·{' '}
                        <Etiqueta tom="critico">
                          Vencido {formatarCentavos(c.vencidoCentavos)}
                        </Etiqueta>
                      </>
                    ) : null}
                  </p>
                  {c.proximoVencimento ? (
                    <p className="nota">Próximo vencimento: {formatarData(c.proximoVencimento)}</p>
                  ) : null}
                  <Botao
                    variante="secundario"
                    aria-expanded={aberto === c.clienteId}
                    onClick={() => setAberto(aberto === c.clienteId ? null : c.clienteId)}
                  >
                    {aberto === c.clienteId ? 'Fechar extrato' : 'Ver extrato'}
                  </Botao>
                  {aberto === c.clienteId ? <Extrato id={c.clienteId} /> : null}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
      <Lembretes />
    </Secao>
  );
}
