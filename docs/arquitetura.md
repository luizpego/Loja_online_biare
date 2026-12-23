# Arquitetura e regras de negócio

## Decisões

O diretório inicial não continha aplicação nem repositório a preservar. A confirmação recebida foi “moda feminina”; não foram fornecidos produtos comerciais, dados cadastrais da empresa, provedor contratado ou infraestrutura. A arquitetura foi escolhida para uma aplicação pequena e inspecionável, sem microserviços.

| Decisão | Razão | Custo ou limite |
| --- | --- | --- |
| Monólito modular em Node.js/Express | Runtime disponível no ambiente; uma unidade de implantação e autorização centralizada | Isolar novos domínios em módulos, sem introduzir rede interna desnecessária. |
| HTML, CSS e JavaScript no navegador | Vitrine responsiva sem cadeia de compilação e sem framework adicional | Metadados, dados estruturados e indexação precisam ser conferidos no domínio comercial; não presumir descoberta por robôs. |
| SQLite nativo, chaves estrangeiras e WAL | Banco transacional local, operação simples, menos dependências nativas | Um único escritor; consultas síncronas bloqueiam o event loop. Não homologado para múltiplos hosts, volume de rede ou tráfego alto. |
| Dinheiro em centavos inteiros | Evitar arredondamento binário nos cálculos comerciais | Converter apenas nas bordas; validar limites e moeda no provedor. |
| Sessões opacas no servidor | Revogação e estado de MFA verificáveis | Banco disponível é necessário para usar uma sessão. |
| Argon2id e biblioteca TOTP | Usar implementações estabelecidas de autenticação | Parâmetros devem ser medidos no host; no máximo dois trabalhos de senha simultâneos por processo, sem fila; TOTP não resolve phishing. |
| Checkout hospedado | Cartão completo não passa pela aplicação | Dependência operacional e necessidade de homologação, conciliação e definição do escopo PCI. |
| Upload decodificado e regravado | Reduzir arquivos disfarçados e remover metadados | Consome CPU/memória; limites e atualizações de Sharp são essenciais. |

## Responsabilidades

`app.mjs` monta HTTP, estáticos e rotas. `config.mjs` valida os limites de configuração. `security.mjs` identifica sessões e aplica CSRF/autorização; `auth.mjs` trata conta, recuperação, perfil e endereço. `commerce.mjs` controla regras comerciais e administração; `payments.mjs` trata o limite de confiança do provedor. `media.mjs` não confia no nome ou MIME recebido do cliente.

`seo.mjs` entrega título, descrição, canonical e metadados sociais a partir da rota e dos registros ativos. Para produtos reais, o JSON-LD usa preço em BRL derivado dos centavos inteiros e disponibilidade do banco, sem inventar avaliações ou frete. Seu conteúdo é escapado e autorizado por hash CSP exato; o handler preserva as demais proteções. `app.mjs` também entrega robots e sitemap. A indexação pública permanece desativada por padrão e exige produção, modo real, documentos aprovados e habilitação explícita. Rotas privadas e páginas de busca/filtro não se tornam indexáveis com essa habilitação.

Arquivos públicos só devem ser servidos de `public/` e do diretório de imagens regravadas. Nunca apontar `express.static` para a raiz do projeto, pasta do banco ou backups. JSON privado e páginas administrativas não devem ser indexados nem armazenados em cache compartilhado.

## Banco de dados

Os esquemas iniciais são instalados idempotentemente em `db.mjs` e `commerce-schema.mjs`. `schema_migrations` registra versões iniciais. A entrega não é um mecanismo completo para evoluções arbitrárias: novas versões devem acrescentar migrações ordenadas, transacionais e testadas em cópia de banco antes de modificar colunas ou restrições.

| Tabelas | Conteúdo e restrições relevantes |
| --- | --- |
| `users`, `sessions`, `reset_tokens` | E-mail único; papel restrito; hash de senha; TOTP; sessão e token de recuperação derivados, com expiração. |
| `addresses` | Dono obrigatório; dados do endereço. Consulta sempre vinculada ao usuário. |
| `auth_failures`, `auth_audit` | Controle de tentativas e eventos de identidade sem senha/token. Triggers bloqueiam UPDATE/DELETE da trilha. |
| `categories` | Slug único, categoria pai opcional, desativação. |
| `products`, `variants` | Slug único; categoria referenciada; preço e estoque limitados; combinação produto/tamanho/cor única; desativação. |
| `coupons`, `coupon_uses` | Código único; percentual, mínimo, validade e limite de uso; vínculo ao pedido. |
| `orders`, `order_items` | Dono, chave de idempotência por usuário, fingerprint, totais, endereço e preços históricos; itens referenciam variante/produto preservados. |
| `order_events` | Eventos com estado, mensagem e horário efetivo registrado. |
| `notifications`, `notification_reads` | Notificação persistente e leitura por administrador. |
| `audit_log` | Ator, operação, alvo e valores antes/depois. Triggers impedem alteração/exclusão comum. |
| `payments`, `payment_events` | Identificadores do provedor, checkout, estado e deduplicação por recurso/estado. Sem dados completos de cartão. |
| `commerce_meta`, `schema_migrations` | Identificação de dados de demonstração e versão inicial. |

