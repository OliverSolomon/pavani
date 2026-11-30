-- Questionnaires and review forms: built in the admin, answered on the public site.
CREATE TABLE IF NOT EXISTS forms (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug           text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,80}$'),
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 150),
  description    text NOT NULL DEFAULT '',
  kind           text NOT NULL DEFAULT 'Survey',
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  questions      jsonb NOT NULL DEFAULT '[]'::jsonb,
  settings       jsonb NOT NULL DEFAULT '{}'::jsonb,
  property_slug  text,
  property_title text,
  created_by     text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS form_responses (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id    uuid NOT NULL REFERENCES forms (id) ON DELETE CASCADE,
  answers    jsonb NOT NULL DEFAULT '{}'::jsonb,
  name       text,
  email      text,
  phone      text,
  score      numeric(3, 1),
  status     text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'actioned', 'archived')),
  lead_id    uuid REFERENCES leads (id) ON DELETE SET NULL,
  note       text,
  source     text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS form_responses_form_idx ON form_responses (form_id, created_at DESC);

-- Every link name a form has used, current and past. The primary key keeps a name with one form
-- for good, so a renamed form's old links redirect to it and never open someone else's form.
CREATE TABLE IF NOT EXISTS form_slugs (
  slug       text PRIMARY KEY CHECK (slug ~ '^[a-z0-9-]{3,80}$'),
  -- Deferred so a new form can claim its name and be inserted in the same transaction.
  form_id    uuid NOT NULL REFERENCES forms (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS form_slugs_form_idx ON form_slugs (form_id);

-- The website reads forms and writes responses; staff edit both through the admin.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON forms, form_responses, form_slugs FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON forms, form_responses, form_slugs TO pavani_app;
  END IF;
END $$;
