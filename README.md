# 🚀 CareerBridge

### AI-Powered Skill Assessment & Personalized Learning Platform

\<p align="center">   \<strong>Bridging the Gap Between Skills and Careers.\</strong> \</p>

\<p align="center">   An intelligent platform for skill evaluation, AI-powered examination, personalized learning, and career development. \</p>

\<p align="center">   \<a href="[https://csp-career-bridge-48-kare.vercel.app/](https://csp-career-bridge-48-kare.vercel.app/)">Live Demo\</a> •   \<a href="[https://github.com/saikishor-1/CSP-CAREER_BRIDGE_48_KARE](https://github.com/saikishor-1/CSP-CAREER_BRIDGE_48_KARE)">GitHub Repository\</a> \</p>

---

## 📌 About the Project

**CareerBridge** is an AI-powered student assessment and career guidance platform designed to help students identify their technical skills, evaluate their knowledge, understand skill gaps, and improve their career readiness.

The platform analyzes uploaded resumes, extracts technical skills, generates skill-based assessments, and conducts online examinations with AI-powered proctoring.

Based on examination performance, CareerBridge identifies areas requiring improvement and provides personalized learning recommendations. It also includes an AI-powered chatbot that helps students access relevant learning guidance.

## 🎯 Objectives

- Automate technical skill extraction from resumes.
- Generate assessments based on students' actual skills.
- Conduct secure online examinations.
- Monitor examination environments using AI-based proctoring.
- Evaluate student performance and identify knowledge gaps.
- Generate personalized learning recommendations.
- Provide AI-powered learning assistance.
- Maintain student data privacy and secure assessment records.

## ✨ Key Features

### 1. Resume Upload and Skill Extraction

- Upload resumes for automated processing.
- Extract text from supported resume formats.
- Use OCR for scanned documents when required.
- Identify and normalize technical skills.
- Filter irrelevant information and personal details.

### 2. AI-Based Skill Assessment

- Generate skill-specific assessment questions.
- Conduct MCQ-based online examinations.
- Evaluate student answers automatically.
- Calculate assessment scores.
- Identify strengths and weaknesses.
- Classify skill proficiency levels.

### 3. AI-Powered Online Proctoring

- YOLOv8n-based object detection.
- MediaPipe BlazeFace-based face detection.
- Detect mobile phones and other monitored objects.
- Monitor multiple-person presence.
- Detect face absence and camera obstruction.
- Apply examination warning and termination rules.

### 4. Personalized Learning Plans

- Identify knowledge gaps from assessment results.
- Recommend learning modules.
- Generate personalized learning plans.
- Support sequential module progression.
- Help students improve their technical skills.

### 5. CareerBridge AI Mentor

- AI-powered student guidance chatbot.
- Retrieval-Augmented Generation (RAG).
- Semantic search using text embeddings.
- Retrieves relevant information from the knowledge base.
- Provides context-aware learning assistance.
- Uses relevant student assessment and progress information.

### 6. Admin Dashboard

- Monitor student activities.
- View examination records.
- Track assessment results.
- Monitor student learning progress.
- Manage assessment-related information.

---

## 🧠 AI and Machine Learning Technologies

| Technology            | Application                                   |
| --------------------- | --------------------------------------------- |
| YOLOv8n               | Object detection during examinations          |
| MediaPipe BlazeFace   | Face detection and monitoring                 |
| Tesseract OCR         | Resume text extraction                        |
| all-MiniLM-L6-v2      | Semantic text embeddings                      |
| PostgreSQL pgvector   | Vector storage and similarity retrieval       |
| Google Gemini API     | AI response generation                        |
| Rule-based processing | Skill normalization and assessment evaluation |

### Experimental Supervised ML and Explainable AI

A separate experimental module has been developed under `experimental_evaluation/supervised_ml/`.

It contains implementation code for:

- Random Forest Classifier
- XGBoost Classifier
- Linear Regression
- Voting Regressor
- SHAP Explainable AI
- LIME Explainable AI

**Important:** These supervised ML techniques are experimental implementations. Training and formal evaluation are pending sufficient independent labelled data. They are not connected to the production assessment workflow.

---

## 🛠️ Technology Stack

### Frontend

- React.js
- Vite
- Tailwind CSS
- JavaScript

### Backend

- Node.js
- Express.js
- REST APIs

### Database

- PostgreSQL
- Supabase / Neon
- pgvector

### Artificial Intelligence and Machine Learning

- Python
- YOLOv8n
- MediaPipe
- Tesseract OCR
- Transformers
- Google Gemini API
- Scikit-learn (experimental module)

### Development Tools

- Visual Studio Code
- Git
- GitHub
- npm

---

## 🏗️ System Architecture

