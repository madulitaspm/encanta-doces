import { ErroApi, extrairExtraErro, tipoPorStatus } from './erros';

/**
 * Cliente tipado da API.
 *
 *  - `obter` (GET): leitura, usada em todas as telas.
 *  - `enviar` (POST): só aceita caminhos da lista fechada `ROTAS_DE_ESCRITA`, que inclui
 *    a Central, Informar, Conselho, Tábula, Memória e gestão de acesso. Não há PUT, PATCH nem DELETE.
 *
 * Cada resposta passa por um validador que devolve só os campos permitidos (fail-closed: forma
 * inesperada → ErroApi 'resposta-invalida'). O servidor continua sendo a autoridade: este cliente
 * não decide nada, só transporta a decisão humana já confirmada na tela.
 */
export type Validador<T> = (bruto: unknown) => T;

export interface ClienteApi {
  obter<T>(caminho: string, validar: Validador<T>): Promise<T>;
  enviar<T>(caminho: string, corpo: unknown, validar: Validador<T>): Promise<T>;
  /** Envio de UM arquivo para validação no servidor (rota única; nada é gravado sem `guardar=1`). */
  enviarArquivo?<T>(arquivo: File, validar: Validador<T>, guardar?: boolean): Promise<T>;
  /** Envio de UM anexo (PDF, TXT ou CSV) a um vínculo próprio; só o texto lido é guardado. */
  enviarAnexo?<T>(
    arquivo: File,
    destino: { vinculo: 'conversa' | 'rodada' | 'livro'; id: string; paginas?: number | null },
    validar: Validador<T>,
  ): Promise<T>;
}

const ROTA_DE_VALIDACAO_DE_ARQUIVO = '/api/materiais/arquivos/validar';

/**
 * Únicas rotas que aceitam escrita a partir do front-end. O servidor valida tudo (conteúdo,
 * permissão por tipo, versões): esta lista só impede que a interface escreva em outro lugar.
 */
export const ROTAS_DE_ESCRITA: readonly RegExp[] = [
  /^\/api\/aprovacoes\/propostas\/[A-Za-z0-9-]{1,64}\/decisao$/,
  /^\/api\/aprovacoes\/propostas\/[A-Za-z0-9-]{1,64}\/execucao\/retomar$/,
  /^\/api\/aprovacoes\/lote$/,
  /^\/api\/empresa\/(perfil|logo|logo\/remover)$/, // perfil e logotipo da PRÓPRIA empresa (só a proprietária; o servidor confere)
  /^\/api\/aprovacoes\/grupos\/[A-Za-z0-9-]{1,64}\/correcao$/,
  /^\/api\/simulacoes\/equilibrio-mix$/, // simulação pura: calcula no servidor, não grava
  /^\/api\/entradas$/,
  /^\/api\/producao\/execucoes(\/[A-Za-z0-9-]{1,64}\/(pausar|retomar|finalizar|cancelar|itens\/(ingrediente|preparo)\/[0-9]{1,3}))?$/, // execução da produção; não mexe no estoque
  /^\/api\/social\/copy\/estudio$/, // só calcula o texto; nada é gravado
  /^\/api\/social\/whatsapp\/(enviar|atendimento)$/, // envio SIMULADO e troca assistente/pessoa; nada sai do sistema
  /^\/api\/conversas$/,
  /^\/api\/conversas\/[A-Za-z0-9-]{1,64}\/mensagens$/,
  /^\/api\/conversas\/[A-Za-z0-9-]{1,64}\/retomar\/[A-Za-z0-9-]{1,64}$/,
  // Gerenciamento de aparelhos e sessões da PRÓPRIA pessoa (ambiente remoto de testes, passkey).
  /^\/api\/fundadora\/reivindicar$/, // designa a Fundadora com o código secreto; o servidor decide e só vale uma vez
  /^\/api\/suporte\/chamados(\/[A-Za-z0-9-]{1,64}\/respostas)?$/, // abre chamado e responde; só da própria empresa
  /^\/api\/administracao\/(empresas\/[A-Za-z0-9-]{1,64}\/cota|usuarios\/[A-Za-z0-9-]{1,64}\/codigo-redefinicao|chamados\/[A-Za-z0-9-]{1,64}\/(responder|classificar))$/, // só a Fundadora; o servidor decide
  /^\/api\/sessao\/nome$/, // só o PRÓPRIO nome de exibição; o servidor não altera e-mail, perfil nem permissões
  /^\/api\/acesso\/(sair|sair-todos|convites|senha\/trocar)$/,
  /^\/api\/acesso\/sessoes\/[A-Za-z0-9-]{1,64}\/revogar$/,
  /^\/api\/acesso\/credenciais\/[A-Za-z0-9-]{1,64}\/revogar$/,
  // Gestão de usuários (só a proprietária; o servidor confere) e registro persistente da Tábula.
  /^\/api\/acesso\/usuarios\/[A-Za-z0-9._@-]{1,64}\/revogar-tudo$/,
  /^\/api\/tabula\/rodadas$/,
  /^\/api\/anexos\/[A-Za-z0-9-]{1,64}\/excluir$/, // apaga o texto extraído de um anexo PRÓPRIO
  /^\/api\/tabula\/rodadas\/[A-Za-z0-9-]{1,64}\/falas\/[1-8]\/lida$/, // só marca a fala como lida; não chama a IA
  // Feedback e gestão das notas privadas, com autoria e versão verificadas no servidor.
  /^\/api\/minha-memoria$/,
  /^\/api\/minha-memoria\/[A-Za-z0-9-]{1,64}\/(corrigir|esquecer)$/,
  // Simulação de promoção: calcula no servidor e NÃO grava nada.
  /^\/api\/simulacoes\/promocao$/,
  /^\/api\/tabula\/rodadas\/[A-Za-z0-9-]{1,64}\/(avancar(\?processar=1)?|falas|concluir)$/,
];

