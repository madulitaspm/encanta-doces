import { useMemo } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarInsumos, validarReceitas } from '../../api/validadores03c';
import { unidadeDaDimensao } from '../../formato/quantidade';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { idCurto } from './rotulos03c';

/**
 * Nomes de insumos e produtos para as tabelas (o servidor devolve só identificadores em
 * estoque/produção). Só consulta o que o perfil pode ler; sem nome, mostra o identificador curto.
 */
export function useNomes() {
  const { sessao } = useSessaoAtiva();
  const insumos = useConsulta(
    pode(sessao, 'memoria:ler') ? '/api/memoria/insumos' : null,
    validarInsumos,
  );
  const receitas = useConsulta(
    pode(sessao, 'receitas:ler') ? '/api/memoria/receitas' : null,
    validarReceitas,
  );
  return useMemo(() => {
    const ins = new Map(
      (insumos.estado.tipo === 'ok' ? insumos.estado.dados : []).map((i) => [i.id, i]),
    );
    const prod = new Map(
      (receitas.estado.tipo === 'ok' ? receitas.estado.dados : []).map((r) => [
        r.produtoId,
        r.nome,
      ]),
    );
    return {
      nomeInsumo: (id: string) => ins.get(id)?.nome ?? `Insumo ${idCurto(id)}`,
      nomeProduto: (id: string) => prod.get(id) ?? `Produto ${idCurto(id)}`,
      unidadeInsumo: (id: string) => unidadeDaDimensao(ins.get(id)?.dimensao),
      nomeItem: (tipo: string, id: string) =>
        tipo === 'insumo'
          ? (ins.get(id)?.nome ?? `Insumo ${idCurto(id)}`)
          : (prod.get(id) ?? `Produto ${idCurto(id)}`),
      unidadeItem: (tipo: string, id: string) =>
        tipo === 'insumo' ? unidadeDaDimensao(ins.get(id)?.dimensao) : 'un',
    };
  }, [insumos.estado, receitas.estado]);
}
