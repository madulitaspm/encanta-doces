import { inteiro, lista, obj, texto, textoOuNulo } from './validadores';

export interface ResumoCaderneta {
  clienteId: string;
  nome: string | null;
  pendenteCentavos: number;
  vencidoCentavos: number;
  parcelasPendentes: number;
  proximoVencimento: string | null;
}
export function validarCaderneta(bruto: unknown): { hoje: string; clientes: ResumoCaderneta[] } {
  const o = obj(bruto);
  return {
    hoje: texto(o.hoje),
    clientes: lista(o.clientes).map((c) => {
      const x = obj(c);
      return {
        clienteId: texto(x.clienteId),
        nome: textoOuNulo(x.cliente_nome ?? null),
        pendenteCentavos: inteiro(x.pendenteCentavos),
        vencidoCentavos: inteiro(x.vencidoCentavos),
        parcelasPendentes: inteiro(x.parcelasPendentes),
        proximoVencimento: textoOuNulo(x.proximoVencimento ?? null),
      };
    }),
  };
}

export interface ParcelaCaderneta {
  parcelaId: string;
  pedidoId: string;
  numero: number;
  vencimento: string;
  liquidoCentavos: number;
  alocadoCentavos: number;
  saldoCentavos: number;
  vencida: boolean;
  diasDeAtraso: number;
}
export interface RecebimentoCaderneta {
  id: string;
  valorCentavos: number;
  dataCaixa: string;
  estorno: boolean;
}
export function validarExtrato(bruto: unknown) {
  const o = obj(bruto);
  const c = obj(o.cliente);
  return {
    hoje: texto(o.hoje),
    nome: texto(c.cliente_nome),
    parcelas: lista(o.parcelas).map((p): ParcelaCaderneta => {
      const x = obj(p);
      return {
        parcelaId: texto(x.parcelaId),
        pedidoId: texto(x.pedidoId),
        numero: inteiro(x.numero),
        vencimento: texto(x.vencimento),
        liquidoCentavos: inteiro(x.liquidoCentavos),
        alocadoCentavos: inteiro(x.alocadoCentavos),
        saldoCentavos: inteiro(x.saldoCentavos),
        vencida: x.vencida === true,
        diasDeAtraso: inteiro(x.diasDeAtraso),
      };
    }),
    recebimentos: lista(o.recebimentos).map((r): RecebimentoCaderneta => {
      const x = obj(r);
      return {
        id: texto(x.id),
        valorCentavos: inteiro(x.valor_centavos),
        dataCaixa: texto(x.data_caixa),
        estorno: x.estorno_de !== null && x.estorno_de !== undefined,
      };
    }),
    resumo: (() => {
      const r = obj(o.resumo);
      return {
        pendenteCentavos: inteiro(r.pendenteCentavos),
        vencidoCentavos: inteiro(r.vencidoCentavos),
      };
    })(),
  };
}

export interface LembreteCaderneta {
  clienteId: string;
  nome: string;
  pendenteCentavos: number;
  vencidoCentavos: number;
  temContatoWhatsapp: boolean;
  podeEnviar: boolean;
  motivos: string[];
  mensagem: string;
}
export function validarLembretes(bruto: unknown): {
  envio: string;
  motivoDoEnvioDesativado: string;
  itens: LembreteCaderneta[];
} {
  const o = obj(bruto);
  return {
    envio: texto(o.envio),
    motivoDoEnvioDesativado: texto(o.motivoDoEnvioDesativado),
    itens: lista(o.itens).map((i): LembreteCaderneta => {
      const x = obj(i);
      const d = obj(x.decisao);
      return {
        clienteId: texto(x.clienteId),
        nome: texto(x.cliente_nome),
        pendenteCentavos: inteiro(x.pendenteCentavos),
        vencidoCentavos: inteiro(x.vencidoCentavos),
        temContatoWhatsapp: x.temContatoWhatsapp === true,
        podeEnviar: d.enviar === true,
        motivos: d.enviar === true ? [] : lista(d.motivos).map(texto),
        mensagem: texto(x.mensagem),
      };
    }),
  };
}
