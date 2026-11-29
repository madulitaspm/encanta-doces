import { Link } from '../../app/roteador';

export function Voltar({ para, rotulo }: { para: string; rotulo: string }) {
  return (
    <p>
      <Link para={para} className="link-alvo voltar">
        ← {rotulo}
      </Link>
    </p>
  );
}
