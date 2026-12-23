# API HTTP

Base: `/api`, mesma origem da interface. Respostas JSON. Valores monetários em centavos BRL; horários em ISO 8601 quando registrados. Não enviar informações de cartão.

Primeiro obtenha `GET /api/session`, que cria/consulta a sessão e retorna `csrfToken`. Envie `X-CSRF-Token` e cookie da sessão em operações de alteração. Após autenticação, atualize o token de CSRF com nova chamada de sessão. Cabeçalho `Origin` deve corresponder à configuração da loja. Webhook possui autenticação própria do provedor.

Erros públicos usam `{ "error": "Mensagem", "code": "codigo_opcional" }`. Os códigos HTTP distinguem entrada inválida (400), autenticação (401), permissão/CSRF (403), recurso indisponível (404), conflito de negócio (409), limite de requisições (429) e integração não configurada/indisponível (503). Confirmar detalhes no código antes de criar consumidor externo.

## Vitrine e sacola

| Método e rota | Entrada / resposta | Acesso |
| --- | --- | --- |
| `GET /shop` | Configuração pública da empresa, demonstração, disponibilidade do checkout, `legalReady` e `legalDocuments` com versões/textos aprovados ou `null` | Público; não expõe credenciais ou identidade da pessoa que aprovou os documentos. |
| `GET /products` | `q`, `category`, `size`, `color`, `sort`, `page`; retorna `products`, paginação, `categories` e `facets:{sizes,colors}` do catálogo ativo com estoque | Público. |
| `GET /products/:slug` | Produto, imagens, variantes e disponibilidade | Público; produto inativo não é oferta. |
| `POST /cart/quote` | `{items:[{variantId,quantity}],coupon?}`; retorna itens e totais calculados | CSRF; nenhum total do cliente é aceito como preço. |

Ordenação prevista: `newest`, `price-asc`, `price-desc`. O retorno público de produto contém `id`, `slug`, `name`, `description`, `category`, `priceCents`, `compareAtCents`, `images`, `variants` e destaque. A disponibilidade é um retrato e deve ser validada novamente no pedido.

## Identidade e dados do cliente

| Método e rota | Campos / comportamento |
| --- | --- |
| `GET /session` | `{user,csrfToken,demoMode,mfaVerified}`; usuário público não inclui hash de senha ou segredo MFA. |
| `POST /auth/register` | `{name,email,password}`; resposta genérica, sem conceder administração. |
| `POST /auth/login` | `{email,password,totp?}`; rotaciona sessão. Administração exige TOTP. |
| `POST /auth/logout` | Revoga sessão atual. |
| `POST /auth/forgot-password` | `{email}`; resposta genérica; envio depende de SMTP configurado. |
| `POST /auth/reset-password` | `{token,password}`; token temporário de uso único e revogação das sessões afetadas. |
| `POST /auth/revoke-sessions` | `{password}`; confirma a senha e encerra todas as sessões da conta, inclusive a atual. |
| `GET /profile`, `PATCH /profile` | Perfil próprio; alteração limitada aos campos permitidos. |
| `GET /addresses`, `POST /addresses` | Endereços próprios; criação com destinatário, CEP, logradouro, número, bairro, cidade e UF. |
| `PATCH /addresses/:id` | Edição completa de endereço próprio com os mesmos campos da criação. |
| `DELETE /addresses/:id` | Exclusão apenas de endereço próprio; responde 204 sem corpo; pedidos guardam snapshot independente. |

Endereço: `label`, `recipient`, `postalCode`, `street`, `number`, `complement`, `neighborhood`, `city`, `state`. Não enviar `userId` para escolher o proprietário; o servidor usa a sessão.

Cadastro, login, confirmação de recuperação e revogação compartilham o limite de dois trabalhos de senha simultâneos por processo. Excesso retorna `429 AUTH_BUSY`, sem colocar mais hashes em fila. Os limites de tentativas por IP/conta e o limite geral continuam aplicáveis. Uma sessão expirada pode invalidar o CSRF: obter nova sessão e exigir nova ação do usuário; não repetir automaticamente a criação de pedido.

