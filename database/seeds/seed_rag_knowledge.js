const { ingestDocument } = require('../../backend/services/ragService');

const verifiedDocuments = [
  // 1. Platform Policy & Assessment Engine
  {
    id: 'doc_cb_exam_policy',
    title: 'CareerBridge Assessment Guidelines and Proctoring Standards',
    category: 'platform_policy',
    accessRole: 'student',
    isApproved: true,
    metadata: { version: '2026.1', scope: 'exam_rules' },
    content: `CareerBridge Assessment Guidelines and Proctoring Rules

The CareerBridge online assessment system is designed to provide fair, objective, and automated skill verification for technical roles.

1. Timing and Navigation Rules:
Candidates are allocated exactly 60 seconds per question. An automated countdown timer is visible on the exam screen. When the 60-second timer reaches zero for any question, the system automatically saves any selected response and advances to the subsequent question. Once advanced, previous questions cannot be revisited. When the timer expires on the final question, the entire assessment is automatically submitted for instant evaluation.

2. Proctoring and Anti-Cheating Protocol:
CareerBridge employs multi-tiered browser and computer-vision proctoring:
- Face Monitoring: Verifies candidate presence, monitors gaze deviations, and detects multiple faces in frame.
- Object Detection: Actively scans for forbidden objects including smartphones, unauthorized secondary screens, and study materials.
- Browser Integrity: Fullscreen mode is strictly enforced. Tab switching, window minimization, or exiting fullscreen immediately triggers a violation warning.
- Warning Threshold: Reaching the administrator-configured maximum violation limit (default: 2 warnings) results in immediate exam termination with zero score.

3. Evaluation and Skill Categorization:
Scores are calculated on a scale of 0 to 100%. Candidate proficiency is categorized into three distinct tiers:
- Advanced (80% - 100%): Demonstrates master-level competency. No foundational learning plan is required.
- Intermediate (60% - 79%): Demonstrates working operational knowledge. A targeted skill improvement plan is recommended to bridge domain gaps.
- Beginner (Below 60%): Requires foundational upskilling. A comprehensive structured learning roadmap is generated.`
  },

  // 1B. CareerBridge Official Student Workflow, Learning Plan & Sequential Unlocking Rules
  {
    id: 'doc_cb_platform_workflow',
    title: 'CareerBridge Student Workflow, Requirements, and Sequential Learning Rules',
    category: 'platform_workflow',
    accessRole: 'student',
    isApproved: true,
    metadata: { version: '2026.2', scope: 'workflow_and_learning' },
    content: `CareerBridge Official Student Workflow and Requirements Guide

Every CareerBridge student progresses through the following verified stages:

1. Account & Resume Upload:
Students sign in and upload their resume on the Dashboard or Upload page. CareerBridge supports text-selectable PDFs, scanned/image PDFs (via automatic OCR), multi-page/mixed PDFs, and DOCX documents. Only relevant technical and professional skills are extracted for confirmation; personal information is excluded.

2. Skill Confirmation & Assessment Generation:
On the Skill Confirmation page, students review extracted skills, remove incorrect items, or add missing skills manually before starting an AI-proctored assessment.

3. Proctored Skill Assessment & Results:
Students enter fullscreen and complete the timed assessment (60 seconds per question, AI face/object monitoring). Upon submission, results are saved with an overall percentage score, accuracy breakdown, and per-skill proficiency classification. Terminated exams receive a 0% score and do not count as completed passing assessments.

4. Target Job Role & Personalized Improvement Plan:
On the Personalized Improvement Plan page, students choose their Target Job Role (such as Software Engineer, Frontend Developer, Backend Developer, Full Stack Developer, Data Analyst, Data Scientist, AI / ML Engineer, DevOps Engineer, or Cloud Engineer).
- Overall Job Readiness is calculated by comparing the student's actual assessment scores against the target role's skill benchmarks.
- Skills that already meet or exceed the role benchmark are marked Proficient/Mastered and require no learning modules.
- Skills below the target role benchmark (or unassessed core requirements) receive a role-tailored improvement roadmap.
- Progress and target role selection are saved separately for each target job role.

5. Sequential Module Unlocking & Completion Requirements:
When an improvement roadmap is assigned, modules for each skill must be completed strictly in sequential order (Module 1 -> Module 2 -> Module 3 -> subsequent modules):
- Available: Module 1 is accessible initially, or the next module becomes Available automatically once the preceding module is completed.
- In Progress: Clicking "Start Module" activates the module and reveals its topic checklist.
- Completed: All topics in an In Progress module must be checked off before clicking "Mark Module Completed".
- Locked: Subsequent modules remain Locked with the explanation "Complete the previous module to unlock this module." Direct URL or API attempts to skip ahead are blocked until prior modules are completed.

6. Reassessment Eligibility:
Once a student finishes their pending improvement modules (or achieves mastery across all required skills for their target role), they are eligible to retake the skill assessment ("Retake Skill Assessment") to verify improvement and update their Job Readiness score.`
  },

  // 2. Technical Domain: Frontend Engineering
  {
    id: 'doc_tech_frontend_react_js',
    title: 'Core Technical Standards: React, JavaScript, and Modern Web Architecture',
    category: 'technical_frontend',
    accessRole: 'student',
    isApproved: true,
    metadata: { domain: 'Frontend Engineering' },
    content: `Frontend Engineering: React, JavaScript, and Web Performance

1. React Core Architecture:
React utilizes a Virtual DOM to minimize direct real-DOM manipulations. Through the Reconciliation process and the React Fiber architecture, React compares the Virtual DOM tree with the previous state (diffing algorithm running in O(n) heuristic time) and batches real DOM updates efficiently.
Key Hooks:
- useState: Local state preservation across re-renders.
- useEffect: Manages side effects, subscriptions, and teardowns. Runs asynchronously after paint.
- useMemo and useCallback: Memoizes expensive computations and function references across renders to prevent unnecessary child re-renders.
- useRef: Retains a mutable reference object that persists across renders without triggering a re-render when mutated.

2. JavaScript Execution & Concurrency Model:
JavaScript is single-threaded and executes via a non-blocking Event Loop.
- Call Stack: Executes synchronous frames in LIFO order.
- Microtask Queue: Higher priority queue that executes Promises (.then/catch/finally), MutationObserver, and queueMicrotask right after the current execution frame and before any macrotasks.
- Macrotask Queue: Executes setTimeout, setInterval, setImmediate, and I/O events.
- Closures: A closure is the combination of a function bundled together with references to its surrounding lexical environment, allowing inner functions to access outer scope variables even after the outer function has returned.

3. TypeScript & Static Typing:
TypeScript enhances JavaScript by introducing compile-time static type analysis, interfaces, type aliases, generics, union/intersection types, and strict null checking. This eliminates entire classes of runtime TypeErrors and enables safe refactoring in enterprise scale applications.`
  },

  // 3. Technical Domain: Backend Engineering & Node.js
  {
    id: 'doc_tech_backend_systems',
    title: 'Core Technical Standards: Node.js, Python, and Distributed Backend Architecture',
    category: 'technical_backend',
    accessRole: 'student',
    isApproved: true,
    metadata: { domain: 'Backend Engineering' },
    content: `Backend Engineering: Node.js, Python, and Microservices

1. Node.js Architecture:
Node.js is an asynchronous event-driven JavaScript runtime built on Chrome's V8 engine and the Libuv C library.
- Libuv Thread Pool: Handles heavy asynchronous system operations including file system I/O, DNS lookups, and crypto hashing (default 4 threads, configurable via UV_THREADPOOL_SIZE).
- Event Loop Phases: Timers -> Pending Callbacks -> Idle/Prepare -> Poll (I/O) -> Check (setImmediate) -> Close Callbacks.
- Streams: Process continuous data chunk-by-chunk in memory (Readable, Writable, Duplex, Transform) preventing memory buffer overflows when handling large files or payloads.

2. Python Backend Frameworks:
- FastAPI: Built on Starlette and Pydantic, leverages Python 3.8+ type hints and async/await syntax over ASGI servers (Uvicorn) for high-concurrency API performance.
- Django: Full-stack synchronous web framework providing an ORM, built-in admin, authentication, and CSRF protection following the Model-Template-View (MTV) pattern.
- Python Concurrency: Includes threading, multiprocessing (bypassing the Global Interpreter Lock / GIL for CPU-bound tasks), and Asyncio for concurrent I/O-bound operations.

3. RESTful API Design & Distributed Security:
- Statelessness: Each client request must contain all information required to process the request.
- Idempotency: HTTP GET, PUT, DELETE, and HEAD are idempotent; POST is non-idempotent.
- Authentication: Token-based authentication using cryptographically signed JSON Web Tokens (JWT) or session cookies. Always hash passwords with bcrypt or argon2 before storage.`
  },

  // 4. Technical Domain: Databases, SQL & PostgreSQL
  {
    id: 'doc_tech_databases_sql',
    title: 'Core Technical Standards: Relational SQL, PostgreSQL, and Data Optimization',
    category: 'technical_database',
    accessRole: 'student',
    isApproved: true,
    metadata: { domain: 'Databases & SQL' },
    content: `Databases, Relational SQL, and PostgreSQL Architecture

1. ACID Transactions:
- Atomicity: Guarantees that all statements within a transaction block (BEGIN...COMMIT) succeed or all rollback (ROLLBACK).
- Consistency: Ensures transactions transition the database from one valid state to another, upholding constraints, triggers, and foreign keys.
- Isolation: Determines how concurrent transactions interact. Levels: Read Uncommitted, Read Committed (PostgreSQL default), Repeatable Read, and Serializable.
- Durability: Guarantees that committed data survives system crashes via write-ahead logging (WAL).

2. SQL Query Optimization & Indexing:
- B-Tree Indexes: Standard index structure providing O(log n) searches, range queries, and ordering for equality and inequality operators (=, <, <=, >, >=).
- Composite Indexes: Multi-column indexes structured according to leftmost prefix rules.
- Hash Indexes: Optimized for direct equality lookups.
- Execution Plans: EXPLAIN ANALYZE reveals whether queries use Index Scans, Index Only Scans, Bitmap Index Scans, or Sequential Scans.

3. Vector Databases and pgvector:
- pgvector: Extension that stores vector embeddings alongside relational relational records in PostgreSQL.
- Vector Distance Metrics: L2 Euclidean distance (<->), Cosine distance (<=>), and Inner product (<#>).
- HNSW (Hierarchical Navigable Small World) Index: Graph-based index delivering sub-millisecond approximate nearest neighbor (ANN) vector searches at high recall.`
  },

  // 5. Technical Domain: Cloud, DevOps & System Design
  {
    id: 'doc_tech_devops_cloud',
    title: 'Core Technical Standards: Cloud Architecture, Docker, Kubernetes, and CI/CD',
    category: 'technical_devops',
    accessRole: 'student',
    isApproved: true,
    metadata: { domain: 'Cloud & DevOps' },
    content: `Cloud Engineering, Containerization, and DevOps

1. Containerization with Docker:
Docker packages applications and dependencies into standardized containers sharing the host OS kernel:
- Dockerfile Best Practices: Use minimal base images (Alpine, distroless), leverage multi-stage builds to discard build dependencies, order commands from least to most frequently modified for optimal layer caching, and run as a non-root user for security.

2. Container Orchestration with Kubernetes:
- Pods: The smallest deployable computing units in Kubernetes.
- Deployments: Manages declarative updates for Pods and ReplicaSets, providing zero-downtime rolling updates and rollbacks.
- Services: Exposes applications running on a set of Pods as network services (ClusterIP, NodePort, LoadBalancer).
- ConfigMaps & Secrets: Injects configuration and encrypted credentials decoupled from image code.

3. System Design Fundamentals:
- Scalability: Horizontal scaling (adding nodes) vs Vertical scaling (increasing RAM/CPU).
- Load Balancing: Distributes incoming network traffic using algorithms like Round Robin, Least Connections, and IP Hash.
- Caching Strategies: In-memory caching (Redis/Memcached) using Cache-Aside, Write-Through, or Write-Behind patterns with Time-To-Live (TTL) eviction policies.`
  },

  // 6. Admin Only: Internal Platform SOPs & Policies
  {
    id: 'doc_admin_internal_sop',
    title: 'CareerBridge Admin Operations & Security SOP',
    category: 'admin_sop',
    accessRole: 'admin',
    isApproved: true,
    metadata: { classification: 'CONFIDENTIAL', scope: 'admin_only' },
    content: `CONFIDENTIAL - CareerBridge Platform Administrator Standard Operating Procedure

1. Admin Role Security:
The admin role grants administrative access to candidate records, system settings, question authoring, and platform analytics.
- Server-Side Role Enforcement: Client tokens claiming admin role must always be verified against public.users table (role = 'admin').
- Security Settings: The admin panel enables setting the default exam duration (default: 30 minutes), passing score threshold (default: 60%), and strict proctoring toggle.

2. Violation Review and Candidate Remediation:
- In cases where proctoring violations were caused by verified technical anomalies (hardware failure, browser crash), the administrator can reset an abandoned or terminated session from the Admin Candidate Detail page.
- Candidate audit logs and face detection violation logs must be retained for at least 90 days for compliance audits.`
  }
];

async function seed() {
  console.log('Seeding CareerBridge verified knowledge base across all technical domains...');
  for (const doc of verifiedDocuments) {
    try {
      console.log(`Ingesting "${doc.title}" (${doc.accessRole})...`);
      const res = await ingestDocument(doc);
      console.log(`Ingested ${doc.id}: ${res.totalChunks} chunks generated.`);
    } catch (err) {
      console.error(`Error ingesting ${doc.id}:`, err);
    }
  }
  console.log('Knowledge base seeding completed.');
  process.exit(0);
}

seed();
