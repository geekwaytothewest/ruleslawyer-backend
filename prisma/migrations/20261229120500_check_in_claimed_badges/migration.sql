-- Claiming a badge now checks it in, and door prizes go by checkedIn. Do the
-- same for badges that were claimed before this.
UPDATE "Attendee" SET "checkedIn" = true WHERE "userId" IS NOT NULL AND NOT "checkedIn";
