# Fontes e aplicabilidade

Consulta realizada em 23/12/2026. Esta lista registra o que foi consultado, não comprova conformidade. Textos legais consolidados devem ser conferidos novamente antes da operação comercial, com assessoria jurídica. Requisitos de normas técnicas não se tornam automaticamente obrigações legais da Biarê.

## Legislação e ANPD

| Referência oficial | Aplicação ao projeto | Natureza e validação necessária |
| --- | --- | --- |
| [LGPD, Lei 13.709/2018, texto compilado](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) | Cadastro, endereços, pedidos, autenticação, prestadores e direitos dos titulares | Obrigação legal quando incidente. A empresa deve definir controlador, bases legais por finalidade, retenção, contratos e procedimento de atendimento. |
| [CDC, Lei 8.078/1990](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm) | Informações da oferta, atendimento, reclamações e arrependimento | Obrigação legal aplicável à relação de consumo. Política comercial e procedimento operacional precisam de aprovação responsável. |
| [Decreto 7.962/2013](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm) | Identificação do fornecedor, preço e despesas, resumo, correção de erros, confirmação e atendimento | Obrigação legal de comércio eletrônico. O software não substitui dados empresariais e serviço de atendimento. |
| [Marco Civil, Lei 12.965/2014](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm) e [Decreto 8.771/2016](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/decreto/d8771.htm) | Privacidade, acesso restrito e registros de acesso | Verificar enquadramento e obrigações de guarda com jurídico e hospedagem. Não definir descarte genérico que conflite com guarda legal. |
| [Índice de regulamentações da ANPD](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/) | Resoluções vigentes e alterações | Fonte para revisão antes do lançamento; destaque para Resoluções 2/2022, 15/2024 e 18/2024. |
| [Resolução CD/ANPD 2/2022](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022) | Eventual enquadramento como agente de pequeno porte | Não presumir que a Biarê se enquadra ou que está dispensada da LGPD. |
| [Resolução CD/ANPD 15/2024, repositório oficial do Ministério da Justiça](https://bibliotecadigital.mj.gov.br/handle/1/12879?locale=pt_BR) e [canal de comunicação de incidentes](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis) | Avaliar comunicação à autoridade e aos titulares em incidente com risco ou dano relevante | Obrigação regulatória conforme o caso. O plano operacional deve controlar prazo, conteúdo e responsáveis; avaliar regras específicas de pequeno porte. |
| [Guia da ANPD sobre segurança para agentes de pequeno porte](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte) | Acessos, treinamento, backups e inventário de tratamento | Orientação técnica. Usar de forma proporcional, sem confundir o guia com certificação. |

## Segurança de software e pagamentos

| Referência | Versão consultada | Uso e limite |
| --- | --- | --- |
| [OWASP Top 10](https://owasp.org/projects/top-ten) | 2025 | Priorização de riscos. Não é checklist suficiente para aprovar uma loja. |
| [OWASP ASVS](https://asvs.owasp.org/) | 5.0.0, estável | Nível 2 como alvo de verificação técnica; ainda exige avaliação item a item por revisor independente. Requisitos de nível 3 devem ser avaliados para administração, segredos, pagamentos e recuperação quando o risco justificar. Não há declaração de atendimento integral ao L2/L3. |
| [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) | Documentação contínua | Guias de autenticação, autorização, sessões, CSRF, recuperação de senha, uploads, logs e integração de pagamentos. |
| [OWASP WSTG](https://owasp.org/projects/web-security-testing-guide) | 4.2 estável; 5.0 em desenvolvimento | Planejar testes de aplicação e de configuração. Registrar a versão dos casos em auditoria posterior. |
| [CWE Top 25](https://cwe.mitre.org/top25/) | 2026; página atualizada em 16/12/2026 | Taxonomia para revisão e causa raiz; não constitui resultado de scanner. |
| [ISO/IEC 27001](https://www.iso.org/standard/27001) | 2022, edição 3; catálogo indica emenda | Referência organizacional de gestão da segurança. O código não implementa sozinho um SGSI. Texto integral não auditado nem certificação solicitada. |
| [ISO/IEC 27002](https://www.iso.org/standard/27002) | 2022, edição 3, versão corrigida 03/2022 | Orientação de controles organizacionais e técnicos; catálogo público consultado, texto licenciado integral não verificado. |
| [NIST SP 800-218](https://csrc.nist.gov/Pubs/sp/800/218/Final) e [publicações SSDF](https://csrc.nist.gov/Projects/ssdf/publications) | SSDF 1.1 final; 1.2 consta como rascunho | Referência de ciclo de desenvolvimento: requisitos, componentes, testes, correções e resposta a vulnerabilidades. Rascunho não tratado como versão final. |
| [Biblioteca PCI SSC](https://www.pcisecuritystandards.org/document_library/?category=pcidss) | PCI DSS 4.0.1 | Escopo contratual de cartões deve ser definido com adquirente/provedor. Checkout hospedado reduz exposição, mas não elimina automaticamente obrigações do comerciante. Não há PAN/CVV no banco da loja. |
| [Mercado Pago: notificações](https://www.mercadopago.com.br/developers/pt/docs/loja-integrada/additional-content/your-integrations/notifications/webhooks) | Documentação contínua | Autenticar webhook e consultar o recurso no servidor antes de mudar pedido. Fluxo externo precisa ser homologado com credenciais da aplicação. |
| [Mercado Pago: compras de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases) | Checkout Pro por preferências | A documentação diferencia ambiente de testes e resultados de pagamentos. Não executar cobrança de verdade para validar o projeto. |
| [Mercado Pago: obter preferência](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/get-preference/get) | Referência da API Preferences | A orientação atual manda usar `init_point` nos testes e desaconselha `sandbox_init_point`. A conta/credencial e a conferência de `live_mode` distinguem ambiente, não apenas a URL. |
| [PagBank: Checkout e Link de Pagamento](https://developer.pagbank.com.br/docs/checkout) | Documentação contínua | Alternativa avaliada de checkout hospedado com Pix e cartões; integração não implementada. A escolha comercial continua sujeita a contrato, custos e aprovação da empresa. |

Escolha técnica inicial: adaptador para Mercado Pago Checkout Pro, com redirecionamento ao provedor. PagBank é alternativa viável a avaliar se as condições comerciais forem melhores. Nenhum custo, taxa, parcelamento ou prazo de liquidação foi presumido. Não habilitar dois provedores sem necessidade comercial.

## Interface e tecnologias

| Fonte primária | Decisão de interface ou engenharia |
| --- | --- |
| [WCAG 2.2, recomendação W3C](https://www.w3.org/TR/WCAG22/) | Alvo AA: navegação por teclado, foco visível, nomes acessíveis, mensagens de erro e contraste. Uma checagem automática não comprova AA. |
| [As dez heurísticas de Nielsen](https://www.nngroup.com/articles/ten-usability-heuristics/) | Estado visível, vocabulário familiar, ações reversíveis, consistência, prevenção e recuperação de erro, reconhecimento, eficiência, hierarquia e ajuda contextual. |
| [Shopify: filtros de catálogo](https://help.shopify.com/en/manual/online-store/themes/customizing-themes/common-customizations/storefront-filters) | Filtros por atributos úteis à compra; permitir limpar e ver resultado sem ambiguidade. |
| [Shopify: produtos](https://help.shopify.com/en/manual/products) e [gerenciamento de pedidos](https://help.shopify.com/en/manual/fulfillment/managing-orders/viewing-orders) | Administração organizada por tarefa: produto/variante/estoque e pedidos/status. |
| [Amazon Brasil: rastreamento](https://www.aboutamazon.com.br/noticias/loja/como-rastrear-um-pedido-da-amazon) | Lista de pedidos que leva ao detalhe e às atualizações registradas. |
| [Mercado Livre: Compra Garantida](https://www.mercadolivre.com.br/compra-garantida) | Referência de comunicação do andamento e resolução de problemas; a imagem enviada orienta a clareza da linha do tempo. As políticas do Mercado Livre não são políticas da Biarê. |
| [Express: segurança em produção](https://expressjs.com/en/advanced/best-practice-security/) | TLS, entrada validada, consultas parametrizadas, limites e dependências revisadas. |
| [Node.js: SQLite](https://nodejs.org/api/sqlite.html) e [SQLite: transações](https://www.sqlite.org/lang_transaction.html) | Banco relacional local com transações; não usar volume de rede e não presumir escala horizontal. |
| [Sharp: entrada e limites](https://sharp.pixelplumbing.com/api-constructor/) | Decodificar imagens com limite de pixels antes de regravar e servir. |

As referências de interface fornecem padrões de organização; não autorizam reutilizar marca, textos comerciais ou políticas dessas plataformas.
