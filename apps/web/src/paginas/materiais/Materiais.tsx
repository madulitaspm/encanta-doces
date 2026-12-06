import { useState } from 'react';
import { Botao } from '../../componentes/Botao';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Tabela } from '../../componentes/Tabela';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { useConsulta } from '../../api/useConsulta';
import {
  CATEGORIAS_MATERIAL,
  validarDetalheMaterial,
  validarMateriais,
  type MaterialItem,
} from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import { caminhoDePrevia, conferirIntegridade } from './integridade';
import { ZonaDeArquivos } from '../../componentes/ZonaDeArquivos';

const NATUREZA: Readonly<Record<string, string>> = {
  aprovado: 'Ativo aprovado',
  referencia: 'Só referência',
};

function Detalhe({ id }: { id: string }) {
  const { estado, recarregar } = useConsulta(`/api/materiais/${id}`, validarDetalheMaterial);
  const [conferencia, setConferencia] = useState<string | null>(null);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando material">
      {({ material: m, conteudos, versoes }) => {
        const previa = caminhoDePrevia(m.localizacao);
        return (
          <Secao titulo={m.nome}>
            <p>
              <Etiqueta tom={m.natureza === 'aprovado' ? 'sucesso' : 'neutro'}>
                {NATUREZA[m.natureza]}
              </Etiqueta>{' '}
              {CATEGORIAS_MATERIAL[m.categoria] ?? m.categoria}
              {m.formatoArquivo ? ` · ${m.formatoArquivo}` : ''}
            </p>
            {m.natureza === 'referencia' ? (
              <p className="nota">
                Material de referência: serve de inspiração e não é um ativo oficial da marca.
              </p>
            ) : null}
            {m.descricao ? <p>{m.descricao}</p> : null}
            <p>Onde está o original: {m.localizacao ?? 'Sem informação'}</p>
            <p>Hash SHA-256 do original: {m.sha256 ?? 'Não informado'}</p>
            {previa ? (
              <img
                src={previa}
                alt={`Prévia de ${m.nome}`}
                style={{ maxWidth: '16rem', height: 'auto' }}
              />
            ) : (
              <p className="nota">
                Sem prévia: o sistema só exibe arquivos da pasta oficial de identidade visual. O
                original nunca é alterado por aqui.
              </p>
            )}
            {previa && m.sha256 ? (
              <>
                <Botao
                  variante="secundario"
                  onClick={() => {
                    setConferencia('Conferindo…');
                    void conferirIntegridade(previa, m.sha256 as string).then((r) =>
                      setConferencia(
                        r === 'integro'
                          ? 'Arquivo íntegro: confere com o hash registrado.'
                          : r === 'diferente'
                            ? 'ATENÇÃO: o arquivo é diferente do registrado.'
                            : 'Não foi possível ler o arquivo agora.',
                      ),
                    );
                  }}
                >
                  Conferir integridade
                </Botao>{' '}
                <span role="status">{conferencia}</span>
              </>
            ) : null}
            <h3>Conteúdos e campanhas vinculados</h3>
            {conteudos.length === 0 ? (
              <p className="nota">Nenhum vínculo ainda.</p>
            ) : (
              <ul className="lista-simples" aria-label="Conteúdos vinculados">
                {conteudos.map((c) => (
                  <li key={c.id}>{c.titulo}</li>
                ))}
              </ul>
            )}
            <h3>Histórico de versões</h3>
            <ul className="lista-simples" aria-label="Histórico do material">
              {versoes.map((v) => (
                <li key={v.versao}>
                  Versão {v.versao}: {NATUREZA[String(v.dados.natureza ?? '')] ?? 'Sem informação'}
                </li>
              ))}
            </ul>
          </Secao>
        );
      }}
    </Carga>
  );
}

