# Ateliê dos Encantos

Rota `/atelie` (permissão `conteudo:ler`). Editor simples no aparelho; **nada é enviado ao servidor**.

**Entregue:** modelos reutilizáveis (Promoção, Novidade, Aviso, sem preços inventados), formatos 1:1, 4:5 e 9:16 (1080 px de largura), textos editáveis (fontes oficiais, tamanho, cor), foto do produto enviada pela usuária, mascotes e logotipos oficiais do repositório, QR Code (biblioteca `qrcode`), faixas coloridas, posicionamento e redimensionamento (Transformer), camadas (subir/descer/excluir), exportação PNG e JPEG.

**Pendente (registrado):**
- Encaminhar a arte direto para a Central/agendamento: depende de enviar o arquivo à biblioteca de mídias (R2 desativado até credencial/autorização). Hoje: exportar e anexar na Biblioteca de materiais; a aprovação segue pela Central.
- Salvar modelos próprios no servidor (precisa de rota e proposta na Central).
- Workers AI para imagens: não ativado (credencial e limite gratuito).
- Teste automatizado do canvas em navegador: verificado manualmente em Chromium (1366 e 390 px, sem rolagem horizontal); testes unitários cobrem o modelo.
