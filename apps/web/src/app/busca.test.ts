import { describe, expect, it } from 'vitest';
import { FIXTURE_PERFIS } from '../testes/apoio';
import type { Perfil, Sessao } from '../sessao/permissoes';
import { alvosDaSessao, buscarTelas, normalizar } from './busca';
import { dataPorExtenso, saudacaoDoDia } from './saudacao';

const sessao = (perfil: Perfil): Sessao => ({
  usuario: 'x',
  perfil,
  empresa: 'e',
  permissoes: FIXTURE_PERFIS[perfil],
  fuso: 'America/Sao_Paulo',
});
const titulos = (perfil: Perfil, q: string) => buscarTelas(sessao(perfil), q).map((r) => r.titulo);

describe('busca de telas e áreas do menu (Etapa 2, decisão 5)', () => {
  it('normaliza acentos, caixa e espaços', () => {
    expect(normalizar('  PRODUÇÃO   Planejada ')).toBe('producao planejada');
  });

  it('acha telas pelo nome, sem acento e sem diferenciar maiúsculas', () => {
    expect(titulos('proprietaria', 'producao')).toContain('Produção');
    expect(titulos('proprietaria', 'APROV')).toContain('Aprovações');
    expect(titulos('proprietaria', 'estoq')[0]).toBe('Estoque');
  });

  it('acha pelo que a tela realmente mostra (palavra-chave) e pelos nomes dos Guardiões', () => {
    expect(titulos('proprietaria', 'validade')).toContain('Estoque');
    expect(titulos('proprietaria', 'tábula')).toContain('Conselho dos Guardiões');
    expect(titulos('proprietaria', 'Guardião do Tesouro')).toContain('Conselho dos Guardiões');
  });

  it('o resultado respeita as permissões: quem não pode abrir a tela não a encontra', () => {
    expect(titulos('producao', 'financeiro')).toEqual([]);
    expect(titulos('producao', 'aprovac')).toEqual([]);
    expect(titulos('marketing', 'pedidos')).toEqual([]);
    expect(titulos('atendimento', 'estoque')).toEqual([]);
  });

  it('áreas previstas aparecem como "em breve" (sem caminho) e só para quem tem a permissão relacionada', () => {
    const r = buscarTelas(sessao('proprietaria'), 'planner');
    expect(r).toHaveLength(1);
    expect(r[0]?.caminho).toBeNull();
    expect(titulos('marketing', 'vendas')).toEqual([]);
    expect(titulos('marketing', 'conteudo')).toEqual(['Conteúdo']);
  });

  it('NÃO pesquisa dados da empresa: pedido, cliente, nome de receita ou valor não geram resultado', () => {
    for (const q of ['maria', 'brigadeiro', '1234', 'cpf', 'joao@exemplo.com'])
      expect(titulos('proprietaria', q), q).toEqual([]);
  });

  it('consulta vazia não devolve nada; no máximo 8 resultados', () => {
    expect(buscarTelas(sessao('proprietaria'), '   ')).toEqual([]);
    expect(alvosDaSessao(sessao('proprietaria')).length).toBeGreaterThan(8);
    expect(buscarTelas(sessao('proprietaria'), 'a').length).toBeLessThanOrEqual(8);
  });
});

describe('saudação e data (fuso da empresa)', () => {
  it('Bom dia / Boa tarde / Boa noite pelo horário de São Paulo, não do aparelho', () => {
    const f = 'America/Sao_Paulo';
    expect(saudacaoDoDia(new Date('2026-12-02T10:00:00Z'), f)).toBe('Bom dia!'); // 07h
    expect(saudacaoDoDia(new Date('2026-12-02T10:00:00Z'), f, 'Maduh')).toBe('Bom dia, Maduh!');
    expect(saudacaoDoDia(new Date('2026-12-02T22:00:00Z'), f, 'Maduh')).toBe('Boa noite, Maduh!');
    expect(saudacaoDoDia(new Date('2026-12-02T15:00:00Z'), f)).toBe('Boa tarde!'); // 12h
    expect(saudacaoDoDia(new Date('2026-12-02T20:59:00Z'), f)).toBe('Boa tarde!'); // 17h59
    expect(saudacaoDoDia(new Date('2026-12-02T21:00:00Z'), f)).toBe('Boa noite!'); // 18h
    expect(saudacaoDoDia(new Date('2026-12-02T07:59:00Z'), f)).toBe('Boa noite!'); // 04h59
  });

  it('fuso desconhecido cai no fuso padrão (nunca quebra)', () => {
    expect(saudacaoDoDia(new Date('2026-12-02T15:00:00Z'), 'Lugar/Nenhum')).toBe('Boa tarde!');
  });

  it('data por extenso em português', () => {
    expect(dataPorExtenso(new Date('2026-12-02T15:00:00Z'), 'America/Sao_Paulo')).toBe(
      'quarta-feira, 2 de dezembro de 2026',
    );
  });
});
