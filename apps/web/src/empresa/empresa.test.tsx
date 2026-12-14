import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../testes/apoio';

const entrar = async () =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), 'dev-proprietaria');

describe('cadastro em duas etapas: etapa 2 e boas-vindas', () => {
  it('proprietária com a etapa 2 pendente vê "Conhecendo sua empresa" no lugar do planner', async () => {
    irPara('/');
    const api = criarApiFalsa();
    api.definir('/api/sessao:extra', { perfilConcluido: false, empresaNome: 'Minha empresa' });
    renderizarApp(api);
    await entrar();
    expect(await screen.findByRole('heading', { name: 'Conhecendo sua empresa' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('exige nome fantasia e ramo; "Outro" pede a descrição; CNPJ é opcional ("Ainda não possuo CNPJ")', async () => {
    irPara('/');
    const api = criarApiFalsa();
    api.definir('/api/sessao:extra', { perfilConcluido: false });
    renderizarApp(api);
    await entrar();
    const enviar = await screen.findByRole('button', { name: 'Concluir cadastro' });
    expect((enviar as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(screen.getByLabelText('Nome fantasia da empresa'), 'Doce Encanto');
    expect((enviar as HTMLButtonElement).disabled).toBe(true); // falta o ramo
    await userEvent.click(screen.getByLabelText('Bolos de pote'));
    expect((enviar as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(screen.getByLabelText(/Outro/));
    expect((enviar as HTMLButtonElement).disabled).toBe(true); // "Outro" sem descrever
    await userEvent.type(screen.getByLabelText('Descreva sua atividade'), 'Doces veganos');
    expect((enviar as HTMLButtonElement).disabled).toBe(false);
    await userEvent.type(screen.getByLabelText('CNPJ (opcional)'), '11222333000181');
    expect((screen.getByLabelText('CNPJ (opcional)') as HTMLInputElement).value).toBe(
      '11.222.333/0001-81',
    );
    await userEvent.click(screen.getByLabelText('Ainda não possuo CNPJ'));
    expect((screen.getByLabelText('CNPJ (opcional)') as HTMLInputElement).disabled).toBe(true);
  });

  it('conclui: envia só o necessário, mostra a boas-vindas com o nome e começa vazio', async () => {
    irPara('/');
    const api = criarApiFalsa();
    api.definir('/api/sessao:extra', { perfilConcluido: false });
    api.definir('/api/empresa/perfil', { ok: true });
    renderizarApp(api);
    await entrar();
    await userEvent.type(await screen.findByLabelText('Nome fantasia da empresa'), 'Doce Encanto');
    await userEvent.click(screen.getByLabelText('Brownies e cookies'));
    await userEvent.click(screen.getByLabelText('Ainda não possuo CNPJ'));
    await userEvent.click(screen.getByRole('button', { name: 'Concluir cadastro' }));
    expect(await screen.findByText('O grimório da Doce Encanto está pronto.')).toBeTruthy();
    expect(screen.getByText(/sete Guardiões/)).toBeTruthy();
    expect(screen.getByText(/começa vazio/)).toBeTruthy();
    const c = api.chamadas.find((x) => x.caminho === '/api/empresa/perfil' && x.metodo === 'POST');
    expect(c).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Começar' })).toBeTruthy());
  });

  it('quem já tinha empresa (perfilConcluido nulo) nunca vê a etapa 2', async () => {
    irPara('/');
    renderizarApp(criarApiFalsa());
    await entrar();
    expect(screen.queryByRole('heading', { name: 'Conhecendo sua empresa' })).toBeNull();
    expect(await screen.findByText('Bom dia!')).toBeTruthy();
  });
});
