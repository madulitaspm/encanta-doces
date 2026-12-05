/**
 * Revisão individual dos sete Guardiões: o documento `docs/REVISAO_GUARDIOES.md` é GERADO a partir
 * do código (configuração, personas e catálogo de ferramentas por perfil), nunca escrito à mão.
 * Este teste falha se o documento ficar desatualizado. Para regenerar: GERAR_DOCS=1 e rodar o teste.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUARDIOES, IDS_GUARDIOES } from '@encanta/guardians';
import type { Perfil } from '../src/auth/rbac';
import { ferramentasDisponiveis, guardioesConsultaveis } from '../src/agentes/ferramentas';
import { personaDe } from '../src/agentes/persona';

const PERFIS: Perfil[] = ['proprietaria', 'producao', 'atendimento', 'marketing'];
const ARQUIVO = resolve(__dirname, '../../../docs/REVISAO_GUARDIOES.md');

function gerar(): string {
  const l: string[] = [
    '# Revisão dos sete Guardiões',
    '',
    'GERADO automaticamente pelo teste `apps/api/test/revisao-guardioes.test.ts` a partir de `packages/guardians`, `apps/api/src/agentes/persona.ts` e do catálogo de ferramentas. Não edite à mão (regenerar: `GERAR_DOCS=1`).',
    '',
    '## Regras comuns a todos',
    '',
    '- **Memória individual:** notas FTS5 isoladas por empresa, pessoa e Guardião. A pessoa pode consultar, corrigir ou excluir em `/memoria`. Correção e exclusão atualizam o índice e retiram o contexto anterior da recuperação. Resumos entre salas continuam privados e sem envio automático ao provedor remoto.',
    '- **Informação ausente:** consultar as ferramentas, indicar o que falta e separar estimativas de fatos verificados. Lucro líquido gerencial segue competência, com dados e parâmetros pendentes.',
    '- **Interação:** `consultar_guardiao` usa a mesma pessoa, permite só leitura e cálculo no subturno e aceita até duas consultas por turno. O histórico privado registra solicitante, destino, parecer e fontes. Propostas seguem para a Central.',
    '- **Tábula dos Sete:** a pessoa pode escolher uma especialidade, pedir sugestões ou convocar os sete. A fila grava cada etapa e retoma a partir do parecer faltante. O Sábio pode sintetizar os pareceres em modo de leitura. Uma pauta vinda de fechamento preenche apenas a pergunta.',
    '- **Evolução local e pendências:** [Matriz de capacidades](MATRIZ_CAPACIDADES_GUARDIOES.md) e [Evolução dos sete Guardiões](EVOLUCAO_SETE_GUARDIOES.md).',
    '',
  ];
  for (const id of IDS_GUARDIOES) {
    const g = GUARDIOES[id];
    const p = personaDe(id);
    l.push(`## ${g.codigo} · ${g.titulo} — ${g.area}`, '');
    l.push(`- **Identidade e tom:** ${p.tom}`);
    l.push(
      `- **Responsabilidades:** ${g.regras.length} regras literais do Documento Mestre (p.${g.pagina}).`,
    );
    if (g.responsabilidadesAdicionais.length)
      l.push(
        `- **Reforços aprovados:** ${g.responsabilidadesAdicionais.map((r) => `${r.regra} (${r.fonte})`).join('; ')}.`,
      );
    l.push(`- **Pode consultar (escopos de leitura):** ${g.leitura.join(', ')}.`);
    l.push(`- **Pode propor (nunca executar):** ${g.acoesPropostas.join(', ') || '—'}.`);
    l.push(`- **Ferramentas do núcleo (regras do guardião):** ${g.ferramentas.join(', ')}.`);
    l.push(`- **Proibições:** ${g.proibicoes.map((x) => `${x.regra} (${x.fonte})`).join('; ')}.`);
    l.push('- **Ferramentas do agente por perfil (guardião ∩ perfil):**');
    for (const perfil of PERFIS) {
      const n = ferramentasDisponiveis(id, perfil).map((f) => f.nome);
      l.push(`  - ${perfil}: ${n.length ? n.join(', ') : 'nenhuma (sem acesso à sala)'}`);
    }
    const alvos = guardioesConsultaveis('proprietaria', id);
    l.push(`- **Interação (proprietária):** pode consultar ${alvos.join(', ')}.`);
    l.push(`- **Eventos que acompanha:** ${g.eventosAssinados.join(', ') || '—'}.`, '');
  }
  return `${l.join('\n')}\n`;
}

describe('revisão dos sete Guardiões', () => {
  it('o documento gerado está em dia com o código', () => {
    const novo = gerar();
    if (process.env.GERAR_DOCS === '1') writeFileSync(ARQUIVO, novo);
    expect(readFileSync(ARQUIVO, 'utf8')).toBe(novo);
  });

  it('nenhum guardião de perfil sem acesso recebe ferramenta; consultas respeitam o perfil', () => {
    for (const id of IDS_GUARDIOES) {
      expect(ferramentasDisponiveis(id, 'atendimento')).toEqual([]);
      expect(ferramentasDisponiveis(id, 'marketing')).toEqual([]);
      expect(guardioesConsultaveis('atendimento', id)).toEqual([]);
    }
  });
});
