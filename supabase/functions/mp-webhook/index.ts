import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

serve(async (req) => {
  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const url = new URL(req.url);
    const body = await req.json().catch(() => ({}));

    const topic = url.searchParams.get('topic') || body.type || body.topic;
    const paymentId = url.searchParams.get('id') || body?.data?.id;

    if (topic !== 'payment' && body.action !== 'payment.created' && body.action !== 'payment.updated') {
      return new Response(JSON.stringify({ received: true }), { status: 200 });
    }

    if (!paymentId) {
      return new Response(JSON.stringify({ error: 'Missing payment id' }), { status: 400 });
    }

    const { data: settings } = await supabaseAdmin
      .from('platform_settings')
      .select('mp_access_token_encrypted, activation_price, currency')
      .limit(1)
      .single();

    if (!settings?.mp_access_token_encrypted) {
      return new Response(JSON.stringify({ error: 'MP not configured' }), { status: 500 });
    }

    // Query Mercado Pago API directly (never trust webhook payload alone)
    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${settings.mp_access_token_encrypted}` },
    });

    if (!mpRes.ok) {
      return new Response(JSON.stringify({ error: 'Failed to verify payment with MP' }), { status: 400 });
    }

    const paymentData = await mpRes.json();
    const externalRef: string = paymentData.external_reference || '';
    const [companyId, userId] = externalRef.split('|');

    if (!companyId || !userId) {
      return new Response(JSON.stringify({ error: 'Invalid external_reference' }), { status: 400 });
    }

    // Idempotency: check if this payment_id was already approved
    const { data: existingApproved } = await supabaseAdmin
      .from('payments')
      .select('id, status')
      .eq('payment_id', String(paymentData.id))
      .eq('status', 'approved')
      .maybeSingle();

    if (existingApproved) {
      return new Response(JSON.stringify({ ok: true, idempotent: true }), { status: 200 });
    }

    // Upsert payment record
    await supabaseAdmin.from('payments').upsert({
      company_id: companyId,
      user_id: userId,
      payment_id: String(paymentData.id),
      external_reference: externalRef,
      amount: paymentData.transaction_amount,
      currency: paymentData.currency_id,
      status: paymentData.status,
      payment_method: paymentData.payment_method_id || '',
      raw_payload: paymentData,
      approved_at: paymentData.status === 'approved' ? new Date().toISOString() : null,
    }, { onConflict: 'payment_id' });

    // Activate lifetime license ONLY if approved and amount >= configured price
    if (
      paymentData.status === 'approved' &&
      Number(paymentData.transaction_amount) >= Number(settings.activation_price)
    ) {
      await supabaseAdmin
        .from('subscriptions_or_licenses')
        .update({
          status: 'active_lifetime',
          activated_at: new Date().toISOString(),
          activation_type: 'payment',
          activation_reason: `Pagamento Mercado Pago #${paymentData.id}`,
          updated_at: new Date().toISOString(),
        })
        .eq('company_id', companyId);
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});
