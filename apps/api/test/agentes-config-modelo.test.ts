import { describe, expect, it } from 'vitest';
import { ErroModelo, ModeloWorkersAI } from '../src/agentes/modelo';
import { neuronsDe } from '../src/agentes/consumo';
import { validarConfiguracao, type BindingIA, type Env } from '../src/config';
import { criarBancoTeste } from './d1';

/**
 * Configuração CUSTO ZERO do Workers AI e adaptador do modelo. Nenhuma chamada real é feita: o
 * binding é um dublê que registra o que o adaptador envia.
 */
const ia = (): BindingIA & { chamadas: { modelo: string; entrada: Record<string, unknown> }[] } => {
  const chamadas: { modelo: string; entrada: Record<string, unknown> }[] = [];
  return {
    chamadas,
    async run(modelo, entrada) {
      chamadas.push({ modelo, entrada });
      return {
        response: '{"acao":"responder","texto":"ok","fontes":[]}',
        usage: { prompt_tokens: 120, completion_tokens: 30 },
      };
    },
  };
};
const BASE = (extra: Partial<Env> = {}): Partial<Env> => ({
  APP_ENV: 'development',
  AUTH_MODE: 'dev',
  AI_PROVIDER: 'workers-ai',
  AI: ia(),
  IA_MODELO: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  IA_CONFIRMA_PLANO_GRATUITO: '1',
  IA_LIMITE_NEURONS_DIA: '3000',
  IA_LIMITE_CHAMADAS_DIA: '40',
  IA_NEURONS_ENTRADA_POR_MILHAO: '1000',
  IA_NEURONS_SAIDA_POR_MILHAO: '2000',
  ...extra,
});
const com = async (extra: Partial<Env>) => {
  const b = await criarBancoTeste();
  try {
    return validarConfiguracao({ DB: b.db, ...BASE(extra) });
  } finally {
    await b.fechar();
  }
};

describe('configuração do Workers AI (tudo explícito; sem padrões que gastem)', () => {
  it('completa e em development: libera os agentes com os limites informados', async () => {
    const r = await com({});
    expect(r).toMatchObject({
      ok: true,
      config: {
        provedorIA: 'workers-ai',
        agentes: {
          modelo: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
          limiteNeuronsDia: 3000,
          limiteChamadasDia: 40,
          maxTokensSaida: 700,
          maxPassos: 5,
        },
      },
    });
  });

  it.each([
    ['sem binding AI', { AI: undefined }],
    ['sem confirmação do plano gratuito', { IA_CONFIRMA_PLANO_GRATUITO: undefined }],
    ['confirmação diferente de 1', { IA_CONFIRMA_PLANO_GRATUITO: 'sim' }],
    ['sem limite de neurons', { IA_LIMITE_NEURONS_DIA: undefined }],
    ['limite de neurons zero', { IA_LIMITE_NEURONS_DIA: '0' }],
    ['sem limite de chamadas', { IA_LIMITE_CHAMADAS_DIA: undefined }],
    ['sem taxa de neurons de entrada', { IA_NEURONS_ENTRADA_POR_MILHAO: undefined }],
    ['sem taxa de neurons de saída', { IA_NEURONS_SAIDA_POR_MILHAO: undefined }],
    ['modelo ausente', { IA_MODELO: undefined }],
    ['modelo que não é @cf/', { IA_MODELO: 'gpt-4' }],
    ['tokens de saída acima do teto', { IA_MAX_TOKENS_SAIDA: '5000' }],
    ['passos acima do teto', { IA_MAX_PASSOS: '50' }],
  ] as const)('recusa (503): %s', async (_n, extra) => {
    const r = await com(extra as Partial<Env>);
    expect(r.ok).toBe(false);
  });

  it('produção e staging seguem recusando; "test" aceita (testes com binding dublê)', async () => {
    expect((await com({ APP_ENV: 'production' })).ok).toBe(false);
    expect((await com({ APP_ENV: 'staging' })).ok).toBe(false);
    expect((await com({ APP_ENV: 'test' })).ok).toBe(true);
  });

  it('sem AI_PROVIDER=workers-ai nenhum agente existe, mesmo com o binding presente', async () => {
    const r = await com({ AI_PROVIDER: 'simulado' });
    expect(r).toMatchObject({ ok: true, config: { agentes: null } });
  });
});

