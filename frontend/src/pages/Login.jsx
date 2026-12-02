import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Brain,
  Sparkles,
  TrendingUp,
  Activity,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Zap,
  Cpu,
  Layers,
  ChevronRight,
} from 'lucide-react';
import { GoogleLogin } from '@react-oauth/google';
import { useUser } from '../contexts/UserContext';
import NeuralBrainBackground from '../components/NeuralBrainBackground';

const Login = () => {
  const navigate = useNavigate();
  const { updateProfile } = useUser();

  const [formData, setFormData] = useState({
    email: localStorage.getItem('daleiq_remembered_email') || '',
    password: '',
  });
  const [rememberMe, setRememberMe] = useState(
    !!localStorage.getItem('daleiq_remembered_email')
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [activeTab, setActiveTab] = useState('credentials'); // 'credentials' | 'demo'

  useEffect(() => {
    // Silently pre-warm backend AI models & cache
    fetch('/api/system/prewarm').catch(() => {});
  }, []);

  const handleRememberMeToggle = (checked) => {
    setRememberMe(checked);
    if (!checked) {
      localStorage.removeItem('daleiq_remembered_email');
    } else if (formData.email) {
      localStorage.setItem('daleiq_remembered_email', formData.email);
    }
  };

  const handleQuickDemoFill = (roleEmail, rolePassword) => {
    setFormData({
      email: roleEmail,
      password: rolePassword,
    });
    setError(null);
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: credentialResponse.credential }),
      });

      let data;
      const ct = response.headers.get('content-type');
      if (ct && ct.includes('application/json')) {
        data = await response.json();
      } else {
        const text = await response.text();
        throw new Error(text || `Server error (${response.status})`);
      }

      if (!response.ok) throw new Error(data.detail || 'Google Login failed');

      // Store tokens
      sessionStorage.setItem('voiceiq_token', data.access_token);
      sessionStorage.setItem('voiceiq_refresh_token', data.refresh_token);
      localStorage.setItem('voiceiq_token', data.access_token);
      localStorage.setItem('voiceiq_refresh_token', data.refresh_token);

      // Fetch user profile info
      const profileResponse = await fetch('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${data.access_token}`,
        },
      });

      if (profileResponse.ok) {
        const profileData = await profileResponse.json();
        const profileObj = {
          name: profileData.name,
          email: profileData.email,
          role: profileData.role || 'Sales Rep',
          initials: (profileData.name || 'Admin')
            .split(' ')
            .map((n) => n[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
          isSuperAdmin:
            profileData.email === 'daleaicrm@gmail.com' ||
            profileData.is_super_admin === true,
          companyId: profileData.company_id ?? null,
        };
        localStorage.setItem('voiceiq_profile', JSON.stringify(profileObj));
        sessionStorage.setItem('voiceiq_profile', JSON.stringify(profileObj));
        await updateProfile(profileObj);
      }

      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // Save remembered email if enabled
    if (rememberMe && formData.email) {
      localStorage.setItem('daleiq_remembered_email', formData.email);
    } else {
      localStorage.removeItem('daleiq_remembered_email');
    }

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.email.trim(),
          password: formData.password,
        }),
      });

      let data;
      const ct = response.headers.get('content-type');
      if (ct && ct.includes('application/json')) {
        data = await response.json();
      } else {
        const text = await response.text();
        throw new Error(text || `Server error (${response.status})`);
      }

      if (!response.ok) {
        if (data.detail === 'PENDING_APPROVAL') {
          throw new Error(
            'Your account is still pending admin approval. Please wait for 30 minutes or contact the owner.'
          );
        } else if (data.detail === 'EXPIRED_PENDING') {
          throw new Error(
            'Your admin approval request expired (1 hour limit). You have been downgraded to Sales Rep. Please login again to continue.'
          );
        } else if (data.detail === 'REJECTED_APPROVAL') {
          throw new Error(
            'Due to insufficient information, your role as admin is not approved. For future changes contact supportaicrm@gmail.com'
          );
        }
        throw new Error(data.detail || 'Invalid email or password.');
      }

      // Store tokens
      sessionStorage.setItem('voiceiq_token', data.access_token);
      sessionStorage.setItem('voiceiq_refresh_token', data.refresh_token);
      localStorage.setItem('voiceiq_token', data.access_token);
      localStorage.setItem('voiceiq_refresh_token', data.refresh_token);

      // Fetch user profile info
      const profileResponse = await fetch('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${data.access_token}`,
        },
      });

      if (profileResponse.ok) {
        const profileData = await profileResponse.json();
        const profileObj = {
          name: profileData.name,
          email: profileData.email,
          role: profileData.role || 'Sales Rep',
          initials: (profileData.name || 'Admin')
            .split(' ')
            .map((n) => n[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
          isSuperAdmin:
            profileData.email === 'daleaicrm@gmail.com' ||
            profileData.is_super_admin === true,
          companyId: profileData.company_id ?? null,
        };
        localStorage.setItem('voiceiq_profile', JSON.stringify(profileObj));
        sessionStorage.setItem('voiceiq_profile', JSON.stringify(profileObj));
        await updateProfile(profileObj);
      }

      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const featureCards = [
    {
      icon: Brain,
      title: 'AI-Powered Lead Scoring',
      desc: 'Instant ML conversion probability & transparent SHAP factor attributions.',
      tag: 'TreeSHAP v2.0',
      tagColor: 'text-cyan-400 bg-cyan-950/60 border-cyan-800/60',
    },
    {
      icon: Cpu,
      title: 'Smart Customer Insights',
      desc: 'Acoustic prosody analysis, hesitation index (CHI), and real-time sentiment.',
      tag: 'Acoustic AI',
      tagColor: 'text-indigo-400 bg-indigo-950/60 border-indigo-800/60',
    },
    {
      icon: TrendingUp,
      title: 'Intelligent Sales Predictions',
      desc: 'Dynamic revenue trajectory modeling with empirical confidence bounds.',
      tag: 'Predictive OS',
      tagColor: 'text-purple-400 bg-purple-950/60 border-purple-800/60',
    },
    {
      icon: Activity,
      title: 'Real-Time Analytics',
      desc: 'Sub-second in-call objection battlecards with WebRTC softphone HUD.',
      tag: '<800ms SLA',
      tagColor: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    },
  ];

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-[#030712] text-slate-100 overflow-x-hidden selection:bg-cyan-500/30 selection:text-cyan-200">
      {/* 3D Animated AI Neural Brain Background */}
      <NeuralBrainBackground />

      {/* Main Container */}
      <div className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* ========================================================= */}
          {/* LEFT SECTION: BRAND STORY & HIGH-IMPACT VALUE PROP       */}
          {/* ========================================================= */}
          <div className="lg:col-span-6 xl:col-span-7 flex flex-col justify-center space-y-6 sm:space-y-8">
            {/* Top Brand Badge */}
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-slate-900/80 border border-cyan-500/30 backdrop-blur-md shadow-[0_0_20px_rgba(6,182,212,0.12)] w-fit"
            >
              <div className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
              <span className="text-xs font-semibold text-cyan-300 tracking-wide uppercase font-mono">
                DaleIQ NextGen AI Sales CRM
              </span>
            </motion.div>

            {/* Hero Headline */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1 }}
              className="space-y-4"
            >
              <h1 className="text-3xl sm:text-5xl xl:text-6xl font-black tracking-tight leading-[1.08] text-white">
                Intelligence That{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-indigo-400 to-purple-400 drop-shadow-[0_0_35px_rgba(6,182,212,0.35)]">
                  Drives Your Sales
                </span>
              </h1>
              <p className="text-sm sm:text-base xl:text-lg text-slate-300/90 max-w-xl font-normal leading-relaxed">
                Manage your entire sales pipeline with AI-powered insights,
                intelligent lead scoring, customer sentiment analysis, and
                predictive revenue forecasting.
              </p>
            </motion.div>

            {/* 4 Feature Highlights Cards */}
            <motion.div
              initial={{ opacity: 0, y: 25 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.2 }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-2xl"
            >
              {featureCards.map((feat, i) => {
                const IconComponent = feat.icon;
                return (
                  <motion.div
                    key={feat.title}
                    whileHover={{ scale: 1.02, translateY: -2 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                    className="p-3.5 sm:p-4 rounded-2xl bg-slate-900/40 border border-white/5 hover:border-cyan-500/30 backdrop-blur-md transition-all duration-300 shadow-[0_8px_20px_rgba(0,0,0,0.3)] hover:shadow-[0_10px_30px_rgba(6,182,212,0.12)] group"
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500/20 to-purple-500/20 border border-white/10 flex items-center justify-center text-cyan-300 group-hover:text-cyan-200 group-hover:scale-110 transition-transform">
                        <IconComponent className="w-4 h-4" />
                      </div>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${feat.tagColor}`}
                      >
                        {feat.tag}
                      </span>
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-200 transition-colors">
                      {feat.title}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-400 mt-1 leading-normal">
                      {feat.desc}
                    </p>
                  </motion.div>
                );
              })}
            </motion.div>
          </div>

          {/* ========================================================= */}
          {/* RIGHT SECTION: FLOATING GLASSMORPHISM LOGIN CARD         */}
          {/* ========================================================= */}
          <div className="lg:col-span-6 xl:col-span-5 flex justify-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-md"
            >
              {/* Outer Glowing Border Wrap */}
              <div className="relative p-0.5 rounded-3xl bg-gradient-to-b from-cyan-500/30 via-indigo-500/20 to-purple-500/30 shadow-[0_20px_60px_rgba(0,0,0,0.8),0_0_40px_rgba(99,102,241,0.2)]">
                {/* Inner Glass Card */}
                <div className="rounded-[22px] bg-[#070b16]/85 backdrop-blur-2xl p-6 sm:p-8 border border-white/10 relative overflow-hidden">
                  {/* Subtle inner top glow flare */}
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent blur-sm" />

                  {/* Card Header & Brand Icon */}
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className="relative flex items-center justify-center w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-500 to-indigo-600 shadow-[0_0_20px_rgba(6,182,212,0.4)]">
                        <svg
                          width="24"
                          height="24"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <path
                            d="M12 2L3 7v10l9 5 9-5V7L12 2z"
                            fill="white"
                            opacity="0.95"
                          />
                          <path
                            d="M12 2v20M3 7l9 5 9-5"
                            stroke="rgba(6, 182, 212, 0.6)"
                            strokeWidth="1.6"
                          />
                        </svg>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xl font-extrabold tracking-tight text-white">
                            DaleIQ
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/30">
                            v2.0
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 font-medium">
                          Intelligent Sales Pipeline OS
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Live AI
                    </div>
                  </div>

                  {/* Title & Welcome */}
                  <div className="mb-5">
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Welcome Back!
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-400 mt-1">
                      Sign in to continue to your intelligent sales workspace.
                    </p>
                  </div>

                  {/* Error Notification Banner */}
                  <AnimatePresence>
                    {error && (
                      <motion.div
                        initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                        animate={{ opacity: 1, height: 'auto', marginBottom: 16 }}
                        exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                        className="rounded-xl p-3 bg-red-950/50 border border-red-500/30 text-red-200 text-xs flex items-start gap-2.5 overflow-hidden shadow-[0_0_15px_rgba(239,68,68,0.15)]"
                      >
                        <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{error}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Quick 1-Click Demo Persona Switcher (For Evaluators & Fast Testing) */}
                  <div className="mb-5 p-2.5 rounded-2xl bg-slate-900/60 border border-white/5 backdrop-blur-md">
                    <div className="flex items-center justify-between mb-2 px-1">
                      <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-wider font-bold flex items-center gap-1">
                        <Zap className="w-3 h-3 text-cyan-400" /> Quick Demo Role Switcher
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        1-Click Fill
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickDemoFill('admin@dealcrm.com', 'AdminPassword123')
                        }
                        className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-cyan-500/20 text-slate-200 hover:text-cyan-200 border border-white/10 hover:border-cyan-500/40 transition-all flex items-center justify-center gap-1 text-center"
                      >
                        <span>👑</span> Admin
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickDemoFill('manager@dealcrm.com', 'ManagerPassword123')
                        }
                        className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-indigo-500/20 text-slate-200 hover:text-indigo-200 border border-white/10 hover:border-indigo-500/40 transition-all flex items-center justify-center gap-1 text-center"
                      >
                        <span>💼</span> Manager
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickDemoFill('rep@dealcrm.com', 'RepPassword123')
                        }
                        className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-purple-500/20 text-slate-200 hover:text-purple-200 border border-white/10 hover:border-purple-500/40 transition-all flex items-center justify-center gap-1 text-center"
                      >
                        <span>⚡</span> Sales Rep
                      </button>
                    </div>
                  </div>

                  {/* Login Form */}
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Email Input */}
                    <div>
                      <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                        Work Email
                      </label>
                      <div className="relative group">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-cyan-400 transition-colors">
                          <Mail className="w-4 h-4" />
                        </div>
                        <input
                          type="email"
                          required
                          value={formData.email}
                          onChange={(e) =>
                            setFormData({ ...formData, email: e.target.value })
                          }
                          placeholder="you@company.com"
                          className="w-full h-11 pl-10 pr-4 bg-slate-900/70 border border-white/10 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/20 transition-all duration-200 shadow-inner"
                        />
                      </div>
                    </div>

                    {/* Password Input */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300">
                          Password
                        </label>
                        <Link
                          to="/forgot-password"
                          className="text-[11px] text-cyan-400 hover:text-cyan-300 font-medium transition-colors"
                        >
                          Forgot Password?
                        </Link>
                      </div>
                      <div className="relative group">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-cyan-400 transition-colors">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={formData.password}
                          onChange={(e) =>
                            setFormData({ ...formData, password: e.target.value })
                          }
                          placeholder="••••••••"
                          className="w-full h-11 pl-10 pr-11 bg-slate-900/70 border border-white/10 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/20 transition-all duration-200 shadow-inner"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-200 transition-colors focus:outline-none"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Remember Me Option */}
                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-300">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => handleRememberMeToggle(e.target.checked)}
                          className="w-4 h-4 rounded bg-slate-900 border-white/20 text-cyan-500 focus:ring-cyan-500/30 focus:ring-offset-0 cursor-pointer"
                        />
                        <span>Remember me on this device</span>
                      </label>
                    </div>

                    {/* Glowing Animated Sign In Button */}
                    <motion.button
                      type="submit"
                      disabled={loading}
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.99 }}
                      className="w-full h-12 mt-2 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-purple-600 hover:from-cyan-400 hover:via-indigo-500 hover:to-purple-500 text-white font-semibold text-sm shadow-[0_0_25px_rgba(6,182,212,0.4)] hover:shadow-[0_0_35px_rgba(99,102,241,0.6)] border border-white/20 transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed group relative overflow-hidden"
                    >
                      {/* Animated button shine ray */}
                      <span className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]" />

                      {loading ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span className="tracking-wide">
                            Authenticating Workspace...
                          </span>
                        </>
                      ) : (
                        <>
                          <span>Sign In to DaleIQ</span>
                          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                        </>
                      )}
                    </motion.button>
                  </form>

                  {/* Divider */}
                  <div className="relative my-5 flex items-center justify-center">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-white/10" />
                    </div>
                    <div className="relative bg-[#070b16] px-3 text-[10px] font-mono uppercase text-slate-500 tracking-wider">
                      Or continue with
                    </div>
                  </div>

                  {/* Google SSO Button */}
                  <div className="flex justify-center">
                    <div className="w-full flex justify-center [&>div]:w-full [&>div>div]:w-full">
                      <GoogleLogin
                        onSuccess={handleGoogleSuccess}
                        onError={() => setError('Google sign-in failed')}
                        theme="filled_blue"
                        shape="rectangular"
                        text="signin_with"
                        width="100%"
                      />
                    </div>
                  </div>

                  {/* Create Account Link */}
                  <div className="mt-6 text-center text-xs text-slate-400">
                    New to DaleIQ?{' '}
                    <Link
                      to="/register"
                      className="font-bold text-cyan-400 hover:text-cyan-300 transition-colors inline-flex items-center gap-0.5 ml-1"
                    >
                      Create Account
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes shimmer {
          100% {
            transform: translateX(100%);
          }
        }
      `}</style>
    </div>
  );
};

export default Login;
