-- B1: assign privileged roles. Run once in the Supabase SQL editor, after the
-- migrations and after each person has created their account. See docs/MANUAL_STEPS.md.
update public.profiles p set role = 'coach'
from auth.users u
where p.id = u.id and lower(u.email) = 'gofit.fitnessapp@gmail.com';

-- Replace the placeholder with real addresses before running.
update public.profiles p set role = 'owner_test'
from auth.users u
where p.id = u.id and lower(u.email) in ('<OWNER_TEST_EMAILS>');

select u.email, p.role from public.profiles p join auth.users u on u.id = p.id where p.role <> 'member';
