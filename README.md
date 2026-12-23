# Biarê — loja de moda feminina

Aplicação local em Node.js para catálogo, sacola, contas, pedidos e administração. A identidade parte das referências fornecidas: preto e branco, logomarca Biarê e violeta de destaque.

**Esta entrega não está aprovada para produção.** Faltam dados empresariais, catálogo real, credenciais de pagamento/e-mail, definição do frete, validação jurídica e verificações externas registradas no [relatório técnico](docs/relatorio-tecnico.md). O modo demonstração identifica os itens de exemplo e não aprova pagamentos fictícios. O checkout comercial exige também o carregamento de documentos reais aprovados por `LEGAL_CONTENT_PATH`; páginas provisórias não liberam vendas.

## Executar no Windows

Requisitos: Node.js 24.14 ou superior compatível e npm. Execute na pasta que contém este README. O projeto usa módulos ESM e SQLite nativo do Node; não precisa de servidor de banco para desenvolvimento.

```powershell
npm ci
npm run demo
```

Acesse `http://127.0.0.1:3000`. No Windows, também é possível abrir [INICIAR-DEMONSTRACAO.cmd](INICIAR-DEMONSTRACAO.cmd); ele instala as dependências se necessário e inicia a mesma demonstração local. O comando usa `.env.demo`, cria o catálogo ilustrativo somente quando necessário e mantém o estado em `data/demo.sqlite`. `Ctrl+C` encerra o servidor.

A origem deve coincidir com `APP_ORIGIN`; misturar `localhost` com `127.0.0.1` interfere em cookies e CSRF. Para configuração própria, copie `.env.example` para `.env`, revise os campos e use `npm start` ou `npm run dev`. O segundo comando reinicia o processo quando o código muda.

Produtos, preços, imagens e estoques de demonstração não representam a oferta comercial da Biarê. Para catálogo real, use um banco novo, `DEMO_MODE=false` e dados aprovados pela empresa. O seed explícito `npm run seed:demo` exige uma base vazia e configuração de demonstração; ele não deve ser executado novamente sobre uma loja com produtos ou pedidos. Não reutilize contas ou pedidos demonstrativos em produção.

## Administração

Não há senha ou conta administrativa padrão. Configure uma `ENCRYPTION_KEY` privada para a instalação persistente; em desenvolvimento, sem essa variável, o serviço cria um arquivo de chave local que também precisa ser protegido. Para administrar a demonstração iniciada com `npm run demo`, execute em outro terminal:

```powershell
npm run demo:admin
```

O atalho usa `node --env-file=.env.demo scripts/create-admin.mjs`. Para a instalação configurada em `.env`, use `npm run admin:create`. Os comandos devem apontar para o mesmo banco e a mesma chave usados pelo servidor; criar uma conta no banco errado não concede acesso à demonstração.

O comando solicita nome, e-mail e senha e mostra o material de configuração do autenticador uma vez. Execute em terminal privado, cadastre o TOTP no autenticador e proteja os dados de recuperação pelo procedimento da empresa. A administração fica em `/admin`, com autorização validada no servidor. Não compartilhar contas administrativas.

Não enviar segredos para o chat nem incluí-los no Git. O arquivo [.env.example](.env.example) explica as variáveis; veja [operação e integrações](docs/operacao.md) antes de configurá-las.

## Verificar

```powershell
npm test
npm run sast
npm run secrets:check
npm run audit
npm run test:e2e
```

Testes unitários e de integração usam dados isolados. Os testes de navegador iniciam um servidor separado em `127.0.0.1:3001`, com banco temporário e credenciais exclusivas de teste; a configuração entregue usa Microsoft Edge instalado no Windows. Para outros ambientes, adapte o canal do navegador e instale os binários compatíveis com Playwright antes de executar. O registro do que foi efetivamente executado está em [evidências](docs/evidencias.md). Um comando documentado não significa que tenha passado.

`npm run load:check` consulta somente o catálogo demonstrativo de loopback. O resultado local não representa capacidade de produção. Os relatórios de análise estática precisam de triagem: avisos não são automaticamente vulnerabilidades nem prova de ausência delas.

A revisão local registrou 55 testes de backend/configuração/SEO e seis cenários de navegador aprovados, sem violações axe nos estados selecionados. A auditoria npm não reportou vulnerabilidades conhecidas naquela consulta; a varredura Secretlint não reportou achados no escopo executado. ESLint terminou sem erros, com 29 avisos mantidos e triados. Consulte [relatório técnico](docs/relatorio-tecnico.md) e [evidências](docs/evidencias.md) para os arquivos brutos, o alcance e as verificações ainda pendentes; esses resultados não aprovam uso comercial.

## Estrutura

```text
public/                 interface, estilos e arquivos públicos
src/app.mjs             composição HTTP e tratamento de erros
src/server.mjs          inicialização e ciclo de vida
src/config.mjs          configuração validada por ambiente
src/db.mjs              persistência e esquema de identidade
src/security.mjs        sessões, CSRF e autorização
src/auth.mjs            contas, perfil, endereços e recuperação
src/commerce-schema.mjs esquema comercial e transações
src/commerce.mjs        catálogo, estoque, pedidos e administração
src/payments.mjs        adaptador do provedor e notificações
src/media.mjs           validação e processamento de imagens
src/seo.mjs             metadados, dados estruturados e sitemap
public/checkout-attempt.js recuperação de confirmação com resposta incerta
scripts/                bootstrap, dados de demonstração e operação
tests/                  testes automatizados
docs/                   arquitetura, riscos, referências e evidências
data/                   estado local privado, não versionado
```

## Documentação

- [Arquitetura, banco e regras](docs/arquitetura.md)
- [Contrato da API](docs/api.md)
- [Modelo de ameaças STRIDE](docs/modelo-de-ameacas.md)
- [Operação, integrações, backup e lançamento](docs/operacao.md)
- [Proteção de dados e decisões da empresa](docs/privacidade-operacional.md)
- [Fontes oficiais e aplicabilidade](docs/fontes-e-aplicabilidade.md)
- [Matriz de rastreabilidade](docs/rastreabilidade.md)
- [Relatório técnico e limitações](docs/relatorio-tecnico.md)
- [Evidências de verificação](docs/evidencias.md)
- [Origem das imagens e uso ilustrativo](docs/assets.md)

Não publicar sem autorização explícita. Não há certificação ISO, PCI ou declaração de conformidade integral com LGPD, ASVS ou WCAG nesta entrega.
