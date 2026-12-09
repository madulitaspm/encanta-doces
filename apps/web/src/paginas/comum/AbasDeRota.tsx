import { Link } from '../../app/roteador';

/** Abas que levam a telas irmãs (rotas reais). A aba atual usa aria-current="page". */
export function AbasDeRota({
  rotulo,
  abas,
  atual,
}: {
  rotulo: string;
  abas: readonly { para: string; titulo: string }[];
  atual: string;
}) {
  return (
    <nav className="abas abas-rota" aria-label={rotulo}>
      {abas.map((a) => (
        <Link
          key={a.para}
          para={a.para}
          className={`botao ${a.para === atual ? 'botao-primario' : 'botao-secundario'}`}
          {...(a.para === atual ? { 'aria-current': 'page' as const } : {})}
        >
          {a.titulo}
        </Link>
      ))}
    </nav>
  );
}
