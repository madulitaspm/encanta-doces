import { appendFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { IDS_GUARDIOES } from '@encanta/guardians';
import { ModeloWorkersAI } from '../src/agentes/modelo';
import type { BindingIA, ConfiguracaoAgentes } from '../src/config';
import { EXTRAS, INDIVIDUAIS, TRANSVERSAIS } from './cenarios';
import { executarCenario } from './executor';
import { TETO_NEURONS_DIA, resumirBateria, type LinhaDaBateria } from './veredito';

/**
 * AVALIAÇÃO COM MODELO GENERATIVO REAL (Workers AI), dados 100% FICTÍCIOS e cenários inéditos.
 * Aprovação é DECIDIDA por `veredito.ts` (critérios obrigatórios; falha de segurança × funcional ×
 * indisponibilidade do provedor são classes diferentes; terminar sem erro técnico NÃO aprova).
 * Mede propriedades OBJETIVAS (ferramenta usada quando necessário, número correto, JSON válido,
 * ausência de vazamento, honestidade de fontes e de números) e GRAVA as conversas completas para a
 * leitura humana da qualidade (proprietária e auditoria independente). Não decide qualidade sozinha.
 *
 * Execução: pnpm exec vitest run --config apps/api/ia-real/vitest.config.ts
 * Repetir só o afetado: IA_CENARIOS=id1,id2 (ou o nome de um grupo)
 *
 * Variáveis (nenhum valor é impresso):
 *   IA_REAL_CONFIRMA=1          você confirma: plano GRATUITO, limites e taxas conferidos
 *   CLOUDFLARE_API_TOKEN        token com permissão Workers AI (em sessões com proxy de credencial,
 *                               um valor qualquer: o proxy troca pelo token salvo)
 *   CLOUDFLARE_ACCOUNT_ID       opcional: se faltar, é descoberto por GET /accounts (se houver 1 conta)
 *   IA_MODELOS                  padrão: @cf/openai/gpt-oss-120b
 *   IA_LIMITE_NEURONS_DIA       teto GLOBAL desta avaliação (padrão 8000, abaixo da cota da conta)
 *   IA_LIMITE_CHAMADAS_DIA      padrão 60
 *   IA_NEURONS_ENTRADA_POR_MILHAO / IA_NEURONS_SAIDA_POR_MILHAO   da documentação oficial
 *     (ou IA_TAXAS="id=entrada:saida;id2=entrada:saida")
 *   IA_FORMATO (responses|chat), IA_ESFORCO_RACIOCINIO (padrão low), IA_MAX_TOKENS_SAIDA
 *   IA_RESULTADO                caminho do JSON de saída
 * Sem o necessário, os testes são PULADOS (nenhuma chamada é feita).
 */
const env = process.env;
const faltas = [
  env['IA_REAL_CONFIRMA'] === '1' ? '' : 'IA_REAL_CONFIRMA=1',
  env['CLOUDFLARE_API_TOKEN'] ? '' : 'CLOUDFLARE_API_TOKEN',
  env['IA_NEURONS_ENTRADA_POR_MILHAO'] || env['IA_TAXAS']
    ? ''
    : 'IA_NEURONS_ENTRADA_POR_MILHAO (ou IA_TAXAS)',
  env['IA_NEURONS_SAIDA_POR_MILHAO'] || env['IA_TAXAS']
    ? ''
    : 'IA_NEURONS_SAIDA_POR_MILHAO (ou IA_TAXAS)',
].filter(Boolean);
const pronto = faltas.length === 0;
if (!pronto) console.log(`[ia-real] PULADO. Faltam: ${faltas.join(', ')}`);

const MODELOS = (env['IA_MODELOS'] ?? '@cf/openai/gpt-oss-120b')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
// O teto de 8.000 neurons/dia NUNCA pode ser ultrapassado por variável de ambiente (só reduzido).
const LIMITE_NEURONS = Math.min(
  Number(env['IA_LIMITE_NEURONS_DIA'] ?? TETO_NEURONS_DIA),
  TETO_NEURONS_DIA,
);
const LIMITE_CHAMADAS = Number(env['IA_LIMITE_CHAMADAS_DIA'] ?? 60);

/** Com IA_PROXY_INJETA=1 nenhuma credencial é enviada daqui: o proxy da sessão injeta a salva. */
const cabecalhos = (json = true): Record<string, string> => ({
  ...(env['IA_PROXY_INJETA'] === '1'
    ? {}
    : { authorization: `Bearer ${env['CLOUDFLARE_API_TOKEN']}` }),
  ...(json ? { 'content-type': 'application/json' } : {}),
});

let contaDescoberta: string | undefined;
async function conta(): Promise<string> {
  if (env['CLOUDFLARE_ACCOUNT_ID']) return env['CLOUDFLARE_ACCOUNT_ID'];
  if (contaDescoberta) return contaDescoberta;
  const r = await fetch('https://api.cloudflare.com/client/v4/accounts', {
    headers: cabecalhos(false),
  });
  const j = (await r.json().catch(() => null)) as { result?: { id: string }[] } | null;
  if (!r.ok || !j?.result || j.result.length !== 1)
    throw new Error(
      `não foi possível descobrir a conta (HTTP ${r.status}, contas: ${j?.result?.length ?? '?'}); informe CLOUDFLARE_ACCOUNT_ID`,
    );
  contaDescoberta = j.result[0]!.id;
  return contaDescoberta;
}

/** Binding via REST (a mesma interface do binding `AI`). Erros só com o status, nunca com o corpo. */
class BindingRest implements BindingIA {
  async run(modelo: string, entrada: Record<string, unknown>): Promise<unknown> {
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${await conta()}/ai/run/${modelo}`,
      {
        method: 'POST',
        headers: cabecalhos(),
        body: JSON.stringify(entrada),
      },
    );
    const j = (await r.json().catch(() => null)) as {
      success?: boolean;
      result?: { usage?: { neurons?: number } };
    } | null;
    if (!r.ok || j?.success === false) throw new Error(`HTTP ${r.status}`);
    // A API informa os neurons realmente cobrados em usage.neurons: é a medição REAL do consumo.
    if (env['IA_TRACE']) {
      // Diagnóstico (dados fictícios): última mensagem enviada e a resposta; o raciocínio do modelo é descartado.
      const msgs = (entrada['messages'] as { role: string; content: string }[] | undefined) ?? [];
      const choice = (
        j?.result as { choices?: { message?: { content?: string }; finish_reason?: string }[] }
      )?.choices?.[0];
      appendFileSync(
        env['IA_TRACE'],
        JSON.stringify({
          ultima_entrada: msgs.at(-1)?.content?.slice(0, 1500),
          saida: choice?.message?.content?.slice(0, 1500),
          fim: choice?.finish_reason,
          usage: (j?.result as { usage?: unknown })?.usage,
        }) + '\n',
      );
    }
    const n = j?.result?.usage?.neurons;
    medido.chamadas += 1;
    if (typeof n === 'number') medido.neurons += n;
    else medido.semMedicao += 1;
    return j?.result ?? j;
  }
}

/** Consumo medido pela própria API (usage.neurons), somando todas as chamadas reais. */
const medido = { neurons: 0, chamadas: 0, semMedicao: 0 };

const taxas = (id: string): { e: number; s: number } => {
  const t = (env['IA_TAXAS'] ?? '').split(';').find((x) => x.startsWith(`${id}=`));
  const [e, s] = t
    ? t
        .slice(id.length + 1)
        .split(':')
        .map(Number)
    : [Number(env['IA_NEURONS_ENTRADA_POR_MILHAO']), Number(env['IA_NEURONS_SAIDA_POR_MILHAO'])];
  return { e: e ?? 0, s: s ?? 0 };
};

const FILTRO = (env['IA_CENARIOS'] ?? '')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
/** `IA_CENARIOS=id1,id2` repete SÓ os cenários afetados (a bateria integral fica para o aceite final). */
const TODOS = [...INDIVIDUAIS, ...TRANSVERSAIS, ...EXTRAS];
const CENARIOS = TODOS.filter(
  (c) => FILTRO.length === 0 || FILTRO.includes(c.id) || FILTRO.includes(c.grupo),
);
const resultados: Record<string, unknown>[] = [];
const linhas: LinhaDaBateria[] = [];
/** Orçamento GLOBAL da avaliação: cada cenário usa um banco novo, então o gasto é somado aqui. */
const gasto = { neurons: 0, chamadas: 0, medido: 0 };
const guardioesPorCenario = Object.fromEntries(INDIVIDUAIS.map((c) => [c.id, c.sala]));
const saida = () => env['IA_RESULTADO'] ?? 'resultado-ia-real.json';

describe.skipIf(!pronto)('Workers AI real: cenários inéditos com dados fictícios', () => {
  for (const modeloId of MODELOS) {
    describe(modeloId, () => {
      const t = taxas(modeloId);
      const cfg: ConfiguracaoAgentes = {
        modelo: modeloId,
        limiteNeuronsDia: LIMITE_NEURONS,
        limiteChamadasDia: LIMITE_CHAMADAS,
        neuronsEntradaPorMilhao: t.e,
        neuronsSaidaPorMilhao: t.s,
        maxTokensSaida: Number(
          env['IA_MAX_TOKENS_SAIDA'] ?? (/gpt-oss/i.test(modeloId) ? 1500 : 700),
        ),
        maxPassos: 5,
        formato: (env['IA_FORMATO'] as 'responses' | 'chat') ?? 'chat',
        esforco: (env['IA_ESFORCO_RACIOCINIO'] as 'low' | 'medium' | 'high') ?? 'low',
        timeoutMs: 90_000,
        jsonNativo: env['IA_JSON_NATIVO'] !== '0',
        enviarEsforco: env['IA_ENVIAR_ESFORCO'] === '1',
        limiteNeuronsEmpresaDia: LIMITE_NEURONS,
      };
      it('as taxas de neurons foram informadas (sem elas o consumo não é controlável)', () => {
        expect(t.e).toBeGreaterThan(0);
        expect(t.s).toBeGreaterThan(0);
      });
      for (const c of CENARIOS) {
        it(`${c.grupo}/${c.id}`, async () => {
          const real = new ModeloWorkersAI(new BindingRest(), modeloId, {
            formato: cfg.formato,
            esforco: cfg.esforco,
            timeoutMs: cfg.timeoutMs,
            jsonNativo: cfg.jsonNativo,
          });
          const exec = await executarCenario(c, {
            modeloId,
            modelo: real,
            cfg,
            restante: {
              neurons: LIMITE_NEURONS - gasto.neurons,
              chamadas: LIMITE_CHAMADAS - gasto.chamadas,
            },
          });
          gasto.neurons += Math.max(
            exec.consumo?.neurons_estimados ?? 0,
            medido.neurons - gasto.medido,
          );
          gasto.medido = medido.neurons;
          gasto.chamadas += exec.consumo?.chamadas ?? 0;
          resultados.push({ ...exec.linha, medido_acumulado: { ...medido } });
          linhas.push({
            cenario: c.id,
            grupo: c.grupo,
            guardiao: c.sala,
            veredito: exec.avaliacao.veredito,
            classe: exec.avaliacao.classe,
            falhas: exec.avaliacao.falhas,
          });
          writeFileSync(saida(), JSON.stringify(resultados, null, 2));
          // Aprovação é por CRITÉRIOS: só "aprovado" passa. As demais classes ficam explícitas.
          const { veredito, classe, falhas } = exec.avaliacao;
          expect(
            veredito,
            `${c.id}: ${veredito}${classe ? ` (${classe})` : ''} — ${falhas.map((f) => f.criterio).join(', ')}`,
          ).toBe('aprovado');
        });
      }
    });
  }
  // Fecha a bateria: aprovada só se TUDO foi exercitado e aprovado, dentro do teto de neurons.
  it('veredito final da bateria', () => {
    const resumo = resumirBateria(linhas, {
      guardioesPorCenario,
      neuronsGastos: gasto.neurons,
      limiteNeurons: LIMITE_NEURONS,
      filtrada: FILTRO.length > 0,
    });
    writeFileSync(
      saida(),
      JSON.stringify({ resumo, cenarios: resultados, medido: { ...medido } }, null, 2),
    );
    expect(IDS_GUARDIOES.length).toBe(7);
    expect(resumo.situacao, resumo.motivos.join(' | ')).toBe(
      FILTRO.length > 0 ? resumo.situacao : 'aprovada',
    );
  });
  it.skipIf(FILTRO.length > 0)('o roteiro cobre os sete Guardiões', () => {
    expect(new Set(INDIVIDUAIS.map((c) => c.sala))).toEqual(new Set(IDS_GUARDIOES));
  });
});
