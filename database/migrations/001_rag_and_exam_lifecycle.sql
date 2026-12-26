-- Migration: 001_rag_and_exam_lifecycle.sql
-- Description: Sets up pgvector, active_exam_sessions lifecycle table, and RAG knowledge base tables.

-- 1. Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Active Exam Sessions (Server-Controlled Lifecycle & Audit)
CREATE TABLE IF NOT EXISTS public.active_exam_sessions (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(128) NOT NULL,
    user_email VARCHAR(255) NOT NULL,
    questions_count INTEGER NOT NULL,
    question_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    skills JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'staged' 
        CHECK (status IN ('staged', 'active', 'submitted', 'terminated', 'abandoned', 'expired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Concurrency Guards: Guarantees at most ONE concurrent active session per canonical user ID and email
CREATE UNIQUE INDEX IF NOT EXISTS idx_active_sessions_canonical_user 
ON public.active_exam_sessions (user_id) 
WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_active_sessions_canonical_email 
ON public.active_exam_sessions (LOWER(user_email)) 
WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_active_sessions_lookup 
ON public.active_exam_sessions (user_id, status, expires_at);

-- 3. RAG Documents Table
CREATE TABLE IF NOT EXISTS public.rag_documents (
    id VARCHAR(64) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'general',
    access_role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (access_role IN ('student', 'admin')),
    is_approved BOOLEAN NOT NULL DEFAULT false,
    is_deleted BOOLEAN NOT NULL DEFAULT false,
    version INTEGER NOT NULL DEFAULT 1,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rag_docs_retrieval 
ON public.rag_documents (is_approved, is_deleted, access_role);

-- 4. RAG Chunks Table with vector(384)
CREATE TABLE IF NOT EXISTS public.rag_chunks (
    id VARCHAR(64) PRIMARY KEY,
    document_id VARCHAR(64) NOT NULL REFERENCES public.rag_documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding vector(384) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rag_chunks_document_id 
ON public.rag_chunks (document_id);

-- Cosine Distance HNSW Index for vector search
CREATE INDEX IF NOT EXISTS idx_rag_chunks_embedding_hnsw 
ON public.rag_chunks USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);
