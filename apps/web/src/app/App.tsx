import { useEffect, useState } from 'react';
import { Administracao } from '../administracao/Administracao';
import { SeletorAmbientes, type Ambiente } from '../ambientes/SeletorAmbientes';
import { PortaoSessao, SessaoProvider, useSessaoAtiva } from '../sessao/SessaoProvider';
import { Casca } from './Casca';
import { Paginas } from './Paginas';
import { PendenciasProvider } from './Pendencias';
import { RelogioContexto } from './relogio';
import { TelaErroSessao, TelaIdentificando, TelaSemSessao } from './Telas';
import { CadastroEmpresa } from '../empresa/CadastroEmpresa';
import { TelaAssinaturaInativa } from '../acesso/AssinaturaInativa';

export interface PropsApp {
  fetchImpl?: typeof fetch;
  agora?: () => Date;
  desenvolvimento?: boolean;
}

/** Só a Fundadora escolhe o ambiente; as demais pessoas entram direto no planner da própria empresa. */
function Portal() {
  const { sessao } = useSessaoAtiva();
  const [ambiente, setAmbiente] = useState<Ambiente | null>(null);
  // O portal (escolha do ambiente) e a administração são sempre Grimorium; o planner usa o tema da empresa.
  const noPortal = sessao.fundadora === true && ambiente === null;
  const tema =
    noPortal || ambiente === 'administracao' ? 'grimorium' : (sessao.tema ?? 'grimorium');
  useEffect(() => {
    document.documentElement.dataset['tema'] = tema;
  }, [tema]);
  // Assinatura inativa na Hotmart (reembolso, contestação, atraso além da carência): só explica; nada é apagado.
  if (sessao.assinatura === 'bloqueado' && sessao.fundadora !== true)
    return <TelaAssinaturaInativa />;
  // Etapa 2 do cadastro: só a proprietária de uma empresa nova que ainda não a concluiu.
  if (sessao.perfil === 'proprietaria' && sessao.perfilConcluido === false)
    return <CadastroEmpresa />;
  if (sessao.fundadora === true && ambiente === null)
    return <SeletorAmbientes aoEscolher={setAmbiente} />;
  if (ambiente === 'administracao') return <Administracao aoVoltar={() => setAmbiente(null)} />;
  return (
    <PendenciasProvider>
      <Casca>
        <Paginas />
      </Casca>
    </PendenciasProvider>
  );
}

export function App({ fetchImpl, agora, desenvolvimento }: PropsApp) {
  return (
    <RelogioContexto.Provider value={agora ?? (() => new Date())}>
      <SessaoProvider
        {...(fetchImpl ? { fetchImpl } : {})}
        {...(desenvolvimento !== undefined ? { desenvolvimento } : {})}
      >
        <PortaoSessao
          identificando={<TelaIdentificando />}
          semSessao={<TelaSemSessao />}
          erro={(e, tentar) => <TelaErroSessao erro={e} aoTentar={tentar} />}
        >
          <Portal />
        </PortaoSessao>
      </SessaoProvider>
    </RelogioContexto.Provider>
  );
}
