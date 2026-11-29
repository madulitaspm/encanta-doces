import { useMemo } from 'react';
import { criarValidadorCompromissos, LIMITE_LISTAS } from '../../api/validadores';
import { useConsulta } from '../../api/useConsulta';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { EstadoCarregando, EstadoErro, EstadoVazio } from '../../componentes/estados';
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
  return (
    <CartaoIndicador titulo="Compromissos pendentes" fonte="Compromissos (/api/compromissos)">
      {estado.tipo === 'erro' ? (
        <EstadoErro erro={estado.erro} aoTentarDeNovo={recarregar} />
      ) : estado.tipo !== 'ok' ? (
        <EstadoCarregando />
      ) : pendentes.length === 0 ? (
        <EstadoVazio>Nenhum compromisso pendente.</EstadoVazio>
      ) : (
        <>
          <p className="cartao-valor">
            {estado.dados.length >= LIMITE_LISTAS
              ? `${LIMITE_LISTAS} ou mais registros lidos; `
              : ''}
            {pendentes.length} {pendentes.length === 1 ? 'pendente' : 'pendentes'}
          </p>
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
