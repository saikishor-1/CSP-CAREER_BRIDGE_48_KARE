# CareerBridge: Online Examination & AI Proctoring System
## Product Requirement & Technical (PRT) Specification Document

---

## 1. Executive Summary & Project Overview

### 1.1 Project Title
**CareerBridge** – Next-Generation AI-Proctored Online Assessment, Technical Skill Evaluation & Personalized Learning Engine.

### 1.2 Mission Statement
CareerBridge is an end-to-end web-based online examination platform integrated with real-time on-device AI camera proctoring, dynamic skill extraction, adaptive testing, and personalized post-assessment learning plan generation. It enables educational institutions and corporate recruiting teams to deliver secure, automated, and cheat-resistant technical evaluations without expensive cloud-based video streaming infrastructure.

### 1.3 Key Innovations
* **Client-Side Edge AI Proctoring**: Uses ONNX WebAssembly (YOLOv8n) and MediaPipe BlazeFace directly inside the browser for real-time computer vision inference with zero server-side streaming overhead.
* **Smart Multi-Stage Escalation Engine**: Implements a unified 2-warning security escalation workflow before exam termination, covering mobile phones, multiple people, face covering/absence, camera obstruction, tab switching, and window blur.
* **Resume-Driven Skill Extraction Engine**: Dynamically parses candidate resumes (`.pdf`, `.docx`) to identify technical competencies and automatically generates custom question sets.
* **Adaptive Personalized Learning Plan (PLP)**: Dynamically maps assessment performance into skill readiness levels (*Advanced*, *Intermediate*, *Beginner*) and renders customized learning roadmaps for weak areas.
* **Full-Featured Admin Management Operations**: Provides administrators with real-time candidate monitoring, search/filtering, violation timelines, analytical performance dashboards, and formal PDF security report generation.

---

## 2. Product Requirement Specification (PRS)

### 2.1 Student Portal & Examination Workflow

```mermaid
graph TD
    A[Student Auth / Registration] --> B[Resume Upload / Skill Selection]
    B --> C[Skill Extraction & Confirmation]
    C --> D[AI Camera & Sensor Initialization]
    D --> E[Interactive Proctored Exam Room]
    E -->|Continuous AI Supervision| F{Violation Detected?}
    F -->|No| E
    F -->|Yes| G[Warning 1/2 Escalation]
    G -->|Further Violation| H[Warning 2/2 Final Warning]
    H -->|3rd Violation| I[Automatic Exam Termination]
    E -->|Submission / Timer Expiry| J[Exam Result & Analytics Dashboard]
    J --> K[Personalized Learning Plan Dashboard]
```

#### Functional Requirements:
1. **Authentication & Session Management**:
   - Students log in/register using email credentials.
   - JWT tokens isolate student records, preventing cross-user data exposure.
2. **Resume Parsing & Skill Selection**:
   - Supports `.pdf` and `.docx` file uploads.
   - Automatically extracts technical skills using strict boundary regex engines.
   - Allows candidates to select or customize skills for tailored assessment generation.
3. **Proctored Exam Room**:
   - Displays timed questions (60 seconds per question with auto-advance).
   - Side-by-side interactive UI with dynamic question navigation and a live Security Monitoring Panel.
   - Immediate answer persistence.

---

### 2.2 AI Camera Monitoring & Security Rules

| Security Category | Detection Source | Threshold / Verification Rule | Action Taken |
|---|---|---|---|
| **Mobile Phone Usage** | YOLOv8n ONNX (Class 67) | Confidence ≥ 0.20, 1 confirmed frame (500ms interval) | Warning 1/2 → Final Warning 2/2 → Termination |
| **Multiple Persons** | MediaPipe BlazeFace | >1 face detected for 1 confirmed frame | Warning 1/2 → Final Warning 2/2 → Termination |
| **Face Missing / Covered** | MediaPipe BlazeFace | 0 valid faces or quality score < 0.72 (e.g. hand covering face) | Warning 1/2 → Final Warning 2/2 → Termination |
| **Camera Obstruction** | Canvas Pixel Luminance | Average brightness < 18 for 2 consecutive frames (~1s) | Warning 1/2 → Final Warning 2/2 → Termination |
| **Tab Switch** | `visibilitychange` API | Document state `hidden` | Warning 1/2 → Final Warning 2/2 → Termination |
| **Window Lost Focus** | Window `blur` Event | Window blur event triggered | Warning 1/2 → Final Warning 2/2 → Termination |
| **Abnormal Activity** | Keyboard / DOM Listener | Copy/paste (`Ctrl+C`, `Ctrl+V`), DevTools (`F12`), Right-Click | Event blocked + Warning Escalation |