```text
                 STUDENT / ADMIN
                        |
                        v
                  REACT FRONTEND
                        |
                        v
                  EXPRESS BACKEND
                        |
          +-------------+-------------+
          |             |             |
          v             v             v
       RESUME       ASSESSMENT    AUTHENTICATION
     PROCESSING       SYSTEM
          |             |
          v             v
    SKILL EXTRACTION  AI PROCTORING
                        |
                        v
                 RESULT GENERATION
                        |
               +--------+--------+
               |                 |
               v                 v
          LEARNING PLAN       AI MENTOR
                                 |
                                 v
                         RAG KNOWLEDGE BASE
                                 |
                                 v
                        POSTGRESQL + PGVECTOR
```

---

## 📂 Repository Structure

```text
CSP-CAREER_BRIDGE_48_KARE/
│
├── backend/
│   ├── routes/
│   ├── services/
│   └── tests/
│
├── frontend/
│   └── src/
│
├── database/
│
├── docs/
│
├── experimental_evaluation/
│   ├── scripts/
│   ├── datasets/
│   ├── metrics/
│   ├── results/
│   ├── visualizations/
│   └── supervised_ml/
│
├── models/
│
├── scripts/
│
├── uploads/
│
├── .gitignore
├── README.md
├── package.json
└── package-lock.json
```

---

## ⚙️ Installation and Setup

### Prerequisites

- Node.js and npm
- Python (for experimental evaluation)
- PostgreSQL or configured Supabase/Neon database
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/saikishor-1/CSP-CAREER_BRIDGE_48_KARE.git
```

```bash
cd CSP-CAREER_BRIDGE_48_KARE
```

### 2. Install Frontend Dependencies

```bash
cd frontend
npm install
```

### 3. Install Backend Dependencies

Open another terminal:

```bash
cd backend
npm install
```

### 4. Configure Environment Variables

Configure the required environment variables based on the backend and frontend configuration.

These may include:

- Database connection credentials.
- Gemini API key.
- Authentication configuration.
- Other required service credentials.

**Security:** Never commit `.env` files, passwords, API keys, or database credentials to GitHub.

### 5. Run the Application

Use the development scripts defined in the respective frontend and backend `package.json` files.

---

## 🧪 Testing and Experimental Evaluation

### Backend Regression Testing

The following test results were reported during project verification:

| Test Suite                     |  Passed | Failed |
| ------------------------------ | ------: | -----: |
| Chatbot guidance and isolation |      29 |      0 |
| Learning plan                  |      25 |      0 |
| Sequential unlocking           |      30 |      0 |
| Resume OCR and skills          |      26 |      0 |
| Security and RAG               |      18 |      0 |
| **Total**                      | **128** |  **0** |

The frontend production build also completed successfully during that verification.

### RAG Evaluation Results

The experimental RAG benchmark used 28 manually verified queries.

| Metric               | Result |
| -------------------- | -----: |
| Hit Rate\@1          | 95.24% |
| Hit Rate\@2          |   100% |
| Hit Rate\@3          |   100% |
| Hit Rate\@4          |   100% |
| Hit Rate\@5          |   100% |
| Mean Reciprocal Rank | 0.9762 |

These are results from the reported experimental benchmark, not a guarantee of performance on all real-world queries.

### Security and Student Isolation

- Three student accounts were used in the reported RLS checks.
- No foreign examination records were visible.
- No foreign learning-plan records were visible.
- No unauthorized document leaks were detected in the reported benchmark.

---

## 🔒 Security and Privacy

- Role-based access control.
- Student data isolation.
- Protected examination records.
- Controlled access to learning resources.
- Browser-side examination monitoring.
- Secure backend API communication.

---

## 🚀 Future Enhancements

- Train supervised ML models using sufficient verified datasets.
- Complete SHAP and LIME model explanations.
- Improve AI-based student performance prediction.
- Expand the skill-based question bank.
- Improve proctoring accuracy using labelled benchmark datasets.
- Enhance student analytics and reporting.
- Expand personalized career recommendations.

---

## 👨‍💻 Project Information

| Detail       | Description                                  |
| ------------ | -------------------------------------------- |
| Project Name | CareerBridge                                 |
| Repository   | CSP-CAREER_BRIDGE_48_KARE                    |
| Domain       | Computer Science and Engineering             |
| Focus Area   | Artificial Intelligence and Machine Learning |
| Category     | Educational Technology                       |
| Platform     | Web Application                              |
| Purpose      | Skill Assessment and Career Guidance         |

## 🙌 Acknowledgement

CareerBridge represents an effort to combine web development, artificial intelligence, machine learning, and educational technology to create a platform that helps students understand their technical skills and improve their career readiness.

---

\<p align="center">
&#x20; \<strong>CareerBridge – Bridging the Gap Between Skills and Careers. 🚀\</strong>
\</p>
