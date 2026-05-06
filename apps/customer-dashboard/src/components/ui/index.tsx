'use client';

import { cn } from '@/lib/utils';
import { ReactNode } from 'react';

// ========================================
// Loading Components
// ========================================

export function Spinner({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const sizeClasses = {
    sm: 'spinner spinner-sm',
    md: 'spinner',
    lg: 'spinner spinner-lg',
  };

  return <div className={cn(sizeClasses[size], className)} />;
}

export function LoadingDots({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <div className="w-2 h-2 rounded-full bg-purple-500 animate-bounce [animation-delay:-0.3s]" />
      <div className="w-2 h-2 rounded-full bg-purple-500 animate-bounce [animation-delay:-0.15s]" />
      <div className="w-2 h-2 rounded-full bg-purple-500 animate-bounce" />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} />;
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cn('glass-card p-6 space-y-4', className)}>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  );
}

export function PageLoader({ message = 'Loading...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
      <div className="relative">
        <div className="w-16 h-16 border-4 border-slate-700 border-t-purple-500 rounded-full animate-spin" />
        <div className="absolute inset-0 w-16 h-16 border-4 border-transparent border-b-purple-400/30 rounded-full animate-spin-slow" />
      </div>
      <p className="text-slate-400 text-sm animate-pulse">{message}</p>
    </div>
  );
}

// ========================================
// Status Components
// ========================================

type StatusType = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary';

export function StatusBadge({
  status,
  children,
  icon,
  pulse,
}: {
  status: StatusType;
  children: ReactNode;
  icon?: ReactNode;
  pulse?: boolean;
}) {
  const statusClasses = {
    success: 'badge-success',
    warning: 'badge-warning',
    danger: 'badge-danger',
    info: 'badge-info',
    neutral: 'badge-neutral',
    primary: 'badge-primary',
  };

  return (
    <span className={cn(statusClasses[status], pulse && 'animate-pulse')}>
      {icon}
      {children}
    </span>
  );
}

export function StatusDot({ status, pulse }: { status: StatusType; pulse?: boolean }) {
  const statusClasses = {
    success: 'status-dot-success',
    warning: 'status-dot-warning',
    danger: 'status-dot-danger',
    info: 'status-dot-info',
    neutral: 'w-2 h-2 rounded-full bg-slate-500',
    primary: 'w-2 h-2 rounded-full bg-purple-500 shadow-[0_0_8px_rgba(147,51,234,0.6)]',
  };

  return (
    <span className={cn('relative inline-block', pulse && 'pulse-indicator')}>
      <span className={statusClasses[status]} />
    </span>
  );
}

// ========================================
// Step Progress Components
// ========================================

export interface Step {
  id: string;
  name: string;
  status: 'pending' | 'active' | 'completed' | 'failed';
  description?: string;
}

