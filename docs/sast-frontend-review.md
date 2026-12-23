# Revisão dos alertas da interface e da montagem do servidor

Esta revisão independente da escrita dos componentes confrontou os alertas reais de `docs/sast.json` com os caminhos de dados em `public/admin.js`, `public/core.js`, `public/info.js` e `src/app.mjs`. O instantâneo consultado continha onze alertas nesses três módulos de interface e dois de criação de diretório em `app.mjs`. O módulo novo `src/seo.mjs` foi inspecionado separadamente, pois o relatório integral ainda precisa ser regenerado após sua integração.

Nenhuma regra foi desativada, nenhum alerta foi suprimido e nenhum código de interface foi alterado nesta etapa. As referências por função abaixo prevalecem sobre números de linha após mudanças futuras. A revisão explica os achados desse escopo; não certifica ASVS, WCAG ou a segurança de toda a loja.

## Interface administrativa

| Local / regra | Fonte e uso do valor | Avaliação |
| --- | --- | --- |
| `admin.js`, `parseCents`, `security/detect-unsafe-regex` | A expressão `^\d{1,7}(?:[,.]\d{1,2})?$` é ancorada. A parte inteira tem até sete dígitos e a fração até dois; os campos apresentados limitam o texto a doze caracteres. A conversão divide as partes e produz centavos inteiros. | O scanner marca uma repetição opcional contendo outra repetição, mas todas as repetições têm limites pequenos e explícitos. Não foi identificado crescimento exponencial não limitado nesse padrão. A decisão de preço é validada novamente no servidor, que não aceita o preço da interface como autoridade. |
| `admin.js`, `labels[status]` na renderização do pedido | O mapa de rótulos é estático e somente de leitura. O estado vem do backend; as transições e os estados financeiros aceitos são controlados pelo servidor. | O resultado passa por `esc` antes de entrar no HTML. Não há atribuição a uma chave fornecida pelo cliente nem modificação de protótipo. Um estado inesperado pode prejudicar a apresentação, mas não concede permissão ou confirma pagamento. |
| `admin.js`, `labels[status]` na confirmação de etapa | A seleção vem do formulário de andamento; o rótulo é usado numa mensagem de confirmação. | `confirmAction` escreve a mensagem com `textContent`. Mesmo um formulário modificado no navegador continua sujeito às transições, permissões e dados reais exigidos pela API. A confirmação visual não constitui controle de autorização. |
| `admin.js`, `renderers[selected]()` | Antes de consultar o mapa de funções, o parâmetro `tab` da URL é comparado à lista fechada `tabs`. Uma opção desconhecida usa `summary`. As funções do mapa são definidas no módulo. | A chamada não executa código fornecido pela URL. Não se constatou caminho para escolher propriedades herdadas, funções arbitrárias ou endpoints a partir desse ponto. A API administrativa continua exigindo autenticação, função administrativa e MFA no servidor. |

Os testes de interface comunicados pelo responsável abrangem entrada administrativa com MFA, cadastro e desativação de produto, cupom e notificações. Os resultados brutos e a consolidação final da execução devem ser consultados em `test-results/e2e.json` e nos documentos de evidência; esta triagem não substitui esses testes.

## Funções comuns da interface

| Local / regra | Fonte e uso do valor | Avaliação |
| --- | --- | --- |
| `core.js`, `esc`, `security/detect-object-injection` | O índice do mapa de entidades é o caractere encontrado por `/[&<>"']/g`, ou seja, somente um dos cinco caracteres declarados no próprio mapa. | A chave não é uma string arbitrária completa fornecida pelo usuário. Trata-se de consulta somente para leitura, sem escrita de propriedades. A transformação protege os contextos de texto e atributo entre aspas usados pelos componentes; não deve ser reutilizada como escape de JavaScript, SQL ou CSS. |
| `core.js`, `statusLabel`, mesma regra | Consulta rótulos estáticos por estados recebidos da API. Os consumidores convertem o resultado em texto escapado ou o apresentam com APIs de texto. | Não há modificação de objetos, avaliação de código ou decisão de permissão. Estados válidos desconhecidos do mapa precisam ganhar rótulos para boa usabilidade; isso é diferente de uma falha de autorização. |
| `core.js`, `icon`, mesma regra | O nome seleciona fragmentos SVG fixos do módulo. As chamadas atuais usam nomes literais definidos pelo código da interface. | Não há caminho atual de entrada de SVG fornecido pelo usuário nesse mapa. Novos usos precisam preservar a origem fixa; não se deve passar HTML de upload, catálogo ou API para `icons`. O alerta permanece habilitado. |

