# EduDevice · Relatório técnico da Etapa 2

Verificação local em 28 de dezembro de 2026. O escopo é autenticação, usuários e instituições. A validação externa do Google continua aberta.

## 1. Estado anterior

A pasta já continha uma aplicação Next.js 16 com App Router, React 19, TypeScript estrito, Prisma 6, PostgreSQL, Auth.js 5 beta, Tailwind, componentes próprios no padrão shadcn/ui, Radix, Lucide, Luxon, Recharts, Sonner e next-themes. O Git estava inicializado, sem arquivos versionados. A classificação de arquivos neste relatório usa a listagem obtida antes das edições.

| Área | Evidência da auditoria inicial |
|---|---|
| Funcional | A migração base estava aplicada. O TypeScript e quatro testes Vitest passaram. O PostgreSQL local continha uma escola, seis usuários, um administrador, cinco professores e dois eventos de auditoria. Painel, filtros de período, leitura de reservas, equipamentos, notificações e alternância de tema já tinham implementação. |
| Parcial | /, /login e /api/auth/[...nextauth] existiam. Google dependia de chaves ausentes. O vínculo era consultado pelo e-mail da sessão. Os papéis eram um enum e o acesso dependia de uma lista de páginas. O banco possuía relacionamentos compostos e um domínio por escola. Usuários e auditoria eram consultas. |
| Simulado ou ausente | LOCAL_DEMO e Credentials permitiam entrar como uma conta administrativa fixa. O E2E dependia disso. Faltavam revogação persistente, onboarding, gerenciamento de usuários, administração global, RLS, lint e diferenciação completa das telas. Os registros do seed eram dados de desenvolvimento. |

## 2. Funcionalidades implementadas

- O Google é o único provedor. A tela contém estado de carregamento, erro e aviso de configuração. A página /acesso orienta quem ainda não tem autorização.
- O servidor valida e-mail verificado, identificador Google, conta, vínculo, organização, domínios, permissões e ciência dos termos. Selecionar uma instituição muda o contexto da URL. Cada leitura e cada mutação verificam o contexto autorizado. A ciência é independente por vínculo e para o contexto global.
- A área global mostra contagens de instituições, contas e administradores. Permite criar, editar e ativar ou desativar escolas, configurar domínios, adesão automática, logotipo HTTPS, cor, contatos, nome abreviado, CNPJ, fuso IANA e padrões das novas instituições. O primeiro administrador institucional é cadastrado junto com a escola. Os demais podem ser associados pela tela Administradores.
- A tabela de usuários inclui imagem ou iniciais, nome, e-mail, instituição, perfil, situação do vínculo, último login e cadastro. Há busca, filtros, ordenação, paginação, convite, edição de função e status, bloqueio e desativação lógica. O cadastro pendente não redefine a identidade de uma conta compartilhada. Não existe exclusão permanente pela interface.
- A área pessoal mostra os dados autenticados, o contexto e as datas. Permite escolher tema e indicador de notificações não lidas. A preferência vale para toda a conta. O logout revoga a sessão no banco.
- A navegação usa as permissões do banco. Professor vê seus próprios dados e atalhos. Operador acompanha o dia, pendências e equipamentos em uso. Administrador vê o painel da instituição. Superadministrador acessa a visão global. Os módulos futuros aparecem como indisponíveis.
- A auditoria registra autenticação, recusas, convites, alterações de acesso, ciência dos termos, preferências, leitura de notificações, instituições e parâmetros. As mudanças são gravadas com os dados afetados na mesma transação. Antes e depois são limitados a campos selecionados. Senhas, segredos e tokens não são incluídos. O horário do último acesso representa o login bem-sucedido para os vínculos elegíveis, não a última visualização de cada página.

## 3. Correções

Retirados o provedor Credentials, a identidade fixa de login, a variável de demonstração e os testes acoplados a esse acesso. Cookies antigos sem uma sessão válida no banco deixam de autorizar rotas. O escopo global foi separado de vínculos institucionais. O seletor e os formulários aguardam a hidratação para evitar que o primeiro clique se perca. O papel restrito recebeu os privilégios de inserção necessários para os valores padrão enviados pelo Prisma. A política de contas recusa inserções com superAdmin. A verificação do último administrador também considera conta ativa e domínio permitido.

## 4. Arquivos criados

