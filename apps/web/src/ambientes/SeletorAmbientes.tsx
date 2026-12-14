import { Botao } from '../componentes/Botao';

export type Ambiente = 'planner' | 'administracao';

/**
 * Tela exibida SÓ à Fundadora (o servidor informa `fundadora` em /api/sessao e confere de novo em
 * cada rota administrativa). As demais pessoas entram direto no planner da própria confeitaria.
 */
export function SeletorAmbientes({ aoEscolher }: { aoEscolher: (a: Ambiente) => void }) {
  return (
    <main className="tela-neutra seletor-ambientes" id="conteudo">
      <h1>Para onde vamos hoje?</h1>
      <ul className="seletor-ambientes__lista">
        <li>
          <h2>Meu planner</h2>
          <p>Encanta Doces</p>
          <Botao onClick={() => aoEscolher('planner')}>Abrir meu planner — Encanta Doces</Botao>
        </li>
        <li>
          <h2>Administração</h2>
          <p>Grimorium</p>
          <Botao onClick={() => aoEscolher('administracao')}>Abrir administração — Grimorium</Botao>
        </li>
      </ul>
    </main>
  );
}
