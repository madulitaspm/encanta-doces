import { useMemo } from 'react';
import { criarValidadorCompromissos, LIMITE_LISTAS } from '../../api/validadores';
import { useConsulta } from '../../api/useConsulta';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import {
  EstadoCarregando,
  EstadoErro,
  EstadoVazio,
  SemInformacao,
} from '../../componentes/estados';
import { contarComLimite, ehZeroConhecido, rotuloContagem } from '../../formato/contagem';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { formatarData } from './periodo';

const MOSTRAR = 8;

/**
 * Compromissos com tipo, responsável, prazo e estado. A descrição (texto livre) só aparece para a
 * proprietária: para os demais perfis ela nem entra no estado (validador por perfil, N6).
 */
export function CartaoCompromissos() {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorCompromissos(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta('/api/compromissos', validar);
  const pendentes = estado.tipo === 'ok' ? estado.dados.filter((c) => c.estado === 'pendente') : [];
  // A rota devolve no máximo 500 registros ordenados por estado ('pendente' vem POR ÚLTIMO): no
  // limite, os pendentes podem ter ficado de fora. Nunca afirmar "nenhum" nem um total exato.
  const contagem =
    estado.tipo === 'ok'
      ? contarComLimite(estado.dados.length, pendentes.length, LIMITE_LISTAS)
      : null;
  return (
    <CartaoIndicador titulo="Compromissos pendentes" fonte="Compromissos (/api/compromissos)">
      {estado.tipo === 'erro' ? (
        <EstadoErro erro={estado.erro} aoTentarDeNovo={recarregar} />
      ) : contagem === null ? (
        <EstadoCarregando />
      ) : contagem.tipo === 'indeterminada' ? (
        <p className="estado estado-vazio">
          <SemInformacao
            motivo={`a consulta atingiu o limite de ${LIMITE_LISTAS} registros e nenhum pendente veio entre eles`}
          />
        </p>
      ) : ehZeroConhecido(contagem) ? (
        <EstadoVazio>Nenhum compromisso pendente.</EstadoVazio>
      ) : (
        <>
          <p className="cartao-valor">
            {rotuloContagem(contagem)}{' '}
            {contagem.tipo === 'exata' && contagem.quantidade === 1 ? 'pendente' : 'pendentes'}
          </p>
          {contagem.tipo === 'minimo' ? (
            <p className="nota">
              A consulta devolve no máximo {LIMITE_LISTAS} registros: pode haver mais pendentes.
            </p>
          ) : null}
          <ul className="lista-simples">
            {pendentes.slice(0, MOSTRAR).map((c) => (
              <li key={c.id}>
                <strong>{c.tipo}</strong> · {c.responsavel} ·{' '}
                {c.prazo === null ? 'sem prazo definido' : `prazo ${formatarData(c.prazo)}`}
                {c.descricao ? <span className="nota"> — {c.descricao}</span> : null}
              </li>
            ))}
          </ul>
          {pendentes.length > MOSTRAR ? (
            <p className="nota">
              Mostrando {MOSTRAR} de {pendentes.length}.
            </p>
          ) : null}
        </>
      )}
    </CartaoIndicador>
  );
}
