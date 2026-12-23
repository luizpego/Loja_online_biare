# Matriz de rastreabilidade

Base: briefing de 26 seções entregue pelo usuário. Estado em 23/12/2026. A tabela agrupa requisitos correlatos para orientar revisão; não constitui certificação nem avaliação completa de cada critério ASVS/WCAG. A lista de evidências executadas é mantida separadamente em [evidencias.md](evidencias.md); a presença de código ou de um teste não significa aprovação.

Estados: **AV** = atendido e verificado no escopo da evidência indicada; **PA** = parcialmente atendido; **NA** = não atendido; **NAP** = não aplicável ao desenho atual; **VE** = dependente de validação externa. Um grupo só é AV se todas as suas partes possuírem evidência; por isso os grupos amplos permanecem PA/VE.

## Seções do briefing

| ID | Requisitos agrupados | Implementação / documentação | Verificação e resultado |
| --- | --- | --- | --- |
| 1 | Analisar existente, planejar, implementar e validar loja real | Pasta inicialmente vazia; `src/`, `public/`, documentação e decisões em `arquitetura.md` | **PA**: aplicação local; homologação comercial e infraestrutura ausentes. |
| 2 | Marca, minimalismo, consistência, estados, responsividade, Nielsen e WCAG AA | `public/`; fontes oficiais; seção de UX abaixo | **PA**: exige QA de navegador, teclado/leitor e auditoria AA completa. |
| 3 | Vitrine, categorias/subcategorias, busca/filtro, produto/galeria/variante, estoque, sacola | `commerce.mjs`, esquema e `public/` | **PA**: testes de API e navegador devem constar em evidências; catálogo real pendente. |
| 3a | Cadastro, login, recuperação, perfil e endereços | `auth.mjs`, `security.mjs`, `db.mjs`, `tests/auth.test.mjs` | **PA**: SMTP real e verificação de e-mail não homologados; verificação de e-mail não implementada. |
| 3b | Checkout, histórico, detalhe, acompanhamento, cancelamento/devolução, contato | `commerce.mjs`, `payments.mjs`, interface | **PA/VE**: fluxos locais; depende de serviços e políticas reais. |
| 4 | Produtos, imagens, categorias, variações, preços, estoque, cupons e desativação | `commerce.mjs`, `media.mjs`, painel | **PA**: API presente; validar todas as operações do painel e regras comerciais. |
| 4a | Pedidos, clientes, relatórios, notificações, permissões e auditoria | Rotas `/admin/*`, trilhas append-only, MFA | **PA**: relatório básico; papel binário; gestão de privilégios só por bootstrap local; trilha externa pendente. |
| 5 | Notificação persistente, leitura e linha do tempo real com estados alternativos | `notifications`, `notification_reads`, `order_events`; máquina de estados | **PA**: sem transportadora ou e-mail de novo pedido homologado; não há ETA inventada. |
| 6 | Checkout hospedado, Pix/cartão, valor servidor, assinatura, idempotência, conciliação e estorno | `payments.mjs`, regras comerciais e testes | **PA/VE**: adaptador sem credenciais; sandbox externo não executado; conciliação manual e aprovação tardia exigem operação. |
| 7 | Integridade, índices, transações, concorrência, reservas e histórico | `db.mjs`, `commerce-schema.mjs`, `commerce.mjs`, testes | **PA**: esquema inicial versionado; não há framework completo de migração de evolução; capacidade não homologada. |
| 8 | Modularidade, validação, controle de versão, testes e CI | Módulos por domínio, Zod, lockfile, `.github/workflows/ci.yml`; testes, SAST, segredos, auditoria e SBOM configurados | **PA**: arquivo CI entregue; execução hospedada e proteção de repositório pendentes. |
| 9 | Nomes claros, responsabilidades, sem segredos fixos, comentários e código sustentável | Revisão de `src/`, variáveis e scripts | **PA**: qualidade exige revisão continuada; não concluir apenas por ausência de erro no teste. |
| 10 | Referências oficiais e aplicabilidade | `fontes-e-aplicabilidade.md` | **PA/VE**: pesquisa registrada; ASVS L2, ISO integral e escopo PCI não certificados/verificados integralmente. |
| 11 | STRIDE com ativos, fronteiras, abuso e risco | `modelo-de-ameacas.md` | **PA**: modelo técnico local; revisar com infraestrutura e integrações reais. |
| 12 | Revisão frontend/backend/banco/APIs/dependências/host e classes de vulnerabilidade | Testes negativos, validações, ESLint com plugin de segurança, Secretlint e revisão separada; relatórios locais em `docs/` | **PA**: resultados e triagens em evidências; DAST de ambiente, infraestrutura e auditoria externa não concluídos. |
| 13 | Senhas, sessão, autorização, limites, recuperação, MFA e revogação | `src/auth.mjs`, `src/security.mjs`, `src/config.mjs`, testes; semáforo de trabalho de senha | **PA**: MFA e controles no backend; recuperação administrativa, verificação de e-mail e SMTP operacional pendentes. |
| 14 | Arquivos: tipo real, tamanho/pixels, nomes, metadados, isolamento | `media.mjs`, Sharp/Multer | **PA**: testes inválidos e limites documentáveis; antivírus/quotas e configuração de host não homologados. |
| 15 | Inventário, minimização, bases legais, direitos, retenção, proteção e incidentes | `privacidade-operacional.md`, autorização e dados privados | **PA/VE**: política/contratos/retenção e todos os direitos não automatizados; depende da empresa/jurídico. |
| 16 | CDC, decreto, Marco Civil, dados empresa, custos, políticas e arrependimento | `config.mjs` carrega `LEGAL_CONTENT_PATH`; `commerce.mjs` exige `legal.ready`; `info.js` exibe textos/versões; fontes oficiais | **PA/VE**: gate técnico verificado em `config-legal.test.mjs` e suíte comercial; dados, textos reais e mérito jurídico continuam dependentes da empresa. |
| 17 | TLS/headers/CSP/CORS/segredos/ambientes/host/backups/rollback | `security.mjs`, `config.mjs`, scripts e `operacao.md` | **PA/VE**: sem hospedagem, certificado, disco cifrado, alertas e restauração operacional homologados. |
| 18 | Dependências controladas, auditoria, integridade, SBOM e CI | `package-lock.json`, auditoria npm, `docs/sbom.cdx.json`, Secretlint e CI | **PA**: resultados reais em evidências; revisão de proveniência e pipeline operacional pendentes. |
| 19 | Imagens/paginação/SQL/cache/performance e carga | Regravação de imagem, índices, páginas e limites | **PA**: não há capacidade/SLA ou Core Web Vitals homologados. |
| 20 | URLs, metadados, semântica, sitemap/robots/canonical/estruturados/404/privacidade | `src/seo.mjs`, `src/app.mjs`, `public/`, `tests/seo.test.mjs` | **PA** no grupo: seis testes SEO locais aprovados e suíte de navegador integrada repetida; domínio/catalogação real e descoberta por buscadores dependem do ambiente final. |
| 21 | Testes funcionais, concorrência, segurança, acessibilidade, carga e restauração | `tests/`, `tests/browser/store.spec.mjs`, axe-core, `scripts/load-check.mjs` e evidências | **PA**: escopo e resultados locais em evidências; auditoria completa e ambiente final continuam pendentes. |
| 22 | Monitoramento, alertas, manutenção, backups e incidentes | `operacao.md`, logs/auditoria, scripts | **PA/VE**: ferramentas/provedores, frequência e responsáveis não definidos. |
| 23 | README, instalação, arquitetura, banco, API, regras, integrações e operação | README e `docs/` | **PA**: documentação entregue, revisar conforme implementação/testes evoluírem. |
| 24 | Segunda revisão crítica e reexecução | Revisão separada dos módulos e correções reportadas em evidências | **PA**: revisão assistida não equivale a auditoria externa; ferramentas faltantes explícitas. |
| 25 | Relatório, evidência, fontes, limitações e matriz | `relatorio-tecnico.md`, esta matriz e evidências | **PA**: resultado limitado ao que foi observável; não há relatório de certificação. |
| 26 | Sem publicação/autorização implícita, sem simular produção, sem resultados inventados | Demonstração explícita, integração não configurada bloqueada, checklist de lançamento | **PA**: entrega local não aprovada para produção; requisitos essenciais dependentes permanecem abertos. |

