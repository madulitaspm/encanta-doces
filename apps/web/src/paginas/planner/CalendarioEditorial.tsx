import { useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import ptBr from '@fullcalendar/core/locales/pt-br';
import type { EventClickArg } from '@fullcalendar/core';
import { useConsulta } from '../../api/useConsulta';
import {
  validarConteudos,
  validarMateriais,
  validarPublicacoesSociais,
} from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { ZonaDeArquivos } from '../../componentes/ZonaDeArquivos';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { QuadroDePublicacoes } from './QuadroDePublicacoes';
import { montarEventos, ROTULO_ESTADO_SOCIAL, type EventoEditorial } from './calendarioEventos';

/**
 * Calendário editorial integrado ao Planner (mensal, semanal e diário; FullCalendar, versão gratuita).
 * Só leitura: agendar, cancelar e resolver são propostas na Central (Informar). Integrações externas
 * seguem DESATIVADAS: a fila só publica no modo simulado.
 */
export function CalendarioEditorial() {
  const { sessao } = useSessaoAtiva();
  const conteudos = useConsulta('/api/conteudos', validarConteudos);
  const publicacoes = useConsulta('/api/social/publicacoes', validarPublicacoesSociais);
  return (
    <Secao titulo="Calendário editorial e publicações">
      <Carga
        estado={conteudos.estado}
        recarregar={conteudos.recarregar}
        rotulo="Carregando calendário"
      >
        {(itens) => (
          <Carga
            estado={publicacoes.estado}
            recarregar={publicacoes.recarregar}
            rotulo="Carregando publicações agendadas"
          >
            {(fila) => (
              <>
                <Grade
                  eventos={montarEventos(itens, fila.publicacoes, sessao.fuso)}
                  modo={fila.modo}
                />
                <QuadroDePublicacoes publicacoes={fila.publicacoes} />
              </>
            )}
          </Carga>
        )}
      </Carga>
    </Secao>
  );
}

function Grade({ eventos, modo }: { eventos: EventoEditorial[]; modo: string }) {
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const selecionado = useMemo(
    () => eventos.find((e) => e.id === escolhido) ?? null,
    [eventos, escolhido],
  );
  const aoClicar = (arg: EventClickArg) => setEscolhido(arg.event.id);
  return (
    <>
      <p className="nota">
        {modo === 'simulado'
          ? 'Modo simulado: a fila de publicação roda só dentro do sistema; nada vai para redes reais.'
          : 'Publicação automática desativada: você publica à mão. Agendar só prepara a versão aprovada.'}{' '}
        Para agendar, cancelar ou resolver, use{' '}
        <Link para="/informar?form=social_agendar">Informar</Link>.
      </p>
      <div className="calendario-editorial" role="region" aria-label="Calendário editorial">
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin]}
          locales={[ptBr]}
          locale="pt-br"
          initialView="dayGridMonth"
          buttonIcons={false}
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay',
          }}
          events={eventos}
          eventClick={aoClicar}
          height="auto"
          nowIndicator
        />
      </div>
      {selecionado ? (
        <div role="status" className="detalhe-evento">
          <h3>{selecionado.title}</h3>
          {selecionado.extendedProps.legenda ? <p>{selecionado.extendedProps.legenda}</p> : null}
          {selecionado.extendedProps.observacao ? (
            <p>{selecionado.extendedProps.observacao}</p>
          ) : null}
          {selecionado.extendedProps.estado === 'agendada' ? (
            <Link para="/informar?form=social_cancelar">Cancelar publicação</Link>
          ) : null}
          {['incerta', 'requer_intervencao'].includes(selecionado.extendedProps.estado) ? (
            <Link para="/informar?form=social_resolver">Resolver resultado incerto</Link>
          ) : null}
        </div>
      ) : null}
      <h3>Lista do calendário</h3>
      {eventos.length === 0 ? (
        <p>Nenhum conteúdo planejado nem publicação agendada.</p>
      ) : (
        <ul className="lista-simples" aria-label="Eventos do calendário">
          {eventos.map((e) => (
            <li key={e.id}>{e.title}</li>
          ))}
        </ul>
      )}
      <p className="nota">Legenda dos estados: {Object.values(ROTULO_ESTADO_SOCIAL).join(', ')}.</p>
      <MidiasDaPublicacao />
    </>
  );
}

/** Seleção de imagens e vídeos para uma publicação: confere com os ativos aprovados (hash); nada é enviado. */
function MidiasDaPublicacao() {
  const { estado } = useConsulta('/api/materiais?natureza=aprovado', validarMateriais);
  return (
    <>
      <h3>Mídias da publicação</h3>
      <p className="nota">
        A publicação só aceita um ativo aprovado da biblioteca. Escolha os arquivos para ver se cada
        um já é um ativo aprovado; o arquivo não sai do seu aparelho.
      </p>
      <ZonaDeArquivos
        rotulo="Escolher mídias da publicação"
        biblioteca={estado.tipo === 'ok' ? estado.dados : []}
      />
    </>
  );
}
