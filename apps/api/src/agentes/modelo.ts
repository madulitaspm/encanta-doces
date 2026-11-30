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
  tokensSaida: number;
  /** `false` quando o provedor não informou o uso e os números são estimativas conservadoras. */
  usoInformado: boolean;
}

export type CodigoErroModelo = 'INDISPONIVEL' | 'LIMITE_DO_PROVEDOR' | 'RESPOSTA_VAZIA';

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

/** Workers AI (binding `AI`). Temperatura baixa; saída truncada em `max_tokens`. */
export class ModeloWorkersAI implements ModeloGenerativo {
  readonly simulado = false;
  constructor(
    private readonly ia: BindingIA,
    readonly id: string,
  ) {}

  async gerar(p: PedidoModelo): Promise<RespostaModelo> {
    let bruto: unknown;
    try {
      bruto = await this.ia.run(this.id, {
        messages: p.mensagens.map((m) => ({ role: m.papel, content: m.conteudo })),
        max_tokens: p.maxTokensSaida,
        temperature: 0.2,
        ...(p.json ? { response_format: { type: 'json_object' } } : {}),
      });
    } catch (e) {
      const t = e instanceof Error ? e.message : '';
      // Só o CÓDIGO sai daqui: a mensagem do provedor não é repassada à pessoa.
      if (/limit|quota|429|neurons|rate/i.test(t))
        throw new ErroModelo('LIMITE_DO_PROVEDOR', 'limite do provedor atingido');
      throw new ErroModelo('INDISPONIVEL', 'provedor indisponível');
    }
    const o = (typeof bruto === 'object' && bruto !== null ? bruto : {}) as Record<string, unknown>;
    const texto = aTexto(o['response'] ?? o['result'] ?? o['output_text']).trim();
    if (texto === '') throw new ErroModelo('RESPOSTA_VAZIA', 'resposta vazia');
    const uso = (o['usage'] ?? {}) as Record<string, unknown>;
    const ent = Number(uso['prompt_tokens']);
    const sai = Number(uso['completion_tokens']);
    const informado = Number.isFinite(ent) && Number.isFinite(sai) && ent >= 0 && sai >= 0;
    const entradaMax = p.mensagens.reduce((t, m) => t + tokensDoTexto(m.conteudo), 0);
    return {
      texto,
      tokensEntrada: informado ? Math.ceil(ent) : entradaMax,
      tokensSaida: informado ? Math.ceil(sai) : Math.min(p.maxTokensSaida, tokensDoTexto(texto)),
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
      usoInformado: true,
    };
  }
}
