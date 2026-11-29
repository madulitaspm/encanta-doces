import type { ReactNode } from 'react';
import { exibicaoReduzidaPermitida } from '../../seguranca';
import { EstadoSemPermissao } from '../../componentes/estados';

/**
 * Portão FAIL-CLOSED das telas que, para um perfil restrito, dependem de o navegador descartar
 * campos que o servidor ainda envia (regra fixa N4/N6 pendente). Só abre em ambiente de DADOS
 * FICTÍCIOS; em qualquer outro, mostra o bloqueio e NÃO faz nenhuma consulta (o conteúdo nem é
 * montado). Quando aberto, avisa que é exposição reduzida, não proteção.
 */
export function PortaoProtecao({ restrito, children }: { restrito: boolean; children: ReactNode }) {
  if (!restrito) return <>{children}</>;
  if (!exibicaoReduzidaPermitida())
    return (
      <EstadoSemPermissao>
        Esta tela fica bloqueada para o seu perfil até que a proteção do servidor (regra fixa N4/N6)
        esteja implementada e auditada. Nenhum dado foi carregado.
      </EstadoSemPermissao>
    );
  return (
    <>
      <p className="faixa-reduzida" role="note">
        Exposição reduzida no navegador, só com dados fictícios: o servidor ainda envia campos que o
        seu perfil não deve ver, e esta tela os descarta. Isso não é proteção de dados.
      </p>
      {children}
    </>
  );
}
