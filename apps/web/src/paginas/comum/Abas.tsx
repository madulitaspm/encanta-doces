import { Botao } from '../../componentes/Botao';

/** Alternância entre consultas da mesma tela (cada aba só consulta quando está ativa). */
export function Abas<T extends string>({
  rotulo,
  abas,
  ativa,
  aoMudar,
}: {
  rotulo: string;
  abas: readonly { id: T; titulo: string }[];
  ativa: T;
  aoMudar: (id: T) => void;
}) {
  return (
    <div className="abas" role="group" aria-label={rotulo}>
      {abas.map((a) => (
        <Botao
          key={a.id}
          variante={a.id === ativa ? 'primario' : 'secundario'}
          aria-pressed={a.id === ativa}
          onClick={() => aoMudar(a.id)}
        >
          {a.titulo}
        </Botao>
      ))}
    </div>
  );
}
