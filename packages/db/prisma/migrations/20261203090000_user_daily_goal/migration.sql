-- The Path's daily goal (#172): the minutes a user chose to practise per day; null means "not
-- chosen yet". Expand only: a new nullable column the running API never reads.
ALTER TABLE "User" ADD COLUMN "dailyGoalMinutes" INTEGER;
