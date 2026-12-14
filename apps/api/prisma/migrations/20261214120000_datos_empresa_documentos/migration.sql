-- Datos de contacto de la empresa para los documentos PDF.
ALTER TABLE "Company" ADD COLUMN "address" TEXT,
ADD COLUMN "phone" TEXT,
ADD COLUMN "contactEmail" TEXT,
ADD COLUMN "website" TEXT;
