import { afterEach, describe, expect, it } from 'vitest';
import { IDS_GUARDIOES } from '@encanta/guardians';
import { ModeloRoteirizado } from '../src/agentes/modelo';
import { PesquisaIndisponivel } from '../src/agentes/pesquisa';
import { instrucaoEnfileirar } from '../src/engine/tarefas';
import type { ConfiguracaoAgentes } from '../src/config';
import { criarMundo, type Mundo } from './apoio-02a';

/**
 * Cron (a cada 2 minutos) e a Tábula: a reunião segue sozinha com a página fechada, sem chamada duplicada,
 * sem IA quando não há tarefa, dentro dos limites diários, sem tocar em reunião encerrada e sem cruzar empresas.
 */
const CFG: ConfiguracaoAgentes = {
  modelo: 'roteirizado-de-teste',
  limiteNeuronsDia: 1_000_000,
  limiteChamadasDia: 100,
  neuronsEntradaPorMilhao: 26_668,
  neuronsSaidaPorMilhao: 204_805,
  maxTokensSaida: 700,
  maxPassos: 5,
  formato: 'chat',
  esforco: 'low',
  timeoutMs: 45_000,
  jsonNativo: true,
  enviarEsforco: false,
  limiteNeuronsEmpresaDia: 1_000_000,
};
const resposta = (t: string) => JSON.stringify({ acao: 'responder', texto: t, fontes: [] });

let m: Mundo | undefined;
afterEach(async () => {
  await m?.fechar();
  m = undefined;
});

async function mundo(cfg: Partial<ConfiguracaoAgentes> = {}) {
  const modelo = new ModeloRoteirizado(
    Array.from({ length: 40 }, (_, i) => resposta(`Parecer ${i + 1}`)),
  );
  m = await criarMundo(
    {},
    { agentes: { config: { ...CFG, ...cfg }, modelo, pesquisa: PesquisaIndisponivel } },
  );
  return modelo;
}
const abrir = async (usuario: string, participantes: readonly string[]) =>
  (
    await m!.json<{ id: string }>('POST', '/api/tabula/rodadas', usuario, {
      pergunta: 'Como vender no verão?',
      participantes,
      sintese: false,
    })
  ).corpo.id;
const estado = async (usuario: string, id: string) =>
  (await m!.json<{ estado: string; falas: unknown[] }>('GET', `/api/tabula/rodadas/${id}`, usuario))
    .corpo;

describe('Cron: Tábula com a página fechada', () => {
  it('sem tarefa pendente o cron não chama a IA, por mais vezes que rode', async () => {
    const modelo = await mundo();
    await m!.cron(5);
    await m!.cron(5);
    expect(modelo.pedidos).toHaveLength(0);
    expect(await m!.contar('agente_respostas')).toBe(0);
  });

  it('uma única chamada de avanço e depois só o cron: os sete respondem, cada um uma vez', async () => {
    const modelo = await mundo();
    const id = await abrir('dona', IDS_GUARDIOES);
    const primeira = await m!.json<{ iniciadas: number }>(
      'POST',
      `/api/tabula/rodadas/${id}/avancar`,
      'dona',
      {},
    );
    expect(primeira.corpo.iniciadas).toBeLessThan(7); // o resto só começa pelo cron
    await m!.cron(40);
    const r = await estado('dona', id);
    expect(r.falas).toHaveLength(7);
    expect(r.estado).toBe('concluida');
    expect(modelo.pedidos).toHaveLength(7);
    // Rodar o cron de novo depois de concluído não faz nada.
    await m!.cron(10);
    expect(modelo.pedidos).toHaveLength(7);
    expect(await m!.contar('tabula_etapas')).toBe(7);
  });

  it('reunião concluída ou interrompida não é reaberta nem reprocessada pelo cron', async () => {
    const modelo = await mundo();
    for (const alvo of ['concluida', 'interrompida'] as const) {
      const id = await abrir('dona', ['financeiro']);
      await m!.json('POST', `/api/tabula/rodadas/${id}/concluir`, 'dona', { estado: alvo });
      const empresa = (
        await m!.db
          .prepare(`SELECT empresa_id AS e FROM tabula_rodadas WHERE id = ?`)
          .bind(id)
          .first<{ e: string }>()
      )?.e as string;
      await instrucaoEnfileirar(
        m!.db,
        {
          id: `t-${alvo}`,
          empresaId: empresa,
          tipo: 'tabula.continuar',
          chaveDedupe: `forca:${alvo}`,
          payload: { rodada: id },
        },
        m!.relogio.agora,
      ).run();
      expect(await m!.contar('tarefas', `chave_dedupe = ?`, `forca:${alvo}`)).toBe(1);
      await m!.cron(5);
      expect((await estado('dona', id)).estado).toBe(alvo);
      expect(
        await m!.contar('tarefas', `chave_dedupe = ? AND status = 'concluida'`, `forca:${alvo}`),
      ).toBe(1);
    }
    expect(await m!.contar('tabula_etapas')).toBe(0);
    expect(modelo.pedidos).toHaveLength(0);
  });

  it('respeita o limite diário de chamadas: nada além do teto, mesmo com mais Guardiões na fila', async () => {
    const modelo = await mundo({ limiteChamadasDia: 2 });
    const id = await abrir('dona', IDS_GUARDIOES.slice(0, 5));
    await m!.json('POST', `/api/tabula/rodadas/${id}/avancar`, 'dona', {});
    await m!.cron(40);
    expect(modelo.pedidos.length).toBeLessThanOrEqual(2);
    const r = await estado('dona', id);
    expect(r.falas.length).toBeLessThanOrEqual(2);
  });

  it('duas empresas ao mesmo tempo: cada reunião só recebe os pareceres da própria empresa', async () => {
    const modelo = await mundo();
    const a = await abrir('dona', ['financeiro', 'producao']);
    const b = await abrir('dona-b', ['financeiro', 'producao', 'vendas']);
    await m!.json('POST', `/api/tabula/rodadas/${a}/avancar`, 'dona', {});
    await m!.json('POST', `/api/tabula/rodadas/${b}/avancar`, 'dona-b', {});
    await m!.cron(40);
    expect((await estado('dona', a)).falas).toHaveLength(2);
    expect((await estado('dona-b', b)).falas).toHaveLength(3);
    expect(modelo.pedidos).toHaveLength(5);
    // Uma empresa não enxerga a reunião da outra.
    expect((await m!.json('GET', `/api/tabula/rodadas/${b}`, 'dona')).status).toBe(404);
    expect(
      await m!.contar(
        'tabula_etapas',
        `rodada_id = ? AND empresa_id <> (SELECT empresa_id FROM tabula_rodadas WHERE id = ?)`,
        a,
        a,
      ),
    ).toBe(0);
  });
});
