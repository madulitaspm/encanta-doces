import type { DefRota } from '../app/rotas';

export function FaseFutura({ rota }: { rota: DefRota }) {
  return (
    <>
      <h1>{rota.titulo}</h1>
      <p className="estado estado-vazio">
        Esta área ainda não existe. Ela será entregue na fase {rota.fase}, com autorização própria.
      </p>
    </>
  );
}

export function NaoEncontrada() {
  return (
    <>
      <h1>Página não encontrada</h1>
      <p className="estado estado-vazio">O endereço digitado não corresponde a nenhuma área.</p>
    </>
  );
}
