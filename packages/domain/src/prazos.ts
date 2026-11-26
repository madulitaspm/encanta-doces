import type { Valor } from './valor';
import { falha, ok, type Resultado } from './valor';

/**
 * Prazos e alertas em TRÊS domínios separados (Auditoria 001, ponto 9; p.17; p.24):
 *  - validade alimentar (lotes): vencido bloqueia oferta/reserva; nunca prorroga;
 *  - vencimento financeiro (contas/parcelas): nunca marca pago por inferência;
 *  - compromissos (entregas, pedidos, fornecedores, obrigações, tarefas, campanhas):
 *    conclusão só com evidência.
 * Datas-calendário em 'AAAA-MM-DD' no fuso da empresa (padrão America/Sao_Paulo).
 */
export const FUSO_PADRAO = 'America/Sao_Paulo';

const DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Data local 'AAAA-MM-DD' de um instante (epoch ms) no fuso indicado. */
export function dataLocal(instanteMs: number, fuso: string = FUSO_PADRAO): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(instanteMs));
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  return `${p('year')}-${p('month')}-${p('day')}`;
}

function diaJuliano(data: string): number {
  const m = DATA.exec(data);
  if (!m) throw new RangeError(`Data inválida: ${data}`);
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(a, mes - 1, d);
  const dt = new Date(utc);
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d)
    throw new RangeError(`Data inexistente: ${data}`);
  return utc / 86_400_000;
}

/** Dias de `hoje` até `data` (negativo = passado). */
export const diasAte = (data: string, hoje: string): number => diaJuliano(data) - diaJuliano(hoje);

export type Janela = 'vencido' | 'hoje' | 'proximos_7' | 'proximos_30' | 'futuro';

export function classificarJanela(data: string, hoje: string): Janela {
  const d = diasAte(data, hoje);
  if (d < 0) return 'vencido';
  if (d === 0) return 'hoje';
  if (d <= 7) return 'proximos_7';
  if (d <= 30) return 'proximos_30';
  return 'futuro';
}

export type Dominio = 'validade_alimentar' | 'vencimento_financeiro' | 'compromisso';

export interface ItemValidade {
  dominio: 'validade_alimentar';
  id: string;
  loteId: string;
  validade: Valor<string>;
  descartado: boolean;
}

export interface ItemFinanceiro {
  dominio: 'vencimento_financeiro';
  id: string;
  vencimento: string;
  valorCentavos: number;
  status: 'aberto' | 'pago' | 'cancelado';
}

export type TipoCompromisso =
  | 'entrega'
  | 'pedido'
  | 'fornecedor'
  | 'obrigacao'
  | 'tarefa'
  | 'campanha';

export interface ItemCompromisso {
  dominio: 'compromisso';
  id: string;
  tipo: TipoCompromisso;
  data: Valor<string>;
  status: 'pendente' | 'concluido' | 'cancelado';
}

export type ItemPrazo = ItemValidade | ItemFinanceiro | ItemCompromisso;

/** Antecedência (dias) por domínio. Valores PROVISÓRIOS até decisão da proprietária. */
export interface Antecedencias {
  validade_alimentar: number;
  vencimento_financeiro: number;
  compromisso: number;
}

export const ANTECEDENCIAS_PROVISORIAS: Antecedencias = {
  validade_alimentar: 2,
  vencimento_financeiro: 7,
  compromisso: 2,
};

export type AcaoAlerta =
  | 'bloquear_oferta_e_reserva'
  | 'encaminhar_descarte_ou_avaliacao_segura'
  | 'confirmar_validade'
  | 'confirmar_pagamento_com_comprovante'
  | 'confirmar_data'
  | 'verificar_compromisso';

export interface Alerta {
  dominio: Dominio;
  itemId: string;
  janela: Janela | 'a_confirmar';
  diasRestantes: number | null;
  acoes: AcaoAlerta[];
  /** Chave de deduplicação: um alerta por item, domínio e janela (p.28 "sem spam"). */
  chaveDedupe: string;
}

function alerta(
  dominio: Dominio,
  itemId: string,
  janela: Alerta['janela'],
  dias: number | null,
  acoes: AcaoAlerta[],
): Alerta {
  return {
    dominio,
    itemId,
    janela,
    diasRestantes: dias,
    acoes,
    chaveDedupe: `${dominio}:${itemId}:${janela}`,
  };
}

