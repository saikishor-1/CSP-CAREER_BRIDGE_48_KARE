import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { 
  ArrowLeft, Download, CheckCircle2, XCircle, MinusCircle, 
  Target, FileCheck, Clock, ChevronRight, Activity, Award
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line
} from 'recharts';
import jsPDF from 'jspdf';

export default function ResultPage() {
  const navigate = useNavigate();
  const [showSolutions, setShowSolutions] = useState(false);

  // Load exam result from localStorage
  let result = null;
  const currentUser = localStorage.getItem('currentUser') || 'default';
  const storedData = localStorage.getItem(`examResult_${currentUser}`);
  if (storedData) {
    try {
      result = JSON.parse(storedData);
    } catch (e) {
      console.error(e);
    }
  }

  // Fallbacks
  const totalQuestions = result?.totalQuestions || 0;
  const attempted = result?.attempted || 0;
  const correct = result?.correct || 0;
  const incorrect = result?.incorrect || 0;
  const unattempted = result?.unanswered || 0;
  const percentage = result?.percentage || 0;
  const isTerminated = result?.isTerminated || false;
  const skillBreakdown = result?.skillBreakdown || {};
  const gradedQuestions = result?.gradedQuestions || [];
  
  // Format Date
  const dateObj = result?.date ? new Date(result.date) : new Date();
  const formattedDate = dateObj.toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });

  // Chart Data preparation
  const barData = Object.entries(skillBreakdown).map(([name, stats]) => ({
    name,
    score: isTerminated ? 0 : stats.percentage
  }));

  const pieData = [
    { name: 'Correct', value: isTerminated ? 0 : correct, color: '#10b981' },
    { name: 'Incorrect', value: isTerminated ? 0 : incorrect, color: '#ef4444' },
    { name: 'Unattempted', value: unattempted, color: '#f59e0b' }
  ];

  // For Score Over Time, we can show cumulative score if we use gradedQuestions
  const lineData = [{ question: 'Start', score: 0 }];
  let currentScore = 0;
  if (!isTerminated && gradedQuestions.length > 0) {
    gradedQuestions.forEach((q, i) => {
      if (q.isCorrect) currentScore++;
      lineData.push({ question: `Q${i + 1}`, score: Math.round((currentScore / totalQuestions) * 100) });
    });
  }

  const handleReturn = () => {
    navigate('/dashboard');
  };

  const handleDownloadReport = () => {
    if (!result) return;
    
    const doc = new jsPDF();
    const margin = 15;
    const lineHeight = 7;
    let cursorY = margin;
    const pageHeight = doc.internal.pageSize.height;
    
    const addText = (text, size = 12, isBold = false) => {
      doc.setFontSize(size);
      doc.setFont("helvetica", isBold ? "bold" : "normal");
      
      const splitText = doc.splitTextToSize(text, 180);
      splitText.forEach(line => {
        if (cursorY + lineHeight > pageHeight - margin) {
          doc.addPage();
          cursorY = margin;
        }
        doc.text(line, margin, cursorY);
        cursorY += lineHeight;
      });
    };
    
    addText(`AI Skill Assessment Report`, 20, true);
    cursorY += 5;
    addText(`Date: ${formattedDate}`, 12);
    addText(`Score: ${percentage}%`, 12, true);
    addText(`Status: ${isTerminated ? 'Terminated by Proctor' : 'Completed Successfully'}`, 12);
    cursorY += 5;
    
    addText(`Exam Overview`, 16, true);
    addText(`Total Questions: ${totalQuestions}`);
    addText(`Attempted: ${attempted} | Correct: ${correct} | Incorrect: ${incorrect} | Unattempted: ${unattempted}`);
    cursorY += 5;
    
    addText(`Skill Breakdown`, 16, true);
    Object.entries(skillBreakdown).forEach(([skill, stats]) => {
      addText(`- ${skill}: ${stats.percentage}% (${stats.correct}/${stats.total} correct)`);
    });
    cursorY += 5;
    
    addText(`Detailed Solutions`, 16, true);
    gradedQuestions.forEach((q, i) => {
      cursorY += 3;
      addText(`Q${i + 1}. ${q.question}`, 12, true);
      addText(`Your Answer: ${q.selectedAnswer || 'Not Attempted'}`);
      addText(`Correct Answer: ${q.correctAnswer}`);
      addText(`Status: ${q.isCorrect ? 'Correct' : 'Incorrect'}`);
    });
    
    doc.save(`Exam_Report_${formattedDate.replace(/[, :]/g, '_')}.pdf`);
  };

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col items-center">
      <div className="w-full max-w-5xl flex flex-col gap-6 relative">
        {/* Header */}
        <div className="flex justify-between items-center bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-4 pl-6">
          <div className="flex items-center gap-4 text-white">
            <button onClick={handleReturn} className="p-2 hover:bg-white/10 rounded-xl transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-xl font-bold">Exam Result</h1>
            <div className="text-sm text-slate-400 hidden md:block">
              Dashboard {'>'} My Results {'>'} <span className="text-indigo-400">Result Details</span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-2 text-sm text-slate-400 bg-black/20 px-4 py-2 rounded-xl">
              <Clock className="w-4 h-4" /> {formattedDate}
            </div>
            <button onClick={handleDownloadReport} className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-indigo-500/25">
              <Download className="w-4 h-4" /> Download Report
            </button>
          </div>
        </div>

        {/* Main Score Card */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className={`w-full bg-slate-900/50 backdrop-blur-xl border ${isTerminated ? 'border-red-500/30' : 'border-white/5'} rounded-[2rem] p-10 flex flex-wrap items-center justify-between gap-8`}>
          <div className="flex items-center gap-6">
            <div className={`w-20 h-20 rounded-2xl ${isTerminated ? 'bg-red-500/20 border-red-500/30' : 'bg-indigo-500/20 border-indigo-500/30'} flex items-center justify-center border`}>
              <FileCheck className={`w-10 h-10 ${isTerminated ? 'text-red-400' : 'text-indigo-400'}`} />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white mb-2">{result ? 'AI Skill Assessment' : 'Computer Networks Exam'}</h2>
              <div className="flex items-center gap-2 text-sm text-slate-400 mb-4">
                <Clock className="w-4 h-4" /> {formattedDate} &nbsp;|&nbsp; Duration: 60 Minutes
              </div>
              <span className={`px-4 py-1.5 rounded-lg border text-sm font-bold ${isTerminated ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'}`}>
                {isTerminated ? 'Terminated by Proctor' : 'Completed Successfully'}
              </span>
            </div>
          </div>
          <div className="relative w-40 h-40 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="40" stroke="rgba(255,255,255,0.05)" strokeWidth="10" fill="none" />
              <circle cx="50" cy="50" r="40" stroke={isTerminated ? "#ef4444" : "url(#gradient)"} strokeWidth="10" fill="none" strokeDasharray="251.2" strokeDashoffset={251.2 * (1 - (isTerminated ? 0 : percentage / 100))} strokeLinecap="round" />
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
              <span className={`text-4xl font-black ${isTerminated ? 'text-red-500' : 'text-white'}`}>{isTerminated ? 'FAIL' : `${percentage}%`}</span>
              <span className="text-xs text-slate-400 font-medium">{isTerminated ? 'Score' : 'Your Score'}</span>
            </div>
          </div>
          <div className="w-64">
            <h3 className={`text-xl font-bold mb-2 flex items-center gap-2 ${isTerminated ? 'text-red-400' : 'text-emerald-400'}`}>
              {isTerminated ? 'Security Violation' : 'Excellent Performance! 🎉'}
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              {isTerminated 
                ? 'Your exam was terminated due to a strict security policy violation. The incident has been logged.'
                : `You have scored better than ${percentage}% of the students. Keep up the great work!`
              }
            </p>
          </div>
        </motion.div>

        {/* Small Stats Row */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            { label: 'Total Questions', val: totalQuestions, icon: Target, color: 'text-indigo-400', bg: 'bg-indigo-500/20' },
            { label: 'Attempted', val: attempted, icon: FileCheck, color: 'text-blue-400', bg: 'bg-blue-500/20' },
            { label: 'Correct', val: isTerminated ? 0 : correct, icon: CheckCircle2, color: 'text-emerald-400', bg: 'bg-emerald-500/20' },
            { label: 'Incorrect', val: isTerminated ? 0 : incorrect, icon: XCircle, color: 'text-red-400', bg: 'bg-red-500/20' },
            { label: 'Unattempted', val: unattempted, icon: MinusCircle, color: 'text-yellow-400', bg: 'bg-yellow-500/20' },
          ].map((stat, i) => (
            <div key={i} className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[1.5rem] p-5 flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl ${stat.bg} flex items-center justify-center`}>
                <stat.icon className={`w-6 h-6 ${stat.color}`} />
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">{stat.label}</p>
                <p className="text-xl font-bold text-white">{stat.val}</p>
              </div>
            </div>
          ))}
        </motion.div>

        {/* Charts Row */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* Section Wise Performance (Bar Chart) */}
          <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 md:col-span-1 h-80">
            <h3 className="text-lg font-bold text-white mb-4">Skill Performance</h3>
            {barData.length === 0 ? (
              <div className="text-slate-500 text-sm h-full flex items-center justify-center">No skill data available.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} layout="vertical" margin={{ top: 0, right: 20, left: -20, bottom: 20 }}>
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis dataKey="name" type="category" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '1rem' }} />
                  <Bar dataKey="score" fill="#6366f1" radius={[0, 4, 4, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Answer Breakdown (Donut Chart) */}
          <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 md:col-span-1 h-80">
            <h3 className="text-lg font-bold text-white mb-2">Accuracy Breakdown</h3>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value" stroke="none">
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '1rem' }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="flex justify-center gap-4 text-xs mt-[-20px]">
              {pieData.map((d, i) => (
                <div key={i} className="flex items-center gap-1 text-slate-300">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: d.color }} /> {d.name}
                </div>
              ))}
            </div>
          </div>

          {/* Score Over Time (Line Chart) */}
          <div className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 md:col-span-1 h-80 flex flex-col">
            <h3 className="text-lg font-bold text-white mb-4">Cumulative Score</h3>
            {!isTerminated && lineData.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lineData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                  <XAxis dataKey="question" stroke="#475569" fontSize={10} tickLine={false} />
                  <YAxis domain={[0, 100]} stroke="#475569" fontSize={10} tickLine={false} tickFormatter={v => `${v}%`} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '1rem' }} />
                  <Line type="monotone" dataKey="score" stroke="#06b6d4" strokeWidth={3} dot={{ r: 4, fill: '#06b6d4' }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-slate-500 text-sm h-full flex items-center justify-center">No trajectory data.</div>
            )}
          </div>
        </motion.div>

        {/* Learning Plan CTA Banner */}
        {!isTerminated && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="bg-gradient-to-r from-indigo-900/40 to-emerald-900/40 backdrop-blur-xl border border-indigo-500/20 rounded-[2rem] p-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <h3 className="text-xl font-bold text-white mb-2 flex items-center gap-2">
                <Target className="w-6 h-6 text-emerald-400" />
                Generate Personalized Learning Plan
              </h3>
              <p className="text-sm text-slate-400 max-w-xl">
                Based on these results, our system can dynamically generate a custom curriculum to help you master your weak areas and achieve job readiness.
              </p>
            </div>
            <button onClick={() => navigate('/learning-plan')} className="shrink-0 px-8 py-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-emerald-500/25 transition-all hover:scale-105">
              View Learning Plan
            </button>
          </motion.div>
        )}

        {/* Action Bar */}
        <div className="flex justify-between items-center mt-4 pb-6">
          <button onClick={handleReturn} className="flex items-center gap-2 px-6 py-3 bg-white/5 hover:bg-white/10 text-white rounded-xl text-sm font-medium transition-colors">
            <ArrowLeft className="w-4 h-4" /> Back to Results
          </button>
          
          <button onClick={() => setShowSolutions(!showSolutions)} className="flex items-center gap-2 px-8 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-indigo-500/25 transition-all hover:scale-105">
            <Activity className="w-4 h-4" /> {showSolutions ? 'Hide Solutions' : 'View Detailed Solutions'} <ChevronRight className={`w-4 h-4 transition-transform ${showSolutions ? 'rotate-90' : ''}`} />
          </button>
        </div>

        {/* Detailed Solutions Section */}
        <AnimatePresence>
          {showSolutions && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-slate-900/50 backdrop-blur-xl border border-white/5 rounded-[2rem] p-8 overflow-hidden mb-10"
            >
              <h3 className="text-2xl font-bold text-white mb-6">Detailed Solutions</h3>
              {gradedQuestions.length === 0 ? (
                <p className="text-slate-400">No questions found in this exam.</p>
              ) : (
                <div className="space-y-6">
                  {gradedQuestions.map((q, i) => (
                    <div key={i} className={`p-6 rounded-2xl border ${q.isCorrect ? 'border-emerald-500/20 bg-emerald-500/5' : (!q.selectedAnswer ? 'border-yellow-500/20 bg-yellow-500/5' : 'border-red-500/20 bg-red-500/5')}`}>
                      <div className="flex justify-between gap-4 mb-4">
                        <h4 className="text-lg font-medium text-white"><span className="text-indigo-400 mr-2">Q{i+1}.</span> {q.question}</h4>
                        <div className="shrink-0 mt-1">
                          {q.isCorrect ? (
                            <span className="flex items-center gap-1 text-xs font-bold text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded-md"><CheckCircle2 className="w-3 h-3" /> Correct</span>
                          ) : !q.selectedAnswer ? (
                            <span className="flex items-center gap-1 text-xs font-bold text-yellow-400 bg-yellow-400/10 px-2 py-1 rounded-md"><MinusCircle className="w-3 h-3" /> Missed</span>
                          ) : (
                            <span className="flex items-center gap-1 text-xs font-bold text-red-400 bg-red-400/10 px-2 py-1 rounded-md"><XCircle className="w-3 h-3" /> Incorrect</span>
                          )}
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {Object.entries(q.options).map(([key, val]) => {
                          let isSelected = q.selectedAnswer === key;
                          let isActualCorrect = q.correctAnswer === key;
                          
                          let bgClass = "bg-slate-800/50 border-white/5";
                          let textClass = "text-slate-300";
                          
                          if (isActualCorrect) {
                            bgClass = "bg-emerald-500/20 border-emerald-500/50";
                            textClass = "text-emerald-300 font-bold";
                          } else if (isSelected && !isActualCorrect) {
                            bgClass = "bg-red-500/20 border-red-500/50";
                            textClass = "text-red-300";
                          }
                          
                          return (
                            <div key={key} className={`p-3 rounded-xl border flex items-center gap-3 ${bgClass} ${textClass}`}>
                              <div className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold ${isActualCorrect ? 'bg-emerald-500 text-white' : (isSelected ? 'bg-red-500 text-white' : 'bg-slate-700 text-slate-300')}`}>
                                {key}
                              </div>
                              <span className="text-sm">{val}</span>
                              {isSelected && <span className="ml-auto text-xs opacity-50">(Your Answer)</span>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        
      </div>
    </div>
  );
}
