# Relatório técnico — entrega local Biarê

Data: 23/12/2026. **Situação: desenvolvimento local, sem autorização de publicação e sem aprovação para produção.**

## Sistema e escopo

Foi desenvolvida uma aplicação local de comércio eletrônico de moda feminina a partir de diretório vazio. O trabalho inclui vitrine da Biarê, catálogo com variantes e filtros derivados do catálogo, sacola/cotação, conta/endereço, pedidos e painel administrativo, apoiados por backend transacional. A direção visual usa as imagens fornecidas; os produtos de demonstração não são oferta real da empresa.

A arquitetura adotada é um monólito modular Node.js/Express com SQLite nativo, frontend HTML/CSS/JavaScript, Argon2id, MFA TOTP, sessões no servidor, validação de entrada e upload regravado. O adaptador de Checkout Pro usa checkout hospedado; não armazena PAN ou CVV. Decisões e custos estão em [arquitetura](arquitetura.md).

## Revisão de segurança e integridade

As áreas priorizadas foram autorização por proprietário, papel administrativo com MFA, sessão/CSRF, valor de compra calculado no servidor, reserva transacional, idempotência, eventos financeiros e imagens não confiáveis. O [modelo STRIDE](modelo-de-ameacas.md) registra riscos e fronteiras; a [matriz](rastreabilidade.md) relaciona o briefing ao código e às pendências.

Na revisão separada do módulo de pagamento, foi questionado o uso de `init_point` em testes. A [referência oficial de preferências](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/get-preference/get) orienta usar esse campo também na integração de teste e desaconselha `sandbox_init_point`; portanto a suspeita não foi confirmada. O ambiente depende de credenciais/contas corretas e da validação de `live_mode`. A consulta documental não comprova execução do sandbox. Não se atribuiu CVSS sem vulnerabilidade confirmada e evidência suficiente.

Uma falha de integridade de revisão foi confirmada: mudança de preço/frete após renderizar o resumo podia registrar valor diferente sem nova revisão. A correção acrescenta `expectedTotalCents` como precondição, comparada com o total recalculado no servidor antes de gravar pedido/reservar estoque; divergência exige nova revisão com `409 QUOTE_CHANGED`. Testes comerciais verificaram preço/frete divergente, ausência de efeitos e replay idempotente. Também foram corrigidas uma corrida na inicialização SQLite e a preservação de status HTTP comercial no handler. Resultados e alcance estão em [evidências](evidencias.md).

A revisão também identificou que preencher empresa/pagamento/frete poderia liberar vendas enquanto os textos jurídicos continuavam provisórios. O backend agora exige documentos reais aprovados carregados por `LEGAL_CONTENT_PATH`, e a interface publica as versões/textos correspondentes. Sem arquivo válido, o catálogo inicia e o checkout comercial permanece bloqueado. Cinco testes de configuração e um caso comercial verificam esse bloqueio; não verificam o mérito jurídico nem certificam conformidade.

Outras correções incluem recuperação da tentativa de pedido quando a conexão cai depois do registro, tratamento de resposta HTTP 204 ao excluir endereço, remoção recuperável de cupom inválido, vocabulário de etapas e alinhamento dos domínios permitidos de pagamento. Operações de senha agora compartilham limite de dois hashes/verificações simultâneos por processo; o cliente desconectar não libera antecipadamente o trabalho ainda em execução. A evidência automatizada desses casos e da interface deve ser consultada no registro final, sem inferir execução por existir código.

Não houve auditoria completa da infraestrutura, porque ela não foi fornecida. Não há evidência suficiente para certificar ISO, PCI, ASVS L2/L3, LGPD ou WCAG AA. O catálogo de referências distingue lei, regulamento, referência técnica e obrigação contratual em [fontes e aplicabilidade](fontes-e-aplicabilidade.md).

## Testes e ferramentas

