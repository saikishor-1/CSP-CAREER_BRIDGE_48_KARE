-- Migration: 004_chatbot_rls.sql
-- Description: Creates a NOBYPASSRLS student-scoped reader role and PostgreSQL Row-Level Security (RLS)
-- policies for student assessment and learning plan isolation inside chatbot queries.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cb_student_rls') THEN
        CREATE ROLE cb_student_rls NOLOGIN NOBYPASSRLS;
    END IF;
    EXECUTE format('GRANT cb_student_rls TO %I', current_user);
END
$$;

GRANT USAGE ON SCHEMA public TO cb_student_rls;
GRANT SELECT ON public.exam_history, public.user_learning_plans, public.active_exam_sessions, public.rag_documents, public.rag_chunks TO cb_student_rls;

-- Enable RLS on student-scoped tables (table owner neondb_owner retains bypassrls so existing routes are unaffected)
ALTER TABLE public.exam_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_learning_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cb_student_exam_history_isolation ON public.exam_history;
CREATE POLICY cb_student_exam_history_isolation
ON public.exam_history
FOR SELECT
TO cb_student_rls
USING (
    user_id = NULLIF(current_setting('app.current_user_id', true), '')
    OR LOWER(user_id) = LOWER(NULLIF(current_setting('app.current_user_email', true), ''))
);

DROP POLICY IF EXISTS cb_student_learning_plan_isolation ON public.user_learning_plans;
CREATE POLICY cb_student_learning_plan_isolation
ON public.user_learning_plans
FOR SELECT
TO cb_student_rls
USING (
    user_id = NULLIF(current_setting('app.current_user_id', true), '')
);
