-- NurseGulf - the administrator's saved queries.
--
-- Paste these into the Supabase dashboard -> SQL Editor -> New query, then
-- press Save (Ctrl S) and name the snippet "NurseGulf admin". From then on it
-- is one click away. Nothing here is reachable from the website: the codes
-- table is revoked from every site visitor, and these run as the project owner.

-- 1. The numbers. Always returns one row, even on a brand new site.
--    His own account and every canary test account are left out of every count here, because a signup
--    number that starts at 1 because it is counting the owner tells him nothing. His row is reported
--    separately in owner_account so it is never a mystery.
--
--    TEST ACCOUNTS ARE EXCLUDED BY PATTERN, NOT BY ADDRESS (2 January 2027, main). The rule used to be
--    an exact list - his address and two canary addresses - and that list is exactly the kind of thing
--    that rots: the documented answer to a lost canary password is to make a NEW canary account, so the
--    next one would have landed inside a number he reads as students and nobody would have noticed,
--    because the number would still have looked plausible. So the rule is now the pattern:
--
--        any address whose local part contains "canary" is a test account
--
--    and the canary-creation step is required to use one. A canary cannot then exist inside a counted
--    number by accident. The predicate is written out in each query rather than wrapped in a function
--    because these run by hand in the dashboard, where a missing function is a broken query.
--    scripts/check-canary-exclusions.mjs fails if this file goes back to an address list.
select
  (select count(*) from public.profiles
     where email !~* '^[^@]*canary' and email <> 'apdullahhassan8@gmail.com')                                        as signups,
  (select count(*) from public.profiles
     where email !~* '^[^@]*canary' and email <> 'apdullahhassan8@gmail.com' and verified_at is not null)            as verified,
  (select count(*) from public.profiles
     where email !~* '^[^@]*canary' and email <> 'apdullahhassan8@gmail.com' and verified_at is null)                as waiting,
  (select count(*) from public.profiles
     where email !~* '^[^@]*canary' and email <> 'apdullahhassan8@gmail.com'
       and created_at >= now() - interval '1 day')                                      as last_24h,
  (select count(*) from public.profiles
     where email !~* '^[^@]*canary' and email <> 'apdullahhassan8@gmail.com'
       and created_at >= now() - interval '7 days')                                     as last_7d,
  (select count(*) from public.profiles
     where email = 'apdullahhassan8@gmail.com')                                         as owner_account,
  /* A null email never satisfies `not in (...)`, so every count above silently drops those rows.
     Reported here rather than filtered in, so the gap shows instead of disappearing. */
  (select count(*) from public.profiles where email is null)                           as rows_without_email;

-- 1b. WHAT THE CANARY PATTERN IS ACTUALLY EXCLUDING (main, 2 January 2027). Every count above drops any
--     address whose local part contains "canary". That is the right rule, and it has one failure mode: a
--     real signup whose address happens to contain the word would vanish from the numbers, and the
--     numbers would still look plausible. So this lists every match that is NOT from the two canary
--     domains. No rows is the normal, healthy answer. A row here is a person who needs counting, and
--     seeing them is the whole point - do not delete this query to tidy the file.
select created_at, full_name, email
from public.profiles
where email ~* '^[^@]*canary'
  and email !~* '@(nursegulf\.test|euploading\.com)$'
order by created_at desc;

-- 2. Who is waiting, newest first, with the code to send by hand.
--    One line per person: when they signed up, their name, email and phone,
--    the code, and when it stops working.
select
  p.created_at   as signed_up,
  p.full_name,
  p.email,
  p.phone,
  c.code,
  c.expires_at,
  c.attempts
from public.profiles p
left join public.signup_codes c
       on c.user_id = p.id
      and c.consumed_at is null
where p.verified_at is null
order by p.created_at desc;

-- 3. Mark someone verified by hand. Use this when you have sent the code, or
--    when someone has lost it and you have confirmed who they are another way.
--    Replace the address, then Run.
--
-- update public.profiles set verified_at = now() where email = 'person@example.com';

-- 4. Everyone, verified or not. This is the user list.
select
  p.created_at::date as signed_up,
  p.full_name,
  p.email,
  p.phone,
  p.verified_at,
  p.last_seen_at
from public.profiles p
order by p.created_at desc;

-- 5. Signups per day, last 30 days.
select date_trunc('day', created_at)::date as day, count(*) as signups
from public.profiles
where created_at >= now() - interval '30 days'
  and email !~* '^[^@]*canary' and email <> 'apdullahhassan8@gmail.com'
group by 1
order by 1 desc;

-- 6. Delete one account and everything attached to it (progress, codes and
--    the profile row all cascade).
--
-- delete from auth.users where email = 'person@example.com';

-- 7. Mint a lifetime activation code. Sixteen characters, single use, no expiry, bound to the
--    account that redeems it. The code comes back in the result grid, ONCE: copy it before you
--    close the tab. Minting is also on the site at /admin/, which shows it in a bigger box.
--
--    Replace the note with who it is for; the note is what the ledger shows you later.
select public.ng_mint_lifetime_code('Dr. example - ECU, 9 Dec') as minted;

-- 8. The ledger: every code, what it was minted for, and who spent it. This is the break-glass
--    query and it shows the FULL code, which /admin/ deliberately does not. Use it to answer
--    "which code did I send to this person", not to hand codes out.
select
  c.minted_at,
  c.code,
  c.minted_note        as minted_for,
  c.redeemed_at,
  p.email              as redeemed_by,
  c.revoked_at
from public.lifetime_codes c
left join public.profiles p on p.id = c.redeemed_by
order by c.minted_at desc;

-- 9. Withdraw a code that has not been used yet. A redeemed code is never withdrawn: the account
--    that holds it keeps lifetime access, and taking it back is a decision to make deliberately,
--    by hand, not with a one-line query.
--
-- update public.lifetime_codes set revoked_at = now()
--  where code = 'XXXX-XXXX-XXXX-XXXX' and redeemed_by is null;
