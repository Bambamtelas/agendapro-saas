-- ============================================================================
-- AGENDA PRO — SAAS UNIVERSAL DE AGENDAMENTOS
-- Migration 001: Core Schema, Multi-Tenant, Licensing, CRM, WhatsApp & RLS
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ENUMS
-- ============================================================================
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('superadmin', 'owner', 'staff');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE license_status AS ENUM ('trial', 'expired', 'pending_payment', 'active_lifetime', 'suspended');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE appointment_status AS ENUM ('pending', 'confirmed', 'completed', 'cancelled', 'no_show');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE whatsapp_connection_status AS ENUM ('disconnected', 'connecting', 'connected', 'error');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- ============================================================================
-- 2. PLATFORM & SUPERADMIN TABLES
-- ============================================================================

-- Global SaaS Commercial & Integration Settings (Single row, superadmin only)
CREATE TABLE IF NOT EXISTS public.platform_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    app_name TEXT NOT NULL DEFAULT 'AgendaPro',
    activation_price NUMERIC(10,2) NOT NULL DEFAULT 69.90,
    trial_hours INTEGER NOT NULL DEFAULT 12,
    currency TEXT NOT NULL DEFAULT 'BRL',
    activation_message TEXT NOT NULL DEFAULT 'Seu período de teste gratuito chegou ao fim! Gostou do AgendaPro? Ative agora seu acesso vitalício e continue utilizando todas as funcionalidades sem mensalidades e sem cobranças recorrentes. Pagamento único. Acesso para sempre.',
    support_email TEXT DEFAULT 'suporte@agendapro.com.br',
    support_whatsapp TEXT DEFAULT '',
    mp_environment TEXT NOT NULL DEFAULT 'production' CHECK (mp_environment IN ('sandbox', 'production')),
    mp_access_token_encrypted TEXT DEFAULT '',
    mp_webhook_secret TEXT DEFAULT '',
    mp_status TEXT NOT NULL DEFAULT 'unconfigured',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Insert default platform settings if empty
INSERT INTO public.platform_settings (app_name, activation_price, trial_hours, currency)
SELECT 'AgendaPro', 69.90, 12, 'BRL'
WHERE NOT EXISTS (SELECT 1 FROM public.platform_settings);

-- Global WhatsApp API Provider Configuration (Superadmin only)
CREATE TABLE IF NOT EXISTS public.whatsapp_integrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    provider_type TEXT NOT NULL DEFAULT 'evolution_api',
    base_url TEXT NOT NULL DEFAULT '',
    global_token_encrypted TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    extra_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.whatsapp_integrations (provider_type, is_active)
SELECT 'evolution_api', FALSE
WHERE NOT EXISTS (SELECT 1 FROM public.whatsapp_integrations);

-- ============================================================================
-- 3. USERS & MULTI-TENANT COMPANIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT DEFAULT '',
    avatar_url TEXT DEFAULT '',
    role user_role NOT NULL DEFAULT 'owner',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce at most ONE superadmin in the entire database
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_superadmin ON public.profiles (role) WHERE role = 'superadmin';

