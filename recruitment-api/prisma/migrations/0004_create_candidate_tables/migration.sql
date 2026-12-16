-- CreateEnum
CREATE TYPE "CandidateStatus" AS ENUM ('new', 'in_progress', 'accepted', 'rejected');

-- CreateEnum
CREATE TYPE "LegacySyncStatus" AS ENUM ('pending', 'synced', 'failed');

-- CreateTable
CREATE TABLE "Candidate" (
    "id" SERIAL NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "consent_date" DATE NOT NULL,
    "years_of_experience" INTEGER,
    "recruiter_notes" TEXT,
    "status" "CandidateStatus" NOT NULL DEFAULT 'new',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateJobOffer" (
    "candidate_id" INTEGER NOT NULL,
    "job_offer_id" INTEGER NOT NULL,

    CONSTRAINT "CandidateJobOffer_pkey" PRIMARY KEY ("candidate_id","job_offer_id")
);

-- CreateTable
CREATE TABLE "LegacySync" (
    "candidate_id" INTEGER NOT NULL,
    "status" "LegacySyncStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "permanently_rejected" BOOLEAN NOT NULL DEFAULT false,
    "next_attempt_at" TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP,
    "lease_expires_at" TIMESTAMPTZ(3),

    CONSTRAINT "LegacySync_pkey" PRIMARY KEY ("candidate_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Candidate_email_key" ON "Candidate"("email");

-- CreateIndex
CREATE INDEX "Candidate_created_at_id_idx" ON "Candidate"("created_at", "id");

-- CreateIndex
CREATE INDEX "CandidateJobOffer_job_offer_id_idx" ON "CandidateJobOffer"("job_offer_id");

-- CreateIndex
CREATE INDEX "LegacySync_status_next_attempt_at_idx" ON "LegacySync"("status", "next_attempt_at");

-- AddForeignKey
ALTER TABLE "CandidateJobOffer" ADD CONSTRAINT "CandidateJobOffer_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "Candidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateJobOffer" ADD CONSTRAINT "CandidateJobOffer_job_offer_id_fkey" FOREIGN KEY ("job_offer_id") REFERENCES "JobOffer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LegacySync" ADD CONSTRAINT "LegacySync_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "Candidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Email uniqueness ignores letter case: only lowercase values are accepted.
ALTER TABLE "Candidate" ADD CONSTRAINT "Candidate_email_lowercase_check" CHECK ("email" = lower("email"));
