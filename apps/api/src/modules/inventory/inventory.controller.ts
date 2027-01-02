import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateListingWizardRequestSchema,
  UpdateListingStatusRequestSchema,
} from '@roomrenter/contracts';
import { CurrentUser, Roles } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import {
  resolveJwtAccessSecret,
  verifyAccessJwt,
  type AccessTokenPayload,
} from '../auth/token.util';
import { MediaService } from '../media/media.service';
import { InventoryStore } from './inventory.store';

function isAdminUser(user: AccessTokenPayload): boolean {
  return user.roles.includes('admin') || user.roles.includes('trust_safety');
}

@ApiTags('inventory')
@Controller('listings')
export class InventoryController {
  constructor(
    private readonly store: InventoryStore,
    private readonly mediaService: MediaService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List public active Rooms & Flats' })
  listPublic() {
    return this.store.listPublicActive();
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('landlord', 'partner_broker', 'admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get listings owned by current landlord (or all for admin)' })
  listMine(@CurrentUser() user: AccessTokenPayload) {
    const items = this.store.listByOwner(user.sub, isAdminUser(user));
    const activeCount = items.filter((i) => i.status === 'active_verified').length;
    const staleCount = items.filter((i) => i.status === 'stale_warning' || i.status === 'auto_paused').length;
    const avgFreshness = items.length
      ? Math.round(items.reduce((acc, i) => acc + i.freshnessScore, 0) / items.length)
      : 0;
    return {
      stats: {
        total: items.length,
        activeVerified: activeCount,
        staleCount,
        avgFreshnessScore: avgFreshness,
      },
      items,
    };
  }

  @Post('wizard')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('landlord', 'partner_broker', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: '60-sec wizard: create Property -> Unit -> optional Room -> Listing atomically' })
  async createWizard(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const parsed = CreateListingWizardRequestSchema.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: first ? `${first.path.join('.') || 'body'}: ${first.message}` : 'Invalid listing payload',
      });
    }
    const listingId = randomUUID();
    const previewMedia = this.mediaService.getOwnedAssets(parsed.data.mediaAssetIds, user.sub);
    const created = await this.store.createFromWizard(user.sub, parsed.data, previewMedia, listingId);
    if (parsed.data.mediaAssetIds.length > 0) {
      const persistedMedia = await this.mediaService.attachToListing(
        parsed.data.mediaAssetIds,
        user.sub,
        listingId,
      );
      created.media = persistedMedia;
    }
    return created;
  }

  @Get(':idOrSlug')
  @ApiOperation({ summary: 'Get single listing details by ID or SEO slug' })
  getOne(
    @Param('idOrSlug') idOrSlug: string,
    @Headers('authorization') authHeader?: string,
  ) {
    const listing = this.store.findByIdOrSlug(idOrSlug);
    const isPublic =
      listing.status === 'active_verified' ||
      listing.status === 'stale_warning' ||
      listing.status === 'reserved';
    if (isPublic) return listing;

    const bearerMatch = authHeader?.match(/^\s*Bearer\s+(\S+)\s*$/i);
    const rawToken = bearerMatch?.[1] ?? '';
    const viewer = rawToken
      ? verifyAccessJwt(rawToken, resolveJwtAccessSecret(this.config.get<string>('JWT_ACCESS_SECRET')))
      : null;
    if (viewer && (isAdminUser(viewer) || viewer.sub === listing.ownerId)) {
      return listing;
    }
    throw new NotFoundException({ code: 'LISTING_NOT_FOUND', message: 'Listing not found' });
  }

  @Post(':id/confirm-availability')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('landlord', 'partner_broker', 'admin')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '1-tap Still Available: reset freshness to 100 and reactivate stale listings' })
  confirmAvailability(@Param('id') id: string, @CurrentUser() user: AccessTokenPayload) {
    return this.store.confirmAvailability(id, user.sub, isAdminUser(user));
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('landlord', 'partner_broker', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Pause, mark occupied, delist, or submit a listing' })
  updateStatus(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ) {
    const parsed = UpdateListingStatusRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Invalid status',
      });
    }
    return this.store.updateStatus(id, parsed.data.status, user.sub, isAdminUser(user));
  }

  @Post(':id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('landlord', 'admin', 'trust_safety')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve pending listing to active_verified (admin in prod; dev fast-track enabled)' })
  approve(@Param('id') id: string, @CurrentUser() user: AccessTokenPayload) {
    const devSelfApprove =
      process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_SELF_APPROVE === 'true';
    if (!devSelfApprove && !isAdminUser(user)) {
      throw new ForbiddenException({
        code: 'APPROVAL_REQUIRES_ADMIN',
        message: 'Only Trust & Safety admins can approve listings.',
      });
    }
    const listing = this.store.findByIdOrSlug(id);
    if (!isAdminUser(user) && listing.ownerId !== user.sub) {
      throw new ForbiddenException({
        code: 'APPROVAL_FORBIDDEN',
        message: 'You can only approve your own listing in development mode.',
      });
    }
    if (listing.status === 'reserved' || listing.status === 'occupied') {
      throw new BadRequestException({
        code: 'INVALID_APPROVAL_STATE',
        message: `Cannot approve listing while status is "${listing.status}".`,
      });
    }
    return this.store.approve(id);
  }
}