- Banco e operação em `prisma/` — `bootstrap.ts`, `runtime.mjs`, `permissions.sql` e três diretórios de migração com `migration.sql` relacionados na seção 7.
- Rotas e proteção — `src/app/acesso/page.tsx`, `src/app/actions.ts`, `src/proxy.ts`.
- Aplicação em `src/application/` — `admin-guard.ts`, `bootstrap.ts`, `google.ts`, `institutions.ts`, `secure.ts`, `session-config.ts`, `session.ts`, `users.ts` e `users-action.ts`.
- Domínio e infraestrutura — `src/domain/institutions.ts`, `src/domain/users.ts`, `src/infrastructure/scope.ts`.
- Componentes em `src/components/` — `action-form.tsx`, `audit.tsx`, `identity-buttons.tsx`, `identity-nav.tsx`, `identity.css`, `institutions.tsx`, `operations.tsx`, `use-hydrated.ts`, `users-dialog.tsx` e `users.tsx`.
- Qualidade — `eslint.config.mjs`, `e2e/run.mjs`, `tests/bootstrap.test.ts`, `tests/google.test.ts`, `tests/institutions.test.ts`, `tests/users.test.ts` e este relatório.

## 5. Arquivos modificados

- `.env.example`, `.github/workflows/ci.yml`, `README.md`, `package.json`, `package-lock.json`, `postcss.config.mjs`, `playwright.config.ts` e configuração do Vitest renomeada de `vitest.config.ts` para `vitest.config.mts`.
- `prisma/schema.prisma`, `prisma/seed.ts`, `src/auth.ts`, `src/application/access.ts`, `src/application/dashboard.ts`, `src/domain/access.ts`.
- `src/app/page.tsx`, `src/app/login/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/components/shell.tsx`.
- `e2e/navigation.spec.ts`, `tests/db.test.ts`, `tests/domain.test.ts`.
- No arquivo local ignorado `.env`, a conta da aplicação foi separada da conexão direta e LOCAL_DEMO foi removida. Não há credenciais no exemplo.

## 6. Banco e isolamento

O enum Role possui TEACHER, IT_OPERATOR, ADMIN e SUPER_ADMIN. RoleDefinition mantém o catálogo relacional. Permission e RolePermission ligam cada perfil às capacidades. User é a identidade compartilhada e guarda o identificador Google único. OrganizationMembership possui status, datas, nome prévio ao login e perfil independente. OrganizationDomain aceita mais de um domínio por escola. OrganizationSettings inclui a opção de adesão. GlobalSettings mantém padrões, Invitation registra o convite e AuthSession registra validade e revogação. AuditLog aceita eventos globais e anônimos. Os novos instantes usam timestamptz.

A conta de execução local é edudevice_app, sem propriedade das tabelas nem BYPASSRLS. O servidor define escopo local à transação no PostgreSQL. Sem escopo, o papel restrito não vê linhas institucionais. A consulta de identidade e o controle global usam escopo global explícito, que não libera o conteúdo operacional das escolas. O diretório compartilhado permite pesquisa pontual do e-mail convidado para associar uma identidade existente. As chaves compostas preservam a integridade dos vínculos.

O escopo do banco é fornecido pelo servidor confiável. RLS protege contra consultas sem filtro. Um cliente com acesso direto ao banco e liberdade de executar SQL não é um usuário final autorizado. Proteja as duas credenciais, em especial a proprietária. O papel de migração e um superusuário podem ignorar RLS. Consulte a [documentação de RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).

## 7. Migrações executadas

| Migração | Resultado |
|---|---|
| 202612280001_base | Já aplicada na instalação original e preservada |
| 202612280002_identity | Papéis, permissões, contas, instituições, convites, sessões e auditoria. Migração de status e domínios existentes. Antigos SUPERADMIN institucionais passam a ADMIN, sem promoção global implícita |
| 202612280003_tenant_rls | Políticas de isolamento nas tabelas institucionais e operacionais |
| 202612280004_account_rls | Políticas de leitura do diretório e restrições de criação e edição de contas |

As quatro foram reproduzidas em um banco vazio nos testes. Prisma validate e migrate status passaram. O diff entre esquema e banco não indicou diferenças. Políticas, gatilhos e permissões SQL têm verificações próprias, pois o diff do Prisma não cobre todas essas estruturas.

## 8. Decisões de arquitetura

A aplicação continua como monólito modular. Componentes de servidor usam os casos de uso. O domínio concentra mapas de páginas, validações e regras. Os perfis são consultados no banco. As Server Actions revalidam sessão, escopo, ciência dos termos e permissões com isolamento serializável. O perfil do próprio usuário não é um campo editável. Mutações de acesso recusam a alteração do próprio vínculo. A CLI só cria o primeiro superadministrador e nunca promove uma conta existente.

