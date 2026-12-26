import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { 
  BookOpen, Target, CheckCircle2, Circle, Lock, Unlock, PlayCircle,
  ArrowLeft, Award, BrainCircuit, Sparkles, Loader2, AlertCircle, CheckSquare, Square
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

const STATUS_BADGE = {
  completed: {
    label: 'Completed',
    classes: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400',
    Icon: CheckCircle2
  },
  in_progress: {
    label: 'In Progress',
    classes: 'bg-amber-500/15 border-amber-500/30 text-amber-400',
    Icon: PlayCircle
  },
  available: {
    label: 'Available',
    classes: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400',
    Icon: Unlock
  },
  locked: {
    label: 'Locked',
    classes: 'bg-slate-800/80 border-slate-700 text-slate-400',
    Icon: Lock
  }
};

export default function LearningPlan() {
  const navigate = useNavigate();
  const { moduleId: routeModuleId } = useParams();
  const [searchParams] = useSearchParams();
  const directModuleId = routeModuleId || searchParams.get('module') || null;

  const [targetRole, setTargetRole] = useState(() => {
    const currentUser = localStorage.getItem('currentUser') || 'default';
    return localStorage.getItem(`learningPlanRole_${currentUser}`) || '';
  });
  const [availableRoles, setAvailableRoles] = useState([]);
  const [planData, setPlanData] = useState(null);
  const [progress, setProgress] = useState({});
  const [loading, setLoading] = useState(true);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [actionBusyKey, setActionBusyKey] = useState(null);
  const [error, setError] = useState('');
  const [directAccessWarning, setDirectAccessWarning] = useState('');

  const currentUser = localStorage.getItem('currentUser') || 'default';

  const getActiveExamId = () => {
    const storedData = localStorage.getItem(`examResult_${currentUser}`);
    if (storedData) {
      try {
        const parsed = JSON.parse(storedData);
        return parsed?.id || null;
      } catch (e) {
        return null;
      }
    }
    return null;
  };

  useEffect(() => {
    const loadPlan = async () => {
      setLoading(true);
      setError('');
      setDirectAccessWarning('');
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          navigate('/login');
          return;
        }
        const examId = getActiveExamId();
        const params = {};
        if (examId) params.examId = examId;

        const res = await axios.get(`${API_BASE}/api/learning-plan`, {
          headers: { Authorization: `Bearer ${token}` },
          params
        });

        const data = res.data;
        setPlanData(data);
        if (data.availableRoles) setAvailableRoles(data.availableRoles);
        if (data.targetRole) {
          setTargetRole(data.targetRole);
          localStorage.setItem(`learningPlanRole_${currentUser}`, data.targetRole);
        }
        if (data.progress) {
          setProgress(data.progress);
          localStorage.setItem(`learningProgress_${currentUser}_${data.targetRole}`, JSON.stringify(data.progress));
        }

        // Validate direct URL access if /learning-plan/:moduleId or ?module=... was visited
        if (directModuleId && data.hasAssessmentData) {
          try {
            await axios.get(`${API_BASE}/api/learning-plan/module/${encodeURIComponent(directModuleId)}`, {
              headers: { Authorization: `Bearer ${token}` },
              params: { role: data.targetRole }
            });
          } catch (modErr) {
            if (modErr.response?.status === 403) {
              setDirectAccessWarning(
                modErr.response.data?.message || 'Access denied: Complete the previous module to unlock this module.'
              );
            } else if (modErr.response?.status === 404) {
              setDirectAccessWarning('The requested module does not exist in your current role roadmap.');
            }
          }
        }
      } catch (err) {
        console.error('Failed to load learning plan:', err);
        if (err.response?.status === 401) {
          navigate('/login');
          return;
        }
        setError(err.response?.data?.message || 'Unable to load your personalized improvement plan.');
      } finally {
        setLoading(false);
      }
    };

    loadPlan();
  }, [navigate, directModuleId]);

  const applyServerUpdate = (updatedPayload, fallbackRole) => {
    const activeRole = updatedPayload.targetRole || fallbackRole || targetRole;
    setPlanData(prev => ({
      ...prev,
      weakSkills: updatedPayload.weakSkills || prev?.weakSkills || [],
      progress: updatedPayload.progress || prev?.progress || {},
      moduleStates: updatedPayload.moduleStates || prev?.moduleStates || {}
    }));
    if (updatedPayload.progress) {
      setProgress(updatedPayload.progress);
      localStorage.setItem(`learningProgress_${currentUser}_${activeRole}`, JSON.stringify(updatedPayload.progress));
    }
  };

  const handleRoleChange = async (newRole) => {
    if (!newRole || newRole === targetRole) return;
    setSwitchingRole(true);
    setError('');
    setDirectAccessWarning('');
    try {
      const token = localStorage.getItem('token');
      const examId = getActiveExamId();
      const res = await axios.post(
        `${API_BASE}/api/learning-plan/select-role`,
        { targetRole: newRole, examId },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      const data = res.data;
      setPlanData(data);
      if (data.availableRoles) setAvailableRoles(data.availableRoles);
      setTargetRole(data.targetRole || newRole);
      localStorage.setItem(`learningPlanRole_${currentUser}`, data.targetRole || newRole);
      setProgress(data.progress || {});
      localStorage.setItem(
        `learningProgress_${currentUser}_${data.targetRole || newRole}`,
        JSON.stringify(data.progress || {})
      );
      if (routeModuleId) {
        navigate('/learning-plan', { replace: true });
      }
    } catch (err) {
      console.error('Failed to switch target role:', err);
      setError(err.response?.data?.message || 'Failed to update roadmap for selected role.');
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleStartModule = async (skillName, mod) => {
    if (mod.isLocked || actionBusyKey) return;
    const key = mod.moduleKey || `${skillName}_${mod.id}`;
    setActionBusyKey(key);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE}/api/learning-plan/module/start`,
        { targetRole, moduleKey: key, skillName, moduleId: mod.id },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      applyServerUpdate(res.data, targetRole);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to start this module.');
    } finally {
      setActionBusyKey(null);
    }
  };

  const handleToggleTopic = async (skillName, mod, topicIndex) => {
    if (mod.isLocked || mod.status !== 'in_progress' || actionBusyKey) return;
    const key = mod.moduleKey || `${skillName}_${mod.id}`;
    const currentVal = !!mod.completedTopics?.[String(topicIndex)];
    setActionBusyKey(`${key}_topic_${topicIndex}`);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE}/api/learning-plan/module/topic`,
        { targetRole, moduleKey: key, topicIndex, completed: !currentVal },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      applyServerUpdate(res.data, targetRole);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to update topic progress.');
    } finally {
      setActionBusyKey(null);
    }
  };

  const handleCompleteModule = async (skillName, mod, completeFlag = true) => {
    if (mod.isLocked || actionBusyKey) return;
    const key = mod.moduleKey || `${skillName}_${mod.id}`;
    setActionBusyKey(key);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE}/api/learning-plan/progress`,
        { targetRole, moduleKey: key, completed: completeFlag },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      applyServerUpdate(res.data, targetRole);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to complete module.');
    } finally {
      setActionBusyKey(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen p-8 flex flex-col items-center justify-center text-center">
        <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mb-4" />
        <h2 className="text-xl font-bold text-white mb-1">Generating Your Personalized Plan</h2>
        <p className="text-slate-400 text-sm">Analyzing assessment proficiency and role requirements...</p>
      </div>
    );
  }

  if (!planData || !planData.hasAssessmentData) {
    return (
      <div className="min-h-screen p-8 flex flex-col items-center justify-center text-center">
        <div className="w-16 h-16 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center mb-4">
          <BookOpen className="w-8 h-8 text-indigo-400" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">No Assessment Data Found</h2>
        <p className="text-slate-400 mb-6 max-w-md">Complete an assessment test to generate your personalized dynamic improvement plan.</p>
        <button onClick={() => navigate('/dashboard')} className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-white font-bold transition-all shadow-lg shadow-indigo-600/30">
          Go to Dashboard
        </button>
      </div>
    );
  }

  const weakSkills = planData.weakSkills || [];
  const advancedSkills = planData.advancedSkills || [];
  const readinessPercent = planData.readinessPercent ?? 0;
  const readinessLevel = planData.readinessLevel || 'Needs Work';
  const roleOptions = availableRoles.length > 0
    ? availableRoles.map(r => r.role)
    : [targetRole || 'Software Engineer'];

  // Module completion progress metrics (isolated per selected target role)
  let totalModules = 0;
  let completedModules = 0;
  weakSkills.forEach(s => {
    (s.roadmap || []).forEach(mod => {
      totalModules++;
      if (mod.status === 'completed' || progress[`${s.name}_${mod.id}`]) completedModules++;
    });
  });
  const learningProgress = totalModules === 0 ? 100 : Math.round((completedModules / totalModules) * 100);

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col items-center">
      <div className="w-full max-w-5xl flex flex-col gap-6 relative">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6 gap-4">
          <div className="flex items-center gap-4 text-white">
            <button onClick={() => navigate('/result')} className="p-2.5 hover:bg-white/10 rounded-xl transition-colors border border-white/5">
              <ArrowLeft className="w-5 h-5 text-slate-300" />
            </button>
            <div>
              <h1 className="text-2xl font-black text-white">Your Personalized Improvement Plan</h1>
              <div className="text-xs text-slate-400 mt-1">
                Sequential learning roadmap personalized for your target role (<strong className="text-slate-200">{targetRole}</strong>) and assessment gaps.
              </div>
            </div>
          </div>
          
          <div className="flex flex-col items-end gap-1 w-full md:w-auto">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
              {switchingRole && <Loader2 className="w-3 h-3 animate-spin text-indigo-400" />}
              Target Job Role
            </span>
            <select 
              value={targetRole} 
              disabled={switchingRole}
              onChange={(e) => handleRoleChange(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-white text-sm font-bold rounded-xl focus:ring-indigo-500 focus:border-indigo-500 block p-2.5 w-full md:w-60 disabled:opacity-60"
            >
              {roleOptions.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        </div>

        {directAccessWarning && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-xs text-amber-200 flex items-center gap-3">
            <Lock className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <strong className="block text-amber-300 text-sm">Direct Module Access Restricted</strong>
              <span>{directAccessWarning}</span>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 text-xs text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Readiness & Progress Overview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 flex items-center justify-between col-span-1 md:col-span-2">
            <div>
              <h3 className="text-lg font-bold text-slate-200 mb-2">Overall Job Readiness</h3>
              <p className="text-sm text-slate-400 max-w-md">
                Based on your assessment and target role as a <strong className="text-indigo-400">{targetRole}</strong>, your current proficiency matches <strong className="text-white">{readinessPercent}%</strong> of the benchmark requirements.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <span className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                  readinessLevel === 'Highly Ready' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' :
                  readinessLevel === 'Moderately Ready' ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' :
                  'bg-red-500/10 border-red-500/30 text-red-400'
                }`}>
                  {readinessLevel}
                </span>
              </div>
            </div>
            <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="40" stroke="rgba(255,255,255,0.05)" strokeWidth="8" fill="none" />
                <circle cx="50" cy="50" r="40" stroke="#6366f1" strokeWidth="8" fill="none" strokeDasharray="251.2" strokeDashoffset={251.2 * (1 - (readinessPercent / 100))} strokeLinecap="round" />
              </svg>
              <div className="absolute flex flex-col items-center justify-center">
                <span className="text-2xl font-black text-white">{readinessPercent}%</span>
                <span className="text-[10px] text-slate-400 font-medium">Readiness</span>
              </div>
            </div>
          </motion.div>

          {/* Learning Progress Summary */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 flex flex-col justify-center">
            <h3 className="text-lg font-bold text-slate-200 mb-4">Learning Progress</h3>
            <div className="flex justify-between text-sm text-slate-400 mb-2">
              <span>Modules Completed</span>
              <span className="font-bold text-white">{completedModules} / {totalModules}</span>
            </div>
            <div className="w-full h-3 bg-white/5 rounded-full overflow-hidden mb-4">
              <motion.div 
                initial={{ width: 0 }} 
                animate={{ width: `${learningProgress}%` }} 
                className="h-full bg-gradient-to-r from-emerald-400 to-emerald-500 rounded-full"
              />
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-slate-500">Overall Completed</span>
              <span className="font-bold text-emerald-400">{learningProgress}%</span>
            </div>
          </motion.div>
        </div>

        {/* Priority Focus & Advanced Skills */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 }} className="md:col-span-1 flex flex-col gap-6">
            
            {/* Priority Focus */}
            <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-6">
              <h3 className="text-base font-bold text-white flex items-center gap-2 mb-4">
                <Target className="w-5 h-5 text-red-400" /> Focus On First
              </h3>
              {weakSkills.length === 0 ? (
                <div className="text-sm text-slate-400">All required skills for {targetRole} meet benchmark proficiency!</div>
              ) : (
                <div className="space-y-3">
                  {weakSkills.map((skill, i) => (
                    <div key={skill.name + i} className="flex flex-col gap-1.5 p-3.5 bg-slate-800/50 border border-white/5 rounded-xl">
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-bold text-white text-sm">{skill.name}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold shrink-0 ${
                          skill.score < 60 ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                        }`}>
                          {skill.level} ({skill.isAssessed ? `${skill.score}%` : '0%'})
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {skill.statusText} (Target: {skill.requiredScore}%)
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Advanced Mastered Skills */}
            {advancedSkills.length > 0 && (
              <div className="bg-slate-900/50 backdrop-blur-xl border border-emerald-500/10 rounded-[2rem] p-6">
                <h3 className="text-base font-bold text-emerald-400 flex items-center gap-2 mb-2">
                  <Award className="w-5 h-5" /> Proficient & Mastered Skills
                </h3>
                <p className="text-xs text-slate-400 mb-4">Meets {targetRole} requirements → No learning plan required for these skills.</p>
                <div className="flex flex-wrap gap-2">
                  {advancedSkills.map((skill, i) => (
                    <span key={skill.name + i} className="px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-bold rounded-lg flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" /> {skill.name} ({skill.score}%)
                    </span>
                  ))}
                </div>
              </div>
            )}
            
            {/* Reassessment CTA */}
            <div className="bg-gradient-to-br from-indigo-900/40 to-cyan-900/40 backdrop-blur-xl border border-indigo-500/20 rounded-[2rem] p-6 text-center">
              <BrainCircuit className="w-10 h-10 text-cyan-400 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white mb-1">Ready to Reassess?</h3>
              <p className="text-xs text-slate-400 mb-5">After finishing your learning modules, retake the assessment to update your progress.</p>
              <button onClick={() => navigate('/upload')} className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-500/25 transition-all">
                Retake Skill Assessment
              </button>
            </div>
          </motion.div>

          {/* Personalized Learning Modules (Sequential Unlocking) */}
          <div className="md:col-span-2 flex flex-col gap-6 relative">
            {switchingRole ? (
              <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-12 text-center flex-1 flex flex-col items-center justify-center min-h-[320px]">
                <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mb-4" />
                <h3 className="text-lg font-bold text-white mb-1">Tailoring Roadmap for {targetRole}</h3>
                <p className="text-xs text-slate-400 max-w-sm">Matching your assessment results with {targetRole} competency benchmarks...</p>
              </div>
            ) : weakSkills.length === 0 ? (
              <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-10 text-center flex-1 flex flex-col items-center justify-center">
                <Sparkles className="w-16 h-16 text-emerald-400 mb-4" />
                <h2 className="text-2xl font-bold text-white mb-2">Role Mastery Achieved!</h2>
                <p className="text-slate-400 max-w-md">You meet all competency requirements for the {targetRole} role. No learning plan is required!</p>
              </div>
            ) : (
              weakSkills.map((skill, index) => {
                const skillRoadmap = skill.roadmap || [];
                let sTotal = 0;
                let sComp = 0;
                skillRoadmap.forEach(m => {
                  sTotal++;
                  if (m.status === 'completed' || progress[`${skill.name}_${m.id}`]) sComp++;
                });
                const sPerc = sTotal === 0 ? 0 : Math.round((sComp / sTotal) * 100);

                return (
                  <motion.div 
                    key={`${targetRole}_${skill.name}`}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 + (index * 0.08) }}
                    className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] overflow-hidden"
                  >
                    {/* Skill Header */}
                    <div className="p-6 md:p-8 border-b border-white/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-800/30">
                      <div>
                        <div className="flex items-center gap-3 mb-1 flex-wrap">
                          <h2 className="text-xl font-bold text-white">{skill.name}</h2>
                          <span className={`text-xs px-2.5 py-0.5 font-bold rounded-md uppercase tracking-wider border ${
                            skill.score < 60 
                              ? 'bg-red-500/10 border-red-500/30 text-red-400' 
                              : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          }`}>
                            {skill.level} ({skill.isAssessed ? `${skill.score}%` : '0%'})
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 flex items-center gap-2 flex-wrap">
                          Status: <strong className={skill.score < 60 ? 'text-red-400' : 'text-amber-400'}>{skill.statusText}</strong>
                          <span className="text-slate-500">• Target: {skill.requiredScore}%</span>
                          <span className="text-slate-500">• Sequential Unlock</span>
                        </div>
                      </div>
                      
                      {/* Skill Module Progress */}
                      <div className="flex items-center gap-4 w-full md:w-48">
                        <div className="flex-1">
                          <div className="flex justify-between text-xs text-slate-400 mb-1">
                            <span>Module Progress</span>
                            <span className="font-bold text-indigo-400">{sPerc}%</span>
                          </div>
                          <div className="w-full h-2 bg-black/40 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-500 rounded-full transition-all duration-500" style={{ width: `${sPerc}%` }} />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Learning Modules */}
                    <div className="p-6 md:p-8 flex flex-col gap-4">
                      {skillRoadmap.map((mod, modIdx) => {
                        const statusKey = mod.status || (progress[`${skill.name}_${mod.id}`] ? 'completed' : 'available');
                        const badgeInfo = STATUS_BADGE[statusKey] || STATUS_BADGE.locked;
                        const StatusIcon = badgeInfo.Icon;
                        const isLocked = statusKey === 'locked';
                        const isCompleted = statusKey === 'completed';
                        const isInProgress = statusKey === 'in_progress';
                        const isAvailable = statusKey === 'available';
                        const topics = Array.isArray(mod.topics) ? mod.topics : [];
                        const completedTopicsMap = mod.completedTopics || {};
                        const completedTopicCount = mod.completedTopicCount ?? topics.filter((_, tIdx) => !!completedTopicsMap[String(tIdx)]).length;
                        const allTopicsDone = topics.length === 0 || completedTopicCount >= topics.length;
                        const modKey = mod.moduleKey || `${skill.name}_${mod.id}`;
                        const isHighlighted = directModuleId && mod.id === directModuleId && !isLocked;

                        return (
                          <div
                            key={mod.id}
                            className={`flex gap-4 p-5 rounded-xl border transition-all ${
                              isLocked
                                ? 'bg-slate-900/60 border-slate-800/80 opacity-65'
                                : isCompleted
                                ? 'bg-emerald-900/10 border-emerald-500/20'
                                : isInProgress
                                ? 'bg-amber-950/20 border-amber-500/30'
                                : isHighlighted
                                ? 'bg-indigo-900/20 border-indigo-400/50 ring-1 ring-indigo-500/30'
                                : 'bg-slate-800/50 border-white/10 hover:border-indigo-500/30'
                            }`}
                          >
                            {/* Left Status Icon */}
                            <div className="shrink-0 mt-1">
                              {isLocked ? (
                                <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center" title={mod.lockReason || 'Locked'}>
                                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                                </div>
                              ) : isCompleted ? (
                                <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                              ) : isInProgress ? (
                                <PlayCircle className="w-6 h-6 text-amber-400" />
                              ) : (
                                <Circle className="w-6 h-6 text-cyan-400" />
                              )}
                            </div>

                            {/* Content */}
                            <div className="flex-1">
                              <div className="flex flex-wrap justify-between items-start mb-1.5 gap-2">
                                <h4 className={`text-base font-bold ${isCompleted ? 'text-emerald-100 line-through opacity-75' : isLocked ? 'text-slate-400' : 'text-white'}`}>
                                  Module {modIdx + 1}: {mod.title}
                                </h4>
                                <div className="flex items-center gap-2 shrink-0">
                                  {/* Sequential Status Badge */}
                                  <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${badgeInfo.classes}`}>
                                    <StatusIcon className="w-3 h-3" />
                                    {badgeInfo.label}
                                  </span>
                                  {/* Difficulty Badge */}
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                    mod.difficulty === 'Beginner' ? 'bg-blue-500/10 border-blue-500/20 text-blue-400' :
                                    mod.difficulty === 'Intermediate' ? 'bg-amber-500/10 border-amber-500/20 text-amber-400' :
                                    'bg-red-500/10 border-red-500/20 text-red-400'
                                  }`}>
                                    {mod.difficulty}
                                  </span>
                                </div>
                              </div>

                              <p className={`text-xs mb-3 ${isLocked || isCompleted ? 'text-slate-500' : 'text-slate-400'}`}>
                                {mod.description}
                              </p>

                              {/* Locked Explanation */}
                              {isLocked && (
                                <div className="mb-3 px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center gap-2 text-xs text-slate-400">
                                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                  <span>{mod.lockReason || 'Complete the previous module to unlock this module.'}</span>
                                </div>
                              )}

                              {/* Topics List: Interactive Checklist when In Progress, Static Tags otherwise */}
                              <div className="flex flex-wrap gap-2 mb-3">
                                {topics.map((topic, tIdx) => {
                                  const isTopicDone = isCompleted || !!completedTopicsMap[String(tIdx)];
                                  if (isInProgress) {
                                    return (
                                      <button
                                        key={tIdx}
                                        type="button"
                                        disabled={!!actionBusyKey}
                                        onClick={() => handleToggleTopic(skill.name, mod, tIdx)}
                                        className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg border transition-colors ${
                                          isTopicDone
                                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                            : 'bg-black/40 border-white/10 hover:border-amber-400/50 text-slate-200'
                                        }`}
                                      >
                                        {isTopicDone ? (
                                          <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                        ) : (
                                          <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        )}
                                        <span>{topic}</span>
                                      </button>
                                    );
                                  }
                                  return (
                                    <span key={tIdx} className={`text-[11px] px-2 py-0.5 rounded bg-black/30 border border-white/5 ${isLocked || isCompleted ? 'text-slate-500' : 'text-slate-300'}`}>
                                      {topic}
                                    </span>
                                  );
                                })}
                              </div>

                              {/* Module Action Controls */}
                              {isAvailable && (
                                <button
                                  type="button"
                                  disabled={actionBusyKey === modKey}
                                  onClick={() => handleStartModule(skill.name, mod)}
                                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-sm shadow-indigo-600/30"
                                >
                                  {actionBusyKey === modKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlayCircle className="w-3.5 h-3.5" />}
                                  Start Module
                                </button>
                              )}

                              {isInProgress && (
                                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
                                  <span className="text-[11px] text-amber-300/90 font-medium">
                                    Checklist: {completedTopicCount} / {topics.length} topics completed
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!allTopicsDone || actionBusyKey === modKey}
                                    onClick={() => handleCompleteModule(skill.name, mod, true)}
                                    title={allTopicsDone ? 'Complete this module and unlock the next module' : 'Check off all topics above to complete this module'}
                                    className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                                      allTopicsDone
                                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm shadow-emerald-600/30'
                                        : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                                    }`}
                                  >
                                    {actionBusyKey === modKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                    Mark Module Completed
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
