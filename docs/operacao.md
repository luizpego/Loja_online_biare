# Operação, integrações e implantação

## Ambientes

Desenvolvimento usa origem HTTP de loopback e pode carregar seed explícito de demonstração. Testes usam banco isolado. Produção exige `NODE_ENV=production`, `DEMO_MODE=false`, origem HTTPS e chave de proteção de TOTP; a configuração deve falhar quando faltar requisito obrigatório. Variável configurada não comprova que o serviço responde corretamente.

Para a demonstração entregue, `npm run demo` usa `.env.demo` e mantém `data/demo.sqlite` separado da configuração própria em `.env`. O inicializador [INICIAR-DEMONSTRACAO.cmd](../INICIAR-DEMONSTRACAO.cmd) executa o mesmo fluxo no Windows. Ele não cria uma conta administrativa padrão. Para criar o administrador dessa demonstração, execute `npm run demo:admin`, atalho para `node --env-file=.env.demo scripts/create-admin.mjs`. `npm run admin:create` usa `.env`; não misturar bancos ou chaves entre os dois ambientes.

Não publicar esta entrega sem autorização explícita. A opção de produção não constitui aprovação para lançamento. Revise a [rastreabilidade](rastreabilidade.md) e o [relatório](relatorio-tecnico.md) antes de remover qualquer bloqueio.

## Documentos comerciais aprovados

O checkout real exige `config.legal.ready`, além de identificação da empresa, pagamento e frete. Esse estado só é obtido pelo carregamento válido de `LEGAL_CONTENT_PATH`. Sem a variável, o catálogo continua disponível e o checkout comercial permanece fechado. Um caminho informado com arquivo inválido impede a inicialização; não há fallback silencioso para venda com texto provisório.

A responsável pela empresa deve fornecer um arquivo JSON local, UTF-8, de até 256 KB, fora da pasta pública, com estes campos exatos:

| Campo | Conteúdo obrigatório |
| --- | --- |
| `status` | Literal `approved`, atribuído somente após aprovação real dos textos. |
| `approvedBy` | Nome da pessoa responsável que aprovou, de 2 a 200 caracteres; não inventar pessoa/aprovação. |
| `approvedAt` | Data/hora real em ISO 8601 com fuso horário. |
| `documents.privacy.version` e `.text` | Identificador de versão de 1 a 100 caracteres e política aprovada em texto simples de 100 a 50.000 caracteres. |
| `documents.terms.version` e `.text` | Versão e termos reais, com os mesmos limites. |
| `documents.returns.version` e `.text` | Versão e regras/procedimentos reais de trocas/devoluções, com os mesmos limites. |

Campos extras são recusados. Texto é normalizado para quebras de linha e não admite caracteres de controle perigosos. Tags não são executadas: a interface escapa o conteúdo e mostra texto simples, com parágrafos. `/api/shop` expõe apenas as versões e os textos aprovados; `approvedBy` não é exposto publicamente. O arquivo operacional continua sensível por conter identificação da responsável e deve ter ACL adequada.

Não há arquivo pré-aprovado nesta entrega. Escrever `approved` não prova revisão por advogado ou conformidade: a responsável deve realmente aprovar o conteúdo e manter evidência da revisão. O bloqueio verifica presença, forma e publicação de conteúdo aprovado, não o mérito jurídico. Alterações exigem nova versão/revisão e reinício com o arquivo validado.

## Segredos e contas

Use cofre de segredos da hospedagem para `ENCRYPTION_KEY`, credenciais SMTP e Mercado Pago. A chave de TOTP tem 32 bytes aleatórios codificados em base64 e deve ser gerada por ferramenta estabelecida. Não usar chave de exemplo. Nunca gravar esses valores no código, Git, comandos visíveis em histórico compartilhado ou relatório de teste.

Em desenvolvimento, na ausência de chave configurada, a aplicação pode criar arquivo de chave junto ao banco. Verifique ACL do Windows: um modo POSIX solicitado pelo Node não substitui revisão das permissões herdadas. Produção deve injetar a chave pelo ambiente, com cópia de recuperação protegida separadamente do banco.

