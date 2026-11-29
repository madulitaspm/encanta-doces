import { Link } from '../../app/roteador';
import { Etiqueta } from '../../componentes/Etiqueta';
import { CartaoIndicador } from '../../componentes/CartaoIndicador';
import {
  EstadoCarregando,
  EstadoErro,
  EstadoVazio,
  SemInformacao,
} from '../../componentes/estados';
import { LIMITE_APROVACOES } from '../../api/validadores';
import { ehZeroConhecido, rotuloContagem } from '../../formato/contagem';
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
      ) : contagem.contagem.tipo === 'indeterminada' ? (
        <p className="estado estado-vazio">
          <SemInformacao motivo="a consulta atingiu o limite de 200 propostas e nenhuma pendente veio entre elas" />
        </p>
      ) : ehZeroConhecido(contagem.contagem) ? (
        <EstadoVazio>Nenhuma proposta pendente de decisão.</EstadoVazio>
      ) : (
        <>
          <p className="cartao-valor">
            {rotuloContagem(contagem.contagem)}{' '}
            {contagem.contagem.tipo === 'exata' && contagem.contagem.quantidade === 1
              ? 'proposta pendente'
              : 'propostas pendentes'}
          </p>
          {contagem.contagem.tipo === 'minimo' ? (
            <p className="nota">
              A consulta devolve no máximo {LIMITE_APROVACOES} propostas: pode haver mais.
            </p>
          ) : null}
          <ul className="lista-simples">
            {contagem.itens.slice(0, MOSTRAR).map((p) => (
              <li key={p.id}>
                {p.titulo} <span className="nota">· {p.tipoAcao}</span>{' '}
                {p.bloqueios.length > 0 ? <Etiqueta tom="atencao">Com bloqueios</Etiqueta> : null}
              </li>
            ))}
          </ul>
          <p className="nota">
            Nada é decidido aqui.{' '}
            <Link className="link-alvo" para="/central">
              Abrir a Central de aprovações
            </Link>
          </p>
        </>
      )}
    </CartaoIndicador>
  );
}