---

### 2.3 Personalized Learning Plan (PLP) Engine

After assessment completion, performance is categorized per skill:

```text
Performance Breakdown:
  80% – 100%  -->  Advanced      (Mastered – No action needed)
  60% – 79%   -->  Intermediate  (Improvement Recommended)
  Below 60%   -->  Beginner      (Learning Plan Required)
```

- **Dynamic Roadmap Generation**: Generates structured modules, key topics, practice projects, and resource links tailored to the candidate's selected job role and target skills.
- **Progress Tracking**: Local storage persistence for checked learning modules and retake readiness status.

---

### 2.4 Admin Dashboard & Security Operations

1. **Secure Admin Authentication**: Dedicated `/admin/login` page protected by server-validated JWT tokens with `role: "admin"`.
2. **Dashboard Summary Analytics**:
   - Live metrics: *Total Candidates*, *Active Exams*, *Completed Exams*, *Terminated Exams*, *Active Warnings*, *Total Violations*.
   - Recharts visual charts for violation types distribution and pass/fail ratios.
3. **Searchable & Filterable Candidate Table**:
   - Filter candidates by Status (*Completed*, *Terminated*), Security Status (*Clear*, *Warning*, *Final Warning*, *Terminated*), and Violation Type.
   - Instant search across Candidate Email, Session ID, or Assessed Skills.
4. **Detailed Candidate Session View**:
   - Full candidate profile, live status badges, and per-skill performance bars.
   - **Chronological Security Activity Timeline**: Minute-by-minute log of all exam milestones and security warnings.
   - **PDF Security Report Exporter**: One-click generation of formal PDF reports using `jsPDF`.

---

## 3. System Architecture & Technical Design

### 3.1 Tech Stack Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                           FRONTEND LAYER                                │
│  React 19 + Vite + React Router v7 + Tailwind CSS v4 + Framer Motion    │
├───────────────────────────────────┬─────────────────────────────────────┤
│      AI COMPUTER VISION INFERENCE │           UI & VISUALIZATION        │
│  • ONNX Runtime Web (YOLOv8n Wasm)│  • Lucide React Icons               │
│  • MediaPipe Tasks Vision (Face)  │  • Recharts (Analytics Charts)      │
│  • HTML5 Canvas & WebRTC Camera   │  • Three.js / R3F (3D Background)   │
│                                   │  • jsPDF (Report Generation)        │
└───────────────────────────────────┴─────────────────────────────────────┘
                                    │ HTTP REST API (JWT Authenticated)
