import { DetalheTecnico } from '../../../componentes/DetalheTecnico';
import { useId, useState } from 'react';
import { useConsulta } from '../../../api/useConsulta';
import { validarSalas } from '../../../api/validadores03e';
import { Link } from '../../../app/roteador';
import { useCompacto } from '../../../app/useCompacto';
import { Icone } from '../../../componentes/Icone';
import { EstadoCarregando, EstadoErro } from '../../../componentes/estados';
import { GUARDIOES_DO_PAINEL } from './guardioes';

/**
 * Conselho dos Guardiões (resumo). Os sete nomes são sempre os mesmos; o acesso à conversa
 * individual segue as salas que o servidor libera para o perfil (`/api/conselho/salas`).
 * "Acessar a Tábula" abre a mesa coletiva (/tabula).
 */
export function ConselhoCartao() {
  const compacto = useCompacto();
  const [aberto, setAberto] = useState(() => !compacto);
  const idLista = useId();
  const salas = useConsulta('/api/conselho/salas', validarSalas);
  const liberadas =
    salas.estado.tipo === 'ok' ? new Set(salas.estado.dados.map((s) => s.id)) : null;

  return (
    <section className="painel-conselho" aria-labelledby="titulo-conselho-painel">
      <header className="painel-conselho-topo">
        <h2 id="titulo-conselho-painel">
          Conselho dos Guardiões<span aria-hidden="true"> ♡</span>
        </h2>
        <button
          type="button"
          className="painel-conselho-seta"
          aria-expanded={aberto}
          aria-controls={idLista}
          onClick={() => setAberto((a) => !a)}
        >
          <Icone nome="seta" />
          <span className="so-leitor">
            {aberto ? 'Recolher a lista dos Guardiões' : 'Expandir a lista dos Guardiões'}
          </span>
        </button>
      </header>
      {salas.estado.tipo === 'erro' ? (
        <EstadoErro erro={salas.estado.erro} aoTentarDeNovo={salas.recarregar} />
      ) : liberadas === null ? (
        <EstadoCarregando rotulo="Carregando o Conselho" />
      ) : null}
      <ul id={idLista} className="guardioes" hidden={!aberto} aria-label="Os sete Guardiões">
        {GUARDIOES_DO_PAINEL.map((g) => {
          const liberado = liberadas?.has(g.sala) === true;
          return (
            <li key={g.sala} style={{ ['--cor-guardiao' as string]: `var(--g-${g.sala})` }}>
              <span className="guardiao-medalhao" aria-hidden="true">
                <Icone nome={g.icone} tamanho={20} />
              </span>
              <span className="guardiao-texto">
                <strong>{g.nome}</strong>
                <span className="nota">{g.funcao}</span>
              </span>
              {liberado ? (
                <Link className="guardiao-acesso" para={`/conselho/${g.sala}`}>
                  Conversar<span className="so-leitor"> com {g.nome}</span>
                </Link>
              ) : liberadas === null ? null : (
                <span className="nota">sem acesso neste perfil</span>
              )}
            </li>
          );
        })}
      </ul>
      <Link className="botao botao-primario tabula" para="/tabula">
        Acessar a Tábula<span aria-hidden="true"> ♡</span>
      </Link>
      <DetalheTecnico>Fonte: salas do Conselho (/api/conselho/salas)</DetalheTecnico>
    </section>
  );
}
