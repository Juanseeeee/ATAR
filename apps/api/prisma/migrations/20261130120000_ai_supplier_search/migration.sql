-- Ubicacion de la empresa (localidad oficial con coordenadas) para ordenar
-- proveedores por cercania.
ALTER TABLE "Company" ADD COLUMN "province" TEXT,
ADD COLUMN "localityId" TEXT,
ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;

-- Precios "desde" que publica el vendedor (referencia, no cotizacion).
CREATE TABLE "SupplierReferencePrice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitPrice" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'ARS',
    "unit" TEXT NOT NULL DEFAULT 'unidad',
    "minQuantity" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierReferencePrice_pkey" PRIMARY KEY ("id")
);

-- Calificaciones de compradores a proveedoras.
CREATE TABLE "SupplierRating" (
    "id" TEXT NOT NULL,
    "supplierCompanyId" TEXT NOT NULL,
    "buyerCompanyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierRating_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SupplierReferencePrice_companyId_idx" ON "SupplierReferencePrice"("companyId");
CREATE INDEX "SupplierReferencePrice_category_idx" ON "SupplierReferencePrice"("category");
CREATE INDEX "SupplierRating_supplierCompanyId_idx" ON "SupplierRating"("supplierCompanyId");
CREATE UNIQUE INDEX "SupplierRating_supplierCompanyId_userId_key" ON "SupplierRating"("supplierCompanyId", "userId");

ALTER TABLE "SupplierReferencePrice" ADD CONSTRAINT "SupplierReferencePrice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupplierRating" ADD CONSTRAINT "SupplierRating_supplierCompanyId_fkey" FOREIGN KEY ("supplierCompanyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
