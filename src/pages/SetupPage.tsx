import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, PawPrint, Sparkles, Wand2 } from 'lucide-react';
import { FloatingPetAssistant, type FloatingPetAssistantHandle } from '../components/FloatingPetAssistant';
import { OnboardingStepper } from '../components/OnboardingStepper';
import { ThemeToggle } from '../components/ThemeToggle';
import {
  COMPANION_DATA,
  COMPANION_LIST,
  DISTRACTION_OPTIONS,
  STRICTNESS_OPTIONS,
  formatLimitLabel,
  formatStrictnessFull,
} from '../constants/companions';
import { AppData, readLocalProfile } from '../services/appData';
import type { PetCode, StrictnessMode, UserProfile } from '../types/pet';

const FOOTER_NOTES: Record<2 | 3 | 4, string> = {
  2: 'Step 2 of 4 · Choose and name your companion.',
  3: 'Step 3 of 4 · Define your daily limit and focus block duration.',
  4: 'Step 4 of 4 · Review your configuration and enter your dashboard.',
};

const DAILY_LIMIT_PRESETS = [
  { value: '1 Jam', label: '1 hour' },
  { value: '2 Jam', label: '2 hours' },
  { value: '3 Jam', label: '3 hours' },
  { value: 'custom', label: 'Custom' },
];

const SESSION_DURATION_PRESETS = [
  { value: '25', label: '25 min' },
  { value: '30', label: '30 min' },
  { value: '45', label: '45 min' },
  { value: '60', label: '60 min' },
  { value: 'custom', label: 'Custom' },
];

const FOCUS_DIAL_CIRCUMFERENCE = 464.96;

const radioChip =
  'inline-flex h-10 items-center justify-center whitespace-nowrap rounded-xl border px-4 text-sm font-medium tabular-nums transition-all ' +
  'border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:border-[var(--accent)]/40 hover:bg-[var(--surface-3)] ' +
  'peer-checked:border-[var(--accent)] peer-checked:bg-[var(--accent)]/15 peer-checked:text-[var(--accent-text-bright)] peer-checked:font-semibold peer-checked:shadow-[0_0_18px_-6px_rgba(52,211,153,0.8)]';

