import { Ativo } from '../../../componentes/EspacoReservado';
import { Etiqueta } from '../../../componentes/Etiqueta';
import { SecaoPainel } from './SecaoPainel';

/**
 * Metas e Conquistas ainda NÃO têm funcionalidade nem dados no sistema. Estas seções são
 * DEMONSTRATIVAS: estado vazio, sem número inventado, sem gravar nada e sem prometer resultado.
 */
export function MetasDoMes() {
  return (
    <SecaoPainel
      titulo="Metas do mês"
      selo={<Etiqueta tom="atencao">Em breve</Etiqueta>}
      fonte="nenhuma (demonstrativo, sem dados)"
    >
      <p className="nota">
        Demonstrativo: o cadastro de metas ainda não existe. Nenhum valor abaixo é real.
      </p>
      <div
        className="meta-barra"
        role="img"
        aria-label="Barra de progresso demonstrativa, vazia: nenhuma meta cadastrada"
      >
        <span />
      </div>
      <p className="nota-mao">Quando você cadastrar uma meta, ela aparece aqui.</p>
    </SecaoPainel>
  );
}

export function Conquistas() {
  return (
    <SecaoPainel
      titulo="Conquistas"
      selo={<Etiqueta tom="atencao">Em breve</Etiqueta>}
      fonte="nenhuma (demonstrativo, sem dados)"
    >
      <p className="nota">
        Demonstrativo: ainda não há conquistas registradas. Os selos abaixo são espaços vazios.
      </p>
      <ul className="conquistas" aria-label="Espaços de conquistas (vazios)">
        {[1, 2, 3].map((n) => (
          <li key={n} aria-label={`Espaço de conquista ${n}, vazio`}>
            <span aria-hidden="true">?</span>
          </li>
        ))}
      </ul>
      <div className="conquistas-mascote">
        <Ativo id="mascote-potinho-feliz" tamanho={72} />
      </div>
    </SecaoPainel>
  );
}
