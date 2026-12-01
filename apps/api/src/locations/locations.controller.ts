import { Controller, Get, Query } from '@nestjs/common';
import { LocationsService } from './locations.service';

/** Buscador de localidades (publico: tambien lo usa el registro). */
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get('search')
  search(@Query('q') q?: string) {
    return this.locations.search(String(q ?? '').slice(0, 80));
  }
}
