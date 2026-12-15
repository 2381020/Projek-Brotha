import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Clock } from 'lucide-react';
import { FloatingPetAssistant, type FloatingPetAssistantHandle } from '../components/FloatingPetAssistant';
import { OnboardingStepper } from '../components/OnboardingStepper';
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
    document.title = 'Companion & Focus World - Anti-Doomscrolling Pet';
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
    <div className="page-options relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-[#17251D] text-[#F5F0E5] antialiased">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-36 left-1/3 h-[480px] w-[480px] rounded-full bg-[#D7AC70]/12 blur-[130px]" />
        <div className="absolute -bottom-44 right-1/4 h-[520px] w-[520px] rounded-full bg-[#304B37]/45 blur-[130px]" />
      </div>

      <header className="relative z-10 mx-auto flex w-full max-w-[1140px] items-center justify-between gap-8 px-5 pt-6 pb-4 sm:px-8">
        <Link
          to="/"
          className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg text-[#F5F0E5] no-underline focus-visible:outline-2 focus-visible:outline-[#D7AC70]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D7AC70]/40 bg-[#304B37] text-[#D7AC70]">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-[#F5F0E5]">
            Anti-Doomscrolling Pet
          </span>
        </Link>

        <span className="shrink-0 whitespace-nowrap text-xs text-[#E9C9AD]/85">
          Traveler: <strong className="font-semibold text-[#F5F0E5]">{username}</strong>
        </span>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-[1140px] flex-1 flex-col justify-center px-5 py-4 sm:px-8 sm:py-6">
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
                <h1 className="font-editorial text-balance text-3xl font-semibold tracking-tight text-[#F5F0E5] sm:text-4xl">
                  Choose your companion
                </h1>
                <p className="text-sm leading-relaxed text-[#E9C9AD]/85 sm:text-[15px]">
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
                      className={`pet-choice-card stagger-item group relative flex cursor-pointer flex-col rounded-2xl p-3.5 text-left transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[#D7AC70] ${
                        isSelected
                          ? 'selected -translate-y-1 border-2 border-[#D7AC70] bg-[#233A2C] shadow-[0_0_34px_rgba(215,172,112,0.26)]'
                          : 'border border-[#78947A]/25 bg-[#1F3227] hover:-translate-y-0.5 hover:border-[#D7AC70]/55'
                      }`}
                    >
                      {isSelected && (
                        <span className="selected-check absolute top-5 right-5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#D7AC70] text-[#17251D] shadow-md">
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                        </span>
                      )}

                      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#17251D]">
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
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </div>
                      </div>

                      <div className="px-1 pt-3.5">
                        <h3 className="font-editorial text-lg font-semibold text-[#F5F0E5]">{item.nama}</h3>
                        <p className="mt-0.5 text-xs text-[#E9C9AD]/85">{item.tagline}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mx-auto max-w-[760px] rounded-2xl border border-[#D7AC70]/30 bg-[#F5F0E5] p-6 text-[#17251D] shadow-[0_24px_60px_rgba(0,0,0,0.42)] sm:p-7">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex-1">
                    <label htmlFor="petNameInput" className="mb-1.5 block text-sm font-semibold text-[#17251D]">
                      Give your companion a name
                    </label>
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
                      className="h-11 w-full rounded-xl border border-[#78947A]/35 bg-white/90 px-4 text-sm font-medium text-[#17251D] placeholder:text-[#78947A] transition-all hover:border-[#304B37]/60 focus:border-[#304B37] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                    />
                    <p className="mt-2 text-xs text-[#304B37]">
                      Your {companion.nama} companion will join every session as{' '}
                      <strong className="font-semibold text-[#17251D]">{resolvedPetName}</strong>.
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <Link
                      to="/"
                      className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl border border-[#78947A]/35 bg-white/75 px-5 text-sm font-medium text-[#17251D] transition-colors hover:bg-white"
                    >
                      Back
                    </Link>
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#304B37] px-6 text-sm font-semibold text-[#F5F0E5] shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#17251D]"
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
                <aside className="space-y-6 rounded-2xl border border-[#78947A]/25 bg-[#1F3227] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.4)] sm:p-7 lg:col-span-5">
                  <div className="space-y-2 text-center">
                    <p className="text-xs font-semibold tracking-wide text-[#D7AC70]">Focus Rhythm Dial</p>
                    <div className="relative mx-auto flex h-44 w-44 items-center justify-center">
                      <svg viewBox="0 0 176 176" className="h-full w-full -rotate-90" aria-hidden="true">
                        <circle cx="88" cy="88" r="74" fill="none" stroke="#304B37" strokeWidth="8" />
                        <circle
                          cx="88"
                          cy="88"
                          r="74"
                          fill="none"
                          stroke="#D7AC70"
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeDasharray={FOCUS_DIAL_CIRCUMFERENCE}
                          strokeDashoffset={dialOffset}
                          className="focus-ring-progress"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="font-editorial text-4xl font-semibold text-[#F5F0E5] tabular-nums">
                          {sessionDurationMin}
                        </span>
                        <span className="mt-0.5 text-xs font-medium text-[#E9C9AD]">minutes focus</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-xs font-medium text-[#78947A]">Session balance</span>
                      <span className="text-xs font-semibold text-[#D7AC70] tabular-nums">
                        {sessionDurationMin} min focus &middot; {breakDurationMin} min break
                      </span>
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#17251D]">
                      <div
                        className="h-full bg-[#D7AC70] transition-all duration-300"
                        style={{ width: `${focusRatioPct}%` }}
                      />
                      <div
                        className="h-full bg-[#78947A] transition-all duration-300"
                        style={{ width: `${breakRatioPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 border-t border-[#78947A]/20 pt-5">
                    <div
                      key={reactionPopKey}
                      className="pet-react-pop h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[#D7AC70]/55 bg-[#17251D] shadow-[0_0_24px_rgba(215,172,112,0.24)]"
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
                      <p className="text-xs font-semibold text-[#D7AC70]">
                        {resolvedPetName} &middot; {companion.nama}
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-[#F5F0E5]/90">
                        {customReaction || defaultReactionText}
                      </p>
                    </div>
                  </div>
                </aside>

                <div className="space-y-8 rounded-2xl border border-[#D7AC70]/30 bg-[#F5F0E5] p-6 text-[#17251D] shadow-[0_24px_60px_rgba(0,0,0,0.45)] sm:p-8 lg:col-span-7">
                  <header className="space-y-1.5">
                    <h1 className="font-editorial text-balance text-2xl font-semibold tracking-tight text-[#17251D] sm:text-3xl">
                      Shape your focus routine
                    </h1>
                    <p className="text-sm leading-relaxed text-[#304B37]">
                      Choose your daily screen boundary, focus duration, and companion reminder style.
                    </p>
                  </header>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-sm font-semibold text-[#17251D]">Daily usage limit</span>
                      <p className="mt-0.5 text-xs text-[#304B37]/80">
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
                            <span className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-xl border border-[#78947A]/30 bg-white/80 px-4 text-sm font-medium text-[#17251D] tabular-nums transition-all hover:border-[#304B37]/60 hover:bg-white peer-checked:border-[#304B37] peer-checked:bg-[#304B37] peer-checked:font-semibold peer-checked:text-[#F5F0E5] peer-checked:shadow-sm">
                              {opt.label}
                            </span>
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
                            className="h-11 w-28 rounded-xl border border-[#78947A]/35 bg-white px-3.5 text-sm font-medium text-[#17251D] tabular-nums focus:border-[#304B37] focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                          />
                          <span className="text-sm text-[#304B37]">minutes per day</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-[#78947A]/20 pt-6">
                    <div>
                      <span className="block text-sm font-semibold text-[#17251D]">Focus session length</span>
                      <p className="mt-0.5 text-xs text-[#304B37]/80">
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
                          <span className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-xl border border-[#78947A]/30 bg-white/80 px-4 text-sm font-medium text-[#17251D] tabular-nums transition-all hover:border-[#304B37]/60 hover:bg-white peer-checked:border-[#304B37] peer-checked:bg-[#304B37] peer-checked:font-semibold peer-checked:text-[#F5F0E5] peer-checked:shadow-sm">
                            {opt.label}
                          </span>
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
                            className="h-11 w-28 rounded-xl border border-[#78947A]/35 bg-white px-3.5 text-sm font-medium text-[#17251D] tabular-nums focus:border-[#304B37] focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                          />
                          <span className="text-sm text-[#304B37]">minutes per session</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-5 border-t border-[#78947A]/20 pt-6">
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="breakDurationSelect"
                          className="mb-1.5 block text-sm font-semibold text-[#17251D]"
                        >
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
                          className="h-11 w-full rounded-xl border border-[#78947A]/35 bg-white px-3.5 text-sm text-[#17251D] focus:border-[#304B37] focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                        >
                          <option value={5}>5 minutes</option>
                          <option value={10}>10 minutes</option>
                          <option value={15}>15 minutes</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="dailyTargetSelect"
                          className="mb-1.5 block text-sm font-semibold text-[#17251D]"
                        >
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
                          className="h-11 w-full rounded-xl border border-[#78947A]/35 bg-white px-3.5 text-sm text-[#17251D] focus:border-[#304B37] focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                        >
                          <option value={2}>2 sessions / day</option>
                          <option value={4}>4 sessions / day</option>
                          <option value={6}>6 sessions / day</option>
                          <option value={8}>8 sessions / day</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="focusAppSelect"
                        className="mb-1.5 block text-sm font-semibold text-[#17251D]"
                      >
                        Distraction to limit
                      </label>
                      <select
                        id="focusAppSelect"
                        value={focusApp}
                        onChange={(e) => setFocusApp(e.target.value)}
                        className="h-11 w-full rounded-xl border border-[#78947A]/35 bg-white px-3.5 text-sm text-[#17251D] focus:border-[#304B37] focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                      >
                        {DISTRACTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="strictnessSelect"
                        className="mb-1.5 block text-sm font-semibold text-[#17251D]"
                      >
                        Reminder tone
                      </label>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <select
                          id="strictnessSelect"
                          value={strictness}
                          onChange={(e) => setStrictness(e.target.value as StrictnessMode)}
                          className="h-11 flex-1 rounded-xl border border-[#78947A]/35 bg-white px-3.5 text-sm text-[#17251D] focus:border-[#304B37] focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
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
                          className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#304B37]/30 bg-[#E9C9AD]/40 px-4 text-sm font-semibold text-[#17251D] transition-colors hover:bg-[#E9C9AD]/70"
                        >
                          <span>Preview Tone</span>
                        </button>
                      </div>

                      {tonePreview && (
                        <div
                          key={tonePreview.text}
                          className="panel-expand-enter mt-3 flex items-start gap-2.5 pt-1 text-sm leading-relaxed"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-semibold text-[#304B37]">
                              {tonePreview.sender}
                            </span>
                            <p className="mt-0.5 text-sm text-[#17251D]">{tonePreview.text}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-[#78947A]/20 pt-6">
                    <button
                      type="button"
                      onClick={() => goToStep(2)}
                      className="inline-flex h-11 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-[#78947A]/35 bg-white/75 px-5 text-sm font-medium text-[#17251D] transition-colors hover:bg-white"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => goToStep(4)}
                      className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#304B37] px-6 text-sm font-semibold text-[#F5F0E5] shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#17251D]"
                    >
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
                    className="golden-ambient-aura pointer-events-none absolute -inset-6 rounded-full bg-radial from-[#D7AC70]/35 via-[#D7AC70]/10 to-transparent blur-xl"
                    aria-hidden="true"
                  />
                  <div className="character-idle-float relative z-10 h-40 w-40 overflow-hidden rounded-full border-2 border-[#D7AC70]/80 bg-[#1F3227] shadow-[0_0_52px_rgba(215,172,112,0.34)] sm:h-48 sm:w-48">
                    <img
                      src={companion.portrait3d}
                      alt={`3D ${companion.nama} companion portrait`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const target = e.currentTarget;
                        target.onerror = null;
                        target.src = companion.dashboardPortrait;
                      }}
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-[#D7AC70]">
                    {resolvedPetName} &middot; {companion.nama}
                  </p>
                  <h1 className="font-editorial text-balance text-3xl font-semibold tracking-tight text-[#F5F0E5] sm:text-5xl">
                    Your Journey Begins
                  </h1>
                  <p className="mx-auto max-w-md text-sm leading-relaxed text-[#E9C9AD]/90 sm:text-[15px]">
                    Everything is ready inside your sanctuary. Step in and start your first focus session.
                  </p>
                </div>
              </div>

              <div className="space-y-5 rounded-2xl border border-[#D7AC70]/30 bg-[#F5F0E5] p-6 text-[#17251D] shadow-[0_24px_60px_rgba(0,0,0,0.45)] sm:p-8">
                <div className="flex items-center justify-between gap-4 border-b border-[#78947A]/20 pb-4">
                  <div>
                    <div className="text-xs font-medium text-[#304B37]/80">Account</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#17251D]">
                      <span>{username}</span>
                      <span className="mx-1 text-[#78947A]" aria-hidden="true">
                        &middot;
                      </span>
                      <span className="font-normal text-[#304B37]">
                        {email || 'Local browser profile'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="cursor-pointer whitespace-nowrap text-xs font-semibold text-[#304B37] underline-offset-4 hover:text-[#17251D] hover:underline"
                  >
                    Change Companion
                  </button>
                </div>

                <div>
                  <div className="mb-3 flex items-center justify-between gap-4">
                    <span className="text-xs font-medium text-[#304B37]/80">Focus Configuration</span>
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      className="cursor-pointer whitespace-nowrap text-xs font-semibold text-[#304B37] underline-offset-4 hover:text-[#17251D] hover:underline"
                    >
                      Edit Setup
                    </button>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-[#304B37]/80">Daily limit</dt>
                      <dd className="mt-0.5 font-semibold text-[#17251D] tabular-nums">
                        {formatLimitLabel(dailyLimitLabel)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#304B37]/80">Session</dt>
                      <dd className="mt-0.5 font-semibold text-[#17251D] tabular-nums">
                        {sessionDurationMin} min
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#304B37]/80">Break</dt>
                      <dd className="mt-0.5 font-semibold text-[#17251D] tabular-nums">
                        {breakDurationMin} min
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#304B37]/80">Daily target</dt>
                      <dd className="mt-0.5 font-semibold text-[#17251D] tabular-nums">
                        {dailyTargetSessions} sessions
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 border-t border-[#78947A]/15 pt-3 text-xs text-[#304B37]">
                    Limiting <strong className="font-semibold text-[#17251D]">{focusAppShort}</strong>
                    <span className="mx-1.5 text-[#78947A]" aria-hidden="true">
                      &middot;
                    </span>
                    Tone: <strong className="font-semibold text-[#17251D]">{formatStrictnessFull(strictness)}</strong>
                  </div>
                </div>

                <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-[#78947A]/20 pt-5 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="inline-flex h-11 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-[#78947A]/35 bg-white/75 px-5 text-sm font-medium text-[#17251D] transition-colors hover:bg-white"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#D7AC70] px-7 text-sm font-semibold text-[#17251D] shadow-[0_10px_28px_rgba(215,172,112,0.34)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#E9C9AD] disabled:opacity-60"
                  >
                    <span>{saving ? 'Entering sanctuary...' : 'Enter My Dashboard'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </section>
          )}
        </form>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-[1140px] px-5 py-5 text-center text-xs text-[#78947A] sm:px-8">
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
