/** Ramos de atuação oferecidos no cadastro (a lista é validada de novo pelo servidor). */
export const RAMOS: readonly (readonly [string, string])[] = [
  ['confeitaria_artesanal', 'Confeitaria artesanal'],
  ['bolos_tortas', 'Bolos e tortas'],
  ['bolos_pote', 'Bolos de pote'],
  ['brigadeiros_gourmet', 'Brigadeiros e doces gourmet'],
  ['doces_personalizados', 'Doces personalizados'],
  ['doces_festas', 'Doces para festas'],
  ['sobremesas', 'Sobremesas'],
  ['chocolateria', 'Chocolateria'],
  ['brownies_cookies', 'Brownies e cookies'],
  ['padaria_confeitaria', 'Padaria e confeitaria'],
  ['confeitaria_saudavel', 'Confeitaria saudável'],
  ['outro', 'Outro (relacionado à confeitaria)'],
];

/** Só formato: máscara visual do CNPJ. A validade (dígitos verificadores) é conferida pelo servidor. */
export function mascararCnpj(bruto: string): string {
  const d = bruto.replace(/\D/g, '').slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export const LIMITE_LOGO = 131_072;

/** Lê o arquivo escolhido como base64 (o servidor confere o tipo pelos bytes, nunca pelo nome). */
export async function lerComoBase64(arquivo: File): Promise<string> {
  const buf = new Uint8Array(await arquivo.arrayBuffer());
  let t = '';
  for (const b of buf) t += String.fromCharCode(b);
  return btoa(t);
}