O registro de comandos/resultados reais fica em [evidências](evidencias.md). Os testes Node cobrem cenários de identidade e negócio conforme os arquivos entregues; testes de navegador e auditorias só são considerados executados se constarem ali com resultado observado. Test doubles de pagamento verificam regras locais e não significam homologação junto ao provedor.

Ferramentas integradas à verificação: Node test runner, Playwright, axe-core, ESLint com `eslint-plugin-security`, Secretlint, auditoria npm e SBOM npm, além de revisão separada do código. Execuções, versões e resultados devem corresponder aos artefatos registrados em evidências. Semgrep/SonarQube, ZAP, Trivy, Gitleaks e Lighthouse exigem execução identificada; não declarar que foram usados apenas por estarem no briefing. Nenhuma ferramenta sozinha aprova o sistema.

Resultados consolidados recebidos na revisão final:

| Verificação | Resultado observado | Alcance |
| --- | --- | --- |
| Identidade e limites de senha | 13 testes aprovados em `tests/auth.test.mjs` | Sessão, CSRF, autorização, MFA, recuperação local e limite de trabalho; não comprova entrega SMTP. |
| Conteúdo jurídico configurado | 5 testes aprovados em `tests/config-legal.test.mjs` | Estrutura, limites e bloqueio técnico; não valida o mérito dos textos. |
| Regras comerciais | 31 testes aprovados em `tests/commerce.test.mjs` | Estoque, cotação, pedidos, propriedade, integração controlada e restauração local; não é sandbox externo. |
| SEO técnico | 6 testes aprovados em `tests/seo.test.mjs` | Escape de metadados/JSON-LD, CSP, canonical, produto indisponível e exclusão de páginas privadas da indexação/sitemap. |
| Suíte Node integrada | 55 testes aprovados, zero falhas; [saída TAP](tests.tap) | 13 de identidade, 5 de configuração jurídica, 31 comerciais e 6 de SEO, executados em aproximadamente 11,84 segundos. |
| Jornada no navegador | 6 cenários aprovados; [relatório Playwright](e2e.json) | Cadastro/endereço, sacola, pedido/cancelamento, administração, resposta perdida e larguras de 390 e 768 px. |
| Acessibilidade automática | Nenhuma violação axe nos estados selecionados da suíte aprovada | Desktop, checkout, administração, celular e tablet testados; não equivale a conformidade WCAG AA completa. |
| Dependências conhecidas | [Auditoria npm](audit.json) sem achados em todas as severidades, incluindo dependências de desenvolvimento | Retrato da consulta realizada, sujeito a novas divulgações. |
| Análise estática | [ESLint com plugin de segurança](sast.json): 35 arquivos, zero erros, 29 avisos | Avisos mantidos e triados; não foram desativadas regras para aprovar a verificação. Aviso estático não equivale automaticamente a vulnerabilidade. |
| Segredos | [Secretlint](secret-scan.json) sem mensagens no escopo executado | Código e configurações indicados pelo comando; não certifica histórico, host ou cofre de segredos. |
| Inventário | [SBOM CycloneDX](sbom.cdx.json) com 202 componentes | Inventário gerado; não é certificação de proveniência. |
| Catálogo sob carga local | 80 requisições, concorrência 8, zero falhas; p50 15,26 ms, p95 38,35 ms e máximo 43,38 ms | [Resultado](load-result.json) da máquina local com catálogo demonstrativo; não representa capacidade ou SLA de produção. |

Os resultados finais do runner e os comandos estão em [evidências](evidencias.md) e na consolidação gerada. A suíte de navegador foi repetida após integrar metadados, robots e sitemap à aplicação. Avisos estáticos são analisados nas notas de triagem, sem desabilitar regras de segurança para obter aprovação.

Triagens: [identidade/configuração](sast-auth-review.md), [comércio/pagamento/arquivos](sast-commerce-review.md) e [interface/SEO](sast-frontend-review.md). Os relatórios mantêm os avisos e explicam a origem das entradas, os controles encontrados e as limitações operacionais relevantes.

