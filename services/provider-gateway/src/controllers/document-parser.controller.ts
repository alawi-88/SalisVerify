import {
  Controller,
  Post,
  Get,
  Body,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentParserService, ParsedDocument, ExtractedProviderConfig, CrawlOptions } from '../services/document-parser.service';
import { ProviderApiConfig } from '../adapters/configurable.adapter';

/**
 * Document Parser Controller
 *
 * Handles API documentation uploads and parsing for provider configuration.
 */
@Controller('admin/documentation')
export class DocumentParserController {
  private readonly logger = new Logger(DocumentParserController.name);

  // Maximum file size: 10MB
  private static readonly MAX_FILE_SIZE = 10 * 1024 * 1024;

  // Allowed MIME types
  private static readonly ALLOWED_TYPES = [
    'application/json',
    'application/x-yaml',
    'text/yaml',
    'text/plain',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    // Some systems report yaml as these
    'text/x-yaml',
    'application/yaml',
  ];

  constructor(private readonly documentParserService: DocumentParserService) {}

  /**
   * Parse uploaded API documentation
   * POST /admin/documentation/parse
   */
  @Post('parse')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: DocumentParserController.MAX_FILE_SIZE,
      },
    })
  )
  async parseDocumentation(
    @UploadedFile() file: Express.Multer.File
  ): Promise<{
    success: boolean;
    data?: ParsedDocument;
    error?: string;
  }> {
    // Validate file is present
    if (!file) {
      throw new BadRequestException('No file uploaded. Please upload an API documentation file.');
    }

    this.logger.log(`Parsing documentation: ${file.originalname} (${file.mimetype}, ${file.size} bytes)`);

    // Validate file type
    const isAllowedType = this.isAllowedFileType(file);
    if (!isAllowedType) {
      throw new BadRequestException(
        `File type '${file.mimetype}' is not supported. Allowed types: JSON, YAML, PDF, Word, TXT`
      );
    }

    // Validate file size
    if (file.size > DocumentParserController.MAX_FILE_SIZE) {
      throw new BadRequestException(
        `File size exceeds maximum allowed size of ${DocumentParserController.MAX_FILE_SIZE / 1024 / 1024}MB`
      );
    }

    try {
      const result = await this.documentParserService.parseDocument(
        file.buffer,
        file.originalname,
        file.mimetype
      );

      return {
        success: result.errors.length === 0,
        data: result,
      };
    } catch (error) {
      this.logger.error('Document parsing failed', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Parse API documentation from URL
   * POST /admin/documentation/parse-url
   *
   * @param body.url - The URL to parse
   * @param body.crawlOptions - Optional settings for multi-page crawling
   */
  @Post('parse-url')
  async parseFromUrl(
    @Body() body: { url: string; crawlOptions?: CrawlOptions }
  ): Promise<{
    success: boolean;
    data?: ParsedDocument;
    error?: string;
  }> {
    if (!body.url) {
      throw new BadRequestException('URL is required');
    }

    // Validate URL format
    try {
      new URL(body.url);
    } catch {
      throw new BadRequestException('Invalid URL format');
    }

    // Validate crawl options if provided
    if (body.crawlOptions) {
      if (body.crawlOptions.maxDepth && (body.crawlOptions.maxDepth < 1 || body.crawlOptions.maxDepth > 3)) {
        throw new BadRequestException('maxDepth must be between 1 and 3');
      }
      if (body.crawlOptions.maxPages && (body.crawlOptions.maxPages < 1 || body.crawlOptions.maxPages > 20)) {
        throw new BadRequestException('maxPages must be between 1 and 20');
      }
    }

    const crawlEnabled = body.crawlOptions && body.crawlOptions.followStrategy !== 'none';
    this.logger.log(`Parsing documentation from URL: ${body.url}${crawlEnabled ? ' (multi-page crawling enabled)' : ''}`);

    try {
      const result = await this.documentParserService.parseFromUrl(body.url, body.crawlOptions);

      return {
        success: result.errors.length === 0,
        data: result,
      };
    } catch (error) {
      this.logger.error('URL parsing failed', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Get supported file formats
   * GET /admin/documentation/formats
   */
  @Get('formats')
  getSupportedFormats(): {
    formats: { extension: string; mimeTypes: string[]; description: string }[];
    maxFileSize: number;
    maxFileSizeFormatted: string;
  } {
    return {
      formats: this.documentParserService.getSupportedFormats(),
      maxFileSize: DocumentParserController.MAX_FILE_SIZE,
      maxFileSizeFormatted: `${DocumentParserController.MAX_FILE_SIZE / 1024 / 1024}MB`,
    };
  }

  /**
   * Convert extracted config to ProviderApiConfig format
   * POST /admin/documentation/to-api-config
   *
   * This converts the ExtractedProviderConfig (from parsing) into the
   * ProviderApiConfig format that ConfigurableAdapter needs.
   */
  @Post('to-api-config')
  convertToApiConfig(
    @Body() body: { providerCode: string; extractedConfig: ExtractedProviderConfig }
  ): {
    success: boolean;
    data?: ProviderApiConfig;
    error?: string;
  } {
    if (!body.providerCode) {
      throw new BadRequestException('providerCode is required');
    }
    if (!body.extractedConfig) {
      throw new BadRequestException('extractedConfig is required');
    }

    this.logger.log(`Converting extracted config to API config for provider: ${body.providerCode}`);

    try {
      const apiConfig = this.documentParserService.toProviderApiConfig(
        body.providerCode,
        body.extractedConfig
      );

      return {
        success: true,
        data: apiConfig,
      };
    } catch (error) {
      this.logger.error('Conversion failed', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Check if file type is allowed
   */
  private isAllowedFileType(file: Express.Multer.File): boolean {
    // Check mime type
    if (DocumentParserController.ALLOWED_TYPES.includes(file.mimetype)) {
      return true;
    }

    // Also check by extension for edge cases
    const ext = file.originalname.toLowerCase().split('.').pop();
    const allowedExtensions = ['json', 'yaml', 'yml', 'pdf', 'doc', 'docx', 'txt'];
    return allowedExtensions.includes(ext || '');
  }
}
