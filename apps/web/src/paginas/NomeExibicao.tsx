import { useState, type FormEvent } from 'react';
import { ErroApi } from '../api/erros';
import { Botao } from '../componentes/Botao';
import { useControleSessao, useSessaoAtiva } from '../sessao/SessaoProvider';

const LIMITE = 40;

function validarNome(bruto: unknown): string | null {
  const v = (bruto as { nomeExibicao?: unknown } | null)?.nomeExibicao;
  return typeof v === 'string' && v !== '' ? v : null;
}

/** "Como você gostaria de ser chamada?": cada pessoa edita só o próprio nome; fica salvo no servidor. */
export function NomeExibicao() {
  const { sessao, cliente } = useSessaoAtiva();
  const { atualizarNome } = useControleSessao();
  const [texto, setTexto] = useState(sessao.nomeExibicao ?? '');
  const [estado, setEstado] = useState<'parado' | 'salvando' | 'salvo' | 'invalido' | 'erro'>(
    'parado',
  );

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setEstado('salvando');
    try {
      const nome = await cliente.enviar('/api/sessao/nome', { nome: texto }, validarNome);
      atualizarNome(nome);
      setTexto(nome ?? '');
      setEstado('salvo');
    } catch (erro) {
      setEstado(erro instanceof ErroApi && erro.status === 422 ? 'invalido' : 'erro');
    }
  }

  return (
    <section aria-labelledby="titulo-nome-exibicao" className="bloco-nome">
      <h2 id="titulo-nome-exibicao">Como você gostaria de ser chamada?</h2>
      <form onSubmit={(e) => void salvar(e)}>
        <div className="campo">
          <label htmlFor="nome-exibicao">Seu nome na saudação</label>
          <input
            id="nome-exibicao"
            type="text"
            maxLength={LIMITE}
            autoComplete="nickname"
            value={texto}
            disabled={estado === 'salvando'}
            onChange={(e) => {
              setTexto(e.target.value);
              setEstado('parado');
            }}
          />
          <p className="campo-ajuda">
            Aparece em “Bom dia, {texto.trim() || 'seu nome'}!”. Vazio, mostramos só a saudação.
            Isso não muda seu e-mail, perfil nem permissões.
          </p>
        </div>
        {estado === 'invalido' ? (
          <p className="campo-erro" role="alert">
            Use só letras, espaços, apóstrofo, hífen ou ponto (até {LIMITE} caracteres).
          </p>
        ) : null}
        {estado === 'erro' ? (
          <p className="campo-erro" role="alert">
            Não foi possível salvar agora. Tente de novo em instantes.
          </p>
        ) : null}
        {estado === 'salvo' ? <p role="status">Nome salvo.</p> : null}
        <Botao type="submit" disabled={estado === 'salvando'}>
          {estado === 'salvando' ? 'Salvando…' : 'Salvar nome'}
        </Botao>
      </form>
    </section>
  );
}
