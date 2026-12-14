import { useState, type FormEvent } from 'react';
import { ErroApi } from '../api/erros';
import { Botao } from '../componentes/Botao';
import { useControleSessao, useSessaoAtiva } from '../sessao/SessaoProvider';

const validar = (b: unknown) => b;

/** Designação única da Fundadora com o código secreto cadastrado na Cloudflare; só aparece enquanto está aberta. */
export function ReivindicarFundadora() {
  const { sessao, cliente } = useSessaoAtiva();
  const { tentarDeNovo } = useControleSessao();
  const [codigo, setCodigo] = useState('');
  const [estado, setEstado] = useState<'parado' | 'enviando' | 'invalido' | 'limite' | 'erro'>(
    'parado',
  );
  if (!sessao.fundadoraAberta || sessao.fundadora) return null;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEstado('enviando');
    try {
      await cliente.enviar('/api/fundadora/reivindicar', { codigo }, validar);
      tentarDeNovo();
    } catch (erro) {
      setEstado(
        erro instanceof ErroApi && erro.status === 403
          ? 'invalido'
          : erro instanceof ErroApi && erro.status === 429
            ? 'limite'
            : 'erro',
      );
    }
  }

  return (
    <section aria-labelledby="titulo-fundadora">
      <h2 id="titulo-fundadora">Designar a Fundadora</h2>
      <p className="nota">
        Use o código secreto configurado na Cloudflare. Só vale uma vez e só para esta conta.
      </p>
      <form onSubmit={(e) => void enviar(e)}>
        <div className="campo">
          <label htmlFor="codigo-fundadora">Código da Fundadora</label>
          <input
            id="codigo-fundadora"
            type="password"
            autoComplete="off"
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value);
              setEstado('parado');
            }}
          />
        </div>
        {estado === 'invalido' ? (
          <p className="campo-erro" role="alert">
            Código incorreto.
          </p>
        ) : null}
        {estado === 'limite' ? (
          <p className="campo-erro" role="alert">
            Muitas tentativas. Aguarde um pouco.
          </p>
        ) : null}
        {estado === 'erro' ? (
          <p className="campo-erro" role="alert">
            Não foi possível agora. Tente de novo.
          </p>
        ) : null}
        <Botao type="submit" disabled={estado === 'enviando' || codigo.length === 0}>
          {estado === 'enviando' ? 'Verificando…' : 'Designar'}
        </Botao>
      </form>
    </section>
  );
}
