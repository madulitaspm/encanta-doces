# Itens obrigatórios para a auditoria independente

## Q7-A — Leitura interna `custoMedioDoEstoque` na exceção C1 `ficha_tecnica`
- O que mudou: a operação `ficha_tecnica` (perfil Produção, guardião Mestre das Receitas) ganhou UMA leitura interna do custo médio ponderado do estoque, no mesmo escopo `custos` e na mesma operação.
- Compromissos a verificar: nenhum perfil/guardião novo recebeu acesso; o resultado ao perfil restrito continua projetado na saída (sem margens, lucro, custos médios nem valores financeiros); `financeiro:ler` e escopos de custos/metas permanecem só da proprietária.
- Como verificar: `apps/api/src/protecao/escopos.ts` (EXCECOES_DE_OPERACAO), testes C1/A018-05 e de projeção por perfil.

## Novos itens desta etapa (conclusão integral)
- `GET /api/acesso/usuarios`: só `configuracoes:alterar`; sem tokens/hashes/chaves.
- `GET /api/metas`: só `financeiro:ler`; progresso calculado no servidor.
- `GET /api/conteudos`: `conteudo:ler`; nada é publicado.
- Ferramentas de leitura `ver_conteudos` e `ver_metas`: escopos já existentes; `ver_metas` só proprietária.
- Pesquisa externa: desligada; ver `PESQUISA_EXTERNA_TAVILY.md`.

- `propor_cliente` (só Mensageiro dos Encantos): proposta pela Central; sem escrita direta nem leitura nova. Rotas `GET /api/clientes` e `GET /api/atendimentos` exigem `clientes:ler`.
- Tábula: `POST/GET /api/tabula/rodadas…` (autoria própria; terceiros recebem 404; Produção só abre rodada com a própria sala).
- `GET /api/financeiro/relatorio`: só `financeiro:ler`; totais calculados em SQL no servidor.
- `GET /api/minha-memoria` e `POST /api/minha-memoria/:id/esquecer`: só notas da própria pessoa (outra = 404).
- `POST /api/simulacoes/promocao`: calcula sem gravar.
