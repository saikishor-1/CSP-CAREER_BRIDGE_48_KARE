-- Migration Down: 002_learning_plans_down.sql
-- Description: Reversibly removes user_learning_plans table and indexes.

DROP INDEX IF EXISTS public.idx_user_learning_plans_user_email;
DROP INDEX IF EXISTS public.idx_user_learning_plans_user_selected;
DROP TABLE IF EXISTS public.user_learning_plans;
