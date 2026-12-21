import React, { useState, useEffect } from 'react';
import { CheckCircle2, CreditCard, Lock, LogOut, RefreshCw, ShieldCheck, Sparkles, Loader2, Copy, Check, QrCode } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

export const ActivationPaywall: React.FC = () => {
  const { company, license, platformConfig, signOut, refreshAuthData } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pixData, setPixData] = useState<{ qr_code: string; qr_code_base64: string; payment_id: string | number } | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  const isSuspended = license?.status === 'suspended';

  useEffect(() => {
    if (!pixData) return;
    const interval = setInterval(() => {
      refreshAuthData();
    }, 5000);
    return () => clearInterval(interval);
  }, [pixData, refreshAuthData]);

  const handlePayAndActivate = async () => {
    if (!company) return;
    setLoading(true);
    setError('');
    try {
      const { data, error: fnError } = await supabase.functions.invoke('create-mp-preference', {
        body: {
          company_id: company.id,
          return_url: window.location.origin,
        },
      });

      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);

      if (data?.qr_code || data?.qr_code_base64) {
        setPixData({
          qr_code: data.qr_code || '',
          qr_code_base64: data.qr_code_base64 || '',
          payment_id: data.payment_id,
        });
      } else {
        throw new Error('QR Code PIX não retornado pelo Mercado Pago.');
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao gerar PIX.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="max-w-2xl w-full bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-r from-violet-700 to-indigo-700 p-8 text-white text-center">
          <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center mx-auto mb-4">
            <Lock className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">
            {isSuspended ? 'Conta Temporariamente Suspensa' : 'Seu período de teste gratuito chegou ao fim!'}
          </h1>
          <p className="text-violet-100 text-sm sm:text-base max-w-lg mx-auto">
            {isSuspended
              ? 'Entre em contato com o suporte da plataforma para regularizar seu acesso.'
              : platformConfig.activation_message}
          </p>
        </div>

        <div className="p-6 sm:p-8">
          {!isSuspended && (
            <>
              <div className="bg-violet-50 border border-violet-200 rounded-2xl p-6 text-center mb-6">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-100 text-violet-700 text-xs font-semibold mb-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  PAGAMENTO ÚNICO • ACESSO VITALÍCIO
                </span>
                <div className="text-4xl font-extrabold text-slate-900 mt-1">
                  R$ {Number(platformConfig.activation_price).toFixed(2).replace('.', ',')}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Sem mensalidades, sem renovação, sem cobrança recorrente.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 mb-6">
                {[
                  'Todos os seus dados foram preservados',
                  'Serviços, profissionais e clientes intactos',
                  'Agendamentos ilimitados para sempre',
                  'Conexão individual de WhatsApp QR Code',
                  'Automações e lembretes no WhatsApp',
                  'Link público de agendamento 24h',
                ].map((benefit) => (
                  <div key={benefit} className="flex items-center gap-2 text-sm text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{benefit}</span>
                  </div>
                ))}
              </div>

              {error && (
                <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                  {error}
                </div>
              )}

              {pixData ? (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 text-center space-y-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                    <QrCode className="w-4 h-4" />
                    <span>PIX Gerado — Pague para liberar na hora</span>
                  </div>

                  {pixData.qr_code_base64 && (
                    <div className="bg-white p-3 rounded-2xl border border-slate-200 inline-block shadow-sm">
                      <img
                        src={`data:image/png;base64,${pixData.qr_code_base64}`}
                        alt="QR Code PIX"
                        className="w-48 h-48 mx-auto object-contain"
                      />
                    </div>
                  )}

                  {pixData.qr_code && (
                    <div className="space-y-2 text-left">
                      <label className="block text-xs font-semibold text-slate-600">
                        Código PIX (Copia e Cola)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          readOnly
                          value={pixData.qr_code}
                          className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-700 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(pixData.qr_code);
                            setCopiedPix(true);
                            setTimeout(() => setCopiedPix(false), 2500);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          {copiedPix ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          <span>{copiedPix ? 'Copiado!' : 'Copiar'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-slate-500">
                    Assim que o pagamento for confirmado, seu acesso vitalício será liberado automaticamente.
                  </p>
                </div>
              ) : (
                <button
                  onClick={handlePayAndActivate}
                  disabled={loading}
                  className="w-full py-4 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base flex items-center justify-center gap-2.5 shadow-sm transition disabled:opacity-60 cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <CreditCard className="w-5 h-5" />
                      <span>PAGAR E ATIVAR VITALICIAMENTE</span>
                    </>
                  )}
                </button>
              )}

              <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Pagamento processado com segurança pelo Mercado Pago</span>
              </div>
            </>
          )}

          <div className="mt-6 pt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => refreshAuthData()}
              className="inline-flex items-center gap-2 text-sm font-medium text-violet-700 hover:text-violet-800 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Já paguei, verificar status</span>
            </button>

            <button
              onClick={signOut}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair da conta</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
