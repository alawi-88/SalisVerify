import { Injectable, Logger, BadRequestException, InternalServerErrorException } from '@nestjs/common';
import * as yaml from 'js-yaml';
import * as path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import SwaggerParser from '@apidevtools/swagger-parser';
import Groq from 'groq-sdk';
import Anthropic from '@anthropic-ai/sdk';
import { PlatformSecretsService } from './platform-secrets.service';

// Dynamic imports for CommonJS modules
const { PDFParse } = require('pdf-parse');
const officeParser = require('officeparser');

/**
 * Document Parser Service
 *
 * Handles parsing of various document formats to extract API configuration.
 * Uses a multi-tier approach:
 * 1. Native parsing for OpenAPI/Swagger (free, highest confidence)
 * 2. Groq LLM for text-based documents (fast, cost-effective)
 * 3. Groq Vision for scanned PDFs (OCR capability)
 * 4. Claude fallback for low-confidence results (optional refinement)
 */

export type DocumentFormat = 'openapi' | 'pdf' | 'word' | 'text' | 'unknown';

export interface ParsedDocument {
  format: DocumentFormat;
  rawText?: string;
  confidence: number;
  extractedConfig?: ExtractedProviderConfig;
  errors: string[];
  warnings: string[];
  processingSteps: string[];
}

export interface ExtractedProviderConfig {
  providerName?: string;
  baseUrl?: string;
  authType?: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
  authLocation?: 'header' | 'query' | 'body';
  authKeyName?: string;
  endpoints: ExtractedEndpoint[];
  credentialFields?: CredentialField[];
}

export interface RequestParam {
  name: string;
  type: 'string' | 'number' | 'boolean';
  required: boolean;
  description?: string;
}

export interface ExtractedEndpoint {
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  description?: string;
  requestParams?: RequestParam[];
  requestBody?: Record<string, unknown>;
  responseFields?: ResponseField[];
  suggestedCheckType?: string;
}

export interface ResponseField {
  path: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'date';
  description?: string;
  example?: unknown;
}

export interface CredentialField {
  key: string;
  label: string;
  type: 'string' | 'password' | 'select';
  required: boolean;
  description?: string;
  options?: string[];
}

/**
 * Options for multi-page URL crawling
 */
export interface CrawlOptions {
  /** Maximum depth to crawl (1 = single page, 2 = follow links once, etc.) Default: 1, Max: 3 */
  maxDepth?: number;
  /** Maximum number of pages to crawl. Default: 10, Max: 20 */
  maxPages?: number;
  /** Strategy for following links. Default: 'docs-only' */
  followStrategy?: 'none' | 'docs-only' | 'same-domain';
  /** Custom patterns to match for documentation links */
  linkPatterns?: string[];
}

interface CrawlQueueItem {
  url: string;
  depth: number;
}

@Injectable()
export class DocumentParserService {
  private readonly logger = new Logger(DocumentParserService.name);
  private groqClient: Groq | null = null;
  private anthropicClient: Anthropic | null = null;

  // Resource limits for crawling
  private static readonly MAX_QUEUE_SIZE = 50;
  private static readonly MAX_CONTENT_SIZE_PER_PAGE = 5 * 1024 * 1024; // 5MB per page
  private static readonly MAX_TOTAL_CONTENT_SIZE = 50 * 1024 * 1024; // 50MB total

  constructor(private readonly secretsService: PlatformSecretsService) {}

  /**
   * Main entry point: Parse a document and extract provider configuration
   */
  async parseDocument(
    fileBuffer: Buffer,
    filename: string,
    mimeType?: string
  ): Promise<ParsedDocument> {
    const result: ParsedDocument = {
      format: 'unknown',
      confidence: 0,
      errors: [],
      warnings: [],
      processingSteps: [],
    };

    try {
      // Step 1: Detect document format
      result.format = this.detectFormat(filename, mimeType, fileBuffer);
      result.processingSteps.push(`Detected format: ${result.format}`);

      // Step 2: Parse based on format
      switch (result.format) {
        case 'openapi':
          await this.parseOpenAPI(fileBuffer, filename, result);
          break;
        case 'pdf':
          await this.parsePDF(fileBuffer, result);
          break;
        case 'word':
          await this.parseWord(fileBuffer, result);
          break;
        case 'text':
          await this.parseText(fileBuffer, result);
          break;
        default:
          result.errors.push('Unsupported document format');
      }

      // Step 3: If PDF needs OCR (scanned document), use Groq Vision
      if ((result as any).needsOCR && result.format === 'pdf') {
        await this.extractWithGroqVision(fileBuffer, result);
      }

      // Step 4: If we have raw text but no config, use LLM extraction
      if (result.rawText && !result.extractedConfig) {
        await this.extractWithLLM(result);
      }

      // Step 5: If confidence is low, try Claude refinement
      if (result.extractedConfig && result.confidence < 0.7) {
        await this.refineWithClaude(result);
      }

      // Step 6: Validate and enhance extracted config
      if (result.extractedConfig) {
        this.validateExtractedConfig(result);
        result.processingSteps.push('Configuration validated');
      }

    } catch (error) {
      this.logger.error('Document parsing failed', error);
      result.errors.push(`Parsing failed: ${(error as Error).message}`);
      result.confidence = 0;
    }

    return result;
  }

