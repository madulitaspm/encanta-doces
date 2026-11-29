import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Validador } from '../../api/cliente';
import { ErroApi } from '../../api/erros';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { mensagemDeErro, type MensagemErro } from './rotulos';

export type EstadoEnvio =
  | { tipo: 'ocioso' }
  | { tipo: 'enviando' }
  | {
      tipo: 'erro';
      mensagem: MensagemErro;
      recusas: { motivo: string; propostaId: string | null }[];
    }
  | { tipo: 'ok'; texto: string };

/**
 * Envio de UMA decisão por vez (Fase 03B). Prevenção de decisão duplicada:
 *  - trava síncrona (`useRef`): dois cliques no mesmo instante disparam UMA requisição só;
 *  - enquanto envia, a tela desabilita as ações;
 *  - NUNCA reenvia sozinho: depois de erro, quem decide de novo é a pessoa;
 *  - o servidor ainda garante idempotência (mesma versão, mesma decisão → "ja_decidida").
 * Se a sessão mudar durante o envio, a resposta é descartada (o provider cancela a requisição).
 */
export type ResultadoEnvio<T> = { ok: true; valor: T } | { ok: false; recarregar: boolean };

/**
 * Coordenação entre TODOS os envios de uma mesma tela (decisão individual, lote, retomada): uma
 * única trava e um único indicador de "ocupado". Sem isso, dois painéis visíveis ao mesmo tempo
 * poderiam enviar solicitações simultâneas (Auditoria 016, A016-02).
 */
export interface Coordenacao {
  trava: MutableRefObject<boolean>;
  ocupado: boolean;
  definirOcupado: (v: boolean) => void;
}

export function useCoordenacao(): Coordenacao {
  const trava = useRef(false);
  const [ocupado, definirOcupado] = useState(false);
  return { trava, ocupado, definirOcupado };
}

export function useEnvio(coordenacao?: Coordenacao) {
  const { cliente } = useSessaoAtiva();
  const propria = useRef(false);
  const trava = coordenacao?.trava ?? propria;
  const definirOcupado = coordenacao?.definirOcupado;
  const vivo = useRef(true);
  const [estado, setEstado] = useState<EstadoEnvio>({ tipo: 'ocioso' });

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const enviar = useCallback(
    async <T>(
      caminho: string,
      corpo: unknown,
      validar: Validador<T>,
      textoOk: (r: T) => string,
    ): Promise<ResultadoEnvio<T>> => {
      if (trava.current) return { ok: false, recarregar: false };
      trava.current = true;
      definirOcupado?.(true);
      setEstado({ tipo: 'enviando' });
      try {
        const r = await cliente.enviar(caminho, corpo, validar);
        if (vivo.current) setEstado({ tipo: 'ok', texto: textoOk(r) });
        return { ok: true, valor: r };
      } catch (e) {
        const erro = e instanceof ErroApi ? e : new ErroApi('rede');
        if (vivo.current && erro.tipo !== 'cancelado')
          setEstado({
            tipo: 'erro',
            mensagem: mensagemDeErro(erro),
            recusas: recusasDe(erro),
          });
        return {
          ok: false,
          recarregar: mensagemDeErro(erro).recarregar && erro.tipo !== 'cancelado',
        };
      } finally {
        trava.current = false;
        definirOcupado?.(false);
      }
    },
    [cliente, trava, definirOcupado],
  );

  const limpar = useCallback(() => setEstado({ tipo: 'ocioso' }), []);
  return { estado, enviar, limpar };
}

function recusasDe(e: ErroApi): { motivo: string; propostaId: string | null }[] {
  const bruto = e.detalhes.recusas;
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((r) => {
    if (typeof r !== 'object' || r === null) return [];
    const o = r as Record<string, unknown>;
    return typeof o.motivo === 'string'
      ? [{ motivo: o.motivo, propostaId: typeof o.propostaId === 'string' ? o.propostaId : null }]
      : [];
  });
}
