import { useConsulta } from '../../api/useConsulta';
import { LIMITE_LISTAS, type AlertaItem } from '../../api/validadores';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { EstadoCarregando, EstadoErro, EstadoVazio } from '../../componentes/estados';
import type { Validador } from '../../api/cliente';

const MOSTRAR = 5;

/**
 * Um cartão por DOMÍNIO de alerta (estoque/validade, compromissos, financeiro): os domínios nunca
 * são somados nem misturados. Mostra só campos estruturados; `detalhes` não é lido (N6).
 */
export function CartaoAlertas({
  titulo,
  caminho,
  validar,
  fonte,
}: {
  titulo: string;
  caminho: string;
  validar: Validador<AlertaItem[]>;
  fonte: string;
}) {
  const { estado, recarregar } = useConsulta(caminho, validar);
  return (
    <CartaoIndicador titulo={titulo} fonte={fonte}>
      {estado.tipo === 'erro' ? (
        <EstadoErro erro={estado.erro} aoTentarDeNovo={recarregar} />
      ) : estado.tipo !== 'ok' ? (
        <EstadoCarregando />
      ) : estado.dados.length === 0 ? (
        <EstadoVazio>Nenhum alerta aberto.</EstadoVazio>
      ) : (
        <>
          <p className="cartao-valor">
            {estado.dados.length >= LIMITE_LISTAS
              ? `${LIMITE_LISTAS} ou mais`
              : estado.dados.length}{' '}
            {estado.dados.length === 1 ? 'alerta aberto' : 'alertas abertos'}
          </p>
          <ul className="lista-simples">
            {estado.dados.slice(0, MOSTRAR).map((a) => (
              <li key={a.id}>
                {a.rotulo} <span className="nota">· janela {a.janela}</span>
              </li>
            ))}
          </ul>
          {estado.dados.length > MOSTRAR ? (
            <p className="nota">
              Mostrando {MOSTRAR} de {estado.dados.length}.
            </p>
          ) : null}
        </>
      )}
    </CartaoIndicador>
  );
}
