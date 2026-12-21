import React, { useEffect, useState, useCallback } from 'react';
import {
  BarChart3, Calendar, Clock, Copy, ExternalLink, LayoutDashboard, LogOut,
  MessageSquare, Plus, Scissors, Settings, Users, UserCheck, Download, Check, X, AlertTriangle,
  Sparkles, Stethoscope, Dumbbell, HeartHandshake, Briefcase
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { WhatsAppTab } from './WhatsAppTab';
import type { Appointment, Customer, Professional, Service } from '../../types/database';

type TabId =
  | 'overview' | 'appointments' | 'customers' | 'crm'
  | 'services' | 'professionals' | 'whatsapp' | 'reports' | 'settings';

export const EstablishmentDashboard: React.FC = () => {
  const { company, license, isTrialNearEnd, trialRemainingFormatted, signOut, refreshAuthData } = useAuth();
  const [tab, setTab] = useState<TabId>('overview');

  const [services, setServices] = useState<Service[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [waStatus, setWaStatus] = useState<string>('disconnected');
  const [copiedLink, setCopiedLink] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [resetSuccessId, setResetSuccessId] = useState<string | null>(null);

  const formatStatusBadge = (status: string) => {
    const map: Record<string, { label: string; cls: string }> = {
      confirmed: { label: 'Confirmado', cls: 'bg-emerald-100 text-emerald-700' },
      cancelled: { label: 'Cancelado', cls: 'bg-red-100 text-red-700' },
      completed: { label: 'Concluído', cls: 'bg-sky-100 text-sky-700' },
      pending: { label: 'Pendente', cls: 'bg-amber-100 text-amber-700' },
      rescheduled: { label: 'Reagendado', cls: 'bg-violet-100 text-violet-700' },
    };
    const item = map[status] || { label: status, cls: 'bg-slate-100 text-slate-700' };
    return (
      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${item.cls}`}>
        {item.label}
      </span>
    );
  };

  const handleResetConversation = async (customer: Customer) => {
    if (!company) return;
    const cleanPhone = String(customer.phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 8) return;
    const { error } = await supabase
      .from('whatsapp_handoffs')
      .delete()
      .eq('company_id', company.id)
      .ilike('phone', `%${cleanPhone.slice(-8)}%`);
    if (error) {
      alert('Erro ao resetar conversa: ' + error.message);
      return;
    }
    setResetSuccessId(customer.id);
    setTimeout(() => setResetSuccessId(null), 2500);
  };

  useEffect(() => {
    setIsStandalone(window.matchMedia('(display-mode: standalone)').matches);
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
    } else {
      alert('Para instalar o aplicativo no celular:\n\n• Android (Chrome): toque no menu (⋮) e selecione "Instalar aplicativo" ou "Adicionar à tela inicial".\n• iPhone (Safari): toque no ícone de Compartilhar e selecione "Adicionar à Tela de Início".');
    }
  };

  // Modals
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [svcForm, setSvcForm] = useState({ name: '', description: '', price: '', duration_minutes: '30', buffer_minutes: '0', image_url: '' });
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [uploadingSvcImg, setUploadingSvcImg] = useState(false);

  const compressImageToWebp = (file: File, maxSize = 200, quality = 0.72): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas não suportado'));
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao comprimir imagem'))),
          'image/webp',
          quality
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Imagem inválida'));
      };
      img.src = url;
    });
  };

  const [showProfModal, setShowProfModal] = useState(false);
  const [profForm, setProfForm] = useState({ name: '', phone: '', whatsapp: '', email: '', specialty: '' });

  const [showApptModal, setShowApptModal] = useState(false);
  const [apptForm, setApptForm] = useState({ customer_name: '', customer_phone: '', service_id: '', professional_id: '', date: '', time: '09:00' });

  const [crmFilter, setCrmFilter] = useState('all');
  const [crmSearch, setCrmSearch] = useState('');
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [rescheduleAppt, setRescheduleAppt] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('09:00');
  const [companyForm, setCompanyForm] = useState({
    name: company?.name || '',
    phone: company?.phone || '',
    whatsapp: company?.whatsapp || '',
    address: company?.address || '',
    primary_color: company?.primary_color || '#7C3AED',
    logo_url: company?.logo_url || '',
    cover_url: company?.cover_url || '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const loadData = useCallback(async () => {
    if (!company) return;
    const [{ data: svcs }, { data: profs }, { data: custs }, { data: appts }, { data: waSess }] = await Promise.all([
      supabase.from('services').select('*').eq('company_id', company.id).order('name'),
      supabase.from('professionals').select('*').eq('company_id', company.id).order('name'),
      supabase.from('customers').select('*').eq('company_id', company.id).order('created_at', { ascending: false }),
      supabase
        .from('appointments')
        .select('*, customers(*), professionals(*), services(*)')
        .eq('company_id', company.id)
        .order('start_at', { ascending: false }),
      supabase.from('whatsapp_sessions').select('status').eq('company_id', company.id).maybeSingle(),
    ]);
    setServices((svcs as Service[]) || []);
    setProfessionals((profs as Professional[]) || []);
    setCustomers((custs as Customer[]) || []);
    setAppointments((appts as Appointment[]) || []);
    setWaStatus(waSess?.status || 'disconnected');
  }, [company]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    const payload = {
      company_id: company.id,
      name: svcForm.name,
      description: svcForm.description,
      price: Number(svcForm.price || 0),
      duration_minutes: Number(svcForm.duration_minutes || 30),
      buffer_minutes: Number(svcForm.buffer_minutes || 0),
      image_url: svcForm.image_url || null,
    };
    if (editingServiceId) {
      await supabase.from('services').update(payload).eq('id', editingServiceId);
    } else {
      await supabase.from('services').insert(payload);
    }
    setShowServiceModal(false);
    setEditingServiceId(null);
    setSvcForm({ name: '', description: '', price: '', duration_minutes: '30', buffer_minutes: '0', image_url: '' });
    loadData();
  };

  const handleCreateProfessional = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    const { data: prof } = await supabase
      .from('professionals')
      .insert({
        company_id: company.id,
        name: profForm.name,
        phone: profForm.phone,
        whatsapp: profForm.whatsapp || profForm.phone,
        email: profForm.email,
        specialty: profForm.specialty,
      })
      .select()
      .single();

    if (prof) {
      // Create default Mon-Sat working hours
      const hours = [1, 2, 3, 4, 5, 6].map((d) => ({
        company_id: company.id,
        professional_id: prof.id,
        day_of_week: d,
        start_time: '09:00:00',
        end_time: '18:00:00',
        is_working: true,
      }));
      await supabase.from('working_hours').insert(hours);
    }
    setShowProfModal(false);
    setProfForm({ name: '', phone: '', whatsapp: '', email: '', specialty: '' });
    loadData();
  };

  const handleCreateManualAppt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    const startIso = new Date(`${apptForm.date}T${apptForm.time}:00`).toISOString();
    const { error } = await supabase.rpc('create_public_appointment', {
      p_company_id: company.id,
      p_service_id: apptForm.service_id,
      p_professional_id: apptForm.professional_id,
      p_start_at: startIso,
      p_customer_name: apptForm.customer_name,
      p_customer_phone: apptForm.customer_phone,
    });
    if (error) {
      alert(error.message);
      return;
    }
    supabase.functions.invoke('process-whatsapp-queue').catch(() => {});
    setShowApptModal(false);
    loadData();
  };

  const handleUpdateApptStatus = async (id: string, status: string) => {
    await supabase.from('appointments').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    loadData();
  };

  const sendAppointmentWhatsApp = async (a: Appointment, type: 'confirmation' | 'reminder') => {
    if (!company || !a.customers?.phone) {
      alert('Cliente sem telefone cadastrado.');
      return;
    }
    const dt = new Date(a.start_at);
    const dataStr = dt.toLocaleDateString('pt-BR');
    const horaStr = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const msg =
      type === 'confirmation'
        ? `✅ *Agendamento Confirmado!*\n\nOlá *${a.customers.name}*! 😊\nSeu horário foi reservado com sucesso:\n\n🏢 *Estabelecimento:* ${company.name}\n✨ *Serviço:* ${a.services?.name}\n👤 *Profissional:* ${a.professionals?.name}\n📅 *Data:* ${dataStr}\n⏰ *Horário:* ${horaStr}\n\nQualquer dúvida, estamos à disposição!`
        : `🔔 *Lembrete de Agendamento*\n\nOlá *${a.customers.name}*! 😊\nPassando para lembrar do seu horário:\n\n🏢 *Estabelecimento:* ${company.name}\n✨ *Serviço:* ${a.services?.name}\n👤 *Profissional:* ${a.professionals?.name}\n📅 *Data:* ${dataStr}\n⏰ *Horário:* ${horaStr}\n\nEsperamos você! 💜`;

    const { data, error } = await supabase.functions.invoke('whatsapp-manager', {
      body: { action: 'send', company_id: company.id, phone: a.customers.phone, message: msg },
    });
    if (error || data?.error) {
      alert(data?.error || 'Erro ao enviar WhatsApp. Verifique se o WhatsApp está conectado.');
    } else {
      alert(type === 'confirmation' ? 'Confirmação enviada no WhatsApp!' : 'Lembrete enviado no WhatsApp!');
    }
  };

  const handleBulkCancelCustomers = async () => {
    if (selectedCustomerIds.length === 0) return;
    if (!confirm(`Deseja desmarcar os agendamentos ativos de ${selectedCustomerIds.length} cliente(s) selecionado(s)?`)) return;
    await supabase
      .from('appointments')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .in('customer_id', selectedCustomerIds)
      .in('status', ['pending', 'confirmed']);
    setSelectedCustomerIds([]);
    loadData();
    alert('Agendamentos desmarcados com sucesso!');
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleAppt) return;
    const newStart = new Date(`${rescheduleDate}T${rescheduleTime}:00`);
    const durationMs = new Date(rescheduleAppt.end_at).getTime() - new Date(rescheduleAppt.start_at).getTime();
    const newEnd = new Date(newStart.getTime() + durationMs);
    await supabase
      .from('appointments')
      .update({
        start_at: newStart.toISOString(),
        end_at: newEnd.toISOString(),
        status: 'confirmed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', rescheduleAppt.id);
    setRescheduleAppt(null);
    loadData();
    alert('Agendamento reagendado!');
  };

  const exportCSV = () => {
    const headers = ['Data,Cliente,Telefone,Servico,Profissional,Valor,Status'];
    const rows = appointments.map((a) =>
      `${new Date(a.start_at).toLocaleString('pt-BR')},"${a.customers?.name || ''}","${a.customers?.phone || ''}","${a.services?.name || ''}","${a.professionals?.name || ''}",${a.price},${a.status}`
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-agendamentos-${company?.slug || 'empresa'}.csv`;
    a.click();
  };

  const bookingUrl = `${window.location.origin}/agendar/${company?.slug}`;

  const todayStr = new Date().toDateString();
  const todayAppts = appointments.filter((a) => new Date(a.start_at).toDateString() === todayStr);
  const completedAppts = appointments.filter((a) => a.status === 'completed');
  const totalRevenue = completedAppts.reduce((acc, a) => acc + Number(a.price || 0), 0);

  const getServiceIcon = (businessType?: string) => {
    const bt = (businessType || '').toLowerCase();
    if (bt.includes('barbearia')) return Scissors;
    if (bt.includes('salão') || bt.includes('estética') || bt.includes('manicure') || bt.includes('sobrancelha')) return Sparkles;
    if (bt.includes('médica') || bt.includes('consultório') || bt.includes('clínica')) return Stethoscope;
    if (bt.includes('massag') || bt.includes('terapeuta')) return HeartHandshake;
    if (bt.includes('personal')) return Dumbbell;
    return Briefcase;
  };

  const menuItems: { id: TabId; label: string; icon: any }[] = [
    { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
    { id: 'appointments', label: 'Agendamentos', icon: Calendar },
    { id: 'customers', label: 'Clientes', icon: Users },
    { id: 'crm', label: 'CRM', icon: UserCheck },
    { id: 'services', label: 'Serviços', icon: getServiceIcon(company?.business_type) },
    { id: 'professionals', label: 'Profissionais', icon: Users },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
    { id: 'reports', label: 'Relatórios', icon: BarChart3 },
    { id: 'settings', label: 'Configurações', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-100/80 via-indigo-50 to-fuchsia-100/70 flex flex-col md:flex-row pb-24 md:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 bg-white/85 backdrop-blur-md border-r border-violet-200/70 flex-col shrink-0 shadow-sm">
        <div className="p-5 bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white">
          <div className="font-bold text-lg truncate">{company?.name}</div>
          <div className="text-xs text-violet-100">{company?.business_type}</div>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-semibold shadow-md shadow-violet-200'
                    : 'bg-slate-50 text-slate-700 hover:bg-violet-50 hover:text-violet-700 border border-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-violet-600'}`} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'whatsapp' && (
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      waStatus === 'connected'
                        ? 'bg-emerald-400 animate-pulse-soft'
                        : waStatus === 'connecting'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-red-500'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100">
          <button onClick={signOut} className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-600 hover:bg-slate-50 cursor-pointer">
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar with Trial Counter */}
        <header className="bg-white/80 backdrop-blur-md border-b border-violet-200/70 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-wrap">
            <span className="md:hidden font-bold text-slate-900 break-words">{company?.name}</span>
            {license?.status === 'trial' && (
              <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold ${
                isTrialNearEnd ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-violet-50 text-violet-700 border border-violet-200'
              }`}>
                {isTrialNearEnd ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                <span>Seu período de teste termina em: {trialRemainingFormatted}</span>
              </div>
            )}
            {license?.status === 'active_lifetime' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                <Check className="w-3.5 h-3.5" />
                Acesso Vitalício Ativo
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!isStandalone && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Instalar App</span>
              </button>
            )}
            <button
              type="button"
              onClick={signOut}
              className="md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
            <button
              onClick={() => {
                navigator.clipboard.writeText(bookingUrl);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedLink ? 'Link Copiado!' : 'Copiar Link Público'}</span>
            </button>
            <a
              href={`/agendar/${company?.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Abrir Agenda Pública</span>
            </a>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: 'Agendamentos Hoje',
                    value: todayAppts.length,
                    cardClass: 'bg-gradient-to-br from-violet-50 to-white border-violet-200',
                    valueClass: 'text-violet-700',
                  },
                  {
                    label: 'Clientes Cadastrados',
                    value: customers.length,
                    cardClass: 'bg-gradient-to-br from-sky-50 to-white border-sky-200',
                    valueClass: 'text-sky-700',
                  },
                  {
                    label: 'Atendimentos Concluídos',
                    value: completedAppts.length,
                    cardClass: 'bg-gradient-to-br from-emerald-50 to-white border-emerald-200',
                    valueClass: 'text-emerald-700',
                  },
                  {
                    label: 'Faturamento Concluído',
                    value: `R$ ${totalRevenue.toFixed(2).replace('.', ',')}`,
                    cardClass: 'bg-gradient-to-br from-amber-50 to-white border-amber-200',
                    valueClass: 'text-amber-700',
                  },
                ].map((k) => (
                  <div key={k.label} className={`p-5 rounded-2xl border shadow-sm ${k.cardClass}`}>
                    <div className="text-xs font-semibold text-slate-600 mb-1">{k.label}</div>
                    <div className={`text-2xl font-bold ${k.valueClass}`}>{k.value}</div>
                  </div>
                ))}
              </div>

              <div className="bg-white p-6 rounded-2xl border border-violet-100 shadow-sm">
                <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
                  <h3 className="font-bold text-slate-900">Próximos Agendamentos</h3>
                  <button
                    onClick={() => setShowApptModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-semibold hover:opacity-95 shadow-sm shadow-violet-200 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Novo Agendamento</span>
                  </button>
                </div>
                <div className="space-y-2.5">
                  {appointments.slice(0, 6).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-gradient-to-r from-violet-50/70 to-white border border-violet-100 border-l-4 border-l-violet-500 text-sm hover:shadow-sm transition">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 break-words">{a.customers?.name} — {a.services?.name}</div>
                        <div className="text-xs text-slate-500">
                          {new Date(a.start_at).toLocaleString('pt-BR')} • Profissional: {a.professionals?.name}
                        </div>
                      </div>
                      {formatStatusBadge(a.status)}
                    </div>
                  ))}
                  {appointments.length === 0 && <p className="text-sm text-slate-500">Nenhum agendamento ainda.</p>}
                </div>
              </div>
            </div>
          )}

          {tab === 'appointments' && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Agendamentos</h2>
                <button
                  onClick={() => setShowApptModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agendar</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500 border-b">
                    <tr>
                      <th className="px-4 py-3">Data/Hora</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Serviço</th>
                      <th className="px-4 py-3">Profissional</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {appointments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3">{new Date(a.start_at).toLocaleString('pt-BR')}</td>
                        <td className="px-4 py-3 font-medium">{a.customers?.name}</td>
                        <td className="px-4 py-3">{a.services?.name}</td>
                        <td className="px-4 py-3">{a.professionals?.name}</td>
                        <td className="px-4 py-3">{formatStatusBadge(a.status)}</td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button onClick={() => sendAppointmentWhatsApp(a, 'confirmation')} className="text-xs text-violet-600 font-semibold hover:underline cursor-pointer">Reenviar Confirmação</button>
                          <button onClick={() => sendAppointmentWhatsApp(a, 'reminder')} className="text-xs text-amber-600 font-semibold hover:underline cursor-pointer">Enviar Lembrete</button>
                          <button onClick={() => handleUpdateApptStatus(a.id, 'completed')} className="text-xs text-emerald-600 font-semibold hover:underline cursor-pointer">Concluir</button>
                          <button onClick={() => handleUpdateApptStatus(a.id, 'cancelled')} className="text-xs text-red-600 font-semibold hover:underline cursor-pointer">Cancelar</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'customers' && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 justify-between sm:items-center">
                <h2 className="text-lg font-bold text-slate-900">Clientes</h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCustomerIds(
                        selectedCustomerIds.length === customers.length ? [] : customers.map((c) => c.id)
                      )
                    }
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {selectedCustomerIds.length === customers.length && customers.length > 0 ? 'Desmarcar Todos' : 'Selecionar Todos'}
                  </button>
                  {selectedCustomerIds.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBulkCancelCustomers}
                      className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                    >
                      Desmarcar Selecionados ({selectedCustomerIds.length})
                    </button>
                  )}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {customers.map((c) => {
                  const nextAppt = appointments.find(
                    (a) => a.customer_id === c.id && (a.status === 'confirmed' || a.status === 'pending')
                  );
                  const isSelected = selectedCustomerIds.includes(c.id);
                  return (
                    <div
                      key={c.id}
                      className={`p-4 rounded-xl border space-y-2 transition ${
                        isSelected ? 'border-violet-600 bg-violet-50/40' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">{c.name}</div>
                          <div className="text-xs text-slate-500">{c.phone}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedCustomerIds([...selectedCustomerIds, c.id]);
                            else setSelectedCustomerIds(selectedCustomerIds.filter((id) => id !== c.id));
                          }}
                          className="w-4 h-4 accent-violet-600 cursor-pointer"
                        />
                      </div>
                      {nextAppt && (
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Próx: {new Date(nextAppt.start_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleAppt(nextAppt);
                              setRescheduleDate(new Date(nextAppt.start_at).toISOString().split('T')[0]);
                              setRescheduleTime(new Date(nextAppt.start_at).toTimeString().slice(0, 5));
                            }}
                            className="text-xs font-semibold text-violet-600 hover:underline cursor-pointer"
                          >
                            Reagendar
                          </button>
                        </div>
                      )}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleResetConversation(c)}
                          className="w-full py-1.5 px-3 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 text-xs font-semibold transition cursor-pointer"
                        >
                          {resetSuccessId === c.id ? 'Conversa Resetada!' : 'Resetar Conversa'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'crm' && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 justify-between">
                <h2 className="text-lg font-bold text-slate-900">CRM</h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={crmSearch}
                    onChange={(e) => setCrmSearch(e.target.value)}
                    placeholder="Buscar nome ou telefone..."
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <select value={crmFilter} onChange={(e) => setCrmFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    <option value="all">Todos</option>
                    <option value="new">Novos</option>
                    <option value="recurring">Recorrentes</option>
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {customers
                  .filter((c) => !crmSearch || c.name.toLowerCase().includes(crmSearch.toLowerCase()) || c.phone.includes(crmSearch))
                  .map((c) => (
                    <div key={c.id} className="p-4 rounded-xl border border-slate-200 space-y-1">
                      <div className="font-bold text-slate-900">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.phone}</div>
                      <div className="text-xs text-emerald-700 font-semibold">Total gasto: R$ {Number(c.total_spent || 0).toFixed(2).replace('.', ',')}</div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {tab === 'services' && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Serviços</h2>
                <button
                  onClick={() => {
                    setEditingServiceId(null);
                    setSvcForm({ name: '', description: '', price: '', duration_minutes: '30', buffer_minutes: '0', image_url: '' });
                    setShowServiceModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Novo Serviço</span>
                </button>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {services.map((s) => (
                  <div key={s.id} className="p-4 rounded-xl border border-slate-200 flex flex-col justify-between space-y-2">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${s.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {s.is_active ? 'Ativo' : 'Inativo'}
                        </span>
                      </div>
                      {s.description && <p className="text-xs text-slate-600 mt-1">{s.description}</p>}
                      <div className="text-sm text-violet-700 font-semibold mt-1">R$ {Number(s.price).toFixed(2).replace('.', ',')}</div>
                      <div className="text-xs text-slate-500">
                        {s.duration_minutes} min {s.buffer_minutes > 0 ? `(+${s.buffer_minutes} min intervalo)` : ''}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex justify-between text-xs">
                      <button
                        type="button"
                        onClick={async () => {
                          await supabase.from('services').update({ is_active: !s.is_active }).eq('id', s.id);
                          loadData();
                        }}
                        className="text-violet-600 font-semibold hover:underline cursor-pointer"
                      >
                        {s.is_active ? 'Desativar' : 'Ativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingServiceId(s.id);
                          setSvcForm({
                            name: s.name || '',
                            description: s.description || '',
                            price: String(s.price ?? ''),
                            duration_minutes: String(s.duration_minutes ?? 30),
                            buffer_minutes: String(s.buffer_minutes ?? 0),
                            image_url: (s as any).image_url || '',
                          });
                          setShowServiceModal(true);
                        }}
                        className="text-slate-700 font-semibold hover:underline cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Excluir o serviço "${s.name}"?`)) return;
                          await supabase.from('services').delete().eq('id', s.id);
                          loadData();
                        }}
                        className="text-red-600 font-semibold hover:underline cursor-pointer"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'professionals' && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Profissionais</h2>
                <button onClick={() => setShowProfModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-semibold cursor-pointer">
                  <Plus className="w-4 h-4" />
                  <span>Novo Profissional</span>
                </button>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {professionals.map((p) => (
                  <div key={p.id} className="p-4 rounded-xl border border-slate-200">
                    <div className="font-bold text-slate-900">{p.name}</div>
                    <div className="text-xs text-slate-500">{p.specialty || 'Profissional'}</div>
                    <div className="text-xs text-slate-500">{p.phone}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'whatsapp' && <WhatsAppTab />}

          {tab === 'reports' && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Relatórios e Exportação</h2>
                <button onClick={exportCSV} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold cursor-pointer">
                  <Download className="w-4 h-4" />
                  <span>Exportar CSV</span>
                </button>
              </div>
              <p className="text-sm text-slate-600">Total de agendamentos registrados: <strong>{appointments.length}</strong></p>
            </div>
          )}

          {tab === 'settings' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!company) return;
                setSavingSettings(true);
                await supabase
                  .from('companies')
                  .update({ ...companyForm, updated_at: new Date().toISOString() })
                  .eq('id', company.id);
                await refreshAuthData();
                setSavingSettings(false);
                alert('Configurações e personalização salvas!');
              }}
              className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm max-w-xl space-y-4"
            >
              <h2 className="text-lg font-bold text-slate-900">Configurações e Personalização</h2>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Link público de agendamento</label>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono break-all">
                  {bookingUrl}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nome do Estabelecimento</label>
                  <input value={companyForm.name} onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Cor Principal</label>
                  <input type="color" value={companyForm.primary_color} onChange={(e) => setCompanyForm({ ...companyForm, primary_color: e.target.value })} className="w-full h-10 p-1 rounded-xl border cursor-pointer" />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Logotipo (Celular/PC)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !company) return;
                      const path = `${company.id}/logo-${Date.now()}.${file.name.split('.').pop()}`;
                      const { error } = await supabase.storage.from('public-assets').upload(path, file, { upsert: true });
                      if (error) { alert('Erro ao enviar imagem: ' + error.message); return; }
                      const { data: pub } = supabase.storage.from('public-assets').getPublicUrl(path);
                      setCompanyForm((prev) => ({ ...prev, logo_url: pub.publicUrl }));
                    }}
                    className="w-full text-xs text-slate-600 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-violet-50 file:text-violet-700 file:font-semibold cursor-pointer"
                  />
                  {companyForm.logo_url && <img src={companyForm.logo_url} alt="Logo" className="mt-2 h-12 rounded-lg object-cover" />}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Imagem de Capa <span className="text-slate-400 font-normal">(Recomendado: 1200x400 px • 3:1)</span>
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !company) return;
                      const path = `${company.id}/cover-${Date.now()}.${file.name.split('.').pop()}`;
                      const { error } = await supabase.storage.from('public-assets').upload(path, file, { upsert: true });
                      if (error) { alert('Erro ao enviar imagem: ' + error.message); return; }
                      const { data: pub } = supabase.storage.from('public-assets').getPublicUrl(path);
                      setCompanyForm((prev) => ({ ...prev, cover_url: pub.publicUrl }));
                    }}
                    className="w-full text-xs text-slate-600 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-violet-50 file:text-violet-700 file:font-semibold cursor-pointer"
                  />
                  {companyForm.cover_url && <img src={companyForm.cover_url} alt="Capa" className="mt-2 aspect-[3/1] w-full rounded-xl object-cover border border-slate-200" />}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">WhatsApp do Estabelecimento (para receber avisos)</label>
                <input placeholder="(11) 99999-9999" value={companyForm.phone} onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Endereço</label>
                <input placeholder="Rua, número, bairro..." value={companyForm.address} onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
              </div>
              <button type="submit" disabled={savingSettings} className="px-5 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 cursor-pointer">
                {savingSettings ? 'Salvando...' : 'Salvar Personalização'}
              </button>
            </form>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white/90 backdrop-blur-md border-t border-violet-200/70 flex justify-around items-center py-2.5 px-1 z-40">
        {[
          { id: 'overview', label: 'Início', icon: LayoutDashboard },
          { id: 'appointments', label: 'Agenda', icon: Calendar },
          { id: 'crm', label: 'CRM', icon: Users },
          { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
          { id: 'settings', label: 'Config', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as TabId)}
              className={`flex flex-col items-center gap-0.5 text-[11px] font-medium ${
                tab === item.id ? 'text-violet-700' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {rescheduleAppt && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleRescheduleSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">Reagendar — {rescheduleAppt.customers?.name}</h3>
              <button type="button" onClick={() => setRescheduleAppt(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required type="date" value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} className="px-3 py-2 rounded-xl border text-sm" />
              <input required type="time" value={rescheduleTime} onChange={(e) => setRescheduleTime(e.target.value)} className="px-3 py-2 rounded-xl border text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer">Salvar Novo Horário</button>
          </form>
        </div>
      )}

      {showServiceModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreateService} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">{editingServiceId ? 'Editar Serviço' : 'Novo Serviço'}</h3>
              <button type="button" onClick={() => { setShowServiceModal(false); setEditingServiceId(null); }}><X className="w-5 h-5" /></button>
            </div>
            <input required placeholder="Nome do serviço (ex: Consultoria Física)" value={svcForm.name} onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
            <textarea rows={2} placeholder="Descrição do serviço (opcional)" value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
            <div className="grid grid-cols-3 gap-2">
              <input required type="number" step="0.01" placeholder="Preço (R$)" value={svcForm.price} onChange={(e) => setSvcForm({ ...svcForm, price: e.target.value })} className="px-3 py-2 rounded-xl border text-sm" />
              <input required type="number" placeholder="Duração (min)" value={svcForm.duration_minutes} onChange={(e) => setSvcForm({ ...svcForm, duration_minutes: e.target.value })} className="px-3 py-2 rounded-xl border text-sm" />
              <input type="number" placeholder="Intervalo (min)" value={svcForm.buffer_minutes} onChange={(e) => setSvcForm({ ...svcForm, buffer_minutes: e.target.value })} className="px-3 py-2 rounded-xl border text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Imagem do Serviço <span className="text-slate-400 font-normal">(comprimida automaticamente)</span>
              </label>
              <div className="flex items-center gap-3">
                {svcForm.image_url && (
                  <img src={svcForm.image_url} alt="Serviço" className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingSvcImg}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file || !company) return;
                    setUploadingSvcImg(true);
                    try {
                      const compressed = await compressImageToWebp(file, 200, 0.72);
                      const path = `${company.id}/service-${Date.now()}.webp`;
                      const { error } = await supabase.storage.from('public-assets').upload(path, compressed, {
                        upsert: true,
                        contentType: 'image/webp',
                      });
                      if (error) throw error;
                      const { data: pub } = supabase.storage.from('public-assets').getPublicUrl(path);
                      setSvcForm((prev) => ({ ...prev, image_url: pub.publicUrl }));
                    } catch (err: any) {
                      alert('Erro ao enviar imagem: ' + (err.message || err));
                    } finally {
                      setUploadingSvcImg(false);
                    }
                  }}
                  className="w-full text-xs text-slate-600 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-violet-50 file:text-violet-700 file:font-semibold cursor-pointer"
                />
              </div>
            </div>
            <button type="submit" disabled={uploadingSvcImg} className="w-full py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer disabled:opacity-50">
              {uploadingSvcImg ? 'Comprimindo imagem...' : 'Salvar Serviço'}
            </button>
          </form>
        </div>
      )}

      {showProfModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreateProfessional} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center"><h3 className="font-bold">Novo Profissional</h3><button type="button" onClick={() => setShowProfModal(false)}><X className="w-5 h-5" /></button></div>
            <input required placeholder="Nome" value={profForm.name} onChange={(e) => setProfForm({ ...profForm, name: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
            <input required placeholder="WhatsApp" value={profForm.phone} onChange={(e) => setProfForm({ ...profForm, phone: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
            <input placeholder="Especialidade" value={profForm.specialty} onChange={(e) => setProfForm({ ...profForm, specialty: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm">Salvar Profissional</button>
          </form>
        </div>
      )}

      {showApptModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreateManualAppt} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center"><h3 className="font-bold">Novo Agendamento</h3><button type="button" onClick={() => setShowApptModal(false)}><X className="w-5 h-5" /></button></div>
            <input required placeholder="Nome do cliente" value={apptForm.customer_name} onChange={(e) => setApptForm({ ...apptForm, customer_name: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
            <input required placeholder="WhatsApp do cliente" value={apptForm.customer_phone} onChange={(e) => setApptForm({ ...apptForm, customer_phone: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
            <select required value={apptForm.service_id} onChange={(e) => setApptForm({ ...apptForm, service_id: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm bg-white">
              <option value="">Escolha o serviço</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} - R$ {s.price}</option>)}
            </select>
            <select required value={apptForm.professional_id} onChange={(e) => setApptForm({ ...apptForm, professional_id: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border text-sm bg-white">
              <option value="">Escolha o profissional</option>
              {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input required type="date" value={apptForm.date} onChange={(e) => setApptForm({ ...apptForm, date: e.target.value })} className="px-3 py-2 rounded-xl border text-sm" />
              <input required type="time" value={apptForm.time} onChange={(e) => setApptForm({ ...apptForm, time: e.target.value })} className="px-3 py-2 rounded-xl border text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm">Confirmar Agendamento</button>
          </form>
        </div>
      )}
    </div>
  );
};