function Lista() {
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [natureza, setNatureza] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const q = new URLSearchParams();
  if (busca.trim()) q.set('busca', busca.trim());
  if (categoria) q.set('categoria', categoria);
  if (natureza) q.set('natureza', natureza);
  const { estado, recarregar } = useConsulta(`/api/materiais?${q.toString()}`, validarMateriais);
  return (
    <>
      <div role="group" aria-label="Filtros da biblioteca">
        <label>
          Pesquisar <input value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>{' '}
        <label>
          Categoria{' '}
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas</option>
            {Object.entries(CATEGORIAS_MATERIAL).map(([v, r]) => (
              <option key={v} value={v}>
                {r}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          Tipo{' '}
          <select value={natureza} onChange={(e) => setNatureza(e.target.value)}>
            <option value="">Todos</option>
            <option value="aprovado">Ativos aprovados</option>
            <option value="referencia">Só referências</option>
          </select>
        </label>
      </div>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando biblioteca">
        {(itens: MaterialItem[]) =>
          itens.length === 0 ? (
            <EstadoVazio>
              Nenhum material neste filtro. Cadastre pelo <Link para="/informar">Informar</Link>:
              nada é inventado, a biblioteca começa vazia.
            </EstadoVazio>
          ) : (
            <Tabela
              legenda="Biblioteca de materiais"
              chave={(m) => m.id}
              linhas={itens}
              colunas={[
                { id: 'nome', titulo: 'Nome', celula: (m) => m.nome },
                {
                  id: 'cat',
                  titulo: 'Categoria',
                  celula: (m) => CATEGORIAS_MATERIAL[m.categoria] ?? m.categoria,
                },
                {
                  id: 'nat',
                  titulo: 'Tipo',
                  celula: (m) => (
                    <Etiqueta tom={m.natureza === 'aprovado' ? 'sucesso' : 'neutro'}>
                      {NATUREZA[m.natureza]}
                    </Etiqueta>
                  ),
                },
                { id: 'tags', titulo: 'Etiquetas', celula: (m) => m.etiquetas ?? 'Sem informação' },
                {
                  id: 'ver',
                  titulo: 'Detalhes',
                  celula: (m) => (
                    <Botao
                      variante="secundario"
                      onClick={() => setAberto(aberto === m.id ? null : m.id)}
                    >
                      {aberto === m.id ? 'Fechar' : 'Ver'}
                    </Botao>
                  ),
                },
              ]}
            />
          )
        }
      </Carga>
      {aberto ? <Detalhe id={aberto} /> : null}
    </>
  );
}

/**
 * Biblioteca de materiais (D03): catálogo de logotipos, fotos, artes, identidade visual,
 * referências, briefings, materiais de campanha e mascotes. Distingue o que é só referência do
 * que é ativo oficial aprovado. O sistema não guarda nem altera os arquivos originais.
 */
export function Materiais() {
  return (
    <>
      <h1>Biblioteca de materiais</h1>
      <AtalhosDeRegistro rotulo="Registrar material" ids={['material', 'material_vinculo']} />
      <p className="nota">
        Aqui ficam só as informações dos materiais (nome, tipo, onde está o original e o hash que
        protege o arquivo). O sistema não altera os originais. “Ativo aprovado” só existe depois da
        sua aprovação; o resto é referência.
      </p>
      <Lista />
      <Conferir />
    </>
  );
}

/** Confere arquivos deste aparelho contra os ativos aprovados (hash). Nada é enviado nem gravado. */
function Conferir() {
  const { estado } = useConsulta('/api/materiais?natureza=aprovado', validarMateriais);
  const { cliente } = useSessaoAtiva();
  const biblioteca = estado.tipo === 'ok' ? estado.dados : [];
  const validar = cliente.enviarArquivo
    ? (f: File) =>
        cliente.enviarArquivo!(f, (b) => {
          const x = b as { sha256?: unknown; tipo?: unknown };
          if (typeof x.sha256 !== 'string' || typeof x.tipo !== 'string') throw new Error('forma');
          return { sha256: x.sha256, tipo: x.tipo };
        })
    : undefined;
  return (
    <Secao titulo="Conferir um arquivo com a biblioteca">
      <p className="nota">
        Escolha uma imagem ou vídeo do seu aparelho: o sistema calcula a assinatura (SHA-256) aqui
        mesmo e diz se ele é um dos ativos aprovados. O arquivo não sai do aparelho.
      </p>
      <ZonaDeArquivos
        rotulo="Escolher arquivos para conferir"
        biblioteca={biblioteca}
        {...(validar ? { validarNoServidor: validar } : {})}
      />
    </Secao>
  );
}
