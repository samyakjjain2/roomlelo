import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateSearchAlertRequestSchema } from '@roomrenter/contracts';
import { CurrentUser } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/token.util';
import { EngagementService } from './engagement.service';

@ApiTags('saved')
@Controller('saved')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SavedController {
  constructor(private readonly service: EngagementService) {}

  @Get()
  @ApiOperation({ summary: 'Get authenticated user saved shortlist' })
  list(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listSaved(user.sub);
  }

  @Get('ids')
  @ApiOperation({ summary: 'Get saved listing IDs for quick heart state hydration' })
  async ids(@CurrentUser() user: AccessTokenPayload) {
    return { ids: await this.service.getSavedIds(user.sub) };
  }

  @Post(':listingId/toggle')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Save or unsave a listing' })
  toggle(@CurrentUser() user: AccessTokenPayload, @Param('listingId') listingId: string) {
    return this.service.toggleSaved(user.sub, listingId);
  }
}

@ApiTags('alerts')
@Controller('alerts')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AlertsController {
  constructor(private readonly service: EngagementService) {}

  @Get()
  @ApiOperation({ summary: 'List user new-listing & price-drop alerts' })
  list(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listAlerts(user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new WhatsApp / in-app listing alert' })
  create(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const parsed = CreateSearchAlertRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Invalid alert payload',
      });
    }
    return this.service.createAlert(user.sub, parsed.data);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a saved search alert' })
  remove(@CurrentUser() user: AccessTokenPayload, @Param('id') id: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException({
        code: 'INVALID_ALERT_ID',
        message: 'Alert id must be a valid UUID.',
      });
    }
    return this.service.deleteAlert(user.sub, id);
  }
}

@ApiTags('localities')
@Controller('localities')
export class LocalitiesController {
  constructor(private readonly service: EngagementService) {}

  @Get()
  @ApiOperation({ summary: 'List all SEO locality hubs with listing counts & median rent' })
  listAll() {
    return this.service.listLocalities();
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Get SEO aggregate data & listings for a locality hub' })
  getOne(@Param('slug') slug: string) {
    return this.service.getLocalityPage(slug);
  }
}
