import type { ContextoEstoque, InstrucoesEfeito } from './efeitos-estoque';
import { instrucoesEstoque } from './efeitos-estoque';
import { instrucoesInventario } from './efeitos-inventario';
import { instrucoesFinanceiro } from './efeitos-financeiro';
import { instrucoesPedidos } from './efeitos-pedidos';
import { instrucoesRegistros } from './efeitos-registros';
import type { EfeitoBanco } from './tipos';

/**
 * Efeitos com o contrato {guardas, escritas} (Fases 02B e 02C). A revalidação executa só as
 * guardas (lote que nada grava); a execução repete as mesmas guardas no lote atômico.
 */
export function instrucoesDominio(c: ContextoEstoque, e: EfeitoBanco): InstrucoesEfeito | null {
  return (
    instrucoesEstoque(c, e) ??
    instrucoesPedidos(c, e) ??
    instrucoesFinanceiro(c, e) ??
    instrucoesRegistros(c, e) ??
    instrucoesInventario(c, e)
  );
}
