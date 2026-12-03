import { useState } from 'react';
import { Botao } from '../../componentes/Botao';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Tabela } from '../../componentes/Tabela';
import { formatarData } from '../minha-empresa/periodo';
import { useConsulta } from '../../api/useConsulta';
import { validarCardapio } from '../../api/validadoresCompras';
import {
  validarConteudos,
  validarHistorico,
  type ConteudoItem,
} from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';

export const STATUS: Readonly<Record<string, string>> = {
  ideia: 'Ideia',
  planejado: 'Planejado',
  em_producao: 'Em produção',
  aguardando_aprovacao: 'Aguardando aprovação',
  aprovado: 'Aprovado',
  publicado_manualmente: 'Publicado (registrado à mão)',
  cancelado: 'Cancelado',
};

function Historico({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/conteudos/${id}/historico`, validarHistorico);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando histórico">
      {(versoes) => (
        <ul className="lista-simples" aria-label="Histórico de versões">
          {versoes.map((v) => (
            <li key={v.versao}>
              Versão {v.versao}: {String(v.dados.titulo ?? '')} —{' '}
              {STATUS[String(v.dados.status ?? '')] ?? String(v.dados.status ?? '')}
            </li>
          ))}
        </ul>
      )}
    </Carga>
  );
}

function Calendario({ itens }: { itens: ConteudoItem[] }) {
  const [aberto, setAberto] = useState<string | null>(null);
  if (itens.length === 0)
    return (
      <EstadoVazio>
        Nada planejado ainda. Registre pelo <Link para="/informar">Informar</Link> ou peça ideias ao
        Criativo.
      </EstadoVazio>
    );
  return (
    <>
      <Tabela
        legenda="Calendário editorial e campanhas"
        chave={(c) => c.id}
        linhas={itens}
        colunas={[
          { id: 'data', titulo: 'Data prevista', celula: (c) => formatarData(c.dataPrevista) },
          {
            id: 'tipo',
            titulo: 'Tipo',
            celula: (c) => (c.categoria === 'campanha' ? 'Campanha' : 'Publicação'),
          },
          { id: 'titulo', titulo: 'Título', celula: (c) => c.titulo },
          {
            id: 'canal',
            titulo: 'Plataforma / formato',
            celula: (c) => `${c.plataforma} · ${c.formato}`,
          },
          { id: 'objetivo', titulo: 'Objetivo', celula: (c) => c.objetivo ?? 'Sem informação' },
          {
            id: 'status',
            titulo: 'Situação',
            celula: (c) => (
              <Etiqueta tom={c.status === 'cancelado' ? 'neutro' : 'atencao'}>
                {STATUS[c.status] ?? c.status}
              </Etiqueta>
            ),
          },
          {
            id: 'hist',
            titulo: 'Histórico',
            celula: (c) => (
              <Botao variante="secundario" onClick={() => setAberto(aberto === c.id ? null : c.id)}>
                {aberto === c.id ? 'Fechar' : `Ver (v${c.versao})`}
              </Botao>
            ),
          },
        ]}
      />
      {aberto ? <Historico id={aberto} /> : null}
    </>
  );
}

function Agenda() {
  const { estado, recarregar } = useConsulta('/api/conteudos', validarConteudos);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando calendário">
      {(itens) => <Calendario itens={itens} />}
    </Carga>
  );
}

function Cardapio() {
  const { estado, recarregar } = useConsulta('/api/memoria/produtos', validarCardapio);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando cardápio">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>
            Nenhum produto cadastrado ainda. Cadastre pelo <Link para="/informar">Informar</Link>.
          </EstadoVazio>
        ) : (
          <ul className="lista-simples" aria-label="Produtos do cardápio">
            {lista.map((p) => (
              <li key={p.id}>{p.nome}</li>
            ))}
          </ul>
        )
      }
    </Carga>
  );
}

/**
 * Conteúdo: ponto de partida para divulgação. Mostra os produtos que existem de fato; ideias,
 * legendas e campanhas são propostas do Criativo e só valem depois da decisão da proprietária.
 * O calendário editorial é um REGISTRO: nada é publicado em redes (publicação é manual).
 */
export function Conteudo() {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>Conteúdo</h1>
      <AtalhosDeRegistro rotulo="Registrar conteúdo" ids={['conteudo']} />
      <p className="nota">
        Produtos para divulgar. Para ideias de posts, legendas e campanhas
        {pode(sessao, 'entradas:ler') ? (
          <>
            , converse com o <Link para="/conselho/conteudo">Criativo</Link>
          </>
        ) : null}
        : são sempre rascunhos e nada é publicado sem a sua aprovação. O sistema não publica em
        redes sociais: a situação "publicado" é registrada por você.
      </p>
      <Secao titulo="Calendário editorial e campanhas">
        <Agenda />
      </Secao>
      {pode(sessao, 'cardapio:ler') ? (
        <Secao titulo="Cardápio">
          <Cardapio />
        </Secao>
      ) : (
        <EstadoVazio>O cardápio não está disponível para o seu perfil.</EstadoVazio>
      )}
    </>
  );
}
