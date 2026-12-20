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

    const { action, company_id, phone, message } = await req.json();

    // Verify membership & active license
    const { data: member } = await supabaseAdmin
      .from('company_members')
      .select('company_id')
      .eq('company_id', company_id)
      .eq('user_id', user.id)
      .single();

    if (!member) {
      return new Response(JSON.stringify({ error: 'Acesso negado à empresa' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: hasLicense } = await supabaseAdmin.rpc('has_active_license', { p_company_id: company_id });
    if (!hasLicense) {
      return new Response(JSON.stringify({ error: 'Licença expirada ou suspensa. Ative sua conta para usar o WhatsApp.' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Load global WhatsApp integration config
    const { data: waConfig } = await supabaseAdmin
      .from('whatsapp_integrations')
      .select('*')
      .limit(1)
      .single();

    if (!waConfig || !waConfig.is_active || !waConfig.base_url || !waConfig.global_token_encrypted) {
      return new Response(JSON.stringify({ error: 'API do WhatsApp não configurada pelo administrador da plataforma.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const baseUrl = waConfig.base_url.replace(/\/$/, '');
    const apiKey = waConfig.global_token_encrypted;

    // Get or create session record
    let { data: session } = await supabaseAdmin
      .from('whatsapp_sessions')
      .select('*')
      .eq('company_id', company_id)
      .single();

    if (!session) {
      const instanceName = `agendapro_${company_id.replace(/-/g, '')}`;
      const { data: newSession } = await supabaseAdmin
        .from('whatsapp_sessions')
        .insert({ company_id, instance_name: instanceName, status: 'disconnected' })
        .select()
        .single();
      session = newSession;
    }

    const instanceName = session.instance_name;

    if (action === 'connect') {
      // Create instance in Evolution API (or fetch if exists)
      const createRes = await fetch(`${baseUrl}/instance/create`, {
        method: 'POST',
        headers: { 'apikey': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceName,
          qrcode: true,
          integration: 'WHATSAPP-BAILEYS',
        }),
      });

      let qrBase64 = '';
      if (createRes.ok) {
        const createData = await createRes.json();
        qrBase64 = createData?.qrcode?.base64 || '';
      }

      if (!qrBase64) {
        const connectRes = await fetch(`${baseUrl}/instance/connect/${instanceName}`, {
          headers: { 'apikey': apiKey },
        });
        if (connectRes.ok) {
          const connectData = await connectRes.json();
          qrBase64 = connectData?.base64 || connectData?.qrcode?.base64 || '';
        }
      }

      await supabaseAdmin
        .from('whatsapp_sessions')
        .update({
          status: 'connecting',
          qr_code_base64: qrBase64,
          last_error: qrBase64 ? '' : 'Não foi possível obter o QR Code do provedor.',
          last_checked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('company_id', company_id);

      return new Response(JSON.stringify({ status: 'connecting', qr_code_base64: qrBase64 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'status') {
      const stateRes = await fetch(`${baseUrl}/instance/connectionState/${instanceName}`, {
        headers: { 'apikey': apiKey },
      });

      if (!stateRes.ok) {
        await supabaseAdmin
          .from('whatsapp_sessions')
          .update({ status: 'disconnected', last_checked_at: new Date().toISOString() })
          .eq('company_id', company_id);
        return new Response(JSON.stringify({ status: 'disconnected' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const stateData = await stateRes.json();
      const state = stateData?.instance?.state || stateData?.state || 'close';
      const isConnected = state === 'open' || state === 'connected';

      const newStatus = isConnected ? 'connected' : state === 'connecting' ? 'connecting' : 'disconnected';

      await supabaseAdmin
        .from('whatsapp_sessions')
        .update({
          status: newStatus,
          qr_code_base64: isConnected ? '' : session.qr_code_base64,
          connected_at: isConnected ? (session.connected_at || new Date().toISOString()) : null,
          last_checked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('company_id', company_id);

      return new Response(JSON.stringify({ status: newStatus, raw: stateData }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'disconnect') {
      await fetch(`${baseUrl}/instance/logout/${instanceName}`, {
        method: 'DELETE',
        headers: { 'apikey': apiKey },
      });

      await supabaseAdmin
        .from('whatsapp_sessions')
        .update({
          status: 'disconnected',
          qr_code_base64: '',
          connected_phone: '',
          connected_name: '',
          updated_at: new Date().toISOString(),
        })
        .eq('company_id', company_id);

      return new Response(JSON.stringify({ status: 'disconnected' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'send') {
      if (!phone || !message) {
        return new Response(JSON.stringify({ error: 'Telefone e mensagem são obrigatórios' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const cleanPhone = phone.replace(/\D/g, '');
      const formattedPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;

      const sendRes = await fetch(`${baseUrl}/message/sendText/${instanceName}`, {
        method: 'POST',
        headers: { 'apikey': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          number: formattedPhone,
          text: message,
        }),
      });

      const sendData = await sendRes.json().catch(() => ({}));
      const ok = sendRes.ok;

      await supabaseAdmin.from('whatsapp_message_logs').insert({
        company_id,
        recipient_phone: formattedPhone,
        message_body: message,
        message_type: 'manual',
        status: ok ? 'sent' : 'failed',
        provider_response: sendData,
      });

      if (!ok) {
        return new Response(JSON.stringify({ error: 'Falha ao enviar mensagem pelo provedor', details: sendData }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({ ok: true, data: sendData }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Ação inválida' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
