import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Calendar, CheckCircle2, Clock, Scissors, User, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

export const PublicBookingPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedService, setSelectedService] = useState<any>(null);
  const [selectedProf, setSelectedProf] = useState<any>(null);
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState('09:00');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (!slug) return;
    supabase
      .rpc('get_public_company_booking_data', { p_slug: slug })
      .then(({ data: res, error: err }) => {
        if (err || res?.error) {
          setError(res?.error || err?.message || 'Estabelecimento não encontrado');
        } else {
          setData(res);
        }
        setLoading(false);
      });
  }, [slug]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.company || !selectedService || !selectedProf) return;
    setSubmitting(true);
    setError('');
    try {
      const startIso = new Date(`${date}T${time}:00`).toISOString();
      const { error: rpcErr } = await supabase.rpc('create_public_appointment', {
        p_company_id: data.company.id,
        p_service_id: selectedService.id,
        p_professional_id: selectedProf.id,
        p_start_at: startIso,
        p_customer_name: name,
        p_customer_phone: phone,
      });
      if (rpcErr) throw rpcErr;
      // Trigger immediate WhatsApp queue processing
      supabase.functions.invoke('process-whatsapp-queue').catch(() => {});
      setConfirmed(true);
    } catch (err: any) {
      setError(err.message || 'Erro ao realizar agendamento.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-violet-600" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-md">
          <h1 className="text-xl font-bold text-slate-900 mb-2">Ops!</h1>
          <p className="text-slate-600 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  if (confirmed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-3xl border border-slate-200 text-center max-w-md w-full space-y-4 shadow-sm">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Agendamento Confirmado!</h1>
          <p className="text-sm text-slate-600">
            Olá <strong>{name}</strong>, seu horário para <strong>{selectedService.name}</strong> com{' '}
            <strong>{selectedProf.name}</strong> no dia <strong>{date}</strong> às <strong>{time}</strong> foi reservado.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="w-full py-3 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
          >
            Fazer outro agendamento
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-violet-700 to-indigo-700 p-6 sm:p-8 text-white">
          <h1 className="text-2xl font-bold">{data.company.name}</h1>
          <p className="text-violet-100 text-sm mt-1">{data.company.business_type} • Agendamento Online</p>
        </div>

        <form onSubmit={handleConfirm} className="p-6 sm:p-8 space-y-6">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
          )}

          {/* 1. Serviço */}
          <div>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3">
              <Scissors className="w-4 h-4 text-violet-600" />
              <span>1. Escolha o Serviço</span>
            </label>
            <div className="grid sm:grid-cols-2 gap-3">
              {data.services.map((s: any) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => setSelectedService(s)}
                  className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                    selectedService?.id === s.id ? 'border-violet-600 bg-violet-50' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="font-semibold text-sm text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    R$ {Number(s.price).toFixed(2).replace('.', ',')} • {s.duration_minutes} min
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Profissional */}
          <div>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3">
              <User className="w-4 h-4 text-violet-600" />
              <span>2. Escolha o Profissional</span>
            </label>
            <div className="grid sm:grid-cols-2 gap-3">
              {data.professionals.map((p: any) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setSelectedProf(p)}
                  className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                    selectedProf?.id === p.id ? 'border-violet-600 bg-violet-50' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="font-semibold text-sm text-slate-900">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.specialty || 'Profissional'}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 3. Data e Horário */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-2">
                <Calendar className="w-4 h-4 text-violet-600" />
                <span>3. Data</span>
              </label>
              <input
                type="date"
                required
                min={new Date().toISOString().split('T')[0]}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-2">
                <Clock className="w-4 h-4 text-violet-600" />
                <span>4. Horário</span>
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          {/* 4. Dados do Cliente */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-slate-900 mb-1">Seu Nome</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome completo"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-900 mb-1">Seu WhatsApp</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedService || !selectedProf}
            className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Confirmando...' : 'Confirmar Agendamento'}
          </button>
        </form>
      </div>
    </div>
  );
};
