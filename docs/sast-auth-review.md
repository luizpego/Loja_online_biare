# Revisão dos achados de autenticação e configuração

Esta revisão usa a análise real de ESLint com `eslint-plugin-security` registrada em `sast.json`, seguida de nova execução restrita a `src/auth.mjs`, `src/config.mjs`, `src/security.mjs`, `src/db.mjs` e `public/admin.js`. Nenhuma regra foi desativada e nenhum alerta foi suprimido. As linhas citadas abaixo correspondem ao código após as correções desta revisão; o relatório integral precisa ser regenerado quando o código mudar.

## Correções realizadas

- `src/config.mjs`: o erro `no-control-regex` foi removido substituindo a expressão que identificava caracteres de controle por iteração sobre pontos de código. Os mesmos intervalos continuam proibidos. `TextDecoder` passou a ser importado explicitamente de `node:util`.
- `public/admin.js`: removida a função `badge`, que não era utilizada.
- `src/auth.mjs`: a revisão manual encontrou uma possibilidade de esgotamento de memória por verificações Argon2 concorrentes. Os limites por IP/conta eram verificados antes do trabalho assíncrono, portanto não limitavam o número de hashes em execução. Cadastro, entrada, redefinição de senha e revogação de sessões agora compartilham um limite de dois trabalhos por processo; o excesso recebe HTTP 429 com `AUTH_BUSY`, sem fila. O contador só é liberado depois que o trabalho termina, inclusive quando o cliente desconecta. O hash fictício de inicialização pode consumir uma alocação adicional transitória de 64 MiB. O limite deve ser considerado ao dimensionar a instância.

Não foi atribuída pontuação CVSS: não houve avaliação formal completa do contexto de implantação. O problema de concorrência foi tratado como risco de disponibilidade e recebeu teste de regressão.

## Alertas remanescentes

| Arquivo e referência | Regra / quantidade | Origem dos valores e avaliação | Tratamento e limite da conclusão |
| --- | --- | --- | --- |
| `src/auth.mjs`, função `encryptionKey`, leituras/criação da chave local | `security/detect-non-literal-fs-filename` / 4 | O caminho vem de `config.databasePath`, carregado da configuração operacional; não é extraído de rotas, formulários ou arquivos enviados. O sufixo `.key` é definido no código. | Uso dinâmico necessário. Criação exclusiva com `wx` e modo `0600`; em produção esta alternativa local é recusada e a chave deve vir de `ENCRYPTION_KEY`. Proteger diretório e ACLs contra alteração por outros usuários; permissões Windows dependem também da herança de ACLs. Não é validação de toda a infraestrutura. |
| `src/config.mjs`, `loadLegalContent` | `security/detect-non-literal-fs-filename` / 1 | O caminho vem exclusivamente de `LEGAL_CONTENT_PATH`, configuração do operador. Não há endpoint de escolha de caminho. | Uso dinâmico necessário. Arquivo regular, leitura limitada a 256 KiB, UTF-8 estrito, esquema fechado e conteúdo aprovado obrigatório. Não concede ao navegador acesso ao sistema de arquivos. O operador deve guardar o arquivo fora dos diretórios públicos e controlar permissões. |
| `src/db.mjs`, criação do diretório do banco | `security/detect-non-literal-fs-filename` / 1 | O diretório deriva de `DATABASE_PATH` operacional, resolvido como caminho absoluto. | Uso dinâmico necessário. O navegador não define o caminho. Instalação e ACLs precisam preservar o isolamento do diretório do banco; o alerta continua habilitado para detectar mudanças futuras de origem. |
| `public/admin.js`, `parseCents` | `security/detect-unsafe-regex` / 1 | Expressão ancorada com limites explícitos de sete dígitos na parte inteira e dois na fração, sem repetições ilimitadas. | Falso positivo para repetição de custo não limitado. O preço também é validado pelo servidor como inteiro em centavos. Teste de conversão exata e rejeição de separador de milhar foi executado no smoke administrativo; não substitui teste de desempenho do sistema. |
| `public/admin.js`, leituras de `labels[status]` | `security/detect-object-injection` / 2 | Consulta somente para leitura em mapa estático de rótulos; estados vêm do servidor e das opções de transição. O resultado é escapado antes de entrar no HTML. | Não há escrita em propriedades nem avaliação de código. Não foi identificada poluição de protótipo ou execução a partir destas consultas. Permanece sob revisão caso os estados ou as fontes de conteúdo mudem. |
| `public/admin.js`, `renderers[selected]()` | `security/detect-object-injection` / 1 | O parâmetro de URL é comparado à lista fechada `tabs` antes de selecionar uma função do mapa estático. Valores fora da lista usam `summary`. | Consulta restrita à lista permitida. Nenhuma função fornecida pelo usuário é executada. O alerta permanece habilitado. |

`src/security.mjs` não apresentou erros ou alertas nesta execução restrita. Os demais arquivos e testes estão fora do escopo deste documento e devem ser avaliados no relatório de SAST integral.

## Evidências executadas

Após as alterações, `node --test --test-concurrency=1 tests/auth.test.mjs tests/config-legal.test.mjs` passou com **18 testes, 18 aprovações e zero falhas**. O novo caso envia quatro entradas válidas simultâneas: duas terminam com HTTP 200 e duas são recusadas com HTTP 429/`AUTH_BUSY`. Os casos de conteúdo jurídico e controles de caracteres continuaram passando.

A nova análise de ESLint nos cinco arquivos do escopo encontrou **zero erros e dez alertas**: seis de caminhos de arquivo configuráveis, um de expressão regular e três de consultas a propriedades. Esses alertas são os itens acima; permanecem habilitados e não constituem aprovação de segurança de todo o produto. Não foram realizados testes ofensivos contra terceiros nesta revisão.
