'use client';

import { Spinner } from '@/components/ui';

interface ExecutionStatusProps {
  message?: string;
}

/**
 * ExecutionStatus - Shows loading state during workflow execution
 */
export function ExecutionStatus({ message = 'Processing...' }: ExecutionStatusProps) {
  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-8">
      <div className="text-center">
        {/* Animated spinner */}
        <div className="relative w-16 h-16 mx-auto mb-6">
          <Spinner size="lg" />
        </div>

        {/* Message */}
        <h3 className="text-lg font-medium text-slate-200 mb-2">{message}</h3>
        <p className="text-slate-500 text-sm">
          Please wait while we verify your information...
        </p>

        {/* Progress dots animation */}
        <div className="flex justify-center gap-1 mt-6">
          <div className="w-2 h-2 rounded-full bg-purple-500 animate-bounce" style={{ animationDelay: '0ms' }} />
          <div className="w-2 h-2 rounded-full bg-purple-500 animate-bounce" style={{ animationDelay: '150ms' }} />
          <div className="w-2 h-2 rounded-full bg-purple-500 animate-bounce" style={{ animationDelay: '300ms' }} />
        </div>
      </div>
    </div>
  );
}
