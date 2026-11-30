import type { BindingIA } from '../config';

/**
 * Camada SUBSTITUÍVEL de modelo generativo dos Guardiões. O modelo INTERPRETA e redige; quem
 * consulta dados, calcula, valida permissões e grava é sempre o backend determinístico.
 *
 * Provedores: `ModeloWorkersAI` (real, plano gratuito) e `ModeloRoteirizado` (SÓ para testes
 * automatizados: respostas fornecidas pelo teste, marcado `simulado`). Não existe modelo pago, nem
 * fallback automático entre provedores: se o modelo falha, o agente informa indisponibilidade.
 */
export interface MensagemModelo {
  papel: 'system' | 'user' | 'assistant';
  conteudo: string;
}

export interface PedidoModelo {
  mensagens: readonly MensagemModelo[];
  /** Teto de tokens de saída (o provedor trunca nele). */
  maxTokensSaida: number;
  /** Pede saída em JSON (a validação continua sendo do chamador). */
  json: boolean;
}

export interface RespostaModelo {
  texto: string;
  tokensEntrada: number;
  /** Tokens de saída TOTAIS (inclui o raciocínio, que é cobrado como saída). */
  tokensSaida: number;
  /** Parte dos tokens de saída gasta em raciocínio (informativo; o raciocínio em si NUNCA é guardado). */
  tokensRaciocinio: number;
  /** `false` quando o provedor não informou o uso e os números são estimativas conservadoras. */
  usoInformado: boolean;
}

export type CodigoErroModelo =
  | 'INDISPONIVEL'
  | 'LIMITE_DO_PROVEDOR'
  | 'RESPOSTA_VAZIA'
  | 'TEMPO_ESGOTADO';

