'use client';

import { useState, useCallback, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { adminApi, ParsedDocument } from '@/lib/api';

interface DocumentUploaderProps {
  onParseComplete: (result: ParsedDocument) => void;
  onError?: (error: string) => void;
}

type InputMode = 'file' | 'url';

interface CrawlOptions {
  maxDepth?: number;
  maxPages?: number;
  followStrategy?: 'none' | 'docs-only' | 'same-domain';
}

export function DocumentUploader({ onParseComplete, onError }: DocumentUploaderProps) {
  const [inputMode, setInputMode] = useState<InputMode>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [enableCrawl, setEnableCrawl] = useState(false);
  const [showAdvancedCrawl, setShowAdvancedCrawl] = useState(false);
  const [maxPages, setMaxPages] = useState(10);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch supported formats
  const { data: formatsData } = useQuery({
    queryKey: ['supportedFormats'],
    queryFn: () => adminApi.providers.documentation.getSupportedFormats(),
    staleTime: 1000 * 60 * 60, // 1 hour
  });

  // Parse file mutation
  // Note: Same handling as URL parsing - response may or may not be unwrapped
  const parseFileMutation = useMutation({
    mutationFn: (file: File) => adminApi.providers.documentation.parse(file),
    onSuccess: (result) => {
      const response = result as any;
      // If response has 'format' field, it's already the ParsedDocument (unwrapped)
      if ('format' in response) {
        onParseComplete(response as ParsedDocument);
      } else if (response.success && response.data) {
        onParseComplete(response.data);
      } else if (response.data) {
        onParseComplete(response.data);
      } else {
        const errorMsg = response.error || response.errors?.[0] || 'Failed to parse document';
        onError?.(errorMsg);
      }
      setSelectedFile(null);
    },
    onError: (error) => {
      onError?.((error as Error).message);
      setSelectedFile(null);
    },
  });

  // Parse URL mutation
  // Note: The response interceptor in api.ts unwraps { success, data } -> data
  // BUT parseFromUrl returns { success, data, error } wrapper (not unwrapped for this endpoint)
  // Because the backend returns { success: boolean, data: ParsedDocument }
  const parseUrlMutation = useMutation({
    mutationFn: (params: { url: string; crawlOptions?: CrawlOptions }) =>
      adminApi.providers.documentation.parseFromUrl(params.url, params.crawlOptions),
    onSuccess: (result) => {
      // Handle both wrapped and unwrapped response formats
      const response = result as any;
      // If response has 'format' field, it's already the ParsedDocument (unwrapped)
      // If response has 'success' field, it's still wrapped
      if ('format' in response) {
        // Already unwrapped - this IS the ParsedDocument
        onParseComplete(response as ParsedDocument);
      } else if (response.success && response.data) {
        // Still wrapped
        onParseComplete(response.data);
      } else if (response.data) {
        // Wrapped but no success field (edge case)
        onParseComplete(response.data);
      } else {
        // Error case
        const errorMsg = response.error || response.errors?.[0] || 'Failed to parse documentation from URL';
        onError?.(errorMsg);
      }
    },
    onError: (error) => {
      onError?.((error as Error).message);
    },
  });

  const isPending = parseFileMutation.isPending || parseUrlMutation.isPending;

  // Handle drag events
  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFile(files[0]);
    }
  }, []);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFile(files[0]);
    }
  }, []);

  const handleFile = (file: File) => {
    // Validate file size
    const maxSize = formatsData?.maxFileSize || 10 * 1024 * 1024;
    if (file.size > maxSize) {
      onError?.(`File size exceeds maximum of ${formatsData?.maxFileSizeFormatted || '10MB'}`);
      return;
    }

    setSelectedFile(file);
    parseFileMutation.mutate(file);
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) {
      onError?.('Please enter a URL');
      return;
    }

    // Validate URL
    try {
      new URL(urlInput);
    } catch {
      onError?.('Please enter a valid URL');
      return;
    }

    const crawlOptions: CrawlOptions | undefined = enableCrawl
      ? {
          followStrategy: 'docs-only',
          maxDepth: 2,
          maxPages: maxPages,
        }
      : undefined;

    parseUrlMutation.mutate({ url: urlInput, crawlOptions });
  };

  const openFileDialog = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="space-y-4">
      {/* Mode Toggle */}
      <div className="flex gap-2 p-1 bg-slate-700/50 rounded-lg">
        <button
          type="button"
          onClick={() => setInputMode('file')}
          className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
            inputMode === 'file'
              ? 'bg-slate-600 text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Upload File
        </button>
        <button
          type="button"
          onClick={() => setInputMode('url')}
          className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
            inputMode === 'url'
              ? 'bg-slate-600 text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          From URL
        </button>
      </div>

      {inputMode === 'file' ? (
        /* File Upload */
        <div
          className={`
            relative border-2 border-dashed rounded-lg p-4 sm:p-8 text-center transition-colors
            ${isDragging ? 'border-purple-500 bg-purple-500/10' : 'border-slate-600 hover:border-slate-500'}
            ${isPending ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}
          `}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={openFileDialog}
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".json,.yaml,.yml,.pdf,.doc,.docx,.txt"
            onChange={handleFileSelect}
          />

          {parseFileMutation.isPending ? (
            <div className="space-y-3">
              <div className="animate-spin w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full mx-auto" />
              <p className="text-slate-300 font-medium">Parsing document...</p>
              <p className="text-sm text-slate-400">
                {selectedFile?.name}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="w-12 h-12 mx-auto text-slate-500">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                  />
                </svg>
              </div>
              <div>
                <p className="text-slate-300 font-medium">
                  {isDragging ? 'Drop your file here' : 'Drag and drop API documentation'}
                </p>
                <p className="text-sm text-slate-400 mt-1">
                  or click to browse
                </p>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* URL Input - Using div instead of form to avoid nested form issues */
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              API Documentation URL
            </label>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                // Allow Enter key to submit
                if (e.key === 'Enter' && !isPending && urlInput.trim()) {
                  e.preventDefault();
                  handleUrlSubmit(e as any);
                }
              }}
              placeholder="https://api.example.com/docs/openapi.yaml"
              className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600 text-white placeholder-slate-400 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              disabled={isPending}
            />
            <p className="text-xs text-slate-400 mt-1">
              Enter a URL to an OpenAPI spec, Swagger JSON, or API documentation page
            </p>
          </div>

          {/* Crawl Options */}
          <div className="bg-slate-700/30 border border-slate-600/30 rounded-lg p-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={enableCrawl}
                onChange={(e) => setEnableCrawl(e.target.checked)}
                className="w-4 h-4 text-purple-500 bg-slate-700 border-slate-600 rounded focus:ring-purple-500 focus:ring-offset-slate-800"
                disabled={isPending}
              />
              <div>
                <span className="text-sm font-medium text-slate-300">
                  Follow documentation links
                </span>
                <p className="text-xs text-slate-400">
                  Crawl related pages to extract more endpoints
                </p>
              </div>
            </label>

            {enableCrawl && (
              <div className="mt-3 pl-7 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowAdvancedCrawl(!showAdvancedCrawl)}
                  className="text-xs text-purple-400 hover:text-purple-300 flex items-center gap-1"
                >
                  <svg
                    className={`w-3 h-3 transition-transform ${showAdvancedCrawl ? 'rotate-90' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  Advanced options
                </button>

                {showAdvancedCrawl && (
                  <div className="space-y-2 bg-slate-800/50 rounded p-2">
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">
                        Maximum pages to crawl: {maxPages}
                      </label>
                      <input
                        type="range"
                        min={2}
                        max={20}
                        value={maxPages}
                        onChange={(e) => setMaxPages(parseInt(e.target.value))}
                        className="w-full h-2 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-purple-500"
                        disabled={isPending}
                      />
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>2</span>
                        <span>20</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleUrlSubmit as any}
            disabled={isPending || !urlInput.trim()}
            className="w-full px-4 py-3 bg-purple-600 text-white font-medium rounded-lg hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
          >
            {parseUrlMutation.isPending ? (
              <>
                <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
                Fetching & Parsing...
              </>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                Fetch & Parse
              </>
            )}
          </button>
        </div>
      )}

      {/* Supported Formats (only show for file mode) */}
      {inputMode === 'file' && (
        <div className="bg-slate-700/30 border border-slate-600/30 rounded-lg p-4">
          <h4 className="text-sm font-medium text-slate-300 mb-2">Supported Formats</h4>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {formatsData?.formats.map((format) => (
              <div
                key={format.extension}
                className="flex items-center gap-2 text-sm text-slate-400"
              >
                <span className="w-2 h-2 bg-green-500 rounded-full" />
                <span className="font-mono text-xs">{format.extension}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Maximum file size: {formatsData?.maxFileSizeFormatted || '10MB'}
          </p>
        </div>
      )}

      {/* Instructions */}
      <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
        <h4 className="text-sm font-medium text-blue-300 mb-2">How it works</h4>
        <ol className="text-sm text-blue-400 space-y-1 list-decimal list-inside">
          {inputMode === 'file' ? (
            <>
              <li>Upload your API documentation (OpenAPI spec, PDF, Word, or text)</li>
              <li>Our system will automatically extract endpoint configurations</li>
              <li>Review and adjust the extracted settings before saving</li>
              <li>OpenAPI/Swagger specs provide the highest accuracy</li>
            </>
          ) : (
            <>
              <li>Paste the URL to your API documentation or OpenAPI spec</li>
              <li>We'll fetch and analyze the page for API endpoints</li>
              <li>Works best with OpenAPI/Swagger spec URLs (JSON or YAML)</li>
              <li>Can also extract from HTML documentation pages</li>
            </>
          )}
        </ol>
      </div>
    </div>
  );
}
