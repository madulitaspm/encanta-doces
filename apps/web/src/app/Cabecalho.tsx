import type { ReactNode } from 'react';
import { SeletorPerfilDev } from '../dev/SeletorPerfilDev';
import { useControleSessao, useSessaoAtiva } from '../sessao/SessaoProvider';
import { BuscaMenu } from './BuscaMenu';
import { MenuConta } from './MenuConta';
import { Notificacoes } from './Notificacoes';
import { useAgora } from './relogio';
import { Icone } from '../componentes/Icone';
import { pode } from '../sessao/permissoes';
import { Link } from './roteador';
import { dataPorExtenso } from './saudacao';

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
export function Cabecalho({ marca, conselho = false }: { marca?: ReactNode; conselho?: boolean }) {
  const { sessao } = useSessaoAtiva();
  const { desenvolvimento } = useControleSessao();
  const agora = useAgora()();
  return (
    <header className="topo">
      {marca}
      {conselho ? (
        <p className="topo-titulo-conselho" aria-hidden="true">
          <span>✦</span> Conselho dos Sete Guardiões <span>✦</span>
        </p>
      ) : null}
      <p className="topo-data">
        <Icone nome="calendario" />
        <span>{dataPorExtenso(agora, sessao.fuso)}</span>
        <span className="so-leitor"> · Perfil: {ROTULO_PERFIL[sessao.perfil]}</span>
      </p>
      <BuscaMenu />
      <div className="topo-acoes">
        {pode(sessao, 'entradas:criar') ? (
          <Link para="/informar" className="botao botao-primario topo-informar">
            <span aria-hidden="true">+ </span>Informar
          </Link>
        ) : null}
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
