import { Botao } from '../../componentes/Botao';
import { Etiqueta } from '../../componentes/Etiqueta';
import { descreverRecusa } from './rotulos';
import type { EstadoEnvio } from './useEnvio';

/** Resultado do último envio: enviando, decisão registrada ou erro explicado (nunca texto livre do servidor). */
export function EnvioMensagem({
  estado,
  aoVerificar,
  titulosPorId = {},
}: {
  estado: EstadoEnvio;
  aoVerificar?: (() => void) | undefined;
  titulosPorId?: Readonly<Record<string, string>>;
}) {
  if (estado.tipo === 'ocioso') return null;
  if (estado.tipo === 'enviando')
    return (
      <p className="estado estado-carregando" role="status">
        <span className="giro" aria-hidden="true" />
        Enviando a decisão… Não repita o clique: o servidor registra uma vez só.
      </p>
    );
  if (estado.tipo === 'ok')
    return (
      <p className="estado envio-ok" role="status">
        {estado.texto}
      </p>
    );
  return (
    <div className="estado estado-erro" role="alert">
      <p>
        <strong>{estado.mensagem.titulo}</strong> {estado.mensagem.orientacao}
      </p>
      {estado.recusas.length > 0 ? (
        <ul className="lista-simples">
          {estado.recusas.map((r, i) => (
            <li key={`${r.motivo}-${r.propostaId ?? i}-${i}`}>
              {r.propostaId ? <strong>{titulosPorId[r.propostaId] ?? 'Proposta'}: </strong> : null}
              {descreverRecusa(r.motivo)}
            </li>
          ))}
        </ul>
      ) : null}
      {estado.mensagem.codigo ? (
        <p className="nota">
          Código do servidor: <Etiqueta>{estado.mensagem.codigo}</Etiqueta>
        </p>
      ) : null}
      {aoVerificar && estado.mensagem.recarregar ? (
        <Botao variante="secundario" onClick={aoVerificar}>
          Verificar situação
        </Botao>
      ) : null}
    </div>
  );
}
