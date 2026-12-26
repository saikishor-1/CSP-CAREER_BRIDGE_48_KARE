import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Settings, User, Lock, ShieldCheck, Sliders, CheckCircle2,
  AlertTriangle, Save, RefreshCw, Key, BellRing, Clock
} from 'lucide-react';

export default function AdminSettings() {
  const [loading, setLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  // Admin Profile Form
  const [profile, setProfile] = useState({
    name: '',
    email: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  // System Preferences Form
  const [preferences, setPreferences] = useState({
    defaultExamDuration: 30,
    passingScoreThreshold: 60,
    maxWarningsAllowed: 2,
    strictProctoring: true,
    requireOtpRecovery: true,
    systemName: 'CareerBridge Assessment Platform'
  });

  const loadSettings = async () => {
    setLoading(true);
    setMessage({ text: '', type: '' });
    try {
      const token = localStorage.getItem('adminToken');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await fetch(`${apiBase}/api/admin/settings`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) {
        throw new Error('Failed to load settings');
      }

      const data = await res.json();
      if (data.admin) {
        setProfile((prev) => ({
          ...prev,
          name: data.admin.name || '',
          email: data.admin.email || '',
          currentPassword: '',
          newPassword: '',
          confirmPassword: ''
        }));
      }
      if (data.preferences) {
        setPreferences(data.preferences);
      }
    } catch (err) {
      console.error('Error loading settings:', err);
      setMessage({ text: 'Failed to load system settings from server', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setMessage({ text: '', type: '' });

    if (profile.newPassword && profile.newPassword !== profile.confirmPassword) {
      setMessage({ text: 'New password and confirmation do not match', type: 'error' });
      return;
    }

    if (profile.newPassword && profile.newPassword.length < 6) {
      setMessage({ text: 'New password must be at least 6 characters', type: 'error' });
      return;
    }

    setProfileSaving(true);
    try {
      const token = localStorage.getItem('adminToken');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await fetch(`${apiBase}/api/admin/settings/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: profile.name,
          currentPassword: profile.currentPassword || undefined,
          newPassword: profile.newPassword || undefined
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to update profile');
      }

      // Update localStorage cached adminUser
      const stored = JSON.parse(localStorage.getItem('adminUser') || '{}');
      stored.name = profile.name;
      localStorage.setItem('adminUser', JSON.stringify(stored));

      setProfile((prev) => ({
        ...prev,
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
      }));

      setMessage({ text: 'Profile updated successfully!', type: 'success' });
    } catch (err) {
      setMessage({ text: err.message, type: 'error' });
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePreferencesSubmit = async (e) => {
    e.preventDefault();
    setMessage({ text: '', type: '' });
    setPrefsSaving(true);

    try {
      const token = localStorage.getItem('adminToken');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await fetch(`${apiBase}/api/admin/settings/preferences`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(preferences)
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save system preferences');
      }

      if (data.preferences) {
        setPreferences(data.preferences);
      }

      setMessage({ text: 'System preferences saved and persisted to database!', type: 'success' });
    } catch (err) {
      setMessage({ text: err.message, type: 'error' });
    } finally {
      setPrefsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-400">
        <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
        <p className="text-sm font-medium">Loading settings from database...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2.5">
            <Settings className="w-7 h-7 text-indigo-400" />
            System Settings
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Manage administrator credentials, assessment duration, and proctoring parameters
          </p>
        </div>
        <button
          onClick={loadSettings}
          className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-slate-300 transition"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Alert Banner */}
      {message.text && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className={`p-4 rounded-xl border flex items-center gap-3 text-sm font-medium ${
            message.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400" />
          )}
          <span>{message.text}</span>
        </motion.div>
      )}

      {/* Form Sections */}
      <div className="space-y-6">
        {/* Section 1: Administrator Profile */}
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6 shadow-xl">
          <div className="flex items-center gap-3 pb-5 border-b border-white/5">
            <div className="p-2.5 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Administrator Profile</h2>
              <p className="text-xs text-slate-400">Account details and authentication credentials</p>
            </div>
          </div>

          <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Admin Name
                </label>
                <input
                  type="text"
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500/60 transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Admin Email
                </label>
                <input
                  type="email"
                  value={profile.email}
                  disabled
                  className="w-full bg-slate-800/30 border border-white/5 rounded-xl px-4 py-2.5 text-sm text-slate-400 cursor-not-allowed"
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Primary administrator identifier (managed via authentication)
                </span>
              </div>
            </div>

            {/* Change Password Block */}
            <div className="pt-4 border-t border-white/5 mt-4">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-indigo-400" />
                Change Password (Optional)
              </h3>
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <input
                    type="password"
                    value={profile.currentPassword}
                    onChange={(e) => setProfile({ ...profile, currentPassword: e.target.value })}
                    placeholder="Current Password"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/60 transition"
                  />
                </div>
                <div>
                  <input
                    type="password"
                    value={profile.newPassword}
                    onChange={(e) => setProfile({ ...profile, newPassword: e.target.value })}
                    placeholder="New Password (min 6 chars)"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/60 transition"
                  />
                </div>
                <div>
                  <input
                    type="password"
                    value={profile.confirmPassword}
                    onChange={(e) => setProfile({ ...profile, confirmPassword: e.target.value })}
                    placeholder="Confirm New Password"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/60 transition"
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 flex justify-end">
              <button
                type="submit"
                disabled={profileSaving}
                className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition shadow-lg shadow-indigo-600/20"
              >
                <Save className="w-4 h-4" />
                {profileSaving ? 'Saving Profile...' : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </div>

        {/* Section 2: Examination & Proctoring Preferences */}
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6 shadow-xl">
          <div className="flex items-center gap-3 pb-5 border-b border-white/5">
            <div className="p-2.5 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Examination & Proctoring Preferences</h2>
              <p className="text-xs text-slate-400">
                Configure exam parameters, pass thresholds, and automated violation rules
              </p>
            </div>
          </div>

          <form onSubmit={handlePreferencesSubmit} className="mt-5 space-y-5">
            <div className="grid md:grid-cols-2 gap-5">
              {/* Default Exam Duration */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                  <span>Default Exam Duration</span>
                  <span className="text-indigo-400 font-semibold">{preferences.defaultExamDuration} Minutes</span>
                </label>
                <input
                  type="number"
                  min="10"
                  max="180"
                  step="5"
                  value={preferences.defaultExamDuration}
                  onChange={(e) =>
                    setPreferences({ ...preferences, defaultExamDuration: parseInt(e.target.value) || 30 })
                  }
                  className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500/60 transition"
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Time allocated for newly scheduled examination sessions
                </span>
              </div>

              {/* Passing Score Threshold */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                  <span>Passing Score Threshold</span>
                  <span className="text-emerald-400 font-semibold">{preferences.passingScoreThreshold}%</span>
                </label>
                <input
                  type="range"
                  min="30"
                  max="90"
                  step="5"
                  value={preferences.passingScoreThreshold}
                  onChange={(e) =>
                    setPreferences({ ...preferences, passingScoreThreshold: parseInt(e.target.value) || 60 })
                  }
                  className="w-full accent-indigo-500 cursor-pointer h-2 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                  <span>30%</span>
                  <span>50%</span>
                  <span>60% (Default)</span>
                  <span>80%</span>
                  <span>90%</span>
                </div>
              </div>

              {/* Max Warnings Allowed */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Max Security Warnings Before Termination
                </label>
                <select
                  value={preferences.maxWarningsAllowed}
                  onChange={(e) =>
                    setPreferences({ ...preferences, maxWarningsAllowed: parseInt(e.target.value) || 2 })
                  }
                  className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500/60 transition cursor-pointer"
                >
                  <option value={1} className="bg-slate-900">1 Warning (Strict Termination)</option>
                  <option value={2} className="bg-slate-900">2 Warnings (Standard Policy)</option>
                  <option value={3} className="bg-slate-900">3 Warnings (Lenient Policy)</option>
                </select>
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Candidate session will be automatically terminated upon reaching this limit
                </span>
              </div>

              {/* System Display Title */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Platform System Title
                </label>
                <input
                  type="text"
                  value={preferences.systemName}
                  onChange={(e) => setPreferences({ ...preferences, systemName: e.target.value })}
                  className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500/60 transition"
                  required
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Displayed on candidate exam interface and reports
                </span>
              </div>
            </div>

            {/* Toggle Switches */}
            <div className="pt-4 border-t border-white/5 space-y-3">
              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-800/30 border border-white/5 cursor-pointer hover:bg-slate-800/50 transition">
                <div>
                  <div className="text-xs font-bold text-white">Strict AI Proctoring & Tab Switch Detection</div>
                  <div className="text-[11px] text-slate-400">
                    Immediately flag tab blurs, multiple faces, and unauthorized devices during exams
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.strictProctoring}
                  onChange={(e) => setPreferences({ ...preferences, strictProctoring: e.target.checked })}
                  className="w-4 h-4 accent-indigo-500 cursor-pointer rounded"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-800/30 border border-white/5 cursor-pointer hover:bg-slate-800/50 transition">
                <div>
                  <div className="text-xs font-bold text-white">Mandatory OTP Verification for Account Recovery</div>
                  <div className="text-[11px] text-slate-400">
                    Require candidates to verify email ownership before activating legacy accounts
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.requireOtpRecovery}
                  onChange={(e) => setPreferences({ ...preferences, requireOtpRecovery: e.target.checked })}
                  className="w-4 h-4 accent-indigo-500 cursor-pointer rounded"
                />
              </label>
            </div>

            <div className="pt-3 flex justify-end">
              <button
                type="submit"
                disabled={prefsSaving}
                className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition shadow-lg shadow-emerald-600/20"
              >
                <Save className="w-4 h-4" />
                {prefsSaving ? 'Persisting...' : 'Save System Preferences'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
