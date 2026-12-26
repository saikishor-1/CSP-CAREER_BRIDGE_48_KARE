-- Migration Down: 004_chatbot_rls_down.sql
-- Description: Cleanly disables RLS policies created in 004_chatbot_rls.sql.

DROP POLICY IF EXISTS cb_student_learning_plan_isolation ON public.user_learning_plans;
DROP POLICY IF EXISTS cb_student_exam_history_isolation ON public.exam_history;

ALTER TABLE public.user_learning_plans DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_history DISABLE ROW LEVEL SECURITY;
