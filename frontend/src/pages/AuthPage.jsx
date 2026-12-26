import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, Mail, Lock, User, Loader2, KeyRound, ArrowLeft, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

export default function AuthPage({ setToken }) {
  const [isLogin, setIsLogin] = useState(true);
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [requiresRecovery, setRequiresRecovery] = useState(false);

  // Recovery & Activation States
  const [isRecovery, setIsRecovery] = useState(false);
  const [recoveryMethod, setRecoveryMethod] = useState('otp'); // 'otp' | 'token'
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoveryTokenInput, setRecoveryTokenInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devCodeHint, setDevCodeHint] = useState('');
  const [recoverySuccess, setRecoverySuccess] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  const navigate = useNavigate();
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setRequiresRecovery(false);
    
    try {
      const endpoint = isLogin ? '/api/auth/login' : '/api/auth/register';
      const res = await axios.post(`${apiBase}${endpoint}`, formData, {
        withCredentials: true
      });
      
      const { token } = res.data;
      localStorage.setItem('token', token);
      localStorage.setItem('currentUser', formData.email.toLowerCase().trim());
      setToken(token);
      navigate('/dashboard');
    } catch (err) {
      const resData = err.response?.data;
      setError(resData?.message || 'Authentication failed');
      if (resData?.requiresRecovery) {
        setRequiresRecovery(true);
        setRecoveryEmail(formData.email);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async (e) => {
    e?.preventDefault();
    setRecoveryLoading(true);
    setRecoveryError('');
    setRecoverySuccess('');
    
    try {
      const res = await axios.post(`${apiBase}/api/auth/request-recovery-otp`, {
        email: recoveryEmail
      });
      setOtpSent(true);
      if (res.data?.devCode) {
        setDevCodeHint(res.data.devCode);
        setOtp(res.data.devCode);
      }
      setRecoverySuccess(res.data?.message || 'Verification code sent!');
    } catch (err) {
      setRecoveryError(err.response?.data?.message || 'Failed to request verification code');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setRecoveryLoading(true);
    setRecoveryError('');
    setRecoverySuccess('');

    try {
      const res = await axios.post(`${apiBase}/api/auth/verify-recovery-otp`, {
        email: recoveryEmail,
        otp,
        newPassword
      }, { withCredentials: true });

      const { token } = res.data;
      localStorage.setItem('token', token);
      localStorage.setItem('currentUser', recoveryEmail.toLowerCase().trim());
      setToken(token);
      setRecoverySuccess('Account activated successfully! Redirecting...');
      setTimeout(() => navigate('/dashboard'), 1000);
    } catch (err) {
      setRecoveryError(err.response?.data?.message || 'Verification failed. Please check your code.');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleClaimWithAdminToken = async (e) => {
    e.preventDefault();
    setRecoveryLoading(true);
    setRecoveryError('');
    setRecoverySuccess('');

    try {
      const res = await axios.post(`${apiBase}/api/auth/claim-legacy`, {
        email: recoveryEmail,
        password: newPassword,
        recoveryToken: recoveryTokenInput
      }, { withCredentials: true });

      const { token } = res.data;
      localStorage.setItem('token', token);
      localStorage.setItem('currentUser', recoveryEmail.toLowerCase().trim());
      setToken(token);
      setRecoverySuccess('Account successfully activated via Admin Token! Redirecting...');
      setTimeout(() => navigate('/dashboard'), 1000);
    } catch (err) {
      setRecoveryError(err.response?.data?.message || 'Admin recovery token is invalid or expired');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const openRecoveryView = () => {
    setIsRecovery(true);
    setRecoveryEmail(formData.email || '');
    setRecoveryError('');
    setRecoverySuccess('');
    setOtpSent(false);
    setDevCodeHint('');
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid md:grid-cols-2 gap-8 items-center">
        
        {/* Left Side - 3D/Illustration */}
        <motion.div 
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8 }}
          className="hidden md:flex flex-col items-center text-center space-y-6"
        >
          <motion.div 
            animate={{ y: [0, -20, 0] }}
            transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
          >
            <Shield className="w-48 h-48 text-indigo-500 drop-shadow-[0_0_30px_rgba(99,102,241,0.5)]" />
          </motion.div>
          <h1 className="text-5xl font-black bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-cyan-400">
            Your Exam.<br/>Protected by AI.
          </h1>
          <p className="text-slate-400 text-lg">Next-generation monitoring for secure assessments.</p>
        </motion.div>

        {/* Right Side - Auth / Recovery Form */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="bg-white/5 backdrop-blur-xl border border-white/10 p-8 rounded-3xl shadow-[0_0_50px_rgba(0,0,0,0.3)] relative overflow-hidden group"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 to-cyan-500" />

          <AnimatePresence mode="wait">
            {!isRecovery ? (
              // ─── LOGIN / SIGNUP VIEW ───
              <motion.div
                key="auth"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <h2 className="text-3xl font-bold mb-6 text-center">{isLogin ? 'Welcome Back' : 'Create Account'}</h2>
                
                {error && (
                  <div className="bg-red-500/20 border border-red-500/50 text-red-200 p-4 rounded-xl mb-6 text-sm">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                      <div>
                        <p>{error}</p>
                        {requiresRecovery && (
                          <button
                            type="button"
                            onClick={openRecoveryView}
                            className="mt-3 w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 transition shadow-lg shadow-indigo-600/30"
                          >
                            <KeyRound className="w-4 h-4" />
                            Verify Email & Activate Account
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  {!isLogin && (
                    <div>
                      <label className="block text-slate-300 mb-2 text-sm font-medium">Full Name</label>
                      <div className="relative">
                        <User className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                        <input 
                          type="text" 
                          required
                          value={formData.name}
                          onChange={(e) => setFormData({...formData, name: e.target.value})}
                          className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-sm"
                          placeholder="John Doe"
                        />
                      </div>
                    </div>
                  )}
                  
                  <div>
                    <label className="block text-slate-300 mb-2 text-sm font-medium">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                      <input 
                        type="email" 
                        required
                        value={formData.email}
                        onChange={(e) => setFormData({...formData, email: e.target.value})}
                        className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-sm"
                        placeholder="name@example.com"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-slate-300 text-sm font-medium">Password</label>
                      {isLogin && (
                        <button
                          type="button"
                          onClick={openRecoveryView}
                          className="text-xs text-indigo-400 hover:text-indigo-300 transition"
                        >
                          Forgot / Activate?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                      <input 
                        type="password" 
                        required
                        value={formData.password}
                        onChange={(e) => setFormData({...formData, password: e.target.value})}
                        className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-sm"
                        placeholder="••••••••"
                      />
                    </div>
                  </div>

                  <button 
                    type="submit" 
                    disabled={loading}
                    className="w-full bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-bold py-3 px-4 rounded-lg flex justify-center items-center transition-all shadow-[0_0_20px_rgba(99,102,241,0.3)] hover:shadow-[0_0_30px_rgba(99,102,241,0.5)] mt-6 disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="animate-spin w-5 h-5" /> : (isLogin ? 'Sign In' : 'Create Account')}
                  </button>
                </form>

                <div className="mt-8 text-center text-slate-400 text-sm">
                  {isLogin ? "Don't have an account? " : "Already have an account? "}
                  <button 
                    onClick={() => { setIsLogin(!isLogin); setError(''); }} 
                    className="text-indigo-400 hover:text-indigo-300 font-bold hover:underline"
                  >
                    {isLogin ? 'Sign up' : 'Log in'}
                  </button>
                </div>
              </motion.div>
            ) : (
              // ─── RECOVERY / ACTIVATION VIEW ───
              <motion.div
                key="recovery"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <div className="flex items-center gap-3 mb-4">
                  <button
                    onClick={() => { setIsRecovery(false); setRecoveryError(''); setRecoverySuccess(''); }}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition"
                    title="Back to login"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                      <KeyRound className="w-5 h-5 text-indigo-400" />
                      Account Activation
                    </h2>
                    <p className="text-xs text-slate-400">Verify email ownership to set your password</p>
                  </div>
                </div>

                {/* Tabs: OTP vs Admin Token */}
                <div className="flex bg-slate-900/60 p-1 rounded-xl mb-4 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => { setRecoveryMethod('otp'); setRecoveryError(''); }}
                    className={`flex-1 py-2 rounded-lg transition ${recoveryMethod === 'otp' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                  >
                    Email Verification (OTP)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setRecoveryMethod('token'); setRecoveryError(''); }}
                    className={`flex-1 py-2 rounded-lg transition ${recoveryMethod === 'token' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                  >
                    Admin Recovery Token
                  </button>
                </div>

                {recoveryError && (
                  <div className="bg-red-500/20 border border-red-500/50 text-red-200 p-3 rounded-lg mb-4 text-xs text-center">
                    {recoveryError}
                  </div>
                )}
                {recoverySuccess && (
                  <div className="bg-emerald-500/20 border border-emerald-500/50 text-emerald-200 p-3 rounded-lg mb-4 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{recoverySuccess}</span>
                  </div>
                )}

                {recoveryMethod === 'otp' ? (
                  // OTP Flow
                  <form onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp} className="space-y-4">
                    <div>
                      <label className="block text-slate-300 mb-1 text-xs font-medium">Candidate Email</label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={recoveryEmail}
                          onChange={(e) => setRecoveryEmail(e.target.value)}
                          className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none text-xs"
                          placeholder="name@example.com"
                        />
                      </div>
                    </div>

                    {!otpSent ? (
                      <button
                        type="submit"
                        disabled={recoveryLoading}
                        className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 transition mt-2 disabled:opacity-50"
                      >
                        {recoveryLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        Send Verification Code
                      </button>
                    ) : (
                      <>
                        {devCodeHint && (
                          <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/30 rounded-lg text-xs text-indigo-300 text-center font-mono">
                            Verification Code: <span className="font-bold tracking-widest text-white">{devCodeHint}</span>
                          </div>
                        )}

                        <div>
                          <label className="block text-slate-300 mb-1 text-xs font-medium">6-Digit Code</label>
                          <input
                            type="text"
                            required
                            maxLength={6}
                            value={otp}
                            onChange={(e) => setOtp(e.target.value)}
                            className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 px-3 text-white text-center font-mono tracking-widest text-base focus:ring-2 focus:ring-indigo-500 outline-none"
                            placeholder="000000"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-300 mb-1 text-xs font-medium">Set New Password</label>
                          <div className="relative">
                            <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none text-xs"
                              placeholder="Minimum 6 characters"
                            />
                          </div>
                        </div>

                        <div className="flex gap-2 pt-2">
                          <button
                            type="button"
                            onClick={handleRequestOtp}
                            disabled={recoveryLoading}
                            className="w-1/3 py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 rounded-lg text-xs transition"
                          >
                            Resend Code
                          </button>
                          <button
                            type="submit"
                            disabled={recoveryLoading}
                            className="w-2/3 py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 transition disabled:opacity-50"
                          >
                            {recoveryLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Activate & Sign In'}
                          </button>
                        </div>
                      </>
                    )}
                  </form>
                ) : (
                  // Admin Token Flow
                  <form onSubmit={handleClaimWithAdminToken} className="space-y-4">
                    <div>
                      <label className="block text-slate-300 mb-1 text-xs font-medium">Candidate Email</label>
                      <input
                        type="email"
                        required
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 px-3 text-white focus:ring-2 focus:ring-indigo-500 outline-none text-xs"
                        placeholder="name@example.com"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 mb-1 text-xs font-medium">Admin Recovery Token</label>
                      <textarea
                        required
                        rows={3}
                        value={recoveryTokenInput}
                        onChange={(e) => setRecoveryTokenInput(e.target.value)}
                        className="w-full bg-slate-900/50 border border-slate-700 rounded-lg p-2.5 text-white font-mono text-[11px] focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                        placeholder="Paste the recovery token provided by your CareerBridge Administrator"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 mb-1 text-xs font-medium">Set New Password</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full bg-slate-900/50 border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none text-xs"
                          placeholder="Minimum 6 characters"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={recoveryLoading}
                      className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 transition disabled:opacity-50 mt-2"
                    >
                      {recoveryLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Claim Account with Admin Token'}
                    </button>
                  </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
