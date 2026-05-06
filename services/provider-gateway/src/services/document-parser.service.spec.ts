import { Test, TestingModule } from '@nestjs/testing';
import { DocumentParserService, CrawlOptions, ExtractedProviderConfig, ExtractedEndpoint, CredentialField } from './document-parser.service';
import { PlatformSecretsService } from './platform-secrets.service';

// Mock axios
jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('DocumentParserService - Crawling Functions', () => {
  let service: DocumentParserService;
  let mockSecretsService: jest.Mocked<PlatformSecretsService>;

  beforeEach(async () => {
    mockSecretsService = {
      getSecret: jest.fn().mockResolvedValue(null),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentParserService,
        {
          provide: PlatformSecretsService,
          useValue: mockSecretsService,
        },
      ],
    }).compile();

    service = module.get<DocumentParserService>(DocumentParserService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('extractDocumentationLinks()', () => {
    // Access private method for testing
    const callExtractLinks = (html: string, baseUrl: string, options: CrawlOptions) => {
      return (service as any).extractDocumentationLinks(html, baseUrl, options);
    };

    it('should extract links from nav elements', () => {
      const html = `
        <html>
          <nav>
            <a href="/docs/guide/">Guide</a>
            <a href="/docs/api/">API</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/docs/guide/');
      expect(links).toContain('https://example.com/docs/api/');
    });

    it('should extract links from sidebar elements', () => {
      const html = `
        <html>
          <div class="sidebar">
            <a href="/docs/reference/">Reference</a>
          </div>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/docs/reference/');
    });

    it('should extract links from menu elements', () => {
      const html = `
        <html>
          <div class="menu">
            <a href="/api/endpoints/">Endpoints</a>
          </div>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/api/endpoints/');
    });

    it('should filter by docs-only strategy', () => {
      const html = `
        <html>
          <nav>
            <a href="/docs/guide/">Guide</a>
            <a href="/about/">About</a>
            <a href="/contact/">Contact</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/docs/guide/');
      expect(links).not.toContain('https://example.com/about/');
      expect(links).not.toContain('https://example.com/contact/');
    });

    it('should allow all same-domain links with same-domain strategy', () => {
      const html = `
        <html>
          <nav>
            <a href="/docs/guide/">Guide</a>
            <a href="/about/">About</a>
            <a href="https://other.com/page/">External</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'same-domain' });
      expect(links).toContain('https://example.com/docs/guide/');
      expect(links).toContain('https://example.com/about/');
      expect(links).not.toContain('https://other.com/page/');
    });

    it('should respect custom linkPatterns', () => {
      const html = `
        <html>
          <nav>
            <a href="/custom-path/page/">Custom</a>
            <a href="/docs/guide/">Guide</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', {
        followStrategy: 'docs-only',
        linkPatterns: ['/custom-path/'],
      });
      expect(links).toContain('https://example.com/custom-path/page/');
      expect(links).not.toContain('https://example.com/docs/guide/');
    });

    it('should ignore mailto, tel, javascript links', () => {
      const html = `
        <html>
          <nav>
            <a href="mailto:test@example.com">Email</a>
            <a href="tel:+1234567890">Phone</a>
            <a href="javascript:void(0)">JS</a>
            <a href="/docs/guide/">Guide</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/docs/guide/');
      expect(links).toHaveLength(1);
    });

    it('should ignore anchor links', () => {
      const html = `
        <html>
          <nav>
            <a href="#section">Section</a>
            <a href="/docs/guide/">Guide</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/docs/guide/');
      expect(links).toHaveLength(1);
    });

    it('should handle relative URLs', () => {
      const html = `
        <html>
          <nav>
            <a href="guide/">Guide</a>
            <a href="../api/reference/">Reference</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com/docs/', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/docs/guide/');
      expect(links).toContain('https://example.com/api/reference/');
    });

    it('should deduplicate links', () => {
      const html = `
        <html>
          <nav>
            <a href="/docs/guide/">Guide</a>
            <a href="/docs/guide/">Guide Again</a>
          </nav>
          <aside>
            <a href="/docs/guide/">Guide Third</a>
          </aside>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toHaveLength(1);
      expect(links).toContain('https://example.com/docs/guide/');
    });

    it('should return empty array for no matches', () => {
      const html = `
        <html>
          <body>
            <p>No links here</p>
          </body>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toEqual([]);
    });

    it('should strip hash fragments from URLs', () => {
      const html = `
        <html>
          <nav>
            <a href="/docs/guide/#section">Guide</a>
          </nav>
        </html>
      `;
      const links = callExtractLinks(html, 'https://example.com', { followStrategy: 'docs-only' });
      expect(links).toContain('https://example.com/docs/guide/');
      expect(links).not.toContain('https://example.com/docs/guide/#section');
    });
  });

  describe('mergeExtractedConfigs()', () => {
    // Access private method for testing
    const callMerge = (configs: ExtractedProviderConfig[]) => {
      return (service as any).mergeExtractedConfigs(configs);
    };

    it('should deduplicate endpoints by method:path', () => {
      const configs: ExtractedProviderConfig[] = [
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [
            { name: 'Get Users', method: 'GET', path: '/users' },
            { name: 'Create User', method: 'POST', path: '/users' },
          ],
        },
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [
            { name: 'Get Users Duplicate', method: 'GET', path: '/users' },
            { name: 'Delete User', method: 'DELETE', path: '/users/{id}' },
          ],
        },
      ];

      const merged = callMerge(configs);
      expect(merged.endpoints).toHaveLength(3);

      const methods = merged.endpoints.map((e: ExtractedEndpoint) => `${e.method}:${e.path}`);
      expect(methods).toContain('GET:/users');
      expect(methods).toContain('POST:/users');
      expect(methods).toContain('DELETE:/users/{id}');
    });

    it('should use config with most endpoints for base info', () => {
      const configs: ExtractedProviderConfig[] = [
        {
          providerName: 'Small API',
          baseUrl: 'https://small.example.com',
          authType: 'basic',
          endpoints: [
            { name: 'Endpoint 1', method: 'GET', path: '/one' },
          ],
        },
        {
          providerName: 'Large API',
          baseUrl: 'https://large.example.com',
          authType: 'bearer',
          endpoints: [
            { name: 'Endpoint A', method: 'GET', path: '/a' },
            { name: 'Endpoint B', method: 'GET', path: '/b' },
            { name: 'Endpoint C', method: 'GET', path: '/c' },
          ],
        },
      ];

      const merged = callMerge(configs);
      expect(merged.providerName).toBe('Large API');
      expect(merged.baseUrl).toBe('https://large.example.com');
      expect(merged.authType).toBe('bearer');
    });

    it('should merge response fields from duplicates', () => {
      const configs: ExtractedProviderConfig[] = [
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [
            { name: 'Get Users', method: 'GET', path: '/users', responseFields: [] },
          ],
        },
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [
            {
              name: 'Get Users',
              method: 'GET',
              path: '/users',
              responseFields: [
                { path: 'id', type: 'number' },
                { path: 'name', type: 'string' },
              ],
            },
          ],
        },
      ];

      const merged = callMerge(configs);
      const usersEndpoint = merged.endpoints.find((e: ExtractedEndpoint) => e.path === '/users');
      expect(usersEndpoint?.responseFields).toHaveLength(2);
    });

    it('should merge credential fields', () => {
      const configs: ExtractedProviderConfig[] = [
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [],
          credentialFields: [
            { key: 'api_key', label: 'API Key', type: 'password', required: true },
          ],
        },
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [],
          credentialFields: [
            { key: 'api_key', label: 'API Key Duplicate', type: 'password', required: true },
            { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
          ],
        },
      ];

      const merged = callMerge(configs);
      expect(merged.credentialFields).toHaveLength(2);

      const keys = merged.credentialFields?.map((c: CredentialField) => c.key);
      expect(keys).toContain('api_key');
      expect(keys).toContain('client_secret');
    });

    it('should handle empty configs array', () => {
      const merged = callMerge([]);
      expect(merged.providerName).toBe('');
      expect(merged.baseUrl).toBe('');
      expect(merged.endpoints).toEqual([]);
      expect(merged.credentialFields).toEqual([]);
    });

    it('should handle single config', () => {
      const configs: ExtractedProviderConfig[] = [
        {
          providerName: 'Single API',
          baseUrl: 'https://single.example.com',
          authType: 'api_key',
          endpoints: [
            { name: 'Get Data', method: 'GET', path: '/data' },
          ],
          credentialFields: [
            { key: 'key', label: 'Key', type: 'password', required: true },
          ],
        },
      ];

      const merged = callMerge(configs);
      expect(merged.providerName).toBe('Single API');
      expect(merged.baseUrl).toBe('https://single.example.com');
      expect(merged.endpoints).toHaveLength(1);
      expect(merged.credentialFields).toHaveLength(1);
    });

    it('should merge request params from duplicates', () => {
      const configs: ExtractedProviderConfig[] = [
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [
            { name: 'Search', method: 'GET', path: '/search', requestParams: [] },
          ],
        },
        {
          providerName: 'Test API',
          baseUrl: 'https://api.example.com',
          endpoints: [
            {
              name: 'Search',
              method: 'GET',
              path: '/search',
              requestParams: [
                { name: 'query', type: 'string', required: true },
                { name: 'limit', type: 'number', required: false },
              ],
            },
          ],
        },
      ];

      const merged = callMerge(configs);
      const searchEndpoint = merged.endpoints.find((e: ExtractedEndpoint) => e.path === '/search');
      expect(searchEndpoint?.requestParams).toHaveLength(2);
    });
  });

  describe('delay()', () => {
    // Access private method for testing
    const callDelay = (ms: number) => {
      return (service as any).delay(ms);
    };

    it('should delay for specified milliseconds', async () => {
      const start = Date.now();
      await callDelay(100);
      const elapsed = Date.now() - start;

      // Allow some tolerance for timing
      expect(elapsed).toBeGreaterThanOrEqual(90);
      expect(elapsed).toBeLessThan(200);
    });

    it('should resolve immediately for 0ms delay', async () => {
      const start = Date.now();
      await callDelay(0);
      const elapsed = Date.now() - start;

      expect(elapsed).toBeLessThan(50);
    });
  });

  describe('crawlDocumentationSite()', () => {
    // These tests require mocking axios and are more integration-like
    // We'll test the key behaviors

    beforeEach(() => {
      jest.useFakeTimers({ advanceTimers: true });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should respect maxPages limit', async () => {
      // Setup mock to return pages with more links
      let callCount = 0;
      mockedAxios.get = jest.fn().mockImplementation(() => {
        callCount++;
        return Promise.resolve({
          status: 200,
          headers: { 'content-type': 'text/html' },
          data: `
            <html>
              <nav>
                <a href="/docs/page${callCount + 1}/">Next</a>
                <a href="/docs/page${callCount + 2}/">More</a>
              </nav>
              <main>Some API content with POST /api/endpoint${callCount}</main>
            </html>
          `,
        });
      });

      const result = {
        format: 'text' as const,
        confidence: 0.5,
        errors: [] as string[],
        warnings: [] as string[],
        processingSteps: [] as string[],
        extractedConfig: {
          providerName: 'Test',
          baseUrl: 'https://api.example.com',
          endpoints: [{ name: 'Initial', method: 'GET' as const, path: '/initial' }],
        },
      };

      const crawlOptions: CrawlOptions = {
        followStrategy: 'docs-only',
        maxPages: 3,
        maxDepth: 2,
      };

      // Call private method
      await (service as any).crawlDocumentationSite(
        '<html><nav><a href="/docs/page1/">Page 1</a></nav></html>',
        'https://example.com/docs/',
        result,
        crawlOptions,
        2, // maxDepth
        3  // maxPages
      );

      // Should have made at most 2 additional requests (3 total pages - 1 initial)
      expect(callCount).toBeLessThanOrEqual(2);
    });

    it('should track visited URLs and not revisit', async () => {
      const visitedUrls: string[] = [];

      mockedAxios.get = jest.fn().mockImplementation((url: string) => {
        visitedUrls.push(url);
        return Promise.resolve({
          status: 200,
          headers: { 'content-type': 'text/html' },
          data: `
            <html>
              <nav>
                <a href="/docs/page1/">Page 1</a>
                <a href="/docs/page2/">Page 2</a>
              </nav>
              <main>Content</main>
            </html>
          `,
        });
      });

      const result = {
        format: 'text' as const,
        confidence: 0.5,
        errors: [] as string[],
        warnings: [] as string[],
        processingSteps: [] as string[],
      };

      await (service as any).crawlDocumentationSite(
        `<html>
          <nav>
            <a href="/docs/page1/">Page 1</a>
            <a href="/docs/page1/">Page 1 Again</a>
          </nav>
        </html>`,
        'https://example.com/docs/',
        result,
        { followStrategy: 'docs-only' },
        2,
        10
      );

      // Count occurrences of page1
      const page1Count = visitedUrls.filter(u => u.includes('page1')).length;
      expect(page1Count).toBeLessThanOrEqual(1);
    });
  });

  describe('isValidEndpoint()', () => {
    // Access private method for testing
    const callIsValid = (endpoint: Partial<ExtractedEndpoint>) => {
      return (service as any).isValidEndpoint(endpoint);
    };

    it('should return false for endpoint without path', () => {
      const endpoint = { name: 'Test', method: 'GET' as const };
      expect(callIsValid(endpoint)).toBe(false);
    });

    it('should return false for endpoint without method', () => {
      const endpoint = { name: 'Test', path: '/users' };
      expect(callIsValid(endpoint)).toBe(false);
    });

    it('should return false for invalid HTTP method', () => {
      const endpoint = { name: 'Test', method: 'INVALID' as any, path: '/users' };
      expect(callIsValid(endpoint)).toBe(false);
    });

    it('should return false for path not starting with /', () => {
      const endpoint = { name: 'Test', method: 'GET' as const, path: 'users' };
      expect(callIsValid(endpoint)).toBe(false);
    });

    it('should return true for valid GET endpoint', () => {
      const endpoint = { name: 'Get Users', method: 'GET' as const, path: '/users' };
      expect(callIsValid(endpoint)).toBe(true);
    });

    it('should return true for valid POST endpoint', () => {
      const endpoint = { name: 'Create User', method: 'POST' as const, path: '/users' };
      expect(callIsValid(endpoint)).toBe(true);
    });

    it('should return true for valid DELETE endpoint', () => {
      const endpoint = { name: 'Delete User', method: 'DELETE' as const, path: '/users/{id}' };
      expect(callIsValid(endpoint)).toBe(true);
    });
  });

  describe('isValidFetchUrl()', () => {
    // Access private method for testing
    const callIsValidUrl = (url: string) => {
      return (service as any).isValidFetchUrl(url);
    };

    it('should return true for https URLs', () => {
      expect(callIsValidUrl('https://example.com/docs')).toBe(true);
    });

    it('should return true for http URLs', () => {
      expect(callIsValidUrl('http://example.com/docs')).toBe(true);
    });

    it('should return false for ftp URLs', () => {
      expect(callIsValidUrl('ftp://example.com/file')).toBe(false);
    });

    it('should return false for invalid URLs', () => {
      expect(callIsValidUrl('not-a-url')).toBe(false);
    });

    it('should return false for empty string', () => {
      expect(callIsValidUrl('')).toBe(false);
    });
  });

  describe('fetchWithRetry()', () => {
    // Access private method for testing
    const callFetch = (url: string, options?: any) => {
      return (service as any).fetchWithRetry(url, options);
    };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should return data on successful fetch', async () => {
      mockedAxios.get = jest.fn().mockResolvedValueOnce({
        status: 200,
        headers: { 'content-type': 'text/html' },
        data: '<html>Test</html>',
      });

      const result = await callFetch('https://example.com');
      expect(result).toEqual({
        data: '<html>Test</html>',
        contentType: 'text/html',
      });
    });

    it('should retry on failure and succeed', async () => {
      mockedAxios.get = jest.fn()
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          status: 200,
          headers: { 'content-type': 'text/html' },
          data: '<html>Success</html>',
        });

      const result = await callFetch('https://example.com', { retryDelay: 10 });
      expect(result).toEqual({
        data: '<html>Success</html>',
        contentType: 'text/html',
      });
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
    });

    it('should handle rate limiting (429)', async () => {
      mockedAxios.get = jest.fn()
        .mockResolvedValueOnce({
          status: 429,
          headers: { 'retry-after': '1' },
          data: 'Rate limited',
        })
        .mockResolvedValueOnce({
          status: 200,
          headers: { 'content-type': 'text/html' },
          data: '<html>Success</html>',
        });

      const result = await callFetch('https://example.com', { retryDelay: 10 });
      expect(result).toEqual({
        data: '<html>Success</html>',
        contentType: 'text/html',
      });
    });

    it('should return null after max retries', async () => {
      mockedAxios.get = jest.fn().mockRejectedValue(new Error('Network error'));

      const result = await callFetch('https://example.com', {
        maxRetries: 2,
        retryDelay: 10,
      });
      expect(result).toBeNull();
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
    });
  });
});
