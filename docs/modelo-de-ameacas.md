# Modelo de ameaças — STRIDE

Escopo: código local da Biarê, aplicação de moda feminina, desenvolvido em 23/12/2026. Este modelo deve ser revisto antes de integrar transportadora, adicionar provedores, abrir a loja ao público ou alterar os papéis administrativos. Risco residual depende da hospedagem e da operação, ainda não avaliadas.

## Ativos e fronteiras

Ativos: contas e credenciais derivadas; sessões e recuperação de senha; endereços e identificação dos clientes; pedidos e registros históricos; preços, descontos e estoque; credenciais de serviços; disponibilidade; trilha de auditoria; arquivos enviados.

Não há coleta de número completo de cartão, CVV ou dados de conta bancária no servidor da loja. A identificação de transação no provedor e o total do pedido continuam sendo informações financeiras a proteger.

```mermaid
flowchart LR
  C[Navegador do cliente] -->|HTTPS e sessão| A[Aplicação Express]
  M[Navegador administrativo] -->|Senha e TOTP| A
  A -->|SQL parametrizado e transações| D[(SQLite em disco privado)]
  A -->|Arquivos decodificados e regravados| F[Diretório público de imagens]
  A -->|HTTPS autenticado| P[Checkout do provedor]
  P -->|Webhook autenticado| A
  A -->|SMTP TLS configurado| E[Provedor de e-mail]
  D --> B[Backup privado e cifrado pela infraestrutura]
```

Fronteiras: navegador é não confiável; aplicação é autoridade sobre identidade/preço/estado; banco e diretórios são privados do processo; e-mail e pagamento são terceiros; proxy TLS e conta do sistema operacional pertencem à infraestrutura; cópias de segurança ampliam a superfície de dados pessoais.

Pontos de entrada: endpoints JSON, cookies, parâmetros de catálogo, uploads administrativos, retorno do checkout, webhook, scripts de operação, variáveis de ambiente, restauração de backups e atualização de pacotes.

## Registro de riscos

Classificação qualitativa, antes/depois dos controles: crítico, alto, médio, baixo. Não é pontuação CVSS e não descreve vulnerabilidade explorável confirmada.

