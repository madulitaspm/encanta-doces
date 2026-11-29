import type { ReactNode } from 'react';
import { MENSAGEM_ERRO, type ErroApi } from '../api/erros';
import { SEM_INFORMACAO } from '../formato/centavos';
import { Botao } from './Botao';

/** Estados de dados (03A-4). Cada um é anunciado por tecnologia assistiva de forma adequada. */
export function EstadoCarregando({ rotulo = 'Carregando' }: { rotulo?: string }) {
  return (
    <p className="estado estado-carregando" role="status">
      <span className="giro" aria-hidden="true" />
      {rotulo}…
    </p>
  );
}

export function EstadoErro({
  erro,
  aoTentarDeNovo,
}: {
  erro: ErroApi;
  aoTentarDeNovo?: (() => void) | undefined;
}) {
  return (
    <div className="estado estado-erro" role="alert">
      <p>{MENSAGEM_ERRO[erro.tipo]}</p>
      {aoTentarDeNovo ? (
        <Botao variante="secundario" onClick={aoTentarDeNovo}>
          Tentar de novo
        </Botao>
      ) : null}
    </div>
  );
}

export function EstadoVazio({ children }: { children: ReactNode }) {
  return <p className="estado estado-vazio">{children}</p>;
}

export function EstadoSemPermissao({ children }: { children?: ReactNode }) {
  return (
    <div className="estado estado-sem-permissao" role="status">
      <p>
        <strong>Sem permissão.</strong> {children ?? 'Seu perfil não pode ver esta área.'}
      </p>
    </div>
  );
}

/** "Sem informação" nunca é zero: dado ausente, desconhecido ou pendente de decisão. */
export function SemInformacao({ motivo }: { motivo?: string }) {
  return (
    <span className="sem-informacao">
      {SEM_INFORMACAO}
      {motivo ? <span className="sem-informacao-motivo"> ({motivo})</span> : null}
    </span>
  );
}
