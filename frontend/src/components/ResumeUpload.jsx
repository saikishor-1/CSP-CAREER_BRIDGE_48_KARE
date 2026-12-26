import { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Upload, FileText, Loader2, ArrowRight } from 'lucide-react';

export default function ResumeUpload({ token }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const navigate = useNavigate();

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('resume', file);

    try {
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
        alert('Session expired. Please log in again.');
        navigate('/login');
      } else {
        alert('Upload failed: ' + (error.response?.data?.message || error.message));
      }
    } finally {
      setUploading(false);
    }
  };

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
      const droppedFile = e.dataTransfer.files[0];
      const ext = droppedFile.name.split('.').pop().toLowerCase();
      if (['pdf', 'doc', 'docx'].includes(ext)) {
        setFile(droppedFile);
      } else {
        alert('Please drop a PDF or DOCX file.');
      }
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <motion.div 
        initial={{ y: 50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="max-w-xl w-full bg-slate-900/40 backdrop-blur-2xl border border-white/10 rounded-3xl p-8 shadow-[0_0_50px_rgba(0,0,0,0.5)] text-center relative overflow-hidden"
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-400 to-indigo-500" />
        
        <h2 className="text-3xl font-black mb-2 text-white">Upload Resume</h2>
        <p className="text-slate-400 mb-8">Our AI will analyze your resume to generate a tailored assessment.</p>

        <label 
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`block w-full border-2 border-dashed rounded-2xl p-12 cursor-pointer transition-all group ${
            isDragging 
              ? 'border-indigo-400 bg-indigo-500/20 scale-[1.02] shadow-[0_0_30px_rgba(99,102,241,0.4)]' 
              : 'border-indigo-500/50 hover:border-indigo-400 bg-indigo-500/5 hover:bg-indigo-500/10'
          }`}
        >
          <input type="file" onChange={(e) => setFile(e.target.files[0])} className="hidden" accept=".pdf,.doc,.docx" />
          <motion.div whileHover={{ y: -5 }} className="flex flex-col items-center">
            {file ? (
              <FileText className="w-16 h-16 text-cyan-400 mb-4" />
            ) : (
              <Upload className={`w-16 h-16 mb-4 transition-colors ${isDragging ? 'text-indigo-200' : 'text-indigo-400 group-hover:text-indigo-300'}`} />
            )}
            <span className="text-lg font-medium text-slate-300">
              {file ? file.name : isDragging ? 'Drop your resume file here' : 'Click to browse or drag and drop your resume'}
            </span>
            <span className="text-xs text-slate-500 mt-2">Supports PDF, DOCX (Max 5MB)</span>
          </motion.div>
        </label>

        <button 
          onClick={handleUpload} 
          disabled={!file || uploading}
          className="mt-8 w-full bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white font-bold py-4 rounded-xl shadow-[0_0_20px_rgba(99,102,241,0.4)] disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2 transition-all"
        >
          {uploading ? (
            <>Processing AI Analysis <Loader2 className="animate-spin w-5 h-5" /></>
          ) : (
            <>Analyze Resume <ArrowRight className="w-5 h-5" /></>
          )}
        </button>
      </motion.div>
    </div>
  );
}
