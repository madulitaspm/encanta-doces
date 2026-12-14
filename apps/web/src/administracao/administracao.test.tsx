import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';

const sessao = {
  usuario: 'maria@exemplo.com',
  perfil: 'proprietaria',
  empresa: 'emp-1',
  permissoes: ['sessao:ler'],
  fuso: 'America/Sao_Paulo',
  fundadora: true,
  tema: 'encanta',
};

function servidor() {
  const escritas: { caminho: string; corpo: unknown }[] = [];
  const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    const metodo = init?.method ?? 'GET';
    const ok = (corpo: unknown, status = 200) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    if (metodo === 'POST') {
      escritas.push({ caminho: u, corpo: JSON.parse(String(init?.body ?? 'null')) });
      if (u.endsWith('/codigo-redefinicao'))
        return ok({ codigo: 'ABCD-EFGH-2345', valido_por_minutos: 30 });
      return ok({ ok: true }, 201);
    }
    if (u.includes('/api/sessao')) return ok(sessao);
    if (u.endsWith('/api/administracao/resumo'))
      return ok({
        dia_utc: '2026-12-14',
        empresas: 3,
        usuarios_ativos: 5,
        usuarios_inativos: 1,
        chamados_por_status: { aberto: 2, em_analise: 1 },
        ia_hoje: { chamadas: 4, neurons_reservados: 900, neurons_estimados: 700 },
      });
    if (u.endsWith('/api/administracao/metricas'))
      return ok({
        gerado_em: 1,
        cadastros_30_dias: [{ dia: '2026-12-14', novos: 2 }],
        usuarios: [
          {
            id: 'u1',
            perfil: 'proprietaria',
            ativo: 1,
            autocadastro: 1,
            criado_em: 1,
            empresa: 'Doce Lar',
            ultimo_acesso_em: null,
            pedido_redefinicao_em: 1_800_000_000_000,
          },
        ],
        ia_14_dias: [{ dia: '2026-12-14', chamadas: 4, neurons_reservados: 900 }],
        guardioes_7_dias: {
          financeiro: { respondidas: 3, falhas: 1, indisponiveis: 0, neurons: 120 },
        },
        tabula_rodadas_7_dias: 2,
        chamados_30_dias: 5,
        funil_cadastro: { iniciados: 4, concluidos: 3, pendentes: 1, taxa_conclusao_pct: 75 },
        segmentos: [{ ramo: 'bolos_pote', n: 2 }],
        indisponivel: { backups: 'Rotina de backup ainda não executada.' },
      });
    if (u.endsWith('/api/administracao/empresas'))
      return ok({
        empresas: [
          {
            id: 'e1',
            nome: 'Doce Lar',
            tema: 'grimorium',
            usuarios_ativos: 1,
            chamados_abertos: 1,
            neurons_hoje: 300,
            cota_neurons_dia: null,
          },
        ],
      });
    if (u.endsWith('/api/administracao/chamados'))
      return ok({
        chamados: [
          {
            id: 'c1',
            tipo: 'bug',
            titulo: 'Erro no estoque',
            status: 'aberto',
            prioridade: 'alta',
            atualizado_em: 1,
            empresa: 'Doce Lar',
          },
        ],
      });
    if (u.endsWith('/api/administracao/chamados/c1'))
      return ok({
        id: 'c1',
        tipo: 'bug',
        titulo: 'Erro no estoque',
        status: 'aberto',
        prioridade: 'alta',
        atualizado_em: 1,
        empresa: 'Doce Lar',
        descricao: 'A lista não carrega',
        criado_em: 1,
        respostas: [],
      });
    return ok({});
  }) as typeof fetch;
  return { f, escritas };
}

describe('administração da Fundadora', () => {
  it('mostra o resumo real do servidor, a cota por empresa e responde chamados', async () => {
    const { f, escritas } = servidor();
    render(<App fetchImpl={f} desenvolvimento={false} />);
    await userEvent.click(await screen.findByRole('button', { name: /Abrir administração/ }));
    expect(await screen.findByText('900 neurons')).toBeInTheDocument();
    expect(screen.getByText(/valor reservado, não medido pela Cloudflare/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Empresas e IA' }));
    expect(await screen.findByText('Doce Lar')).toBeInTheDocument();
    const campo = screen.getByLabelText('Neurons por dia de Doce Lar');
    await userEvent.type(campo, '1200');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(escritas).toContainEqual({
        caminho: expect.stringContaining('/api/administracao/empresas/e1/cota'),
        corpo: { limite_neurons_dia: 1200 },
      }),
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Suporte' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Erro no estoque' }));
    expect(await screen.findByText('A lista não carrega')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Resposta'), 'Estamos vendo.');
    await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
    await waitFor(() =>
      expect(escritas).toContainEqual({
        caminho: expect.stringContaining('/api/administracao/chamados/c1/responder'),
        corpo: { texto: 'Estamos vendo.' },
      }),
    );
  });

  it('crescimento, pessoas e monitoramento usam dados reais e dizem o que é indisponível', async () => {
    const { f } = servidor();
    render(<App fetchImpl={f} desenvolvimento={false} />);
    await userEvent.click(await screen.findByRole('button', { name: /Abrir administração/ }));
    await userEvent.click(screen.getByRole('tab', { name: 'Crescimento e uso' }));
    expect(await screen.findByText('Protetor do Tesouro')).toBeInTheDocument();
    expect(screen.getByText('Reuniões da Tábula (7 dias)')).toBeInTheDocument();
    expect(screen.getByText('3 de 4')).toBeInTheDocument();
    expect(screen.getByText(/Taxa de conclusão 75%/)).toBeInTheDocument();
    expect(screen.getByText('Bolos de pote')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Pessoas' }));
    expect(await screen.findByText('Cadastro próprio')).toBeInTheDocument();
    expect(screen.getByText('Sem acesso')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Monitoramento' }));
    expect(await screen.findByText('Indisponível')).toBeInTheDocument();
    expect(screen.getByText(/Rotina de backup ainda não executada/)).toBeInTheDocument();
  });

  it('código de redefinição: só habilita depois de declarar como a identidade foi conferida e mostra o código uma vez', async () => {
    const { f, escritas } = servidor();
    render(<App fetchImpl={f} desenvolvimento={false} />);
    await userEvent.click(await screen.findByRole('button', { name: /Abrir administração/ }));
    await userEvent.click(screen.getByRole('tab', { name: 'Pessoas' }));
    const gerar = await screen.findByRole('button', { name: /Gerar código de redefinição/ });
    // A pessoa que pediu a redefinição aparece destacada para a Fundadora.
    expect(screen.getByText(/Pediu em/)).toBeInTheDocument();
    expect(gerar).toBeDisabled();
    await userEvent.selectOptions(
      screen.getByLabelText(/Como você confirmou quem é/),
      'contato_conhecido',
    );
    await userEvent.click(gerar);
    expect(await screen.findByText('ABCD-EFGH-2345')).toBeInTheDocument();
    expect(escritas).toContainEqual({
      caminho: expect.stringContaining('/api/administracao/usuarios/u1/codigo-redefinicao'),
      corpo: { verificacao: 'contato_conhecido' },
    });
  });
});
