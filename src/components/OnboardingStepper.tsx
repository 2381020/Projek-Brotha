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
            ? 'bg-[#304B37] text-[#F5F0E5] border border-[#D7AC70]/50 shadow-[0_0_16px_rgba(215,172,112,0.18)]'
            : isActive
              ? 'bg-[#D7AC70] text-[#17251D] ring-4 ring-[#D7AC70]/25 shadow-[0_0_22px_rgba(215,172,112,0.38)]'
              : 'bg-[#1F3227] text-[#78947A] border border-[#78947A]/30';

          const labelClass = isCompleted
            ? 'font-medium text-[#E9C9AD]'
            : isActive
              ? 'font-semibold text-[#F5F0E5]'
              : 'font-medium text-[#78947A]';

          const content = (
            <>
              <span
                className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-all duration-300 ${circleClass}`}
              >
                {isCompleted ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" /> : step.id}
              </span>
              <span className={`mt-2 text-center text-xs transition-colors duration-200 ${labelClass}`}>
                <span className="hidden sm:inline whitespace-nowrap">{step.label}</span>
                <span className="inline sm:hidden whitespace-nowrap">{step.shortLabel}</span>
              </span>
            </>
          );

          const prevCompleted = step.id <= current;

          return (
            <li key={step.id} className="relative flex flex-1 flex-col items-center">
              {idx > 0 && (
                <div
                  className="absolute top-4 right-1/2 h-[2px] w-full -translate-y-1/2 bg-[#78947A]/25"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full transition-all duration-500 ease-out ${
                      prevCompleted ? 'w-full bg-gradient-to-r from-[#304B37] to-[#D7AC70]' : 'w-0 bg-[#D7AC70]'
                    }`}
                  />
                </div>
              )}

              {clickable ? (
                <button
                  type="button"
                  onClick={() => onStepClick?.(step.id)}
                  className="group flex cursor-pointer flex-col items-center rounded-lg px-1 focus-visible:outline-2 focus-visible:outline-[#D7AC70]"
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
