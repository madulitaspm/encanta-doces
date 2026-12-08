/** F06: rotinas recorrentes (tarefas e lembretes). DADOS FICTÍCIOS; nenhum valor de negócio é presumido. */
import { afterEach, describe, expect, it } from 'vitest';
import { ocorrenciasEntre, type DefinicaoRotina } from '../src/planner/rotinas';
import { gerarAlertasRotinas } from '../src/alertas/rotinas';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

const def = (x: Partial<DefinicaoRotina>): DefinicaoRotina => ({
  frequencia: 'diaria',
  intervalo: 1,
  diasSemana: [],
  diaDoMes: null,
  inicio: '2027-01-01',
  fim: null,
  ...x,
});

describe('cálculo das ocorrências (determinístico)', () => {
  it('diária, personalizada, semanal e mensal, com início e encerramento', () => {
    expect(ocorrenciasEntre(def({}), '2027-01-01', '2027-01-04')).toEqual([
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
      '2027-01-04',
    ]);
    expect(
      ocorrenciasEntre(
        def({ frequencia: 'personalizada', intervalo: 3 }),
        '2027-01-01',
        '2027-01-10',
      ),
    ).toEqual(['2027-01-01', '2027-01-04', '2027-01-07', '2027-01-10']);
    // 2027-01-01 é sexta (semana de 27/12 = 1ª); semanal em seg e qua, a cada 2 semanas → semanas de 10/01 e 24/01
    expect(
      ocorrenciasEntre(
        def({ frequencia: 'semanal', intervalo: 2, diasSemana: [1, 3] }),
        '2027-01-01',
        '2027-01-31',
      ),
    ).toEqual(['2027-01-11', '2027-01-13', '2027-01-25', '2027-01-27']);
    // mensal no dia 31: em meses curtos vale o último dia; encerra em 30/04
    expect(
      ocorrenciasEntre(
        def({ frequencia: 'mensal', diaDoMes: 31, inicio: '2027-01-15', fim: '2027-04-30' }),
        '2027-01-01',
        '2027-12-31',
      ),
    ).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(ocorrenciasEntre(def({ fim: '2027-01-02' }), '2026-12-01', '2027-03-01')).toEqual([
      '2027-01-01',
      '2027-01-02',
    ]);
  });
});

let m: Mundo;
afterEach(async () => m?.fechar());

const rotina = (extra: Record<string, unknown> = {}) => ({
  tipo: 'rotina',
  acao: 'criar',
  tipo_rotina: 'lembrete',
  titulo: 'Conferir validade dos lotes (fictício)',
  frequencia: 'semanal',
  dias_semana: [1],
  inicio: '2027-01-04',
  antecedencia_dias: 1,
  ...extra,
});
type Lista = {
  rotinas: {
    id: string;
    estado: string;
    versao: number;
    ocorrencias: { data: string; situacao: string; lembrar_em: string | null }[];
  }[];
};
const ler = async (hoje: string) =>
  (await m.json<Lista>('GET', `/api/rotinas?data=${hoje}&dias=14`)).corpo.rotinas;

