import { useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarEsquecida, validarMemorias } from '../../api/validadoresConclusao';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { EstadoVazio } from '../../componentes/estados';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { nomeDoGuardiao } from '../central/rotulos';

/**
 * Memória dos Guardiões: as notas curtas que os Guardiões gravaram a SEU pedido, só as suas
 * (nunca de outra pessoa). Dá para apagar uma nota; apagar não altera nenhum dado da empresa.
 */
export function Memoria() {
  const { cliente, sessao } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta('/api/minha-memoria', validarMemorias);
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);

  async function esquecer(id: string) {
    setAviso(null);
    setConfirmar(null);
    try {
      await cliente.enviar(`/api/minha-memoria/${id}/esquecer`, {}, validarEsquecida);
      setAviso('Nota apagada.');
      recarregar();
    } catch {
      setAviso('Não foi possível apagar a nota agora.');
    }
  }

  return (
    <>
      <h1>Memória dos Guardiões</h1>
      <p className="nota">
        São lembretes que os Guardiões guardaram a seu pedido para as próximas conversas. Só você vê
        as suas notas. Apagar uma nota não muda pedidos, estoque, receitas nem finanças.
      </p>
      {aviso ? (
        <p role="status" className="nota">
          {aviso}
        </p>
      ) : null}
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando a memória">
        {(notas) =>
          notas.length === 0 ? (
            <EstadoVazio>Nenhuma nota guardada.</EstadoVazio>
          ) : (
            <ul className="lista-cartoes" aria-label="Notas guardadas">
              {notas.map((n) => (
                <li key={n.id} className="cartao">
                  <p className="nota">
                    {nomeDoGuardiao(n.guardiao)} ·{' '}
                    {new Date(n.criadoEm).toLocaleString('pt-BR', {
                      timeZone: sessao.fuso,
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </p>
                  <p>{n.conteudo}</p>
                  {confirmar === n.id ? (
                    <>
                      <Botao variante="primario" onClick={() => esquecer(n.id)}>
                        Apagar de vez
                      </Botao>{' '}
                      <Botao variante="secundario" onClick={() => setConfirmar(null)}>
                        Manter
                      </Botao>
                    </>
                  ) : (
                    <Botao variante="secundario" onClick={() => setConfirmar(n.id)}>
                      Apagar esta nota
                    </Botao>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Carga>
    </>
  );
}
