import { Etiqueta } from '../../componentes/Etiqueta';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import { EstadoCarregando, EstadoErro, EstadoVazio } from '../../componentes/estados';
import { CAMINHO_PENDENCIAS, contagemDe, usePendencias } from '../../app/Pendencias';

const MOSTRAR = 5;

/** Lê o MESMO resultado que alimenta o contador do menu (app/Pendencias). Só leitura. */
export function CartaoAprovacoes() {
  const { estado, recarregar } = usePendencias();
  const contagem = contagemDe(estado);
  return (
    <CartaoIndicador
      titulo="Aprovações pendentes"
      fonte={`Central de Aprovações (${CAMINHO_PENDENCIAS})`}
    >
      {estado.tipo === 'erro' ? (
        <EstadoErro erro={estado.erro} aoTentarDeNovo={recarregar} />
      ) : contagem === null ? (
        <EstadoCarregando />
      ) : contagem.quantidade === 0 ? (
        <EstadoVazio>Nenhuma proposta pendente de decisão.</EstadoVazio>
      ) : (
        <>
          <p className="cartao-valor">
            {contagem.quantidade}
            {contagem.podeHaverMais ? '+' : ''}{' '}
            {contagem.quantidade === 1 && !contagem.podeHaverMais
              ? 'proposta pendente'
              : 'propostas pendentes'}
          </p>
          <ul className="lista-simples">
            {contagem.itens.slice(0, MOSTRAR).map((p) => (
              <li key={p.id}>
                {p.titulo} <span className="nota">· {p.tipoAcao}</span>{' '}
                {p.comBloqueios ? <Etiqueta tom="atencao">Com bloqueios</Etiqueta> : null}
              </li>
            ))}
          </ul>
          <p className="nota">
            A decisão é feita na Central de Aprovações (fase futura). Nada é decidido aqui.
          </p>
        </>
      )}
    </CartaoIndicador>
  );
}
