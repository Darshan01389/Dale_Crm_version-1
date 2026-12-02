import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Zap,
  Sparkles,
  KeyRound,
  ChevronRight,
  Clock,
  Layers,
  Cpu,
} from 'lucide-react';
import { GoogleLogin } from '@react-oauth/google';
import { useUser } from '../contexts/UserContext';
import NeuralBrainBackground from '../components/NeuralBrainBackground';

const Register = () => {
  const navigate = useNavigate();
  const { updateProfile } = useUser();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'Sales Rep',
    invite_code: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code') || '';
    if (code) {
      setFormData((prev) => ({ ...prev, invite_code: code }));
    }
  }, []);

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
        updateProfile({
          name: profileData.name,
          email: profileData.email,
          role: profileData.role || 'Sales Rep',
        });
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
    setError(null);

    // Validate password match
    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match. Please verify your password confirmation.');
      return;
    }

    if (formData.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        role: formData.role,
        invite_code: formData.invite_code.trim() || undefined,
      };

      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      let data;
      const ct = response.headers.get('content-type');
      if (ct && ct.includes('application/json')) {
        data = await response.json();
      } else {
        const text = await response.text();
        throw new Error(text || `Server error (${response.status})`);
      }

      if (!response.ok && response.status !== 202) {
        throw new Error(data.detail || 'Registration failed. Please try again.');
      }

      if (response.status === 202) {
        setPendingApproval(true);
      } else {
        setSuccess(true);
        setTimeout(() => navigate('/login'), 2200);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const signupHighlights = [
    {
      title: 'Intelligent Revenue Pipeline',
      desc: 'Self-driving lead routing, predictive prioritization, and real-time telemetry.',
      icon: Cpu,
    },
    {
      title: 'Multimodal Call & WhatsApp AI',
      desc: 'In-browser WebRTC dialer, Whisper transcription, and Llama 3.1 WhatsApp agents.',
      icon: Zap,
    },
    {
      title: 'Tamper-Proof Smart Contracts',
      desc: 'SHA-256 cryptographic verification & dynamic Razorpay UPI settlement.',
      icon: ShieldCheck,
    },
    {
      title: 'Enterprise Team Governance',
      desc: 'Role-based access hierarchy: Sales Rep, Team Lead, Manager, and Owner/Admin.',
      icon: Layers,
    },
  ];

  const passwordsMatch =
    formData.confirmPassword.length > 0 &&
    formData.password === formData.confirmPassword;

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-[#030712] text-slate-100 overflow-x-hidden selection:bg-cyan-500/30 selection:text-cyan-200 py-10">
      {/* 3D Animated AI Neural Brain Background */}
      <NeuralBrainBackground />

      <div className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* ========================================================= */}
          {/* LEFT SECTION: BRAND STORY & ENTERPRISE SIGNUP ADVANTAGES  */}
          {/* ========================================================= */}
          <div className="lg:col-span-6 xl:col-span-7 flex flex-col justify-center space-y-6 sm:space-y-8">
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-slate-900/80 border border-purple-500/30 backdrop-blur-md shadow-[0_0_20px_rgba(168,85,247,0.12)] w-fit"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span className="text-xs font-semibold text-purple-300 tracking-wide uppercase font-mono">
                Start Your AI Sales Evolution
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1 }}
              className="space-y-4"
            >
              <h1 className="text-3xl sm:text-5xl xl:text-6xl font-black tracking-tight leading-[1.08] text-white">
                Transform Your{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-purple-400 via-indigo-400 to-cyan-400 drop-shadow-[0_0_35px_rgba(168,85,247,0.35)]">
                  Revenue Engine
                </span>
              </h1>
              <p className="text-sm sm:text-base xl:text-lg text-slate-300/90 max-w-xl font-normal leading-relaxed">
                Join forward-thinking sales organizations leveraging intelligent AI
                agents, omnichannel intelligence, and predictive revenue acceleration.
              </p>
            </motion.div>

            {/* 4 Feature Highlights Cards */}
            <motion.div
              initial={{ opacity: 0, y: 25 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.2 }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-2xl"
            >
              {signupHighlights.map((feat) => {
                const IconComponent = feat.icon;
                return (
                  <motion.div
                    key={feat.title}
                    whileHover={{ scale: 1.02, translateY: -2 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                    className="p-3.5 sm:p-4 rounded-2xl bg-slate-900/40 border border-white/5 hover:border-purple-500/30 backdrop-blur-md transition-all duration-300 shadow-[0_8px_20px_rgba(0,0,0,0.3)] hover:shadow-[0_10px_30px_rgba(168,85,247,0.12)] group"
                  >
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-purple-500/20 to-cyan-500/20 border border-white/10 flex items-center justify-center text-purple-300 group-hover:text-purple-200 group-hover:scale-110 transition-transform mb-2.5">
                      <IconComponent className="w-4 h-4" />
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-purple-200 transition-colors">
                      {feat.title}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-400 mt-1 leading-normal">
                      {feat.desc}
                    </p>
                  </motion.div>
                );
              })}
            </motion.div>

            {/* Live Trust Strip */}
            <div className="pt-2 flex items-center gap-6 text-xs text-slate-400 font-medium">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Instant Sandbox Access</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-400" />
                <span>Zero Setup Fees</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-purple-400" />
                <span>Enterprise Security</span>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* RIGHT SECTION: FLOATING GLASSMORPHISM SIGNUP CARD        */}
          {/* ========================================================= */}
          <div className="lg:col-span-6 xl:col-span-5 flex justify-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-md"
            >
              {/* Outer Glowing Border Wrap */}
              <div className="relative p-0.5 rounded-3xl bg-gradient-to-b from-purple-500/30 via-indigo-500/20 to-cyan-500/30 shadow-[0_20px_60px_rgba(0,0,0,0.8),0_0_40px_rgba(168,85,247,0.2)]">
                {/* Inner Glass Card */}
                <div className="rounded-[22px] bg-[#070b16]/85 backdrop-blur-2xl p-6 sm:p-8 border border-white/10 relative overflow-hidden">
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1 bg-gradient-to-r from-transparent via-purple-400 to-transparent blur-sm" />

                  {pendingApproval ? (
                    /* Pending Review Modal */
                    <div className="text-center py-6 space-y-4 animate-in">
                      <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(245,158,11,0.2)]">
                        <Clock className="w-8 h-8 animate-pulse" />
                      </div>
                      <h2 className="text-2xl font-bold text-white tracking-tight">
                        Registration Under Review
                      </h2>
                      <p className="text-sm text-slate-300 leading-relaxed max-w-sm mx-auto">
                        Your Owner / Admin registration request has been submitted for
                        administrative review (typically verified within 30 minutes).
                      </p>
                      <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-400 text-left">
                        Once approved, you will receive confirmation and your enterprise
                        workspace will be unlocked.
                      </div>
                      <button
                        onClick={() => navigate('/login')}
                        className="w-full h-11 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-semibold text-sm transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)] mt-2"
                      >
                        Return to Sign In
                      </button>
                    </div>
                  ) : success ? (
                    /* Account Created Success */
                    <div className="text-center py-8 space-y-4 animate-in">
                      <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(16,185,129,0.3)]">
                        <CheckCircle2 className="w-8 h-8" />
                      </div>
                      <h2 className="text-2xl font-bold text-white tracking-tight">
                        Account Created Successfully!
                      </h2>
                      <p className="text-sm text-slate-300">
                        Redirecting you to your intelligent workspace sign in...
                      </p>
                      <div className="w-8 h-8 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mx-auto mt-4" />
                    </div>
                  ) : (
                    <>
                      {/* Card Header & Brand Icon */}
                      <div className="flex items-center justify-between mb-5">
                        <div className="flex items-center gap-3">
                          <div className="relative flex items-center justify-center w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-500 to-cyan-500 shadow-[0_0_20px_rgba(168,85,247,0.4)]">
                            <svg
                              width="22"
                              height="22"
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
                                stroke="rgba(168, 85, 247, 0.6)"
                                strokeWidth="1.6"
                              />
                            </svg>
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-lg font-extrabold tracking-tight text-white">
                                DaleIQ
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 font-semibold border border-purple-500/30">
                                Registration
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 font-medium">
                              Create Your Intelligent Account
                            </p>
                          </div>
                        </div>

                        <Link
                          to="/login"
                          className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold transition-colors"
                        >
                          Sign In
                        </Link>
                      </div>

                      {/* Title & Welcome */}
                      <div className="mb-4">
                        <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                          Create Your Account
                        </h2>
                        <p className="text-xs text-slate-400 mt-1">
                          Join the DaleIQ intelligent sales pipeline network.
                        </p>
                      </div>

                      {/* Error Alert Banner */}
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

                      {/* Signup Form */}
                      <form onSubmit={handleSubmit} className="space-y-3.5">
                        {/* Name and Persona / Role Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-300 mb-1">
                              Full Name
                            </label>
                            <div className="relative group">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 group-focus-within:text-purple-400 transition-colors">
                                <User className="w-4 h-4" />
                              </div>
                              <input
                                type="text"
                                required
                                value={formData.name}
                                onChange={(e) =>
                                  setFormData({ ...formData, name: e.target.value })
                                }
                                placeholder="Vikram Sharma"
                                className="w-full h-10 pl-9 pr-3 bg-slate-900/70 border border-white/10 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-500/20 transition-all duration-200"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-300 mb-1">
                              Persona Role
                            </label>
                            <select
                              value={formData.role}
                              onChange={(e) =>
                                setFormData({ ...formData, role: e.target.value })
                              }
                              className="w-full h-10 px-3 bg-slate-900/70 border border-white/10 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-500/20 transition-all duration-200 cursor-pointer"
                            >
                              <option value="Sales Rep">Sales Rep</option>
                              <option value="Team Lead">Team Lead</option>
                              <option value="Manager">Sales Manager</option>
                              <option value="Owner / Admin">Owner / Admin</option>
                            </select>
                          </div>
                        </div>

                        {/* Email Input */}
                        <div>
                          <label className="block text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-300 mb-1">
                            Work Email
                          </label>
                          <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 group-focus-within:text-purple-400 transition-colors">
                              <Mail className="w-4 h-4" />
                            </div>
                            <input
                              type="email"
                              required
                              value={formData.email}
                              onChange={(e) =>
                                setFormData({ ...formData, email: e.target.value })
                              }
                              placeholder="vikram@enterprise.com"
                              className="w-full h-10 pl-9 pr-3 bg-slate-900/70 border border-white/10 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-500/20 transition-all duration-200"
                            />
                          </div>
                        </div>

                        {/* Password Input */}
                        <div>
                          <label className="block text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-300 mb-1">
                            Password
                          </label>
                          <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 group-focus-within:text-purple-400 transition-colors">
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
                              className="w-full h-10 pl-9 pr-10 bg-slate-900/70 border border-white/10 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-500/20 transition-all duration-200"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 focus:outline-none"
                              aria-label="Toggle password"
                            >
                              {showPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Confirm Password Input */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-300">
                              Confirm Password
                            </label>
                            {formData.confirmPassword.length > 0 && (
                              <span
                                className={`text-[10px] font-mono font-medium flex items-center gap-1 ${
                                  passwordsMatch ? 'text-emerald-400' : 'text-amber-400'
                                }`}
                              >
                                {passwordsMatch ? '✓ Passwords Match' : 'Mismatch'}
                              </span>
                            )}
                          </div>
                          <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 group-focus-within:text-purple-400 transition-colors">
                              <Lock className="w-4 h-4" />
                            </div>
                            <input
                              type={showConfirmPassword ? 'text' : 'password'}
                              required
                              value={formData.confirmPassword}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  confirmPassword: e.target.value,
                                })
                              }
                              placeholder="••••••••"
                              className={`w-full h-10 pl-9 pr-10 bg-slate-900/70 border rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 transition-all duration-200 ${
                                formData.confirmPassword.length > 0
                                  ? passwordsMatch
                                    ? 'border-emerald-500/50 focus:border-emerald-400 focus:ring-emerald-500/20'
                                    : 'border-amber-500/50 focus:border-amber-400 focus:ring-amber-500/20'
                                  : 'border-white/10 focus:border-purple-400 focus:ring-purple-500/20'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowConfirmPassword(!showConfirmPassword)
                              }
                              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 focus:outline-none"
                              aria-label="Toggle confirm password"
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Optional Invite Code */}
                        <div>
                          <label className="block text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Team Invite / Join Code (Optional)
                          </label>
                          <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500 group-focus-within:text-cyan-400 transition-colors">
                              <KeyRound className="w-4 h-4" />
                            </div>
                            <input
                              type="text"
                              value={formData.invite_code}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  invite_code: e.target.value,
                                })
                              }
                              placeholder="e.g. 523194"
                              className="w-full h-9 pl-9 pr-3 bg-slate-900/70 border border-white/10 rounded-xl text-xs text-white placeholder-slate-600 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/20 transition-all duration-200"
                            />
                          </div>
                        </div>

                        {/* Submit Button */}
                        <motion.button
                          type="submit"
                          disabled={loading}
                          whileHover={{ scale: 1.01 }}
                          whileTap={{ scale: 0.99 }}
                          className="w-full h-11 mt-3 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:via-indigo-500 hover:to-cyan-400 text-white font-semibold text-xs sm:text-sm shadow-[0_0_25px_rgba(168,85,247,0.4)] hover:shadow-[0_0_35px_rgba(6,182,212,0.6)] border border-white/20 transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed group relative overflow-hidden"
                        >
                          <span className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]" />

                          {loading ? (
                            <>
                              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                              <span className="tracking-wide">
                                Provisioning Workspace...
                              </span>
                            </>
                          ) : (
                            <>
                              <span>Create DaleIQ Account</span>
                              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                            </>
                          )}
                        </motion.button>
                      </form>

                      {/* Divider */}
                      <div className="relative my-4 flex items-center justify-center">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-white/10" />
                        </div>
                        <div className="relative bg-[#070b16] px-3 text-[10px] font-mono uppercase text-slate-500 tracking-wider">
                          Or sign up with
                        </div>
                      </div>

                      {/* Google SSO Button */}
                      <div className="flex justify-center">
                        <div className="w-full flex justify-center [&>div]:w-full [&>div>div]:w-full">
                          <GoogleLogin
                            onSuccess={handleGoogleSuccess}
                            onError={() => setError('Google sign-up failed')}
                            theme="filled_blue"
                            shape="rectangular"
                            text="signup_with"
                            width="100%"
                          />
                        </div>
                      </div>

                      {/* Sign In Link */}
                      <div className="mt-5 text-center text-xs text-slate-400">
                        Already have an account?{' '}
                        <Link
                          to="/login"
                          className="font-bold text-purple-400 hover:text-purple-300 transition-colors inline-flex items-center gap-0.5 ml-1"
                        >
                          Sign In
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </>
                  )}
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

export default Register;
