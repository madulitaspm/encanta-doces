import { Botao } from '../componentes/Botao';

/**
 * Mostrada quando o servidor informa assinatura inativa (reembolso, contestação, cancelamento vencido ou atraso
 * além da carência). Nada é apagado: ao regularizar na Hotmart, o acesso volta sozinho com os dados intactos.
 */
export function TelaAssinaturaInativa() {
  return (
    <main className="tela-neutra" id="conteudo">
      <h1>Grimorium</h1>
      <p role="status">
        O acesso ao seu Grimorium está pausado porque a assinatura não está ativa na Hotmart.
      </p>
      <p>
        Seus dados continuam guardados e protegidos. Assim que a assinatura for regularizada ou
        reativada na Hotmart, o acesso volta sozinho, sem perder nada.
      </p>
      <Botao onClick={() => window.location.reload()}>Já regularizei, verificar de novo</Botao>
    </main>
  );
}