CREATE TABLE IF NOT EXISTS public.companies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    business_type TEXT DEFAULT 'Outros',
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    phone TEXT DEFAULT '',
    whatsapp TEXT DEFAULT '',
    email TEXT DEFAULT '',
    address TEXT DEFAULT '',
    logo_url TEXT DEFAULT '',
    cover_url TEXT DEFAULT '',
    primary_color TEXT NOT NULL DEFAULT '#7C3AED',
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.company_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'staff')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(company_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.company_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
    reminder_hour TIME NOT NULL DEFAULT '08:00:00',
    auto_confirm_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
    notify_owner_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
    auto_reminder_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
    auto_cancel_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
    auto_reschedule_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
    booking_advance_hours INTEGER NOT NULL DEFAULT 1,
    booking_max_days INTEGER NOT NULL DEFAULT 60,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. LICENSING & PAYMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.subscriptions_or_licenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
    status license_status NOT NULL DEFAULT 'trial',
    trial_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '12 hours'),
    activated_at TIMESTAMPTZ,
    activation_type TEXT CHECK (activation_type IN ('payment', 'manual')),
    activated_by UUID REFERENCES public.profiles(id),
    activation_reason TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    payment_id TEXT UNIQUE,
    preference_id TEXT,
    external_reference TEXT NOT NULL,
    amount NUMERIC(10,2) NOT NULL,
    currency TEXT NOT NULL DEFAULT 'BRL',
    status TEXT NOT NULL DEFAULT 'pending',
    payment_method TEXT DEFAULT '',
    raw_payload JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    approved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_id UUID NOT NULL REFERENCES public.profiles(id),
    target_company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. SERVICES, PROFESSIONALS & SCHEDULE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.services (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    image_url TEXT DEFAULT '',
    price NUMERIC(10,2) NOT NULL DEFAULT 0,
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    buffer_minutes INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.professionals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    photo_url TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    whatsapp TEXT DEFAULT '',
    email TEXT DEFAULT '',
    specialty TEXT DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.professional_services (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
    UNIQUE(professional_id, service_id)
);

-- day_of_week: 0 = Sunday, 1 = Monday ... 6 = Saturday
CREATE TABLE IF NOT EXISTS public.working_hours (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time TIME NOT NULL DEFAULT '09:00:00',
    end_time TIME NOT NULL DEFAULT '18:00:00',
    break_start TIME,
    break_end TIME,
    is_working BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE(professional_id, day_of_week)
);

CREATE TABLE IF NOT EXISTS public.blocked_times (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    professional_id UUID REFERENCES public.professionals(id) ON DELETE CASCADE,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    reason TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. CUSTOMERS (CRM) & APPOINTMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.customers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    whatsapp TEXT DEFAULT '',
    email TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    total_spent NUMERIC(10,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_company_phone ON public.customers(company_id, phone);

CREATE TABLE IF NOT EXISTS public.appointments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    price NUMERIC(10,2) NOT NULL DEFAULT 0,
    status appointment_status NOT NULL DEFAULT 'confirmed',
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'online')),
    notes TEXT DEFAULT '',
    reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_company_date ON public.appointments(company_id, start_at);
CREATE INDEX IF NOT EXISTS idx_appointments_prof_date ON public.appointments(professional_id, start_at);

CREATE TABLE IF NOT EXISTS public.appointment_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    description TEXT DEFAULT '',
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. WHATSAPP SESSIONS, TEMPLATES, QUEUE & LOGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
    instance_name TEXT NOT NULL UNIQUE,
    status whatsapp_connection_status NOT NULL DEFAULT 'disconnected',
    connected_phone TEXT DEFAULT '',
    connected_name TEXT DEFAULT '',
    qr_code_base64 TEXT DEFAULT '',
    last_error TEXT DEFAULT '',
    last_checked_at TIMESTAMPTZ,
    connected_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    template_key TEXT NOT NULL CHECK (template_key IN ('confirmation', 'owner_notification', 'reminder', 'cancellation', 'reschedule')),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(company_id, template_key)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_message_queue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    recipient_phone TEXT NOT NULL,
    message_body TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'automation',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    idempotency_key TEXT UNIQUE,
    last_error TEXT DEFAULT '',
    scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.whatsapp_message_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    queue_id UUID REFERENCES public.whatsapp_message_queue(id) ON DELETE SET NULL,
    recipient_phone TEXT NOT NULL,
    message_body TEXT NOT NULL,
    message_type TEXT NOT NULL,
    status TEXT NOT NULL,
    provider_response JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. SECURITY HELPER FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'superadmin'
    );
$$;

