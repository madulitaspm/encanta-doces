/* global Response -- global padrão do runtime do Cloudflare Pages Functions */
// Pages Function do Grimorium: encaminha TODA requisição ao Worker `encanta-doces` por service binding.
// O navegador só enxerga grimorium.pages.dev (cookie de primeira parte); o Worker, o D1 e as regras de segurança são os mesmos.
export async function onRequest({ request, env }) {
  if (!env.GRIMORIUM_API) return new Response('Serviço indisponível', { status: 503 });
  return env.GRIMORIUM_API.fetch(request);
}