export function StepProgress({ steps, className }: { steps: Step[]; className?: string }) {
  return (
    <div className={cn('flex items-center', className)}>
      {steps.map((step, index) => (
        <div key={step.id} className="flex items-center">
          <StepCircle step={step} number={index + 1} />
          {index < steps.length - 1 && (
            <div
              className={cn(
                'w-12 h-0.5 mx-2',
                step.status === 'completed' ? 'step-line-completed' :
                step.status === 'active' ? 'step-line-active' : 'step-line'
              )}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function StepCircle({ step, number }: { step: Step; number: number }) {
  const statusClasses = {
    pending: 'step-circle-pending',
    active: 'step-circle-active',
    completed: 'step-circle-completed',
    failed: 'step-circle-failed',
  };

  return (
    <div className="flex flex-col items-center">
      <div className={statusClasses[step.status]}>
        {step.status === 'completed' ? (
          <CheckIcon className="w-4 h-4" />
        ) : step.status === 'failed' ? (
          <XIcon className="w-4 h-4" />
        ) : step.status === 'active' ? (
          <div className="w-2 h-2 rounded-full bg-current animate-pulse" />
        ) : (
          number
        )}
      </div>
      <span className="mt-2 text-xs text-slate-400 whitespace-nowrap">{step.name}</span>
    </div>
  );
}

// ========================================
// Card Components
// ========================================

export function Card({
  children,
  className,
  hover,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
}) {
  return (
    <div className={cn(hover ? 'glass-card-hover' : 'glass-card', 'p-6', className)}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('card-header', className)}>
      <div>
        <h3 className="card-title">{title}</h3>
        {subtitle && <p className="text-sm text-slate-400 mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function MetricCard({
  title,
  value,
  change,
  changeType,
  icon,
  className,
}: {
  title: string;
  value: string | number;
  change?: string;
  changeType?: 'positive' | 'negative';
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('metric-card', className)}>
      <div className="flex items-start justify-between">
        <div>
          <p className="metric-label">{title}</p>
          <p className="metric-value">{value}</p>
          {change && (
            <span className={changeType === 'positive' ? 'metric-change-positive' : 'metric-change-negative'}>
              {changeType === 'positive' ? (
                <ArrowUpIcon className="w-3 h-3" />
              ) : (
                <ArrowDownIcon className="w-3 h-3" />
              )}
              {change}
            </span>
          )}
        </div>
        {icon && (
          <div className="p-3 rounded-lg bg-purple-500/10 text-purple-400">
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}

// ========================================
// Result Display Components
// ========================================

export function ResultCard({
  decision,
  title,
  subtitle,
  children,
  className,
}: {
  decision: 'approved' | 'denied' | 'review';
  title: string;
  subtitle?: string;
  children?: ReactNode;
  className?: string;
}) {
  const cardClasses = {
    approved: 'result-card-approved',
    denied: 'result-card-denied',
    review: 'result-card-review',
  };

  const badgeStatus = {
    approved: 'success' as const,
    denied: 'danger' as const,
    review: 'warning' as const,
  };

  return (
    <div className={cn(cardClasses[decision], className)}>
      <div className="flex items-start justify-between mb-3">
        <div>
          <h4 className="font-medium text-slate-100">{title}</h4>
          {subtitle && <p className="text-sm text-slate-400">{subtitle}</p>}
        </div>
        <StatusBadge status={badgeStatus[decision]}>
          {decision.charAt(0).toUpperCase() + decision.slice(1)}
        </StatusBadge>
      </div>
      {children}
    </div>
  );
}

// ========================================
// Workflow Step Card
// ========================================

export function WorkflowStepCard({
  status,
  stepNumber,
  title,
  provider,
  checkType,
  duration,
  children,
  className,
}: {
  status: 'pending' | 'active' | 'completed' | 'failed';
  stepNumber: number;
  title: string;
  provider?: string;
  checkType?: string;
  duration?: string;
  children?: ReactNode;
  className?: string;
}) {
  const statusClasses = {
    pending: 'workflow-step workflow-step-pending',
    active: 'workflow-step workflow-step-active',
    completed: 'workflow-step workflow-step-completed',
    failed: 'workflow-step workflow-step-failed',
  };

  const iconColors = {
    pending: 'text-slate-500',
    active: 'text-purple-400',
    completed: 'text-green-400',
    failed: 'text-red-400',
  };

  return (
    <div className={cn(statusClasses[status], className)}>
      <div className="flex items-start gap-4">
        <div className={cn('flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium border-2',
          status === 'pending' && 'border-slate-600 text-slate-500 bg-slate-800',
          status === 'active' && 'border-purple-500 text-purple-400 bg-purple-500/10 animate-pulse',
          status === 'completed' && 'border-green-500 text-green-400 bg-green-500/10',
          status === 'failed' && 'border-red-500 text-red-400 bg-red-500/10'
        )}>
          {status === 'completed' ? (
            <CheckIcon className="w-4 h-4" />
          ) : status === 'failed' ? (
            <XIcon className="w-4 h-4" />
          ) : status === 'active' ? (
            <Spinner size="sm" />
          ) : (
            stepNumber
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-slate-100">{title}</h4>
            {duration && (
              <span className="text-xs text-slate-500">{duration}</span>
            )}
          </div>
          {(provider || checkType) && (
            <div className="flex items-center gap-2 mt-1">
              {provider && <span className="text-xs text-slate-400">{provider}</span>}
              {provider && checkType && <span className="text-slate-600">|</span>}
              {checkType && <span className="text-xs text-slate-500">{checkType}</span>}
            </div>
          )}
          {children && <div className="mt-3">{children}</div>}
        </div>
      </div>
    </div>
  );
}

// ========================================
// Alert Components
// ========================================

export function Alert({
  type,
  title,
  children,
  className,
}: {
  type: 'success' | 'warning' | 'danger' | 'info';
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const alertClasses = {
    success: 'alert-success',
    warning: 'alert-warning',
    danger: 'alert-danger',
    info: 'alert-info',
  };

  const icons = {
    success: <CheckCircleIcon className="w-5 h-5 flex-shrink-0" />,
    warning: <ExclamationIcon className="w-5 h-5 flex-shrink-0" />,
    danger: <XCircleIcon className="w-5 h-5 flex-shrink-0" />,
    info: <InfoIcon className="w-5 h-5 flex-shrink-0" />,
  };

  return (
    <div className={cn(alertClasses[type], className)}>
      {icons[type]}
      <div className="flex-1">
        {title && <p className="font-medium mb-1">{title}</p>}
        <div className="text-sm opacity-90">{children}</div>
      </div>
    </div>
  );
}

// ========================================
// Empty State
// ========================================

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('empty-state', className)}>
      {icon && <div className="empty-state-icon">{icon}</div>}
      <h3 className="empty-state-title">{title}</h3>
      {description && <p className="empty-state-description">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ========================================
// Button Components
// ========================================

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  children,
  className,
  ...props
}: {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const variantClasses = {
    primary: 'btn-primary',
    secondary: 'btn-secondary',
    ghost: 'btn-ghost',
    danger: 'btn-danger',
    success: 'btn-success',
  };

  const sizeClasses = {
    sm: 'btn-sm',
    md: '',
    lg: 'btn-lg',
  };

  return (
    <button
      className={cn(variantClasses[variant], sizeClasses[size], className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <>
          <Spinner size="sm" />
          <span>Loading...</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

// ========================================
// Icon Components
// ========================================

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

function ArrowUpIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
    </svg>
  );
}

function ArrowDownIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
    </svg>
  );
}

function CheckCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function ExclamationIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
    </svg>
  );
}

function XCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function InfoIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

// ========================================
// Re-export Toast Components
// ========================================
export { ToastProvider, useToast } from './Toast';
