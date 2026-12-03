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
