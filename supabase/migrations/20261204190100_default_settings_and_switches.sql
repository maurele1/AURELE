-- Default platform settings and feature switches (docs/07-feature-switches.md).
-- Applied in every environment, production included. A missing switch key is
-- treated as "not enabled" by the server; a failed lookup denies the action.

insert into public.platform_settings (key, value) values
  ('min_age_live', '13'::jsonb)
on conflict (key) do nothing;

insert into public.feature_switches (key, enabled, is_sensitive) values
  ('access.private_testing',          true,  true),
  ('app.tutoring',                    true,  true),
  ('app.signup',                      true,  true),
  ('audience.child_10_12',            false, true),   -- locked (check constraint)
  ('audience.teen_13_17',             false, true),
  ('audience.adult',                  true,  true),
  ('country.US',                      true,  true),
  ('language.en',                     true,  false),
  ('upload.photo',                    true,  false),
  ('upload.pdf',                      true,  false),
  ('mode.tutor',                      true,  false),
  ('mode.quiz_me',                    true,  false),
  ('mode.check_writing',              false, false),
  ('mode.walk_through',               false, false),
  ('mode.devils_advocate',            false, false),
  ('mode.spot_the_mistake',           false, false),
  ('mode.study_plan',                 false, false),
  ('provider.anthropic.tutor',               true, true),
  ('provider.anthropic.classify_grade',      true, true),
  ('provider.anthropic.solve',               true, true),
  ('provider.anthropic.leak_guard',          true, true),
  ('provider.anthropic.extract',             true, true),
  ('provider.anthropic.generate_problem',    true, true),
  ('provider.anthropic.understanding_check', true, true)
on conflict (key) do nothing;
