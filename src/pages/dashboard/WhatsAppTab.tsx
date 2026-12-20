import React, { useEffect, useState, useCallback } from 'react';
import { MessageSquare, QrCode, RefreshCw, Send, Unplug, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

export const WhatsAppTab: React.FC = () => {
  const { company } = useAuth();
  const [session, setSession] = useState<any>(null);
  const [templates, setTemplates] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Manual send
  const [manualPhone, setManualPhone] = useState('');
  const [manualMsg, setManualMsg] = useState('');
  const [sending, setSending] = useState(false);

  const loadData = useCallback(async () => {
    if (!company) return;
    const [{ data: sess }, { data: tpls }, { data: lgs }] = await Promise.all([
      supabase.from('whatsapp_sessions').select('*').eq('company_id', company.id).maybeSingle(),
      supabase.from('whatsapp_templates').select('*').eq('company_id', company.id).order('template_key'),
      supabase.from('whatsapp_message_logs').select('*').eq('company_id', company.id).order('created_at', { ascending: false }).limit(20),
    ]);
    setSession(sess);
    setTemplates(tpls || []);
    setLogs(lgs || []);
  }, [company]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Poll status when connecting
  useEffect(() => {
    if (session?.status !== 'connecting' || !company) return;
    const timer = setInterval(async () => {
      await supabase.functions.invoke('whatsapp-manager', {
        body: { action: 'status', company_id: company.id },
      });
      loadData();
    }, 4000);
    return () => clearInterval(timer);
  }, [session?.status, company, loadData]);

  const handleAction = async (action: 'connect' | 'status' | 'disconnect') => {
    if (!company) return;
    setLoading(true);
    setError('');
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('whatsapp-manager', {
        body: { action, company_id: company.id },
      });
      if (fnErr) {
        let msg = fnErr.message;
        try {
          const body = await (fnErr as any).context?.json();
          if (body?.error) msg = body.error;
        } catch {}
        throw new Error(msg);
      }
      if (data?.error) throw new Error(data.error);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Erro ao comunicar com a API do WhatsApp.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTemplate = async (tpl: any) => {
    await supabase
      .from('whatsapp_templates')
      .update({ content: tpl.content, is_active: tpl.is_active, updated_at: new Date().toISOString() })
      .eq('id', tpl.id);
    alert('Modelo salvo!');
  };

  const handleManualSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setSending(true);
    setError('');
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('whatsapp-manager', {
        body: { action: 'send', company_id: company.id, phone: manualPhone, message: manualMsg },
      });
      if (fnErr) throw fnErr;
      if (data?.error) throw new Error(data.error);
      setManualMsg('');
      await loadData();
      alert('Mensagem enviada!');
    } catch (err: any) {
      setError(err.message || 'Falha ao enviar mensagem.');
    } finally {
      setSending(false);
    }
  };

  const status = session?.status || 'disconnected';

  return (
    <div className="space-y-6">
      {/* Connection Card */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Conexão WhatsApp por QR Code</h2>
            <p className="text-sm text-slate-500">Conecte o número do seu estabelecimento para enviar confirmações e lembretes automáticos.</p>
          </div>

          <div className="flex items-center gap-3">
            {status === 'connected' && (
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse-soft" />
                WHATSAPP CONECTADO
              </span>
            )}
            {status === 'connecting' && (
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                CONECTANDO...
              </span>
            )}
            {(status === 'disconnected' || status === 'error') && (
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                WHATSAPP DESCONECTADO
              </span>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          {status !== 'connected' ? (
            <button
              onClick={() => handleAction('connect')}
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm cursor-pointer disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
              <span>{status === 'disconnected' ? 'CONECTAR WHATSAPP' : 'GERAR NOVO QR CODE'}</span>
            </button>
          ) : (
            <button
              onClick={() => handleAction('disconnect')}
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm cursor-pointer"
            >
              <Unplug className="w-4 h-4" />
              <span>Desconectar</span>
            </button>
          )}

          <button
            onClick={() => handleAction('status')}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar Status</span>
          </button>
        </div>

        {status === 'connecting' && session?.qr_code_base64 && (
          <div className="mt-6 p-6 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col items-center text-center">
            <p className="text-sm font-medium text-slate-700 mb-3">
              Abra o WhatsApp no seu celular &gt; Aparelhos conectados &gt; Conectar um aparelho
            </p>
            <img
              src={session.qr_code_base64.startsWith('data:') ? session.qr_code_base64 : `data:image/png;base64,${session.qr_code_base64}`}
              alt="QR Code WhatsApp"
              className="w-56 h-56 rounded-xl border border-slate-200 bg-white p-2"
            />
          </div>
        )}

        {status === 'connected' && (
          <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-sm text-emerald-800">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>Sessão autenticada e pronta para envios automáticos e manuais.</span>
          </div>
        )}
      </div>

      {/* Manual Send */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-violet-600" />
          <span>Envio Manual de WhatsApp</span>
        </h3>
        <form onSubmit={handleManualSend} className="grid sm:grid-cols-3 gap-3">
          <input
            type="tel"
            required
            value={manualPhone}
            onChange={(e) => setManualPhone(e.target.value)}
            placeholder="WhatsApp (ex: 11999999999)"
            className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="text"
            required
            value={manualMsg}
            onChange={(e) => setManualMsg(e.target.value)}
            placeholder="Digite sua mensagem..."
            className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm sm:col-span-2"
          />
          <button
            type="submit"
            disabled={sending || status !== 'connected'}
            className="sm:col-span-3 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? 'Enviando...' : 'Enviar Mensagem Agora'}</span>
          </button>
        </form>
      </div>

      {/* Templates */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Modelos de Mensagens Automáticas</h3>
          <p className="text-xs text-slate-500 mt-1">
            Variáveis disponíveis: {'{cliente}'}, {'{estabelecimento}'}, {'{servico}'}, {'{profissional}'}, {'{data}'}, {'{horario}'}, {'{telefone}'}
          </p>
        </div>
        <div className="space-y-4">
          {templates.map((tpl, idx) => (
            <div key={tpl.id} className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-slate-900">{tpl.title}</span>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={tpl.is_active}
                    onChange={(e) => {
                      const copy = [...templates];
                      copy[idx].is_active = e.target.checked;
                      setTemplates(copy);
                    }}
                  />
                  Ativo
                </label>
              </div>
              <textarea
                rows={2}
                value={tpl.content}
                onChange={(e) => {
                  const copy = [...templates];
                  copy[idx].content = e.target.value;
                  setTemplates(copy);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="button"
                onClick={() => handleSaveTemplate(tpl)}
                className="px-4 py-1.5 rounded-lg bg-violet-50 text-violet-700 font-semibold text-xs hover:bg-violet-100 cursor-pointer"
              >
                Salvar Modelo
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Logs */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h3 className="text-base font-bold text-slate-900 mb-4">Histórico Recente de Envios</h3>
        <div className="space-y-2 text-sm">
          {logs.length === 0 ? (
            <p className="text-slate-500 text-sm">Nenhum envio registrado ainda.</p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div>
                  <span className="font-medium text-slate-900">{l.recipient_phone}</span>
                  <p className="text-xs text-slate-500 truncate max-w-md">{l.message_body}</p>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  l.status === 'sent' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                }`}>
                  {l.status === 'sent' ? 'Enviado' : 'Falhou'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
