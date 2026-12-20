-- Robotik account/plan diagnostics such as "No active MyJio plan" are
-- internal to our LAPU subscription, not customer-facing failure reasons.
-- Replace any already-stored copies with the safe message the live adapter now
-- returns. Order status, provider status and ledger/refund rows are untouched.
update public.orders
   set failure_reason = 'This operator is temporarily unavailable for recharges. Your money has been refunded.',
       provider_message = 'This operator is temporarily unavailable for recharges. Your money has been refunded.'
 where failure_reason ~* '(no active .{0,40}plan|operator plan|myjio plan|buy or renew|api plan)'
    or provider_message ~* '(no active .{0,40}plan|operator plan|myjio plan|buy or renew|api plan)';
