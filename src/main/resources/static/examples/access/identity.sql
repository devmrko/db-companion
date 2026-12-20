-- Check in the external tool's own ADB session after establishing end-user context.
-- Compare locally with the authenticated subject. Export only the match flag.
select json_value(ora_end_user_context.username, '$' returning varchar2(128)) as end_user
from dual;
