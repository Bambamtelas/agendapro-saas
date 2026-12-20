import React, { useEffect, useState, useCallback } from 'react';
import {
  Building2, CheckCircle2, Clock, CreditCard, DollarSign, Eye, Ban,
  LogOut, Search, Settings, Shield, Trash2, Plug, RefreshCw, Sparkles, X
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

export const SuperadminDashboard: React.FC = () => {
  const { profile, signOut, refreshAuthData } = useAuth();
  const [tab, setTab] = useState<'overview' | 'companies' | 'saas_settings' | 'integrations'>('overview');
  const [companies, setCompanies] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [saasSettings, setSaasSettings] = useState<any>(null);
  const [waIntegration, setWaIntegration] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modals
  const [selectedCompany, setSelectedCompany] = useState<any>(null);
  const [actionModal, setActionModal] = useState<{ type: 'lifetime' | 'extend' | 'delete'; company: any } | null>(null);
  const [reason, setReason] = useState('');
  const [extendHours, setExtendHours] = useState(24);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: comps }, { data: pays }, { data: pSet }, { data: waSet }] = await Promise.all([
        supabase
          .from('companies')
          .select(`
            *,
            profiles!companies_owner_id_fkey(full_name, email, phone),
            subscriptions_or_licenses(*),
            whatsapp_sessions(status, connected_phone)
          `)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false }),
        supabase.from('payments').select('*').order('created_at', { ascending: false }),
        supabase.from('platform_settings').select('*').limit(1).single(),
        supabase.from('whatsapp_integrations').select('*').limit(1).single(),
      ]);

      setCompanies(comps || []);
      setPayments(pays || []);
      if (pSet) setSaasSettings({ ...pSet, mp_access_token_encrypted: '' });
      if (waSet) setWaIntegration({ ...waSet, global_token_encrypted: '' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const logAudit = async (action: string, targetCompanyId: string | null, details: any = {}) => {
    if (!profile) return;
    await supabase.from('admin_audit_logs').insert({
      admin_id: profile.id,
      target_company_id: targetCompanyId,
      action,
      details,
    });
  };

  const handleMakeLifetime = async () => {
    if (!actionModal?.company || !profile) return;
    setSaving(true);
    await supabase
      .from('subscriptions_or_licenses')
      .update({
        status: 'active_lifetime',
        activated_at: new Date().toISOString(),
        activation_type: 'manual',
        activated_by: profile.id,
        activation_reason: reason || 'Ativação manual pelo superadministrador',
        updated_at: new Date().toISOString(),
      })
      .eq('company_id', actionModal.company.id);

    await logAudit('manual_lifetime_activation', actionModal.company.id, { reason });
    setActionModal(null);
    setReason('');
    setSaving(false);
    loadAll();
  };

  const handleExtendTrial = async () => {
    if (!actionModal?.company) return;
    setSaving(true);
    const lic = actionModal.company.subscriptions_or_licenses;
    const baseTime = lic?.trial_ends_at && new Date(lic.trial_ends_at).getTime() > Date.now()
      ? new Date(lic.trial_ends_at).getTime()
      : Date.now();
    const newEnd = new Date(baseTime + extendHours * 60 * 60 * 1000).toISOString();

    await supabase
      .from('subscriptions_or_licenses')
      .update({
        status: 'trial',
        trial_ends_at: newEnd,
        updated_at: new Date().toISOString(),
      })
      .eq('company_id', actionModal.company.id);

    await logAudit('extend_trial', actionModal.company.id, { extendHours, newEnd });
    setActionModal(null);
    setSaving(false);
    loadAll();
  };

  const handleToggleSuspend = async (comp: any) => {
    const currentStatus = comp.subscriptions_or_licenses?.status;
    const newStatus = currentStatus === 'suspended' ? 'trial' : 'suspended';
    await supabase
      .from('subscriptions_or_licenses')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('company_id', comp.id);
    await logAudit(newStatus === 'suspended' ? 'suspend_company' : 'reactivate_company', comp.id);
    loadAll();
  };

  const handleSoftDelete = async () => {
    if (!actionModal?.company) return;
    setSaving(true);
    await supabase
      .from('companies')
      .update({ is_deleted: true, deleted_at: new Date().toISOString() })
      .eq('id', actionModal.company.id);
    await logAudit('soft_delete_company', actionModal.company.id, { name: actionModal.company.name });
    setActionModal(null);
    setSaving(false);
    loadAll();
  };

  const handleSaveSaasSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const updatePayload: any = {
      app_name: saasSettings.app_name,
      activation_price: Number(saasSettings.activation_price),
      trial_hours: Number(saasSettings.trial_hours),
      currency: saasSettings.currency,
      activation_message: saasSettings.activation_message,
      support_email: saasSettings.support_email,
      support_whatsapp: saasSettings.support_whatsapp,
      updated_at: new Date().toISOString(),
    };
    await supabase.from('platform_settings').update(updatePayload).eq('id', saasSettings.id);
    await logAudit('update_saas_settings', null, updatePayload);
    await refreshAuthData();
    setSaving(false);
    alert('Configurações do SaaS salvas com sucesso!');
  };

  const handleSaveIntegrations = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const mpUpdate: any = {
      mp_environment: saasSettings.mp_environment,
      mp_status: saasSettings.mp_access_token_encrypted ? 'configured' : saasSettings.mp_status,
      updated_at: new Date().toISOString(),
    };
    if (saasSettings.mp_access_token_encrypted) {
      mpUpdate.mp_access_token_encrypted = saasSettings.mp_access_token_encrypted;
    }
    await supabase.from('platform_settings').update(mpUpdate).eq('id', saasSettings.id);

    const waUpdate: any = {
      provider_type: waIntegration.provider_type,
      base_url: waIntegration.base_url,
      is_active: waIntegration.is_active,
      updated_at: new Date().toISOString(),
    };
    if (waIntegration.global_token_encrypted) {
      waUpdate.global_token_encrypted = waIntegration.global_token_encrypted;
    }
    await supabase.from('whatsapp_integrations').update(waUpdate).eq('id', waIntegration.id);

    await logAudit('update_global_integrations', null, { mp_environment: saasSettings.mp_environment, wa_active: waIntegration.is_active });
    setSaving(false);
    alert('Integrações globais atualizadas com segurança!');
    loadAll();
  };

  // Metrics
  const totalCompanies = companies.length;
  const activeTrials = companies.filter((c) => {
    const l = c.subscriptions_or_licenses;
    return l?.status === 'trial' && new Date(l.trial_ends_at).getTime() > Date.now();
  }).length;
  const expiredTrials = companies.filter((c) => {
    const l = c.subscriptions_or_licenses;
    return l?.status === 'expired' || (l?.status === 'trial' && new Date(l.trial_ends_at).getTime() <= Date.now());
  }).length;
  const lifetimeClients = companies.filter((c) => c.subscriptions_or_licenses?.status === 'active_lifetime').length;
  const suspendedCount = companies.filter((c) => c.subscriptions_or_licenses?.status === 'suspended').length;
  const approvedPayments = payments.filter((p) => p.status === 'approved');
  const totalRevenue = approvedPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0);

  const filteredCompanies = companies.filter((c) => {
    const lic = c.subscriptions_or_licenses;
    const isExp = lic?.status === 'expired' || (lic?.status === 'trial' && new Date(lic.trial_ends_at).getTime() <= Date.now());
    const matchesSearch =
      !search ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.profiles?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      c.profiles?.email?.toLowerCase().includes(search.toLowerCase()) ||
      c.phone?.includes(search);

    if (!matchesSearch) return false;
    if (statusFilter === 'all') return true;
    if (statusFilter === 'trial') return lic?.status === 'trial' && !isExp;
    if (statusFilter === 'expired') return isExp;
    if (statusFilter === 'active_lifetime') return lic?.status === 'active_lifetime';
    if (statusFilter === 'pending_payment') return lic?.status === 'pending_payment';
    if (statusFilter === 'suspended') return lic?.status === 'suspended';
    return true;
  });

  const chartData = [
    { name: 'Testes Ativos', total: activeTrials },
    { name: 'Expirados', total: expiredTrials },
    { name: 'Vitalícios', total: lifetimeClients },
    { name: 'Suspensos', total: suspendedCount },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-slate-900 text-white flex flex-col shrink-0">
        <div className="p-6 border-b border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600 flex items-center justify-center">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold text-sm">Superadmin</div>
            <div className="text-xs text-slate-400">Controle da Plataforma</div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {[
            { id: 'overview', label: 'Dashboard Geral', icon: DollarSign },
            { id: 'companies', label: 'Estabelecimentos', icon: Building2 },
            { id: 'saas_settings', label: 'Configurações do SaaS', icon: Settings },
            { id: 'integrations', label: 'Integrações Globais', icon: Plug },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as any)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition cursor-pointer ${
                  tab === item.id ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <button
            onClick={signOut}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 lg:p-8 overflow-y-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Painel do Proprietário do SaaS</h1>
            <p className="text-sm text-slate-500">Gerenciamento completo de empresas, licenças e integrações</p>
          </div>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>

        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total de Empresas', value: totalCompanies, icon: Building2, color: 'text-violet-600 bg-violet-50' },
                { label: 'Testes Ativos', value: activeTrials, icon: Clock, color: 'text-amber-600 bg-amber-50' },
                { label: 'Clientes Vitalícios', value: lifetimeClients, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
                { label: 'Total Arrecadado', value: `R$ ${totalRevenue.toFixed(2).replace('.', ',')}`, icon: CreditCard, color: 'text-indigo-600 bg-indigo-50' },
              ].map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="text-2xl font-bold text-slate-900">{kpi.value}</div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <h3 className="text-base font-bold text-slate-900 mb-4">Distribuição de Licenças</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="total" fill="#7c3aed" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {tab === 'companies' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row gap-3 justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome, e-mail, telefone..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white outline-none"
              >
                <option value="all">Todos</option>
                <option value="trial">Teste ativo</option>
                <option value="expired">Teste expirado</option>
                <option value="active_lifetime">Vitalícios</option>
                <option value="pending_payment">Pagamento pendente</option>
                <option value="suspended">Suspensos</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-medium">Estabelecimento</th>
                    <th className="px-4 py-3 font-medium">Proprietário</th>
                    <th className="px-4 py-3 font-medium">Licença</th>
                    <th className="px-4 py-3 font-medium">WhatsApp</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCompanies.map((c) => {
                    const lic = c.subscriptions_or_licenses;
                    const wa = c.whatsapp_sessions;
                    return (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{c.name}</div>
                          <div className="text-xs text-slate-500">{c.business_type}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-900">{c.profiles?.full_name}</div>
                          <div className="text-xs text-slate-500">{c.profiles?.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${
                            lic?.status === 'active_lifetime' ? 'bg-emerald-100 text-emerald-700' :
                            lic?.status === 'suspended' ? 'bg-red-100 text-red-700' :
                            'bg-amber-100 text-amber-700'
                          }`}>
                            {lic?.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            wa?.status === 'connected' ? 'text-emerald-600' : 'text-slate-500'
                          }`}>
                            <span className={`w-2 h-2 rounded-full ${wa?.status === 'connected' ? 'bg-emerald-500' : 'bg-red-400'}`} />
                            {wa?.status === 'connected' ? 'Conectado' : 'Desconectado'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-1">
                          <button onClick={() => setSelectedCompany(c)} title="Visualizar" className="p-1.5 text-slate-500 hover:text-violet-600 cursor-pointer"><Eye className="w-4 h-4 inline" /></button>
                          <button onClick={() => setActionModal({ type: 'lifetime', company: c })} title="Tornar Vitalício" className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg cursor-pointer"><Sparkles className="w-4 h-4 inline" /></button>
                          <button onClick={() => setActionModal({ type: 'extend', company: c })} title="Adicionar Tempo" className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer"><Clock className="w-4 h-4 inline" /></button>
                          <button onClick={() => handleToggleSuspend(c)} title="Suspender/Reativar" className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"><Ban className="w-4 h-4 inline" /></button>
                          <button onClick={() => setActionModal({ type: 'delete', company: c })} title="Excluir" className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"><Trash2 className="w-4 h-4 inline" /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'saas_settings' && saasSettings && (
          <form onSubmit={handleSaveSaasSettings} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm max-w-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Configurações Comerciais do SaaS</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nome Comercial</label>
                <input type="text" value={saasSettings.app_name} onChange={(e) => setSaasSettings({ ...saasSettings, app_name: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Valor de Ativação (R$)</label>
                <input type="number" step="0.01" value={saasSettings.activation_price} onChange={(e) => setSaasSettings({ ...saasSettings, activation_price: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Duração do Teste (horas)</label>
                <input type="number" value={saasSettings.trial_hours} onChange={(e) => setSaasSettings({ ...saasSettings, trial_hours: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Moeda</label>
                <input type="text" value={saasSettings.currency} onChange={(e) => setSaasSettings({ ...saasSettings, currency: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Mensagem da Tela de Ativação</label>
              <textarea rows={3} value={saasSettings.activation_message} onChange={(e) => setSaasSettings({ ...saasSettings, activation_message: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm hover:bg-violet-700 cursor-pointer">
              {saving ? 'Salvando...' : 'Salvar Configurações'}
            </button>
          </form>
        )}

        {tab === 'integrations' && saasSettings && waIntegration && (
          <form onSubmit={handleSaveIntegrations} className="space-y-6 max-w-2xl">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-lg font-bold text-slate-900">Mercado Pago (Global)</h3>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Ambiente</label>
                  <select value={saasSettings.mp_environment} onChange={(e) => setSaasSettings({ ...saasSettings, mp_environment: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                    <option value="production">Produção</option>
                    <option value="sandbox">Sandbox (Testes)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                  <input type="text" disabled value={saasSettings.mp_status} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Access Token (deixe em branco para manter o atual)</label>
                <input type="password" value={saasSettings.mp_access_token_encrypted} onChange={(e) => setSaasSettings({ ...saasSettings, mp_access_token_encrypted: e.target.value })} placeholder="APP_USR-..." className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-lg font-bold text-slate-900">API do WhatsApp (Evolution API)</h3>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={waIntegration.is_active} onChange={(e) => setWaIntegration({ ...waIntegration, is_active: e.target.checked })} id="wa_active" />
                <label htmlFor="wa_active" className="text-sm font-medium text-slate-700">Integração Ativa</label>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">URL Base da API</label>
                <input type="url" value={waIntegration.base_url} onChange={(e) => setWaIntegration({ ...waIntegration, base_url: e.target.value })} placeholder="https://sua-evolution-api.com" className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Token Global (deixe em branco para manter o atual)</label>
                <input type="password" value={waIntegration.global_token_encrypted} onChange={(e) => setWaIntegration({ ...waIntegration, global_token_encrypted: e.target.value })} placeholder="Global API Key" className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
            </div>

            <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm hover:bg-violet-700 cursor-pointer">
              {saving ? 'Salvando...' : 'Salvar Integrações Globais'}
            </button>
          </form>
        )}
      </main>

      {/* Action Modals */}
      {actionModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {actionModal.type === 'lifetime' && 'Tornar Vitalício'}
                {actionModal.type === 'extend' && 'Adicionar Tempo de Teste'}
                {actionModal.type === 'delete' && 'Excluir Conta'}
              </h3>
              <button onClick={() => setActionModal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            {actionModal.type === 'lifetime' && (
              <>
                <p className="text-sm text-slate-600">Liberar acesso vitalício manual para <strong>{actionModal.company.name}</strong>?</p>
                <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo da ativação (opcional)" className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                <button onClick={handleMakeLifetime} disabled={saving} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm cursor-pointer">Confirmar Vitalício</button>
              </>
            )}

            {actionModal.type === 'extend' && (
              <>
                <p className="text-sm text-slate-600">Adicionar horas de teste para <strong>{actionModal.company.name}</strong>:</p>
                <select value={extendHours} onChange={(e) => setExtendHours(Number(e.target.value))} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                  <option value={12}>+ 12 horas</option>
                  <option value={24}>+ 24 horas</option>
                  <option value={72}>+ 3 dias</option>
                  <option value={168}>+ 7 dias</option>
                </select>
                <button onClick={handleExtendTrial} disabled={saving} className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-semibold text-sm cursor-pointer">Adicionar Tempo</button>
              </>
            )}

            {actionModal.type === 'delete' && (
              <>
                <p className="text-sm text-red-600">Atenção: Esta ação desativará e removerá <strong>{actionModal.company.name}</strong> do painel ativo.</p>
                <button onClick={handleSoftDelete} disabled={saving} className="w-full py-2.5 rounded-xl bg-red-600 text-white font-semibold text-sm cursor-pointer">Confirmar Exclusão</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* View Company Modal */}
      {selectedCompany && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-slate-900">{selectedCompany.name}</h3>
              <button onClick={() => setSelectedCompany(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-sm space-y-2 text-slate-700">
              <p><strong>Proprietário:</strong> {selectedCompany.profiles?.full_name}</p>
              <p><strong>E-mail:</strong> {selectedCompany.profiles?.email}</p>
              <p><strong>Telefone:</strong> {selectedCompany.phone}</p>
              <p><strong>Slug público:</strong> /agendar/{selectedCompany.slug}</p>
              <p><strong>Status Licença:</strong> {selectedCompany.subscriptions_or_licenses?.status}</p>
              <p><strong>Fim do Teste:</strong> {new Date(selectedCompany.subscriptions_or_licenses?.trial_ends_at).toLocaleString('pt-BR')}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
