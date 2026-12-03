# Encanta Doces — pacote de identidade visual e mascotes animados

Este pacote reúne os 7 arquivos de referência enviados pela proprietária e 2 GIFs animados criados como estudos visuais.

## Estrutura

- `referencias/`: arquivos originais recebidos, preservados em WebP e renomeados para facilitar a identificação.
- `mascotes-animados/`: GIFs com transparência, 9 quadros e loop contínuo.

## Arquivos de referência

1. `01-guia-visual-mascote-coxinha.webp` — guia visual da Coxinha.
2. `02-variacoes-de-logo-encanta-doces.webp` — variações da marca.
3. `03-identidade-visual-paleta-e-aplicacoes.webp` — paleta, elementos gráficos e aplicações.
4. `04-guia-visual-mascote-potinho.webp` — guia visual do Potinho.
5. `05-emblema-potinho-encanta-doces.webp` — emblema com o Potinho.
6. `06-aplicacoes-embalagens-e-materiais.webp` — exemplos de embalagens e materiais.
7. `07-arte-divulgacao-bolo-de-pote.webp` — arte de divulgação do bolo de pote.

## GIFs

- `mascotes-animados/coxinha-dancando.gif`
- `mascotes-animados/potinho-dancando.gif`

Os GIFs são estudos animados para avaliação, não substituem automaticamente os arquivos oficiais dos mascotes. Antes de usá-los em produção, conferir a fidelidade aos guias oficiais e obter aprovação da proprietária.

## Destino sugerido no repositório

`apps/web/public/assets/identidade-visual/`

Após extração nesse diretório, os arquivos poderão ser referenciados pelo front-end com caminhos públicos relativos a `/assets/identidade-visual/`.

## Estado de aprovação (auditoria B07)

**Nenhum arquivo desta pasta está aprovado como ativo oficial.** As 7 imagens de `referencias/` são material enviado pela proprietária, usado só como referência visual (a hierarquia final dos logotipos ainda não foi definida). Os 2 GIFs de `mascotes-animados/` são estudos, **não** são os mascotes oficiais e não foram aprovados. A interface não usa nenhum deles; `apps/web/src/design/ativos.json` continua com todos os identificadores sem arquivo. Hash, tamanho e dimensões de cada arquivo ficam em `docs/ATIVOS_VISUAIS_MANIFESTO.json` (testado em `apps/web/src/design/ativos-integridade.test.ts`); análise em `docs/AUDITORIA_ATIVOS_VISUAIS.md`.