## Casos críticos de rastreabilidade

| Requisito | Código principal | Evidência automatizada a consultar | Estado / alcance |
| --- | --- | --- | --- |
| Cliente não obtém privilégio administrativo | `src/auth.mjs`, `src/security.mjs` | Testes de cadastro/perfil/papel e MFA em `tests/auth.test.mjs`; execução em evidências | **AV** nos casos locais registrados; não equivale a auditoria completa de todas as rotas futuras. |
| Pedido/endereço de terceiro inacessível | `commerce.mjs`, `auth.mjs` | Duas contas, tentativa de leitura/exclusão cruzada; suítes auth/comércio | **AV** nos casos locais registrados; validar toda rota nova. |
| Total/preço/cupom não controlado pelo navegador | `quoteCart`, `placeOrder` em `src/commerce.mjs` | Rejeição de campos adulterados, recálculo e limites em `tests/commerce.test.mjs` | **AV** no cálculo local registrado; homologação do provedor externa permanece aberta. |
| Valor revisado não muda silenciosamente antes do pedido | `placeOrder`, `expectedTotalCents` | Preço/frete alterados retornam `409 QUOTE_CHANGED` sem pedido, estoque ou notificação; testes comerciais | **AV** na precondição local registrada; interface exige nova revisão. |
| Última unidade vendida no máximo uma vez | Transação + `UPDATE stock>=quantity` | Teste com dois workers/conexões independentes em `tests/commerce.test.mjs` | **AV** na disputa local registrada de dois compradores; não é teste de capacidade. |
| Retry de pedido não duplica reserva/venda | Chave única usuário/idempotência, fingerprint, consulta autenticada de tentativa e `public/checkout-attempt.js` | Repetição, conteúdo conflitante e consulta por proprietário; cenário de resposta perdida no teste de navegador | **AV** nos casos locais registrados; consultar o resultado final em evidências para cada cenário. |
| Páginas jurídicas provisórias não liberam comércio real | `src/config.mjs`, `src/commerce.mjs`, `public/info.js` | `tests/config-legal.test.mjs` e caso de checkout na suíte comercial | **AV** no bloqueio de configuração registrado; conteúdo/aprovação reais exigem responsável e revisão jurídica. |
| Webhook falso/repetido não aprova indevidamente | `validateWebhookSignature`, `applyProviderPayment` | Assinatura, validade, valor/moeda/mode e deduplicação | **PA**; testes de unidade não substituem webhook real sandbox. |
| Pagamento tardio não envia produto sem reserva | `payment_review` | Expiração/liberação seguida de aprovação | **PA**; conciliação/reembolso exige operador. |
| Upload inválido/hostil não é publicado cru | `media.mjs` | Bytes inválidos, limites e imagem regravada | **PA**; host e bibliotecas precisam manutenção. |
| Recuperação de senha temporária e de uso único | `src/auth.mjs` | Token controlado, uso único e revogação em `tests/auth.test.mjs` | **AV** na regra local registrada; entrega SMTP real não verificada. |
| Trabalho de senha simultâneo limitado | `boundedPasswordWork` em `src/auth.mjs` | Teste de quatro logins simultâneos, com dois processados e dois recusados por `AUTH_BUSY`; suíte de identidade consolidada em evidências | **AV** no caso local registrado; não mede capacidade nem substitui proteção de borda. |
| SEO público com proteção das páginas privadas | `src/seo.mjs`, rotas robots/sitemap em `src/app.mjs`, atualização de canonical em `public/app.js` | Seis testes em `tests/seo.test.mjs`; suíte integrada Node 55/55 e seis cenários Playwright após integração | **AV** nos controles locais: escape/CSP, BRL real do banco, noindex privado e sitemap público. Indexação comercial e critérios de buscadores continuam **VE**. |
| Backup restaura dados sem violar integridade | Scripts de backup/restauração | Escrita WAL + cópia + integrity/foreign key check | **PA**; não inclui desastre completo do host/chaves/imagens. |