describe('adaptador ModeloWorkersAI', () => {
  it('envia mensagens, teto de tokens, temperatura baixa e JSON; faz UMA chamada (sem fallback)', async () => {
    const b = ia();
    const m = new ModeloWorkersAI(b, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    const r = await m.gerar({
      mensagens: [
        { papel: 'system', conteudo: 'S' },
        { papel: 'user', conteudo: 'U' },
      ],
      maxTokensSaida: 321,
      json: true,
    });
    expect(b.chamadas).toHaveLength(1);
    expect(b.chamadas[0]).toMatchObject({
      modelo: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      entrada: {
        max_tokens: 321,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'S' },
          { role: 'user', content: 'U' },
        ],
      },
    });
    expect(r).toMatchObject({
      tokensEntrada: 120,
      tokensSaida: 30,
      usoInformado: true,
    });
    expect(m.simulado).toBe(false);
  });

  it('sem uso informado, conta o PIOR caso (1 token por caractere na entrada; saída limitada ao teto)', async () => {
    const m = new ModeloWorkersAI({ run: async () => ({ response: 'x'.repeat(5000) }) }, '@cf/x/y');
    const r = await m.gerar({
      mensagens: [{ papel: 'user', conteudo: 'a'.repeat(400) }],
      maxTokensSaida: 100,
      json: false,
    });
    expect(r).toMatchObject({ tokensEntrada: 400, tokensSaida: 100, usoInformado: false });
  });

  it('resposta como objeto vira texto JSON; vazia vira RESPOSTA_VAZIA; falhas viram códigos sem vazar a mensagem do provedor', async () => {
    const obj = await new ModeloWorkersAI(
      { run: async () => ({ response: { acao: 'esclarecer', pergunta: 'q' } }) },
      '@cf/x/y',
    ).gerar({ mensagens: [], maxTokensSaida: 10, json: true });
    expect(JSON.parse(obj.texto)).toEqual({ acao: 'esclarecer', pergunta: 'q' });
    await expect(
      new ModeloWorkersAI({ run: async () => ({ response: '  ' }) }, '@cf/x/y').gerar({
        mensagens: [],
        maxTokensSaida: 10,
        json: false,
      }),
    ).rejects.toMatchObject({ codigo: 'RESPOSTA_VAZIA' });
    const falha = (msg: string) =>
      new ModeloWorkersAI(
        {
          run: async () => {
            throw new Error(msg);
          },
        },
        '@cf/x/y',
      ).gerar({ mensagens: [], maxTokensSaida: 10, json: false });
    await expect(falha('daily free allocation of 10,000 neurons exceeded')).rejects.toMatchObject({
      codigo: 'LIMITE_DO_PROVEDOR',
    });
    const e = (await falha('segredo-interno token=abc').catch((x: unknown) => x)) as ErroModelo;
    expect(e).toMatchObject({ codigo: 'INDISPONIVEL' });
    expect(e.message).not.toContain('segredo');
  });
});

describe('neurons', () => {
  it('cálculo por milhão de tokens, arredondado para cima', () => {
    expect(
      neuronsDe(1_000_000, 0, { neuronsEntradaPorMilhao: 26_668, neuronsSaidaPorMilhao: 204_805 }),
    ).toBe(26_668);
    expect(
      neuronsDe(0, 1_000_000, { neuronsEntradaPorMilhao: 26_668, neuronsSaidaPorMilhao: 204_805 }),
    ).toBe(204_805);
    expect(neuronsDe(1, 1, { neuronsEntradaPorMilhao: 1000, neuronsSaidaPorMilhao: 2000 })).toBe(1);
  });
});
