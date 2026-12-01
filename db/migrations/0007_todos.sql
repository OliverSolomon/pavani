-- To-dos. A category (for example "New property") has kinds (for Pavani: the Studio project
-- status Off-Plan, On-Going, Ready) and a checklist each new to-do of that kind must complete
-- before the listing is suggested for the website.
--
-- Who sees and changes what is enforced in lib/todos.ts and app/api/admin/todos:
--   a to-do:   its creator, its assignees, and (for a sub-task) the parent's creator and assignees;
--   a parent:  shown read-only to someone who only holds one of its sub-tasks, with only their sub-tasks.
-- Sub-tasks are one level deep; the trigger below makes that hold even if the API is bypassed.

CREATE TABLE todo_categories (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  color        text NOT NULL DEFAULT '#a8323c' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  icon         text NOT NULL DEFAULT 'tag',
  kinds        text[] NOT NULL DEFAULT '{}',
  checklist    jsonb NOT NULL DEFAULT '[]'::jsonb,
  publish_hint boolean NOT NULL DEFAULT false,
  sort         integer NOT NULL DEFAULT 0,
  created_by   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE todos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id      uuid REFERENCES todos (id) ON DELETE CASCADE,
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  notes          text NOT NULL DEFAULT '',
  category_id    uuid REFERENCES todo_categories (id) ON DELETE SET NULL,
  kind           text,
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  priority       text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  due_at         timestamptz,
  tags           text[] NOT NULL DEFAULT '{}',
  property_id    text,
  property_title text,
  deal_ref       text,
  checklist      jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort           integer NOT NULL DEFAULT 0,
  created_by     text NOT NULL CHECK (created_by = lower(created_by)),
  completed_by   text,
  completed_at   timestamptz,
  reminded_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX todos_parent_idx ON todos (parent_id);
CREATE INDEX todos_due_idx ON todos (status, due_at);
CREATE INDEX todos_created_by_idx ON todos (created_by);
CREATE INDEX todos_property_idx ON todos (property_id) WHERE property_id IS NOT NULL;

-- A sub-task's parent must itself be a top-level to-do.
CREATE FUNCTION todos_one_level() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND EXISTS (SELECT 1 FROM todos WHERE id = NEW.parent_id AND parent_id IS NOT NULL) THEN
    RAISE EXCEPTION 'A task cannot have its own tasks.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER todos_one_level BEFORE INSERT OR UPDATE OF parent_id ON todos
  FOR EACH ROW EXECUTE FUNCTION todos_one_level();

CREATE TABLE todo_assignees (
  todo_id     uuid NOT NULL REFERENCES todos (id) ON DELETE CASCADE,
  email       text NOT NULL CHECK (email = lower(email)),
  assigned_by text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (todo_id, email)
);
CREATE INDEX todo_assignees_email_idx ON todo_assignees (email);

-- One row per Nairobi day on which due reminders were sent. The scheduled job runs every 30 minutes;
-- claiming the day here makes the reminders go out once a day, never twice.
CREATE TABLE todo_reminder_runs (
  day       date PRIMARY KEY,
  ran_at    timestamptz NOT NULL DEFAULT now(),
  reminders integer NOT NULL DEFAULT 0
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON todo_categories, todos, todo_assignees TO pavani_app;
    GRANT SELECT, INSERT, UPDATE ON todo_reminder_runs TO pavani_app;
  END IF;
END $$;
