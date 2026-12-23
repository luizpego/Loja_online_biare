# Revisão estática do comércio, pagamentos e arquivos

Revisão concluída em 23/12/2026 sobre o código local. O relatório bruto desta etapa é `docs/sast-commerce.json`, gerado por ESLint com `eslint-plugin-security`. O escopo inclui `src/commerce.mjs`, `src/payments.mjs`, `src/media.mjs`, `scripts/backup.mjs`, `scripts/restore-backup.mjs` e `tests/commerce.test.mjs`. A ferramenta informou **zero erros e seis alertas**, todos de caminhos de arquivo não literais. Nenhuma regra foi desativada e nenhum alerta foi suprimido.

O resultado não comprova ausência de vulnerabilidades. Os alertas foram confrontados com a origem dos dados, as fronteiras de confiança e os controles efetivamente presentes. Não foi atribuída pontuação CVSS sem uma avaliação formal do contexto de implantação.

## Alterações examinadas

As correções abaixo já estavam salvas quando esta revisão foi retomada. Elas foram inspecionadas e a suíte comercial foi executada novamente; esta etapa não introduziu outra alteração no código de produção.

- O slug de produto usa uma classe de caracteres com tamanho limitado a 180, seguida de verificações explícitas contra hífen inicial, final ou duplicado. Isso remove a repetição aninhada anteriormente apontada pelo scanner, preservando as regras de endereço do produto.
- O valor financeiro retornado pelo provedor é separado em parte inteira e fração. Cada parte tem quantidade limitada de dígitos, e o resultado precisa ser um inteiro seguro, em BRL e igual ao total histórico do pedido. O valor recebido não define o preço.
- A ordenação do catálogo é selecionada por `Map` entre expressões SQL fixas. Os nomes de colunas usados nos filtros vêm dos dois literais `size` e `color`; os valores do navegador continuam em parâmetros SQL. Valores como `constructor`, `__proto__` ou `toString` não viram cláusulas de ordenação.
- Mensagens de transição são lidas de um `Map`. A tabela de transições restante é somente de leitura e recebe estados já gravados pelo fluxo controlado do backend; não há atribuição a propriedades fornecidas pelo navegador. Mudanças de estado não permitem aprovação financeira manual.
- O adaptador de pagamento tem origem de API fixa, rejeita redirecionamentos HTTP e valida a origem HTTPS devolvida pelo checkout. Identificadores empregados nas consultas de pagamento são validados antes de compor a URL. Nenhum endpoint permite fornecer uma URL de destino arbitrária.

Esses controles foram examinados como defesa contra consultas SQL manipuladas, seleção indevida de propriedades e requisições para destinos controlados pelo cliente. A avaliação é limitada a esses caminhos de código; não representa auditoria de todos os componentes ou da infraestrutura.

## Alertas remanescentes e avaliação

As linhas abaixo correspondem ao relatório gerado nesta revisão e podem mudar quando o código for editado.

