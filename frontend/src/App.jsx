import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import ResumeUpload from './components/ResumeUpload';
import SkillConfirm from './pages/SkillConfirm';
import ExamRoom from './pages/ExamRoom';
import ResultPage from './pages/ResultPage';
import AuthPage from './pages/AuthPage';
import Background3D from './components/Background3D';
import StudentDashboard from './pages/StudentDashboard';
import ExamTerminated from './components/ExamTerminated';
import LearningPlan from './pages/LearningPlan';
import ChatbotWidget from './components/ChatbotWidget';

// Admin
import AdminLoginPage from './pages/admin/AdminLoginPage';
import AdminLayout from './components/admin/AdminLayout';
import AdminDashboardHome from './pages/admin/AdminDashboardHome';
import AdminCandidates from './pages/admin/AdminCandidates';
import AdminCandidateDetail from './pages/admin/AdminCandidateDetail';
import AdminViolations from './pages/admin/AdminViolations';
import AdminResults from './pages/admin/AdminResults';
import AdminReports from './pages/admin/AdminReports';
import AdminSettings from './pages/admin/AdminSettings';

import { AnimatePresence } from 'framer-motion';

function App() {
  const [token, setToken]           = useState(localStorage.getItem('token') || '');
  const [adminToken, setAdminToken] = useState(localStorage.getItem('adminToken') || '');

  // Student protected route
  const ProtectedRoute = ({ children }) => {
    if (!token) return <Navigate to="/login" />;
    return children;
  };

  // Admin protected route – checks token AND role=admin from JWT payload
  const AdminRoute = ({ children }) => {
    if (!adminToken) return <Navigate to="/admin/login" />;
    try {
      // Decode without verifying (verify happens server-side)
      const payload = JSON.parse(atob(adminToken.split('.')[1]));
      if (payload.role !== 'admin') return <Navigate to="/admin/login" />;
    } catch {
      return <Navigate to="/admin/login" />;
    }
    return (
      <AdminLayout setAdminToken={setAdminToken}>
        {children}
      </AdminLayout>
    );
  };

  return (
    <Router>
      {/* 3D background only for student-facing pages */}
      <Routes>
        {/* ── Admin Routes (no 3D background) ── */}
        <Route path="/admin/login" element={
          adminToken ? <Navigate to="/admin/dashboard" /> : <AdminLoginPage setAdminToken={setAdminToken} />
        } />
        <Route path="/admin/dashboard" element={<AdminRoute><AdminDashboardHome /></AdminRoute>} />
        <Route path="/admin/candidates" element={<AdminRoute><AdminCandidates /></AdminRoute>} />
        <Route path="/admin/candidates/:examId" element={<AdminRoute><AdminCandidateDetail /></AdminRoute>} />
        <Route path="/admin/violations" element={<AdminRoute><AdminViolations /></AdminRoute>} />
        <Route path="/admin/results"    element={<AdminRoute><AdminResults /></AdminRoute>} />
        <Route path="/admin/reports"    element={<AdminRoute><AdminReports /></AdminRoute>} />
        <Route path="/admin/settings"   element={<AdminRoute><AdminSettings /></AdminRoute>} />

        {/* ── Student Routes (with 3D background) ── */}
        <Route path="/*" element={
          <>
            <Background3D />
            <div className="relative z-10 text-slate-100 min-h-screen">
              <AnimatePresence mode="wait">
                <Routes>
                  <Route path="/login" element={!token ? <AuthPage setToken={setToken} /> : <Navigate to="/dashboard" />} />

                  <Route path="/dashboard" element={
                    <ProtectedRoute><StudentDashboard setToken={setToken} /></ProtectedRoute>
                  } />
                  <Route path="/upload" element={
                    <ProtectedRoute><ResumeUpload token={token} /></ProtectedRoute>
                  } />
                  <Route path="/confirm-skills" element={
                    <ProtectedRoute><SkillConfirm token={token} /></ProtectedRoute>
                  } />
                  <Route path="/exam" element={
                    <ProtectedRoute><ExamRoom /></ProtectedRoute>
                  } />
                  <Route path="/result" element={
                    <ProtectedRoute><ResultPage /></ProtectedRoute>
                  } />
                  <Route path="/learning-plan" element={
                    <ProtectedRoute><LearningPlan /></ProtectedRoute>
                  } />
                  <Route path="/learning-plan/:moduleId" element={
                    <ProtectedRoute><LearningPlan /></ProtectedRoute>
                  } />
                  <Route path="/terminated" element={
                    <ProtectedRoute><ExamTerminated /></ProtectedRoute>
                  } />
                  <Route path="*" element={<Navigate to={token ? '/dashboard' : '/login'} />} />
                </Routes>
              </AnimatePresence>
              {token && <ChatbotWidget key={token} token={token} />}
            </div>
          </>
        } />
      </Routes>
    </Router>
  );
}

export default App;