export class ErroModelo extends Error {
  constructor(
    readonly codigo: CodigoErroModelo,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export interface ModeloGenerativo {
  readonly id: string;
  /** Verdadeiro só para modelos de teste: nunca apresentado como IA real. */
  readonly simulado: boolean;
  gerar(p: PedidoModelo): Promise<RespostaModelo>;
}

/** Estimativa CONSERVADORA (máximo) de tokens: 1 por caractere. */
export const tokensDoTexto = (t: string): number => t.length;

const aTexto = (v: unknown): string => {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return '';
  try {
    return JSON.stringify(v);
  } catch {
    return '';
  }
};

export interface OpcoesWorkersAI {
  /** `responses` (gpt-oss: `input`, `reasoning`, `max_output_tokens`) ou `chat` (`messages`). */
  formato: 'responses' | 'chat';
  esforco: 'low' | 'medium' | 'high';
  timeoutMs: number;
  /** Liga o modo JSON nativo do provedor (só depois de confirmado na documentação do modelo). */
  jsonNativo?: boolean;
  /** Envia `reasoning.effort` no formato chat (não documentado para execução síncrona). */
  enviarEsforco?: boolean;
}

const objeto = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Junta partes de texto (`{type:'output_text'|'text', text}`) ou devolve a string. NUNCA lê raciocínio. */
function textoDeConteudo(c: unknown): string {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c
    .map((p) => {
      const o = objeto(p);
      const tipo = o['type'];
      return (tipo === 'output_text' || tipo === 'text' || tipo === undefined) &&
        typeof o['text'] === 'string'
        ? (o['text'] as string)
        : '';
    })
    .join('');
}

/**
 * Extrai a resposta SEM o raciocínio. Formatos aceitos (a documentação do modelo define qual vale;
 * não se presume o dos modelos anteriores): Responses (`output[]` com itens `reasoning` ignorados e
 * `message`), Chat Completions (`choices[0].message.content`), `{ response }` (modelos antigos) e o
 * invólucro `{ result }` da API REST.
 */
export function extrairResposta(bruto: unknown): {
  texto: string;
  incompleta: boolean;
  uso: Record<string, unknown>;
} {
  let o = objeto(bruto);
  if (
    o['result'] !== undefined &&
    o['response'] === undefined &&
    o['output'] === undefined &&
    o['choices'] === undefined
  )
    o = objeto(o['result']);
  const uso = objeto(o['usage']);
  const incompleta = o['status'] === 'incomplete';
  if (Array.isArray(o['output'])) {
    const texto = (o['output'] as unknown[])
      .map((item) => {
        const it = objeto(item);
        return it['type'] === 'message' ? textoDeConteudo(it['content']) : '';
      })
      .join('')
      .trim();
    return { texto, incompleta, uso };
  }
  if (typeof o['output_text'] === 'string')
    return { texto: (o['output_text'] as string).trim(), incompleta, uso };
  if (Array.isArray(o['choices'])) {
    const msg = objeto(objeto((o['choices'] as unknown[])[0])['message']);
    return {
      texto: textoDeConteudo(msg['content']).trim(),
      incompleta: objeto((o['choices'] as unknown[])[0])['finish_reason'] === 'length',
      uso,
    };
  }
  return { texto: aTexto(o['response']).trim(), incompleta, uso };
}

const numero = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.ceil(v) : null;

/** Workers AI (binding `AI`). Temperatura baixa; saída truncada no teto; tempo limitado. */
export class ModeloWorkersAI implements ModeloGenerativo {
  readonly simulado = false;
  constructor(
    private readonly ia: BindingIA,
    readonly id: string,
    private readonly opc: OpcoesWorkersAI = { formato: 'chat', esforco: 'low', timeoutMs: 45_000 },
  ) {}

  private entrada(p: PedidoModelo): Record<string, unknown> {
    const mensagens = p.mensagens.map((m) => ({ role: m.papel, content: m.conteudo }));
    if (this.opc.formato === 'responses')
      return {
        input: mensagens,
        reasoning: { effort: this.opc.esforco },
        max_output_tokens: p.maxTokensSaida,
        ...(p.json && this.opc.jsonNativo ? { text: { format: { type: 'json_object' } } } : {}),
      };
    return {
      messages: mensagens,
      max_tokens: p.maxTokensSaida,
      temperature: 0.2,
      ...(this.opc.enviarEsforco ? { reasoning: { effort: this.opc.esforco } } : {}),
      ...(p.json && this.opc.jsonNativo !== false
        ? { response_format: { type: 'json_object' } }
        : {}),
    };
  }

  async gerar(p: PedidoModelo): Promise<RespostaModelo> {
    let bruto: unknown;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      bruto = await Promise.race([
        this.ia.run(this.id, this.entrada(p)),
        new Promise<never>((_, rej) => {
          timer = setTimeout(
            () => rej(new ErroModelo('TEMPO_ESGOTADO', 'tempo esgotado')),
            this.opc.timeoutMs,
          );
        }),
      ]);
    } catch (e) {
      if (e instanceof ErroModelo) throw e;
      const t = e instanceof Error ? e.message : '';
      // Só o CÓDIGO sai daqui: a mensagem do provedor não é repassada à pessoa.
      if (/limit|quota|429|neurons|rate/i.test(t))
        throw new ErroModelo('LIMITE_DO_PROVEDOR', 'limite do provedor atingido');
      throw new ErroModelo('INDISPONIVEL', 'provedor indisponível');
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    const { texto, uso } = extrairResposta(bruto);
    if (texto === '') throw new ErroModelo('RESPOSTA_VAZIA', 'resposta vazia');
    const ent = numero(uso['input_tokens']) ?? numero(uso['prompt_tokens']);
    const sai = numero(uso['output_tokens']) ?? numero(uso['completion_tokens']);
    const detalhes = objeto(uso['output_tokens_details'] ?? uso['completion_tokens_details']);
    const raciocinio = numero(detalhes['reasoning_tokens']) ?? 0;
    const informado = ent !== null && sai !== null;
    const entradaMax = p.mensagens.reduce((t, m) => t + tokensDoTexto(m.conteudo), 0);
    return {
      texto,
      // Sem uso informado, conta-se o PIOR caso (entrada: 1 token/caractere; saída: o teto pedido).
      tokensEntrada: informado ? ent : entradaMax,
      tokensSaida: informado ? sai : p.maxTokensSaida,
      tokensRaciocinio: informado ? Math.min(raciocinio, sai) : 0,
      usoInformado: informado,
    };
  }
}

/** Resposta do teste: texto fixo ou função do pedido; `Error` simula falha do provedor. */
export type RespostaRoteirizada = string | Error | ((p: PedidoModelo) => string | Error);

/**
 * MODELO DE TESTE (nunca é IA real): devolve o que o teste roteirizou, em ordem. Serve para
 * verificar o laço, as ferramentas, os limites e a segurança do backend com modelos controlados.
 */
export class ModeloRoteirizado implements ModeloGenerativo {
  readonly simulado = true;
  readonly pedidos: PedidoModelo[] = [];
  private i = 0;
  constructor(
    private readonly respostas: readonly RespostaRoteirizada[],
    readonly id = 'roteirizado-de-teste',
  ) {}

  async gerar(p: PedidoModelo): Promise<RespostaModelo> {
    this.pedidos.push(p);
    const r = this.respostas[Math.min(this.i, this.respostas.length - 1)];
    this.i += 1;
    const v = typeof r === 'function' ? r(p) : r;
    if (v === undefined) throw new ErroModelo('INDISPONIVEL', 'sem resposta roteirizada');
    if (v instanceof Error) throw v;
    return {
      texto: v,
      tokensEntrada: p.mensagens.reduce((t, m) => t + Math.ceil(m.conteudo.length / 3), 0),
      tokensSaida: Math.ceil(v.length / 3),
      tokensRaciocinio: 0,
      usoInformado: true,
    };
  }
}