┌───────────────────────────────────▼─────────────────────────────────────┐
│                            BACKEND LAYER                                │
│                  Node.js + Express.js Web Server                        │
├─────────────────────────────────────────────────────────────────────────┤
│  • Auth Middleware (JWT Token Verification & Admin RBAC)                │
│  • Skill Parsing Subsystem (Mammoth .docx & PDF-Parse .pdf)             │
│  • Exam Generation Engine (Adaptive Question Selection)                 │
│  • Local JSON Persistence Store (`examHistory.json`, `skills.json`)     │
└───────────────────────────────────┴─────────────────────────────────────┘
```

---

## 4. Security & Privacy Architecture

### 4.1 Client-Side Edge Inference & Privacy Design
- **No Video Recording Storage**: All computer vision inference (face tracking, phone detection, brightness evaluation) occurs completely client-side in browser memory via WASM. No raw webcam feeds are recorded or transmitted to external servers, ensuring strict privacy compliance (GDPR/FERPA).
- **Lightweight Metadata Payload**: Only verified security event logs (timestamp, violation category, confidence score, warning level) are submitted to the server upon exam completion.

### 4.2 Authentication & Authorization Guard
- **JWT Protection**: Tokens are signed on the server (`HS256`) and include candidate email and role metadata.
- **Admin Route Guarding**: React `AdminRoute` wrappers inspect token payload client-side, while server Express middlewares (`protect`, `admin`) strictly reject unauthenticated or non-admin requests with `401 Unauthorized` / `403 Forbidden`.

---

## 5. Directory Structure & File Map

```text
e:\online exam\
├── client/                      # Frontend Application (React + Vite)
│   ├── public/
│   │   ├── models/
│   │   │   └── yolov8n.onnx     # YOLOv8 Object Detection ONNX Model
│   │   └── logo.png             # CareerBridge Brand Logo
│   └── src/
│       ├── components/
│       │   ├── AdminDashboard.jsx
│       │   ├── AuthPage.jsx
│       │   ├── ExamRoom.jsx            # Proctored Exam Room & Security UI
│       │   ├── ExamTerminated.jsx      # Holographic Termination Overlay
│       │   ├── LearningPlan.jsx        # Personalized Learning Plan Dashboard
│       │   ├── ResultPage.jsx          # Student Results, Analytics & PDF
│       │   ├── ResumeUpload.jsx        # Resume Parsing Upload Component
│       │   ├── SkillConfirm.jsx        # Skill Extraction Confirmation
│       │   ├── StudentDashboard.jsx    # Candidate Main Portal
│       │   └── admin/
│       │       ├── AdminCandidates.jsx      # Candidate Activity Table
│       │       ├── AdminCandidateDetail.jsx  # Security Timeline & Details
│       │       ├── AdminDashboardHome.jsx   # Admin Overview & Charts
│       │       ├── AdminLayout.jsx          # Admin Sidebar & Header
│       │       ├── AdminLoginPage.jsx       # Admin Auth Portal
│       │       └── AdminViolations.jsx      # Dedicated Violations Directory
│       ├── hooks/
│       │   ├── useAdvancedFaceMonitor.js # MediaPipe Face & Covered Face Detector
│       │   ├── useBrowserMonitor.js      # Tab Switch, Blur & Shortcut Listener
│       │   ├── useExamTimer.js           # Question Timer Hook
│       │   ├── useObjectMonitor.js       # YOLOv8 Mobile Phone & Object Detector
│       │   └── useProctoringEngine.js    # Master Escalation & Warning State Machine
│       └── App.jsx                       # Application Routing & Protected Routes
└── server/                      # Backend Microservices (Node.js + Express)
    ├── data/
    │   ├── adminUsers.json      # Admin User Registry
    │   ├── examHistory.json     # Candidate Exam Records & Security Logs
    │   ├── questionBank.json    # Skill Question Database
    │   └── skills.json          # Technical Skill Dictionary & Aliases
    ├── middlewares/
    │   └── authMiddleware.js    # JWT Verification & Admin Role Middleware
    ├── routes/
    │   ├── admin.js             # Admin Stats, Candidates, Details APIs
    │   ├── auth.js              # Student & Admin Authentication APIs
    │   ├── exam.js              # Exam Generation & Submission APIs
    │   ├── result.js            # History & Performance Feedback APIs
    │   └── resume.js            # Resume Parsing Engine
    └── server.js                # Express Application Entry Point
```

---

## 6. Installation & Deployment Guide

### Prerequisites
- Node.js (v18.x or higher)
- npm (v9.x or higher)

### Setup Instructions

1. **Clone & Install Dependencies**:
   ```bash
   # Server installation
   cd server
   npm install

   # Client installation
   cd ../client
   npm install
   ```

2. **Environment Configuration**:
   Create `server/.env`:
   ```env
   PORT=5000
   JWT_SECRET=careerbridge_super_secret_jwt_key_2026
   ```

3. **Start Application Services**:
   ```bash
   # Start Server (Port 5000)
   cd server
   node server.js

   # Start Client Dev Server (Port 5173)
   cd client
   npm run dev
   ```

4. **Access Portals**:
   - Candidate Portal: `http://localhost:5173/login`
   - Admin Management Portal: `http://localhost:5173/admin/login` (Credentials: `admin@careerbridge.com` / `Admin@123`)

---

## 7. Verification & Compliance Matrix

| Requirement | Implementation Component | Verification Method | Status |
|---|---|---|---|
| Edge AI Phone Detection | `useObjectMonitor.js` | Real-time YOLOv8 inference (500ms loop, confidence ≥ 0.20) | Verified ✓ |
| Face Covering Detection | `useAdvancedFaceMonitor.js` | Quality score check (< 0.72 score triggers `FACE_NOT_DETECTED`) | Verified ✓ |
| 2-Warning Escalation | `useProctoringEngine.js` | 1st warning (amber) → 2nd final warning (red) → 3rd (termination) | Verified ✓ |
| Search & Filter Admin Table | `AdminCandidates.jsx` | Dynamic search + status / security / violation type filters | Verified ✓ |
| Security Timeline & Log | `AdminCandidateDetail.jsx` | Chronological milestone rendering + PDF export | Verified ✓ |
| Dynamic Learning Plan | `LearningPlan.jsx` | Assessment score mapping (<60% Beginner, 60-79% Intermediate) | Verified ✓ |
| Security Report PDF Export | `ResultPage.jsx` & `AdminCandidateDetail.jsx` | Client-side PDF generation via `jsPDF` | Verified ✓ |

---
*Document Version: 2.4.0*  
*Last Revised: September 2026*  
*CareerBridge Product Architecture Team*
