import { describe, expect, it } from 'vitest';
import { IDS_GUARDIOES } from '@encanta/guardians';
import { PERMISSOES_POR_PERFIL, type Perfil } from '../src/auth/rbac';
import {
  FERRAMENTA_PREPARADA_ROTINAS,
  TODAS_AS_FERRAMENTAS,
  ferramentasDisponiveis,
} from '../src/agentes/ferramentas';

const perfis = Object.keys(PERMISSOES_POR_PERFIL) as Perfil[];
const quem = (nome: string) =>
  IDS_GUARDIOES.filter((g) =>
    perfis.some((p) => ferramentasDisponiveis(g, p).some((f) => f.nome === nome)),
  );
const contexto = (status: number, chamadas: string[]) =>
  ({
    usuario: { perfil: 'proprietaria' },
    interno: async (_u: unknown, metodo: string, caminho: string) => {
      chamadas.push(`${metodo} ${caminho}`);
      return { status, json: { ok: true } };
    },
  }) as never;

describe('ver_inteligencia_comercial (AUTORIZADA: só o Estrategista)', () => {
  const def = TODAS_AS_FERRAMENTAS.find((f) => f.nome === 'ver_inteligencia_comercial')!;
  it('só o Guardião de vendas a recebe; só leitura; parâmetros estritos', () => {
    expect(def.tipo).toBe('leitura');
    expect(quem('ver_inteligencia_comercial')).toEqual(['vendas']);
    expect(def.parametros.safeParse({ janela: 99 }).success).toBe(false);
    expect(def.parametros.safeParse({ qualquer: 1 }).success).toBe(false);
  });
  it('usa só a rota de leitura e respeita a permissão da pessoa (403 → negada)', async () => {
    const chamadas: string[] = [];
    await def.executar(contexto(200, chamadas), { inicio: '2027-01-01', janela: 7 } as never);
    expect(chamadas).toEqual(['GET /api/comercial/inteligencia?inicio=2027-01-01&janela=7']);
    await expect(def.executar(contexto(403, []), {} as never)).rejects.toMatchObject({
      estado: 'negada',
    });
  });
});

describe('ver_rotinas (PREPARADA, não autorizada)', () => {
  it('fora do catálogo: nenhum Guardião a recebe', () => {
    expect(TODAS_AS_FERRAMENTAS.map((f) => f.nome)).not.toContain('ver_rotinas');
    expect(quem('ver_rotinas')).toEqual([]);
  });
  it('usa só GET /api/rotinas, com parâmetros estritos e 403 → negada', async () => {
    const d = FERRAMENTA_PREPARADA_ROTINAS;
    expect(d.tipo).toBe('leitura');
    expect(d.parametros.safeParse({ dias: 99 }).success).toBe(false);
    const chamadas: string[] = [];
    await d.executar(contexto(200, chamadas), { data: '2027-01-04', dias: 14 } as never);
    expect(chamadas).toEqual(['GET /api/rotinas?data=2027-01-04&dias=14']);
    await expect(d.executar(contexto(403, []), {} as never)).rejects.toMatchObject({
      estado: 'negada',
    });
  });
});
