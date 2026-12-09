import { useState } from 'react';
import { ErroApi } from '../api/erros';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { useSessaoAtiva } from '../sessao/SessaoProvider';

const validar = (b: unknown): { ok: boolean } => ({
  ok: !!b && typeof b === 'object' && (b as Record<string, unknown>)['ok'] === true,
});

/** Troca da senha da PRÓPRIA pessoa: exige a senha atual; as outras sessões são encerradas pelo servidor. */
export function TrocarSenha() {
  const { cliente } = useSessaoAtiva();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repete, setRepete] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  async function trocar(e: React.FormEvent) {
    e.preventDefault();
    if (nova !== repete)
      return setAviso({ tipo: 'erro', texto: 'As duas senhas novas não são iguais.' });
    setOcupado(true);
    setAviso(null);
    try {
      await cliente.enviar(
        '/api/acesso/senha/trocar',
        { senhaAtual: atual, senhaNova: nova },
        validar,
      );
      setAtual('');
      setNova('');
      setRepete('');
      setAviso({ tipo: 'ok', texto: 'Senha alterada. As outras sessões foram encerradas.' });
    } catch (err) {
      const c = err instanceof ErroApi ? err.codigo : '';
      setAviso({
        tipo: 'erro',
        texto:
          c === 'SENHA_ATUAL_INCORRETA'
            ? 'A senha atual não confere.'
            : c === 'SENHA_CURTA'
              ? 'A senha nova precisa ter pelo menos 12 caracteres.'
              : c === 'SENHA_FRACA'
                ? 'Essa senha é fácil de adivinhar. Use uma frase longa.'
                : 'Não foi possível alterar a senha agora.',
      });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <details className="trocar-senha">
      <summary>Alterar minha senha</summary>
      <form onSubmit={trocar}>
        <Campo
          rotulo="Senha atual"
          type="password"
          autoComplete="current-password"
          value={atual}
          onChange={(e) => setAtual(e.target.value)}
        />
        <Campo
          rotulo="Nova senha"
          ajuda="Pelo menos 12 caracteres."
          type="password"
          autoComplete="new-password"
          value={nova}
          onChange={(e) => setNova(e.target.value)}
        />
        <Campo
          rotulo="Repita a nova senha"
          type="password"
          autoComplete="new-password"
          value={repete}
          onChange={(e) => setRepete(e.target.value)}
        />
        <Botao
          type="submit"
          disabled={ocupado || atual.length < 1 || nova.length < 12}
          aria-busy={ocupado}
        >
          {ocupado ? 'Alterando…' : 'Alterar senha'}
        </Botao>
        {aviso ? <p role={aviso.tipo === 'erro' ? 'alert' : 'status'}>{aviso.texto}</p> : null}
      </form>
    </details>
  );
}
