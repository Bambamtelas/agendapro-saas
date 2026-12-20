# AgendaPro — SaaS Universal de Agendamentos

Plataforma SaaS multi-tenant para agendamentos, CRM, pagamentos únicos vitalícios (Mercado Pago) e automações no WhatsApp via QR Code.

---

## Checklist de Deploy (Shard Cloud + Supabase)

### 1. Frontend (Shard Cloud)
1. Acesse [https://shardcloud.app/](https://shardcloud.app/) e crie um novo projeto/aplicação.
2. Conecte seu repositório Git ou faça upload dos arquivos do projeto (sem a pasta `node_modules`).
3. Configure:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **SPA Fallback:** Redirecionar todas as rotas para `index.html`
4. Adicione as **Variáveis de Ambiente**:
   - `VITE_SUPABASE_URL` = `https://eoarxupjnebomjlszano.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `sb_publishable_L8xpyltfIa4Zc1nTHh1f7Q_gvJyGO4n`

### 2. Banco de Dados Supabase
*(Já executado se você rodou os scripts no SQL Editor)*
- `supabase/migrations/001_initial_schema.sql`
- `supabase/migrations/002_rpc_and_triggers.sql`

### 3. Provisionar Superadministrador (Apenas 1 conta)
1. No painel do Supabase, vá em **Authentication > Users** e crie o usuário administrador.
2. Copie o **UUID** do usuário criado e execute no **SQL Editor**:
   ```sql
   SELECT public.provision_superadmin('UUID_DO_USUARIO', 'Seu Nome', 'seu@email.com');
   ```

### 4. Deploy das Edge Functions (Supabase CLI)
```bash
supabase login
supabase link --project-ref eoarxupjnebomjlszano
supabase functions deploy create-mp-preference
supabase functions deploy mp-webhook
supabase functions deploy whatsapp-manager
supabase functions deploy process-whatsapp-queue
```

### 5. Configurações no Painel Superadmin
Após fazer login com a conta de Superadministrador:
1. Acesse **Integrações Globais** e cadastre seu **Access Token do Mercado Pago** e a **URL + Token Global da Evolution API (WhatsApp)**.
2. Acesse **Configurações do SaaS** para ajustar o valor de ativação (padrão `R$ 69,90`) e duração do teste (padrão `12 horas`).
