import { useCallback, useRef, useState } from 'react';
import { ErroApi } from '../api/erros';
import type { ClienteApi } from '../api/cliente';
import { inteiro, obj, texto, textoOuNulo } from '../api/validadores';

/**
 * Anexos (fase 1): PDF, TXT e CSV, até 10 MB, 20 páginas e 5 por envio. O arquivo original NÃO é
 * guardado: o servidor lê o texto uma única vez e guarda só os trechos, ligados à conversa, à
 * reunião ou à importação de receitas. Aqui ficam só a escolha, a conferência e o envio.
 */
export const LIMITE_BYTES = 10 * 1024 * 1024;
export const LIMITE_PAGINAS = 20;
export const MAX_POR_ENVIO = 5;
export const ACEITA = '.pdf,.txt,.csv,application/pdf,text/plain,text/csv';
export const AVISO_ORIGINAL =
  'O arquivo original não é guardado nesta fase: só o texto lido fica salvo, ligado a esta conversa.';

export type Vinculo = 'conversa' | 'rodada' | 'livro';
export type EstadoAnexo = 'preparado' | 'enviando' | 'lendo' | 'pronto' | 'falhou';

export interface ItemAnexo {
  chave: string;
  nome: string;
  tamanho: number;
  arquivo: File | null;
  estado: EstadoAnexo;
  motivo?: string;
  anexoId?: string;
  trechos?: number;
  paginas?: number | null;
  truncado?: boolean;
  reaproveitado?: boolean;
  tipo?: 'pdf' | 'txt' | 'csv';
}

export interface AnexoLido {
  id: string;
  estado: 'extraido' | 'falhou';
  motivo: string | null;
  trechos: number;
  paginas: number | null;
  truncado: boolean;
  reaproveitado: boolean;
  duplicado: boolean;
  tipo: 'pdf' | 'txt' | 'csv';
}
export const validarAnexo = (bruto: unknown): AnexoLido => {
  const o = obj(bruto);
  const estado = texto(o.estado);
  const tipo = texto(o.tipo);
  if ((estado !== 'extraido' && estado !== 'falhou') || !['pdf', 'txt', 'csv'].includes(tipo))
    throw new Error('anexo inválido');
  return {
    id: texto(o.id),
    estado,
    motivo: textoOuNulo(o.motivo),
    trechos: inteiro(o.trechos),
    paginas: o.paginas === null || o.paginas === undefined ? null : inteiro(o.paginas),
    truncado: o.truncado === true,
    reaproveitado: o.reaproveitado === true,
    duplicado: o.duplicado === true,
    tipo: tipo as 'pdf' | 'txt' | 'csv',
  };
};

const lerBytes = (a: File): Promise<ArrayBuffer> =>
  typeof a.arrayBuffer === 'function'
    ? a.arrayBuffer()
    : new Promise((ok, falha) => {
        const l = new FileReader();
        l.onload = () => ok(l.result as ArrayBuffer);
        l.onerror = () => falha(l.error);
        l.readAsArrayBuffer(a);
      });