describe('rotinas pela Central', () => {
  it('exige os dados do tipo de frequência; só existe após a aprovação', async () => {
    m = await criarMundo();
    const rejeitada = await m.req('POST', '/api/entradas', 'dona', {
      tipo: 'estruturada',
      conteudo: rotina({ frequencia: 'personalizada', dias_semana: undefined }),
      chave_idempotencia: crypto.randomUUID(),
    });
    expect(rejeitada.status).toBe(400);
    const g = await enviarEProcessar(m, rotina());
    expect(await ler('2027-01-04')).toHaveLength(0);
    await aprovarGrupo(m, g);
    const [r] = await ler('2027-01-04');
    expect(r!.ocorrencias.map((o) => o.data)).toContain('2027-01-04');
    expect(r!.ocorrencias.find((o) => o.data === '2027-01-04')).toMatchObject({
      situacao: 'hoje',
      lembrar_em: '2027-01-03',
    });
  });

  it('conclui com evidência, dispensa com motivo, atrasa sem registro, pausa e encerra', async () => {
    m = await criarMundo();
    await aprovarGrupo(m, await enviarEProcessar(m, rotina()));
    const id = (await ler('2027-01-20'))[0]!.id;
    const acao = (extra: Record<string, unknown>, versao = 1) =>
      enviarEProcessar(m, {
        tipo: 'rotina',
        rotina_id: id,
        versao_esperada: versao,
        ...extra,
      });
    // data que não é ocorrência → bloqueio
    expect(
      (
        await acao({
          acao: 'concluir_ocorrencia',
          data_ocorrencia: '2027-01-05',
          evidencia: 'Feito conforme a lista',
        })
      ).propostas.some((p) => p.bloqueios.length > 0),
    ).toBe(true);
    await aprovarGrupo(
      m,
      await acao({
        acao: 'concluir_ocorrencia',
        data_ocorrencia: '2027-01-04',
        evidencia: 'Feito conforme a lista',
      }),
    );
    await aprovarGrupo(
      m,
      await acao({
        acao: 'dispensar_ocorrencia',
        data_ocorrencia: '2027-01-11',
        motivo: 'Loja fechada nesse dia',
      }),
    );
    const o = (await ler('2027-01-20'))[0]!.ocorrencias;
    expect(o.find((x) => x.data === '2027-01-04')!.situacao).toBe('concluida');
    expect(o.find((x) => x.data === '2027-01-11')!.situacao).toBe('dispensada');
    expect(o.find((x) => x.data === '2027-01-18')!.situacao).toBe('atrasada');
    expect(o.find((x) => x.data === '2027-01-25')!.situacao).toBe('prevista');
    // a mesma ocorrência não é registrada duas vezes
    const dup = await acao({
      acao: 'dispensar_ocorrencia',
      data_ocorrencia: '2027-01-04',
      motivo: 'Outro motivo',
    });
    const r = await aprovarGrupo(m, dup).catch(() => null);
    expect(JSON.stringify(r)).toMatch(/409|ocorrencia_nao_registrada|bloque|recus/i);
    // pausar: some das ocorrências; versão errada é bloqueada; encerrar é definitivo
    expect((await acao({ acao: 'pausar' }, 99)).propostas.some((p) => p.bloqueios.length > 0)).toBe(
      true,
    );
    await aprovarGrupo(m, await acao({ acao: 'pausar' }));
    const pausada = (await ler('2027-01-20'))[0]!;
    expect([pausada.estado, pausada.ocorrencias.length]).toEqual(['pausada', 0]);
    await aprovarGrupo(m, await acao({ acao: 'retomar' }, pausada.versao));
    const retomada = (await ler('2027-01-20'))[0]!;
    await aprovarGrupo(m, await acao({ acao: 'encerrar' }, retomada.versao));
    expect((await ler('2027-01-20'))[0]!.estado).toBe('encerrada');
    expect(
      (await acao({ acao: 'retomar' }, retomada.versao + 1)).propostas.some(
        (p) => p.bloqueios.length > 0,
      ),
    ).toBe(true);
  });
});

describe('Cron: alertas das rotinas (idempotente, com histórico)', () => {
  it('gera hoje/atrasada/lembrete uma única vez e resolve quando a ocorrência é concluída', async () => {
    m = await criarMundo();
    await aprovarGrupo(m, await enviarEProcessar(m, rotina()));
    const id = (await ler('2027-01-20'))[0]!.id;
    const agora = Date.parse('2027-01-11T15:00:00Z'); // segunda: hoje = 11/01; 04/01 ficou atrasada
    const abertos = async () =>
      (
        await m.db
          .prepare(
            `SELECT data_ocorrencia AS d, janela AS j FROM alertas_rotinas WHERE estado = 'aberto' ORDER BY d`,
          )
          .all<{ d: string; j: string }>()
      ).results;
    await gerarAlertasRotinas(m.db, 'emp-a', agora);
    await gerarAlertasRotinas(m.db, 'emp-a', agora); // reexecução do Cron: nada duplica
    expect(await abertos()).toEqual([
      { d: '2027-01-04', j: 'atrasada' },
      { d: '2027-01-11', j: 'hoje' },
    ]);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'rotina',
        acao: 'concluir_ocorrencia',
        rotina_id: id,
        versao_esperada: 1,
        data_ocorrencia: '2027-01-04',
        evidencia: 'Feito conforme a lista',
      }),
    );
    await gerarAlertasRotinas(m.db, 'emp-a', agora);
    expect(await abertos()).toEqual([{ d: '2027-01-11', j: 'hoje' }]);
    // véspera da próxima (antecedência 1): lembrete
    await gerarAlertasRotinas(m.db, 'emp-a', Date.parse('2027-01-17T15:00:00Z'));
    expect((await abertos()).some((x) => x.j === 'lembrete' && x.d === '2027-01-18')).toBe(true);
  });
});
