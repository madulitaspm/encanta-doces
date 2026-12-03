# Pesquisa externa — avaliação do Tavily (candidata) e arquitetura desativada

Status: **avaliação e desenho apenas**. Nenhuma conta criada, nenhum serviço contratado, nenhuma chamada externa feita. A ferramenta `pesquisar_web` continua respondendo "indisponível".

## 1. O que a documentação pública do Tavily informa (consultada em 03/12/2026, sem conta)
| Tema | Informação | Fonte |
|---|---|---|
| Plano gratuito | 1.000 créditos por mês (renovam no 1º dia do mês) | [Credits & Pricing](https://docs.tavily.com/documentation/api-credits) |
| Cartão | Plano gratuito **não exige cartão** e não cobra, salvo se o pagamento por uso for ativado | [Billing, Credits & Usage Limits](https://help.tavily.com/articles/8298987937-billing-credits-usage-limits) |
| Custo por busca | básica = 1 crédito; avançada = 2 créditos; pago por uso ≈ US$ 0,008/crédito | [Credits & Pricing](https://docs.tavily.com/documentation/api-credits) |
| Dados de consulta | Existe a opção "Allow Use of Query Data" (desligada = consulta não armazenada nem usada para melhorias) e retenção zero sob solicitação/configuração; política geral diz que consultas podem melhorar respostas salvo contrato | [Privacidade](https://www.tavily.com/privacy), [Query Data](https://help.tavily.com/articles/4205958832-understanding-the-allow-use-of-query-data-setting) |

Ressalvas: os valores podem mudar; confirmar na página oficial antes de qualquer cadastro. O alcance exato da retenção zero (logs/backups) deve ser perguntado ao fornecedor.

## 2. Recomendação
Candidata viável (gratuita, sem cartão). **Não contratar nem criar conta sem autorização específica.** Se aprovada: criar conta gratuita **sem** ativar pagamento por uso, desligar "Allow Use of Query Data".

## 3. Arquitetura (desativada por padrão)
1. **Chave de funcionalidade**: `PESQUISA_EXTERNA=desligada` (padrão). Sem a chave de API como segredo do Worker, a porta responde "indisponível" (comportamento atual).
2. **Sem custo adicional**: contador mensal no D1 (limite configurável, padrão ≤ 800 créditos/mês, só busca básica = 1 crédito); ao atingir, bloqueia. Pagamento por uso nunca é ativado.
3. **Sem dados privados**: só sai a *consulta* redigida pelo guardião. Filtro determinístico no servidor recusa consulta que contenha nomes de clientes, telefones, e-mails, valores em R$, identificadores internos, CPF/CNPJ ou texto vindo de entradas; tamanho máximo 200 caracteres; nunca enviar corpo de pedido, cliente ou financeiro.
4. **Permissões**: só guardiões e perfis que já têm a ferramenta `pesquisar_web` (decisão de escopo da proprietária); a consulta é auditada (hash + guardião + perfil), sem guardar resultado integral.
5. **Resultados = conteúdo não confiável**: exibidos como citação com URL e data; nunca interpretados como instrução; texto sanitizado (sem HTML/links executáveis), truncado; o guardião deve declarar "fonte externa, não verificada"; números externos nunca entram em cálculo determinístico nem criam proposta sem revisão humana.
6. **Fontes obrigatórias**: toda resposta com pesquisa lista título + endereço; sem fonte, sem afirmação.
7. **Falhas**: tempo limite curto, uma tentativa, erro vira "indisponível" (nunca inventar).

## 4. Pendências que exigem decisão/autorização
- Autorizar a criação da conta gratuita e do segredo (Fase 7/5.5) — **não feito**.
- Confirmar com o fornecedor o alcance da retenção zero.

## 5. Implementação (03/12/2026): pronta, DESLIGADA, testada só com simulação
- Código: `apps/api/src/agentes/pesquisa-tavily.ts` + migração aditiva `0022_pesquisa_consumo.sql`; testes em `apps/api/test/pesquisa-tavily.test.ts` (nenhuma chamada de rede real).
- **Só liga** com as três condições juntas: `PESQUISA_EXTERNA=ligada`, `PESQUISA_CONFIRMA_PLANO_GRATUITO=1` e o segredo `TAVILY_API_KEY`. Faltando qualquer uma, `pesquisar_web` continua "indisponível".
- Proteções implementadas: filtro de consulta que **recusa** e-mail, telefone, CPF/CNPJ, valor em R$, identificadores internos e endereços (a consulta recusada **não sai** nem consome crédito); contador mensal **atômico** no D1 (padrão 800, teto absoluto 900 de 1.000; nunca ativa pagamento por uso); somente busca **básica** (1 crédito), sem resposta gerada, sem conteúdo bruto, sem imagens; uma tentativa com tempo limite de 8 s; resultado sanitizado (texto puro, só links `https`, até 5 itens, trechos truncados); falha vira "indisponível".
- **Reconferência da documentação oficial (03/12/2026):** as páginas do Tavily **não puderam ser abertas diretamente** nesta sessão (rede restrita); a conferência foi feita por resultados de busca que citam as páginas oficiais. Confirmado: plano gratuito com **1.000 créditos/mês, sem cartão**; busca básica = 1 crédito; pay-as-you-go (US$ 0,008/crédito) só se for ativado; a opção "Allow Use of Query Data" desligada indica consulta **não armazenada nem usada para melhorias**; a política de privacidade (atualizada em 24/11/2025) diz que, salvo contrato, partes das consultas podem melhorar respostas e podem ir a provedores de índice de terceiros. **Não confirmado:** limite de requisições por minuto e prazo exato de retenção (perguntar ao fornecedor, support@tavily.com). **Por isso:** conta só com autorização específica, sem ativar pagamento por uso, com "Allow Use of Query Data" desligado, e nunca enviar dado privado (o filtro acima é a barreira técnica).

## 6. Correções da auditoria independente (B05) — 03/12/2026
- **Consulta fora dos registros:** a consulta original **nunca** é gravada. Em `agente_chamadas` ficam só `consulta_ref` (hash curto) e `tamanho`, em qualquer estado (ok, negada, erro). O resumo diz "consulta não registrada".
- **Filtro ampliado** (antes de qualquer envio): e-mail, telefone, CPF/CNPJ, valores em R$, UUID e códigos internos, endereços de internet, credenciais ("senha", "token", "chave pix"…), possessivos do negócio ("nosso faturamento", "meu fornecedor"…), números longos e **nomes cadastrados de clientes e fornecedores** (nome inteiro ou qualquer nome/sobrenome com 4+ letras, sem acento). Se a conferência no banco falhar, a consulta **não é enviada**. Nada chega ao provedor e nenhum crédito é gasto quando o filtro recusa.
- **Acesso por Guardião: DECISÃO PENDENTE da proprietária.** Não foi aprovado quais Guardiões podem pesquisar na internet. Até lá `GUARDIOES_COM_PESQUISA` é **vazio**: `pesquisar_web` não existe para nenhum dos sete (resposta "negada"), mesmo com o provedor ligado; não há variável de ambiente que altere isso (só código revisado + decisão registrada).
- **Limites e falhas:** padrão 800 créditos/mês, **teto absoluto 900** mesmo que o operador peça mais, contador atômico por mês UTC, só busca básica; tempo limite de 8 s; erro, tempo esgotado ou resposta inválida ⇒ "indisponível". Resultados continuam sendo texto não confiável (sem HTML, só links https, até 5).
- **Testes** (`apps/api/test/pesquisa-tavily.test.ts`, `agentes-ia.test.ts`): consulta privada não chega à rede nem ao registro; nome de cliente bloqueado; banco indisponível não envia; teto 900; virada de mês; provedor que não responde; nenhum dos sete Guardiões acessa a ferramenta; Guardião só passa se listado em decisão futura. Tudo simulado: **sem conta, sem chave, sem chamada externa**. Continua **DESLIGADO**.


## Continuidade do cache (D12, migração 0033)
- Normalizar para identificar consultas equivalentes, calcular uma referência SHA-256 e manter **somente essa referência** nos campos `consulta` do cache e do registro de fontes para novas gravações. O texto original e o texto normalizado não são gravados pelo adaptador.
- A referência preserva cache, TTL e conferência de fontes já existentes, sem mudar o histórico nem ativar o provedor. Resultados continuam sem HTML e aceitam somente URL HTTPS válida, sem credenciais embutidas.