Índices cobrem dono de pedidos, itens/eventos de um pedido, produto/categoria, validade de sessão/reserva e usos de cupom. Não apagar produtos referenciados por pedidos: desativar preserva histórico e integridade referencial. A proteção por triggers não impede que um operador com controle do arquivo remova as próprias triggers; usar cópia externa protegida para auditoria de maior garantia.

## Fluxo comercial

1. A sacola no navegador guarda identificador da variante e quantidade. Preço, nome e estoque exibidos são obtidos do catálogo e recalculados pelo servidor.
2. A cotação valida itens, disponibilidade e cupom. Totais recebidos do navegador não são autoridade.
3. A criação do pedido exige sessão válida, CSRF, chave de idempotência e precondição `expectedTotalCents` da revisão exibida. O servidor recalcula o total, incluindo frete, e recusa divergência antes de reservar/criar pedido; esse campo não é usado como preço. O endereço deve pertencer ao comprador. Em modo comercial, dados/serviços necessários e documentos aprovados carregados por `LEGAL_CONTENT_PATH` são obrigatórios. Uma flag isolada não libera as páginas jurídicas provisórias.
4. A transação `BEGIN IMMEDIATE` valida condições e desconta a reserva com atualização condicional, grava itens/totais históricos e cria eventos/notificação. Falha implica rollback.
5. Um pedido repetido com a mesma chave e conteúdo retorna a operação anterior; mudar o conteúdo sob a mesma chave deve falhar.
6. O provedor de pagamento recebe o total validado. Retornar do checkout para a loja não aprova o pagamento.
7. Webhook autenticado leva à consulta do recurso no provedor e conferência de vínculo, valor e moeda; eventos repetidos não podem duplicar a venda ou o estoque.
8. Cancelamento/expiração liberam reserva apenas uma vez, conforme o estado. Uma solicitação de devolução preserva a compra e inicia fluxo de atendimento; não prova reembolso.

Não emitir data prevista ou código de rastreamento sem dado efetivamente cadastrado. A linha do tempo usa o histórico do pedido; não anima um transporte inexistente.

`public/checkout-attempt.js` preserva temporariamente no `sessionStorage` a tentativa, com identificadores de itens/endereço, total revisado e chave, vinculada ao usuário. Após resposta de rede incerta, a interface consulta a tentativa autenticada antes de iniciar outra confirmação. Se o pedido existe, apresenta o resultado original. Se ainda não foi localizado, retoma somente o conteúdo e a chave anteriores; não troca a chave cegamente. O registro temporário é removido após resultado conhecido. O navegador não guarda dados completos do endereço nem valores de cartão nesse mecanismo.

Categorias, tamanhos e cores dos filtros vêm do catálogo ativo, incluindo categorias e subcategorias cadastradas pela administração. As facetas são calculadas sobre o catálogo inteiro com estoque, sem se limitar à página atualmente exibida. Valores monetários e disponibilidade continuam sujeitos à conferência transacional no pedido.

## Estados e reserva

Há estados financeiros, de preparação, transporte, cancelamento e devolução. A máquina de estados está no servidor; a interface apenas apresenta as ações autorizadas. O pagamento deve ser confirmado pela integração, nunca pela seleção manual do cliente.

O período de reserva e o tratamento de aprovação tardia precisam ser homologados junto ao provedor. O job `stock:expire` deve rodar periodicamente e ter alerta de falha. Não reabrir pedido expirado com estoque já liberado sem nova verificação e conciliação.

## Limites de capacidade

Não há número de usuários simultâneos ou volume diário homologado. Um teste funcional local não é teste de capacidade. Antes de operar, medir latência p95, memória, event loop, carga de Argon2/uploads e contenção de escrita com o catálogo esperado. Definir metas de negócio e migrar persistência/filas apenas se a medição justificar.
