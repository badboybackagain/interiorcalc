BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "interior_calculator";
SET LOCAL search_path TO interior_calculator, extensions, public;

-- CreateEnum
CREATE TYPE "Origin" AS ENUM ('RESEARCH', 'DEMO', 'CLIENT');

-- CreateEnum
CREATE TYPE "RateStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');

-- CreateEnum
CREATE TYPE "Strategy" AS ENUM ('APPROVED_WORK_RATE', 'COMPONENT_RATE', 'BOM_COST_PLUS');

-- CreateEnum
CREATE TYPE "Purpose" AS ENUM ('FINISHED_WORK', 'MATERIAL_PURCHASE', 'MATERIAL_CONTRIBUTION', 'LABOUR', 'INSTALLATION', 'ACCESSORY', 'SERVICE');

-- CreateTable
CREATE TABLE "PropertyType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PropertyType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoomType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "RoomType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "WorkCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Work" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "categoryId" TEXT NOT NULL,

    CONSTRAINT "Work_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Formula" (
    "id" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,

    CONSTRAINT "Formula_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkConfiguration" (
    "id" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "reference" JSONB NOT NULL,

    CONSTRAINT "WorkConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "MaterialCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Material" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "brandId" TEXT,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "origin" "Origin" NOT NULL,
    "provenance" JSONB,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialVariant" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "grade" TEXT,
    "purchaseUnit" TEXT,
    "specifications" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "MaterialVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contract" JSONB NOT NULL,

    CONSTRAINT "MaterialRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialRoleBinding" (
    "roleId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "origin" "Origin" NOT NULL,
    "approvedBy" TEXT,
    "evidence" JSONB,

    CONSTRAINT "MaterialRoleBinding_pkey" PRIMARY KEY ("roleId","variantId")
);

-- CreateTable
CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "configurationId" TEXT,
    "formulaId" TEXT NOT NULL,
    "variantCode" TEXT NOT NULL,
    "materialId" TEXT,
    "finishId" TEXT,
    "name" TEXT NOT NULL,
    "strategy" "Strategy" NOT NULL,
    "purpose" "Purpose" NOT NULL,
    "required" TEXT[],
    "publicInclusions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "includes" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "origin" "Origin" NOT NULL,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rate" (
    "id" TEXT NOT NULL,
    "offerId" TEXT,
    "materialId" TEXT,
    "purpose" "Purpose" NOT NULL,
    "strategy" "Strategy",
    "resourceId" TEXT,

    CONSTRAINT "Rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateRevision" (
    "id" TEXT NOT NULL,
    "rateId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "amount" DECIMAL(20,6) NOT NULL,
    "unit" TEXT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "taxBasis" TEXT NOT NULL DEFAULT 'exclusive',
    "status" "RateStatus" NOT NULL DEFAULT 'DRAFT',
    "origin" "Origin" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "approvedBy" TEXT,
    "approvedOn" DATE,
    "approvalEvidence" TEXT,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "includes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "provenance" JSONB,

    CONSTRAINT "RateRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateDependency" (
    "derivedId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,

    CONSTRAINT "RateDependency_pkey" PRIMARY KEY ("derivedId","sourceId")
);

-- CreateTable
CREATE TABLE "PricingRecipe" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,

    CONSTRAINT "PricingRecipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PricingRecipeTerm" (
    "recipeId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "rateCode" TEXT NOT NULL,
    "purpose" "Purpose" NOT NULL,
    "quantity" DECIMAL(20,8) NOT NULL,
    "unit" TEXT NOT NULL,

    CONSTRAINT "PricingRecipeTerm_pkey" PRIMARY KEY ("recipeId","resourceId")
);

-- CreateTable
CREATE TABLE "ConstructionProfile" (
    "id" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "formulaId" TEXT,

    CONSTRAINT "ConstructionProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConstructionProfileRevision" (
    "profileId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "origin" "Origin" NOT NULL,
    "approvedBy" TEXT,

    CONSTRAINT "ConstructionProfileRevision_pkey" PRIMARY KEY ("profileId","revision")
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "ownerId" UUID,
    "propertyTypeId" TEXT NOT NULL,
    "origin" "Origin" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "commercial" JSONB NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectRoom" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "ProjectRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkAsset" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "fabrication" JSONB,

    CONSTRAINT "WorkAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetOffer" (
    "assetId" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,

    CONSTRAINT "AssetOffer_pkey" PRIMARY KEY ("assetId","offerId")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationSnapshot" (
    "quoteId" TEXT NOT NULL,
    "engineVersion" TEXT NOT NULL,
    "frozen" JSONB NOT NULL,

    CONSTRAINT "QuotationSnapshot_pkey" PRIMARY KEY ("quoteId")
);

-- CreateTable
CREATE TABLE "QuotationLine" (
    "quoteId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "rateRevisionId" TEXT NOT NULL,
    "detail" JSONB NOT NULL,

    CONSTRAINT "QuotationLine_pkey" PRIMARY KEY ("quoteId","lineId")
);

-- CreateTable
CREATE TABLE "QuotationStatusEvent" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "actorId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationStatusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Admin" (
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Admin_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "detail" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "Work_categoryId_idx" ON "Work"("categoryId");

-- CreateIndex
CREATE INDEX "WorkConfiguration_roomTypeId_workId_idx" ON "WorkConfiguration"("roomTypeId", "workId");

-- CreateIndex
CREATE INDEX "Material_categoryId_active_idx" ON "Material"("categoryId", "active");

-- CreateIndex
CREATE INDEX "MaterialVariant_materialId_idx" ON "MaterialVariant"("materialId");

-- CreateIndex
CREATE INDEX "Offer_workId_active_idx" ON "Offer"("workId", "active");

-- CreateIndex
CREATE INDEX "Rate_offerId_purpose_idx" ON "Rate"("offerId", "purpose");

-- CreateIndex
CREATE INDEX "Rate_materialId_purpose_idx" ON "Rate"("materialId", "purpose");

-- CreateIndex
CREATE INDEX "RateRevision_rateId_status_effectiveFrom_effectiveTo_idx" ON "RateRevision"("rateId", "status", "effectiveFrom", "effectiveTo");

-- CreateIndex
CREATE UNIQUE INDEX "RateRevision_rateId_revision_key" ON "RateRevision"("rateId", "revision");

-- CreateIndex
CREATE INDEX "RateDependency_sourceId_idx" ON "RateDependency"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "PricingRecipe_offerId_revision_key" ON "PricingRecipe"("offerId", "revision");

-- CreateIndex
CREATE INDEX "PricingRecipeTerm_rateCode_idx" ON "PricingRecipeTerm"("rateCode");

-- CreateIndex
CREATE INDEX "Project_ownerId_idx" ON "Project"("ownerId");

-- CreateIndex
CREATE INDEX "ProjectRoom_projectId_idx" ON "ProjectRoom"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkAsset_roomId_scopeKey_key" ON "WorkAsset"("roomId", "scopeKey");

-- CreateIndex
CREATE INDEX "Quotation_projectId_createdAt_idx" ON "Quotation"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "QuotationStatusEvent_quoteId_createdAt_idx" ON "QuotationStatusEvent"("quoteId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_targetId_createdAt_idx" ON "AuditEvent"("targetId", "createdAt");

-- AddForeignKey
ALTER TABLE "Work" ADD CONSTRAINT "Work_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "WorkCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkConfiguration" ADD CONSTRAINT "WorkConfiguration_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkConfiguration" ADD CONSTRAINT "WorkConfiguration_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "MaterialCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialVariant" ADD CONSTRAINT "MaterialVariant_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialRoleBinding" ADD CONSTRAINT "MaterialRoleBinding_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "MaterialRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialRoleBinding" ADD CONSTRAINT "MaterialRoleBinding_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "MaterialVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_configurationId_fkey" FOREIGN KEY ("configurationId") REFERENCES "WorkConfiguration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_formulaId_fkey" FOREIGN KEY ("formulaId") REFERENCES "Formula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "MaterialVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_finishId_fkey" FOREIGN KEY ("finishId") REFERENCES "MaterialVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rate" ADD CONSTRAINT "Rate_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rate" ADD CONSTRAINT "Rate_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "MaterialVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateRevision" ADD CONSTRAINT "RateRevision_rateId_fkey" FOREIGN KEY ("rateId") REFERENCES "Rate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateDependency" ADD CONSTRAINT "RateDependency_derivedId_fkey" FOREIGN KEY ("derivedId") REFERENCES "RateRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateDependency" ADD CONSTRAINT "RateDependency_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "RateRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PricingRecipe" ADD CONSTRAINT "PricingRecipe_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PricingRecipeTerm" ADD CONSTRAINT "PricingRecipeTerm_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "PricingRecipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConstructionProfile" ADD CONSTRAINT "ConstructionProfile_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConstructionProfile" ADD CONSTRAINT "ConstructionProfile_formulaId_fkey" FOREIGN KEY ("formulaId") REFERENCES "Formula"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConstructionProfileRevision" ADD CONSTRAINT "ConstructionProfileRevision_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ConstructionProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_propertyTypeId_fkey" FOREIGN KEY ("propertyTypeId") REFERENCES "PropertyType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectRoom" ADD CONSTRAINT "ProjectRoom_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectRoom" ADD CONSTRAINT "ProjectRoom_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkAsset" ADD CONSTRAINT "WorkAsset_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "ProjectRoom"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetOffer" ADD CONSTRAINT "AssetOffer_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "WorkAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetOffer" ADD CONSTRAINT "AssetOffer_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationSnapshot" ADD CONSTRAINT "QuotationSnapshot_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLine" ADD CONSTRAINT "QuotationLine_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLine" ADD CONSTRAINT "QuotationLine_rateRevisionId_fkey" FOREIGN KEY ("rateRevisionId") REFERENCES "RateRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationStatusEvent" ADD CONSTRAINT "QuotationStatusEvent_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep runtime access inside the application schema.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA interior_calculator;
SELECT set_config(
  'search_path',
  format('interior_calculator, %I, extensions, public',
    (SELECT nspname FROM pg_extension JOIN pg_namespace ON extnamespace = pg_namespace.oid WHERE extname = 'btree_gist')),
  true
);

ALTER TABLE "RateRevision"
  ADD CONSTRAINT "rate_nonnegative" CHECK ("amount" >= 0 AND "revision" > 0),
  ADD CONSTRAINT "rate_effective_period" CHECK ("effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom"),
  ADD CONSTRAINT "rate_publication_evidence" CHECK (
    "status" <> 'PUBLISHED' OR
    ("origin" <> 'RESEARCH' AND "approvedOn" IS NOT NULL AND "approvedOn" <= "effectiveFrom"
      AND length(coalesce("approvedBy", '')) > 0 AND length(coalesce("approvalEvidence", '')) > 0)
  ),
  ADD CONSTRAINT "rate_no_overlapping_publications" EXCLUDE USING gist
    ("rateId" WITH =, daterange("effectiveFrom", "effectiveTo", '[)') WITH &&)
    WHERE ("status" = 'PUBLISHED' AND "active");

CREATE UNIQUE INDEX "Rate_offer_selling_identity" ON "Rate" ("offerId")
  WHERE "strategy" IN ('APPROVED_WORK_RATE', 'COMPONENT_RATE');

ALTER TABLE "PricingRecipeTerm"
  ADD CONSTRAINT "recipe_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "recipe_rate_identity_fkey" FOREIGN KEY ("rateCode") REFERENCES "Rate" ("id") ON DELETE RESTRICT;

ALTER TABLE "WorkAsset" ADD CONSTRAINT "work_asset_scope_present" CHECK (length(trim("scopeKey")) > 0);
ALTER TABLE "Project" ADD CONSTRAINT "client_project_owner" CHECK ("origin" <> 'CLIENT' OR "ownerId" IS NOT NULL);

CREATE FUNCTION protect_frozen_quote() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  RAISE EXCEPTION 'Historical quotation data is immutable';
END;
$function$;

CREATE TRIGGER "QuotationSnapshot_immutable"
  BEFORE UPDATE OR DELETE ON "QuotationSnapshot"
  FOR EACH ROW EXECUTE FUNCTION protect_frozen_quote();

CREATE TRIGGER "QuotationLine_immutable"
  BEFORE UPDATE OR DELETE ON "QuotationLine"
  FOR EACH ROW EXECUTE FUNCTION protect_frozen_quote();

CREATE FUNCTION protect_published_rate() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Published price revisions may not be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."status" <> 'DRAFT' AND (
    (to_jsonb(NEW) - ARRAY['effectiveTo', 'active', 'status']) IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['effectiveTo', 'active', 'status']) OR NEW."status" = 'DRAFT'
  ) THEN
    RAISE EXCEPTION 'Published rate details require a new revision';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER "RateRevision_protect_history"
  BEFORE UPDATE OR DELETE ON "RateRevision"
  FOR EACH ROW EXECUTE FUNCTION protect_published_rate();

CREATE FUNCTION protect_priced_binding() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF TG_TABLE_NAME = 'Offer' THEN
    IF (to_jsonb(NEW) - ARRAY['active', 'name']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['active', 'name']) AND
       EXISTS (SELECT 1 FROM "Rate" WHERE "offerId" = OLD.id) THEN
      RAISE EXCEPTION 'A priced offer binding requires a new offer';
    END IF;
  ELSIF NEW IS DISTINCT FROM OLD AND
        EXISTS (SELECT 1 FROM "RateRevision" WHERE "rateId" = OLD.id) THEN
    RAISE EXCEPTION 'A versioned rate binding requires a new identity';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER "Offer_protect_binding" BEFORE UPDATE ON "Offer"
  FOR EACH ROW EXECUTE FUNCTION protect_priced_binding();
CREATE TRIGGER "Rate_protect_binding" BEFORE UPDATE ON "Rate"
  FOR EACH ROW EXECUTE FUNCTION protect_priced_binding();

COMMIT;