| STRIDE / cenário | Risco inicial | Controles previstos e ponto de verificação | Risco residual / decisão |
| --- | --- | --- | --- |
| S — roubo, fixação ou reprodução de sessão | Alto | Token aleatório com digest no banco, rotação no login, expiração e revogação, HttpOnly/SameSite/Secure em produção, CSRF | Médio: TLS, dispositivo do usuário e monitoramento operacional precisam de validação. |
| S — força bruta e contas enumeradas | Alto | Argon2id, respostas genéricas para cadastro/recuperação, limites por IP/identidade e testes de login | Médio: proteção de borda e alertas exigem operação. |
| S/E — conta administrativa comprometida | Crítico | MFA TOTP validado no servidor, segredo protegido, autorização por papel, ausência de conta padrão | Médio: TOTP não é resistente a phishing; avaliar passkeys/IdP e reautenticação reforçada antes do lançamento. |
| T — preço/desconto/frete adulterado no navegador | Crítico | Recalcular cotação no servidor, dinheiro em centavos, lista permitida de campos, cópia histórica dos itens no pedido | Baixo sob os casos cobertos pelos testes; revisão de regras e cupons ainda necessária. |
| T — compra simultânea da última unidade | Alto | Transação de escrita e atualização condicional de estoque; rollback integral quando faltar unidade | Médio: teste concorrente em conexões distintas é necessário; um teste sequencial não prova concorrência. |
| T — webhook falso, repetido ou fora de ordem | Crítico | Verificar assinatura e tempo, consultar pagamento autenticado, conferir referência/moeda/valor e idempotência | Médio até homologação no sandbox real e testes de falha com o provedor. |
| T — pagamento chega após expiração de reserva | Crítico | Estado controlado, reserva expirada não deve ressuscitar estoque; bloquear envio e acionar conciliação/reembolso | Alto até evidência do fluxo completo e procedimento operacional aprovado. |
| R — administrador nega alteração de estoque ou pedido | Alto | Auditoria com ator, data e antes/depois; ausência de endpoint de edição da trilha | Médio: dono do arquivo SQLite pode alterá-lo; exportar a armazenamento externo protegido. |
| I/E — IDOR em pedido/endereço | Alto | Consulta filtrada pelo dono, autorização no servidor e testes com duas contas | Baixo para rotas verificadas; novas rotas precisam repetir a proteção. |
| I — XSS e exposição de dados em erros/cache | Alto | Escape de saída, CSP, ausência de HTML de produto confiado, erros públicos genéricos, respostas privadas sem cache | Médio até revisão do frontend e teste de navegador. |
| T/E — SQL injection, mass assignment e comandos | Alto | Prepared statements, esquemas de entrada permitida, sem execução de shell por entrada da API | Baixo nas rotas verificadas; scanners e revisão independente pendentes. |
| I/T — upload disfarçado, metadados ou path traversal | Alto | Limites em bytes/pixels, decodificação real, regravação sem metadados, nomes aleatórios, pasta isolada | Médio: biblioteca nativa deve permanecer atualizada; antivírus e quotas de disco não estão homologados. |
| D — esgotamento por requisições, hashes e arquivos | Alto | Limites de corpo, upload e taxa; no máximo dois trabalhos de senha simultâneos por processo, sem fila; timeout em terceiros; paginação | Médio/alto: rate limit local e banco síncrono não substituem proteção de borda, quotas nem teste de capacidade. |
| I — vazamento de banco, backups ou segredos | Crítico | Fora do diretório público, `.gitignore`, permissões mínimas e segredos injetados; TLS operacional | Alto sem cifragem de disco/backup e restauração homologada na hospedagem. |
| T/E — pacote ou pipeline comprometido | Alto | Lockfile, `npm ci`, auditoria de dependências, SBOM, revisão e CI sem segredos de produção | Médio: proteger repositório, exigir revisão e avaliar proveniência das releases. |
| D/T — falha de terceiro, duplicidade e conciliação ausente | Alto | Operação idempotente, pedido persistente, erro explícito, sem confirmação baseada em retorno do navegador | Alto até ensaiar interrupção, retomada e conciliação de pagamentos em sandbox. |

## Abusos de negócio e decisões

Não permitir aprovação manual de pagamento pelo cliente ou uso de total recebido do navegador. A administração não deve conseguir pular estados financeiros para marcar venda como paga. Cancelar pedido pago e reembolsar dinheiro são operações diferentes: registrar uma solicitação não prova estorno. Recusar transição ilegal e preservar o histórico.

O total apresentado na revisão é uma precondição da confirmação, sem se tornar autoridade de preço. Se preço, desconto ou frete mudar, o servidor recusa a tentativa antes de reservar estoque. Se uma resposta de criação se perder depois do commit, a consulta por chave e proprietário recupera o resultado; a interface preserva o conteúdo e a chave da tentativa para evitar criar um pedido diferente por retry cego.

Reserva deve ter expiração documentada, liberação idempotente e execução periódica observável. Falha no agendamento não pode criar estoque negativo, mas pode reduzir disponibilidade. O tempo de reserva é uma configuração técnica a harmonizar com o provedor, não uma promessa ao consumidor.

Nenhum tratamento de dados depende de um consentimento genérico. Coletar apenas campos necessários; não solicitar CPF sem finalidade validada. Imagens de catálogo são públicas, documentos privados não entram no mesmo diretório. Scripts de bootstrap e backup exigem acesso operacional restrito.

## Verificação independente requerida

Antes de produção, validar ASVS L2 item a item, cenários relevantes de L3, teste de restauração, concorrência em conexões independentes, fluxo de pagamento real de teste, revisão das permissões do host e auditoria externa de aplicação. Mudança de hospedagem para múltiplas instâncias exige substituir os limites em memória e revisar persistência, locks e filas.
