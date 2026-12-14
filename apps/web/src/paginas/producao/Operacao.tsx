import { useState } from 'react';
import { Subabas } from '../../componentes/Subabas';
import { Receitas } from '../receitas/Receitas';
import { Execucoes } from './Execucao';
import { Producoes } from './Producoes';

/**
 * Operação: visão geral da produção (agenda e listas existentes), execução com temporizador e
 * checklists, e o Livro de Encantamentos (as receitas, as mesmas da lista de Receitas).
 */
export function Operacao() {
  const [aba, setAba] = useState('visao');
  return (
    <Subabas
      rotulo="Áreas da operação"
      ativa={aba}
      aoMudar={setAba}
      abas={[
        { id: 'visao', titulo: 'Visão geral', conteudo: <Producoes /> },
        { id: 'producao', titulo: 'Produção', conteudo: <Execucoes /> },
        {
          id: 'livro',
          titulo: 'Livro de Encantamentos',
          conteudo: <Receitas embutida="Livro de Encantamentos" />,
        },
      ]}
    />
  );
}
