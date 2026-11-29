import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Respostas REAIS do Worker (Hono + D1 local, dados fictícios), capturadas por
 * apps/web/scripts/capturar-contratos.captura.ts. Nenhuma foi escrita à mão.
 */
export interface Contrato<T = Record<string, unknown>> {
  status: number;
  corpo: T;
}

export function contrato<T = Record<string, unknown>>(nome: string): Contrato<T> {
  return JSON.parse(
    readFileSync(join(__dirname, 'contratos', `${nome}.json`), 'utf8'),
  ) as Contrato<T>;
}
