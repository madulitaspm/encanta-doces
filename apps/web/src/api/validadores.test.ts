import { describe, expect, it } from 'vitest';
import {
  INDICADORES_PADRAO,
  PROPOSTAS_PADRAO,
  SENTINELA,
  SENTINELAS_DE_TEXTO_LIVRE,
  COMPROMISSOS_PADRAO,
  ALERTAS_OPERACIONAIS_PADRAO,
} from '../testes/apoio';
import { PERFIS } from '../sessao/permissoes';
import {
  criarValidadorCompromissos,
  validarAlertasCompromissos,
  validarAlertasFinanceiros,
  validarAlertasOperacionais,
  validarIndicadores,
  validarResumos,
} from './validadores';

describe('projeção de campos (redução de exposição, N6)', () => {
  it('compromissos: só a proprietária recebe a descrição; evidência e motivo nunca entram', () => {
    for (const perfil of PERFIS) {
      const saida = JSON.stringify(criarValidadorCompromissos(perfil)(COMPROMISSOS_PADRAO));
      for (const s of SENTINELAS_DE_TEXTO_LIVRE) expect(saida, `${perfil}/${s}`).not.toContain(s);
      if (perfil === 'proprietaria') expect(saida).toContain(SENTINELA.descricao);
      else expect(saida, perfil).not.toContain(SENTINELA.descricao);
    }
  });

  it('perfil desconhecido recebe o mínimo (fail-closed)', () => {
    const v = criarValidadorCompromissos('desconhecido' as never);
    expect(JSON.stringify(v(COMPROMISSOS_PADRAO))).not.toContain(SENTINELA.descricao);
  });

  it('alertas: `detalhes` nunca é copiado em nenhum domínio', () => {
    const saidas = [
      validarAlertasOperacionais(ALERTAS_OPERACIONAIS_PADRAO),
      validarAlertasCompromissos({
        alertas: [
          {
            id: 'a',
            tipo_compromisso: 't',
            responsavel: 'r',
            janela: 'j',
            detalhes: { x: SENTINELA.detalhes },
          },
        ],
      }),
      validarAlertasFinanceiros({
        alertas: [
          {
            id: 'a',
            item_tipo: 'parcela',
            item_id: 'p',
            janela: 'j',
            detalhes: { x: SENTINELA.detalhes },
          },
        ],
      }),
    ].map((s) => JSON.stringify(s));
    for (const s of saidas) expect(s).not.toContain(SENTINELA.detalhes);
  });

  it('propostas: só campos estruturados (sem payload, antes/depois nem textos livres)', () => {
    const [p] = validarResumos(PROPOSTAS_PADRAO);
    expect(Object.keys(p ?? {}).sort()).toEqual([
      'agenteId',
      'bloqueios',
      'estadoDecisao',
      'estadoExecucao',
      'grupoId',
      'id',
      'individual',
      'objetoTipo',
      'tipoAcao',
      'titulo',
      'versao',
    ]);
  });
});

describe('indicadores', () => {
  it('aceita a forma real e mantém saldo desconhecido como null (nunca zero)', () => {
    const r = validarIndicadores(INDICADORES_PADRAO);
    expect(r.caixa.contas[1]?.saldoFinalCentavos).toBeNull();
    expect(r.resultado.disponivel).toBe(false);
  });

  it('valor não inteiro, ausente ou como texto invalida a resposta inteira', () => {
    const quebra = (alterar: (o: typeof INDICADORES_PADRAO) => void) => {
      const o = structuredClone(INDICADORES_PADRAO);
      alterar(o);
      expect(() => validarIndicadores(o)).toThrow();
    };
    quebra((o) => (o.faturamento.liquido_centavos = 10.5));
    quebra((o) => (o.faturamento.liquido_centavos = '100' as unknown as number));
    quebra(
      (o) => delete (o.contas_a_receber as Partial<typeof o.contas_a_receber>).aberto_centavos,
    );
  });

  it('se o servidor um dia enviar lucro/margem, a tela não os exibe (sem regra aprovada, Q7)', () => {
    const o = structuredClone(INDICADORES_PADRAO) as unknown as { resultado: { lucro: unknown } };
    o.resultado.lucro = 1000;
    expect(() => validarIndicadores(o)).toThrow();
  });
});

describe('validarAtividades — fonte nula do servidor', () => {
  it('aceita fonte null sem derrubar a lista', async () => {
    const { validarAtividades } = await import('./validadoresConclusao');
    const r = validarAtividades({
      registros: [
        {
          id: 'a',
          ocorrido_em: 1,
          ator_tipo: 'guardiao',
          acao: 'grupo.consolidado',
          entidade: 'grupos_aprovacao',
          fonte: null,
        },
      ],
    });
    expect(r[0]?.fonte).toBe('não informada');
  });
});

describe('compras com total não informado', () => {
  it('lista e detalhe aceitam total null sem virar zero', async () => {
    const { validarCompras, validarCompraDetalhe } = await import('./validadoresCompras');
    const c = {
      id: 'c',
      fornecedor_id: 'f',
      numero_normalizado: '1',
      data_compra: '2026-12-08',
      total_centavos: null,
    };
    expect(validarCompras({ compras: [c] })[0]?.totalCentavos).toBeNull();
    expect(validarCompraDetalhe({ compra: c, itens: [] }).totalCentavos).toBeNull();
  });
});
