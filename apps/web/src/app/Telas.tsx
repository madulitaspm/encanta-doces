import { MENSAGEM_ERRO, type ErroApi } from '../api/erros';
import { Botao } from '../componentes/Botao';
import { EstadoCarregando } from '../componentes/estados';
import { AcessoSemSessao } from '../acesso/TelasDeAcesso';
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
  // Produção: a própria tela de acesso (entrada ou convite) traz o cabeçalho; aqui nada se repete.
  if (!(import.meta.env.DEV && desenvolvimento))
    return (
      <main className="tela-neutra" id="conteudo">
        <AcessoSemSessao />
      </main>
    );
  return (
    <main className="tela-neutra" id="conteudo">
      <h1>Encanta Doces</h1>
      <p role="status">Sessão não identificada. Nenhuma informação da empresa é mostrada.</p>
      <p className="faixa-dev" role="note">
        Ambiente de desenvolvimento · dados fictícios · identidade DEV, não é autenticação
      </p>
      <SeletorPerfilDev />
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
