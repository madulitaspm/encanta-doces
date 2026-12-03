# Materiais visuais necessários (lista única)

O desenvolvimento das funcionalidades **não depende** desta lista e segue normalmente. Estes são os arquivos que só a proprietária (ou quem fez a arte) pode fornecer. Enquanto não chegarem, a interface **não usa nenhuma arte da marca** (espaços reservados) e **não inventa** nenhum ativo. No repositório existem apenas 7 imagens de referência e 2 GIFs de estudo (não oficiais, não aprovados, não usados em tela): ver `docs/AUDITORIA_ATIVOS_VISUAIS.md`.

As dimensões abaixo são recomendações técnicas para uso no sistema; se a arte original tiver outro tamanho maior, pode enviar assim mesmo (nunca menor).

## A. Logotipos (definir a hierarquia final)
| Nome do arquivo sugerido | Formato | Dimensão mínima | Observação |
|---|---|---|---|
| `logo-principal-horizontal.svg` (e `.png`) | SVG vetorial + PNG transparente | PNG 1600 × 600 px | Versão principal, fundo transparente |
| `logo-principal-vertical.svg` (e `.png`) | SVG + PNG transparente | PNG 1200 × 1200 px | Versão empilhada |
| `logo-monocromatica.svg` | SVG | vetorial | Uma cor, para fundos coloridos |
| `selo-circular.svg` (e `.png`) | SVG + PNG transparente | PNG 1024 × 1024 px | Selo com o mascote |
| `icone-aplicativo.png` | PNG | 512 × 512 px (quadrado, sem cantos arredondados) | Ícone do app e do favicon |

## B. Mascotes (arquivos individuais, fundo transparente)
| Nome sugerido | Formato | Dimensão mínima |
|---|---|---|
| `mascote-coxinha-parado.png` | PNG transparente | 1024 × 1024 px |
| `mascote-potinho-parado.png` | PNG transparente | 1024 × 1024 px |
| `mascote-coxinha-comemorando.png` / `-pensando.png` / `-atento.png` (opcional) | PNG transparente | 1024 × 1024 px |
| `mascote-potinho-comemorando.png` / `-pensando.png` / `-atento.png` (opcional) | PNG transparente | 1024 × 1024 px |

## C. Os sete Guardiões (um arquivo por Guardião, fundo transparente)
Hoje existem só na arte coletiva do Documento Mestre. Preciso de cada um separado:

| Nome do arquivo | Guardião |
|---|---|
| `guardiao-alquimista-do-lucro.png` | Alquimista do Lucro (Precificação) |
| `guardiao-protetor-do-tesouro.png` | Protetor do Tesouro (Financeiro) |
| `guardiao-mestre-das-receitas.png` | Mestre das Receitas (Produção) |
| `guardiao-mensageiro-dos-encantos.png` | Mensageiro dos Encantos (Atendimento) |
| `guardiao-feiticeiro-da-criatividade.png` | Feiticeiro da Criatividade (Conteúdo) |
| `guardiao-estrategista-das-conquistas.png` | Estrategista das Conquistas (Vendas) |
| `guardiao-sabio-do-tempo-e-da-memoria.png` | Sábio do Tempo e da Memória (Planner) |

Formato: PNG transparente, 1024 × 1024 px (quadrado). Também aceito: SVG.

## D. Planner e Conselho (a distinção visual é obrigatória)
| Nome sugerido | Formato | Dimensão |
|---|---|---|
| `emblema-planner.svg` (ou PNG) | SVG ou PNG transparente | 512 × 512 px |
| `emblema-conselho.svg` (ou PNG) | SVG ou PNG transparente | 512 × 512 px |
| `brasao-conselho.svg` (ou PNG) | SVG ou PNG transparente | 512 × 512 px |
| `tabula-redonda.svg` (ou PNG) | SVG ou PNG transparente | 1024 × 1024 px |

Os lugares destes quatro itens já estão reservados na interface (Planner; Conselho; Tábula) e em `ativos.json` (pasta `assets/brand/emblemas/`).

## E. Tipografia
- Nome exato (e arquivo, se houver) da fonte do lettering da marca, com a **licença** de uso. Formatos aceitos: `.woff2`, `.otf` ou `.ttf`.
- Enquanto isso, o sistema usa as fontes livres já incluídas (Figtree para o texto; Caprasimo/Bagel Fat One/Caveat/Cinzel para destaques).

## F. Outros
| Item | Formato | Dimensão |
|---|---|---|
| Nome final e regras da linha de salgados | texto | — |
| Imagem de compartilhamento (abertura de link) `imagem-compartilhamento.png` | PNG | 1200 × 630 px |
| Estados vazios (opcional): `ilustracao-vazio.svg`, `ilustracao-erro.svg` | SVG | vetorial |

## Como enviar
Basta anexar os arquivos com estes nomes (ou nomes parecidos; eu renomeio). Eu os coloco em `apps/web/public/assets/identidade-visual/` e aplico no sistema, com capturas de tela para a sua aprovação.