const dentroDaAntecedencia = (dias: number, antecedencia: number) => dias <= antecedencia;

export function alertaValidade(i: ItemValidade, hoje: string, a: Antecedencias): Alerta | null {
  if (i.descartado) return null;
  if (!i.validade.conhecido || i.validade.qualidade !== 'confirmado')
    return alerta(i.dominio, i.id, 'a_confirmar', null, [
      'confirmar_validade',
      'bloquear_oferta_e_reserva',
    ]);
  const dias = diasAte(i.validade.valor, hoje);
  const janela = classificarJanela(i.validade.valor, hoje);
  if (janela === 'vencido')
    return alerta(i.dominio, i.id, janela, dias, [
      'bloquear_oferta_e_reserva',
      'encaminhar_descarte_ou_avaliacao_segura',
    ]);
  return dentroDaAntecedencia(dias, a.validade_alimentar)
    ? alerta(i.dominio, i.id, janela, dias, [])
    : null;
}

export function alertaFinanceiro(i: ItemFinanceiro, hoje: string, a: Antecedencias): Alerta | null {
  if (i.status !== 'aberto') return null;
  const dias = diasAte(i.vencimento, hoje);
  const janela = classificarJanela(i.vencimento, hoje);
  if (janela !== 'vencido' && !dentroDaAntecedencia(dias, a.vencimento_financeiro)) return null;
  return alerta(i.dominio, i.id, janela, dias, ['confirmar_pagamento_com_comprovante']);
}

export function alertaCompromisso(
  i: ItemCompromisso,
  hoje: string,
  a: Antecedencias,
): Alerta | null {
  if (i.status !== 'pendente') return null;
  if (!i.data.conhecido) return alerta(i.dominio, i.id, 'a_confirmar', null, ['confirmar_data']);
  const dias = diasAte(i.data.valor, hoje);
  const janela = classificarJanela(i.data.valor, hoje);
  if (janela !== 'vencido' && !dentroDaAntecedencia(dias, a.compromisso)) return null;
  return alerta(i.dominio, i.id, janela, dias, ['verificar_compromisso']);
}

export interface AlertasPorDominio {
  validade_alimentar: Alerta[];
  vencimento_financeiro: Alerta[];
  compromisso: Alerta[];
}

/** Gera alertas mantendo os três domínios separados e deduplicados. */
export function gerarAlertas(
  itens: readonly ItemPrazo[],
  hoje: string,
  antecedencias: Antecedencias = ANTECEDENCIAS_PROVISORIAS,
): AlertasPorDominio {
  const saida: AlertasPorDominio = {
    validade_alimentar: [],
    vencimento_financeiro: [],
    compromisso: [],
  };
  const vistos = new Set<string>();
  for (const i of itens) {
    const a =
      i.dominio === 'validade_alimentar'
        ? alertaValidade(i, hoje, antecedencias)
        : i.dominio === 'vencimento_financeiro'
          ? alertaFinanceiro(i, hoje, antecedencias)
          : alertaCompromisso(i, hoje, antecedencias);
    if (a && !vistos.has(a.chaveDedupe)) {
      vistos.add(a.chaveDedupe);
      saida[a.dominio].push(a);
    }
  }
  return saida;
}

/** Pagamento só é marcado com comprovante ou confirmação explícita (p.17; RF-50). */
export function marcarPago(
  i: ItemFinanceiro,
  confirmacao: { comprovanteId?: string; confirmadoPor?: string },
): Resultado<ItemFinanceiro, 'SEM_EVIDENCIA' | 'STATUS_INVALIDO'> {
  if (i.status !== 'aberto') return falha('STATUS_INVALIDO');
  if (!confirmacao.comprovanteId && !confirmacao.confirmadoPor) return falha('SEM_EVIDENCIA');
  return ok({ ...i, status: 'pago' });
}

/** Compromisso só é concluído com evidência ou confirmação (p.16; p.67). */
export function concluirCompromisso(
  i: ItemCompromisso,
  evidencia: string,
): Resultado<ItemCompromisso, 'SEM_EVIDENCIA' | 'STATUS_INVALIDO'> {
  if (i.status !== 'pendente') return falha('STATUS_INVALIDO');
  if (!evidencia.trim()) return falha('SEM_EVIDENCIA');
  return ok({ ...i, status: 'concluido' });
}
