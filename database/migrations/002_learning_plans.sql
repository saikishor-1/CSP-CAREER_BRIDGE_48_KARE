-- Migration: 002_learning_plans.sql
-- Description: Stores per-user, per-role personalized learning plans, selected role state, and separate progress.

CREATE TABLE IF NOT EXISTS public.user_learning_plans (
    id VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(128) NOT NULL,
    user_email VARCHAR(255) NOT NULL,
    exam_id VARCHAR(128),
    target_role VARCHAR(100) NOT NULL,
    readiness_percent INTEGER NOT NULL DEFAULT 0,
    readiness_level VARCHAR(50) NOT NULL DEFAULT 'Needs Work',
    plan_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    completed_modules JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_selected BOOLEAN NOT NULL DEFAULT false,
    generated_by VARCHAR(50) NOT NULL DEFAULT 'dynamic',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, target_role)
);

CREATE INDEX IF NOT EXISTS idx_user_learning_plans_user_selected
ON public.user_learning_plans (user_id, is_selected);

CREATE INDEX IF NOT EXISTS idx_user_learning_plans_user_email
ON public.user_learning_plans (LOWER(user_email), target_role);
