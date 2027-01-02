-- Each to-do keeps its own copy of its category's checklist (and the "offer to put it on the website" setting),
-- taken when the to-do is made or moved to another category. Editing a category later only changes new to-dos.
-- NULL means no copy yet: the checklist is read from the category, as before.
ALTER TABLE todos
  ADD COLUMN IF NOT EXISTS checklist_def jsonb,
  ADD COLUMN IF NOT EXISTS publish_hint  boolean;

-- Freeze every existing to-do on its category's checklist as it is today.
UPDATE todos t
   SET checklist_def = c.checklist,
       publish_hint  = c.publish_hint
  FROM todo_categories c
 WHERE c.id = t.category_id
   AND t.checklist_def IS NULL;
