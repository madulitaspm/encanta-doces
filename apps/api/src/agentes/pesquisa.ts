/**
 * Pesquisa externa SUBSTITUÍVEL. Nesta versão NENHUM provedor gratuito e legalmente utilizável foi
 * avaliado/autorizado, então a pesquisa fica EXPLICITAMENTE INDISPONÍVEL: o guardião informa isso
 * e NUNCA inventa fontes ou resultados. Para ativar, implemente `PesquisaExterna` com um provedor
 * aprovado (ex.: API própria com termos que permitam o uso) e injete em `resolverAgentes`.
 */
export interface ResultadoPesquisa {
  titulo: string;
  url: string;
  trecho: string;
}

export type RespostaPesquisa =
  | { disponivel: true; resultados: ResultadoPesquisa[] }
  | { disponivel: false; motivo: string };

export interface PesquisaExterna {
  readonly id: string;
  buscar(consulta: string): Promise<RespostaPesquisa>;
}

export const PesquisaIndisponivel: PesquisaExterna = {
  id: 'indisponivel',
  async buscar() {
    return {
      disponivel: false,
      motivo:
        'A pesquisa externa não está habilitada nesta versão (nenhum provedor gratuito autorizado).',
    };
  },
};
