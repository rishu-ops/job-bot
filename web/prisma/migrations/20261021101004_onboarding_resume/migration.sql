-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "description" TEXT,
ADD COLUMN     "min_salary_lpa" DOUBLE PRECISION,
ADD COLUMN     "resume_file_name" TEXT,
ADD COLUMN     "resume_text" TEXT,
ADD COLUMN     "work_modes" TEXT[] DEFAULT ARRAY['onsite', 'hybrid', 'remote']::TEXT[];
