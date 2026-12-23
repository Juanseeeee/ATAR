import { Module } from '@nestjs/common';
import { ArcaController } from './arca.controller';
import { ArcaService } from './arca.service';
import { CompanyTaxService } from './company-tax.service';

@Module({
  controllers: [ArcaController],
  providers: [ArcaService, CompanyTaxService],
  exports: [ArcaService, CompanyTaxService],
})
export class ArcaModule {}
