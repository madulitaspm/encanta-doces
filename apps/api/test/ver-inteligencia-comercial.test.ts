import { describe, expect, it } from 'vitest';
import { IDS_GUARDIOES } from '@encanta/guardians';
import { PERMISSOES_POR_PERFIL, type Perfil } from '../src/auth/rbac';
import {
  ErroFerramenta,
  FERRAMENTA_PREPARADA_INTELIGENCIA_COMERCIAL,
  TODAS_AS_FERRAMENTAS,
  ferramentasDisponiveis,
} from '../src/agentes/ferramentas';

/** F05: `ver_inteligencia_comercial` está PREPARADA, mas fora do catálogo autorizado (decisão da proprietária). */
const def = FERRAMENTA_PREPARADA_INTELIGENCIA_COMERCIAL;

describe('ver_inteligencia_comercial (preparada, não autorizada)', () => {
  it('existe como leitura, mas nenhum Guardião a recebe, em nenhum perfil', () => {
    expect(def.tipo).toBe('leitura');
    expect(TODAS_AS_FERRAMENTAS.map((f) => f.nome)).not.toContain(def.nome);
    expect(TODAS_AS_FERRAMENTAS).toHaveLength(39);
    for (const g of IDS_GUARDIOES)
      for (const p of Object.keys(PERMISSOES_POR_PERFIL) as Perfil[])
        expect(ferramentasDisponiveis(g, p).map((f) => f.nome)).not.toContain(
          'ver_inteligencia_comercial',
        );
  });

  it('usa só a rota de leitura existente, com parâmetros estritos', async () => {
    const chamadas: string[] = [];
    const ctx = {
      usuario: { perfil: 'proprietaria' },
      interno: async (_u: unknown, metodo: string, caminho: string) => {
        chamadas.push(`${metodo} ${caminho}`);
        return { status: 200, json: { ok: true } };
      },
    } as never;
    await def.executar(ctx, { inicio: '2027-01-01', fim: '2027-01-31', janela: 7 } as never);
    expect(chamadas).toEqual([
      'GET /api/comercial/inteligencia?inicio=2027-01-01&fim=2027-01-31&janela=7',
    ]);
    expect(def.parametros.safeParse({ janela: 99 }).success).toBe(false);
    expect(def.parametros.safeParse({ qualquer: 1 }).success).toBe(false);
  });

  it('a permissão da pessoa continua valendo: 403 do servidor vira "negada"', async () => {
    const ctx = {
      usuario: { perfil: 'marketing' },
      interno: async () => ({ status: 403, json: null }),
    } as never;
    await expect(def.executar(ctx, {} as never)).rejects.toMatchObject({
      estado: 'negada',
    } satisfies Partial<ErroFerramenta>);
  });
});
