import { useState } from 'react';
import { gravarMovimento, lerMovimento, type Movimento } from '../preferencias';

/** Única preferência da 03A: movimento reduzido. Só guarda a escolha visual, nunca dados. */
export function Preferencias() {
  const [movimento, setMovimento] = useState<Movimento>(lerMovimento);
  const alterar = (valor: Movimento) => {
    setMovimento(valor);
    gravarMovimento(valor);
    document.documentElement.dataset.movimento = valor;
  };
  return (
    <>
      <h1>Preferências</h1>
      <div className="campo campo-caixa">
        <input
          id="mov-reduzido"
          type="checkbox"
          checked={movimento === 'reduzido'}
          onChange={(e) => alterar(e.target.checked ? 'reduzido' : 'sistema')}
        />
        <label htmlFor="mov-reduzido">Reduzir movimento e animações</label>
      </div>
      <p className="nota">
        Sem esta opção, o aplicativo segue a configuração de movimento do seu aparelho.
      </p>
    </>
  );
}
