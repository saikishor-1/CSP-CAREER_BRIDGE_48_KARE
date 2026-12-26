-- Migration Down: 001_rag_and_exam_lifecycle_down.sql
-- Description: Targeted decommission of RAG tables and indexes.
-- IMPORTANT: Never automatically drop exam-session tables without preserving audit history.

-- Step 1: Safely drop RAG chunk index and table
DROP INDEX IF EXISTS public.idx_rag_chunks_embedding_hnsw;
DROP INDEX IF EXISTS public.idx_rag_chunks_document_id;
DROP TABLE IF EXISTS public.rag_chunks;

-- Step 2: Safely drop RAG documents index and table
DROP INDEX IF EXISTS public.idx_rag_docs_retrieval;
DROP TABLE IF EXISTS public.rag_documents;

-- Step 3: Optional active exam sessions decommission
-- DO NOT drop active_exam_sessions if it contains valuable audit records.
-- To drop during clean test branch teardown only, uncomment the lines below:
-- DROP INDEX IF EXISTS public.idx_active_sessions_lookup;
-- DROP INDEX IF EXISTS public.idx_active_sessions_canonical_email;
-- DROP INDEX IF EXISTS public.idx_active_sessions_canonical_user;
-- DROP TABLE IF EXISTS public.active_exam_sessions;