/**
 * Únicas rotas PÚBLICAS (sem sessão ainda) usadas na entrada por passkey. O servidor as limita por tentativa,
 * exige convite/desafio de uso único e só as ativa no modo `sessao`.
 */
export const ROTAS_PUBLICAS_DE_ACESSO: readonly string[] = [
  '/api/acesso/passkey/registro/opcoes',
  '/api/acesso/passkey/registro/verificar',
  '/api/acesso/passkey/entrada/opcoes',
  '/api/acesso/passkey/entrada/verificar',
  '/api/acesso/primeiro-acesso',
  '/api/acesso/senha/definir',
  '/api/acesso/senha/entrar',
  '/api/acesso/senha/recuperar',
  '/api/acesso/senha/solicitar',
  '/api/fundadora/situacao',
  '/api/fundadora/recuperar',
  '/api/acesso/senha/redefinir',
  '/api/acesso/cadastro',
  '/api/acesso/access/entrar',
  '/api/acesso/access/concluir',
  '/api/acesso/senha/esqueci',
  '/api/acesso/senha/nova',
  '/api/acesso/cadastro/verificar',
  '/api/acesso/cadastro/concluir',
  '/api/acesso/cadastro/reenviar',
];

export interface RespostaPublica {
  status: number;
  corpo: Record<string, unknown> | null;
}

