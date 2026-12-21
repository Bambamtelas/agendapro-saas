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
    const body = await req.json().catch(() => ({}));
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    if (body?.establishment_notification?.company_id) {
      const notif = body.establishment_notification;
      const { data: comp } = await supabaseAdmin
        .from('companies')
        .select('phone')
        .eq('id', notif.company_id)
        .single();

      const { data: sess } = await supabaseAdmin
        .from('whatsapp_sessions')
        .select('id, status')
        .eq('company_id', notif.company_id)
        .eq('status', 'connected')
        .limit(1)
        .single();

      if (sess?.id) {
        const formatBrPhone = (raw: string) => {
          const digits = String(raw || '').replace(/\D/g, '');
          if (digits.length === 10 || digits.length === 11) return `55${digits}`;
          return digits;
        };

        const cleanCustomerPhone = formatBrPhone(notif.customer_phone);
        if (cleanCustomerPhone.length >= 12) {
          const customerMsg = `✅ *Agendamento Confirmado!*\n\nOlá *${notif.customer_name}*, seu horário foi reservado:\n✂️ Serviço: ${notif.service_name}\n👩‍💼 Profissional: ${notif.professional_name}\n🗓️ Data: ${notif.date} às ${notif.time}`;
          await supabaseAdmin.from('whatsapp_message_queue').insert({
            company_id: notif.company_id,
            recipient_phone: cleanCustomerPhone,
            message_body: customerMsg,
            message_type: 'confirmation',
            status: 'pending',
            scheduled_for: new Date().toISOString(),
            attempts: 0,
            max_attempts: 3,
          });
        }

        if (comp?.phone) {
          const cleanPhone = formatBrPhone(comp.phone);
          if (cleanPhone.length >= 12) {
            const msg = `📅 *Novo Agendamento Confirmado!*\n\n👤 Cliente: ${notif.customer_name} (${notif.customer_phone})\n✂️ Serviço: ${notif.service_name}\n👩‍💼 Profissional: ${notif.professional_name}\n🗓️ Data: ${notif.date} às ${notif.time}`;
            await supabaseAdmin.from('whatsapp_message_queue').insert({
              company_id: notif.company_id,
              recipient_phone: cleanPhone,
              message_body: msg,
              message_type: 'owner_notification',
              status: 'pending',
              scheduled_for: new Date().toISOString(),
              attempts: 0,
              max_attempts: 3,
            });
          }
        }
      }
    }

    if (body?.action_notification?.company_id) {
      const act = body.action_notification;
      const { data: comp } = await supabaseAdmin
        .from('companies')
        .select('phone')
        .eq('id', act.company_id)
        .single();

      const formatBrPhone = (raw: string) => {
        const digits = String(raw || '').replace(/\D/g, '');
        if (digits.length === 10 || digits.length === 11) return `55${digits}`;
        return digits;
      };

      const isCancel = act.type === 'cancelled';
      const customerMsg = isCancel
        ? `❌ *Agendamento Cancelado*\n\nSeu horário de *${act.service_name}* com *${act.professional_name}* (${act.date} às ${act.time}) foi cancelado.`
        : `🔄 *Agendamento Reagendado!*\n\nSeu horário de *${act.service_name}* com *${act.professional_name}* foi alterado para *${act.date} às ${act.time}*.`;
      const ownerMsg = isCancel
        ? `❌ *Agendamento Cancelado pelo Cliente*\n\n📱 Cliente: ${act.customer_phone}\n✂️ Serviço: ${act.service_name}\n👩‍💼 Profissional: ${act.professional_name}\n🗓️ Horário: ${act.date} às ${act.time}`
        : `🔄 *Agendamento Reagendado pelo Cliente*\n\n📱 Cliente: ${act.customer_phone}\n✂️ Serviço: ${act.service_name}\n👩‍💼 Profissional: ${act.professional_name}\n🗓️ Novo horário: ${act.date} às ${act.time}`;

      const cleanCustomerPhone = formatBrPhone(act.customer_phone);
      if (cleanCustomerPhone.length >= 12) {
        await supabaseAdmin.from('whatsapp_message_queue').insert({
          company_id: act.company_id,
          recipient_phone: cleanCustomerPhone,
          message_body: customerMsg,
          message_type: 'confirmation',
          status: 'pending',
          scheduled_for: new Date().toISOString(),
          attempts: 0,
          max_attempts: 3,
        });
      }

      if (comp?.phone) {
        const cleanOwnerPhone = formatBrPhone(comp.phone);
        if (cleanOwnerPhone.length >= 12) {
          await supabaseAdmin.from('whatsapp_message_queue').insert({
            company_id: act.company_id,
            recipient_phone: cleanOwnerPhone,
            message_body: ownerMsg,
            message_type: 'owner_notification',
            status: 'pending',
            scheduled_for: new Date().toISOString(),
            attempts: 0,
            max_attempts: 3,
          });
        }
      }
    }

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
      .select('*')
      .eq('status', 'pending')
      .lte('scheduled_for', new Date().toISOString())
      .lt('attempts', 3)
      .limit(25);

    let processed = 0;

    for (const item of items || []) {
      const { data: session } = await supabaseAdmin
        .from('whatsapp_sessions')
        .select('instance_name, status')
        .eq('company_id', item.company_id)
        .eq('status', 'connected')
        .limit(1)
        .single();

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
