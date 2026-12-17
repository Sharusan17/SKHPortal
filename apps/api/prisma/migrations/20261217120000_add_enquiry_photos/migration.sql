-- Photos customers attach to an enquiry (valuation requests). Private: read only by the dealer kit.
CREATE TABLE "EnquiryPhoto" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enquiryId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "EnquiryPhoto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EnquiryPhoto_enquiryId_idx" ON "EnquiryPhoto"("enquiryId");

ALTER TABLE "EnquiryPhoto" ADD CONSTRAINT "EnquiryPhoto_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "Enquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
