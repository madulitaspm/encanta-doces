import { useState } from 'react';
import { ErroApi } from '../../api/erros';
import { inteiro, lista, obj, texto } from '../../api/validadores';
import { useConsulta } from '../../api/useConsulta';
import { entrarComPasskey, MENSAGEM_ACESSO } from '../../acesso/passkey';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';

interface UsuarioLinha {
  identificador: string;
  perfil: string;
  ativo: boolean;
  aparelhos: number;
  sessoesAbertas: number;
  ultimoAcessoEm: number | null;
  conviteAte: number | null;
  voce: boolean;
}
const validarUsuarios = (bruto: unknown): UsuarioLinha[] =>
  lista(obj(bruto).usuarios).map((u) => {
    const x = obj(u);
    const ultimo = x.ultimo_acesso_em;
    const convite = x.convite_pendente_ate;
    return {
      identificador: texto(x.identificador),
      perfil: texto(x.perfil),
      ativo: x.ativo === true,
      aparelhos: inteiro(x.aparelhos),
      sessoesAbertas: inteiro(x.sessoes_abertas),
      ultimoAcessoEm: ultimo === null ? null : inteiro(ultimo),
      conviteAte: convite === null ? null : inteiro(convite),
      voce: x.voce === true,
    };
  });
const validarConvite = (b: unknown): { link: string } => ({ link: texto(obj(b).link) });
const validarOk = (b: unknown): boolean => obj(b).ok === true;

const PERFIL: Readonly<Record<string, string>> = {
  proprietaria: 'Proprietária',
  producao: 'Produção',
  atendimento: 'Atendimento',
  marketing: 'Marketing',
};

/**
 * Usuários e acessos (só a proprietária, `configuracoes:alterar`, verificado no servidor).
 * Mostra os usuários da própria empresa, perfis e situação de acesso; convites e revogações usam
 * as rotas de acesso existentes e pedem a chave de acesso de novo quando a confirmação venceu.
 */
export function Usuarios() {
  const { cliente, sessao } = useSessaoAtiva();
  const { estado, recarregar } = useConsulta('/api/acesso/usuarios', validarUsuarios);
  const [aviso, setAviso] = useState<string | null>(null);
  const [convite, setConvite] = useState<{ para: string; link: string } | null>(null);
  const [revogar, setRevogar] = useState<string | null>(null);

  async function comConfirmacao<T>(acao: () => Promise<T>): Promise<T | null> {
    try {
      return await acao();
    } catch (e) {
      if (e instanceof ErroApi && e.codigo === 'CONFIRMAR_DE_NOVO') {
        const r = await entrarComPasskey();
        if (!r.ok) {
          setAviso(MENSAGEM_ACESSO[r.motivo]);
          return null;
        }
        return acao();
      }
      throw e;
    }
  }

  async function convidar(identificador: string) {
    setAviso(null);
    setConvite(null);
    try {
      const r = await comConfirmacao(() =>
        cliente.enviar('/api/acesso/convites', { identificador }, validarConvite),
      );
      if (r) setConvite({ para: identificador, link: r.link });
    } catch {
      setAviso('Não foi possível criar o convite agora.');
    }
  }

  async function revogarAcessos(identificador: string) {
    setAviso(null);
    setRevogar(null);
    try {
      const r = await comConfirmacao(() =>
        cliente.enviar(
          `/api/acesso/usuarios/${encodeURIComponent(identificador)}/revogar-tudo`,
          {},
          validarOk,
        ),
      );
      if (r) {
        setAviso(`Acessos de ${identificador} revogados. Ele(a) precisa de um novo convite.`);
        recarregar();
      }
    } catch {
      setAviso('Não foi possível revogar os acessos.');
    }
  }

  const quando = (ms: number | null) =>
    ms === null
      ? 'nunca'
      : new Date(ms).toLocaleString('pt-BR', {
          timeZone: sessao.fuso,
          dateStyle: 'short',
          timeStyle: 'short',
        });

  return (
    <>
      <h1>Usuários e acessos</h1>
      <p className="nota">
        Quem usa o sistema na sua empresa, com o perfil de cada pessoa. O perfil define o que cada
        uma pode ver; esta tela não muda perfis nem dá permissões novas.
      </p>
      {aviso ? <p role="status">{aviso}</p> : null}
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando usuários">
        {(usuarios) =>
          usuarios.length === 0 ? (
            <EstadoVazio>Nenhum usuário cadastrado.</EstadoVazio>
          ) : (
            <Secao titulo="Usuários da empresa">
              <ul className="lista-aparelhos" aria-label="Usuários">
                {usuarios.map((u) => (
                  <li key={u.identificador}>
                    <strong>{u.identificador}</strong> · {PERFIL[u.perfil] ?? u.perfil}{' '}
                    {u.voce ? <Etiqueta tom="sucesso">Você</Etiqueta> : null}
                    <Etiqueta tom={u.ativo ? 'sucesso' : 'neutro'}>
                      {u.ativo ? 'Ativo' : 'Inativo'}
                    </Etiqueta>
                    <span className="nota">
                      {u.aparelhos} aparelho(s) · {u.sessoesAbertas} sessão(ões) aberta(s) · último
                      acesso {quando(u.ultimoAcessoEm)}
                      {u.conviteAte ? ` · convite pendente até ${quando(u.conviteAte)}` : ''}
                    </span>
                    {u.ativo && !u.voce ? (
                      <div>
                        <Botao variante="secundario" onClick={() => convidar(u.identificador)}>
                          Gerar convite para {u.identificador}
                        </Botao>{' '}
                        {revogar === u.identificador ? (
                          <>
                            <span>Revogar todos os acessos de {u.identificador}?</span>{' '}
                            <Botao
                              variante="secundario"
                              onClick={() => revogarAcessos(u.identificador)}
                            >
                              Sim, revogar
                            </Botao>{' '}
                            <Botao variante="secundario" onClick={() => setRevogar(null)}>
                              Cancelar
                            </Botao>
                          </>
                        ) : (
                          <Botao variante="secundario" onClick={() => setRevogar(u.identificador)}>
                            Revogar acessos de {u.identificador}
                          </Botao>
                        )}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Secao>
          )
        }
      </Carga>
      {convite ? (
        <div className="convite-gerado">
          <p>
            Envie este link a <strong>{convite.para}</strong>. Vale uma vez só e por 15 minutos. Não
            compartilhe com mais ninguém.
          </p>
          <input
            readOnly
            value={convite.link}
            aria-label="Link do convite"
            onFocus={(e) => e.target.select()}
          />
        </div>
      ) : null}
    </>
  );
}