CREATE OR REPLACE FUNCTION public.get_user_company_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT company_id FROM public.company_members
    WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.has_active_license(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
    v_license RECORD;
    v_deleted BOOLEAN;
BEGIN
    SELECT is_deleted INTO v_deleted FROM public.companies WHERE id = p_company_id;
    IF v_deleted IS TRUE THEN
        RETURN FALSE;
    END IF;

    SELECT * INTO v_license FROM public.subscriptions_or_licenses WHERE company_id = p_company_id;
    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_license.status = 'active_lifetime' THEN
        RETURN TRUE;
    END IF;

    IF v_license.status = 'trial' AND v_license.trial_ends_at > NOW() THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_server_time()
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
AS $$
    SELECT NOW();
$$;

CREATE OR REPLACE FUNCTION public.get_public_platform_config()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT jsonb_build_object(
        'app_name', app_name,
        'activation_price', activation_price,
        'trial_hours', trial_hours,
        'currency', currency,
        'activation_message', activation_message,
        'support_email', support_email,
        'support_whatsapp', support_whatsapp
    )
    FROM public.platform_settings
    LIMIT 1;
$$;

-- ============================================================================
-- 9. ENABLE ROW LEVEL SECURITY (RLS)
-- ============================================================================

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions_or_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_times ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_message_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_message_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 10. RLS POLICIES
-- ============================================================================

-- Platform & Global WhatsApp & Audit Logs: SUPERADMIN ONLY
CREATE POLICY "Superadmin full access platform_settings" ON public.platform_settings
    FOR ALL USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

CREATE POLICY "Superadmin full access whatsapp_integrations" ON public.whatsapp_integrations
    FOR ALL USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

CREATE POLICY "Superadmin full access admin_audit_logs" ON public.admin_audit_logs
    FOR ALL USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

-- Profiles: Users can read/update own profile (cannot change role), Superadmin can read all
CREATE POLICY "Users read own profile" ON public.profiles
    FOR SELECT USING (id = auth.uid() OR public.is_superadmin());

CREATE POLICY "Users update own profile" ON public.profiles
    FOR UPDATE USING (id = auth.uid())
    WITH CHECK (id = auth.uid() AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()));

-- Companies: Members can read own company; Superadmin full access
CREATE POLICY "Members read own company" ON public.companies
    FOR SELECT USING (id IN (SELECT public.get_user_company_ids()) OR public.is_superadmin());

CREATE POLICY "Owners update own company" ON public.companies
    FOR UPDATE USING (id IN (SELECT public.get_user_company_ids()) AND public.has_active_license(id))
    WITH CHECK (id IN (SELECT public.get_user_company_ids()) AND public.has_active_license(id));

CREATE POLICY "Superadmin manage companies" ON public.companies
    FOR ALL USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

-- Company Members
CREATE POLICY "Members read company_members" ON public.company_members
    FOR SELECT USING (company_id IN (SELECT public.get_user_company_ids()) OR public.is_superadmin());

-- Licenses: Members can read own license; ONLY Superadmin or Service Role can modify
CREATE POLICY "Members read own license" ON public.subscriptions_or_licenses
    FOR SELECT USING (company_id IN (SELECT public.get_user_company_ids()) OR public.is_superadmin());

CREATE POLICY "Superadmin manage licenses" ON public.subscriptions_or_licenses
    FOR ALL USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

-- Payments: Members can read own payments; Superadmin can read all
CREATE POLICY "Members read own payments" ON public.payments
    FOR SELECT USING (company_id IN (SELECT public.get_user_company_ids()) OR public.is_superadmin());

-- Tenant-scoped tables: Read allowed for members (so data is preserved & viewable if needed),
-- WRITE (INSERT/UPDATE/DELETE) strictly requires public.has_active_license(company_id)!
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'company_settings', 'services', 'professionals', 'professional_services',
        'working_hours', 'blocked_times', 'customers', 'appointments',
        'appointment_events', 'whatsapp_sessions', 'whatsapp_templates',
        'whatsapp_message_queue', 'whatsapp_message_logs'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        EXECUTE format('
            CREATE POLICY "Tenant read %1$s" ON public.%1$s
            FOR SELECT USING (company_id IN (SELECT public.get_user_company_ids()) OR public.is_superadmin());
        ', tbl);

        EXECUTE format('
            CREATE POLICY "Tenant write %1$s" ON public.%1$s
            FOR INSERT WITH CHECK (company_id IN (SELECT public.get_user_company_ids()) AND public.has_active_license(company_id));
        ', tbl);

        EXECUTE format('
            CREATE POLICY "Tenant update %1$s" ON public.%1$s
            FOR UPDATE USING (company_id IN (SELECT public.get_user_company_ids()) AND public.has_active_license(company_id))
            WITH CHECK (company_id IN (SELECT public.get_user_company_ids()) AND public.has_active_license(company_id));
        ', tbl);

        EXECUTE format('
            CREATE POLICY "Tenant delete %1$s" ON public.%1$s
            FOR DELETE USING (company_id IN (SELECT public.get_user_company_ids()) AND public.has_active_license(company_id));
        ', tbl);
    END LOOP;
END $$;
