import fs from 'node:fs';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  PayloadTooLargeException,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CompleteMediaRequestSchema,
  PresignMediaRequestSchema,
} from '@roomrenter/contracts';
import { CurrentUser } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  resolveJwtAccessSecret,
  verifyAccessJwt,
  type AccessTokenPayload,
} from '../auth/token.util';
import { MediaService } from './media.service';

const MAX_RAW_UPLOAD_BYTES = 26 * 1024 * 1024;

interface RawBodyRequest {
  body?: unknown;
  on: (event: string, listener: (chunk?: Buffer) => void) => void;
  destroy?: () => void;
}

interface HttpResponse {
  headersSent?: boolean;
  setHeader: (key: string, val: string) => void;
  status: (code: number) => HttpResponse;
  send: (body: unknown) => void;
  end: () => void;
  on?: (event: string, listener: () => void) => void;
}

async function readBinaryBody(req: RawBodyRequest): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.byteLength > MAX_RAW_UPLOAD_BYTES) {
      throw new PayloadTooLargeException({
        code: 'UPLOAD_TOO_LARGE',
        message: 'Upload exceeds maximum allowed size (25 MB).',
      });
    }
    return req.body;
  }
  // If Express JSON/urlencoded parser already consumed the stream, fail fast instead of hanging forever
  if (req.body !== undefined && typeof req.body === 'object' && req.body !== null) {
    throw new UnsupportedMediaTypeException({
      code: 'UNSUPPORTED_UPLOAD_CONTENT_TYPE',
      message: 'Send raw image/video bytes with an image/* or video/* Content-Type.',
    });
  }
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk?: Buffer) => {
      if (aborted || !chunk) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > MAX_RAW_UPLOAD_BYTES) {
        aborted = true;
        chunks.length = 0;
        req.destroy?.();
        reject(
          new PayloadTooLargeException({
            code: 'UPLOAD_TOO_LARGE',
            message: 'Upload exceeds maximum allowed size (25 MB).',
          }),
        );
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err?: Buffer) => {
      if (!aborted) reject(err);
    });
  });
}

@ApiTags('media')
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('presign')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create presigned upload slot (local disk in dev / R2 in prod)' })
  presign(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const parsed = PresignMediaRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Invalid media metadata',
      });
    }
    return this.mediaService.presign(user.sub, parsed.data);
  }

  @Put('upload/:assetId')
  @ApiOperation({ summary: 'Binary PUT endpoint matching R2/S3 presigned URL contract' })
  async uploadBinary(
    @Param('assetId') assetId: string,
    @Query('token') token: string,
    @Req() req: RawBodyRequest,
  ) {
    const buffer = await readBinaryBody(req);
    return this.mediaService.receiveBinaryUpload(assetId, token ?? '', buffer);
  }

  @Post(':assetId/complete')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Finalize uploaded asset and run duplicate hash check' })
  complete(
    @CurrentUser() user: AccessTokenPayload,
    @Param('assetId') assetId: string,
    @Body() body: unknown,
  ) {
    const parsed = CompleteMediaRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Invalid completion body',
      });
    }
    return this.mediaService.complete(user.sub, assetId, parsed.data);
  }

  @Get('file/:assetId')
  @ApiOperation({ summary: 'Stream uploaded media file (supports HTTP Range / 206 Partial Content)' })
  streamFile(
    @Param('assetId') assetId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Headers('authorization') authHeader: string | undefined,
    @Res() res: HttpResponse & NodeJS.WritableStream,
  ) {
    const bearerMatch = authHeader?.match(/^\s*Bearer\s+(\S+)\s*$/i);
    const rawToken = bearerMatch?.[1] ?? '';
    const viewer = rawToken
      ? verifyAccessJwt(rawToken, resolveJwtAccessSecret(process.env.JWT_ACCESS_SECRET))
      : null;
    const isAdmin = Boolean(
      viewer && (viewer.roles.includes('admin') || viewer.roles.includes('trust_safety')),
    );
    const { filePath, mimeType } = this.mediaService.getFileForStream(
      assetId,
      viewer?.sub,
      isAdmin,
    );
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      throw new NotFoundException({ code: 'MEDIA_FILE_MISSING', message: 'Media file not found' });
    }
    const total = stat.size;

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader(
      'Cache-Control',
      viewer ? 'private, no-store' : 'public, max-age=31536000, immutable',
    );

    let streamOptions: { start?: number; end?: number } | undefined;
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const rangeSpec = rangeHeader.slice(6).trim();
      // Reject multi-range requests or non-numeric bounds cleanly per RFC 9110
      const match = /^(\d*)-(\d*)$/.exec(rangeSpec);
      if (!match || (!match[1] && !match[2]) || total === 0) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return;
      }
      let start: number;
      let end: number;
      if (!match[1] && match[2]) {
        // Suffix byte range: bytes=-500 -> last 500 bytes
        const suffixLen = Number.parseInt(match[2], 10);
        if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
          res.setHeader('Content-Range', `bytes */${total}`);
          res.status(416).end();
          return;
        }
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      } else {
        start = Number.parseInt(match[1]!, 10);
        end = match[2] ? Math.min(total - 1, Number.parseInt(match[2], 10)) : total - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      streamOptions = { start, end };
    } else {
      res.setHeader('Content-Length', String(total));
    }

    const stream = fs.createReadStream(filePath, streamOptions);
    res.on?.('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(404).send({ code: 'FILE_NOT_FOUND', message: 'Media file not found' });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  }
}
