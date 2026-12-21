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
  const [time, setTime] = useState('');
  const [busyIntervals, setBusyIntervals] = useState<{ start: number; end: number }[]>([]);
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

  useEffect(() => {
    if (!data?.company?.id || !selectedProf?.id || !date) return;
    const dayStart = new Date(`${date}T00:00:00`).toISOString();
    const dayEnd = new Date(`${date}T23:59:59`).toISOString();
    supabase
      .from('appointments')
      .select('start_at, end_at')
      .eq('professional_id', selectedProf.id)
      .in('status', ['pending', 'confirmed'])
      .gte('start_at', dayStart)
      .lte('start_at', dayEnd)
      .then(({ data: appts }) => {
        setBusyIntervals(
          (appts || []).map((a) => ({
            start: new Date(a.start_at).getTime(),
            end: new Date(a.end_at).getTime(),
          }))
        );
        setTime('');
      });
  }, [data?.company?.id, selectedProf?.id, date]);

  const availableSlots = React.useMemo(() => {
    if (!selectedService || !selectedProf || !date) return [];
    const durationMs = (Number(selectedService.duration_minutes || 30) + Number(selectedService.buffer_minutes || 0)) * 60000;
    const slots: string[] = [];
    for (let h = 8; h <= 19; h++) {
      for (const m of [0, 30]) {
        const hh = String(h).padStart(2, '0');
        const mm = String(m).padStart(2, '0');
        const slotStart = new Date(`${date}T${hh}:${mm}:00`).getTime();
        const slotEnd = slotStart + durationMs;
        if (slotStart <= Date.now()) continue;
        const isBusy = busyIntervals.some((b) => slotStart < b.end && slotEnd > b.start);
        if (!isBusy) slots.push(`${hh}:${mm}`);
      }
    }
    return slots;
  }, [selectedService, selectedProf, date, busyIntervals]);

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
      // Trigger immediate WhatsApp queue processing (customer + establishment)
      supabase.functions.invoke('process-whatsapp-queue', {
        body: {
          establishment_notification: {
            company_id: data.company.id,
            customer_name: name,
            customer_phone: phone,
            service_name: selectedService.name,
            professional_name: selectedProf.name,
            date,
            time,
          },
        },
      }).catch(() => {});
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
    <div className="min-h-screen bg-slate-50 py-4 sm:py-8 px-3 sm:px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div
          className="p-5 sm:p-8 text-white relative bg-cover bg-center"
          style={{
            backgroundColor: data.company.primary_color || '#7C3AED',
            backgroundImage: data.company.cover_url
              ? `linear-gradient(rgba(15, 23, 42, 0.55), rgba(15, 23, 42, 0.7)), url(${data.company.cover_url})`
              : undefined,
          }}
        >
          <div className="flex items-center gap-4">
            {data.company.logo_url && (
              <img src={data.company.logo_url} alt={data.company.name} className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover bg-white p-0.5 shadow shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <h1 className="text-xl sm:text-2xl font-bold break-words">{data.company.name}</h1>
              <p className="text-white/85 text-xs sm:text-sm mt-0.5 break-words">{data.company.business_type} • Agendamento Online</p>
            </div>
          </div>
        </div>

        <form onSubmit={handleConfirm} className="p-4 sm:p-8 space-y-6">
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
          <div className="space-y-4">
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
                <span>4. Horários Disponíveis</span>
              </label>
              {!selectedService || !selectedProf ? (
                <p className="text-xs text-slate-500">Selecione o serviço e o profissional para ver os horários livres.</p>
              ) : availableSlots.length === 0 ? (
                <p className="text-xs text-red-600 font-medium">Nenhum horário disponível nesta data. Escolha outro dia.</p>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {availableSlots.map((slot) => (
                    <button
                      type="button"
                      key={slot}
                      onClick={() => setTime(slot)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        time === slot
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-violet-400'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              )}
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
            disabled={submitting || !selectedService || !selectedProf || !time}
            className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Confirmando...' : 'Confirmar Agendamento'}
          </button>
        </form>
      </div>
    </div>
  );
};
