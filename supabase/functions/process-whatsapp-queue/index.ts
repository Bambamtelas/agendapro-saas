import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

serve(async () => {
  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: waConfig } = await supabaseAdmin
      .from('whatsapp_integrations')
      .select('*')
      .limit(1)
      .single();

    if (!waConfig?.is_active || !waConfig.base_url || !waConfig.global_token_encrypted) {
      return new Response(JSON.stringify({ skipped: 'WhatsApp API not configured' }), { status: 200 });
    }

    const baseUrl = waConfig.base_url.replace(/\/$/, '');
    const apiKey = waConfig.global_token_encrypted;

    // Fetch pending queue items
    const { data: items } = await supabaseAdmin
      .from('whatsapp_message_queue')
      .select('*, whatsapp_sessions!inner(instance_name, status)')
      .eq('status', 'pending')
      .lte('scheduled_for', new Date().toISOString())
      .lt('attempts', 3)
      .limit(25);

    let processed = 0;

    for (const item of items || []) {
      const session = item.whatsapp_sessions;
      if (!session || session.status !== 'connected') {
        await supabaseAdmin
          .from('whatsapp_message_queue')
          .update({
            attempts: item.attempts + 1,
            last_error: 'Sessão WhatsApp desconectada',
            status: item.attempts + 1 >= item.max_attempts ? 'failed' : 'pending',
          })
          .eq('id', item.id);
        continue;
      }

      const cleanPhone = item.recipient_phone.replace(/\D/g, '');
      const formattedPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;

      const res = await fetch(`${baseUrl}/message/sendText/${session.instance_name}`, {
        method: 'POST',
        headers: { 'apikey': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: formattedPhone, text: item.message_body }),
      });

      const resData = await res.json().catch(() => ({}));

      if (res.ok) {
        await supabaseAdmin
          .from('whatsapp_message_queue')
          .update({ status: 'sent', processed_at: new Date().toISOString(), attempts: item.attempts + 1 })
          .eq('id', item.id);

        await supabaseAdmin.from('whatsapp_message_logs').insert({
          company_id: item.company_id,
          queue_id: item.id,
          recipient_phone: formattedPhone,
          message_body: item.message_body,
          message_type: item.message_type,
          status: 'sent',
          provider_response: resData,
        });
        processed++;
      } else {
        const nextAttempts = item.attempts + 1;
        await supabaseAdmin
          .from('whatsapp_message_queue')
          .update({
            attempts: nextAttempts,
            status: nextAttempts >= item.max_attempts ? 'failed' : 'pending',
            last_error: JSON.stringify(resData),
          })
          .eq('id', item.id);
      }
    }

    return new Response(JSON.stringify({ ok: true, processed }), { status: 200 });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});
