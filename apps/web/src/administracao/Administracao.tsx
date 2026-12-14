import { Botao } from '../componentes/Botao';

/** Administração do Grimorium (só a Fundadora). Os painéis entram na Etapa 4; nada é simulado aqui. */
export function Administracao({ aoVoltar }: { aoVoltar: () => void }) {
  return (
    <main className="tela-neutra" id="conteudo">
      <h1>Administração — Grimorium</h1>
      <p role="status">Os painéis administrativos ainda não estão disponíveis nesta versão.</p>
      <Botao variante="secundario" onClick={aoVoltar}>
        Voltar à escolha
      </Botao>
    </main>
  );
}
