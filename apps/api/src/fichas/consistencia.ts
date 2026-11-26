import { guardaCondicao } from '../db/lote';
import type { FichaCalculada } from './calculo';

/**
 * Guardas de consistência da ficha (Auditoria 006, ponto 2). Rodam no MESMO lote atômico da
 * gravação: a ficha só é gravada se a versão da receita ainda é a vigente, se os parâmetros
 * vigentes são os usados e se o preço mais recente de cada insumo é o usado no cálculo.
 * Assim, uma ficha calculada com dados antigos não se torna a referência atual depois de
 * alterações concorrentes; a tarefa é refeita com os dados novos.
 */
export function guardasConsistenciaFicha(
  db: D1Database,
  empresaId: string,
  versaoId: string,
  ficha: Pick<FichaCalculada, 'parametrosId' | 'precosPorInsumo'>,
): D1PreparedStatement[] {
  return [
    guardaCondicao(
      db,
      'ficha_versao_vigente',
      `SELECT 1 FROM receita_versoes WHERE empresa_id = ? AND id = ? AND status = 'vigente'`,
      empresaId,
      versaoId,
    ),
    guardaCondicao(
      db,
      'ficha_parametros_vigentes',
      `SELECT 1 WHERE (SELECT id FROM parametros_custo WHERE empresa_id = ? AND vigente = 1) IS ?`,
      empresaId,
      ficha.parametrosId,
    ),
    ...Object.entries(ficha.precosPorInsumo).map(([insumoId, precoId]) =>
      guardaCondicao(
        db,
        'ficha_preco_mais_recente',
        `SELECT 1 WHERE (SELECT id FROM precos_insumo WHERE empresa_id = ? AND insumo_id = ?
           ORDER BY data_referencia DESC, registrado_em DESC, id DESC LIMIT 1) IS ?`,
        empresaId,
        insumoId,
        precoId,
      ),
    ),
  ];
}