| Arquivo / linha | Operação e origem do caminho | Avaliação e controles | Risco residual / ação operacional |
| --- | --- | --- | --- |
| `scripts/backup.mjs:9` | `mkdir` do diretório de destino, definido por argumento de linha de comando ou pelo padrão operacional `backups/` | O utilitário local resolve o caminho absoluto; esse valor não vem de requisição HTTP, nome de upload ou cliente da loja. O caminho configurável é necessário para o operador escolher o volume de backup. | Somente a conta de operação deve executar o utilitário e gravar no destino. Validar ACLs, espaço e política de cópias externas. Não executar com privilégios de sistema desnecessários. |
| `scripts/backup.mjs:12` | `chmod` da cópia consistente produzida no caminho escolhido pelo operador | O destino do `VACUUM INTO` é passado como parâmetro SQL. SQLite recusa sobrescrever um arquivo existente; a mudança de modo ocorre depois da criação. Não há concatenação de caminho recebida do navegador. | `0600` não substitui a revisão de ACLs no Windows. O diretório precisa estar protegido contra alterações por outros usuários locais. Criptografia e retenção dos backups continuam sendo decisões operacionais pendentes. |
| `scripts/restore-backup.mjs:13` | `mkdir` do destino definido no CLI | A restauração exige origem e destino diferentes. Antes da cópia, verifica `integrity_check` e `foreign_key_check` da base de origem. `COPYFILE_EXCL` impede substituir um arquivo de destino existente. Não existe rota web para executar a restauração. | Parar a instância e usar destino novo. Manter a origem e seu diretório sob controle do operador durante toda a validação e cópia; o utilitário não promete proteção contra outro processo local com permissão de alterar o arquivo nesse intervalo. |
| `src/media.mjs:20` | `mkdir` de `config.uploadsPath` | A raiz é carregada da configuração do servidor, não do nome original do arquivo ou de um campo multipart. O controle administrativo com MFA é aplicado antes do processamento do upload. | O operador deve manter a raiz de uploads isolada e sem escrita por usuários locais não autorizados. Limites de disco e monitoração da capacidade ainda precisam ser definidos na implantação. |
| `src/media.mjs:22` | `writeFile` em `path.join(config.uploadsPath, filename)` | O nome é um UUID gerado no servidor seguido de `.webp`. A extensão e o nome enviados pelo navegador não são usados no caminho. A criação usa `wx`, sem sobrescrever. Sharp valida os bytes, impõe limites de tamanho, pixels e dimensões e recodifica a imagem removendo o arquivo original e seus metadados. | Proteger ACLs e atualizar Sharp/libvips. Os limites reduzem o custo de uma imagem, mas não substituem dimensionamento de memória, disco e concorrência administrativa. O original não é preservado nem servido. |
| `tests/commerce.test.mjs:134` | `stat` do resultado do upload em diretório temporário da fixture | É somente uma asserção de teste: a raiz foi criada por `mkdtemp`, e o nome consultado é extraído com `path.basename` após validar o formato esperado da URL UUID/WebP. Não é executada pelo servidor de produção. | Manter os testes em base e diretório descartáveis. O teste verifica o arquivo realmente gravado; não precisa de exceção no scanner. |

## Testes de pagamento sem rede

Os quatro testes de adaptador presentes na suíte substituem `globalThis.fetch` usando o mock do test runner. As respostas controladas são exclusivas dos testes. Não há chamada ao Mercado Pago nem cobrança real nesses casos.

1. Criação de checkout: verifica o total calculado pelo servidor, a referência do pedido, a origem fixa, a rejeição de redirecionamentos e a chave idempotente. A segunda chamada reutiliza a preferência já persistida e não faz outra requisição.
2. Resposta desconhecida: timeout e URL de checkout fora da lista permitida deixam a intenção em `reconciliation_required`. Outra tentativa não repete a criação do checkout; o atendimento precisa conciliar o resultado.
3. Webhook: uma notificação com assinatura válida consulta o endpoint fixo do provedor e aplica a resposta autoritativa. O corpo recebido do navegador ou do webhook não aprova o pedido por si só.
4. Estorno: a solicitação usa chave idempotente e não libera estoque nem declara reembolso concluído pela resposta da solicitação. A confirmação financeira posterior atualiza o estado e repõe estoque quando a regra física permite.

Esses casos validam o comportamento do código contra respostas controladas. A homologação no sandbox externo continua pendente de credenciais, contas de teste, webhook público e configuração HTTPS.

## Evidências executadas

- `rtk proxy node --test --test-concurrency=1 tests/commerce.test.mjs`: **31 testes, 31 aprovações, zero falhas, zero ignorados**. A execução terminou com código de saída zero.
- A suíte inclui a disputa da última unidade por duas conexões SQLite, integridade de preço/frete revisado, propriedade de pedido/endereço, idempotência, repetição e ordem de notificações financeiras, cancelamento, devolução, auditoria imutável, cadastro administrativo, upload inválido, backup e restauração.
- `rtk proxy npx.cmd eslint src/commerce.mjs src/payments.mjs src/media.mjs scripts/backup.mjs scripts/restore-backup.mjs tests/commerce.test.mjs --format json --output-file docs/sast-commerce.json`: código de saída zero; **seis arquivos, zero erros, seis alertas**. Os seis alertas são os caminhos dinâmicos avaliados acima.

Nenhum teste ofensivo foi executado contra serviços de terceiros. Não foram executados ZAP, Semgrep, Trivy, Gitleaks ou auditoria da hospedagem nesta etapa. Os resultados não aprovam a loja para produção, não certificam conformidade e não substituem a revisão externa indicada na matriz de rastreabilidade.
