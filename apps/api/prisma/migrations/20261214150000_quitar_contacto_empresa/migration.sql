-- Telefono, mail y web no se imprimen en los documentos: el contacto entre
-- empresas va por ATAR. Queda solo la direccion fiscal.
ALTER TABLE "Company" DROP COLUMN "phone",
DROP COLUMN "contactEmail",
DROP COLUMN "website";
