import { Check } from 'lucide-react';

interface StepItem {
  id: 1 | 2 | 3 | 4;
  label: string;
  shortLabel: string;
}

const STEPS: StepItem[] = [
  { id: 1, label: 'Account', shortLabel: 'Account' },
  { id: 2, label: 'Companion', shortLabel: 'Companion' },
  { id: 3, label: 'Focus Setup', shortLabel: 'Focus' },
  { id: 4, label: 'Complete', shortLabel: 'Begin' },
];

interface OnboardingStepperProps {
  activeStep: 1 | 2 | 3 | 4;
  onStepClick?: (step: 1 | 2 | 3 | 4) => void;
}

export function OnboardingStepper({ activeStep, onStepClick }: OnboardingStepperProps) {
  const current = Math.max(1, Math.min(4, activeStep));

  return (
    <nav aria-label="Onboarding Progress" className="w-full">
      <ol className="flex w-full items-start justify-between">
        {STEPS.map((step, idx) => {
          const isCompleted = step.id < current;
          const isActive = step.id === current;
          const clickable = isCompleted && Boolean(onStepClick);

          const circleClass = isCompleted
            ? 'bg-[var(--accent-strong)] text-[var(--on-accent)] shadow-[0_0_20px_rgba(52,211,153,0.5)]'
            : isActive
              ? 'bg-gradient-to-br from-[var(--accent)] to-[var(--accent-strong)] text-[var(--on-accent)] ring-4 ring-[var(--accent)]/25 shadow-[0_0_26px_rgba(52,211,153,0.55)]'
              : 'bg-[var(--surface-2)] text-[var(--text-muted)] border border-[var(--hairline)]';

          const labelClass = isCompleted
            ? 'font-medium text-[var(--accent-text-soft)]'
            : isActive
              ? 'font-semibold text-[var(--text-primary)]'
              : 'font-medium text-[var(--text-muted)]';

          const content = (
            <>
              <span
                className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums backdrop-blur-sm transition-all duration-300 ${circleClass}`}
              >
                {isCompleted ? <Check className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" /> : step.id}
              </span>
              <span className={`mt-2 text-center text-xs transition-colors duration-200 ${labelClass}`}>
                <span className="hidden whitespace-nowrap sm:inline">{step.label}</span>
                <span className="inline whitespace-nowrap sm:hidden">{step.shortLabel}</span>
              </span>
            </>
          );

          const prevCompleted = step.id <= current;

          return (
            <li key={step.id} className="relative flex flex-1 flex-col items-center">
              {idx > 0 && (
                <div
                  className="absolute top-4.5 right-1/2 h-[2px] w-full -translate-y-1/2 overflow-hidden rounded-full bg-[var(--surface-3)]"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ease-out ${
                      prevCompleted
                        ? 'w-full bg-gradient-to-r from-[var(--accent-strong)] to-[var(--accent)]'
                        : 'w-0 bg-[var(--accent)]'
                    }`}
                  />
                </div>
              )}

              {clickable ? (
                <button
                  type="button"
                  onClick={() => onStepClick?.(step.id)}
                  className="group flex cursor-pointer flex-col items-center rounded-xl px-1 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[var(--accent-text)]"
                  aria-current={isActive ? 'step' : undefined}
                >
                  {content}
                </button>
              ) : (
                <div
                  className="flex flex-col items-center px-1"
                  aria-current={isActive ? 'step' : undefined}
                >
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