## Pendências e riscos residuais

| Pendência | Impacto / risco | Como encerrar |
| --- | --- | --- |
| Dados empresariais e catálogo real | Oferta sem identificação/características/preços comprovados | Responsável fornecer e validar dados, fotos, medidas, estoque, preço e direitos de uso. |
| Sandbox/produção de pagamento | Cobrança, atualização ou estorno não homologados | Credenciais por cofre, domínio de homologação autorizado, cenários do provedor e conciliação documentada. |
| Conciliação de resultado desconhecido/tardio | Pedido bloqueado ou cliente cobrado sem reserva | Homologar `reconciliation_required`/`payment_review`, atendimento e reembolso; implementar operação de conciliação segura. |
| SMTP e recuperação administrativa | Mensagens não entregues e recuperação operacional incompleta | Configurar serviço, comprovar entrega/falha/retry; aprovar recuperação de MFA e alertas. Não há outbox durável de e-mail. |
| Frete fixo sem transportadora/CEP | Cobertura e prazo podem ser prometidos incorretamente | Validar abrangência e custo ou integrar cotação/logística real; não exibir ETA fictícia. |
| Direitos e documentos jurídicos | Transparência/retenção/atendimento insuficientes | Revisão jurídica; processos do controlador e operadores; completar direitos dos titulares. |
| Hospedagem e backups | Perda/exposição de dados e indisponibilidade | TLS, segredos, ACL, disco/backup cifrado, monitoramento e ensaio completo de restauração. |
| Verificação independente e capacidade | Falhas não detectadas e escala desconhecida | Auditoria de aplicação/host, scanners, ASVS/WCAG, carga representativa e metas aprovadas. |
| Esquema e SQLite síncrono | Evolução e tráfego além do limite local | Migrações incrementais testadas, medir event loop e contenção; rever banco quando necessário. |
| Gestão administrativa | Permissões apenas cliente/admin; sem fluxo completo de recuperação/reautenticação sensível | Revisar papéis, segregação de funções, recuperação, MFA resistente a phishing e reautenticação conforme risco. |
| Indexação no domínio comercial | Metadados e controles locais verificados; descoberta por buscadores não comprovada | Conferir domínio/canonical, catálogo real, sitemap e dados estruturados no ambiente final; habilitar indexação somente após aprovação comercial. |

## Checklist de lançamento

- [ ] Todos os requisitos essenciais classificados com evidência, sem grupos amplos indevidamente marcados como concluídos.
- [ ] Nenhum dado/conta de demonstração no ambiente comercial; catálogo e imagens reais aprovados.
- [ ] Identificação da empresa, contatos, oferta, custos e políticas aprovados pela responsável/jurídico.
- [ ] Pagamentos de teste, recusas, duplicidade, falhas, aprovação tardia e estornos homologados.
- [ ] Frete/abrangência/prazos e atendimento operacionalmente comprovados.
- [ ] SMTP, MFA, recuperação, autorização e revogação verificados no ambiente final.
- [ ] Vulnerabilidades críticas/altas conhecidas tratadas; ASVS, scanners e auditoria externa registrados.
- [ ] WCAG/teclado/leitor/zoom e desktop/tablet/celular verificados.
- [ ] TLS/CSP/cookies/segredos/ACL/disco e logs conferidos no host final.
- [ ] Backup externo cifrado, restauração completa, conciliação e rollback ensaiados.
- [ ] Monitoramento, alertas, responsáveis, manutenção e incidente definidos.
- [ ] Capacidade e limites medidos para uso esperado; CI/repositório protegidos.
- [ ] Autorização explícita para a implantação específica recebida.

Critério de aceite desta etapa: material local revisável e testável, com limites transparentes. A aprovação comercial exige encerrar as pendências; não há promessa de segurança absoluta nem de disponibilidade não medida.
