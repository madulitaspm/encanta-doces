# Encanta Doces — instruções obrigatórias
Objetivo: reduzir a carga administrativa da proprietária com sete guardiões especializados, memória compartilhada e aprovação centralizada. Ensinar uma vez, automatizar, validar, crescer.
Leia docs/ARCHITECTURE.md, docs/REQUIREMENTS.md, docs/GUARDIANS.md, docs/BUSINESS_RULES.md, docs/DECISIONS.md, docs/ROADMAP.md e, obrigatoriamente, docs/documento_mestre.json, validado conforme docs/documento_mestre.schema.json. Consulte também docs/Documento_Mestre_Encanta_Doces_compressed.pdf para referências visuais.
Não iniciar implementação antes da aprovação humana da arquitetura. Não remover requisitos aprovados nem alterar escopo silenciosamente. Não usar dados fictícios como reais. Não declarar implementação pronta sem evidências. Não expor segredos, não executar migrações destrutivas nem publicar em produção sem autorização.
Para cada etapa: analisar requisitos e estado do repositório; propor plano e critérios de aceite; obter aprovação; implementar em branch; executar testes; apresentar diff, commits, resultados, riscos e pendências; atualizar documentação; solicitar auditoria independente antes de merge.
GitHub guarda código e documentação; D1 guarda dados empresariais. Cloudflare substitui Supabase/Vercel. IA interpreta; código determinístico calcula e valida. A proprietária não transfere dados entre agentes. Toda ação sensível passa pelo Planner.
Em caso de conflito, interrompa a parte afetada e solicite decisão. Não trate estas instruções como substituto de controles no backend.

## Contrato documental
O JSON preserva o texto extraído das 67 páginas e organiza requisitos, guardiões, processos e critérios de aceite. As decisões posteriores sobre Cloudflare D1 prevalecem sobre propostas anteriores de Supabase/Vercel. Antes de implementar, identifique os requisitos aplicáveis e suas referências de origem; valide o JSON contra o schema e sinalize conflitos, sem alterar requisitos aprovados. O schema valida estrutura, não comprova funcionamento. Não grave dados empresariais reais no GitHub.

## Identidade visual obrigatória
Antes de desenvolver ou alterar interfaces, consultar docs/BRAND_GUIDELINES.md, docs/VISUAL_IDENTITY.json e docs/DESIGN_SYSTEM.md. A paleta comercial da prancha enviada prevalece sobre aproximações antigas. Preservar a distinção Planner/Conselho, os mascotes e as artes originais. Não inventar ativos existentes; imagens binárias, hierarquia final de logos e tipografia ainda pendentes. Apresentar protótipos e evidências de acessibilidade para aprovação.
