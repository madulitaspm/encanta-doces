import { Link } from '../../app/roteador';
import { SemInformacao } from '../../componentes/estados';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';

export const TEXTO_PARAMETROS = 'Parâmetros financeiros não configurados';

/**
 * Lucro, margem e ponto de equilíbrio dependem dos parâmetros financeiros (Q7). Quando faltam, o
 * indicador fica indisponível (nunca zero) e o atalho leva ao formulário de configuração; o atalho
 * só aparece a quem pode usá-lo (a configuração vale depois da aprovação, pela Central).
 */
export function ParametrosNaoConfigurados() {
  const { sessao } = useSessaoAtiva();
  const pode =
    sessao.permissoes.includes('financeiro:ler') && sessao.permissoes.includes('entradas:criar');
  return (
    <>
      <SemInformacao motivo={TEXTO_PARAMETROS} />
      {pode ? (
        <>
          {' '}
          <Link para="/informar?form=parametros">Configurar parâmetros</Link>
        </>
      ) : null}
    </>
  );
}

/** Traduz o motivo técnico do servidor para a mensagem da interface. */
export function MotivoResultado({ motivo }: { motivo: string }) {
  return motivo === 'Q7_PENDENTE' ? (
    <ParametrosNaoConfigurados />
  ) : (
    <SemInformacao motivo={motivo} />
  );
}
