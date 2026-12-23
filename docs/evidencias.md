# Evidências da entrega local

Esta versão foi implementada e verificada em Windows com Node.js v24.14.1. O resumo corresponde aos arquivos de saída desta pasta, e não à aprovação de uma infraestrutura comercial. A consolidação com hashes está em [execucao-consolidada.md](execucao-consolidada.md).

| Verificação executada | Resultado observado | Evidência |
| --- | --- | --- |
| Node test runner: autenticação, configuração jurídica, comércio e SEO | 55 testes aprovados, zero falhas, zero ignorados; 11,84 s | [tests.tap](tests.tap) |
| Playwright com Microsoft Edge, base temporária isolada | 6 cenários aprovados, zero falhas; 16,0 s | [e2e.json](e2e.json) |
| axe-core nos cenários de navegador | Nenhuma violação reportada nas páginas e tags verificadas | Asserções em `tests/browser/store.spec.mjs`; resultado Playwright |
| ESLint com eslint-plugin-security | 35 arquivos, zero erros e 29 alertas mantidos para revisão | [sast.json](sast.json) e as três revisões SAST desta pasta |
| Secretlint | Zero mensagens nos arquivos de código, configuração de exemplo e CI examinados | [secret-scan.json](secret-scan.json) |
| npm audit, incluindo dependências de desenvolvimento | Zero vulnerabilidades conhecidas reportadas em todas as severidades | [audit.json](audit.json) |
| Inventário de componentes | SBOM CycloneDX, 202 componentes | [sbom.cdx.json](sbom.cdx.json) |
| Catálogo local, 80 requisições, concorrência 8 | Zero falhas; p50 15,26 ms; p95 38,35 ms; máximo 43,38 ms | [load-result.json](load-result.json) |

## Casos de negócio e segurança

Os 55 testes incluem 13 de autenticação, 5 de configuração jurídica, 31 comerciais e 6 de SEO. Verificam Argon2id, limite de trabalho simultâneo, CSRF e origem, rotação e expiração de sessão, MFA administrativo com rejeição de código reutilizado, redefinição de senha de uso único e isolamento de endereços. Também verificam preços e cupons calculados pelo servidor, precondição do total revisado, idempotência, propriedade de pedidos, snapshots históricos, expiração de reservas e duas conexões concorrentes disputando a última unidade.

As verificações financeiras usam respostas controladas, sem rede, para conferir valor, moeda, referência, modo de pagamento, autenticidade e repetição de webhook, eventos fora de ordem, confirmação tardia, resultado desconhecido da criação de checkout e estorno pendente. Nenhuma delas constitui homologação com o sandbox do Mercado Pago.

Upload é verificado com rejeição de SVG executável e reprocessamento de imagem real. Backup é criado e restaurado em diretório temporário; o teste também recusa sobrescrever o destino. O resultado não comprova recuperação completa de desastre, ACLs de produção ou restauração de segredos externos.

## Navegador e interface

Os seis cenários verificam busca, catálogo, variações, sacola persistente, cadastro, endereço, revisão da compra, registro sem cobrança, acompanhamento, cancelamento, remoção de endereço, autenticação administrativa com MFA, cadastro e desativação de produto, criação de cupom e leitura de notificação. Uma resposta é deliberadamente perdida após o commit do pedido; a recuperação encontra exatamente um pedido e não duplica o registro.

Responsividade é verificada em 390 e 768 pixels, além do cenário desktop. Axe executa as tags WCAG declaradas nos testes na página inicial, checkout, administração e catálogo responsivo. Isso não comprova conformidade integral WCAG 2.2 AA: leitura com tecnologias assistivas, teclado em todos os fluxos, zoom e avaliação humana ainda são necessários.

As capturas reais estão em [screenshots](screenshots/). A fotografia editorial e as ilustrações do catálogo não representam produtos reais; sua origem e uso constam em [assets.md](assets.md).

## Revisão dos alertas

Nenhuma regra de segurança do scanner foi desativada. Os alertas remanescentes foram examinados em [sast-auth-review.md](sast-auth-review.md), [sast-commerce-review.md](sast-commerce-review.md) e [sast-frontend-review.md](sast-frontend-review.md). São consultas somente para leitura em mapas restritos, expressão regular com repetições explicitamente limitadas e caminhos derivados de configuração operacional ou de nomes gerados pelo servidor. A proteção de diretórios e chaves no Windows depende das ACLs do ambiente real. Esta triagem não substitui auditoria externa.

## Limites e verificações pendentes

Não foram executados ZAP, Semgrep, SonarQube, Trivy, Gitleaks ou Lighthouse; as ferramentas efetivamente executadas estão na tabela. Não foram realizados testes ofensivos contra terceiros, pagamentos reais, envio SMTP real, transporte real, publicação ou auditoria de hospedagem. O benchmark é de uma máquina local, com oito produtos e consultas públicas; não expressa capacidade comercial ou SLA.

Permanecem pendentes o catálogo definitivo, os dados empresariais, políticas aprovadas, credenciais e homologação do provedor, condições e cobertura do frete, e-mail, infraestrutura HTTPS, monitoramento, backup operacional e revisão jurídica e de segurança especializada. O checkout comercial exige configuração completa e documentos aprovados; dados de demonstração são recusados fora do modo de demonstração. A matriz de rastreabilidade mantém os requisitos externos e parciais identificados.
