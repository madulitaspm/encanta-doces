import { useState } from 'react';
import { Link } from '../app/roteador';
import { gravarMovimento, lerMovimento, type Movimento } from '../preferencias';
import { pode } from '../sessao/permissoes';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { ConfiguracaoEmpresa } from './configuracao/ConfiguracaoEmpresa';
import { AtalhosDeRegistro } from './comum/AtalhosDeRegistro';
import { TrocarSenha } from '../acesso/TrocarSenha';
import { PerfilEmpresarial } from '../empresa/PerfilEmpresarial';

/**
 * Configurações: preferência visual (só guarda a escolha, nunca dados) e atalhos para as áreas de
 * configuração. As áreas da empresa só aparecem para quem tem a permissão; o servidor confere.
 */
export function Preferencias() {
  const { sessao } = useSessaoAtiva();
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
      <h2>Minha senha</h2>
      <TrocarSenha />
      <h2>Seus dados</h2>
      <ul className="lista-simples">
        <li>
          <Link className="link-alvo" para="/memoria">
            Memória dos Guardiões (notas que você pediu para guardar)
          </Link>
        </li>
      </ul>
      {pode(sessao, 'configuracoes:alterar') ? (
        <>
          <h2>Configurações da empresa</h2>
          <p className="nota">
            Fuso horário da empresa: {sessao.fuso}. Mudanças de parâmetros passam pela Central de
            aprovações.
          </p>
          <AtalhosDeRegistro ids={['empresa_config']} rotulo="Alterar a configuração da empresa" />
          <PerfilEmpresarial />
          <ConfiguracaoEmpresa />
          <ul className="lista-simples">
            <li>
              <Link className="link-alvo" para="/usuarios">
                Usuários e acessos
              </Link>
            </li>
            <li>
              <Link className="link-alvo" para="/informar?form=parametros">
                Parâmetros de custo e lucro
              </Link>
            </li>
            <li>
              <Link className="link-alvo" para="/informar?form=conta_financeira">
                Contas da empresa (caixa, banco, carteira)
              </Link>
            </li>
            <li>
              <Link className="link-alvo" para="/metas">
                Metas e conquistas
              </Link>
            </li>
          </ul>
        </>
      ) : null}
    </>
  );
}