## Páginas de atendimento e documentos jurídicos

Os quatro alertas de `info.js` referem-se a consultas em mapas de rota, chave de documento, título e conteúdo da página. O roteador chama esse módulo apenas para a lista explícita `/ajuda`, `/privacidade`, `/termos` e `/trocas`. A chave de documento é escolhida no mapa local entre `privacy`, `terms` e `returns`.

Os documentos públicos aprovados são carregados no backend por esquema estrito; a interface apresenta a versão e cada parágrafo usando `esc`. Nenhum HTML de documento jurídico é executado. Os títulos são constantes do módulo. Dados empresariais são escapados antes de formar os trechos de apresentação, e o e-mail de contato é adicionado a um endereço com esquema `mailto:` fixo. Não foi identificado uso dessas consultas para atribuir propriedades, alterar protótipos ou executar código.

Na ausência de conteúdo aprovado, as páginas apresentam a pendência. O backend mantém as compras reais bloqueadas. A apresentação de um arquivo com estado aprovado não prova sua correção jurídica; a responsabilidade de revisão empresarial continua explícita na documentação.

## Caminhos de arquivo do servidor

| Local / regra | Fronteira de confiança e controle | Limites |
| --- | --- | --- |
| `app.mjs`, `mkdirSync(path.dirname(config.databasePath))`, `security/detect-non-literal-fs-filename` | O caminho deriva de `DATABASE_PATH`, resolvido como absoluto na configuração do processo. Não é recebido de uma rota, formulário ou nome de arquivo enviado. | É uma escolha operacional de armazenamento. A conta do processo, o diretório e as ACLs precisam impedir alteração por usuários locais não autorizados. O código não promete confinamento contra um operador que deliberadamente configure um caminho indevido. |
| `app.mjs`, `mkdirSync(config.uploadsPath)`, mesma regra | A raiz vem de `UPLOADS_PATH`, também resolvida no carregamento da configuração. O arquivo final enviado é nomeado com UUID no servidor e não usa o nome original. | Proteger ACLs, capacidade de disco e raiz pública. A validação e recodificação dos bytes e a análise dos caminhos de upload estão detalhadas em `sast-commerce-review.md`. |
| `seo.mjs`, leitura de `path.join(publicPath, 'index.html')` | `publicPath` é fornecido por `app.mjs` a partir de `import.meta.url`, e o nome `index.html` é literal. A leitura ocorre ao montar o handler; não usa o caminho da requisição para escolher um arquivo do disco. | Não se constatou travessia de caminho nesse ponto. Mudanças na origem de `publicPath` precisam de nova revisão. O resultado do scanner atualizado pode adicionar esse alerta após a integração. |

O módulo SEO também escapa os metadados e serializa JSON-LD com proteção contra fechamento da tag. A política CSP recebe apenas o hash do conteúdo JSON-LD exato, preservando as demais diretivas; não usa `unsafe-inline`. Os testes específicos do módulo devem confirmar a proteção contra fechamento de tag e a manutenção de páginas privadas fora da indexação. A revisão desses pontos não substitui a auditoria dos demais cabeçalhos e do servidor de borda em produção.

## Conclusão limitada

Não foi confirmada vulnerabilidade explorável nos pontos sinalizados que foram examinados nesta etapa. Isso não transforma os alertas em aprovação geral, não dispensa a regeneração do relatório após alterações e não cobre infraestrutura, navegador comprometido, dependências nativas, processos locais maliciosos ou revisão jurídica. Os controles de autorização, integridade financeira e acesso aos pedidos permanecem no backend; a interface não é uma fronteira de confiança para conceder privilégios.

O registro integral de SAST, os relatórios de testes e a matriz de rastreabilidade devem ser mantidos junto do código. Nenhum resultado desta triagem autoriza publicar a loja ou remover os bloqueios comerciais pendentes.
