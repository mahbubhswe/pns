-- Number of plot owners, and the NOC (no-objection certificate) required from
-- associate members and from plots with more than one owner.
-- AlterTable
ALTER TABLE "User" ADD COLUMN "nocFile" TEXT,
ADD COLUMN "numberOfOwners" INTEGER NOT NULL DEFAULT 1;
