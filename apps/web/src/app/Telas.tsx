import { MENSAGEM_ERRO, type ErroApi } from '../api/erros';
import { Botao } from '../componentes/Botao';
import { EstadoCarregando } from '../componentes/estados';
import { SeletorPerfilDev } from '../dev/SeletorPerfilDev';
import { useControleSessao } from '../sessao/SessaoProvider';

/** Telas neutras do portão da sessão: nenhuma mostra menu, dado ou área restrita. */
export function TelaIdentificando() {
  return (
    <main className="tela-neutra" id="conteudo">
      <h1>Encanta Doces</h1>
      <EstadoCarregando rotulo="Identificando sessão" />
    </main>
  );
}

export function TelaSemSessao() {
  const { desenvolvimento } = useControleSessao();
  return (
    <main className="tela-neutra" id="conteudo">
      <h1>Encanta Doces</h1>
      <p role="status">Sessão não identificada. Nenhuma informação da empresa é mostrada.</p>
      {import.meta.env.DEV && desenvolvimento ? (
        <>
          <p className="faixa-dev" role="note">
            Ambiente de desenvolvimento · dados fictícios · identidade DEV, não é autenticação
          </p>
          <SeletorPerfilDev />
        </>
      ) : (
        <p className="nota">A autenticação de produção ainda não existe nesta fase.</p>
      )}
    </main>
  );
}

export function TelaErroSessao({ erro, aoTentar }: { erro: ErroApi; aoTentar: () => void }) {
  return (
    <main className="tela-neutra" id="conteudo">
      <h1>Encanta Doces</h1>
      <div role="alert">
        <p>Não foi possível identificar a sessão. {MENSAGEM_ERRO[erro.tipo]}</p>
        <Botao variante="secundario" onClick={aoTentar}>
          Tentar de novo
        </Botao>
      </div>
    </main>
  );
}
