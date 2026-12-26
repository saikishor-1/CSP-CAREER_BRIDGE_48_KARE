import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  MessageSquare, X, Send, Bot, User,
  ShieldAlert, BookOpen, ExternalLink, Loader2
} from 'lucide-react';

const createWelcomeMessage = () => ({
  id: 'welcome',
  sender: 'bot',
  text: 'Hello! I am CareerBridge AI Mentor. Ask me about your CareerBridge requirements, completed or pending steps, assessment results, learning roadmap, or technical topics.',
  sources: []
});

export default function ChatbotWidget({ token: propToken }) {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [examActive, setExamActive] = useState(false);
  const chatEndRef = useRef(null);

  const isExamRoom = location.pathname === '/exam';
  const activeToken = propToken || localStorage.getItem('token') || '';
  const activeUserEmail = localStorage.getItem('currentUser') || '';

  // Clear and reinitialize conversation whenever authenticated account/token changes
  useEffect(() => {
    setMessages([createWelcomeMessage()]);
    setInput('');
    setIsOpen(false);
  }, [activeToken, activeUserEmail]);

  useEffect(() => {
    // If student enters /exam, close widget and lock down
    if (isExamRoom) {
      setIsOpen(false);
      setExamActive(true);
    } else {
      setExamActive(false);
    }
  }, [isExamRoom]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  const handleSend = async (textToSend) => {
    const query = textToSend || input;
    if (!query.trim() || loading || isExamRoom) return;

    const userMsg = {
      id: 'msg_' + Date.now(),
      sender: 'user',
      text: query.trim()
    };

    const historySlice = messages
      .filter(m => m.id !== 'welcome' && !m.isLockdown)
      .slice(-6)
      .map(m => ({ sender: m.sender, text: m.text }));

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const token = activeToken || localStorage.getItem('token');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await fetch(`${apiBase}/api/chatbot/message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          message: query.trim(),
          history: historySlice
        })
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.activeExamLockdown) {
          setExamActive(true);
        }
        setMessages(prev => [...prev, {
          id: 'err_' + Date.now(),
          sender: 'bot',
          isLockdown: data.activeExamLockdown,
          text: data.message || 'Unable to process your request right now.'
        }]);
        return;
      }

      setMessages(prev => [...prev, {
        id: 'bot_' + Date.now(),
        sender: 'bot',
        text: data.reply,
        isLiveLlm: data.isLiveLlm,
        sources: data.sources || []
      }]);

    } catch (err) {
      setMessages(prev => [...prev, {
        id: 'err_' + Date.now(),
        sender: 'bot',
        text: 'Network error communicating with the server. Please check your connection.'
      }]);
    } finally {
      setLoading(false);
    }
  };

  const samplePrompts = [
    "What should I complete next?",
    "Explain my latest assessment results",
    "What requirements are still pending?",
    "Why is my next module locked?"
  ];

  // If on /exam, hide the floating button completely to preserve testing focus
  if (isExamRoom) {
    return null;
  }

  return (
    <div className="fixed bottom-6 right-6 z-50 font-sans">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="w-[420px] max-w-[calc(100vw-2rem)] h-[580px] bg-slate-900/95 backdrop-blur-2xl border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden mb-4"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-white/10 bg-slate-950/60 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
                  <Bot className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    CareerBridge AI Mentor
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  </h3>
                  <p className="text-[11px] text-slate-400">Guidance, Progress & Technical Q&A</p>
                </div>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Messages Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-2.5 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.sender === 'bot' && (
                    <div className="w-7 h-7 rounded-lg bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4 text-cyan-400" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white rounded-br-none shadow-md shadow-cyan-600/20'
                        : msg.isLockdown
                        ? 'bg-red-500/10 border border-red-500/30 text-red-200 rounded-bl-none'
                        : 'bg-slate-800/80 border border-white/5 text-slate-200 rounded-bl-none'
                    }`}
                  >
                    {msg.isLockdown && (
                      <div className="flex items-center gap-1.5 font-bold text-red-400 mb-1">
                        <ShieldAlert className="w-4 h-4" />
                        <span>Active Exam Lockdown</span>
                      </div>
                    )}

                    <div className="whitespace-pre-wrap">{msg.text}</div>

                    {/* Verified Citations (only when relevant sources were used) */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-white/10">
                        <p className="text-[10px] font-semibold text-cyan-400 mb-1 flex items-center gap-1">
                          <BookOpen className="w-3 h-3" /> Verified Sources:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.sources.map((src, idx) => (
                            <span
                              key={idx}
                              title={src.excerpt}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-slate-300"
                            >
                              <ExternalLink className="w-2.5 h-2.5 text-cyan-400" />
                              {src.title}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {msg.sender === 'user' && (
                    <div className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-4 h-4 text-indigo-400" />
                    </div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="flex gap-2.5 justify-start items-center">
                  <div className="w-7 h-7 rounded-lg bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center">
                    <Bot className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="bg-slate-800/80 border border-white/5 rounded-2xl px-4 py-2.5 flex items-center gap-2 text-xs text-slate-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                    <span>Checking your CareerBridge progress...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Prompts */}
            {messages.length <= 2 && (
              <div className="px-4 py-2 border-t border-white/5 bg-slate-950/30">
                <p className="text-[10px] text-slate-400 font-medium mb-1.5">Suggested Questions:</p>
                <div className="flex flex-wrap gap-1.5">
                  {samplePrompts.map((p, i) => (
                    <button
                      key={i}
                      onClick={() => handleSend(p)}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-[11px] text-slate-300 transition-colors text-left"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3 border-t border-white/10 bg-slate-950/70 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={examActive ? "Chatbot disabled during exam..." : "Ask about requirements, results, or tech..."}
                disabled={examActive || loading}
                className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/60 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={examActive || loading || !input.trim()}
                className="w-9 h-9 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white flex items-center justify-center transition-colors shadow-lg shadow-cyan-600/30 shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Toggle Button */}
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setIsOpen(!isOpen)}
        className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-600 via-indigo-600 to-indigo-700 text-white shadow-xl shadow-cyan-500/30 flex items-center justify-center border border-white/20 hover:shadow-cyan-500/50 transition-all relative"
      >
        {isOpen ? (
          <X className="w-6 h-6" />
        ) : (
          <>
            <MessageSquare className="w-6 h-6" />
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-cyan-400 flex items-center justify-center text-[9px] font-bold text-slate-950">
              AI
            </span>
          </>
        )}
      </motion.button>
    </div>
  );
}
