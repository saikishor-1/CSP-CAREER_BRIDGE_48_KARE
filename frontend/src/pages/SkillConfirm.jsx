import { useState, useEffect } from "react";
import axios from "axios";
import { useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { Loader2, CheckCircle2, ChevronRight, BrainCircuit, X, Plus, AlertTriangle, ShieldCheck } from "lucide-react";

export default function SkillConfirm({ token }) {
  const location = useLocation();
  const navigate = useNavigate();
  
  const [skills, setSkills] = useState(
    (location.state?.skills || []).map(s => typeof s === "object" ? (s.name || String(s)) : String(s))
  );
  const [generating, setGenerating] = useState(false);
  const [newSkill, setNewSkill] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (skills.length === 0 && !location.state?.skills) {
      navigate("/dashboard");
    }
  }, [skills, navigate, location.state]);

  const handleStartExam = async () => {
    setGenerating(true);
    setError("");

    try {
      const targetRole = location.state?.targetRole || location.state?.role || null;
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await axios.post(`${apiBase}/api/exam/generate`, { skills, targetRole }, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      
      const generatedQuestions = res.data?.questions || [];
      const detectedSkills = res.data?.detectedSkills || skills;
      const evaluatedSkills = res.data?.evaluatedSkills || skills;
      const skillDistribution = res.data?.skillDistribution || {};

      if (generatedQuestions.length === 0) {
        setError("Unable to generate assessment questions for selected skills. Please add another skill and try again.");
        setGenerating(false);
        return;
      }

      const currentUser = localStorage.getItem('currentUser') || 'default';
      const sessionData = { 
        examReferenceId: res.data?.examReferenceId || null,
        questions: generatedQuestions, 
        skills: evaluatedSkills,
        detectedSkills,
        evaluatedSkills,
        skillDistribution
      };
      localStorage.setItem(`activeExamSession_${currentUser}`, JSON.stringify(sessionData));

      // Request fullscreen mode on starting exam
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(err => {
          console.warn("Fullscreen request warning:", err);
        });
      }

      navigate("/exam", { state: sessionData });
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || "Error generating assessment questions. Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const removeSkill = (index) => {
    setSkills(skills.filter((_, i) => i !== index));
  };

  const addSkill = () => {
    if (newSkill.trim() && !skills.includes(newSkill.trim())) {
      setSkills([...skills, newSkill.trim()]);
      setNewSkill("");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <motion.div 
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="max-w-2xl w-full bg-slate-900/40 backdrop-blur-2xl border border-white/10 rounded-3xl p-8 shadow-[0_0_60px_rgba(0,0,0,0.5)] relative overflow-hidden"
      >
        <div className="absolute top-0 right-0 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl" />

        <div className="relative z-10">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-3 bg-cyan-500/20 rounded-xl border border-cyan-500/30">
              <BrainCircuit className="w-8 h-8 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-3xl font-black text-white">AI Skill Verification</h2>
              <p className="text-slate-400">Verified core competencies extracted from your resume for exam generation.</p>
            </div>
          </div>

          {error && (
            <div className="mb-6 bg-red-500/20 border border-red-500/50 text-red-300 p-4 rounded-xl text-xs font-semibold text-center flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              {error}
            </div>
          )}

          <div className="mb-4">
            <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5 mb-2">
              <ShieldCheck className="w-4 h-4 text-cyan-400" /> Detected Skills
            </span>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {skills.map((skill, index) => (
                <motion.div
                  key={index}
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: index * 0.05 }}
                  className="bg-white/5 border border-white/10 rounded-xl p-3 flex items-center justify-between group hover:bg-white/10 transition-colors"
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="font-semibold text-slate-200 text-sm truncate">{skill}</span>
                  </div>
                  <button onClick={() => removeSkill(index)} className="text-slate-500 hover:text-red-400 transition-colors shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                </motion.div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 mb-8 bg-black/20 p-2 rounded-xl border border-white/5">
            <input 
              type="text" 
              value={newSkill} 
              onChange={(e) => setNewSkill(e.target.value)} 
              placeholder="Add missing skill..." 
              className="flex-1 bg-transparent border-none text-white text-sm px-3 py-2 focus:outline-none placeholder:text-slate-600"
              onKeyDown={(e) => e.key === "Enter" && addSkill()}
            />
            <button onClick={addSkill} className="p-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors">
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-between items-center border-t border-white/10 pt-8">
            <button 
              onClick={() => navigate("/dashboard")} 
              className="text-slate-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button 
              onClick={handleStartExam} 
              disabled={generating || skills.length === 0}
              className="px-8 py-3 bg-cyan-500 hover:bg-cyan-400 text-slate-900 rounded-xl font-bold transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              {generating ? <><Loader2 className="w-5 h-5 animate-spin" /> Generating Assessment...</> : <>Confirm Skills & Enter Fullscreen <ChevronRight className="w-5 h-5" /></>}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
