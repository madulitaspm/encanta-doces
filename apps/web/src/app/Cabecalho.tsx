import type { ReactNode } from 'react';
import { SeletorPerfilDev } from '../dev/SeletorPerfilDev';
import { useControleSessao, useSessaoAtiva } from '../sessao/SessaoProvider';
import { BuscaMenu } from './BuscaMenu';
import { MenuConta } from './MenuConta';
import { Notificacoes } from './Notificacoes';
import { useAgora } from './relogio';
import { dataPorExtenso, saudacaoDoDia } from './saudacao';

const ROTULO_PERFIL = {
  proprietaria: 'Proprietária',
  producao: 'Produção',
  atendimento: 'Atendimento',
  marketing: 'Marketing',
} as const;

/**
 * Cabeçalho do painel: saudação, data, perfil, busca de telas, notificações e conta. A saudação
 * não usa nome (a sessão não traz nome de exibição) e nada aqui é gravado no servidor.
 */
export function Cabecalho({ marca }: { marca?: ReactNode }) {
  const { sessao } = useSessaoAtiva();
  const { desenvolvimento } = useControleSessao();
  const agora = useAgora()();
  return (
    <header className="topo">
      {marca}
      <div className="topo-saudacao">
        <p className="saudacao">{saudacaoDoDia(agora, sessao.fuso)}</p>
        <p className="topo-data">
          <span>{dataPorExtenso(agora, sessao.fuso)}</span>
          <span aria-hidden="true"> · </span>
          <span>Perfil: {ROTULO_PERFIL[sessao.perfil]}</span>
        </p>
      </div>
      <BuscaMenu />
      <div className="topo-acoes">
        <Notificacoes />
        <MenuConta />
        {import.meta.env.DEV && desenvolvimento ? <SeletorPerfilDev /> : null}
      </div>
      {import.meta.env.DEV && desenvolvimento ? (
        <p className="faixa-dev" role="note">
          Ambiente de desenvolvimento · dados fictícios · identidade DEV, não é autenticação
        </p>
      ) : null}
    </header>
  );
}
