-- RLS bypass does not grant table privileges. Invitation reads, issuance and
-- revocation run through the server-only admin client after its admin guard.
-- Do not depend on the database owner's default table privileges.
GRANT SELECT, INSERT, UPDATE ON TABLE public.student_invites TO service_role;
