-- ============================================================================
-- AGENDA PRO — Migration 002: RPCs, Triggers, Public Booking & Queue Helpers
-- ============================================================================

-- 1. Provisioning of the SINGLE Superadmin (call from SQL Editor or service_role)
CREATE OR REPLACE FUNCTION public.provision_superadmin(
    p_user_id UUID,
    p_full_name TEXT,
    p_email TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'superadmin') THEN
        RAISE EXCEPTION 'Superadmin already exists. Only one superadmin is allowed.';
    END IF;

    INSERT INTO public.profiles (id, full_name, email, role)
    VALUES (p_user_id, p_full_name, p_email, 'superadmin')
    ON CONFLICT (id) DO UPDATE SET role = 'superadmin', full_name = p_full_name;
END;
$$;

-- 2. Register new establishment + owner + 12h trial
CREATE OR REPLACE FUNCTION public.register_company_and_owner(
    p_full_name TEXT,
    p_email TEXT,
    p_phone TEXT,
    p_company_name TEXT,
    p_business_type TEXT DEFAULT 'Outros'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_company_id UUID;
    v_slug TEXT;
    v_trial_hours INTEGER;
    v_instance_name TEXT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    -- Prevent duplicate company creation for same user
    IF EXISTS (SELECT 1 FROM public.company_members WHERE user_id = v_user_id) THEN
        SELECT company_id INTO v_company_id FROM public.company_members WHERE user_id = v_user_id LIMIT 1;
        RETURN jsonb_build_object('company_id', v_company_id, 'already_exists', true);
    END IF;

    -- Get trial_hours from platform_settings
    SELECT COALESCE(trial_hours, 12) INTO v_trial_hours FROM public.platform_settings LIMIT 1;

    -- Create profile
    INSERT INTO public.profiles (id, full_name, email, phone, role)
    VALUES (v_user_id, p_full_name, p_email, p_phone, 'owner')
    ON CONFLICT (id) DO NOTHING;

    -- Generate unique slug
    v_slug := lower(regexp_replace(p_company_name, '[^a-zA-Z0-9]+', '-', 'g'));
    v_slug := trim(both '-' from v_slug);
    IF v_slug = '' THEN v_slug := 'empresa'; END IF;
    v_slug := v_slug || '-' || substr(md5(random()::text), 1, 5);

    -- Create company
    INSERT INTO public.companies (name, slug, business_type, owner_id, phone, whatsapp, email)
    VALUES (p_company_name, v_slug, p_business_type, v_user_id, p_phone, p_phone, p_email)
    RETURNING id INTO v_company_id;

    -- Link owner
    INSERT INTO public.company_members (company_id, user_id, role)
    VALUES (v_company_id, v_user_id, 'owner');

    -- Create 12-hour trial license based on server NOW()
    INSERT INTO public.subscriptions_or_licenses (company_id, status, trial_started_at, trial_ends_at)
    VALUES (v_company_id, 'trial', NOW(), NOW() + (v_trial_hours || ' hours')::INTERVAL);

    -- Create default company settings
    INSERT INTO public.company_settings (company_id) VALUES (v_company_id);

    -- Create WhatsApp session record
    v_instance_name := 'agendapro_' || replace(v_company_id::text, '-', '');
    INSERT INTO public.whatsapp_sessions (company_id, instance_name, status)
    VALUES (v_company_id, v_instance_name, 'disconnected');

    -- Create default WhatsApp templates
    INSERT INTO public.whatsapp_templates (company_id, template_key, title, content) VALUES
    (v_company_id, 'confirmation', 'Confirmação de Agendamento', 'Olá {cliente}! Seu agendamento de *{servico}* com *{profissional}* em *{estabelecimento}* foi confirmado para o dia *{data}* às *{horario}*. Qualquer dúvida, estamos à disposição!'),
    (v_company_id, 'owner_notification', 'Notificação do Proprietário', 'Novo agendamento! Cliente: *{cliente}* ({telefone}) | Serviço: *{servico}* | Profissional: *{profissional}* | Data: *{data}* às *{horario}*.'),
    (v_company_id, 'reminder', 'Lembrete no Dia', 'Bom dia {cliente}! Lembrando do seu agendamento hoje às *{horario}* para *{servico}* com *{profissional}* em *{estabelecimento}*. Esperamos você!'),
    (v_company_id, 'cancellation', 'Cancelamento', 'Olá {cliente}, informamos que seu agendamento de *{servico}* no dia *{data}* às *{horario}* em *{estabelecimento}* foi cancelado.'),
    (v_company_id, 'reschedule', 'Reagendamento', 'Olá {cliente}! Seu agendamento de *{servico}* em *{estabelecimento}* foi reagendado para o dia *{data}* às *{horario}* com *{profissional}*.');

    RETURN jsonb_build_object('company_id', v_company_id, 'slug', v_slug);
END;
$$;

-- 3. Public Booking Data for /agendar/:slug
CREATE OR REPLACE FUNCTION public.get_public_company_booking_data(p_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
    v_company RECORD;
    v_services JSONB;
    v_professionals JSONB;
    v_prof_services JSONB;
    v_working_hours JSONB;
BEGIN
    SELECT id, name, slug, business_type, phone, whatsapp, address, logo_url, cover_url, primary_color
    INTO v_company
    FROM public.companies
    WHERE slug = p_slug AND is_deleted = FALSE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'Estabelecimento não encontrado');
    END IF;

    IF NOT public.has_active_license(v_company.id) THEN
        RETURN jsonb_build_object('error', 'Agendamento online temporariamente indisponível');
    END IF;

    SELECT COALESCE(jsonb_agg(s ORDER BY s.name), '[]'::jsonb) INTO v_services
    FROM public.services s
    WHERE s.company_id = v_company.id AND s.is_active = TRUE;

    SELECT COALESCE(jsonb_agg(p ORDER BY p.name), '[]'::jsonb) INTO v_professionals
    FROM public.professionals p
    WHERE p.company_id = v_company.id AND p.is_active = TRUE;

    SELECT COALESCE(jsonb_agg(ps), '[]'::jsonb) INTO v_prof_services
    FROM public.professional_services ps
    WHERE ps.company_id = v_company.id;

    SELECT COALESCE(jsonb_agg(wh), '[]'::jsonb) INTO v_working_hours
    FROM public.working_hours wh
    WHERE wh.company_id = v_company.id;

    RETURN jsonb_build_object(
        'company', to_jsonb(v_company),
        'services', v_services,
        'professionals', v_professionals,
        'professional_services', v_prof_services,
        'working_hours', v_working_hours
    );
END;
$$;

-- 4. Create Public Appointment with Backend Conflict Check & WhatsApp Queueing
CREATE OR REPLACE FUNCTION public.create_public_appointment(
    p_company_id UUID,
    p_service_id UUID,
    p_professional_id UUID,
    p_start_at TIMESTAMPTZ,
    p_customer_name TEXT,
    p_customer_phone TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_service RECORD;
    v_professional RECORD;
    v_company RECORD;
    v_settings RECORD;
    v_end_at TIMESTAMPTZ;
    v_customer_id UUID;
    v_appointment_id UUID;
    v_conflict BOOLEAN;
    v_tpl_confirm TEXT;
    v_tpl_owner TEXT;
    v_date_str TEXT;
    v_time_str TEXT;
BEGIN
    IF NOT public.has_active_license(p_company_id) THEN
        RAISE EXCEPTION 'Estabelecimento sem licença ativa';
    END IF;

    SELECT * INTO v_company FROM public.companies WHERE id = p_company_id;
    SELECT * INTO v_service FROM public.services WHERE id = p_service_id AND company_id = p_company_id AND is_active = TRUE;
    SELECT * INTO v_professional FROM public.professionals WHERE id = p_professional_id AND company_id = p_company_id AND is_active = TRUE;
    SELECT * INTO v_settings FROM public.company_settings WHERE company_id = p_company_id;

    IF NOT FOUND OR v_service IS NULL OR v_professional IS NULL THEN
        RAISE EXCEPTION 'Serviço ou profissional inválido';
    END IF;

    v_end_at := p_start_at + ((v_service.duration_minutes + v_service.buffer_minutes) || ' minutes')::INTERVAL;

    -- Check for overlapping appointments
    SELECT EXISTS (
        SELECT 1 FROM public.appointments
        WHERE professional_id = p_professional_id
          AND status IN ('pending', 'confirmed')
          AND (start_at, end_at) OVERLAPS (p_start_at, v_end_at)
    ) INTO v_conflict;

    IF v_conflict THEN
        RAISE EXCEPTION 'Horário já reservado. Por favor, escolha outro horário.';
    END IF;

    -- Check blocked times
    SELECT EXISTS (
        SELECT 1 FROM public.blocked_times
        WHERE company_id = p_company_id
          AND (professional_id IS NULL OR professional_id = p_professional_id)
          AND (start_at, end_at) OVERLAPS (p_start_at, v_end_at)
    ) INTO v_conflict;

    IF v_conflict THEN
        RAISE EXCEPTION 'Horário bloqueado pelo estabelecimento.';
    END IF;

    -- Upsert customer
    SELECT id INTO v_customer_id FROM public.customers
    WHERE company_id = p_company_id AND phone = p_customer_phone LIMIT 1;

    IF v_customer_id IS NULL THEN
        INSERT INTO public.customers (company_id, name, phone, whatsapp)
        VALUES (p_company_id, p_customer_name, p_customer_phone, p_customer_phone)
        RETURNING id INTO v_customer_id;
    END IF;

    -- Create appointment
    INSERT INTO public.appointments (
        company_id, customer_id, professional_id, service_id,
        start_at, end_at, price, status, source
    )
    VALUES (
        p_company_id, v_customer_id, p_professional_id, p_service_id,
        p_start_at, v_end_at, v_service.price, 'confirmed', 'online'
    )
    RETURNING id INTO v_appointment_id;

    -- Log event
    INSERT INTO public.appointment_events (company_id, appointment_id, event_type, description)
    VALUES (p_company_id, v_appointment_id, 'created_online', 'Agendamento realizado pelo link público');

    -- Queue WhatsApp Confirmation if enabled
    v_date_str := to_char(p_start_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY');
    v_time_str := to_char(p_start_at AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI');

    IF COALESCE(v_settings.auto_confirm_whatsapp, TRUE) THEN
        SELECT content INTO v_tpl_confirm FROM public.whatsapp_templates
        WHERE company_id = p_company_id AND template_key = 'confirmation' AND is_active = TRUE;

        IF v_tpl_confirm IS NOT NULL THEN
            v_tpl_confirm := replace(v_tpl_confirm, '{cliente}', p_customer_name);
            v_tpl_confirm := replace(v_tpl_confirm, '{estabelecimento}', v_company.name);
            v_tpl_confirm := replace(v_tpl_confirm, '{servico}', v_service.name);
            v_tpl_confirm := replace(v_tpl_confirm, '{profissional}', v_professional.name);
            v_tpl_confirm := replace(v_tpl_confirm, '{data}', v_date_str);
            v_tpl_confirm := replace(v_tpl_confirm, '{horario}', v_time_str);
            v_tpl_confirm := replace(v_tpl_confirm, '{telefone}', p_customer_phone);

            INSERT INTO public.whatsapp_message_queue (
                company_id, appointment_id, customer_id, recipient_phone, message_body, message_type, idempotency_key
            ) VALUES (
                p_company_id, v_appointment_id, v_customer_id, p_customer_phone, v_tpl_confirm, 'confirmation',
                'confirm_' || v_appointment_id::text
            ) ON CONFLICT (idempotency_key) DO NOTHING;
        END IF;
    END IF;

    -- Queue Owner Notification if enabled
    IF COALESCE(v_settings.notify_owner_whatsapp, TRUE) AND COALESCE(v_company.whatsapp, '') <> '' THEN
        SELECT content INTO v_tpl_owner FROM public.whatsapp_templates
        WHERE company_id = p_company_id AND template_key = 'owner_notification' AND is_active = TRUE;

        IF v_tpl_owner IS NOT NULL THEN
            v_tpl_owner := replace(v_tpl_owner, '{cliente}', p_customer_name);
            v_tpl_owner := replace(v_tpl_owner, '{estabelecimento}', v_company.name);
            v_tpl_owner := replace(v_tpl_owner, '{servico}', v_service.name);
            v_tpl_owner := replace(v_tpl_owner, '{profissional}', v_professional.name);
            v_tpl_owner := replace(v_tpl_owner, '{data}', v_date_str);
            v_tpl_owner := replace(v_tpl_owner, '{horario}', v_time_str);
            v_tpl_owner := replace(v_tpl_owner, '{telefone}', p_customer_phone);

            INSERT INTO public.whatsapp_message_queue (
                company_id, appointment_id, customer_id, recipient_phone, message_body, message_type, idempotency_key
            ) VALUES (
                p_company_id, v_appointment_id, v_customer_id, v_company.whatsapp, v_tpl_owner, 'owner_notification',
                'owner_' || v_appointment_id::text
            ) ON CONFLICT (idempotency_key) DO NOTHING;
        END IF;
    END IF;

    RETURN jsonb_build_object('appointment_id', v_appointment_id, 'status', 'confirmed');
END;
$$;
