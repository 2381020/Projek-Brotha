import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, PawPrint, Sparkles } from 'lucide-react';
import { FloatingPetAssistant, type FloatingPetAssistantHandle } from '../components/FloatingPetAssistant';
import { OnboardingStepper } from '../components/OnboardingStepper';
import { ThemeToggle } from '../components/ThemeToggle';
import { COMPANION_DATA, SANCTUARY_BACKDROP } from '../constants/companions';
import { AppData } from '../services/appData';

export function RegisterPage() {
  const navigate = useNavigate();
  const assistantRef = useRef<FloatingPetAssistantHandle>(null);

  const [username, setUsername] = useState(() => localStorage.getItem('pet_username') || '');
  const [email, setEmail] = useState(() => localStorage.getItem('pet_email') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = 'A Little Change Starts Here - PawFocus Desktop';
  }, []);

  const usernameInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    setErrorMsg('');
    if (
      val.length >= 6 &&
      username.trim().length > 0 &&
      email.includes('@') &&
      email.trim().length > 3
    ) {
      assistantRef.current?.setExpression(
        'cool',
        'All details look complete. Ready for the next step.'
      );
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const namaVal = username.trim();
    const emailVal = email.trim();
    const sandiVal = password;

    if (!namaVal) {
      usernameInputRef.current?.focus();
      setErrorMsg('Please enter your display name.');
      assistantRef.current?.setExpression('marah', 'Please fill in your display name first.');
      return;
    }
    if (!emailVal.includes('@')) {
      emailInputRef.current?.focus();
      setErrorMsg('Please enter a valid email address.');
      assistantRef.current?.setExpression('marah', 'Please check your email address format.');
      return;
    }
    if (sandiVal.length < 6) {
      passwordInputRef.current?.focus();
      setErrorMsg('Password must be at least 6 characters.');
      assistantRef.current?.setExpression('marah', 'Your password needs at least 6 characters.');
      return;
    }

    try {
      localStorage.setItem('pet_username', namaVal);
      localStorage.setItem('pet_email', emailVal);
    } catch {
      /* ignore */
    }

    setSubmitting(true);
    try {
      await AppData.register({
        username: namaVal,
        email: emailVal,
        password: sandiVal,
      });
    } catch {
      try {
        await AppData.signIn({ email: emailVal, password: sandiVal });
      } catch (err2) {
        setSubmitting(false);
        const msg =
          err2 instanceof Error && err2.message
            ? err2.message
            : 'Unable to register. Please verify your email and password.';
        setErrorMsg(msg);
        assistantRef.current?.setExpression('marah', msg);
        return;
      }
    }

    navigate(`/setup?username=${encodeURIComponent(namaVal)}&email=${encodeURIComponent(emailVal)}`);
  };

  const passwordHintText =
    password.length === 0
      ? 'At least 6 characters.'
      : password.length < 6
        ? `${6 - password.length} more character${6 - password.length === 1 ? '' : 's'} required.`
        : 'Password length looks good.';

  const passwordHintClass =
    password.length === 0
      ? 'mt-1.5 text-xs text-[var(--text-muted)]'
      : password.length < 6
        ? 'mt-1.5 text-xs font-medium text-[var(--warning-text)]'
        : 'mt-1.5 text-xs font-semibold text-[var(--accent-text-soft)]';

  return (
    <div className="app-shell flex min-h-screen flex-col justify-between overflow-x-hidden">
      <div className="app-orb app-orb--mint -top-40 left-[12%] h-[420px] w-[420px]" aria-hidden="true" />
      <div className="app-orb app-orb--gold -top-24 right-[8%] h-[360px] w-[360px]" aria-hidden="true" />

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

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <Link
            to="/dashboard"
            className="shrink-0 whitespace-nowrap rounded-full border border-[var(--hairline)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--text-primary)] sm:px-4"
          >
            Dashboard<span className="hidden sm:inline"> &rarr;</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-4 sm:px-8 sm:py-6">
        <div className="mx-auto mb-8 w-full max-w-[680px]">
          <OnboardingStepper activeStep={1} />
        </div>

        <div className="step-scene-enter grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
          <section
            className="glass relative flex min-h-[320px] flex-col justify-end overflow-hidden rounded-[28px] p-0 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)] sm:min-h-[420px] lg:col-span-7 lg:min-h-[560px]"
            aria-label="Sanctuary Preview"
          >
            <img
              src={SANCTUARY_BACKDROP}
              alt="Sunlit forest sanctuary desk illuminated by a warm brass lantern"
              referrerPolicy="no-referrer"
              onError={(e) => {
                const target = e.currentTarget;
                target.onerror = null;
                target.src = '/img/banner.jpg';
              }}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#050a07] via-[#050a07]/55 to-[#050a07]/10"
              aria-hidden="true"
            />
            <div
              className="absolute inset-0 ring-1 ring-inset ring-[var(--hairline)]"
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-col gap-4 p-6 sm:flex-row sm:items-end sm:gap-5 sm:p-8">
              <div className="character-idle-float h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[var(--hairline)] bg-[var(--scrim)] p-1 shadow-[0_0_30px_-4px_rgba(52,211,153,0.5)] backdrop-blur-md sm:h-24 sm:w-24">
                <img
                  src={COMPANION_DATA.monyet.portrait3d}
                  alt="Friendly 3D monkey companion welcoming you"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget;
                    target.onerror = null;
                    target.src = '/img/monyet-senang.png';
                  }}
                  className="h-full w-full rounded-xl object-cover"
                />
              </div>

              <div className="min-w-0 max-w-md space-y-2">
                <span className="chip-media">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Your Focus Sanctuary
                </span>
                <p className="font-editorial text-balance text-xl leading-snug font-medium text-[#f4efe6] sm:text-[26px]">
                  Quiet the endless scroll with a companion beside you.
                </p>
                <p className="text-sm leading-relaxed text-[#d7e2da]">
                  Meet your virtual friend, set gentle screen limits, and turn daily focus into a calm ritual.
                </p>
              </div>
            </div>
          </section>

          <section className="flex items-center lg:col-span-5">
            <div className="glass-strong w-full rounded-[28px] p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.85)] sm:p-9">
              <div className="mb-6 space-y-2">
                <h1 className="font-editorial text-balance text-3xl leading-[1.12] font-semibold tracking-tight text-[var(--text-primary)] sm:text-[34px]">
                  A Little Change Starts Here
                </h1>
                <p className="text-sm leading-relaxed text-[var(--text-muted)]">
                  Create your account to enter your sanctuary and meet your companion.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="username" className="label-glass">
                    Display Name
                  </label>
                  <input
                    ref={usernameInputRef}
                    type="text"
                    id="username"
                    name="username"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setErrorMsg('');
                    }}
                    onFocus={() => {
                      setErrorMsg('');
                      assistantRef.current?.setExpression(
                        'senang',
                        'Enter the name your companion should call you.'
                      );
                    }}
                    placeholder="How your companion greets you"
                    required
                    className="input-glass"
                  />
                </div>

                <div>
                  <label htmlFor="email" className="label-glass">
                    Email Address
                  </label>
                  <input
                    ref={emailInputRef}
                    type="email"
                    id="email"
                    name="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setErrorMsg('');
                    }}
                    onFocus={() => {
                      setErrorMsg('');
                      assistantRef.current?.setExpression(
                        'info1',
                        'Add your email address so your preferences stay synced.'
                      );
                    }}
                    placeholder="you@example.com"
                    required
                    className="input-glass"
                  />
                </div>

                <div>
                  <label htmlFor="password" className="label-glass">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      ref={passwordInputRef}
                      type={showPassword ? 'text' : 'password'}
                      id="password"
                      name="password"
                      value={password}
                      onChange={(e) => handlePasswordChange(e.target.value)}
                      placeholder="Minimum 6 characters"
                      required
                      className="input-glass pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className={passwordHintClass}>{passwordHintText}</p>
                </div>

                {errorMsg && (
                  <div
                    className="panel-expand-enter flex items-center gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--danger-text)]"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="space-y-3.5 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn btn-primary h-11 w-full px-5"
                  >
                    <span>{submitting ? 'Saving account...' : 'Continue'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="text-center text-xs text-[var(--text-muted)]">
                    Already set up?{' '}
                    <Link
                      to="/setup"
                      className="font-semibold text-[var(--accent-text-soft)] underline-offset-4 hover:text-[var(--accent-text)] hover:underline"
                    >
                      Skip to Setup
                    </Link>
                  </div>
                </div>
              </form>
            </div>
          </section>
        </div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-6xl px-5 py-5 text-center text-xs text-[var(--text-faint)] sm:px-8">
        PawFocus Desktop &middot; Calm focus for a clearer mind
      </footer>

      <FloatingPetAssistant
        ref={assistantRef}
        username={username || 'Friend'}
        initialMode="info1"
        initialMessage="Fill in your display name, email, and password to get started."
        enableDragRunBack
      />
    </div>
  );
}