Crie administradores pelo comando `npm run admin:create`, em terminal privado. O bootstrap confirma o TOTP antes de persistir a conta. Não há senha padrão. A recuperação administrativa de MFA por operação offline controlada ainda precisa de procedimento aprovado; não apagar o segredo manualmente no banco sem revisão e registro. Administradores não devem ler hashes de senha ou segredos na interface.

As operações que verificam ou criam hashes compartilham um limite de dois trabalhos simultâneos por processo e não mantêm uma fila sem limite. A liberação ocorre quando o trabalho termina, mesmo se o cliente desconectar. `429 AUTH_BUSY` pede nova tentativa depois de alguns segundos. A proteção limita um vetor de pressão sobre memória, mas não substitui limite de conexões, monitoramento e teste de capacidade no host.

## E-mail

Configure host, porta, TLS, usuário, senha e remetente SMTP. Valide autenticação do domínio, entrega e respostas a falha em um ambiente de teste. Porta 587 deve usar STARTTLS; porta 465 usa TLS desde a conexão conforme o provedor. A recuperação de senha não deve informar se um e-mail existe. Não registrar URL/token completo em logs.

Sem SMTP não há envio real; testar o retorno de indisponibilidade é diferente de comprovar entrega. Notificações administrativas persistentes ficam no banco; e-mail adicional de novo pedido exige confirmação de implementação e entrega, sem presumir que a integração SMTP de recuperação o inclui.

## Mercado Pago

O adaptador usa Checkout Pro por preferências. Credenciais, cadastro comercial e contratação não foram fornecidos. A integração externa e o sandbox do provedor continuam pendentes até execução com a aplicação autorizada. `PAYMENT_MODE=sandbox` é o padrão; `live` é explícito. O modo demonstração sempre bloqueia pagamentos externos, mesmo com credenciais. Produção com token exige modo `live`; para homologar o sandbox, use ambiente separado com dados de teste e sem clientes reais.

1. Criar/configurar a aplicação na conta da empresa e separar teste/produção. Usar o fluxo de Checkout Pro compatível com o adaptador entregue.
2. Injetar access token e segredo de webhook por canal privado. Não inferir ambiente somente pelo prefixo do token: conferir a configuração e o recurso retornado pelo provedor.
3. Configurar origem HTTPS e endereço do webhook implementado, acessível ao provedor em ambiente de homologação autorizado.
4. Usar contas/meios de teste segundo a documentação oficial, sem cobrança real. Verificar Pix/cartão conforme disponibilidade na conta. O adaptador por preferências deve ser homologado com a documentação desse fluxo; a plataforma também oferece um fluxo mais recente baseado em Orders, não implementado aqui.
5. Comprovar criação, reenvio, falha de rede, assinatura inválida/expirada, repetição, recusa, valor/moeda incorretos, pagamento tardio, cancelamento e reembolso. Guardar IDs de teste e evidência redigida, nunca credenciais ou cartão completo.
6. Conferir pedidos contra o painel/API do provedor. O retorno do navegador é somente navegação, não confirmação financeira.

Quando a criação de checkout tiver resultado desconhecido, a intenção fica em `reconciliation_required` e a aplicação impede retry automático. O operador precisa consultar o provedor e resolver o vínculo; não foi implementado um painel completo de conciliação/reprocessamento. Aprovação após reserva expirada vai para `payment_review` e não autoriza despacho. O pedido de estorno usa idempotência e só fica estornado após confirmação do provedor; falha de resposta também exige conciliação. Esses caminhos são bloqueios para lançamento até a homologação e operação estarem comprovadas.

