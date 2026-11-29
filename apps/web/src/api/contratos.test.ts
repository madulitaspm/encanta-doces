import { describe, expect, it } from 'vitest';
import { contrato } from '../testes/contratos';
import { PERFIS } from '../sessao/permissoes';
import {
  criarValidadorCompromissos,
  criarValidadorIndicadores,
  validarAlertasCompromissos,
  validarAlertasFinanceiros,
  validarAlertasOperacionais,
  validarPaginaResumos,
  validarResumos,
  validarSessao,
} from './validadores';
import { ErroApi } from './erros';

/**
 * Contratos dos validadores com as respostas REAIS do Worker (Auditoria 015). Se o backend mudar a
 * forma de uma resposta e o contrato for recapturado, estes testes quebram antes da tela.
 */
describe('contrato: sessão', () => {
  it.each(PERFIS)('perfil %s é aceito pelo validador e bate com o servidor', (perfil) => {
    const { status, corpo } = contrato(`sessao-${perfil}`);
    expect(status).toBe(200);
    const s = validarSessao(corpo);
    expect(s.perfil).toBe(perfil);
    // nenhuma permissão devolvida pelo servidor foi descartada como "desconhecida"
    expect(s.permissoes).toHaveLength((corpo.permissoes as string[]).length);
  });

  it.each(PERFIS)(
    'perfil %s: o servidor real informa o fuso cadastrado da empresa (03D)',
    (perfil) => {
      const { corpo } = contrato(`sessao-${perfil}`);
      expect(corpo.fuso).toBe('America/Sao_Paulo');
      expect(validarSessao(corpo).fuso).toBe('America/Sao_Paulo');
    },
  );

  it('sem identidade: 401 NAO_AUTENTICADO', () => {
    const r = contrato('sessao-sem-identidade');
    expect(r.status).toBe(401);
    expect(r.corpo.erro).toBe('NAO_AUTENTICADO');
  });
});

describe('contrato: indicadores', () => {
  const { status, corpo } = contrato('indicadores-periodo');

  it('a resposta real é aceita para o período solicitado', () => {
    expect(status).toBe(200);
    const r = criarValidadorIndicadores('2027-01-01', '2027-01-31')(corpo);
    expect(r.periodo).toEqual({ inicio: '2027-01-01', fim: '2027-01-31' });
    expect(r.resultado.disponivel).toBe(false); // lucro e margem: null no servidor (Q7)
  });

  it('período diferente do solicitado é recusado com erro específico', () => {
    for (const [i, f] of [
      ['2027-01-02', '2027-01-31'],
      ['2027-01-01', '2027-01-30'],
      ['2026-12-01', '2026-12-31'],
    ] as const) {
      try {
        criarValidadorIndicadores(i, f)(corpo);
        throw new Error('deveria recusar');
      } catch (e) {
        expect(e).toBeInstanceOf(ErroApi);
        expect((e as ErroApi).tipo).toBe('periodo-divergente');
      }
    }
  });

  it('erros reais: período inválido (400) e sem permissão (403)', () => {
    expect(contrato('indicadores-periodo-invalido')).toMatchObject({
      status: 400,
      corpo: { erro: 'PERIODO_INVALIDO' },
    });
    expect(contrato('indicadores-sem-permissao')).toMatchObject({
      status: 403,
      corpo: { erro: 'SEM_PERMISSAO', permissao: 'indicadores:ler' },
    });
  });
});

describe('contrato: aprovações (lista)', () => {
  it('pendentes: forma real aceita; todas pendentes; título presente', () => {
    const { status, corpo } = contrato('aprovacoes-pendentes');
    expect(status).toBe(200);
    const ps = validarResumos(corpo);
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.every((p) => p.estadoDecisao === 'pendente' && p.titulo.length > 0)).toBe(true);
  });

  it('lista completa e aprovadas também são aceitas', () => {
    expect(validarResumos(contrato('aprovacoes-todas').corpo).length).toBeGreaterThan(0);
    expect(
      validarResumos(contrato('aprovacoes-aprovadas').corpo).every(
        (p) => p.estadoDecisao === 'aprovada',
      ),
    ).toBe(true);
  });

  it('Produção não tem aprovacoes:ler: 403 real', () => {
    expect(contrato('erro-aprovacoes-sem-permissao')).toMatchObject({
      status: 403,
      corpo: { erro: 'SEM_PERMISSAO', permissao: 'aprovacoes:ler' },
    });
  });
});

