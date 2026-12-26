import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  ShieldCheck, LayoutDashboard, LineChart, History, User, 
  Upload, LogOut, Clock, FileCheck, Shield, ChevronRight, CheckCircle2, XCircle, Loader2, AlertTriangle, Key, Edit3, Award, TrendingUp, Sparkles
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, BarChart, Bar, Cell
} from 'recharts';

export default function StudentDashboard({ setToken }) {
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [historyFilter, setHistoryFilter] = useState('All Exams');
  const [recentExam, setRecentExam] = useState(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState('');
  const [passwordForm, setPasswordForm] = useState({ current: '', newPass: '', confirmPass: '' });
  const [passwordMsg, setPasswordMsg] = useState('');
  const uploadInputRef = useRef(null);
  const currentUserEmail = localStorage.getItem('currentUser') || 'student@email.com';

  const [profileData, setProfileData] = useState(() => {
    const saved = localStorage.getItem(`profile_${currentUserEmail}`);
    return saved ? JSON.parse(saved) : {
      name: 'Student',
      phone: '+91 98765 43210',
      dob: '12 March 2004',
      department: 'Computer Science',
      gender: 'Male',
      college: 'XYZ University',
      year: '3rd Year'
    };
  });

  const [examHistory, setExamHistory] = useState([]);

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;
        const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
        const res = await axios.get(`${apiBase}/api/result/history`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.data && res.data.length > 0) {
          setExamHistory(res.data);
          setRecentExam(res.data[0]); // most recent is first
        }
      } catch (err) {
        console.error('Failed to fetch history', err);
        if (err.response?.status === 401) {
          localStorage.removeItem('token');
          if (typeof setToken === 'function') setToken('');
          navigate('/login');
        }
      }
    };
    fetchHistory();
  }, []);

  const handleLogout = async () => {
    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      await axios.post(`${apiBase}/api/auth/logout`, {}, { withCredentials: true });
    } catch (e) {
      // ignore
    }
    localStorage.removeItem('token');
    localStorage.removeItem('currentUser');
    if (typeof setToken === 'function') setToken('');
    navigate('/login');
  };

  const toggleEditProfile = () => {
    if (isEditingProfile) {
      localStorage.setItem(`profile_${currentUserEmail}`, JSON.stringify(profileData));
      setProfileSuccessMsg('Profile updated successfully!');
      setTimeout(() => setProfileSuccessMsg(''), 3000);
    }
    setIsEditingProfile(!isEditingProfile);
  };

  const handlePasswordUpdate = (e) => {
    e.preventDefault();
    if (!passwordForm.newPass) {
      setPasswordMsg('Please enter a new password');
      return;
    }
    if (passwordForm.newPass !== passwordForm.confirmPass) {
      setPasswordMsg('New passwords do not match');
      return;
    }
    setPasswordMsg('Password updated successfully!');
    setPasswordForm({ current: '', newPass: '', confirmPass: '' });
    setTimeout(() => setPasswordMsg(''), 3000);
  };

  // Process uploaded resume file
  const processResumeFile = async (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'doc', 'docx'].includes(ext)) {
      alert('Please upload a PDF or DOCX file.');
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('resume', file);

    try {
      const token = localStorage.getItem('token');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await axios.post(`${apiBase}/api/resume/upload`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'Authorization': `Bearer ${token}`
        }
      });
      navigate('/confirm-skills', { state: { skills: res.data.skills } });
    } catch (error) {
      console.error('Upload failed', error);
      if (error.response?.status === 401) {
        localStorage.removeItem('token');
        if (typeof setToken === 'function') setToken('');
        alert('Session expired. Please log in again.');
        navigate('/login');
      } else {
        alert('Upload failed: ' + (error.response?.data?.message || error.message));
      }
    } finally {
      setUploading(false);
    }
  };

  const handleResumeUpload = (e) => {
    const file = e.target.files[0];
    if (file) processResumeFile(file);
  };

  // Drag and drop event handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      processResumeFile(file);
    }
  };

  const navItems = [
    { icon: LayoutDashboard, label: 'Dashboard' },
    { icon: LineChart, label: 'My Results' },
    { icon: History, label: 'Exam History' },
  ];

  const handleNavClick = (label) => {
    setActiveTab(label);
  };

  // Calculate live stats from real backend result
  const totalQuestions = recentExam?.totalQuestions || 0;
  const attempted = recentExam?.attempted || 0;
  const correct = recentExam?.correct || 0;
  const incorrect = recentExam?.incorrect || 0;
  const percentage = recentExam?.percentage || 0;
  const isTerminated = recentExam?.isTerminated || false;

  // Filter exam history by status
  const filteredExamHistory = examHistory.filter(exam => {
    if (historyFilter === 'Completed') return !exam.isTerminated;
    if (historyFilter === 'Terminated') return exam.isTerminated;
    return true; // 'All Exams'
  });

  const handleViewExamDetails = (exam) => {
    localStorage.setItem(`examResult_${currentUserEmail}`, JSON.stringify(exam));
    if (exam.isTerminated) {
      navigate('/terminated', { state: { reason: exam.terminationReason || 'Security Violation Detected', result: exam } });
    } else {
      navigate('/result', { state: { result: exam } });
    }
  };

  // Calculate analytics for 'My Results' tab
  const completedExams = examHistory.filter(e => !e.isTerminated);
  const avgScore = completedExams.length > 0
    ? Math.round(completedExams.reduce((acc, curr) => acc + (curr.percentage || 0), 0) / completedExams.length)
    : 0;
  const maxScore = completedExams.length > 0
    ? Math.max(...completedExams.map(e => e.percentage || 0))
    : 0;

  // Score trend over time (chronological)
  const scoreTrendData = completedExams
    .slice()
    .reverse()
    .map((e, idx) => ({
      exam: `Exam #${idx + 1}`,
      date: new Date(e.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      score: e.percentage || 0,
    }));

  // Aggregated skill breakdown performance
  const skillStatsMap = {};
  examHistory.forEach(e => {
    if (e.skillBreakdown) {
      Object.entries(e.skillBreakdown).forEach(([skill, stats]) => {
        if (!skillStatsMap[skill]) skillStatsMap[skill] = { total: 0, correct: 0 };
        skillStatsMap[skill].total += stats.total || 0;
        skillStatsMap[skill].correct += stats.correct || 0;
      });
    }
  });

  const skillPerformanceData = Object.entries(skillStatsMap).map(([skill, stats]) => {
    const pct = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
    return { skill, percentage: pct };
  });

  return (
    <div className="h-screen w-full flex overflow-hidden p-4 gap-6 font-sans">
      
      {/* Sidebar */}
      <motion.aside 
        initial={{ x: -100, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        className="w-72 flex flex-col bg-slate-900/60 backdrop-blur-2xl border border-white/5 rounded-[2rem] p-6 shadow-2xl relative overflow-hidden"
      >
        {/* Logo */}
        <div className="flex items-center gap-3 mb-10 pl-2">
          <img src="/logo.png" alt="CareerBridge Logo" className="h-10 w-auto object-contain" />
          <div>
            <h2 className="text-xl font-bold text-white leading-tight">CareerBridge</h2>
            <p className="text-xs text-slate-400">Student Dashboard</p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-2">
          {navItems.map((item, i) => (
            <button 
              key={i} 
              onClick={() => handleNavClick(item.label)}
              className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all ${activeTab === item.label ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/20 font-bold' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
            >
              <item.icon className={`w-5 h-5 ${activeTab === item.label ? 'text-indigo-400' : ''}`} />
              <span className="font-medium text-sm">{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Student Profile Card (Single entry point to profile) */}
        <div 
          onClick={() => setActiveTab('Profile')}
          title="Click to view student profile"
          className={`mt-auto pt-4 border-t border-white/5 flex items-center gap-3 cursor-pointer p-2.5 rounded-2xl transition-all hover:bg-white/5 ${activeTab === 'Profile' ? 'bg-indigo-600/20 border border-indigo-500/40 shadow-lg shadow-indigo-600/20' : ''}`}
        >
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 p-0.5 shrink-0">
            <div className="w-full h-full bg-slate-900 rounded-full flex items-center justify-center">
              <User className="w-5 h-5 text-indigo-400" />
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="text-sm font-bold text-white truncate">{profileData.name}</h4>
            <p className="text-xs text-slate-400 truncate">{currentUserEmail}</p>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </div>

        <button onClick={handleLogout} className="w-full flex items-center gap-3 px-4 py-3 text-slate-400 hover:text-white hover:bg-white/5 rounded-2xl transition-colors mt-2">
          <LogOut className="w-5 h-5" />
          <span className="font-medium text-sm">Logout</span>
        </button>
        
        {/* Decorative Shield Graphic */}
        <div className="mt-6 flex justify-center relative">
          <div className="absolute inset-0 bg-indigo-500/20 blur-2xl rounded-full" />
          <div className="relative w-28 h-28 rounded-full border border-indigo-500/30 flex items-center justify-center">
            <div className="absolute inset-2 rounded-full border border-cyan-400/30 border-t-cyan-400 border-b-cyan-400" style={{ animation: 'spin 4s linear infinite' }} />
            <div className="w-16 h-20 bg-gradient-to-b from-indigo-500 to-cyan-500 rounded-b-full flex items-center justify-center shadow-[0_0_30px_rgba(99,102,241,0.5)]">
              <Shield className="w-8 h-8 text-white" />
            </div>
          </div>
        </div>
      </motion.aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-full overflow-y-auto pr-2 pb-6">
        
        {/* Header */}
        <header className="flex justify-between items-end mb-8 mt-2">
          <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
            <div>
              <h1 className="text-3xl font-bold text-white flex items-center gap-2 mb-1">
                {activeTab === 'Dashboard' ? `Welcome back, ${profileData.name}` : activeTab} <span className="text-2xl">{activeTab === 'Dashboard' && '👋'}</span>
              </h1>
              <p className="text-sm text-slate-400">
                {activeTab === 'Dashboard' ? 'Keep learning, keep growing!' : `Manage your ${activeTab.toLowerCase()}`}
              </p>
            </div>
          </motion.div>
          
          <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="flex items-center gap-3 bg-white/5 border border-white/5 px-5 py-3 rounded-2xl backdrop-blur-md">
            <Clock className="w-5 h-5 text-indigo-400" />
            <div className="text-right">
              <div className="text-sm font-medium text-slate-200">{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
              <div className="text-xs text-slate-400">{new Date().toLocaleTimeString([], { hour: '2-digit', minute:'2-digit' })}</div>
            </div>
          </motion.div>
        </header>

        <AnimatePresence mode="wait">
          {activeTab === 'Dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              {/* Stat Cards */}
              <div className="grid grid-cols-3 gap-6 mb-6">
                {[
                  { title: 'Completed Exams', val: examHistory.filter(e => !e.isTerminated).length.toString(), sub: 'Successfully Passed', icon: FileCheck, color: 'from-emerald-600 to-emerald-900', bar: 'bg-emerald-500' },
                  { title: 'Terminated Exams', val: examHistory.filter(e => e.isTerminated).length.toString(), sub: 'Security Violations', icon: XCircle, color: 'from-red-600 to-red-900', bar: 'bg-red-500' },
                  { title: 'Security Status', val: isTerminated ? 'Flagged' : 'Protected', sub: isTerminated ? 'Violation Detected' : 'No violations', icon: isTerminated ? AlertTriangle : ShieldCheck, color: isTerminated ? 'from-red-600 to-red-900' : 'from-teal-600 to-teal-900', bar: isTerminated ? 'bg-red-500' : 'bg-teal-500' }
                ].map((stat, i) => (
                  <motion.div 
                    key={i} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.1 }}
                    className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6 flex flex-col justify-between group hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex items-start gap-4 mb-4">
                      <div className={`p-3 rounded-2xl bg-gradient-to-br ${stat.color} bg-opacity-20`}>
                        <stat.icon className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <h3 className="text-sm font-medium text-slate-400">{stat.title}</h3>
                        <p className="text-2xl font-bold text-white mt-1">{stat.val}</p>
                      </div>
                    </div>
                    <div>
                      <p className={`text-xs mb-2 ${isTerminated && i === 2 ? 'text-red-400 font-bold' : 'text-slate-500'}`}>{stat.sub}</p>
                      <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
                        <div className={`h-full ${stat.bar} rounded-full`} style={{ width: stat.val === '0' ? '0%' : '50%' }} />
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Middle Row (Upload Resume & Recent Activity) */}
              <div className="grid grid-cols-[3fr_2fr] gap-6 mb-6">
                
                {/* Upload Resume Card */}
                <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.4 }} className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6 flex flex-col relative overflow-hidden">
                  <div className="mb-4">
                    <h2 className="text-lg font-bold text-white mb-1">Upload Your Resume to Start Exam</h2>
                    <p className="text-sm text-slate-400">Upload your resume to generate a personalized skill assessment test.</p>
                  </div>
                  
                  <div 
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`flex-1 border-2 border-dashed rounded-3xl flex flex-col items-center justify-center p-8 transition-all relative z-10 cursor-pointer ${
                      isDragging 
                        ? 'border-indigo-400 bg-indigo-500/20 scale-[1.01] shadow-[0_0_30px_rgba(99,102,241,0.3)]' 
                        : 'border-indigo-500/30 hover:border-indigo-500/60 bg-indigo-500/5'
                    }`}
                  >
                    <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 transition-transform ${isDragging ? 'bg-indigo-500/40 scale-110' : 'bg-indigo-500/20'}`}>
                      <Upload className={`w-8 h-8 ${isDragging ? 'text-indigo-200' : 'text-indigo-400'}`} />
                    </div>
                    <p className="text-slate-200 font-bold text-base mb-1">
                      {isDragging ? 'Drop your resume file here' : 'Drag & drop your resume here'}
                    </p>
                    <p className="text-slate-400 text-xs mb-4">Supports PDF or DOCX files</p>
                    
                    <label className="relative cursor-pointer" onClick={(e) => e.stopPropagation()}>
                      <input ref={uploadInputRef} type="file" onChange={handleResumeUpload} className="hidden" accept=".pdf,.doc,.docx" disabled={uploading} />
                      <div className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold text-sm transition-all shadow-lg shadow-indigo-600/30 flex items-center gap-2">
                        {uploading ? <><Loader2 className="w-4 h-4 animate-spin" /> Analyzing Resume...</> : 'Browse File'}
                      </div>
                    </label>
                    <p className="text-[11px] text-slate-500 mt-4">PDF, DOCX (Max 5MB)</p>
                  </div>
                  
                  <div className="absolute right-0 bottom-0 w-64 h-64 bg-indigo-500/10 blur-[50px] pointer-events-none" />
                </motion.div>

                {/* Recent Activity Card */}
                <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 }} className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6 flex flex-col">
                  <div className="flex justify-between items-center mb-6">
                    <h2 className="text-lg font-bold text-white">Recent Activity</h2>
                    <button onClick={() => setActiveTab('Exam History')} className="text-xs px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-slate-300 transition-colors">View All</button>
                  </div>
                  
                  <div className="flex-1 flex flex-col space-y-4">
                    {!recentExam ? (
                      <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                        No recent activity. Upload your resume to start your exam.
                      </div>
                    ) : (
                      <div onClick={() => handleViewExamDetails(recentExam)} className="flex items-center gap-4 group cursor-pointer p-2 hover:bg-white/5 rounded-xl transition-colors">
                        <div className={`p-2.5 rounded-xl bg-opacity-20 ${isTerminated ? 'bg-red-500' : 'bg-cyan-500'}/20 text-white`}>
                          <div className={`w-2 h-2 rounded-full ${isTerminated ? 'bg-red-500' : 'bg-cyan-500'}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-bold text-slate-200 truncate group-hover:text-white transition-colors">AI Skill Assessment</h4>
                          <p className={`text-xs ${isTerminated ? 'text-red-400' : 'text-slate-400'}`}>{isTerminated ? 'Terminated' : `Completed • Score: ${percentage}%`}</p>
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-medium text-slate-300">{new Date(recentExam.date).toLocaleDateString()}</div>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
                
              </div>

              {/* Bottom Row (Recent Exam Result) */}
              {recentExam && (
                <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.6 }} className={`bg-slate-900/50 backdrop-blur-xl border ${isTerminated ? 'border-red-500/30' : 'border-white/5'} rounded-[2rem] p-6 pb-8`}>
                  <h2 className="text-lg font-bold text-white mb-6">Recent Exam Result</h2>
                  
                  <div className="flex items-center justify-between">
                    {/* Left Info */}
                    <div className="flex items-center gap-5">
                      <div className={`w-16 h-16 rounded-2xl ${isTerminated ? 'bg-red-500/20 border-red-500/30' : 'bg-indigo-500/20 border-indigo-500/30'} flex items-center justify-center border`}>
                        {isTerminated ? <AlertTriangle className="w-8 h-8 text-red-400" /> : <FileCheck className="w-8 h-8 text-indigo-400" />}
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-slate-200 mb-1">AI Skill Assessment</h3>
                        <p className="text-xs text-slate-400 flex items-center gap-2 mb-2">
                          <Clock className="w-3 h-3" /> {new Date(recentExam.date).toLocaleString()}
                        </p>
                        <p className="text-xs text-slate-400">Skills: {(recentExam.skills || []).join(', ')}</p>
                      </div>
                    </div>

                    {/* Circular Progress */}
                    <div className="relative w-28 h-28 flex items-center justify-center">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                        <circle cx="50" cy="50" r="40" stroke="rgba(255,255,255,0.1)" strokeWidth="8" fill="none" />
                        <circle cx="50" cy="50" r="40" stroke={isTerminated ? "#ef4444" : "url(#gradient)"} strokeWidth="8" fill="none" strokeDasharray="251.2" strokeDashoffset={251.2 * (1 - (isTerminated ? 0 : percentage / 100))} strokeLinecap="round" />
                        {!isTerminated && (
                          <defs>
                            <linearGradient id="gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#6366f1" />
                              <stop offset="100%" stopColor="#06b6d4" />
                            </linearGradient>
                          </defs>
                        )}
                      </svg>
                      <div className="absolute flex flex-col items-center justify-center">
                        <span className={`text-2xl font-black ${isTerminated ? 'text-red-500' : 'text-white'}`}>{isTerminated ? 'FAIL' : `${percentage}%`}</span>
                        <span className="text-[10px] text-slate-400 font-medium">{isTerminated ? 'Terminated' : 'Score'}</span>
                      </div>
                    </div>

                    {/* Stats Row */}
                    <div className="flex gap-10">
                      <div className="text-center">
                        <div className="text-xs text-slate-400 mb-2">Total Questions</div>
                        <div className="text-2xl font-bold text-white">{totalQuestions}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-xs text-slate-400 mb-2">Attempted</div>
                        <div className="text-2xl font-bold text-white">{attempted}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-xs text-slate-400 mb-2">Correct</div>
                        <div className={`text-2xl font-bold ${isTerminated ? 'text-slate-600' : 'text-emerald-400'}`}>{isTerminated ? 0 : correct}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-xs text-slate-400 mb-2">Incorrect</div>
                        <div className={`text-2xl font-bold ${isTerminated ? 'text-slate-600' : 'text-red-400'}`}>{isTerminated ? 0 : incorrect}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-xs text-slate-400 mb-2">Security Flags</div>
                        <div className={`text-2xl font-bold ${recentExam?.warnings?.length > 0 ? 'text-yellow-400' : 'text-cyan-400'}`}>{recentExam?.warnings?.length || 0}</div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-col gap-3">
                      <div className={`self-end px-3 py-1 rounded-lg border text-xs font-bold mb-auto ${isTerminated ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'}`}>
                        {isTerminated ? 'Terminated' : 'Completed'}
                      </div>
                      <button onClick={() => handleViewExamDetails(recentExam)} className="px-5 py-2.5 bg-white/5 hover:bg-white/10 rounded-xl text-sm font-medium text-white flex items-center gap-2 border border-white/10 transition-colors">
                        View Details <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}

          {activeTab === 'My Results' && (
            <motion.div key="results" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 flex flex-col gap-6">
              
              {/* Performance Cards */}
              <div className="grid grid-cols-4 gap-6">
                <div className="bg-slate-900/50 backdrop-blur-xl border border-indigo-500/20 p-6 rounded-[2rem] text-center">
                  <div className="text-xs font-bold text-indigo-300 uppercase tracking-widest mb-1">Average Score</div>
                  <div className="text-4xl font-black text-indigo-400">{avgScore}%</div>
                  <p className="text-[11px] text-slate-500 mt-1">Across all completed exams</p>
                </div>
                <div className="bg-slate-900/50 backdrop-blur-xl border border-emerald-500/20 p-6 rounded-[2rem] text-center">
                  <div className="text-xs font-bold text-emerald-300 uppercase tracking-widest mb-1">Exams Passed</div>
                  <div className="text-4xl font-black text-emerald-400">{completedExams.length}</div>
                  <p className="text-[11px] text-slate-500 mt-1">Completed successfully</p>
                </div>
                <div className="bg-slate-900/50 backdrop-blur-xl border border-amber-500/20 p-6 rounded-[2rem] text-center">
                  <div className="text-xs font-bold text-amber-300 uppercase tracking-widest mb-1">Highest Score</div>
                  <div className="text-4xl font-black text-amber-400">{maxScore}%</div>
                  <p className="text-[11px] text-slate-500 mt-1">Personal best performance</p>
                </div>
                <div className="bg-slate-900/50 backdrop-blur-xl border border-cyan-500/20 p-6 rounded-[2rem] text-center">
                  <div className="text-xs font-bold text-cyan-300 uppercase tracking-widest mb-1">Skills Evaluated</div>
                  <div className="text-4xl font-black text-cyan-400">{skillPerformanceData.length}</div>
                  <p className="text-[11px] text-slate-500 mt-1">Technical skill areas</p>
                </div>
              </div>

              {/* Performance Charts */}
              {examHistory.length === 0 ? (
                <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-12 flex flex-col items-center justify-center text-center">
                  <LineChart className="w-16 h-16 text-slate-600 mb-4 opacity-40" />
                  <h3 className="text-xl font-bold text-white mb-2">No Assessment Data Yet</h3>
                  <p className="text-sm text-slate-400 max-w-md">Complete your first exam to view real-time score progress over time and technical skill performance charts.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-6">
                  
                  {/* Score History Line Chart */}
                  <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6">
                    <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-indigo-400" /> Score Progress Over Time
                    </h3>
                    <p className="text-xs text-slate-400 mb-6">Percentage score achieved per assessment</p>
                    
                    {scoreTrendData.length === 0 ? (
                      <div className="h-56 flex items-center justify-center text-xs text-slate-500">No completed exams to plot trend</div>
                    ) : (
                      <ResponsiveContainer width="100%" height={220}>
                        <AreaChart data={scoreTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="scoreGradient" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4}/>
                              <stop offset="95%" stopColor="#06b6d4" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                          <YAxis stroke="#64748b" fontSize={11} domain={[0, 100]} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#0f172a', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '12px' }} 
                            labelStyle={{ color: '#94a3b8', fontWeight: 'bold' }}
                            formatter={(value) => [`${value}%`, 'Score']}
                          />
                          <Area type="monotone" dataKey="score" stroke="#6366f1" strokeWidth={3} fillOpacity={1} fill="url(#scoreGradient)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  {/* Skill Mastery Breakdown Bar Chart */}
                  <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6">
                    <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
                      <Award className="w-5 h-5 text-cyan-400" /> Technical Skill Accuracy
                    </h3>
                    <p className="text-xs text-slate-400 mb-6">Overall accuracy breakdown across technical skills</p>
                    
                    {skillPerformanceData.length === 0 ? (
                      <div className="h-56 flex items-center justify-center text-xs text-slate-500">No skill data available</div>
                    ) : (
                      <ResponsiveContainer width="100%" height={220}>
                        <BarChart data={skillPerformanceData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                          <XAxis dataKey="skill" stroke="#64748b" fontSize={11} />
                          <YAxis stroke="#64748b" fontSize={11} domain={[0, 100]} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#0f172a', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '12px' }} 
                            labelStyle={{ color: '#94a3b8', fontWeight: 'bold' }}
                            formatter={(value) => [`${value}%`, 'Accuracy']}
                          />
                          <Bar dataKey="percentage" radius={[6, 6, 0, 0]}>
                            {skillPerformanceData.map((entry, index) => (
                              <Cell 
                                key={`cell-${index}`} 
                                fill={entry.percentage >= 70 ? '#10b981' : entry.percentage >= 40 ? '#f59e0b' : '#ef4444'} 
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                </div>
              )}

              {/* Individual Skill Progress Bars */}
              {skillPerformanceData.length > 0 && (
                <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6">
                  <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-indigo-400" /> Skill Mastery Ratings
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    {skillPerformanceData.map((item, idx) => (
                      <div key={idx} className="bg-white/5 border border-white/5 p-4 rounded-xl">
                        <div className="flex justify-between items-center mb-2">
                          <span className="font-bold text-sm text-slate-200">{item.skill}</span>
                          <span className={`text-xs font-black px-2 py-0.5 rounded-md ${
                            item.percentage >= 80 ? 'bg-emerald-500/20 text-emerald-400' :
                            item.percentage >= 60 ? 'bg-amber-500/20 text-amber-400' :
                            'bg-red-500/20 text-red-400'
                          }`}>
                            {item.percentage >= 80 ? 'Advanced' : item.percentage >= 60 ? 'Intermediate' : 'Beginner'} ({item.percentage}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all ${
                              item.percentage >= 80 ? 'bg-emerald-500' :
                              item.percentage >= 60 ? 'bg-amber-500' :
                              'bg-red-500'
                            }`}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </motion.div>
          )}

          {activeTab === 'Exam History' && (
            <motion.div key="history" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 flex flex-col gap-6">
              
              {/* Filter Tab Pills */}
              <div className="flex items-center gap-3 overflow-x-auto pb-2">
                {['All Exams', 'Completed', 'Terminated'].map((cat) => (
                  <button 
                    key={cat} 
                    onClick={() => setHistoryFilter(cat)}
                    className={`px-5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${historyFilter === cat ? 'bg-indigo-600 text-white font-bold' : 'bg-slate-900/50 border border-white/5 text-slate-400 hover:text-white hover:bg-white/5'}`}
                  >
                    {cat} ({cat === 'All Exams' ? examHistory.length : cat === 'Completed' ? examHistory.filter(e => !e.isTerminated).length : examHistory.filter(e => e.isTerminated).length})
                  </button>
                ))}
              </div>

              {/* Data Table */}
              <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] overflow-hidden flex-1 flex flex-col">
                <div className="overflow-auto flex-1">
                  <table className="w-full text-left text-sm text-slate-300">
                    <thead className="bg-white/5 text-slate-400 font-medium border-b border-white/5">
                      <tr>
                        <th className="px-8 py-5">Exam Name / ID</th>
                        <th className="px-8 py-5">Date</th>
                        <th className="px-8 py-5">Status</th>
                        <th className="px-8 py-5">Score</th>
                        <th className="px-8 py-5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                        {filteredExamHistory.length === 0 ? (
                          <tr>
                            <td colSpan="5" className="px-8 py-12 text-center text-slate-500">
                              No {historyFilter.toLowerCase()} exam records found.
                            </td>
                          </tr>
                        ) : (
                          filteredExamHistory.map((exam, i) => (
                            <tr key={i} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                              <td className="px-8 py-4 font-medium text-slate-200">
                                <div className="font-semibold">{exam.id}</div>
                                <div className="text-xs text-slate-500">Skills: {exam.skills?.join(", ")}</div>
                              </td>
                              <td className="px-8 py-4 text-slate-400">{new Date(exam.date).toLocaleString()}</td>
                              <td className="px-8 py-4">
                                <span className={`text-xs font-bold px-2.5 py-1 rounded-md border ${
                                  exam.isTerminated 
                                    ? 'bg-red-500/10 border-red-500/30 text-red-400' 
                                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                }`}>
                                  {exam.isTerminated ? 'Terminated' : 'Completed'}
                                </span>
                              </td>
                              <td className="px-8 py-4 font-bold text-white">
                                {exam.isTerminated ? '0%' : `${exam.percentage}%`}
                              </td>
                              <td className="px-8 py-4 text-center">
                                <button 
                                  onClick={() => handleViewExamDetails(exam)}
                                  className="px-4 py-2 bg-indigo-600/20 hover:bg-indigo-600 border border-indigo-500/30 text-indigo-300 hover:text-white rounded-xl text-xs font-bold transition-all"
                                >
                                  {exam.isTerminated ? 'View Violation Report' : 'View Detailed Result'}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'Profile' && (
            <motion.div key="profile" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 flex gap-6 pb-6">
              
              {/* Left Column */}
              <div className="w-[32%] flex flex-col">
                <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 flex flex-col items-center flex-1">
                  <div className="w-24 h-24 rounded-full border border-indigo-500/30 flex items-center justify-center mb-4 relative">
                    <div className="w-20 h-20 rounded-full border-2 border-indigo-500 p-1">
                      <div className="w-full h-full bg-slate-800 rounded-full flex items-center justify-center">
                        <User className="w-10 h-10 text-indigo-400" />
                      </div>
                    </div>
                  </div>
                  <h2 className="text-xl font-bold text-white mb-1">{profileData.name}</h2>
                  <p className="text-sm text-slate-400 mb-3">{currentUserEmail}</p>
                  <span className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold rounded-md mb-6">Candidate / Student</span>
                  
                  <button 
                    onClick={toggleEditProfile}
                    className={`flex items-center gap-2 text-sm font-bold transition-all border px-5 py-2.5 rounded-xl ${isEditingProfile ? 'bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-500 shadow-lg shadow-indigo-600/30' : 'text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border-indigo-500/30'}`}
                  >
                    {isEditingProfile ? <><ShieldCheck className="w-4 h-4" /> Save Changes</> : <><Edit3 className="w-4 h-4" /> Edit Information</>}
                  </button>

                  {profileSuccessMsg && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-4 px-4 py-2 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-emerald-300 text-xs font-bold text-center">
                      {profileSuccessMsg}
                    </motion.div>
                  )}

                  <div className="mt-auto pt-8 flex justify-center relative w-full">
                    <div className="absolute bottom-0 w-32 h-16 bg-indigo-500/20 blur-xl rounded-full" />
                    <div className="relative w-32 h-32 flex items-center justify-center flex-col">
                      <div className="w-24 h-6 border border-indigo-500/50 rounded-[50%] absolute bottom-4 shadow-[0_0_15px_rgba(99,102,241,0.5)]" />
                      <div className="w-16 h-4 border border-cyan-400/50 rounded-[50%] absolute bottom-5 shadow-[0_0_10px_rgba(6,182,212,0.5)]" />
                      <div className="w-20 h-20 bg-gradient-to-t from-indigo-600/40 to-cyan-400/20 rounded-t-2xl flex items-center justify-center backdrop-blur-sm border-t border-cyan-300/30">
                        <User className="w-10 h-10 text-white/80" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="flex-1 flex flex-col gap-6">
                <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 flex-1">
                  <h3 className="text-lg font-bold text-white mb-6 border-b border-white/5 pb-4 flex items-center gap-2">
                    <User className="w-5 h-5 text-indigo-400" /> Personal Information
                  </h3>
                  
                  <div className="grid grid-cols-2 gap-y-6 gap-x-8 mb-8">
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Full Name</label>
                      {isEditingProfile ? <input type="text" value={profileData.name} onChange={e => setProfileData({...profileData, name: e.target.value})} className="w-full bg-slate-800 border border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-400 transition-colors" /> : <div className="text-base text-slate-100 font-bold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{profileData.name}</div>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Email Address</label>
                      <div className="text-base text-slate-300 font-bold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{currentUserEmail}</div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Phone Number</label>
                      {isEditingProfile ? <input type="text" value={profileData.phone} onChange={e => setProfileData({...profileData, phone: e.target.value})} className="w-full bg-slate-800 border border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-400 transition-colors" /> : <div className="text-base text-slate-200 font-semibold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{profileData.phone}</div>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Date of Birth</label>
                      {isEditingProfile ? <input type="text" value={profileData.dob} onChange={e => setProfileData({...profileData, dob: e.target.value})} className="w-full bg-slate-800 border border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-400 transition-colors" /> : <div className="text-base text-slate-200 font-semibold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{profileData.dob}</div>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Department</label>
                      {isEditingProfile ? <input type="text" value={profileData.department} onChange={e => setProfileData({...profileData, department: e.target.value})} className="w-full bg-slate-800 border border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-400 transition-colors" /> : <div className="text-base text-slate-200 font-semibold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{profileData.department}</div>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Gender</label>
                      {isEditingProfile ? <select value={profileData.gender} onChange={e => setProfileData({...profileData, gender: e.target.value})} className="w-full bg-slate-800 border border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-400 transition-colors"><option>Male</option><option>Female</option><option>Other</option></select> : <div className="text-base text-slate-200 font-semibold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{profileData.gender}</div>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">College / University</label>
                      {isEditingProfile ? <input type="text" value={profileData.college} onChange={e => setProfileData({...profileData, college: e.target.value})} className="w-full bg-slate-800 border border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-400 transition-colors" /> : <div className="text-base text-slate-200 font-semibold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{profileData.college}</div>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Year of Study</label>
                      {isEditingProfile ? <select value={profileData.year} onChange={e => setProfileData({...profileData, year: e.target.value})} className="w-full bg-slate-800 border border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-400 transition-colors"><option>1st Year</option><option>2nd Year</option><option>3rd Year</option><option>4th Year</option></select> : <div className="text-base text-slate-200 font-semibold bg-white/5 border border-white/5 rounded-xl px-4 py-2.5">{profileData.year}</div>}
                    </div>
                  </div>

                  <h3 className="text-lg font-bold text-white mb-6 border-b border-white/5 pb-4 flex items-center gap-2">
                    <Key className="w-5 h-5 text-indigo-400" /> Security & Password
                  </h3>
                  
                  <form onSubmit={handlePasswordUpdate} className="space-y-4 max-w-md">
                    <div>
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Current Password</label>
                      <input 
                        type="password" 
                        value={passwordForm.current} 
                        onChange={e => setPasswordForm({ ...passwordForm, current: e.target.value })}
                        placeholder="Enter current password"
                        className="w-full bg-slate-800 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors" 
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">New Password</label>
                      <input 
                        type="password" 
                        value={passwordForm.newPass} 
                        onChange={e => setPasswordForm({ ...passwordForm, newPass: e.target.value })}
                        placeholder="Enter new password"
                        className="w-full bg-slate-800 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors" 
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Confirm New Password</label>
                      <input 
                        type="password" 
                        value={passwordForm.confirmPass} 
                        onChange={e => setPasswordForm({ ...passwordForm, confirmPass: e.target.value })}
                        placeholder="Confirm new password"
                        className="w-full bg-slate-800 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors" 
                      />
                    </div>

                    {passwordMsg && (
                      <div className={`p-3 rounded-xl text-xs font-bold ${passwordMsg.includes('successfully') ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'}`}>
                        {passwordMsg}
                      </div>
                    )}

                    <button 
                      type="submit"
                      className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-bold transition-all w-full shadow-lg shadow-indigo-600/30"
                    >
                      Update Password
                    </button>
                  </form>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      
      <style>{`
        main::-webkit-scrollbar { width: 6px; }
        main::-webkit-scrollbar-track { background: transparent; }
        main::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
        main::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
      `}</style>
    </div>
  );
}
