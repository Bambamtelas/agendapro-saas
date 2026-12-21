import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    );

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { company_id, return_url } = await req.json();

    // Verify user belongs to company
    const { data: member } = await supabaseAdmin
      .from('company_members')
      .select('company_id')
      .eq('company_id', company_id)
      .eq('user_id', user.id)
      .single();

    if (!member) {
      return new Response(JSON.stringify({ error: 'Empresa não encontrada' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Fetch platform settings (price, currency, MP token)
    const { data: settings, error: settingsError } = await supabaseAdmin
      .from('platform_settings')
      .select('*')
      .limit(1)
      .single();

    if (settingsError || !settings || !settings.mp_access_token_encrypted) {
      return new Response(JSON.stringify({ error: 'Integração Mercado Pago não configurada pelo administrador' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const externalReference = `${company_id}|${user.id}|${Date.now()}`;
    const webhookUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/mp-webhook`;

    const pixPayload = {
      transaction_amount: Number(settings.activation_price),
      description: `${settings.app_name} — Ativação Vitalícia`,
      payment_method_id: 'pix',
      payer: {
        email: user.email,
      },
      external_reference: externalReference,
      notification_url: webhookUrl,
    };

    const mpResponse = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${settings.mp_access_token_encrypted}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': externalReference,
      },
      body: JSON.stringify(pixPayload),
    });

    const mpData = await mpResponse.json();
    if (!mpResponse.ok) {
      return new Response(JSON.stringify({ error: 'Erro ao gerar PIX no Mercado Pago', details: mpData }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const txData = mpData.point_of_interaction?.transaction_data || {};

    // Record pending payment
    await supabaseAdmin.from('payments').insert({
      company_id,
      user_id: user.id,
      mp_payment_id: String(mpData.id),
      external_reference: externalReference,
      amount: Number(settings.activation_price),
      currency: settings.currency || 'BRL',
      status: mpData.status || 'pending',
    });

    // Update license status to pending_payment if expired
    await supabaseAdmin
      .from('subscriptions_or_licenses')
      .update({ status: 'pending_payment', updated_at: new Date().toISOString() })
      .eq('company_id', company_id)
      .in('status', ['expired', 'trial']);

    return new Response(
      JSON.stringify({
        payment_id: mpData.id,
        status: mpData.status,
        qr_code: txData.qr_code || null,
        qr_code_base64: txData.qr_code_base64 || null,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
