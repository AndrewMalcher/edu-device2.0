# EduDevice

O EduDevice organiza o acesso de escolas a recursos tecnológicos. A Etapa 2 inclui login Google, usuários, instituições, perfis, auditoria e as consultas da primeira entrega. Veja o [relatório técnico e critérios de aceite](docs/etapa-2.md).

## Executar neste computador

Use Node 22.13 ou posterior da série 22 e PowerShell. O PostgreSQL privado está em 127.0.0.1 na porta 54932. Os binários e o banco ficam em `.local`, fora do Git. Se o banco estiver parado após reiniciar o Windows, execute na raiz:

```powershell
& .\.local\node_modules\@embedded-postgres\windows-x64\native\bin\pg_ctl.exe -D .local/db -l .local/db.log -o "-p 54932 -h 127.0.0.1" start
```

O banco local já foi migrado e a conexão da aplicação usa o papel restrito `edudevice_app`. O banco preserva a escola e as seis contas fictícias da primeira etapa. Esses dados não concedem acesso por conta própria. Não há login de demonstração. Em uma instalação já configurada, execute:

```powershell
npm.cmd run dev -- --hostname 127.0.0.1 --port 3175
```

Abra [a tela de login](http://127.0.0.1:3175/login). Sem as chaves Google, a página informa a pendência e desabilita o botão. Para parar, encerre o servidor Next e execute o mesmo pg_ctl com `-D .local/db stop`. Pare o Next antes de regenerar o Prisma no Windows.

## Instalação limpa

1. Crie um banco PostgreSQL e uma conta proprietária para migrações. Crie outra conta de login para a aplicação, sem propriedade de tabelas, privilégios de administração, herança de papéis privilegiados ou BYPASSRLS. A [documentação do PostgreSQL](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) descreve as exceções à segurança por linha.
2. Copie `.env.example` para `.env` somente em instalações novas. Configure as variáveis da tabela. Não use dados reais no seed.
3. Execute `npm ci` e `npx prisma migrate deploy`. Execute [prisma/permissions.sql](prisma/permissions.sql) como proprietário no banco migrado, substituindo edudevice_app pelo nome da conta de execução. Revise os grants a cada mudança de schema. Use um banco ou schema exclusivo para o projeto.
4. Defina as credenciais do Google e provisione o primeiro administrador global conforme as instruções abaixo. Execute o servidor de desenvolvimento.
5. Para dados opcionais de demonstração, o seed exige `ALLOW_LOCAL_SEED=1`, ambiente fora de produção e conexão direta em 127.0.0.1 com o banco edudevice. Execute `npm run seed` e remova a opção. Repetir o seed preserva a escola já existente.

| Variável | Utilização |
|---|---|
| DATABASE_URL | Conexão da conta restrita, agrupada no Neon |
| DIRECT_URL | Conexão direta do proprietário para migrações, bootstrap e testes locais. Restrinja-a aos processos de administração |
| AUTH_SECRET | Segredo aleatório exclusivo por ambiente. Gere com `node -p "require('node:crypto').randomBytes(48).toString('hex')"` |
| AUTH_URL | Origem exata do site, sem caminho. Use http://127.0.0.1:3175 localmente e HTTPS em produção |
| AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET | Cliente web do Google, exclusivamente no servidor |
| BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME | E-mail da conta Google e nome da pessoa responsável, apenas durante o cadastro inicial |
| RESEND_API_KEY, MAIL_FROM | Opcionais. Chave do Resend e remetente verificado. Exigem AUTH_URL HTTPS |
| ALLOW_LOCAL_SEED | Opcional. Só autoriza a criação dos dados locais de desenvolvimento |

## Configurar o Google e o primeiro acesso

1. Em [Google Cloud](https://console.cloud.google.com/), escolha o projeto, configure a identidade do app e o público da tela de consentimento. Se estiver em teste, inclua as contas de teste permitidas.
2. Crie um cliente OAuth do tipo aplicação web. Cadastre a origem local e o URI de redirecionamento exato `http://127.0.0.1:3175/api/auth/callback/google`. Cadastre também o URI HTTPS da implantação com o mesmo caminho. Confira [Auth.js com Google](https://authjs.dev/getting-started/providers/google) e [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
3. Salve o ID, o segredo do cliente e a origem nas variáveis do servidor. Reinicie o Next. Não exponha os valores com prefixo NEXT_PUBLIC.
4. Em um terminal administrativo com DIRECT_URL, informe as duas variáveis de bootstrap e rode o comando abaixo. A CLI recusa uma conta já existente e impede um segundo cadastro global. Não cria sessão.

```powershell
$env:BOOTSTRAP_ADMIN_EMAIL = Read-Host "E-mail Google do primeiro administrador global"
$env:BOOTSTRAP_ADMIN_NAME = Read-Host "Nome completo"
npm.cmd run bootstrap
Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL, Env:BOOTSTRAP_ADMIN_NAME
```

5. Entre com essa conta, confirme a ciência dos termos e use **Instituições → Nova instituição**. Informe uma segunda pessoa como administradora inicial. Para adicionar outros vínculos, use **Usuários** ou **Administradores**. A validação do CNPJ verifica o formato e os dígitos, sem consultar a situação cadastral na Receita.
6. Cadastros pendentes passam a ativos quando a identidade Google verificada corresponder ao e-mail e ao domínio permitido. O convite aponta para o login e não contém token de autorização. Quando configurado, o [Resend](https://resend.com/docs/api-reference/emails/send-email) recebe a solicitação após a confirmação da transação. A aceitação pelo serviço não garante entrega. Sem serviço, comunique a URL por um canal institucional.
7. Para adesão por domínio, o superadministrador deve confirmar que a escola controla os domínios cadastrados. A adesão exige também a declaração hd do Google Workspace correspondente ao domínio do e-mail. Só cria vínculos TEACHER e mantém os bloqueios.

## Verificações e entrega

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run e2e
npm.cmd run build
npm.cmd audit
```

Os testes de integração requerem PostgreSQL local migrado e usam transações revertidas. Os testes de navegador exigem DIRECT_URL em 127.0.0.1 com permissão para criar banco e papel temporários, Chrome no Windows ou `npx playwright install --with-deps chromium` no Linux. Pare o servidor de desenvolvimento antes dos E2E. O executor cria e descarta um banco aleatório e um papel restrito. A porta do teste é 3176. Use `npm run e2e` para fornecer o isolamento. Os testes autenticados começam depois da validação externa da identidade.

No Neon, use TLS e separe as credenciais de migração e execução. Na Vercel, configure as variáveis de execução para cada ambiente. A geração do Prisma ocorre na instalação. Não disponibilize a conta proprietária ao processo web. A etapa opcional de implantação no GitHub Actions usa o ambiente production, os segredos DATABASE_URL, DIRECT_URL e VERCEL_DEPLOY_HOOK e a variável ENABLE_DEPLOY=true na main. O pipeline solicita a implantação após os testes. Valide o resultado no provedor. Não habilite o seed em produção.
