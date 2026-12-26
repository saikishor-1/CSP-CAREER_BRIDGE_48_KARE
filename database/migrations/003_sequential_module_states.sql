-- Migration: 003_sequential_module_states.sql
-- Description: Adds module_states JSONB column to track Available, In Progress, Completed, and topic checklist states per user and target role.

ALTER TABLE public.user_learning_plans
ADD COLUMN IF NOT EXISTS module_states JSONB NOT NULL DEFAULT '{}'::jsonb;
