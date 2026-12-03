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
    '- **Memória individual:** notas curtas (`lembrar`) ficam POR PESSOA e POR GUARDIÃO (`agente_memorias`); sem duplicar a mesma nota. Na conversa seguinte voltam até 4 notas parecidas com a pergunta + as 2 mais recentes, e um resumo das 2 últimas conversas da MESMA pessoa com o MESMO guardião (marcado como possivelmente desatualizado; números são reconsultados). Nada atravessa pessoas nem guardiões. A pessoa vê e apaga as suas notas em `/memoria`.',
    '- **Informação ausente:** consultar primeiro as ferramentas; dizer o que o sistema mostra e o que falta (nunca zero); pedir o que falta de uma vez; "indisponível" não é zero; lucro líquido do período e Q7 não são calculados.',
    '- **Interação:** só por `consultar_guardiao` (opinião curta, sem encadeamento, no máximo uma ou duas por conversa), executada COMO A MESMA PESSOA: o guardião consultado só vê o que o perfil dela permite, e só se consultam salas a que o perfil tem acesso. Ninguém grava nada direto: propostas vão à Central.',
    '- **Tábula dos Sete:** cada guardião fala na sua sala, com as mesmas permissões, memória e limites; o texto é copiado pelo servidor; a síntese é do Planner. A pauta pode vir de um fechamento (`/tabula?tipo=…&periodo=…`), preenchendo só a pergunta.',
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
