-- Local seed: one recruiter account and three fictional applicants. Local Supabase only.
-- Sign in: verify@kame-pick.test / verify-kame-pick-local

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  'a11ce000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'verify@kame-pick.test',
  extensions.crypt('verify-kame-pick-local', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Verify Recruiter","organization_name":"Verify Workspace"}',
  now(),
  now(),
  '', '', '', ''
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
VALUES (
  'a11ce000-0000-4000-8000-000000000001',
  'a11ce000-0000-4000-8000-000000000001',
  'a11ce000-0000-4000-8000-000000000001',
  'email',
  '{"sub":"a11ce000-0000-4000-8000-000000000001","email":"verify@kame-pick.test","email_verified":true}',
  now(),
  now(),
  now()
)
ON CONFLICT DO NOTHING;

INSERT INTO public.candidates (organization_id, slug, email, name, subject, received_at, email_text)
SELECT m.organization_id, c.slug, c.email, c.name, c.subject, c.received_at::timestamptz, c.email_text
FROM public.organization_members AS m
CROSS JOIN (
  VALUES
    (
      'ana-seed',
      'ana.seed@example.com',
      'Ana Seed',
      'Application: AI-Assisted Web Developer',
      '2026-11-02T09:00:00Z',
      'Fresh grad web developer from Pampanga, Philippines. I build React and TypeScript apps with Supabase and Node.js, use Git and GitHub daily, code in VS Code with Cursor and Claude Code, and I am available full-time.'
    ),
    (
      'ben-seed',
      'ben.seed@example.com',
      'Ben Seed',
      'Junior developer application',
      '2026-11-05T09:00:00Z',
      'Junior developer with 1 year of experience in JavaScript, HTML and CSS. I use Git and VS Code. Based in Metro Manila, Philippines.'
    ),
    (
      'carla-seed',
      'carla.seed@example.com',
      'Carla Seed',
      'Internship inquiry',
      '2026-11-09T09:00:00Z',
      'Looking for an internship. I am learning programming and enjoy design.'
    )
) AS c (slug, email, name, subject, received_at, email_text)
WHERE m.user_id = 'a11ce000-0000-4000-8000-000000000001'
ON CONFLICT (organization_id, slug) DO NOTHING;

INSERT INTO public.candidate_notes (organization_id, slug, status, starred, notes)
SELECT m.organization_id, 'ana-seed', 'shortlisted', true, 'Strong React and Supabase match.'
FROM public.organization_members AS m
WHERE m.user_id = 'a11ce000-0000-4000-8000-000000000001'
ON CONFLICT (organization_id, slug) DO NOTHING;