O Auth.js usa OAuth/OIDC com PKCE, state e nonce. Um cookie de sessão protegido referencia uma sessão de oito horas revogável, sem guardar os tokens do Google no cliente. O servidor deriva a identidade a partir da sessão e não de dados enviados por formulários. A proteção usa as verificações de origem do Next e os mecanismos CSRF do Auth.js, o escape do React, validações Zod e uma política CSP com nonce por requisição. O limite é de dez callbacks por e-mail verificado por minuto e trinta mutações por usuário por minuto. O reenvio possui intervalo de um minuto. O log de requisições anônimas à área privada limita gravações a vinte por minuto.

Referências de implementação em [segurança de dados no Next.js](https://nextjs.org/docs/app/guides/data-security), [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) e [cálculo do CNPJ pela Receita Federal](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/manual-dv-cnpj.pdf).

## 9. Dependências

Adicionados ESLint 9 e eslint-config-next 16.5.3. Vitest atualizado de 3.2.7 para 5.1.2. As ferramentas de teste, tipos, tsx e TypeScript foram organizados como dependências de desenvolvimento. Para corrigir os alertas do npm audit e manter Prisma 6, @prisma/config usa overrides de deepmerge-ts 8.0.0 e effect 3.22.1. O cliente foi gerado, as migrações foram reproduzidas e os testes passaram após essa mudança. Reavaliar os overrides na próxima atualização do Prisma. Não houve troca de framework, banco ou biblioteca de autenticação.

## 10. Variáveis

DATABASE_URL, DIRECT_URL, AUTH_SECRET, AUTH_URL, AUTH_GOOGLE_ID e AUTH_GOOGLE_SECRET. BOOTSTRAP_ADMIN_NAME e BOOTSTRAP_ADMIN_EMAIL só para a CLI inicial. RESEND_API_KEY e MAIL_FROM são opcionais. ALLOW_LOCAL_SEED é exclusivo de desenvolvimento. A [tabela do README](../README.md) explica a configuração.

## 11. Testes e evidências

| Comando | Resultado local |
|---|---|
| npm run typecheck | TypeScript estrito aprovado |
| npm run lint | ESLint aprovado com limite de zero avisos |
| npm test | 24 testes aprovados em seis arquivos. Nenhum ignorado |
| npm run e2e | Seis cenários aprovados. Quatro de navegador no Chrome e dois de acesso direto ao banco e aos serviços |
| npm audit | Zero vulnerabilidades reportadas na árvore instalada |

Os casos incluem acesso anônimo, professor em página administrativa, administrador em outra escola, inatividade, falta de vínculo, tentativas de alterar a própria função e elevar privilégios, rejeição de acesso sem termos, múltiplas instituições e troca ativa, logout, bloqueio e auditoria. Há também cobertura de validações de instituição, último administrador, associação automática, convites, cadastro global único, filtro ausente no SQL e tentativa de criar superadministrador pelo papel de execução.

Os testes de navegador fornecem uma sessão de teste assinada para um banco descartável após executar a política de identidade. Não há provedor ou endpoint de teste na aplicação. A troca real de códigos OAuth com o Google e a entrega pelo serviço de e-mail não foram testadas.

## 12. Build

`npm run build` concluiu a compilação otimizada do Next.js com Webpack e verificação TypeScript. Rotas de aplicação geradas para /, /login, /acesso, /api/auth/[...nextauth] e página ausente, com proxy de cabeçalhos de segurança.

## 13. Problemas encontrados

A primeira tentativa da migração de identidade falhou por sintaxe. O PostgreSQL reverteu a transação, o histórico foi marcado como revertido e a migração corrigida foi executada com sucesso. A primeira execução de navegador expôs cliques antes da hidratação. Outra rodada detectou permissões insuficientes para os campos padrão de User inseridos pelo Prisma. A nova política separa o cadastro normal do privilégio global. O npm audit inicial indicou sete ocorrências na árvore de dependências. As atualizações e a validação final estão descritas acima.

## 14. Pendências e aceite

**Aceite externo pendente.** Não havia credenciais Google. O código de autenticação está integrado ao banco, mas a autenticação ponta a ponta com uma conta real permanece sem comprovação. Não foi criada uma pessoa superadministradora real sem indicação de identidade. A implantação no Neon, na Vercel e o workflow remoto não foram executados. O envio opcional pelo Resend depende da conta, chave, HTTPS e remetente verificado.

Antes de usar dados reais, revise os textos de termos e privacidade com a instituição, defina retenção, revise os papéis do banco de destino e valide os redirecionamentos HTTPS. As rotinas de escrita de reservas, entregas e inventário continuam fora desta etapa.

## 15. Como executar

Siga o [guia de execução, Google e primeiro cadastro](../README.md). A instalação local usa http://127.0.0.1:3175/login. O servidor exibe a indisponibilidade de login enquanto faltarem as credenciais, sem conceder acesso alternativo.
