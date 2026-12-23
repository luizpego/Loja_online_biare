# Proteção de dados — preparação operacional

Documento técnico interno, não é a política jurídica publicada da Biarê. Identificação do controlador, canal de privacidade, operadores, bases legais e prazos dependem da responsável pela empresa. Não considerar consentimento uma autorização genérica para todos os tratamentos.

## Inventário inicial

| Finalidade | Dados tratados | Persistência / acesso | Decisão pendente |
| --- | --- | --- | --- |
| Conta e identificação | Nome, e-mail, hash de senha, papel e datas | `users`; cliente vê seu perfil; aplicação usa hash para autenticar | Necessidade da conta, base legal e retenção após encerramento. |
| Sessão e proteção de acesso | Digest de token, CSRF, usuário, validade e MFA | `sessions`; cookies HttpOnly; sem token completo em logs | Prazo operacional, limpeza periódica e política de dispositivos. |
| Limite de tentativas | Digest do IP e/ou e-mail usado como chave, contagem e horário | `auth_failures`; acesso restrito ao backend e operador autorizado | Tratar os identificadores derivados como dados vinculáveis; definir retenção, transparência e monitoramento proporcional. |
| Sacola e retomada no navegador | IDs de variantes e quantidades; tentativa com ID de usuário/endereço, total revisado e chave idempotente | `localStorage` para sacola; `sessionStorage` para confirmação incerta, removida após resultado conhecido | São dados de uso vinculáveis à conta. A tentativa é temporária na sessão da aba; evitar analytics ou cópia para terceiros sem nova avaliação. |
| Recuperação de acesso | E-mail e digest de token temporário | `reset_tokens`; envio por SMTP configurado | Contrato com provedor de e-mail e procedimento de suporte. |
| Entrega e atendimento | Destinatário, CEP e endereço | `addresses` e snapshot do pedido | Dados reais necessários à transportadora, abrangência e retenção. |
| Compra e conciliação | Itens, valores, usuário, eventos, identificador de pagamento | `orders`, `order_items`, `payments`, `payment_events`; cliente próprio/admin autorizado | Obrigações fiscais, contábeis, antifraude e prazos com jurídico/contabilidade. |
| Segurança e auditoria | Ator, ação, valores administrativos e horário | `auth_audit`, `audit_log`, controles de tentativas | Escopo de logs de acesso do host e períodos legais aplicáveis. Evitar dado pessoal desnecessário nos valores auditados. |
| Administração MFA | Segredo TOTP protegido e último contador usado | `users`; aplicação e operador estritamente autorizado | Custódia da chave de proteção, recuperação de desastre e substituição do autenticador. |
| Backups | Cópia dos dados e imagens | Armazenamento privado operado pela empresa | Cifragem de disco/backup, localidade, acesso, expiração e descarte verificável. |
| Fotografias com pessoas, quando cadastradas | Imagem de pessoa identificável em fotografia comercial | Diretório público de imagens regravadas | Validar direitos de imagem/licença e hipótese aplicável antes de cadastrar; o editorial demonstrativo gerado não representa uma pessoa contratada. |

Dados de cartão completo e CVV não são armazenados. Não foram integrados analytics, anúncios, pixel de marketing ou newsletter. Antes de acrescentá-los, rever inventário, transparência e necessidade de consentimento para a finalidade concreta.

O registro de operação completo deve acrescentar controlador/operadores, fundamento jurídico validado, destinatários, transferências internacionais, critérios de retenção e medidas de segurança. Hipóteses como execução de contrato e obrigação legal precisam ser avaliadas por finalidade; não são parecer jurídico dado por este software.

## Direitos dos titulares

O cliente pode consultar/editar os dados disponibilizados no perfil e gerenciar endereços. Isso não implementa sozinho todos os direitos previstos nos arts. 18 e 19 da [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

Antes de operar, nomear responsável e canal público, definir verificação proporcional de identidade e fluxo de solicitações: registrar protocolo, identificar dados/operadores, avaliar restrições legais à exclusão, responder no prazo aplicável e documentar a execução. Não pedir documentos de identificação por padrão. Exportação completa, anonimização e encerramento de conta não estão automatizados nesta entrega.

Não remover pedidos/lançamentos simplesmente para apagar uma conta; avaliar preservação legal e anonimização dos campos quando cabível. O titular deve receber explicação transparente quando a conservação for necessária. Definir descarte também em réplicas e backups, com mecanismo que evite restaurar exclusões já processadas.

## Incidentes

1. Abrir registro com horário de ciência, responsável, sistemas afetados e medidas de contenção. Preservar evidências com acesso restrito, sem expor os próprios dados em chamados públicos.
2. Conter acesso indevido, revogar sessões/credenciais afetadas e preservar registros necessários à apuração. Não reiniciar operações financeiras sem reconciliar o estado.
3. Avaliar impacto sobre pessoas, categorias e quantidade de dados; envolver responsável legal/privacidade e operadores.
4. Determinar necessidade de comunicação segundo a [Resolução ANPD 15/2024](https://bibliotecadigital.mj.gov.br/handle/1/12879?locale=pt_BR). O prazo geral do regulamento é de três dias úteis quando aplicável; verificar o marco de ciência e regras específicas, inclusive eventual pequeno porte.
5. Preparar comunicação à ANPD e aos titulares com fatos confirmados, medidas, canal e complementação quando necessária. Usar o [canal oficial de comunicação de incidentes](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis).
6. Documentar decisão, comunicações, remediação e aprendizado. O regulamento exige registro de incidentes com dados pessoais por ao menos cinco anos; isso não define retenção geral de todos os pedidos/logs da loja. Conferir a [orientação oficial da ANPD](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-aprova-o-regulamento-de-comunicacao-de-incidente-de-seguranca).

Não há envio automático de comunicação legal nem decisão automatizada sobre risco relevante.

## Dados e documentos que a empresa precisa aprovar

- Razão social, CNPJ/CPF aplicável, endereço e meios reais de atendimento.
- Catálogo: características, composição, tamanhos/medidas, fotos e direitos de uso, preços, estoque e promoções.
- Regiões de entrega, frete, prazos e compromissos que a operação consegue cumprir.
- Trocas, devoluções, cancelamentos e procedimento para arrependimento, revisados conforme a legislação aplicável.
- Política de privacidade, termos, canal dos titulares, retenção por finalidade e contratos com operadores.
- Tratamento fiscal, emissão de documento fiscal e conciliação contábil, fora do escopo técnico já homologado.

Páginas que informam pendências não substituem documentos comerciais definitivos. Enquanto não houver arquivo aprovado válido em `LEGAL_CONTENT_PATH`, o backend bloqueia o checkout comercial mesmo que empresa, pagamento e frete estejam preenchidos. O procedimento está em [operação](operacao.md). Não apresentar os textos provisórios ou a validação de formato como revisão por advogado.