export function SetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const assistantRef = useRef<FloatingPetAssistantHandle>(null);

  const initialUser = useMemo(() => {
    const paramName = searchParams.get('username')?.trim();
    const paramEmail = searchParams.get('email')?.trim();
    if (paramName) localStorage.setItem('pet_username', paramName);
    if (paramEmail) localStorage.setItem('pet_email', paramEmail);

    const local = readLocalProfile();
    return {
      username: paramName || localStorage.getItem('pet_username') || local.username || 'Friend',
      email: paramEmail || localStorage.getItem('pet_email') || local.email || '',
      local,
    };
  }, [searchParams]);

  const [step, setStep] = useState<2 | 3 | 4>(2);
  const [stepDirection, setStepDirection] = useState<'forward' | 'backward'>('forward');
  const [username, setUsername] = useState(initialUser.username);
  const [email, setEmail] = useState(initialUser.email);
  const [selectedPet, setSelectedPet] = useState<PetCode>(initialUser.local.pet || 'monyet');
  const [petName, setPetName] = useState(initialUser.local.petName || 'Brotha');

  const initialLimit = initialUser.local.dailyLimit || '1 Jam';
  const isPresetLimit = ['1 Jam', '2 Jam', '3 Jam'].includes(initialLimit);
  const [dailyLimitChoice, setDailyLimitChoice] = useState(isPresetLimit ? initialLimit : 'custom');
  const [customDailyMinutes, setCustomDailyMinutes] = useState(() => {
    const parsed = parseInt(initialLimit, 10);
    return !isPresetLimit && !Number.isNaN(parsed) ? parsed : 45;
  });

  const initialSessionMin = initialUser.local.sessionDurationMin || 25;
  const isPresetSession = [25, 30, 45, 60].includes(initialSessionMin);
  const [sessionChoice, setSessionChoice] = useState(isPresetSession ? String(initialSessionMin) : 'custom');
  const [customSessionMinutes, setCustomSessionMinutes] = useState(
    !isPresetSession ? initialSessionMin : 20
  );

  const [breakDurationMin, setBreakDurationMin] = useState(initialUser.local.breakDurationMin || 5);
  const [dailyTargetSessions, setDailyTargetSessions] = useState(initialUser.local.dailyTargetSessions || 4);
  const [focusApp, setFocusApp] = useState(
    initialUser.local.focusApp || 'Video Pendek (TikTok / Reels / Shorts)'
  );
  const [strictness, setStrictness] = useState<StrictnessMode>(initialUser.local.strictness || 'seimbang');
  const [customReaction, setCustomReaction] = useState<string | null>(null);
  const [tonePreview, setTonePreview] = useState<{ sender: string; text: string } | null>(null);
  const [reactionPopKey, setReactionPopKey] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    document.title = 'Companion & Focus World - PawFocus Desktop';
  }, []);

  useEffect(() => {
    if (!AppData.isConfigured) return;
    let active = true;
    AppData.loadProfile()
      .then((data) => {
        if (!active || !data) return;
        if (data.username) setUsername(data.username);
        if (data.email) setEmail(data.email);
        if (data.pet && COMPANION_DATA[data.pet]) setSelectedPet(data.pet);
        if (data.petName) setPetName(data.petName);
        if (data.strictness) setStrictness(data.strictness);
        if (data.focusApp) setFocusApp(data.focusApp);
        if (data.breakDurationMin) setBreakDurationMin(data.breakDurationMin);
        if (data.dailyTargetSessions) setDailyTargetSessions(data.dailyTargetSessions);

        if (data.dailyLimit) {
          if (['1 Jam', '2 Jam', '3 Jam'].includes(data.dailyLimit)) {
            setDailyLimitChoice(data.dailyLimit);
          } else {
            const parsed = parseInt(data.dailyLimit, 10);
            if (!Number.isNaN(parsed)) {
              setDailyLimitChoice('custom');
              setCustomDailyMinutes(parsed);
            }
          }
        }
        if (data.sessionDurationMin) {
          if ([25, 30, 45, 60].includes(data.sessionDurationMin)) {
            setSessionChoice(String(data.sessionDurationMin));
          } else {
            setSessionChoice('custom');
            setCustomSessionMinutes(data.sessionDurationMin);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const resolvedPetName = petName.trim() || 'Brotha';
  const companion = COMPANION_DATA[selectedPet] || COMPANION_DATA.monyet;

  const dailyLimitLabel = useMemo(() => {
    if (dailyLimitChoice === 'custom') {
      const clamped = Math.max(15, Math.min(480, Number(customDailyMinutes) || 45));
      return `${clamped} Menit`;
    }
    return dailyLimitChoice;
  }, [dailyLimitChoice, customDailyMinutes]);

  const sessionDurationMin = useMemo(() => {
    if (sessionChoice === 'custom') {
      return Math.max(5, Math.min(180, Number(customSessionMinutes) || 20));
    }
    return parseInt(sessionChoice, 10) || 25;
  }, [sessionChoice, customSessionMinutes]);

  const dialOffset = useMemo(() => {
    const ratio = Math.min(1, Math.max(0.08, sessionDurationMin / 90));
    return (FOCUS_DIAL_CIRCUMFERENCE * (1 - ratio)).toFixed(2);
  }, [sessionDurationMin]);

  const totalCycleMin = Math.max(1, sessionDurationMin + breakDurationMin);
  const focusRatioPct = Math.round((sessionDurationMin / totalCycleMin) * 100);
  const breakRatioPct = 100 - focusRatioPct;

  const defaultReactionText = useMemo(() => {
    if (sessionDurationMin >= 50) {
      return `${resolvedPetName} is set for a deep ${sessionDurationMin}-minute block with a ${breakDurationMin}-minute breather.`;
    }
    if (sessionDurationMin <= 20) {
      return `A light ${sessionDurationMin}-minute sprint makes it easy to start without overwhelm.`;
    }
    return `A balanced ${sessionDurationMin}-minute block and ${breakDurationMin}-minute rest keeps energy steady.`;
  }, [resolvedPetName, sessionDurationMin, breakDurationMin]);

  const focusAppShort = useMemo(() => {
    const found = DISTRACTION_OPTIONS.find((opt) => opt.value === focusApp);
    return (found ? found.label : focusApp).split('(')[0].trim();
  }, [focusApp]);

  const goToStep = (nextStep: 2 | 3 | 4) => {
    setStepDirection(nextStep >= step ? 'forward' : 'backward');
    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPet = (code: PetCode) => {
    setSelectedPet(code);
    setCustomReaction(null);
    setReactionPopKey((k) => k + 1);
  };

  const handleCardKeyDown = (e: KeyboardEvent<HTMLDivElement>, code: PetCode) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSelectPet(code);
    }
  };

  const handlePreviewTone = () => {
    const exprMode = strictness === 'galak' ? 'marah' : strictness === 'santai' ? 'info1' : 'cool';
    const sentence = companion.reaksi[strictness]
      .replace('{user}', username)
      .replace('{panggilan}', resolvedPetName)
      .replace('{app}', focusAppShort);

    setTonePreview({
      sender: `${resolvedPetName} (${companion.nama}) · Tone Preview`,
      text: sentence,
    });
    setCustomReaction(sentence);
    setReactionPopKey((k) => k + 1);

    assistantRef.current?.setExpression(exprMode, sentence, {
      forceSound: true,
      customTitle: `${companion.nama} Preview`,
      openBubble: true,
    });
  };

  const handleFinishSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const profile: UserProfile = {
      username,
      email,
      pet: selectedPet,
      petName: resolvedPetName,
      dailyLimit: dailyLimitLabel,
      strictness,
      focusApp,
      ageGroup: 'remaja',
      sessionDurationMin,
      breakDurationMin,
      dailyTargetSessions,
    };

    setSaving(true);
    try {
      await AppData.saveProfile(profile);
    } catch {
      /* localStorage already updated inside AppData.saveProfile */
    }
    navigate('/dashboard');
  };

  return (
    <div className="app-shell flex min-h-screen flex-col justify-between overflow-x-hidden">
      <div className="app-orb app-orb--mint -top-40 left-[16%] h-[420px] w-[420px]" aria-hidden="true" />
      <div className="app-orb app-orb--gold -top-28 right-[10%] h-[360px] w-[360px]" aria-hidden="true" />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 pt-6 pb-4 sm:gap-8 sm:px-8">
        <Link
          to="/"
          className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-2xl text-[var(--text-primary)] no-underline focus-visible:outline-2 focus-visible:outline-[var(--accent-text)]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-strong)] text-[var(--on-accent)] shadow-[0_8px_24px_-8px_rgba(52,211,153,0.8)]">
            <PawPrint className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
            PawFocus <span className="hidden font-normal text-[var(--text-muted)] sm:inline">Desktop</span>
          </span>
        </Link>

        <div className="flex min-w-0 items-center gap-2">
          <ThemeToggle />
          <span className="chip max-w-[34vw] sm:max-w-none">
            <span className="hidden text-[var(--text-muted)] sm:inline">Traveler</span>
            <strong className="min-w-0 truncate font-semibold text-[var(--text-primary)]">{username}</strong>
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-4 sm:px-8 sm:py-6">
        <div className="mx-auto mb-8 w-full max-w-[680px]">
          <OnboardingStepper
            activeStep={step}
            onStepClick={(target) => {
              if (target === 1) {
                navigate('/');
              } else if (target < step && (target === 2 || target === 3)) {
                goToStep(target);
              }
            }}
          />
        </div>

        <form onSubmit={handleFinishSubmit} noValidate>
          {step === 2 && (
            <section
              key="step-2"
              className={`${stepDirection === 'forward' ? 'step-scene-enter' : 'step-back-enter'} space-y-8`}
            >
              <header className="mx-auto max-w-xl space-y-2 text-center">
                <span className="chip chip-mint mx-auto">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Step 2 · Companion
                </span>
                <h1 className="font-editorial text-balance text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">
                  Choose your companion
                </h1>
                <p className="text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
                  Pick the friend who will keep watch beside you and cheer on every focused block.
                </p>
              </header>

              <div
                className="pet-accordion grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
                role="radiogroup"
                aria-label="Choose your companion"
              >
                {COMPANION_LIST.map((item, idx) => {
                  const isSelected = selectedPet === item.code;
                  return (
                    <div
                      key={item.code}
                      role="radio"
                      tabIndex={0}
                      aria-checked={isSelected}
                      onClick={() => handleSelectPet(item.code)}
                      onKeyDown={(e) => handleCardKeyDown(e, item.code)}
                      style={{ animationDelay: `${idx * 45}ms` }}
                      className={`pet-choice-card stagger-item group relative flex cursor-pointer flex-col overflow-hidden rounded-[24px] p-3.5 text-left transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[var(--accent-text)] ${
                        isSelected
                          ? 'selected -translate-y-1 border border-[var(--accent)]/70 bg-[var(--surface-solid-2)]/70 shadow-[0_0_40px_-8px_rgba(52,211,153,0.55)] backdrop-blur-xl'
                          : 'glass soft grayscale border-[var(--hairline)] hover:-translate-y-1 hover:border-[var(--accent)]/40 hover:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.8)]'
                      }`}
                    >
                      {isSelected && (
                        <span className="selected-check absolute top-5 right-5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--accent-strong)] text-[var(--on-accent)] shadow-[0_4px_16px_rgba(52,211,153,0.5)]">
                          <Check className="h-3.5 w-3.5" strokeWidth={2.8} aria-hidden="true" />
                        </span>
                      )}

                      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[var(--scrim)]">
                        <div className="character-idle-float h-full w-full">
                          <img
                            src={item.portrait3d}
                            alt={`3D ${item.nama} companion portrait`}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const target = e.currentTarget;
                              target.onerror = null;
                              target.src = item.dashboardPortrait;
                            }}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 group-hover:grayscale-0"
                          />
                        </div>
                      </div>

                      <div className="px-1 pt-3.5">
                        <h3 className="font-editorial text-lg font-semibold text-[var(--text-primary)]">{item.nama}</h3>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">{item.tagline}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="glass-strong mx-auto max-w-[760px] rounded-[24px] p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] sm:p-7">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex-1">
                    <input
                      type="text"
                      id="petNameInput"
                      name="pet_name"
                      value={petName}
                      onChange={(e) => {
                        setPetName(e.target.value);
                        setCustomReaction(null);
                      }}
                      placeholder="e.g. Brotha, Mochi, Bruno"
                      maxLength={20}
                      className="input-glass h-12"
                    />
                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                      Your {companion.nama} companion will join every session as{' '}
                      <strong className="font-semibold text-[var(--accent-text-soft)]">{resolvedPetName}</strong>.
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <Link to="/" className="btn btn-secondary h-11 px-5">
                      Back
                    </Link>
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      className="btn btn-primary h-11 px-6"
                    >
                      <span>Continue</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {step === 3 && (
            <section
              key="step-3"
              className={stepDirection === 'forward' ? 'step-forward-enter' : 'step-back-enter'}
            >
              <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12 lg:gap-9">
                <aside className="glass space-y-6 rounded-[24px] p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.85)] sm:p-7 lg:col-span-5">
                  <div className="space-y-2 text-center">
                    <p className="text-xs font-semibold tracking-wide text-[var(--accent-text-soft)]">Focus Rhythm Dial</p>
                    <div className="relative mx-auto flex h-44 w-44 items-center justify-center">
                      <svg viewBox="0 0 176 176" className="h-full w-full -rotate-90" aria-hidden="true">
                        <circle cx="88" cy="88" r="74" fill="none" style={{ stroke: 'var(--hairline)' }} strokeWidth="8" />
                        <circle
                          cx="88"
                          cy="88"
                          r="74"
                          fill="none"
                          stroke="url(#dialGrad)"
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeDasharray={FOCUS_DIAL_CIRCUMFERENCE}
                          strokeDashoffset={dialOffset}
                          className="focus-ring-progress"
                        />
                        <defs>
                          <linearGradient id="dialGrad" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#34D399" />
                            <stop offset="100%" stopColor="#E9C08A" />
                          </linearGradient>
                        </defs>
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="font-editorial text-4xl font-semibold text-[var(--text-primary)] tabular-nums">
                          {sessionDurationMin}
                        </span>
                        <span className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">minutes focus</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-xs font-medium text-[var(--text-muted)]">Session balance</span>
                      <span className="text-xs font-semibold text-[var(--accent-text-bright)] tabular-nums">
                        {sessionDurationMin} min focus &middot; {breakDurationMin} min break
                      </span>
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                      <div
                        className="h-full bg-gradient-to-r from-[var(--accent-strong)] to-[var(--accent)] transition-all duration-300"
                        style={{ width: `${focusRatioPct}%` }}
                      />
                      <div
                        className="h-full bg-[var(--gold)]/70 transition-all duration-300"
                        style={{ width: `${breakRatioPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 border-t border-[var(--hairline)] pt-5">
                    <div
                      key={reactionPopKey}
                      className="pet-react-pop h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[var(--accent)]/40 bg-[var(--scrim)] shadow-[0_0_24px_-4px_rgba(52,211,153,0.5)]"
                    >
                      <img
                        src={companion.portrait3d}
                        alt="Selected companion"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          target.onerror = null;
                          target.src = companion.dashboardPortrait;
                        }}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--accent-text-soft)]">
                        {resolvedPetName} &middot; {companion.nama}
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                        {customReaction || defaultReactionText}
                      </p>
                    </div>
                  </div>
                </aside>

                <div className="glass-strong space-y-8 rounded-[24px] p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] sm:p-8 lg:col-span-7">
                  <header className="space-y-1.5">
                    <h1 className="font-editorial text-balance text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                      Shape your focus routine
                    </h1>
                    <p className="text-sm leading-relaxed text-[var(--text-muted)]">
                      Choose your daily screen boundary, focus duration, and companion reminder style.
                    </p>
                  </header>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-sm font-semibold text-[var(--text-primary)]">Daily usage limit</span>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Total daily screen time before your companion asks you to pause.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {DAILY_LIMIT_PRESETS.map((opt) => {
                        const checked = dailyLimitChoice === opt.value;
                        return (
                          <label key={opt.value} className="relative cursor-pointer">
                            <input
                              type="radio"
                              name="daily_limit"
                              value={opt.value}
                              checked={checked}
                              onChange={() => {
                                setDailyLimitChoice(opt.value);
                                const nextLabel =
                                  opt.value === 'custom'
                                    ? `${Math.max(15, Math.min(480, Number(customDailyMinutes) || 45))} Menit`
                                    : opt.value;
                                setCustomReaction(
                                  `${resolvedPetName} will watch your ${formatLimitLabel(nextLabel)} daily screen boundary.`
                                );
                                setReactionPopKey((k) => k + 1);
                              }}
                              className="peer sr-only"
                            />
                            <span className={radioChip}>{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>

                    {dailyLimitChoice === 'custom' && (
                      <div className="panel-expand-enter pt-1">
                        <div className="flex items-center gap-3">
                          <input
                            type="number"
                            min={15}
                            max={480}
                            step={15}
                            value={customDailyMinutes}
                            onChange={(e) => setCustomDailyMinutes(parseInt(e.target.value, 10) || 45)}
                            className="input-glass h-11 w-28 tabular-nums"
                          />
                          <span className="text-sm text-[var(--text-muted)]">minutes per day</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-[var(--hairline)] pt-6">
                    <div>
                      <span className="block text-sm font-semibold text-[var(--text-primary)]">Focus session length</span>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Select how long each uninterrupted session lasts.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {SESSION_DURATION_PRESETS.map((opt) => (
                        <label key={opt.value} className="relative cursor-pointer">
                          <input
                            type="radio"
                            name="session_duration"
                            value={opt.value}
                            checked={sessionChoice === opt.value}
                            onChange={() => {
                              setSessionChoice(opt.value);
                              setCustomReaction(null);
                              setReactionPopKey((k) => k + 1);
                            }}
                            className="peer sr-only"
                          />
                          <span className={radioChip}>{opt.label}</span>
                        </label>
                      ))}
                    </div>

                    {sessionChoice === 'custom' && (
                      <div className="panel-expand-enter pt-1">
                        <div className="flex items-center gap-3">
                          <input
                            type="number"
                            min={5}
                            max={180}
                            step={5}
                            value={customSessionMinutes}
                            onChange={(e) => {
                              setCustomSessionMinutes(parseInt(e.target.value, 10) || 20);
                              setCustomReaction(null);
                            }}
                            className="input-glass h-11 w-28 tabular-nums"
                          />
                          <span className="text-sm text-[var(--text-muted)]">minutes per session</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-5 border-t border-[var(--hairline)] pt-6">
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="breakDurationSelect" className="label-glass">
                          Break duration
                        </label>
                        <select
                          id="breakDurationSelect"
                          value={breakDurationMin}
                          onChange={(e) => {
                            setBreakDurationMin(parseInt(e.target.value, 10) || 5);
                            setCustomReaction(null);
                            setReactionPopKey((k) => k + 1);
                          }}
                          className="select-glass"
                        >
                          <option value={5}>5 minutes</option>
                          <option value={10}>10 minutes</option>
                          <option value={15}>15 minutes</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="dailyTargetSelect" className="label-glass">
                          Daily target
                        </label>
                        <select
                          id="dailyTargetSelect"
                          value={dailyTargetSessions}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10) || 4;
                            setDailyTargetSessions(val);
                            setCustomReaction(
                              `${resolvedPetName} is cheering for ${val} focused sessions each day.`
                            );
                            setReactionPopKey((k) => k + 1);
                          }}
                          className="select-glass"
                        >
                          <option value={2}>2 sessions / day</option>
                          <option value={4}>4 sessions / day</option>
                          <option value={6}>6 sessions / day</option>
                          <option value={8}>8 sessions / day</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="focusAppSelect" className="label-glass">
                        Distraction to limit
                      </label>
                      <select
                        id="focusAppSelect"
                        value={focusApp}
                        onChange={(e) => setFocusApp(e.target.value)}
                        className="select-glass"
                      >
                        {DISTRACTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="strictnessSelect" className="label-glass">
                        Reminder tone
                      </label>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <select
                          id="strictnessSelect"
                          value={strictness}
                          onChange={(e) => setStrictness(e.target.value as StrictnessMode)}
                          className="select-glass flex-1"
                        >
                          {STRICTNESS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handlePreviewTone}
                          className="btn btn-secondary h-11 shrink-0 px-4"
                        >
                          <Wand2 className="h-4 w-4" aria-hidden="true" />
                          <span>Preview Tone</span>
                        </button>
                      </div>

                      {tonePreview && (
                        <div
                          key={tonePreview.text}
                          className="panel-expand-enter mt-3 flex items-start gap-2.5 rounded-xl border border-[var(--hairline)] bg-[var(--surface-1)] p-3 text-sm leading-relaxed"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-semibold text-[var(--accent-text-soft)]">
                              {tonePreview.sender}
                            </span>
                            <p className="mt-0.5 text-sm text-[var(--text-primary)]">{tonePreview.text}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-[var(--hairline)] pt-6">
                    <button type="button" onClick={() => goToStep(2)} className="btn btn-secondary h-11 px-5">
                      Back
                    </button>
                    <button type="button" onClick={() => goToStep(4)} className="btn btn-primary h-11 px-6">
                      <span>Continue</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {step === 4 && (
            <section
              key="step-4"
              className={`${stepDirection === 'forward' ? 'step-forward-enter' : 'step-back-enter'} mx-auto max-w-[780px] space-y-7`}
            >
              <div className="relative flex flex-col items-center space-y-5 pt-2 text-center">
                <div className="relative flex items-center justify-center">
                  <div
                    className="golden-ambient-aura pointer-events-none absolute -inset-6 rounded-full bg-radial from-[var(--accent)]/35 via-[var(--gold)]/15 to-transparent blur-2xl"
                    aria-hidden="true"
                  />
                  <div className="character-idle-float relative z-10 h-40 w-40 overflow-hidden rounded-full border-2 border-[var(--accent)]/70 bg-[var(--scrim)] p-1 shadow-[0_0_60px_-10px_rgba(52,211,153,0.6)] sm:h-48 sm:w-48">
                    <img
                      src={companion.portrait3d}
                      alt={`3D ${companion.nama} companion portrait`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const target = e.currentTarget;
                        target.onerror = null;
                        target.src = companion.dashboardPortrait;
                      }}
                      className="h-full w-full rounded-full object-cover"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="chip chip-mint mx-auto">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {resolvedPetName} &middot; {companion.nama}
                  </span>
                  <h1 className="font-editorial text-balance text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
                    Your Journey Begins
                  </h1>
                  <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
                    Everything is ready inside your sanctuary. Step in and start your first focus session.
                  </p>
                </div>
              </div>

              <div className="glass-strong space-y-5 rounded-[24px] p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] sm:p-8">
                <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] pb-4">
                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)]">Account</div>
                    <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                      <span>{username}</span>
                      <span className="mx-1 text-[var(--text-faint)]" aria-hidden="true">
                        &middot;
                      </span>
                      <span className="font-normal text-[var(--text-muted)]">
                        {email || 'Local browser profile'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="cursor-pointer whitespace-nowrap text-xs font-semibold text-[var(--accent-text-soft)] underline-offset-4 hover:text-[var(--accent-text)] hover:underline"
                  >
                    Change Companion
                  </button>
                </div>

                <div>
                  <div className="mb-3 flex items-center justify-between gap-4">
                    <span className="text-xs font-medium text-[var(--text-muted)]">Focus Configuration</span>
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      className="cursor-pointer whitespace-nowrap text-xs font-semibold text-[var(--accent-text-soft)] underline-offset-4 hover:text-[var(--accent-text)] hover:underline"
                    >
                      Edit Setup
                    </button>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-[var(--text-muted)]">Daily limit</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatLimitLabel(dailyLimitLabel)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--text-muted)]">Session</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                        {sessionDurationMin} min
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--text-muted)]">Break</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                        {breakDurationMin} min
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--text-muted)]">Daily target</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                        {dailyTargetSessions} sessions
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 border-t border-[var(--hairline)] pt-3 text-xs text-[var(--text-muted)]">
                    Limiting <strong className="font-semibold text-[var(--text-primary)]">{focusAppShort}</strong>
                    <span className="mx-1.5 text-[var(--text-faint)]" aria-hidden="true">
                      &middot;
                    </span>
                    Tone: <strong className="font-semibold text-[var(--text-primary)]">{formatStrictnessFull(strictness)}</strong>
                  </div>
                </div>

                <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-[var(--hairline)] pt-5 sm:flex-row sm:items-center">
                  <button type="button" onClick={() => goToStep(3)} className="btn btn-secondary h-11 px-5">
                    Back
                  </button>
                  <button type="submit" disabled={saving} className="btn btn-gold h-12 px-7">
                    <span>{saving ? 'Entering sanctuary...' : 'Enter My Dashboard'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </section>
          )}
        </form>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-6xl px-5 py-5 text-center text-xs text-[var(--text-faint)] sm:px-8">
        {FOOTER_NOTES[step]}
      </footer>

      <FloatingPetAssistant
        ref={assistantRef}
        username={username}
        pet={selectedPet}
        petName={resolvedPetName}
        initialMode="senang"
        initialMessage="Select a companion and customize your focus blocks."
        enableDragRunBack={false}
      />
    </div>
  );
}
