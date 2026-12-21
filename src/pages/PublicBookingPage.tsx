import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Calendar, CheckCircle2, Clock, Scissors, User, Loader2, MapPin } from 'lucide-react';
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

  const [publicTab, setPublicTab] = useState<'book' | 'manage'>('book');
  const [managePhone, setManagePhone] = useState('');
  const [myAppointments, setMyAppointments] = useState<any[]>([]);
  const [manageLoading, setManageLoading] = useState(false);
  const [manageMsg, setManageMsg] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [rescheduleDate, setRescheduleDate] = useState(new Date().toISOString().split('T')[0]);
  const [rescheduleTime, setRescheduleTime] = useState('');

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
      await supabase.functions.invoke('process-whatsapp-queue', {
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

  const handleLookupAppointments = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!data?.company || !managePhone.trim()) return;
    setManageLoading(true);
    setManageMsg('');
    try {
      const { data: rows, error: rpcErr } = await supabase.rpc('get_public_customer_appointments', {
        p_company_id: data.company.id,
        p_phone: managePhone,
      });
      if (rpcErr) throw rpcErr;
      setMyAppointments(rows || []);
      if (!rows || rows.length === 0) {
        setManageMsg('Nenhum agendamento futuro encontrado para este WhatsApp.');
      }
    } catch (err: any) {
      setManageMsg(err.message || 'Erro ao buscar agendamentos.');
    } finally {
      setManageLoading(false);
    }
  };

  const handleCancelPublicAppt = async (appt: any) => {
    if (!data?.company || !confirm('Deseja realmente cancelar este agendamento?')) return;
    setManageLoading(true);
    setManageMsg('');
    try {
      const { error: rpcErr } = await supabase.rpc('cancel_public_appointment', {
        p_company_id: data.company.id,
        p_appointment_id: appt.id,
        p_phone: managePhone,
      });
      if (rpcErr) throw rpcErr;
      const dt = new Date(appt.start_at);
      await supabase.functions.invoke('process-whatsapp-queue', {
        body: {
          action_notification: {
            type: 'cancelled',
            company_id: data.company.id,
            customer_phone: managePhone,
            service_name: appt.service_name,
            professional_name: appt.professional_name,
            date: dt.toLocaleDateString('pt-BR'),
            time: dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
          },
        },
      }).catch(() => {});
      setManageMsg('Agendamento cancelado com sucesso!');
      await handleLookupAppointments();
    } catch (err: any) {
      setManageMsg(err.message || 'Erro ao cancelar agendamento.');
    } finally {
      setManageLoading(false);
    }
  };

  const handleReschedulePublicAppt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.company || !rescheduleTarget || !rescheduleDate || !rescheduleTime) return;
    setManageLoading(true);
    setManageMsg('');
    try {
      const newStartIso = new Date(`${rescheduleDate}T${rescheduleTime}:00`).toISOString();
      const { error: rpcErr } = await supabase.rpc('reschedule_public_appointment', {
        p_company_id: data.company.id,
        p_appointment_id: rescheduleTarget.id,
        p_phone: managePhone,
        p_new_start_at: newStartIso,
      });
      if (rpcErr) throw rpcErr;
      await supabase.functions.invoke('process-whatsapp-queue', {
        body: {
          action_notification: {
            type: 'rescheduled',
            company_id: data.company.id,
            customer_phone: managePhone,
            service_name: rescheduleTarget.service_name,
            professional_name: rescheduleTarget.professional_name,
            date: rescheduleDate,
            time: rescheduleTime,
          },
        },
      }).catch(() => {});
      setRescheduleTarget(null);
      setRescheduleTime('');
      setManageMsg('Agendamento reagendado com sucesso!');
      await handleLookupAppointments();
    } catch (err: any) {
      setManageMsg(err.message || 'Erro ao reagendar.');
    } finally {
      setManageLoading(false);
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
          className="min-h-[170px] sm:min-h-[224px] flex items-end p-5 sm:p-8 text-white relative bg-cover bg-center"
          style={{
            backgroundColor: data.company.primary_color || '#7C3AED',
            backgroundImage: data.company.cover_url
              ? `linear-gradient(rgba(15, 23, 42, 0.55), rgba(15, 23, 42, 0.7)), url(${data.company.cover_url})`
              : undefined,
          }}
        >
          <div className="flex items-center gap-3.5 sm:gap-4 w-fit max-w-full bg-slate-900/35 backdrop-blur-sm border border-white/15 rounded-2xl p-3 sm:p-3.5 shadow-md">
            {data.company.logo_url && (
              <img src={data.company.logo_url} alt={data.company.name} className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover bg-white p-0.5 shadow shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <h1 className="text-xl sm:text-2xl font-bold break-words">{data.company.name}</h1>
              <p className="text-white/85 text-xs sm:text-sm mt-0.5 break-words">{data.company.business_type} • Agendamento Online</p>
              {data.company.address && (
                <p className="text-white/90 text-xs mt-1 flex items-center gap-1 break-words">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{data.company.address}</span>
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex border-b border-slate-200 bg-slate-50/70">
          <button
            type="button"
            onClick={() => setPublicTab('book')}
            className={`flex-1 py-3 text-xs sm:text-sm font-bold transition cursor-pointer ${
              publicTab === 'book'
                ? 'bg-white text-violet-700 border-b-2 border-violet-600'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Novo Agendamento
          </button>
          <button
            type="button"
            onClick={() => setPublicTab('manage')}
            className={`flex-1 py-3 text-xs sm:text-sm font-bold transition cursor-pointer ${
              publicTab === 'manage'
                ? 'bg-white text-violet-700 border-b-2 border-violet-600'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Meus Agendamentos (Reagendar / Cancelar)
          </button>
        </div>

        {publicTab === 'manage' ? (
          <div className="p-4 sm:p-8 space-y-5">
            <form onSubmit={handleLookupAppointments} className="space-y-3">
              <label className="block text-sm font-bold text-slate-900">
                Digite seu WhatsApp para ver seus agendamentos
              </label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  required
                  value={managePhone}
                  onChange={(e) => setManagePhone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  disabled={manageLoading}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-bold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {manageLoading ? 'Buscando...' : 'Buscar'}
                </button>
              </div>
            </form>

            {manageMsg && (
              <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 text-violet-800 text-xs sm:text-sm">
                {manageMsg}
              </div>
            )}

            <div className="space-y-3">
              {myAppointments.map((appt) => (
                <div key={appt.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{appt.service_name}</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {new Date(appt.start_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} • {appt.professional_name}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleTarget(appt);
                        setRescheduleDate(new Date(appt.start_at).toISOString().split('T')[0]);
                        setRescheduleTime(new Date(appt.start_at).toTimeString().slice(0, 5));
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Reagendar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCancelPublicAppt(appt)}
                      className="flex-1 py-2 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>

                  {rescheduleTarget?.id === appt.id && (
                    <form onSubmit={handleReschedulePublicAppt} className="pt-3 border-t border-slate-200 space-y-2.5">
                      <div className="text-xs font-bold text-slate-700">Escolha a nova data e horário:</div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          required
                          min={new Date().toISOString().split('T')[0]}
                          value={rescheduleDate}
                          onChange={(e) => setRescheduleDate(e.target.value)}
                          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                        <input
                          type="time"
                          required
                          value={rescheduleTime}
                          onChange={(e) => setRescheduleTime(e.target.value)}
                          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={manageLoading}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirmar Novo Horário
                        </button>
                        <button
                          type="button"
                          onClick={() => setRescheduleTarget(null)}
                          className="py-2 px-3 rounded-xl bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Fechar
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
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
                  className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-3 ${
                    selectedService?.id === s.id ? 'border-violet-600 bg-violet-50' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {s.image_url && (
                    <img src={s.image_url} alt={s.name} className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900">{s.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      R$ {Number(s.price).toFixed(2).replace('.', ',')} • {s.duration_minutes} min
                    </div>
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
        )}
      </div>
    </div>
  );
};
