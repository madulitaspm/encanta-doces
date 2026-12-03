/** D09 — conferência de campanhas × metas × resultados (DADOS FICTÍCIOS; D1 local; sem IA real). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

type Conf = {
  campanhas: {
    campanha_id: string;
    titulo: string;
    sinais: string[];
    metricas: { registros: number; conversoes: number | null };
    atribuicao_de_vendas: string;
  }[];
};
const camp = (extra: Record<string, unknown> = {}) => ({
  tipo: 'conteudo',
  categoria: 'campanha',
  titulo: 'Campanha fictícia',
  plataforma: 'instagram',
  formato: 'carrossel',
  data_prevista: '2027-03-20',
  legenda: 'x',
  objetivo: 'Divulgar',
  status: 'rascunho',
  ...extra,
});
const conferir = async () => (await m.json<Conf>('GET', '/api/campanhas/conferencia')).corpo;

describe('D09 — conferência de campanhas', () => {
  it('campanha sem meta e sem resultados recebe sinais; nunca atribui vendas', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, camp()));
    const c = (await conferir()).campanhas[0]!;
    expect(c.sinais.join(' ')).toContain('Sem meta ligada');
    expect(c.sinais.join(' ')).toContain('Nenhum resultado informado');
    expect(c.metricas.conversoes).toBeNull();
    expect(c.atribuicao_de_vendas).toBe('nao_calculada');
  });
  it('meta ligada fora do período é sinalizada; conversão só com evidência e soma o informado', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'meta',
        categoria: 'personalizada',
        nome: 'Meta fictícia',
        status: 'ativa',
        inicio: '2027-01-01',
        fim: '2027-01-31',
        alvo: 10,
        unidade: 'indicações',
      }),
    );
    const metaId = (await m.json<{ metas: { id: string }[] }>('GET', '/api/metas')).corpo.metas[0]!
      .id;
    await aprovarGrupo(m, await enviarEProcessar(m, camp({ meta_id: metaId })));
    const id = (await conferir()).campanhas[0]!.campanha_id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'metrica_conteudo',
        conteudo_id: id,
        periodo_inicio: '2027-03-20',
        periodo_fim: '2027-03-27',
        alcance: 500,
        conversoes: 2,
        evidencia_conversoes: 'Clientes citaram o post (fictício)',
        evidencia: 'Painel (fictício)',
      }),
    );
    const c = (await conferir()).campanhas[0]!;
    expect(c.sinais.join(' ')).toContain('fora do período da meta');
    expect(c.sinais.join(' ')).not.toContain('Nenhum resultado');
    expect(c.metricas).toMatchObject({ registros: 1, conversoes: 2 });
  });
  it('sem permissão de conteúdo → 403', async () => {
    const r = await m.json('GET', '/api/campanhas/conferencia', 'sem-permissao');
    expect([401, 403]).toContain(r.status);
  });
});
