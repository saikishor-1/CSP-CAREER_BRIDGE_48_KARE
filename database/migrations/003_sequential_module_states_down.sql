-- Migration Down: 003_sequential_module_states_down.sql
-- Description: Safely removes module_states column without deleting learning plans or assessment audit data.

ALTER TABLE public.user_learning_plans
DROP COLUMN IF EXISTS module_states;