/** Conta as páginas de um PDF no navegador (sem biblioteca); `null` quando não dá para saber. */
export async function contarPaginasPdf(arquivo: File): Promise<number | null> {
  try {
    const bytes = new Uint8Array(await lerBytes(arquivo));
    let t = '';
    for (const b of bytes) t += String.fromCharCode(b);
    const n = (t.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

const extensao = (nome: string) => /\.([A-Za-z0-9]{1,5})$/.exec(nome)?.[1]?.toLowerCase() ?? '';

/** Confere formato e tamanho ANTES de enviar; o servidor confere de novo (tipo pelos bytes). */
export function conferirArquivo(a: File): string | null {
  if (!['pdf', 'txt', 'csv'].includes(extensao(a.name)))
    return 'Por enquanto só leio PDF, TXT e CSV. Word, Excel e imagens ficam para uma próxima fase.';
  if (a.size === 0) return 'O arquivo está vazio.';
  if (a.size > LIMITE_BYTES) return 'O arquivo passa de 10 MB.';
  return null;
}

export const MOTIVOS_DO_SERVIDOR: Readonly<Record<string, string>> = {
  LIMITE_DE_ANEXOS_DO_VINCULO: 'Já há anexos demais aqui. Remova algum para enviar outro.',
  LIMITE_DE_ANEXOS_NO_DIA: 'O limite diário de anexos da empresa foi atingido. Tente amanhã.',
  ARMAZENAMENTO_DE_ANEXOS_CHEIO:
    'O espaço de documentos da empresa está cheio. Exclua anexos que não usa mais.',
  LIMITE_DE_PDF_NO_DIA:
    'O limite diário de leitura de PDF da empresa foi atingido. TXT e CSV seguem liberados.',
  PAGINAS_ACIMA_DO_LIMITE: 'O documento tem mais de 20 páginas. Envie um trecho menor.',
};

const chaveNova = () => `a${crypto.randomUUID()}`;

export function useAnexos(cliente: ClienteApi) {
  const [itens, setItens] = useState<ItemAnexo[]>([]);
  const ref = useRef<ItemAnexo[]>([]);
  const poe = useCallback((novo: ItemAnexo[]) => {
    ref.current = novo;
    setItens(novo);
  }, []);
  const muda = useCallback(
    (chave: string, parte: Partial<ItemAnexo>) =>
      poe(ref.current.map((i) => (i.chave === chave ? { ...i, ...parte } : i))),
    [poe],
  );

  const escolher = useCallback(
    (arquivos: readonly File[]) => {
      let atual = [...ref.current];
      for (const a of arquivos) {
        const ativos = atual.filter((i) => i.estado !== 'falhou').length;
        const erro =
          ativos >= MAX_POR_ENVIO
            ? `No máximo ${MAX_POR_ENVIO} anexos por envio.`
            : conferirArquivo(a);
        atual = [
          ...atual,
          {
            chave: chaveNova(),
            nome: a.name,
            tamanho: a.size,
            arquivo: erro ? null : a,
            estado: erro ? 'falhou' : 'preparado',
            ...(erro ? { motivo: erro } : {}),
          },
        ];
      }
      poe(atual);
    },
    [poe],
  );

  /** Envia os itens preparados, um de cada vez. Devolve `true` se nenhum falhou. */
  const enviar = useCallback(
    async (vinculo: Vinculo, id: string): Promise<boolean> => {
      let tudoCerto = true;
      for (const item of ref.current.filter((i) => i.estado === 'preparado' && i.arquivo)) {
        const arquivo = item.arquivo!;
        const ehPdf = extensao(arquivo.name) === 'pdf';
        muda(item.chave, { estado: ehPdf ? 'lendo' : 'enviando' });
        try {
          const paginas = ehPdf ? await contarPaginasPdf(arquivo) : null;
          if (paginas !== null && paginas > LIMITE_PAGINAS) {
            muda(item.chave, {
              estado: 'falhou',
              motivo: MOTIVOS_DO_SERVIDOR['PAGINAS_ACIMA_DO_LIMITE']!,
            });
            tudoCerto = false;
            continue;
          }
          if (!cliente.enviarAnexo) throw new ErroApi('requisicao-invalida');
          const r = await cliente.enviarAnexo(arquivo, { vinculo, id, paginas }, validarAnexo);
          if (r.estado === 'falhou') {
            muda(item.chave, {
              estado: 'falhou',
              motivo: r.motivo ?? 'Não consegui ler o documento.',
              anexoId: r.id,
            });
            tudoCerto = false;
          } else
            muda(item.chave, {
              estado: 'pronto',
              anexoId: r.id,
              trechos: r.trechos,
              paginas: r.paginas,
              truncado: r.truncado,
              reaproveitado: r.reaproveitado || r.duplicado,
              tipo: r.tipo,
            });
        } catch (x) {
          const e = x instanceof ErroApi ? x : new ErroApi('rede');
          const dito = e.codigo ? MOTIVOS_DO_SERVIDOR[e.codigo] : undefined;
          muda(item.chave, {
            estado: 'falhou',
            motivo:
              dito ??
              (e.tipo === 'nao-encontrado'
                ? 'Esta conversa não aceita mais anexos.'
                : e.tipo === 'rede'
                  ? 'Sem conexão. Tente de novo.'
                  : 'O servidor não aceitou o arquivo.'),
          });
          tudoCerto = false;
        }
      }
      return tudoCerto;
    },
    [cliente, muda],
  );

  const remover = useCallback(
    async (chave: string) => {
      const item = ref.current.find((i) => i.chave === chave);
      if (!item) return;
      poe(ref.current.filter((i) => i.chave !== chave));
      if (item.anexoId && item.estado === 'pronto') {
        try {
          await cliente.enviar(`/api/anexos/${item.anexoId}/excluir`, {}, () => true);
        } catch {
          /* O texto fica no servidor até a conversa ser apagada; a interface já o escondeu. */
        }
      }
    },
    [cliente, poe],
  );

  const limpar = useCallback(() => poe([]), [poe]);
  /** Depois do envio da mensagem, os anexos seguem salvos no servidor; a lista local é só do próximo envio. */
  const concluidos = itens.filter((i) => i.estado === 'pronto').length;
  return { itens, escolher, enviar, remover, limpar, concluidos };
}