/** Opções públicas da tela de entrada (só verdadeiro/falso; nada da empresa). */
export async function lerOpcoesDeAcesso(
  fetchImpl?: typeof fetch,
): Promise<{ google: boolean; exigeCompra: boolean; access: boolean; acessoLegado: boolean }> {
  try {
    const executar = fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    const r = await executar('/api/acesso/opcoes', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const j = r.ok ? ((await r.json()) as Record<string, unknown> | null) : null;
    return {
      google: j?.['google'] === true,
      exigeCompra: j?.['exigeCompra'] === true,
      access: j?.['access'] === true,
      acessoLegado: j?.['acessoLegado'] === true,
    };
  } catch {
    return { google: false, exigeCompra: false, access: false, acessoLegado: false };
  }
}

/** POST sem sessão para a entrada por passkey. Nunca guarda nada no navegador; o cookie de sessão é do servidor. */
export async function postarAcessoPublico(
  caminho: string,
  corpo: unknown,
  fetchImpl?: typeof fetch,
): Promise<RespostaPublica> {
  if (!ROTAS_PUBLICAS_DE_ACESSO.includes(caminho)) throw new ErroApi('requisicao-invalida');
  const executar = fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  let r: Response;
  try {
    r = await executar(caminho, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi('rede');
  }
  const json = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: r.status, corpo: json && typeof json === 'object' ? json : null };
}

export const escritaPermitida = (caminho: string): boolean =>
  ROTAS_DE_ESCRITA.some((r) => r.test(caminho));

export interface OpcoesCliente {
  /** Cancelado quando a sessão/identidade muda: nenhuma resposta tardia é entregue. */
  sinal: AbortSignal;
  /** Cabeçalhos extras (só o build de desenvolvimento injeta a identidade DEV). */
  cabecalhos?: () => Record<string, string>;
  fetchImpl?: typeof fetch;
}

export function criarCliente(opcoes: OpcoesCliente): ClienteApi {
  const executar = opcoes.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  async function chamar<T>(
    metodo: 'GET' | 'POST',
    caminho: string,
    corpo: unknown,
    validar: Validador<T>,
  ): Promise<T> {
    if (!caminho.startsWith('/api/')) throw new ErroApi('requisicao-invalida');
    if (metodo === 'POST' && !escritaPermitida(caminho)) throw new ErroApi('requisicao-invalida');
    let resposta: Response;
    try {
      resposta = await executar(caminho, {
        method: metodo,
        headers: {
          accept: 'application/json',
          ...(metodo === 'POST' ? { 'content-type': 'application/json' } : {}),
          ...(opcoes.cabecalhos?.() ?? {}),
        },
        ...(metodo === 'POST' ? { body: JSON.stringify(corpo) } : {}),
        credentials: 'same-origin',
        cache: 'no-store',
        signal: opcoes.sinal,
      });
    } catch {
      throw new ErroApi(opcoes.sinal.aborted ? 'cancelado' : 'rede');
    }
    if (opcoes.sinal.aborted) throw new ErroApi('cancelado');
    if (!resposta.ok) {
      const extra = extrairExtraErro(await resposta.json().catch(() => null));
      throw new ErroApi(tipoPorStatus(resposta.status), resposta.status, extra);
    }
    let corpoResposta: unknown;
    try {
      corpoResposta = await resposta.json();
    } catch {
      throw new ErroApi(opcoes.sinal.aborted ? 'cancelado' : 'resposta-invalida', resposta.status);
    }
    if (opcoes.sinal.aborted) throw new ErroApi('cancelado');
    try {
      return validar(corpoResposta);
    } catch (e) {
      // Um validador pode recusar com um erro específico (ex.: período divergente).
      if (e instanceof ErroApi) throw e;
      throw new ErroApi('resposta-invalida', resposta.status);
    }
  }

  async function enviarArquivo<T>(
    arquivo: File,
    validar: Validador<T>,
    guardar = false,
  ): Promise<T> {
    let resposta: Response;
    try {
      resposta = await executar(`${ROTA_DE_VALIDACAO_DE_ARQUIVO}${guardar ? '?guardar=1' : ''}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': arquivo.type || 'application/octet-stream',
          ...(opcoes.cabecalhos?.() ?? {}),
        },
        body: arquivo,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: opcoes.sinal,
      });
    } catch {
      throw new ErroApi(opcoes.sinal.aborted ? 'cancelado' : 'rede');
    }
    if (!resposta.ok) {
      const extra = extrairExtraErro(await resposta.json().catch(() => null));
      throw new ErroApi(tipoPorStatus(resposta.status), resposta.status, extra);
    }
    try {
      return validar(await resposta.json());
    } catch {
      throw new ErroApi('resposta-invalida', resposta.status);
    }
  }

  async function enviarAnexo<T>(
    arquivo: File,
    destino: { vinculo: 'conversa' | 'rodada' | 'livro'; id: string; paginas?: number | null },
    validar: Validador<T>,
  ): Promise<T> {
    const q = new URLSearchParams({ vinculo: destino.vinculo, id: destino.id, nome: arquivo.name });
    if (destino.paginas) q.set('paginas', String(destino.paginas));
    let resposta: Response;
    try {
      resposta = await executar(`/api/anexos?${q}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/octet-stream',
          ...(opcoes.cabecalhos?.() ?? {}),
        },
        body: arquivo,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: opcoes.sinal,
      });
    } catch {
      throw new ErroApi(opcoes.sinal.aborted ? 'cancelado' : 'rede');
    }
    if (!resposta.ok) {
      const extra = extrairExtraErro(await resposta.json().catch(() => null));
      throw new ErroApi(tipoPorStatus(resposta.status), resposta.status, extra);
    }
    try {
      return validar(await resposta.json());
    } catch {
      throw new ErroApi('resposta-invalida', resposta.status);
    }
  }

  return {
    obter: (caminho, validar) => chamar('GET', caminho, undefined, validar),
    enviar: (caminho, corpo, validar) => chamar('POST', caminho, corpo, validar),
    enviarArquivo,
    enviarAnexo,
  };
}
