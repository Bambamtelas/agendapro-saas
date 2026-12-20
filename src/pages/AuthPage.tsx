import React, { useState } from 'react';
import { Calendar, CheckCircle2, Clock, ShieldCheck, Sparkles, ArrowRight, Loader2 } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

const BUSINESS_TYPES = [
  'Barbearia',
  'Salão de Beleza',
  'Clínica de Estética',
  'Clínica Médica / Consultório',
  'Manicure / Nail Designer',
  'Designer de Sobrancelhas',
  'Massagista / Terapeuta',
  'Personal Trainer',
  'Profissional Autônomo',
  'Outros',
];

export const AuthPage: React.FC = () => {
  const { platformConfig, refreshAuthData } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [businessType, setBusinessType] = useState('Barbearia');
  const [customBusinessType, setCustomBusinessType] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setError('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env');
      return;
    }

    setError('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
        if (signInErr) throw signInErr;
        await refreshAuthData();
      } else {
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });
        if (signUpErr) throw signUpErr;
        if (!signUpData.session) {
          setError('Verifique seu e-mail para confirmar o cadastro ou desative a confirmação de e-mail no Supabase.');
          setLoading(false);
          return;
        }

        const finalBusinessType =
          businessType === 'Outros' && customBusinessType.trim()
            ? customBusinessType.trim()
            : businessType;

        const { error: rpcErr } = await supabase.rpc('register_company_and_owner', {
          p_full_name: fullName,
          p_email: email,
          p_phone: phone,
          p_company_name: companyName,
          p_business_type: finalBusinessType,
        });
        if (rpcErr) throw rpcErr;
        await refreshAuthData();
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao autenticar. Verifique seus dados.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Hero Section */}
      <div className="lg:w-1/2 bg-gradient-to-br from-violet-700 via-purple-700 to-indigo-800 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="mb-8 flex justify-center">
            <img
              src="/logo.png"
              alt={platformConfig.app_name}
              className="h-28 sm:h-36 w-auto object-contain drop-shadow-lg"
            />
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 text-sm font-medium mb-6">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>Teste grátis de {platformConfig.trial_hours} horas • Sem cartão de crédito</span>
          </div>

          <h1 className="text-3xl lg:text-5xl font-extrabold leading-tight mb-6">
            Sua agenda lotada, seu WhatsApp no automático.
          </h1>
          <p className="text-violet-100 text-lg mb-8 max-w-xl">
            Plataforma completa para barbearias, salões, clínicas, consultórios e profissionais autônomos.
            Pague uma única vez e tenha acesso vitalício.
          </p>

          <div className="grid sm:grid-cols-2 gap-4 max-w-xl">
            {[
              'Agendamento online 24h',
              'Confirmação e lembretes no WhatsApp',
              'CRM completo de clientes',
              'Agenda por profissional',
              'Relatórios financeiros',
              `Pagamento único de R$ ${Number(platformConfig.activation_price).toFixed(2).replace('.', ',')}`,
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm text-violet-50">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/15 flex flex-wrap items-center gap-6 text-sm text-violet-200">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4" />
            <span>12h de teste completo</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" />
            <span>Sem mensalidades</span>
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="flex justify-center mb-6">
            <img
              src="/logo.png"
              alt={platformConfig.app_name}
              className="h-32 sm:h-36 w-auto object-contain"
            />
          </div>
          <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition ${
                mode === 'login' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition ${
                mode === 'register' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Criar Conta Grátis
            </button>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mb-1">
            {mode === 'login' ? 'Bem-vindo de volta' : 'Comece seu teste de 12 horas'}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {mode === 'login'
              ? 'Acesse o painel do seu estabelecimento.'
              : 'Cadastre seu negócio em menos de 1 minuto.'}
          </p>

          {error && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Seu Nome</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex: João Silva"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-violet-600 focus:border-violet-600 outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nome do Estabelecimento</label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Ex: Barbearia do João"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-violet-600 focus:border-violet-600 outline-none text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Segmento</label>
                    <select
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-violet-600 outline-none text-sm bg-white"
                    >
                      {BUSINESS_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">WhatsApp</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(11) 99999-9999"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-violet-600 outline-none text-sm"
                    />
                  </div>
                </div>
                {businessType === 'Outros' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Qual é o seu segmento?</label>
                    <input
                      type="text"
                      required
                      value={customBusinessType}
                      onChange={(e) => setCustomBusinessType(e.target.value)}
                      placeholder="Ex: Academia, Pet Shop, Consultoria..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-violet-600 outline-none text-sm"
                    />
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-violet-600 outline-none text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Senha</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-violet-600 outline-none text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>{mode === 'login' ? 'Entrar no Painel' : 'Iniciar Teste Grátis de 12h'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
