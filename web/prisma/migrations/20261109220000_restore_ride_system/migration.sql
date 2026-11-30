-- Restore the ride system removed in b4b4f46: RideOffer + RideRequest models.
-- Fields match the tables created by 20251205174704_add_oauth_fields, which
-- the removal commit left behind in the database while deleting the models
-- from the schema. Everything here is IF NOT EXISTS so the migration applies
-- both on a database that still has those tables and on a fresh database
-- where the earlier migration already created them.

-- CreateTable
CREATE TABLE IF NOT EXISTS "RideOffer" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "departureTime" TIMESTAMP(3) NOT NULL,
    "vehicleType" TEXT NOT NULL,
    "vehicleModel" TEXT,
    "vehicleNumber" TEXT,
    "ac" BOOLEAN NOT NULL DEFAULT false,
    "driverName" TEXT,
    "contactNumber" TEXT,
    "seats" INTEGER NOT NULL,
    "seatsTaken" INTEGER NOT NULL DEFAULT 0,
    "price" DOUBLE PRECISION,
    "totalTripCost" DOUBLE PRECISION,
    "genderPref" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "originLat" DOUBLE PRECISION NOT NULL,
    "originLng" DOUBLE PRECISION NOT NULL,
    "destLat" DOUBLE PRECISION NOT NULL,
    "destLng" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RideOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "RideRequest" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "seats" INTEGER NOT NULL DEFAULT 1,
    "userName" TEXT,
    "otp" TEXT,
    "isBoarded" BOOLEAN NOT NULL DEFAULT false,
    "timerActivatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RideRequest_pkey" PRIMARY KEY ("id")
);

-- Column added after the original table was created (request expiry timer).
ALTER TABLE "RideRequest" ADD COLUMN IF NOT EXISTS "timerActivatedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RideOffer_departureTime_status_idx" ON "RideOffer"("departureTime", "status");
CREATE INDEX IF NOT EXISTS "RideOffer_hostId_idx" ON "RideOffer"("hostId");
CREATE INDEX IF NOT EXISTS "RideRequest_rideId_idx" ON "RideRequest"("rideId");
CREATE INDEX IF NOT EXISTS "RideRequest_requesterId_idx" ON "RideRequest"("requesterId");
CREATE UNIQUE INDEX IF NOT EXISTS "RideRequest_rideId_requesterId_key" ON "RideRequest"("rideId", "requesterId");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "RideOffer" ADD CONSTRAINT "RideOffer_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "RideRequest" ADD CONSTRAINT "RideRequest_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "RideOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "RideRequest" ADD CONSTRAINT "RideRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