## Pedidos

| Método e rota | Regra |
| --- | --- |
| `POST /orders` | `{items,coupon?,addressId,expectedTotalCents,idempotencyKey}`; autenticação, cálculo e reserva transacional. `expectedTotalCents` é precondição da revisão: divergência com total recalculado retorna `409 QUOTE_CHANGED` sem reservar estoque/criar pedido. O valor do cliente nunca define o preço. |
| `GET /orders` | Somente pedidos do comprador autenticado. |
| `GET /orders/attempt/:key` | Consulta a tentativa pelo usuário autenticado e chave de idempotência; retorna `{order}` se já registrada. Ausente ou de terceiro: 404; chave inválida: 400. Não cria pedido nem altera estoque. |
| `GET /orders/:id` | Detalhe próprio com itens e eventos. |
| `POST /orders/:id/payment` | Cria/recupera checkout hospedado; retorna URL validada ou erro explícito. |
| `POST /orders/:id/cancel` | Solicita/cancela conforme estado permitido; não equivale a estorno de pagamento aprovado. |
| `POST /orders/:id/return` | Solicitação de devolução condicionada ao estado e atendimento. |
| `POST /payments/webhook` | Autenticação específica do provedor, consulta do recurso e atualização financeira controlada; não usa sessão de cliente. |

Idempotência é por usuário e operação: guardar uma chave imprevisível para a tentativa de criação e reutilizar somente na repetição do mesmo conteúdo. Não gerar chave nova a cada retry de rede.

Se a resposta de criação for perdida, consultar `/orders/attempt/:key` antes de iniciar outra tentativa. Um pedido encontrado deve ser apresentado como o resultado anterior, sem nova reserva. A consulta não pode procurar a chave fora do usuário da sessão. Não interpretar timeout como prova de que o pedido não foi criado.

A interface guarda a tentativa pendente em `sessionStorage`, separada da sacola, e recupera o pedido sem gerar nova chave. Quando não localiza o resultado, permite retomar a confirmação original; itens ou endereço de uma compra diferente não reutilizam a chave anterior. `409 QUOTE_CHANGED` exige nova revisão do resumo.

## Administração

Todas as rotas `/admin/*` exigem papel administrativo e sessão com MFA validado no backend. Ler o HTML de `/admin` não concede acesso à API. Alterações exigem CSRF e eventos relevantes são auditados.

| Rotas | Finalidade |
| --- | --- |
| `GET /admin/summary` | Indicadores calculados dos registros existentes. |
| `/admin/products`, `/admin/products/:id` | Cadastro/edição/desativação e variantes; sem apagar histórico de pedidos. |
| `/admin/categories` | Categorias e hierarquia. |
| `/admin/coupons` | Percentual, mínimo, validade, uso e desativação. |
| `GET /admin/orders`, `POST /admin/orders/:id/status` | Lista e transições autorizadas; rastreamento apenas quando real. |
| `POST /admin/orders/:id/refund` | Solicitação de estorno, com confirmação explícita e idempotência; resultado depende do provedor. |
| `/admin/notifications`, `/admin/notifications/:id/read` | Central persistente e marcação de leitura. |
| `GET /admin/audit` | Consulta da trilha; não há edição/exclusão. |
| `GET /admin/customers` | Dados necessários ao atendimento; sem credenciais. |
| `POST /admin/images` | Upload multipart de imagem, submetido a limites e regravação. |
| `PATCH /admin/users/:id/role` | Retorna 403; elevação pelo navegador desativada, usar bootstrap local controlado. |

O contrato definitivo é o conjunto de rotas implementado, coberto pelos testes. Esta API é interna à loja; não possui garantia de compatibilidade para integrações externas versionadas.