## Nielsen e WCAG: plano de verificação

| Princípio / critérios aplicáveis | Implementação esperada | Evidência necessária |
| --- | --- | --- |
| Estado visível | Carregamento, erro, atualização da sacola e etapas do pedido | Navegação e leitor de tela; região de status quando aplicável. |
| Linguagem familiar e consistência | Português, nomes de etapa, BRL, botões/formulários consistentes | Revisão das jornadas e teste com usuários. |
| Controle/liberdade e prevenção | Editar/remover sacola, voltar, confirmar operações críticas | Teste de teclado e fluxo sem perda inadvertida. |
| Reconhecimento e eficiência | Filtros visíveis, resumo da compra e endereço salvo | Teste de catálogo e checkout. |
| Minimalismo | Hierarquia, contraste e informações essenciais | Revisão visual em larguras distintas. |
| Erro e ajuda | Mensagem vinculada ao campo e orientação clara | Critérios WCAG 3.3.x; erro não pode depender só de cor. |
| Teclado e foco | Ordem lógica, foco visível, sem bloqueio e alvo adequado | WCAG 2.1.1, 2.4.3, 2.4.7, 2.4.11, 2.5.8. |
| Semântica e apresentação | Nome/role/value, alt, contraste, zoom e reflow | WCAG 1.1.1, 1.3.1, 1.4.3, 1.4.10, 1.4.11, 4.1.2; scanner + teste manual. |

Listar critérios não afirma que todos passaram. Leitor de tela, zoom de 200–400%, contraste e uso com tecnologias assistivas precisam de verificação humana.