  /**
   * Parse API documentation from a URL
   * Supports: OpenAPI/Swagger URLs, Swagger UI pages, API documentation pages, GitHub repos
   * @param url The URL to parse
   * @param crawlOptions Optional settings for multi-page crawling
   */
  async parseFromUrl(url: string, crawlOptions?: CrawlOptions): Promise<ParsedDocument> {
    const result: ParsedDocument = {
      format: 'unknown',
      confidence: 0,
      errors: [],
      warnings: [],
      processingSteps: [],
    };

    this.logger.log(`[URL Parse] Starting parse for: ${url}`);

    try {
      result.processingSteps.push(`Fetching URL: ${url}`);

      // Validate URL and extract base (remove hash fragments for Swagger UI)
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
      } catch {
        throw new BadRequestException('Invalid URL provided');
      }

      // Remove hash fragment for initial fetch (Swagger UI uses hash routing)
      const cleanUrl = `${parsedUrl.protocol}//${parsedUrl.host}${parsedUrl.pathname}${parsedUrl.search}`;
      const hashFragment = parsedUrl.hash; // Save for context (e.g., #!/endpoint)

      if (hashFragment) {
        result.processingSteps.push(`Detected hash fragment: ${hashFragment} (Swagger UI style navigation)`);
      }

      // Fetch the content
      const response = await axios.get(cleanUrl, {
        timeout: 30000,
        maxContentLength: 10 * 1024 * 1024, // 10MB limit
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; Salis-Provider-Gateway/1.0)',
          'Accept': 'application/json, application/yaml, text/yaml, text/html, */*',
        },
        validateStatus: (status) => status < 500,
      });

      if (response.status !== 200) {
        throw new BadRequestException(`Failed to fetch URL: HTTP ${response.status}`);
      }

      const contentType = response.headers['content-type'] || '';
      const content = response.data;
      const contentLength = typeof content === 'string' ? content.length : JSON.stringify(content).length;

      this.logger.log(`[URL Parse] Received - Content-Type: ${contentType}, Length: ${contentLength}`);
      result.processingSteps.push(`Received content-type: ${contentType}, length: ${contentLength}`);

      // Determine content type and parse accordingly
      if (this.isOpenAPIContent(contentType, content)) {
        // Direct OpenAPI/Swagger spec
        result.format = 'openapi';
        result.processingSteps.push('Detected OpenAPI/Swagger specification');

        const contentStr = typeof content === 'string' ? content : JSON.stringify(content);
        const buffer = Buffer.from(contentStr, 'utf8');
        const filename = url.endsWith('.yaml') || url.endsWith('.yml') ? 'spec.yaml' : 'spec.json';

        await this.parseOpenAPI(buffer, filename, result);
      } else if (contentType.includes('text/html')) {
        // HTML page - check if it's Swagger UI first
        result.processingSteps.push('Parsing HTML page');

        const isSwaggerUI = await this.tryParseSwaggerUI(content, cleanUrl, result);

        if (!isSwaggerUI) {
          // Not Swagger UI, try regular HTML documentation extraction
          result.format = 'text';
          await this.parseHtmlDocumentation(content, url, result);

          // Multi-page crawling: if enabled, follow documentation links
          if (crawlOptions && crawlOptions.followStrategy !== 'none') {
            const maxDepth = Math.min(crawlOptions.maxDepth || 2, 3);
            const maxPages = Math.min(crawlOptions.maxPages || 10, 20);

            if (maxDepth > 1) {
              result.processingSteps.push(`Multi-page crawling enabled (maxDepth: ${maxDepth}, maxPages: ${maxPages})`);
              await this.crawlDocumentationSite(content, cleanUrl, result, crawlOptions, maxDepth, maxPages);
            }
          }
        }
      } else if (contentType.includes('application/json')) {
        // JSON but not OpenAPI - try to extract API info
        result.format = 'text';
        result.rawText = JSON.stringify(content, null, 2);
        result.processingSteps.push('Extracted JSON content');
      } else {
        // Plain text or other format
        result.format = 'text';
        result.rawText = typeof content === 'string' ? content : JSON.stringify(content);
        result.processingSteps.push('Extracted text content');
      }

      // If we have raw text but no config, use LLM extraction
      if (result.rawText && !result.extractedConfig) {
        await this.extractWithLLM(result);
      }

      // If confidence is low, try Claude refinement
      if (result.extractedConfig && result.confidence < 0.7) {
        await this.refineWithClaude(result);
      }

      // Validate extracted config
      if (result.extractedConfig) {
        this.validateExtractedConfig(result);
        result.processingSteps.push('Configuration validated');
      }

    } catch (error) {
      this.logger.error('URL parsing failed', error);
      result.errors.push(`URL parsing failed: ${(error as Error).message}`);
      result.confidence = 0;
    }

    return result;
  }

  /**
   * Crawl multiple documentation pages to extract comprehensive API configuration
   */
  private async crawlDocumentationSite(
    initialHtml: string,
    startUrl: string,
    result: ParsedDocument,
    crawlOptions: CrawlOptions,
    maxDepth: number,
    maxPages: number
  ): Promise<void> {
    const visited = new Set<string>();
    const queue: CrawlQueueItem[] = [];
    const allConfigs: ExtractedProviderConfig[] = [];
    let totalContentSize = 0;

    // Add initial page config if exists
    if (result.extractedConfig) {
      allConfigs.push({ ...result.extractedConfig });
    }

    visited.add(startUrl);
    totalContentSize += initialHtml.length;

    // Extract links from initial page
    const links = this.extractDocumentationLinks(initialHtml, startUrl, crawlOptions);
    this.logger.log(`[Crawl] Found ${links.length} documentation links on initial page`);
    result.processingSteps.push(`Found ${links.length} documentation links to crawl`);

    // Add links to queue with depth 2 (initial page is depth 1)
    for (const link of links) {
      if (!visited.has(link) && queue.length < Math.min(maxPages - 1, DocumentParserService.MAX_QUEUE_SIZE)) {
        if (this.isValidFetchUrl(link)) {
          queue.push({ url: link, depth: 2 });
        }
      }
    }

    // Process queue
    let crawledCount = 1; // Start at 1 for initial page
    while (queue.length > 0 && crawledCount < maxPages) {
      // Check total content size limit
      if (totalContentSize > DocumentParserService.MAX_TOTAL_CONTENT_SIZE) {
        result.warnings.push('Stopped crawling: total content size limit reached');
        this.logger.warn(`[Crawl] Stopping: total content size limit (${totalContentSize} bytes) exceeded`);
        break;
      }

      const item = queue.shift()!;

      if (visited.has(item.url) || item.depth > maxDepth) {
        continue;
      }

      // Validate URL before fetching
      if (!this.isValidFetchUrl(item.url)) {
        this.logger.debug(`[Crawl] Skipping invalid URL: ${item.url}`);
        continue;
      }

      visited.add(item.url);
      crawledCount++;

      this.logger.log(`[Crawl] Fetching page ${crawledCount}/${maxPages}: ${item.url}`);
      result.processingSteps.push(`Crawling: ${item.url}`);

      // Rate limiting - wait 500ms between requests
      await this.delay(500);

      // Use fetchWithRetry for robust error handling
      const fetchResult = await this.fetchWithRetry(item.url, {
        timeout: 15000,
        maxRetries: 2,
        retryDelay: 1000,
      });

      if (!fetchResult) {
        const errorMsg = `Failed to fetch ${item.url} after retries`;
        result.warnings.push(errorMsg);
        continue;
      }

      const { data: html, contentType } = fetchResult;

      if (!contentType.includes('text/html')) {
        continue;
      }

      // Track content size
      totalContentSize += html.length;

      // Extract configuration from this page
      const pageResult: ParsedDocument = {
        format: 'text',
        confidence: 0,
        errors: [],
        warnings: [],
        processingSteps: [],
      };

      try {
        await this.parseHtmlDocumentation(html, item.url, pageResult);

        // Use LLM extraction if needed
        if (pageResult.rawText && !pageResult.extractedConfig) {
          await this.extractWithLLM(pageResult);
        }

        if (pageResult.extractedConfig) {
          // Filter out invalid endpoints before adding
          const validEndpoints = pageResult.extractedConfig.endpoints?.filter(ep =>
            this.isValidEndpoint(ep)
          ) || [];
          pageResult.extractedConfig.endpoints = validEndpoints;

          allConfigs.push(pageResult.extractedConfig);
          this.logger.log(`[Crawl] Extracted ${validEndpoints.length} valid endpoints from ${item.url}`);
        }

        // Propagate any errors/warnings from page parsing
        if (pageResult.errors.length > 0) {
          result.warnings.push(...pageResult.errors.map(e => `[${item.url}] ${e}`));
        }
      } catch (error) {
        const errorMsg = `Error processing ${item.url}: ${(error as Error).message}`;
        this.logger.warn(`[Crawl] ${errorMsg}`);
        result.warnings.push(errorMsg);
        // Continue with other pages
      }

      // If not at max depth, extract more links
      if (item.depth < maxDepth) {
        const newLinks = this.extractDocumentationLinks(html, item.url, crawlOptions);
        for (const link of newLinks) {
          if (!visited.has(link) && queue.length < DocumentParserService.MAX_QUEUE_SIZE) {
            if (this.isValidFetchUrl(link)) {
              queue.push({ url: link, depth: item.depth + 1 });
            }
          }
        }
      }
    }

    // Merge all configurations
    if (allConfigs.length > 1) {
      result.processingSteps.push(`Merging configurations from ${allConfigs.length} pages`);
      const mergedConfig = this.mergeExtractedConfigs(allConfigs);
      result.extractedConfig = mergedConfig;
      result.processingSteps.push(`Merged ${mergedConfig.endpoints?.length || 0} total endpoints from ${crawledCount} pages`);

      // IMPORTANT: Clear rawText to prevent LLM re-processing of merged config
      // The merged config already contains all extracted endpoints from multiple pages
      // Re-running LLM extraction would truncate due to token limits
      result.rawText = undefined;

      // Set confidence high enough to skip Claude refinement (which could also truncate)
      if (mergedConfig.endpoints && mergedConfig.endpoints.length > 0) {
        result.confidence = Math.max(0.8, result.confidence + 0.1);
      }
    }
  }

  /**
   * Extract documentation links from an HTML page
   */
  private extractDocumentationLinks(
    html: string,
    baseUrl: string,
    crawlOptions: CrawlOptions
  ): string[] {
    const $ = cheerio.load(html);
    const links = new Set<string>();
    const baseUrlObj = new URL(baseUrl);

    // Default patterns for documentation links
    const defaultPatterns = ['/docs/', '/api/', '/reference/', '/guide/', '/search/', '/integration/'];
    const patterns = crawlOptions.linkPatterns?.length
      ? crawlOptions.linkPatterns
      : defaultPatterns;

    // Priority selectors for documentation navigation
    const selectors = [
      'nav a[href]',
      '.sidebar a[href]',
      '.menu a[href]',
      '[class*="toc"] a[href]',
      '[class*="nav"] a[href]',
      '[class*="sidebar"] a[href]',
      'aside a[href]',
      'main a[href]',
      'article a[href]',
    ];

    selectors.forEach(selector => {
      $(selector).each((_, el) => {
        const href = $(el).attr('href');
        if (!href) return;

        // Skip anchors, javascript, mailto, tel
        if (href.startsWith('#') || href.startsWith('javascript:') ||
            href.startsWith('mailto:') || href.startsWith('tel:')) {
          return;
        }

        try {
          const resolvedUrl = new URL(href, baseUrl);

          // Filter by domain based on strategy
          const isSameDomain = resolvedUrl.hostname === baseUrlObj.hostname;

          // For 'same-domain' strategy: allow all links from the same domain
          // For 'docs-only' strategy: only same-domain links that match doc patterns
          if (!isSameDomain) {
            return; // Skip external links for all strategies
          }

          // For 'docs-only' strategy, additionally check patterns
          if (crawlOptions.followStrategy === 'docs-only') {
            const matchesPattern = patterns.some(p =>
              resolvedUrl.pathname.toLowerCase().includes(p.toLowerCase())
            );
            if (!matchesPattern) return;
          }

          // Clean up the URL (remove hash, normalize)
          const cleanUrl = `${resolvedUrl.protocol}//${resolvedUrl.host}${resolvedUrl.pathname}`;
          links.add(cleanUrl);
        } catch {
          // Ignore invalid URLs
        }
      });
    });

    return Array.from(links);
  }

  /**
   * Merge multiple extracted configurations into one
   */
  private mergeExtractedConfigs(configs: ExtractedProviderConfig[]): ExtractedProviderConfig {
    const merged: ExtractedProviderConfig = {
      providerName: '',
      baseUrl: '',
      endpoints: [],
      credentialFields: [],
    };

    // Sort by number of endpoints (more endpoints = more reliable source)
    const sortedConfigs = [...configs].sort((a, b) =>
      (b.endpoints?.length || 0) - (a.endpoints?.length || 0)
    );

    // Use the config with most endpoints for base info
    const primary = sortedConfigs[0];
    if (primary) {
      merged.providerName = primary.providerName;
      merged.baseUrl = primary.baseUrl;
      merged.authType = primary.authType;
      merged.authLocation = primary.authLocation;
      merged.authKeyName = primary.authKeyName;
    }

    // Deduplicate endpoints by method + path
    const endpointMap = new Map<string, ExtractedEndpoint>();
    configs.forEach(config => {
      config.endpoints?.forEach(ep => {
        const key = `${ep.method}:${ep.path}`;
        if (!endpointMap.has(key)) {
          endpointMap.set(key, ep);
        } else {
          // Merge response fields and request params if the existing one is less complete
          const existing = endpointMap.get(key)!;
          if (!existing.responseFields?.length && ep.responseFields?.length) {
            existing.responseFields = ep.responseFields;
          }
          if (!existing.requestParams?.length && ep.requestParams?.length) {
            existing.requestParams = ep.requestParams;
          }
          if (!existing.description && ep.description) {
            existing.description = ep.description;
          }
        }
      });
    });
    merged.endpoints = Array.from(endpointMap.values());

    // Merge credential fields
    const credMap = new Map<string, CredentialField>();
    configs.forEach(config => {
      config.credentialFields?.forEach(cred => {
        if (!credMap.has(cred.key)) {
          credMap.set(cred.key, cred);
        }
      });
    });
    merged.credentialFields = Array.from(credMap.values());

    return merged;
  }

  /**
   * Simple delay helper for rate limiting
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Fetch URL with retry and exponential backoff
   * Handles rate limiting (429) and transient errors
   */
  private async fetchWithRetry(
    url: string,
    options: {
      timeout?: number;
      maxRetries?: number;
      retryDelay?: number;
    } = {}
  ): Promise<{ data: string; contentType: string } | null> {
    const { timeout = 15000, maxRetries = 3, retryDelay = 1000 } = options;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await axios.get(url, {
          timeout,
          maxContentLength: DocumentParserService.MAX_CONTENT_SIZE_PER_PAGE,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; Salis-Provider-Gateway/1.0)',
            'Accept': 'text/html, */*',
          },
          validateStatus: (status) => status === 200 || status === 429,
        });

        // Handle rate limiting
        if (response.status === 429) {
          const retryAfter = parseInt(response.headers['retry-after'] || '5', 10);
          this.logger.warn(`[Crawl] Rate limited on ${url}, waiting ${retryAfter}s`);
          await this.delay(retryAfter * 1000);
          continue;
        }

        return {
          data: response.data,
          contentType: response.headers['content-type'] || '',
        };
      } catch (error) {
        const isLastAttempt = attempt === maxRetries;
        const errorMessage = (error as Error).message;

        if (isLastAttempt) {
          this.logger.warn(`[Crawl] Failed after ${maxRetries} attempts: ${url} - ${errorMessage}`);
          return null;
        }

        // Exponential backoff
        const backoffDelay = retryDelay * Math.pow(2, attempt - 1);
        this.logger.debug(`[Crawl] Retry ${attempt}/${maxRetries} for ${url} in ${backoffDelay}ms`);
        await this.delay(backoffDelay);
      }
    }
    return null;
  }

  /**
   * Validate if a URL is valid for fetching
   */
  private isValidFetchUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  /**
   * Validate if an extracted endpoint is valid
   */
  private isValidEndpoint(endpoint: ExtractedEndpoint): boolean {
    if (!endpoint.path || !endpoint.method) return false;
    if (!endpoint.path.startsWith('/')) return false;
    const validMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
    return validMethods.includes(endpoint.method);
  }

  /**
   * Try to detect and parse Swagger UI pages
   * Returns true if Swagger UI was detected and spec was parsed
   */
  private async tryParseSwaggerUI(
    html: string,
    sourceUrl: string,
    result: ParsedDocument
  ): Promise<boolean> {
    const $ = cheerio.load(html);

    // Detect Swagger UI by looking for common patterns
    const isSwaggerUI =
      html.includes('swagger-ui') ||
      html.includes('SwaggerUIBundle') ||
      html.includes('swagger-ui-bundle') ||
      $('div#swagger-ui').length > 0 ||
      $('div.swagger-ui').length > 0 ||
      html.includes('redoc') ||
      html.includes('rapidoc');

    if (!isSwaggerUI) {
      return false;
    }

    result.processingSteps.push('Detected Swagger UI / API Documentation page');

    // Try to find the OpenAPI spec URL from various sources
    const specUrls = await this.findSwaggerSpecUrls(html, sourceUrl, $);

    if (specUrls.length === 0) {
      result.warnings.push('Swagger UI detected but could not find spec URL in JavaScript. Trying common patterns...');

      // Try common spec URL patterns
      const baseUrl = new URL(sourceUrl);
      const commonPatterns = [
        '/swagger.json',
        '/swagger.yaml',
        '/openapi.json',
        '/openapi.yaml',
        '/api-docs',
        '/api-docs.json',
        '/v1/swagger.json',
        '/v2/swagger.json',
        '/v3/swagger.json',
        '/api/swagger.json',
        '/api/openapi.json',
        '/docs/swagger.json',
        '/swagger/v1/swagger.json',
        '/swagger/spec/', // 3scale portal pattern - will need API name
        `${baseUrl.pathname.replace(/\/$/, '')}/swagger.json`,
        `${baseUrl.pathname.replace(/\/$/, '')}/openapi.json`,
      ];

      for (const pattern of commonPatterns) {
        try {
          const specUrl = new URL(pattern, sourceUrl).toString();
          specUrls.push(specUrl);
        } catch {
          // Invalid URL, skip
        }
      }
    }

    result.processingSteps.push(`Found ${specUrls.length} potential spec URLs to try`);

    // Try each spec URL until one works
    for (const specUrl of specUrls) {
      try {
        result.processingSteps.push(`Trying spec URL: ${specUrl}`);

        const specResponse = await axios.get(specUrl, {
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; Salis-Provider-Gateway/1.0)',
            'Accept': 'application/json, application/yaml, text/yaml, */*',
          },
          validateStatus: (status) => status === 200,
        });

        const specContentType = specResponse.headers['content-type'] || '';

        if (this.isOpenAPIContent(specContentType, specResponse.data)) {
          result.format = 'openapi';
          result.processingSteps.push(`Successfully fetched OpenAPI spec from: ${specUrl}`);

          const contentStr = typeof specResponse.data === 'string'
            ? specResponse.data
            : JSON.stringify(specResponse.data);
          const buffer = Buffer.from(contentStr, 'utf8');
          const filename = specUrl.includes('.yaml') || specUrl.includes('.yml') ? 'spec.yaml' : 'spec.json';

          await this.parseOpenAPI(buffer, filename, result);
          return true;
        }
      } catch (err) {
        // Continue to next URL
        this.logger.debug(`Spec URL failed: ${specUrl} - ${(err as Error).message}`);
      }
    }

    result.warnings.push('Could not fetch OpenAPI spec from Swagger UI. Will extract from HTML content.');
    return false;
  }

  /**
   * Find OpenAPI spec URLs from Swagger UI HTML
   */
  private async findSwaggerSpecUrls(
    html: string,
    sourceUrl: string,
    $: cheerio.CheerioAPI
  ): Promise<string[]> {
    const specUrls: string[] = [];

    // Helper function to add spec URL if valid
    const addSpecUrl = (urlPart: string, source: string) => {
      // Skip CSS and JS files, but NOT .json files (includes('.js') would incorrectly skip .json)
      if (!urlPart || urlPart.includes('.css') || urlPart.endsWith('.js') || urlPart.includes('+ name +')) {
        return;
      }
      try {
        const specUrl = new URL(urlPart, sourceUrl).toString();
        if (!specUrls.includes(specUrl) && (
          specUrl.endsWith('.json') ||
          specUrl.endsWith('.yaml') ||
          specUrl.endsWith('.yml') ||
          specUrl.includes('swagger') ||
          specUrl.includes('openapi') ||
          specUrl.includes('api-docs') ||
          specUrl.includes('/spec/')
        )) {
          this.logger.debug(`Found spec URL via ${source}: ${specUrl}`);
          specUrls.push(specUrl);
        }
      } catch {
        // Invalid URL, skip
      }
    };

    // Pattern 1: var url = "..." assignments (most common in 3scale portals)
    const varUrlMatches = html.matchAll(/var\s+url\s*=\s*["']([^"']+\.(?:json|yaml|yml))["']/gi);
    for (const match of varUrlMatches) {
      addSpecUrl(match[1], 'var url assignment');
    }

    // Pattern 2: loadSwagger function calls
    const loadSwaggerMatches = html.matchAll(/loadSwagger\s*\([^,]*,\s*["']([^"']+)["']/gi);
    for (const match of loadSwaggerMatches) {
      addSpecUrl(match[1], 'loadSwagger call');
    }

    // Pattern 3: SwaggerUIBundle url parameter
    const swaggerUIBundleMatches = html.matchAll(/SwaggerUIBundle\s*\(\s*\{[^}]*url\s*:\s*["']([^"']+)["']/gi);
    for (const match of swaggerUIBundleMatches) {
      addSpecUrl(match[1], 'SwaggerUIBundle');
    }

    // Pattern 4: Paths containing /swagger/...json or /spec/...json
    const swaggerPathMatches = html.matchAll(/["']([^"']*\/swagger\/[^"']+\.(?:json|yaml|yml))["']/gi);
    for (const match of swaggerPathMatches) {
      addSpecUrl(match[1], 'swagger path');
    }

    const specPathMatches = html.matchAll(/["']([^"']*\/spec\/[^"']+\.(?:json|yaml|yml))["']/gi);
    for (const match of specPathMatches) {
      addSpecUrl(match[1], 'spec path');
    }

    // Pattern 5: url: "..." in objects
    const urlColonMatches = html.matchAll(/url\s*:\s*["']([^"']+\.(?:json|yaml|yml))["']/gi);
    for (const match of urlColonMatches) {
      addSpecUrl(match[1], 'url: property');
    }

    // Pattern 6: "url": "..." in JSON
    const jsonUrlMatches = html.matchAll(/"url"\s*:\s*"([^"]+\.(?:json|yaml|yml))"/gi);
    for (const match of jsonUrlMatches) {
      addSpecUrl(match[1], 'JSON url property');
    }

    // Pattern 6b: "swaggerFile": "..." in JSON (Drupal Swagger UI Formatter)
    const swaggerFileMatches = html.matchAll(/"swaggerFile"\s*:\s*"([^"]+)"/gi);
    for (const match of swaggerFileMatches) {
      addSpecUrl(match[1], 'Drupal swaggerFile property');
    }

    // Pattern 7: Files ending with -api.json
    const apiJsonMatches = html.matchAll(/["'](\/[^"']*-api\.(?:json|yaml|yml))["']/gi);
    for (const match of apiJsonMatches) {
      addSpecUrl(match[1], '-api.json path');
    }

    // Pattern 8: api-docs paths
    const apiDocsMatches = html.matchAll(/["']([^"']*\/api-docs[^"']*)["']/gi);
    for (const match of apiDocsMatches) {
      if (match[1].includes('.json') || match[1].includes('.yaml') || !match[1].includes('.')) {
        addSpecUrl(match[1], 'api-docs path');
      }
    }

    // Method 2: Look for spec URL in script tags more thoroughly
    $('script').each((_, el) => {
      const scriptContent = $(el).html() || '';

      // Look for JSON/YAML spec paths
      const urlMatches = scriptContent.matchAll(/["']([^"']*(?:swagger|openapi|spec|api-docs)[^"']*\.(?:json|yaml|yml))["']/gi);
      for (const match of urlMatches) {
        if (match[1] && !match[1].includes('.css') && !match[1].endsWith('.js')) {
          try {
            const specUrl = new URL(match[1], sourceUrl).toString();
            if (!specUrls.includes(specUrl)) {
              specUrls.push(specUrl);
            }
          } catch {
            // Invalid URL, skip
          }
        }
      }

      // Look for loadSwagger calls specifically (common in 3scale portals)
      const loadSwaggerMatches = scriptContent.matchAll(/loadSwagger\s*\([^,]*,\s*["']([^"']+)["']/gi);
      for (const match of loadSwaggerMatches) {
        if (match[1]) {
          try {
            const specUrl = new URL(match[1], sourceUrl).toString();
            if (!specUrls.includes(specUrl)) {
              specUrls.push(specUrl);
            }
          } catch {
            // Invalid URL, skip
          }
        }
      }
    });

    // Method 3: Look for links to JSON/YAML files
    $('a[href], link[href]').each((_, el) => {
      const href = $(el).attr('href') || '';
      if ((href.match(/\.(json|yaml|yml)$/i) ||
          href.includes('swagger') ||
          href.includes('openapi') ||
          href.includes('api-docs')) &&
          !href.includes('.css') &&
          !href.endsWith('.js')) {
        try {
          const specUrl = new URL(href, sourceUrl).toString();
          if (!specUrls.includes(specUrl)) {
            specUrls.push(specUrl);
          }
        } catch {
          // Invalid URL, skip
        }
      }
    });

    // Method 4: Look for data attributes
    $('[data-url], [data-spec-url]').each((_, el) => {
      const dataUrl = $(el).attr('data-url') || $(el).attr('data-spec-url');
      if (dataUrl) {
        try {
          const specUrl = new URL(dataUrl, sourceUrl).toString();
          if (!specUrls.includes(specUrl)) {
            specUrls.push(specUrl);
          }
        } catch {
          // Invalid URL, skip
        }
      }
    });

    // Method 5: Check meta tags
    $('meta[name="swagger-url"], meta[name="openapi-url"]').each((_, el) => {
      const content = $(el).attr('content');
      if (content) {
        try {
          const specUrl = new URL(content, sourceUrl).toString();
          if (!specUrls.includes(specUrl)) {
            specUrls.push(specUrl);
          }
        } catch {
          // Invalid URL, skip
        }
      }
    });

    return specUrls;
  }

  /**
   * Check if content is OpenAPI/Swagger specification
   */
  private isOpenAPIContent(contentType: string, content: any): boolean {
    // Check content type
    if (contentType.includes('application/yaml') ||
        contentType.includes('text/yaml') ||
        contentType.includes('application/x-yaml')) {
      const text = typeof content === 'string' ? content : '';
      return text.includes('openapi:') || text.includes('swagger:');
    }

    // Check JSON content
    if (typeof content === 'object' && content !== null) {
      return 'openapi' in content || 'swagger' in content;
    }

    // Check string content
    if (typeof content === 'string') {
      const lower = content.toLowerCase();
      return lower.includes('"openapi"') || lower.includes('"swagger"') ||
             lower.includes('openapi:') || lower.includes('swagger:');
    }

    return false;
  }

  /**
   * Parse HTML documentation page to extract API information
   */
  private async parseHtmlDocumentation(
    html: string,
    sourceUrl: string,
    result: ParsedDocument
  ): Promise<void> {
    try {
      this.logger.log(`[HTML Parse] Starting HTML documentation extraction from: ${sourceUrl}`);
      const $ = cheerio.load(html);

      // Remove script and style tags but keep the rest for content extraction
      $('script, style, noscript, iframe').remove();

      // Extract title
      const title = $('title').text().trim() ||
                    $('h1').first().text().trim() ||
                    'Unknown API';

      this.logger.log(`[HTML Parse] Page title: ${title}`);

      // Look for OpenAPI/Swagger spec links
      const specLinks: string[] = [];
      $('a[href]').each((_, el) => {
        const href = $(el).attr('href') || '';
        if (href.match(/\.(yaml|yml|json)$/i) ||
            href.includes('swagger') ||
            href.includes('openapi') ||
            href.includes('/api/') ||
            href.includes('/spec')) {
          try {
            const absoluteUrl = new URL(href, sourceUrl).toString();
            specLinks.push(absoluteUrl);
          } catch {
            // Invalid URL, skip
          }
        }
      });

      if (specLinks.length > 0) {
        result.warnings.push(`Found potential OpenAPI spec links: ${specLinks.slice(0, 3).join(', ')}`);
        result.processingSteps.push(`Found ${specLinks.length} potential spec links`);

        // Try to fetch the first spec link
        for (const specUrl of specLinks.slice(0, 3)) {
          try {
            result.processingSteps.push(`Trying spec URL: ${specUrl}`);
            const specResponse = await axios.get(specUrl, {
              timeout: 15000,
              headers: { 'User-Agent': 'Salis-Provider-Gateway/1.0' },
            });

            if (this.isOpenAPIContent(specResponse.headers['content-type'] || '', specResponse.data)) {
              result.format = 'openapi';
              const contentStr = typeof specResponse.data === 'string'
                ? specResponse.data
                : JSON.stringify(specResponse.data);
              const buffer = Buffer.from(contentStr, 'utf8');
              await this.parseOpenAPI(buffer, 'spec.json', result);
              return;
            }
          } catch (err) {
            // Continue to next link
          }
        }
      }

      // ======= IMPROVED TEXT EXTRACTION =======
      const textContent: string[] = [];

      // Expanded list of selectors for modern documentation sites
      const mainSelectors = [
        'main',
        'article',
        '.content',
        '.documentation',
        '#content',
        '.api-docs',
        '.api-documentation',
        '.docs-content',
        '.markdown-body',
        '.doc-content',
        '[role="main"]',
        '.page-content',
        '.post-content',
        '#main-content',
        '.container',  // Common wrapper
      ];

      let mainContent = '';
      for (const selector of mainSelectors) {
        const content = $(selector).text().trim();
        if (content.length > mainContent.length) {
          mainContent = content;
        }
      }

      // If we found minimal content from selectors, fall back to full body
      const MIN_CONTENT_THRESHOLD = 500;
      if (mainContent.length < MIN_CONTENT_THRESHOLD) {
        this.logger.log(`[HTML Parse] Selector content too short (${mainContent.length}), using full body`);
        // Remove nav/footer/header for body extraction
        $('nav, footer, header, aside, .sidebar, .menu, .navigation').remove();
        mainContent = $('body').text().trim();
      }

      textContent.push(mainContent);
      this.logger.log(`[HTML Parse] Main content extracted: ${mainContent.length} characters`);

      // ======= EXTRACT CODE BLOCKS (important for API docs) =======
      const codeBlocks: string[] = [];
      $('code, pre').each((_, el) => {
        const text = $(el).text().trim();
        if (text.length > 10 && text.length < 2000) {
          codeBlocks.push(text);
        }
      });

      if (codeBlocks.length > 0) {
        textContent.push('\n\n=== Code Examples ===');
        textContent.push(codeBlocks.slice(0, 30).join('\n---\n'));
        this.logger.log(`[HTML Parse] Found ${codeBlocks.length} code blocks`);
      }

      // ======= EXTRACT TABLES (often contain API parameters/fields) =======
      const tables: string[] = [];
      $('table').each((_, table) => {
        const rows: string[] = [];
        $(table).find('tr').each((_, row) => {
          const cells: string[] = [];
          $(row).find('th, td').each((_, cell) => {
            cells.push($(cell).text().trim());
          });
          if (cells.length > 0) {
            rows.push(cells.join(' | '));
          }
        });
        if (rows.length > 1) {
          tables.push(rows.join('\n'));
        }
      });

      if (tables.length > 0) {
        textContent.push('\n\n=== Tables (Parameters/Fields) ===');
        textContent.push(tables.slice(0, 10).join('\n\n'));
        this.logger.log(`[HTML Parse] Found ${tables.length} tables`);
      }

      // ======= IMPROVED ENDPOINT DETECTION =======
      const endpointPatterns: string[] = [];

      // Broader patterns for endpoints
      $('code, pre, .endpoint, .method, .path, .url, .api-endpoint, td, span').each((_, el) => {
        const text = $(el).text().trim();

        // Match HTTP method + path patterns
        const methodMatch = text.match(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\/[a-zA-Z0-9\/_\-{}?&=]+/gi);
        if (methodMatch) {
          endpointPatterns.push(...methodMatch);
        }

        // Match standalone paths that look like endpoints
        if (text.match(/^\/v[0-9]+\/[a-z0-9\/_\-{}]+$/i) ||
            text.match(/^\/api\/[a-z0-9\/_\-{}]+$/i) ||
            text.match(/^\/[a-z0-9]+$/i)) {
          endpointPatterns.push(text);
        }
      });

      if (endpointPatterns.length > 0) {
        const uniqueEndpoints = [...new Set(endpointPatterns)];
        textContent.push('\n\n=== Detected Endpoints ===');
        textContent.push(uniqueEndpoints.slice(0, 50).join('\n'));
        this.logger.log(`[HTML Parse] Found ${uniqueEndpoints.length} unique endpoints`);
      }

      // ======= IMPROVED BASE URL DETECTION =======
      const baseUrlPatterns: string[] = [];

      // Look for API base URLs in various elements
      $('code, pre, .url, a[href]').each((_, el) => {
        const text = $(el).text().trim() || $(el).attr('href') || '';

        // Match API base URLs (more patterns)
        const urlMatches = text.match(/https?:\/\/[a-z0-9\-_.]+\.[a-z]+(?:\/v[0-9]+)?(?:\/api)?/gi);
        if (urlMatches) {
          baseUrlPatterns.push(...urlMatches);
        }
      });

      if (baseUrlPatterns.length > 0) {
        const uniqueUrls = [...new Set(baseUrlPatterns)];
        textContent.push('\n\n=== Detected Base URLs ===');
        textContent.push(uniqueUrls.slice(0, 10).join('\n'));
        this.logger.log(`[HTML Parse] Found ${uniqueUrls.length} unique base URLs`);
      }

      // ======= COMBINE AND FORMAT =======
      result.rawText = `API Documentation: ${title}
Source URL: ${sourceUrl}

${textContent.join('\n\n')}`
        .replace(/[ \t]+/g, ' ')           // Normalize horizontal whitespace
        .replace(/\n{4,}/g, '\n\n\n')      // Limit excessive newlines
        .trim()
        .substring(0, 50000);              // Limit for LLM

      result.processingSteps.push(`Extracted ${result.rawText.length} characters from HTML`);
      this.logger.log(`[HTML Parse] Total extracted text: ${result.rawText.length} characters`);

    } catch (error) {
      this.logger.error(`[HTML Parse] Failed: ${(error as Error).message}`);
      result.errors.push(`HTML parsing failed: ${(error as Error).message}`);
    }
  }

  /**
   * Detect document format from filename, mime type, and content
   */
  private detectFormat(
    filename: string,
    mimeType?: string,
    fileBuffer?: Buffer
  ): DocumentFormat {
    const ext = path.extname(filename).toLowerCase();

    // OpenAPI/Swagger formats
    if (['.yaml', '.yml', '.json'].includes(ext)) {
      // Check if it's an OpenAPI spec
      if (fileBuffer) {
        const content = fileBuffer.toString('utf8').substring(0, 500);
        if (
          content.includes('openapi') ||
          content.includes('swagger') ||
          content.includes('"paths"') ||
          content.includes('paths:')
        ) {
          return 'openapi';
        }
      }
      return 'text';
    }

    // PDF
    if (ext === '.pdf' || mimeType === 'application/pdf') {
      return 'pdf';
    }

    // Word documents
    if (
      ['.doc', '.docx'].includes(ext) ||
      mimeType?.includes('word') ||
      mimeType?.includes('msword') ||
      mimeType?.includes('officedocument')
    ) {
      return 'word';
    }

    // Plain text
    if (ext === '.txt' || mimeType?.startsWith('text/')) {
      return 'text';
    }

    return 'unknown';
  }

  /**
   * Parse OpenAPI/Swagger specification (native, free, high confidence)
   */
  private async parseOpenAPI(
    fileBuffer: Buffer,
    filename: string,
    result: ParsedDocument
  ): Promise<void> {
    result.processingSteps.push('Parsing as OpenAPI specification');

    try {
      const content = fileBuffer.toString('utf8');
      let spec: any;

      // Parse YAML or JSON
      if (filename.endsWith('.yaml') || filename.endsWith('.yml')) {
        spec = yaml.load(content) as any;
      } else {
        spec = JSON.parse(content);
      }

      // Try strict validation first, then fall back to lenient parsing
      let api: any;
      try {
        api = await SwaggerParser.validate(spec);
        result.processingSteps.push('OpenAPI spec validated successfully');
      } catch (validationError) {
        // Validation failed - try dereferencing without strict validation
        result.warnings.push(`OpenAPI validation warning: ${(validationError as Error).message}`);
        result.processingSteps.push('Strict validation failed, using lenient parsing');
        try {
          api = await SwaggerParser.dereference(spec);
        } catch {
          // If even dereference fails, use the raw parsed spec
          api = spec;
        }
      }

      // Extract configuration from OpenAPI spec
      result.extractedConfig = this.extractFromOpenAPI(api);
      result.confidence = 0.95; // High confidence for OpenAPI specs
      result.processingSteps.push('Configuration extracted from OpenAPI spec');

    } catch (error) {
      // If OpenAPI parsing fails completely, fall back to text extraction
      result.warnings.push(`OpenAPI parsing failed: ${(error as Error).message}`);
      result.rawText = fileBuffer.toString('utf8');
      result.processingSteps.push('Falling back to text extraction');
    }
  }

  /**
   * Extract provider configuration from parsed OpenAPI spec
   */
  private extractFromOpenAPI(api: any): ExtractedProviderConfig {
    // Determine if this is Swagger 2.0 or OpenAPI 3.0+
    const isSwagger2 = api.swagger && api.swagger.startsWith('2');

    // Build base URL - Swagger 2.0 uses host + basePath, OpenAPI 3.0 uses servers
    let baseUrl: string | undefined;
    if (isSwagger2 && api.host) {
      const scheme = api.schemes?.[0] || 'https';
      baseUrl = `${scheme}://${api.host}${api.basePath || ''}`;
    } else if (api.servers?.[0]?.url) {
      baseUrl = api.servers[0].url;
    }

    const config: ExtractedProviderConfig = {
      providerName: api.info?.title,
      baseUrl,
      endpoints: [],
      credentialFields: [],
    };

    // Extract authentication info - Swagger 2.0 uses securityDefinitions, OpenAPI 3.0 uses components.securitySchemes
    const securitySchemes = isSwagger2
      ? (api.securityDefinitions || {})
      : (api.components?.securitySchemes || {});
    for (const [name, scheme] of Object.entries(securitySchemes)) {
      const s = scheme as any;
      if (s.type === 'apiKey') {
        config.authType = 'api_key';
        config.authLocation = s.in === 'query' ? 'query' : 'header';
        config.authKeyName = s.name;
        config.credentialFields?.push({
          key: 'api_key',
          label: `API Key (${s.name})`,
          type: 'password',
          required: true,
          description: s.description,
        });
      } else if (s.type === 'http' && s.scheme === 'bearer') {
        config.authType = 'bearer';
        config.authLocation = 'header';
        config.credentialFields?.push({
          key: 'bearer_token',
          label: 'Bearer Token',
          type: 'password',
          required: true,
          description: s.description,
        });
      } else if (s.type === 'http' && s.scheme === 'basic') {
        config.authType = 'basic';
        config.authLocation = 'header';
        config.credentialFields?.push(
          {
            key: 'username',
            label: 'Username',
            type: 'string',
            required: true,
          },
          {
            key: 'password',
            label: 'Password',
            type: 'password',
            required: true,
          }
        );
      } else if (s.type === 'oauth2') {
        config.authType = 'oauth2';
        config.credentialFields?.push(
          {
            key: 'clientId',
            label: 'Client ID',
            type: 'string',
            required: true,
          },
          {
            key: 'clientSecret',
            label: 'Client Secret',
            type: 'password',
            required: true,
          }
        );
      }
    }

    // If no security schemes found, look for authentication header parameters in endpoints
    // Common patterns: API-KEY, APP-KEY, APP-ID, X-API-Key, Authorization, etc.
    const authHeaderPatterns = [
      /^(api[_-]?key|app[_-]?key|app[_-]?id|service[_-]?key|x[_-]api[_-]?key|authorization|token|access[_-]?token|auth[_-]?token|secret[_-]?key|client[_-]?id|client[_-]?secret)$/i,
    ];
    const detectedAuthHeaders: Set<string> = new Set();

    // Extract endpoints
    for (const [pathKey, pathItem] of Object.entries(api.paths || {})) {
      const pathObj = pathItem as any;
      for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
        const operation = pathObj[method];
        if (!operation) continue;

        // Check for authentication-like header parameters if no security schemes defined
        if (!config.authType && operation.parameters) {
          for (const param of operation.parameters) {
            if (param.in === 'header' && param.required) {
              const headerName = param.name;
              // Check if this looks like an auth header
              if (authHeaderPatterns.some(pattern => pattern.test(headerName.replace(/[_-]/g, '')))) {
                detectedAuthHeaders.add(headerName);
              }
            }
          }
        }

        const endpoint: ExtractedEndpoint = {
          name: operation.operationId || `${method}_${pathKey.replace(/\//g, '_')}`,
          method: method.toUpperCase() as ExtractedEndpoint['method'],
          path: pathKey,
          description: operation.summary || operation.description,
          responseFields: [],
        };

        // Extract request body schema - Swagger 2.0 uses parameters with in: body, OpenAPI 3.0 uses requestBody
        if (isSwagger2) {
          const bodyParam = operation.parameters?.find((p: any) => p.in === 'body');
          if (bodyParam?.schema) {
            endpoint.requestBody = this.schemaToTemplate(bodyParam.schema);
          }
        } else if (operation.requestBody?.content?.['application/json']?.schema) {
          endpoint.requestBody = this.schemaToTemplate(
            operation.requestBody.content['application/json'].schema
          );
        }

        // Extract response fields from 200 response
        const response = operation.responses?.['200'] || operation.responses?.['201'];
        if (response) {
          // Swagger 2.0: response.schema directly, OpenAPI 3.0: response.content['application/json'].schema
          const responseSchema = isSwagger2
            ? response.schema
            : response.content?.['application/json']?.schema;

          if (responseSchema) {
            endpoint.responseFields = this.extractResponseFields(responseSchema);
          }
        }

        // Suggest check type based on endpoint name/path
        endpoint.suggestedCheckType = this.suggestCheckType(endpoint);

        config.endpoints.push(endpoint);
      }
    }

    // If we detected auth headers from parameters but no security schemes, add them as credentials
    if (!config.authType && detectedAuthHeaders.size > 0) {
      config.authType = 'api_key';
      config.authLocation = 'header';

      // Use the first header as the primary auth key name
      const headerArray = Array.from(detectedAuthHeaders);
      config.authKeyName = headerArray[0];

      // Add all detected headers as credential fields
      for (const headerName of headerArray) {
        config.credentialFields?.push({
          key: headerName.toLowerCase().replace(/[_-]/g, '_'),
          label: headerName,
          type: 'password',
          required: true,
          description: `Required header: ${headerName}`,
        });
      }
    }

    return config;
  }

  /**
   * Convert JSON Schema to request template
   */
  private schemaToTemplate(schema: any, depth = 0): Record<string, unknown> {
    if (depth > 5) return {};

    if (schema.type === 'object' && schema.properties) {
      const template: Record<string, unknown> = {};
      for (const [key, prop] of Object.entries(schema.properties)) {
        const p = prop as any;
        if (p.type === 'string') {
          template[key] = `{{${key}}}`;
        } else if (p.type === 'number' || p.type === 'integer') {
          template[key] = `{{${key}}}`;
        } else if (p.type === 'boolean') {
          template[key] = `{{${key}}}`;
        } else if (p.type === 'object') {
          template[key] = this.schemaToTemplate(p, depth + 1);
        } else if (p.type === 'array' && p.items) {
          template[key] = [this.schemaToTemplate(p.items, depth + 1)];
        }
      }
      return template;
    }

    return {};
  }

  /**
   * Extract response fields from JSON Schema
   * @param schema - The JSON schema to extract fields from
   * @param prefix - Path prefix for nested fields
   * @param contextName - Name of the parent object/array for better labeling (e.g., "nationality" instead of "items")
   */
  private extractResponseFields(schema: any, prefix = '', contextName = ''): ResponseField[] {
    const fields: ResponseField[] = [];

    // Handle array root type (e.g., when response is an array of objects)
    if (schema.type === 'array' && schema.items) {
      // Use context name if available, otherwise derive from prefix or use empty (fields go directly)
      const arrayContext = contextName || this.extractContextFromPrefix(prefix) || '';
      const itemsPrefix = prefix ? `${prefix}[]` : (arrayContext ? `${arrayContext}[]` : '');

      if (schema.items.type === 'object' && schema.items.properties) {
        fields.push(...this.extractResponseFields(schema.items, itemsPrefix, arrayContext));
      } else if (['string', 'number', 'integer', 'boolean'].includes(schema.items.type)) {
        // Array of primitives
        fields.push({
          path: itemsPrefix || 'value',
          type: this.inferFieldType(schema.items.type, itemsPrefix, schema.items.format),
          description: schema.items.description,
          example: schema.items.example,
        });
      }
      return fields;
    }

    if (schema.type === 'object' && schema.properties) {
      for (const [key, prop] of Object.entries(schema.properties)) {
        const p = prop as any;
        const fieldPath = prefix ? `${prefix}.${key}` : key;

        if (['string', 'number', 'integer', 'boolean'].includes(p.type)) {
          fields.push({
            path: fieldPath,
            type: this.inferFieldType(p.type, key, p.format),
            description: p.description,
            example: p.example,
          });
        } else if (p.type === 'object') {
          fields.push({
            path: fieldPath,
            type: 'object',
            description: p.description,
          });
          fields.push(...this.extractResponseFields(p, fieldPath, key));
        } else if (p.type === 'array') {
          fields.push({
            path: fieldPath,
            type: 'array',
            description: p.description,
          });
          if (p.items?.type === 'object') {
            // Use the array field name (singular form if possible) as context for child fields
            const singularKey = this.toSingular(key);
            fields.push(...this.extractResponseFields(p.items, `${fieldPath}[]`, singularKey));
          } else if (p.items && ['string', 'number', 'integer', 'boolean'].includes(p.items.type)) {
            // Array of primitives
            fields.push({
              path: `${fieldPath}[]`,
              type: this.inferFieldType(p.items.type, key, p.items.format),
              description: p.items.description,
            });
          }
        }
      }
    }

    return fields;
  }

  /**
   * Infer the semantic field type based on the schema type, field name, and format
   */
  private inferFieldType(schemaType: string, fieldName: string, format?: string): ResponseField['type'] {
    // Handle integer -> number
    if (schemaType === 'integer') {
      return 'number';
    }

    // Detect date types from format or field name patterns
    if (schemaType === 'string') {
      // Check OpenAPI format hints
      if (format === 'date' || format === 'date-time') {
        return 'date';
      }

      // Check field name patterns for dates
      const lowerName = fieldName.toLowerCase();
      const datePatterns = [
        'date', 'gregorian', 'hijri', 'timestamp', 'time',
        'created', 'updated', 'issued', 'expired', 'expiry',
        'birthday', 'dob', 'birthdate'
      ];
      if (datePatterns.some(pattern => lowerName.includes(pattern))) {
        return 'date';
      }
      return 'string';
    }

    // For other types (number, boolean), return as-is if valid
    if (schemaType === 'number' || schemaType === 'boolean') {
      return schemaType;
    }

    // Default to string for unknown types
    return 'string';
  }

  /**
   * Extract a meaningful context name from a path prefix
   * e.g., "parties[].identity" -> "identity", "management.managers[]" -> "manager"
   */
  private extractContextFromPrefix(prefix: string): string {
    if (!prefix) return '';
    // Remove array notation and get the last meaningful segment
    const parts = prefix.replace(/\[\]/g, '').split('.');
    const lastPart = parts[parts.length - 1];
    return this.toSingular(lastPart);
  }

  /**
   * Convert a plural word to singular (simple heuristic)
   */
  private toSingular(word: string): string {
    if (!word) return word;
    // Simple English plural rules
    if (word.endsWith('ies')) {
      return word.slice(0, -3) + 'y'; // activities -> activity
    }
    if (word.endsWith('es') && !word.endsWith('ses')) {
      return word.slice(0, -2); // statuses -> status (keep), activities handled above
    }
    if (word.endsWith('s') && !word.endsWith('ss') && word.length > 2) {
      return word.slice(0, -1); // items -> item, parties -> party (handled by ies rule)
    }
    return word;
  }

  /**
   * Suggest a check type based on endpoint characteristics
   */
  private suggestCheckType(endpoint: ExtractedEndpoint): string | undefined {
    const name = (endpoint.name + ' ' + (endpoint.description || '')).toLowerCase();
    const path = endpoint.path.toLowerCase();

    // Skip lookup/reference endpoints - they're typically not verification checks
    if (path.includes('/lookup/') || name.includes('lookup')) {
      return undefined;
    }

    // Business/Commercial Registration verification
    if (name.includes('commercial') || name.includes('registration') ||
        name.includes('business') || name.includes('company') ||
        path.includes('fullinfo') || path.includes('crn') ||
        path.includes('commercial-registration')) {
      return 'business_verification';
    }

    // Ownership verification
    if (name.includes('owner') || name.includes('partner') || name.includes('shareholder') ||
        path.includes('owners') || path.includes('owns')) {
      return 'ownership_verification';
    }

    // Management/Director verification
    if (name.includes('manager') || name.includes('director') || name.includes('board') ||
        path.includes('managers')) {
      return 'management_verification';
    }

    // Beneficiary verification (UBO)
    if (name.includes('beneficiary') || name.includes('ubo') ||
        path.includes('beneficiary')) {
      return 'beneficiary_verification';
    }

    // Capital verification
    if (name.includes('capital') || path.includes('capital')) {
      return 'capital_verification';
    }

    // Status verification
    if ((name.includes('status') && !name.includes('lookup')) || path.includes('/status/')) {
      return 'status_verification';
    }

    // Branch verification
    if (name.includes('branch') || path.includes('branches')) {
      return 'branch_verification';
    }

    // Identity verification
    if (name.includes('identity') || name.includes('kyc') || path.includes('identity')) {
      return 'identity_verification';
    }

    // Credit check
    if (name.includes('credit') || path.includes('credit')) {
      return 'credit_check';
    }

    // AML/Sanctions
    if (name.includes('aml') || name.includes('sanction') || name.includes('watchlist')) {
      return 'aml_screening';
    }

    // Document verification
    if (name.includes('document') || name.includes('passport') || name.includes('license')) {
      return 'document_verification';
    }

    // Address verification
    if (name.includes('address') || path.includes('address')) {
      return 'address_verification';
    }

    // Phone verification
    if (name.includes('phone') || name.includes('mobile') || path.includes('phone') || path.includes('mobile')) {
      return 'phone_verification';
    }

    // Email verification
    if (name.includes('email') || path.includes('email')) {
      return 'email_verification';
    }

    return undefined;
  }

  /**
   * Parse PDF document
   */
  private async parsePDF(
    fileBuffer: Buffer,
    result: ParsedDocument
  ): Promise<void> {
    result.processingSteps.push('Parsing PDF document');

    try {
      // pdf-parse v2 requires data as Uint8Array in constructor options
      const pdfParser = new PDFParse({
        verbosity: 0,
        data: new Uint8Array(fileBuffer)
      });
      await pdfParser.load();
      const textResult = await pdfParser.getText();

      // Combine text from all pages
      result.rawText = textResult.pages.map((p: any) => p.text).join('\n');

      // Check if PDF has extractable text
      if (!result.rawText || result.rawText.trim().length < 100) {
        result.warnings.push('PDF appears to be scanned/image-based. OCR will be attempted.');
        result.processingSteps.push('PDF has limited text, will use OCR');
        // Mark for OCR processing
        (result as any).needsOCR = true;
      } else {
        result.processingSteps.push(`Extracted ${result.rawText.length} characters from PDF`);
      }

      pdfParser.destroy();
    } catch (error) {
      result.errors.push(`PDF parsing failed: ${(error as Error).message}`);
    }
  }

  /**
   * Parse Word document
   */
  private async parseWord(
    fileBuffer: Buffer,
    result: ParsedDocument
  ): Promise<void> {
    result.processingSteps.push('Parsing Word document');

    try {
      // officeParser.parseOffice returns a Promise with the extracted text
      const text: string = await new Promise((resolve, reject) => {
        officeParser.parseOffice(fileBuffer, (err: Error | null, data: string) => {
          if (err) reject(err);
          else resolve(data);
        });
      });
      result.rawText = text;
      result.processingSteps.push(`Extracted ${text.length} characters from Word document`);
    } catch (error) {
      result.errors.push(`Word document parsing failed: ${(error as Error).message}`);
    }
  }

  /**
   * Parse plain text document
   */
  private async parseText(
    fileBuffer: Buffer,
    result: ParsedDocument
  ): Promise<void> {
    result.processingSteps.push('Processing text document');
    result.rawText = fileBuffer.toString('utf8');
    result.processingSteps.push(`Read ${result.rawText.length} characters`);
  }

  /**
   * Extract configuration using LLM (Groq primary, Claude fallback)
   */
  private async extractWithLLM(result: ParsedDocument): Promise<void> {
    result.processingSteps.push('Extracting configuration with LLM');

    // Check if Groq is configured
    const groqKey = await this.secretsService.getSecret('GROQ_API_KEY', {
      actorType: 'service',
    });

    if (!groqKey) {
      result.warnings.push('Groq API key not configured. Cannot extract configuration from text.');
      result.confidence = 0.1;
      return;
    }

    try {
      // Initialize Groq client
      if (!this.groqClient) {
        this.groqClient = new Groq({ apiKey: groqKey });
      }

      // Truncate text if too long
      const maxChars = 15000;
      const textToAnalyze = result.rawText!.length > maxChars
        ? result.rawText!.substring(0, maxChars) + '\n...[truncated]'
        : result.rawText!;

      const prompt = this.buildExtractionPrompt(textToAnalyze);

      const completion = await this.groqClient.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: `You are an API documentation expert. Extract API configuration details from documentation text. Always respond with valid JSON matching the requested schema. If information is not found, use null for optional fields.`,
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.1,
        max_tokens: 4000,
        response_format: { type: 'json_object' },
      });

      const responseText = completion.choices[0]?.message?.content;
      if (!responseText) {
        throw new InternalServerErrorException('Empty response from LLM');
      }

      const extracted = JSON.parse(responseText);
      result.extractedConfig = this.normalizeExtractedConfig(extracted);
      result.confidence = extracted.confidence || 0.7;
      result.processingSteps.push('LLM extraction completed');

    } catch (error) {
      this.logger.error('LLM extraction failed', error);
      result.warnings.push(`LLM extraction failed: ${(error as Error).message}`);
      result.confidence = 0.1;
    }
  }

  /**
   * Extract configuration from scanned PDF using Groq Vision
   */
  private async extractWithGroqVision(
    fileBuffer: Buffer,
    result: ParsedDocument
  ): Promise<void> {
    result.processingSteps.push('Using Groq Vision for OCR extraction');

    const groqKey = await this.secretsService.getSecret('GROQ_API_KEY', {
      actorType: 'service',
    });

    if (!groqKey) {
      result.warnings.push('Groq API key not configured. Cannot perform OCR on scanned PDF.');
      return;
    }

    try {
      if (!this.groqClient) {
        this.groqClient = new Groq({ apiKey: groqKey });
      }

      // Convert PDF buffer to base64 for vision API
      const base64Image = fileBuffer.toString('base64');

      const completion = await this.groqClient.chat.completions.create({
        model: 'llama-3.2-90b-vision-preview',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `This is a scanned API documentation PDF. Please:
1. Extract all text content you can see
2. Identify API endpoints, methods, URLs, and authentication details
3. Return the extracted information as JSON with this structure:
{
  "extractedText": "full text content from the document",
  "providerName": "name of the API",
  "baseUrl": "base URL if found",
  "authType": "api_key|bearer|basic|oauth2|custom",
  "authKeyName": "header/parameter name",
  "endpoints": [{"name": "", "method": "", "path": "", "description": ""}],
  "confidence": 0.0-1.0
}`,
              },
              {
                type: 'image_url',
                image_url: {
                  url: `data:application/pdf;base64,${base64Image}`,
                },
              },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: 4000,
      });

      const responseText = completion.choices[0]?.message?.content;
      if (responseText) {
        // Try to parse as JSON
        try {
          const jsonMatch = responseText.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const extracted = JSON.parse(jsonMatch[0]);
            result.rawText = extracted.extractedText || responseText;
            if (extracted.endpoints && extracted.endpoints.length > 0) {
              result.extractedConfig = this.normalizeExtractedConfig(extracted);
              result.confidence = extracted.confidence || 0.6;
              result.processingSteps.push('Groq Vision extraction completed');
            }
          }
        } catch {
          // If JSON parse fails, use the text for further LLM processing
          result.rawText = responseText;
          result.processingSteps.push('OCR text extracted, will process with LLM');
        }
      }
    } catch (error) {
      this.logger.error('Groq Vision extraction failed', error);
      result.warnings.push(`OCR extraction failed: ${(error as Error).message}`);
    }
  }

  /**
   * Refine low-confidence extraction using Claude
   */
  private async refineWithClaude(result: ParsedDocument): Promise<void> {
    const anthropicKey = await this.secretsService.getSecret('ANTHROPIC_API_KEY', {
      actorType: 'service',
    });

    if (!anthropicKey) {
      result.warnings.push('Anthropic API key not configured. Skipping refinement.');
      return;
    }

    result.processingSteps.push('Refining extraction with Claude');

    try {
      if (!this.anthropicClient) {
        this.anthropicClient = new Anthropic({ apiKey: anthropicKey });
      }

      const currentConfig = result.extractedConfig;
      const prompt = `I have extracted the following API configuration from documentation, but the confidence is low (${Math.round(result.confidence * 100)}%).

Current extraction:
${JSON.stringify(currentConfig, null, 2)}

Original text (truncated):
${(result.rawText || '').substring(0, 5000)}

Please review and improve this extraction. Return a corrected JSON object with the same structure:
{
  "providerName": "string",
  "baseUrl": "string",
  "authType": "api_key|bearer|basic|oauth2|custom",
  "authLocation": "header|query|body",
  "authKeyName": "string",
  "endpoints": [{"name": "", "method": "GET|POST|PUT|PATCH|DELETE", "path": "", "description": "", "responseFields": [{"path": "", "type": "string|number|boolean", "description": ""}]}],
  "credentialFields": [{"key": "", "label": "", "type": "string|password", "required": true}],
  "confidence": 0.0-1.0,
  "improvements": ["list of changes made"]
}`;

      const message = await this.anthropicClient.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4000,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
      });

      const responseText = message.content[0].type === 'text' ? message.content[0].text : '';
      if (responseText) {
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const refined = JSON.parse(jsonMatch[0]);
          result.extractedConfig = this.normalizeExtractedConfig(refined);
          result.confidence = refined.confidence || Math.min(result.confidence + 0.2, 0.9);

          if (refined.improvements && refined.improvements.length > 0) {
            result.processingSteps.push(`Claude improvements: ${refined.improvements.join(', ')}`);
          }
          result.processingSteps.push('Claude refinement completed');
        }
      }
    } catch (error) {
      this.logger.error('Claude refinement failed', error);
      result.warnings.push(`Claude refinement failed: ${(error as Error).message}`);
    }
  }

  /**
   * Build extraction prompt for LLM
   */
  private buildExtractionPrompt(text: string): string {
    return `You are an expert at extracting API configuration from documentation. Analyze the following API documentation and extract all relevant information.

=== DOCUMENTATION START ===
${text}
=== DOCUMENTATION END ===

Extract and return a JSON object with this EXACT structure:

{
  "providerName": "The name of this API (e.g., 'Veriphone', 'Twilio', 'Stripe')",
  "baseUrl": "The base URL for API calls INCLUDING version path (e.g., 'https://api.example.com/v2')",
  "authType": "api_key or bearer or basic or oauth2 or custom",
  "authLocation": "header or query - WHERE the authentication is sent",
  "authKeyName": "The parameter/header name for auth (e.g., 'key', 'api_key', 'Authorization', 'X-API-Key')",
  "endpoints": [
    {
      "name": "Human-readable name (e.g., 'Phone Verification', 'Validate Number')",
      "method": "One of: GET, POST, PUT, PATCH, DELETE (pick exactly one)",
      "path": "The endpoint path starting with / (e.g., '/verify', '/validate')",
      "description": "What this endpoint does",
      "requestParams": [
        {
          "name": "parameter name",
          "type": "string or number or boolean",
          "required": true,
          "description": "what this parameter is for"
        }
      ],
      "responseFields": [
        {
          "path": "The JSON path to this field in the response (e.g., 'phone_valid', 'data.status')",
          "type": "string or number or boolean or array",
          "description": "What this field represents"
        }
      ],
      "suggestedCheckType": "phone_verification or identity_verification or credit_check or aml_screening or document_verification or address_verification or email_verification or business_verification"
    }
  ],
  "credentialFields": [
    {
      "key": "api_key",
      "label": "API Key",
      "type": "password",
      "required": true,
      "description": "Your API key from the provider dashboard"
    }
  ],
  "confidence": 0.85
}

EXTRACTION RULES:
1. Look for the BASE URL carefully - it should include any version prefix (like /v1, /v2)
2. For authLocation: if credentials go in URL params (like ?key=xxx) use "query", if in headers use "header"
3. Extract ALL response fields that could be useful for verification rules (status, valid flags, types, etc.)
4. For responseFields, use the exact JSON path as it appears in the API response
5. Include common response fields like: status, phone_valid, phone_type, carrier, country_code, e164, etc.
6. If the API uses query parameter authentication, authKeyName should be the query param name (e.g., "key")
7. Set confidence between 0.7-0.95 based on how complete the documentation is

Return ONLY the JSON object, no other text.`;
  }

  /**
   * Normalize extracted config from LLM response
   */
  private normalizeExtractedConfig(extracted: any): ExtractedProviderConfig {
    return {
      providerName: extracted.providerName || undefined,
      baseUrl: extracted.baseUrl || undefined,
      authType: extracted.authType || undefined,
      authLocation: extracted.authLocation || undefined,
      authKeyName: extracted.authKeyName || undefined,
      endpoints: (extracted.endpoints || []).map((e: any) => ({
        name: e.name || 'Unknown',
        method: this.normalizeHttpMethod(e.method),
        path: e.path || '/',
        description: e.description,
        requestBody: e.requestBody,
        requestParams: (e.requestParams || []).map((p: any) => ({
          name: p.name,
          type: p.type || 'string',
          required: p.required !== false,
          description: p.description,
        })),
        responseFields: (e.responseFields || []).map((f: any) => ({
          path: f.path,
          type: f.type || 'string',
          description: f.description,
        })),
        suggestedCheckType: e.suggestedCheckType,
      })),
      credentialFields: (extracted.credentialFields || []).map((f: any) => ({
        key: f.key,
        label: f.label || f.key,
        type: f.type || 'string',
        required: f.required !== false,
        description: f.description,
      })),
    };
  }

  /**
   * Normalize HTTP method from LLM response
   * Handles cases where LLM returns multiple methods like "GET, POST" or "GET or POST"
   */
  private normalizeHttpMethod(method: string | undefined): ExtractedEndpoint['method'] {
    if (!method) return 'GET';

    // Take only the first method if multiple are provided (e.g., "GET, POST" -> "GET")
    const normalized = method.toUpperCase().split(/[,\s]+/)[0].trim();

    // Validate it's a known HTTP method
    const validMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
    if (validMethods.includes(normalized as any)) {
      return normalized as ExtractedEndpoint['method'];
    }

    return 'GET'; // Default fallback
  }

  /**
   * Validate extracted configuration
   */
  private validateExtractedConfig(result: ParsedDocument): void {
    const config = result.extractedConfig;
    if (!config) return;

    // Check for required fields
    if (!config.endpoints || config.endpoints.length === 0) {
      result.warnings.push('No endpoints were extracted from the document');
      result.confidence = Math.min(result.confidence, 0.3);
    }

    // Validate base URL format
    if (config.baseUrl && !config.baseUrl.startsWith('http')) {
      result.warnings.push('Base URL may be incomplete or invalid');
    }

    // Check auth configuration
    if (!config.authType) {
      result.warnings.push('Authentication method could not be determined');
    }

    // Validate endpoints
    for (const endpoint of config.endpoints || []) {
      if (!endpoint.path.startsWith('/')) {
        endpoint.path = '/' + endpoint.path;
      }
    }
  }

  /**
   * Convert ExtractedProviderConfig to ProviderApiConfig format
   * This creates the api_config JSON that ConfigurableAdapter needs to work
   */
  toProviderApiConfig(
    providerCode: string,
    extractedConfig: ExtractedProviderConfig
  ): import('../adapters/configurable.adapter').ProviderApiConfig {
    // Build check types from endpoints
    const checkTypes: Record<string, import('../adapters/configurable.adapter').EndpointConfig> = {};

    for (const endpoint of extractedConfig.endpoints) {
      // Generate check type code from endpoint name or suggested check type
      const checkTypeCode = (endpoint.suggestedCheckType || endpoint.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

      // Skip if empty code
      if (!checkTypeCode) continue;

      // Build field mappings from response fields
      const fieldMappings: import('../adapters/configurable.adapter').FieldMapping[] =
        (endpoint.responseFields || []).map(field => ({
          source: field.path,
          target: field.path,
          transform: this.getTransformForType(field.type),
        }));

      // Build the endpoint config
      checkTypes[checkTypeCode] = {
        method: endpoint.method === 'DELETE' ? 'GET' : endpoint.method,
        path: endpoint.path,
        bodyTemplate: endpoint.requestBody,
        fieldMappings,
      };
    }

    // Build auth configuration
    const auth: import('../adapters/configurable.adapter').ProviderApiConfig['auth'] = {
      type: extractedConfig.authType || 'api_key',
      location: extractedConfig.authLocation || 'header',
      keyName: extractedConfig.authKeyName || (extractedConfig.authType === 'bearer' ? 'Authorization' : 'X-API-Key'),
    };

    // Add value template based on auth type
    if (extractedConfig.authType === 'bearer') {
      auth.valueTemplate = 'Bearer {{api_key}}';
    } else if (extractedConfig.authType === 'basic') {
      auth.valueTemplate = 'Basic {{credentials}}';
    }

    return {
      providerCode,
      providerName: extractedConfig.providerName || providerCode,
      baseUrl: extractedConfig.baseUrl || '',
      auth,
      timeout: 30000,
      retry: {
        maxAttempts: 3,
        delayMs: 1000,
        backoffMultiplier: 2,
      },
      checkTypes,
    };
  }

  /**
   * Get the transform type for a response field type
   */
  private getTransformForType(
    type: ResponseField['type']
  ): import('../adapters/configurable.adapter').FieldMapping['transform'] | undefined {
    switch (type) {
      case 'number':
        return 'number';
      case 'boolean':
        return 'boolean';
      case 'string':
      case 'date':
        return 'string';
      default:
        return undefined;
    }
  }

  /**
   * Get supported file formats
   */
  getSupportedFormats(): { extension: string; mimeTypes: string[]; description: string }[] {
    return [
      {
        extension: '.yaml, .yml',
        mimeTypes: ['application/x-yaml', 'text/yaml'],
        description: 'OpenAPI/Swagger YAML specification',
      },
      {
        extension: '.json',
        mimeTypes: ['application/json'],
        description: 'OpenAPI/Swagger JSON specification',
      },
      {
        extension: '.pdf',
        mimeTypes: ['application/pdf'],
        description: 'PDF documentation',
      },
      {
        extension: '.docx, .doc',
        mimeTypes: [
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/msword',
        ],
        description: 'Microsoft Word documentation',
      },
      {
        extension: '.txt',
        mimeTypes: ['text/plain'],
        description: 'Plain text documentation',
      },
    ];
  }
}