describe('contrato: aprovações paginadas e filtro por guardião (03D, respostas reais)', () => {
  it('a primeira página traz total e cursor do servidor; o validador os preserva', () => {
    const { status, corpo } = contrato('aprovacoes-pagina-1');
    expect(status).toBe(200);
    const p = validarPaginaResumos(corpo);
    expect(p.itens).toHaveLength(2);
    expect(p.total).toBeGreaterThan(2);
    expect(p.proximoCursor).not.toBeNull();
    expect(corpo).not.toHaveProperty('pos_criado_em');
    expect(JSON.stringify(corpo)).not.toContain('pos_criado_em');
  });

  it('filtro por guardião: só propostas daquele guardião, total do filtro e sem cursor', () => {
    const p = validarPaginaResumos(contrato('aprovacoes-por-guardiao').corpo);
    expect(p.itens.length).toBeGreaterThan(0);
    expect(p.itens.every((x) => x.agenteId === 'producao')).toBe(true);
    expect(p.total).toBe(p.itens.length);
    expect(p.proximoCursor).toBeNull();
  });

  it('resposta antiga (sem total/cursor) continua aceita, com total desconhecido', () => {
    const p = validarPaginaResumos(contrato('aprovacoes-todas').corpo);
    expect(p.itens.length).toBeGreaterThan(0);
    expect(p.total).not.toBeNull(); // o servidor atual sempre informa
    const antiga = validarPaginaResumos({ propostas: [] });
    expect(antiga).toEqual({ itens: [], total: null, proximoCursor: null });
  });
});

describe('contrato: alertas e compromissos', () => {
  it('alertas de compromissos (proprietária e Produção) são aceitos e sem `detalhes`', () => {
    for (const nome of [
      'alertas-prazos-compromisso-proprietaria',
      'alertas-prazos-compromisso-producao',
    ]) {
      const { status, corpo } = contrato(nome);
      expect(status).toBe(200);
      const itens = validarAlertasCompromissos(corpo);
      expect(itens.length).toBeGreaterThan(0);
      expect(JSON.stringify(itens)).not.toContain('detalhes');
    }
  });

  it('alertas financeiros: proprietária 200; Produção 403 real', () => {
    expect(contrato('alertas-prazos-financeiro-proprietaria').status).toBe(200);
    validarAlertasFinanceiros(contrato('alertas-prazos-financeiro-proprietaria').corpo);
    expect(contrato('alertas-prazos-financeiro-producao').status).toBe(403);
  });

  it('alertas operacionais (estoque/validade): forma aceita', () => {
    const { status, corpo } = contrato('alertas-operacionais');
    expect(status).toBe(200);
    validarAlertasOperacionais(corpo);
  });

  it('compromissos reais: proprietária recebe a descrição; Produção NÃO (projeção do cliente)', () => {
    const dono = criarValidadorCompromissos('proprietaria')(
      contrato('compromissos-proprietaria').corpo,
    );
    expect(dono.length).toBeGreaterThan(0);
    expect(dono.every((c) => typeof c.descricao === 'string')).toBe(true);
    const prodBruto = contrato('compromissos-producao').corpo as {
      compromissos: Record<string, unknown>[];
    };
    const prod = criarValidadorCompromissos('producao')(prodBruto);
    expect(prod.every((c) => c.descricao === null)).toBe(true);
    // PROTEÇÃO NO SERVIDOR (N6): a resposta real a Produção já não traz o texto livre.
    for (const c of prodBruto.compromissos) {
      expect(c).not.toHaveProperty('descricao');
      expect(c).not.toHaveProperty('evidencia_conclusao');
      expect(c).not.toHaveProperty('motivo_cancelamento');
    }
    expect(JSON.stringify(prod)).not.toContain('Limpar câmara');
    // Defesa em profundidade: se viesse, o validador de Produção não o copia.
    const injetado = {
      compromissos: prodBruto.compromissos.map((c) => ({ ...c, descricao: 'Limpar câmara' })),
    };
    expect(JSON.stringify(criarValidadorCompromissos('producao')(injetado))).not.toContain(
      'Limpar câmara',
    );
  });

  it('Produção só recebe compromissos operacionais (como o servidor filtra)', () => {
    const tipos = (contrato('compromissos-producao').corpo.compromissos as { tipo: string }[]).map(
      (c) => c.tipo,
    );
    expect(tipos.every((t) => ['entrega', 'pedido', 'fornecedor', 'tarefa'].includes(t))).toBe(
      true,
    );
  });
});
