import { useControleSessao } from '../sessao/SessaoProvider';
import { PERFIS_DEV } from './identidadeDev';

/** Troca de perfil de DESENVOLVIMENTO. Só é renderizado atrás de `import.meta.env.DEV`. */
export function SeletorPerfilDev() {
  const { usuarioDev, trocarUsuarioDev } = useControleSessao();
  return (
    <div className="seletor-dev">
      <label htmlFor="perfil-dev">Perfil de desenvolvimento</label>
      <select
        id="perfil-dev"
        value={usuarioDev ?? ''}
        onChange={(e) => trocarUsuarioDev(e.target.value === '' ? null : e.target.value)}
      >
        <option value="">Nenhum</option>
        {PERFIS_DEV.map((p) => (
          <option key={p.usuario} value={p.usuario}>
            {p.rotulo}
          </option>
        ))}
      </select>
    </div>
  );
}
