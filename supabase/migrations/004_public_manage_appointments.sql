-- Public customer appointment lookup, cancel, and reschedule RPCs

CREATE OR REPLACE FUNCTION public.get_public_customer_appointments(
  p_company_id UUID,
  p_phone TEXT
)
RETURNS TABLE (
  id UUID,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  status TEXT,
  service_id UUID,
  service_name TEXT,
  duration_minutes INT,
  professional_id UUID,
  professional_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_clean_phone TEXT;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) < 8 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    a.id,
    a.start_at,
    a.end_at,
    a.status::TEXT,
    a.service_id,
    s.name::TEXT AS service_name,
    COALESCE(s.duration_minutes, 30)::INT AS duration_minutes,
    a.professional_id,
    p.name::TEXT AS professional_name
  FROM public.appointments a
  JOIN public.customers c ON c.id = a.customer_id
  JOIN public.services s ON s.id = a.service_id
  JOIN public.professionals p ON p.id = a.professional_id
  WHERE a.company_id = p_company_id
    AND a.status IN ('confirmed', 'pending')
    AND a.start_at >= NOW()
    AND regexp_replace(COALESCE(c.phone, ''), '\D', '', 'g') LIKE '%' || right(v_clean_phone, 8)
  ORDER BY a.start_at ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_public_appointment(
  p_company_id UUID,
  p_appointment_id UUID,
  p_phone TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_clean_phone TEXT;
  v_updated INT;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) < 8 THEN
    RAISE EXCEPTION 'Telefone inválido';
  END IF;

  UPDATE public.appointments a
  SET status = 'cancelled', updated_at = NOW()
  FROM public.customers c
  WHERE a.id = p_appointment_id
    AND a.company_id = p_company_id
    AND a.customer_id = c.id
    AND a.status IN ('confirmed', 'pending')
    AND regexp_replace(COALESCE(c.phone, ''), '\D', '', 'g') LIKE '%' || right(v_clean_phone, 8);

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Agendamento não encontrado ou já cancelado';
  END IF;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_public_appointment(
  p_company_id UUID,
  p_appointment_id UUID,
  p_phone TEXT,
  p_new_start_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_clean_phone TEXT;
  v_duration INT;
  v_updated INT;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) < 8 THEN
    RAISE EXCEPTION 'Telefone inválido';
  END IF;

  SELECT COALESCE(s.duration_minutes, 30)
  INTO v_duration
  FROM public.appointments a
  JOIN public.services s ON s.id = a.service_id
  WHERE a.id = p_appointment_id AND a.company_id = p_company_id;

  IF v_duration IS NULL THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;

  UPDATE public.appointments a
  SET
    start_at = p_new_start_at,
    end_at = p_new_start_at + (v_duration || ' minutes')::INTERVAL,
    updated_at = NOW()
  FROM public.customers c
  WHERE a.id = p_appointment_id
    AND a.company_id = p_company_id
    AND a.customer_id = c.id
    AND a.status IN ('confirmed', 'pending')
    AND regexp_replace(COALESCE(c.phone, ''), '\D', '', 'g') LIKE '%' || right(v_clean_phone, 8);

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Não foi possível reagendar este horário';
  END IF;

  RETURN TRUE;
END;
$$;
