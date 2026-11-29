import { PortaoSessao, SessaoProvider } from '../sessao/SessaoProvider';
import { Casca } from './Casca';
import { Paginas } from './Paginas';
import { PendenciasProvider } from './Pendencias';
import { RelogioContexto } from './relogio';
import { TelaErroSessao, TelaIdentificando, TelaSemSessao } from './Telas';

export interface PropsApp {
  fetchImpl?: typeof fetch;
  agora?: () => Date;
  desenvolvimento?: boolean;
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
          <PendenciasProvider>
            <Casca>
              <Paginas />
            </Casca>
          </PendenciasProvider>
        </PortaoSessao>
      </SessaoProvider>
    </RelogioContexto.Provider>
  );
}
