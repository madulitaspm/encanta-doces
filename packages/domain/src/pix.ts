/**
 * Pix "Copia e Cola" (BR Code estático) conforme o Manual de Padrões para Iniciação do Pix, do
 * Banco Central (EMV® QRCPS, MPM). Função pura e determinística: nenhuma chamada externa, nenhum
 * dado é gravado. Valor em CENTAVOS inteiros (sem ponto flutuante). Código próprio, pequeno e
 * testado, no lugar de dependência (as bibliotecas avaliadas são MIT, mas cobrem muito além do
 * necessário; ver docs/CADERNETA_ENCANTADA.md).
 */
export type ResultadoPix = { ok: true; payload: string } | { ok: false; erro: string };

export interface EntradaPix {
  /** Chave Pix (CPF/CNPJ, e-mail, telefone +55… ou chave aleatória). */
  chave: string;
  /** Nome do recebedor (até 25 caracteres, sem acentos; é normalizado). */
  nome: string;
  /** Cidade do recebedor (até 15 caracteres, sem acentos; é normalizada). */
  cidade: string;
  /** Valor em centavos (> 0). Omitido: o pagador digita o valor. */
  valorCentavos?: number;
  /** Identificador da transação (1–25 letras/dígitos). Padrão "***" (sem identificação). */
  txid?: string;
  /** Mensagem ao pagador (opcional). */
  descricao?: string;
}

const campo = (id: string, valor: string): string =>
  `${id}${String(valor.length).padStart(2, '0')}${valor}`;

/** CRC16/CCITT-FALSE (poli 0x1021, inicial 0xFFFF) — o do BR Code. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(texto)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '');
const textoPix = (t: string, max: number) =>
  semAcento(t)
    .replace(/[^A-Za-z0-9 .\-]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, max);

/** "1234" → "12.34" sem aritmética de ponto flutuante. */
export function valorPix(centavos: number): string {
  const s = String(centavos).padStart(3, '0');
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

export function gerarPixCopiaECola(e: EntradaPix): ResultadoPix {
  const chave = e.chave.trim();
  if (chave.length < 1 || chave.length > 77) return { ok: false, erro: 'CHAVE_INVALIDA' };
  const nome = textoPix(e.nome, 25);
  const cidade = textoPix(e.cidade, 15);
  if (!nome) return { ok: false, erro: 'NOME_INVALIDO' };
  if (!cidade) return { ok: false, erro: 'CIDADE_INVALIDA' };
  if (
    e.valorCentavos !== undefined &&
    (!Number.isSafeInteger(e.valorCentavos) || e.valorCentavos <= 0)
  )
    return { ok: false, erro: 'VALOR_INVALIDO' };
  const txid = e.txid === undefined || e.txid === '' ? '***' : e.txid;
  if (txid !== '***' && !/^[A-Za-z0-9]{1,25}$/.test(txid))
    return { ok: false, erro: 'TXID_INVALIDO' };
  const descricao = e.descricao ? textoPix(e.descricao, 40) : '';
  const conta =
    campo('00', 'br.gov.bcb.pix') + campo('01', chave) + (descricao ? campo('02', descricao) : '');
  if (conta.length > 99) return { ok: false, erro: 'CONTA_LONGA_DEMAIS' };
  const corpo =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    (e.valorCentavos === undefined ? '' : campo('54', valorPix(e.valorCentavos))) +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cidade) +
    campo('62', campo('05', txid)) +
    '6304';
  return { ok: true, payload: corpo + crc16(corpo) };
}