Documentação: [notificações](https://www.mercadopago.com.br/developers/pt/docs/loja-integrada/additional-content/your-integrations/notifications/webhooks) e [compras de teste do fluxo por preferências](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases).

## Frete e entrega

Não foi contratado/integrado serviço de transportadora. `SHIPPING_ENABLED` e `SHIPPING_FLAT_CENTS` permitem uma regra fixa somente após validação comercial da abrangência, custos e operação. Uma taxa fixa habilitada não calcula prazo nem acompanha transportadora. Se a cobertura depender do CEP, implementar a regra ou integração antes da venda; não cobrar taxa global como se comprovasse cobertura nacional.

Código e previsão de entrega devem ser dados reais registrados por operador autorizado. Nenhum estado visual deve fabricar movimentação da encomenda. Definir responsáveis por preparar, despachar, registrar rastreio e atender atrasos/devoluções.

## Backup e restauração

O banco SQLite, seus arquivos de journal quando aplicável, imagens e chave de proteção pertencem ao estado privado. **Não copiar apenas o arquivo principal durante escrita ativa** como estratégia de backup. O script usa `VACUUM INTO` para cópia consistente do banco, incluindo transações confirmadas no WAL. Execute e valide a saída:

```powershell
npm run backup
```

Para restaurar o banco em um arquivo novo, o script abaixo verifica integridade e chaves estrangeiras e recusa sobrescrever destino existente:

```powershell
node scripts/restore-backup.mjs backups/arquivo.sqlite data/restauracao.sqlite
```

Substitua o nome de origem por um backup real, mantendo o destino novo e dentro do diretório privado planejado. O script não ativa automaticamente esse arquivo como banco da aplicação.

O backup lógico/online do banco não inclui automaticamente imagens e segredos externos. Copie esses componentes por mecanismo consistente e protegido, conforme o inventário. A saída local não é cifrada automaticamente: armazenar em volume/cópia com criptografia, ACL restrita e destino separado. Definir frequência, retenção, RPO e RTO com a empresa; não há SLA inventado.

Procedimento de restauração a homologar:

1. Parar o serviço em janela autorizada e impedir novas cobranças/pedidos. Preservar uma cópia da instância afetada.
2. Restaurar em diretório privado novo, com o mesmo Node e código compatível com o esquema do backup. Nunca sobrescrever a única cópia de produção.
3. Repor a chave de TOTP correspondente e as imagens. Revisar proprietário/ACL e segredos do ambiente.
4. Abrir a cópia e executar verificações de integridade/referências; confirmar contagens e amostras de pedidos/totais. Não executar seed.
5. Revogar sessões antigas, verificar MFA, endereços e histórico. Conciliar pagamentos posteriores ao backup antes de liberar operação.
6. Realizar teste de compra no ambiente de homologação e registrar duração/resultado. Só então planejar o corte com autorização.

O comando de backup existir não comprova restauração. Manter registro periódico de ensaio completo, incluindo imagens/chave e conciliação financeira.

## Reserva e manutenção

Agendar `npm run stock:expire` no host e alertar falhas. As reservas iniciais expiram em 30 minutos; harmonizar esse período com os meios de pagamento antes do lançamento. O mesmo runtime e ambiente devem ser usados. Não inventar comando remoto de agendamento sem conhecer a hospedagem. Monitorar reservas vencidas, pedidos pendentes antigos e pagamentos sem conciliação.

Usar um único processo de aplicação e armazenamento local durável nesta arquitetura. Não executar em função efêmera nem montar banco em NFS/SMB. Aumentar instâncias exige revisão de banco, limite de taxa, jobs e locking. O uso de SQLite síncrono requer medição do event loop e volume antes de prometer capacidade.

Se a resposta de registro de pedido se perder, a interface preserva uma tentativa vinculada ao usuário no armazenamento de sessão do navegador. Ela consulta `GET /api/orders/attempt/:key` e apresenta o pedido encontrado. Uma tentativa ainda não localizada só é retomada com a chave e o conteúdo originais, incluindo total revisado; não gerar uma nova chave para contornar falha de rede. Essa recuperação de pedido não concilia automaticamente um pagamento com resultado desconhecido no provedor.

## Implantação e rollback

### Indexação e metadados

`src/seo.mjs` produz metadados e canonical por rota pública, além de dados estruturados de produto extraídos do banco. Em demonstração, os dados estruturados de produto não são publicados como oferta. O JSON-LD real é escapado e recebe autorização CSP para seus bytes exatos, preservando as demais diretivas. Não há avaliações, prazo ou condições de entrega inventados nesses dados.

`SEO_INDEXING_ENABLED=false` é o padrão. A indexação pública só é habilitada quando a variável é `true`, o processo está em produção, a demonstração está desativada e os documentos aprovados estão carregados. Antes disso, robots bloqueia rastreamento, as páginas recebem noindex e o sitemap fica vazio. Mesmo quando habilitada, conta, pedidos, sacola, checkout e administração permanecem privados/sem indexação; resultados de busca e filtros adicionais também recebem noindex. Isso complementa a autorização, sem usar robots como proteção de acesso.

Conferir origin/canonical, metadados, URLs das fotos e conteúdo real no domínio autorizado antes de habilitar a variável. Testes locais não comprovam que buscadores indexaram o catálogo nem que todos os critérios comerciais de dados estruturados foram homologados.

### Publicação e recuperação

Antes de uma implantação aprovada: criar release imutável e backup verificado; usar usuário de sistema sem privilégio administrativo; proteger disco e diretórios; instalar com `npm ci --omit=dev`; configurar segredos; verificar esquema em cópia; usar supervisor de processo e TLS no proxy; servir somente os diretórios públicos esperados. O aplicativo não emite certificados HTTPS por si só.

Configurar HSTS somente com HTTPS válido e escopo consciente. Conferir CSP e cookies pelo navegador; não liberar `unsafe-inline` para contornar falhas. Restringir origem, headers encaminhados e acesso direto ao processo. `TRUST_PROXY=false` é o padrão; a configuração aceita `loopback` para proxy TLS no mesmo host. Nesse caso, o proxy deve sobrescrever `X-Forwarded-For` e o processo só aceitar conexão local. Não usar confiança irrestrita nem repassar valor arbitrário do cliente, pois isso compromete IP/limites.

Rollback de código exige versão compatível com o esquema em uso. Migração destrutiva não se desfaz apenas voltando o commit. Se restauração for necessária, parar as escritas, preservar evidência e conciliar pagamentos/pedidos desde o backup. Não repetir cobranças como parte do rollback.

## Monitoramento e cadeia de fornecimento

Monitorar disponibilidade HTTP, erros, espaço em disco, backup/job, autenticação administrativa, rejeições de webhook e divergência de pagamento. Ainda faltam provedor, alertas, responsáveis e ensaio de incidente. Não registrar senhas, tokens, segredos TOTP, endereços completos ou payload financeiro desnecessário.

Manter `package-lock.json`, usar `npm ci` e revisar atualizações antes de instalar. Rodar auditoria de dependências e gerar SBOM com `npm sbom --sbom-format=cyclonedx`. A CI entregue executa testes Node, ESLint com plugin de segurança, Secretlint, auditoria npm e geração de SBOM; fixa Actions por commit. Os commits foram conferidos nas releases oficiais de [checkout](https://github.com/actions/checkout/releases/tag/v7.0.1) e [setup-node](https://github.com/actions/setup-node/releases/tag/v7.2.0). A CI ainda precisa ser executada em um repositório hospedado com proteção de branch/revisão; não recebeu segredos de produção. O arquivo atual não executa testes de navegador em Linux nem presume que Edge esteja instalado nesse runner.

`npm run sast` executa ESLint e `eslint-plugin-security`; `npm run secrets:check` executa Secretlint. Consulte os relatórios brutos e as notas de triagem: um aviso estático precisa de análise do fluxo de dados, e uma execução sem achados não comprova ausência de vulnerabilidades. Resultados finais observados ficam em [evidências](evidencias.md). Semgrep/SonarQube, ZAP, Trivy, Gitleaks e Lighthouse não devem ser declarados executados sem saída própria. DAST, infraestrutura e auditoria externa ainda dependem de escopo e ambiente autorizados.
