-- Correct Jio's Robotik operator ID from 16 to 3.
-- Production Order #16 completed successfully with operator_id=3.
-- A later request using operator_id=16 failed with "No active MyJio plan".
update public.operators
   set provider_code = '3'
 where code = 'jio' and category_id = 'mobile';
