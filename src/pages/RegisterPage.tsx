import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Clock, Eye, EyeOff } from 'lucide-react';
import { FloatingPetAssistant, type FloatingPetAssistantHandle } from '../components/FloatingPetAssistant';
import { OnboardingStepper } from '../components/OnboardingStepper';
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
    document.title = 'A Little Change Starts Here - Anti-Doomscrolling Pet';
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
      ? 'mt-1.5 text-xs text-[#304B37]/80'
      : password.length < 6
        ? 'mt-1.5 text-xs font-medium text-[#9A6324]'
        : 'mt-1.5 text-xs font-semibold text-[#304B37]';

  return (
    <div className="page-register relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-[#17251D] text-[#F5F0E5] antialiased">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-32 left-1/4 h-[460px] w-[460px] rounded-full bg-[#D7AC70]/12 blur-[120px]" />
        <div className="absolute -bottom-40 right-1/5 h-[520px] w-[520px] rounded-full bg-[#304B37]/45 blur-[130px]" />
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

        <Link
          to="/dashboard"
          className="shrink-0 whitespace-nowrap text-xs font-medium text-[#E9C9AD] transition-colors underline-offset-4 hover:text-[#D7AC70] hover:underline"
        >
          Dashboard &rarr;
        </Link>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-[1140px] flex-1 flex-col justify-center px-5 py-4 sm:px-8 sm:py-6">
        <div className="mx-auto mb-7 w-full max-w-[680px]">
          <OnboardingStepper activeStep={1} />
        </div>

        <div className="step-scene-enter grid grid-cols-1 items-stretch gap-7 lg:grid-cols-12 lg:gap-10">
          <section
            className="relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-2xl border border-[#78947A]/25 bg-[#1F3227] shadow-[0_24px_64px_rgba(0,0,0,0.45)] sm:min-h-[420px] lg:col-span-7 lg:min-h-[540px]"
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
              className="absolute inset-0 bg-gradient-to-t from-[#17251D] via-[#17251D]/45 to-[#17251D]/15"
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-col gap-4 p-6 sm:flex-row sm:items-end sm:gap-5 sm:p-8">
              <div className="character-idle-float h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#D7AC70]/55 bg-[#17251D] shadow-[0_0_28px_rgba(215,172,112,0.28)] sm:h-24 sm:w-24">
                <img
                  src={COMPANION_DATA.monyet.portrait3d}
                  alt="Friendly 3D monkey companion welcoming you"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget;
                    target.onerror = null;
                    target.src = '/img/monyet-senang.png';
                  }}
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="min-w-0 max-w-md space-y-1.5">
                <p className="text-xs font-semibold tracking-wide text-[#D7AC70]">Your Focus Sanctuary</p>
                <p className="font-editorial text-balance text-xl leading-snug font-medium text-[#F5F0E5] sm:text-2xl">
                  Quiet the endless scroll with a companion beside you.
                </p>
                <p className="text-sm leading-relaxed text-[#E9C9AD]/90">
                  Meet your virtual friend, set gentle screen limits, and turn daily focus into a calm ritual.
                </p>
              </div>
            </div>
          </section>

          <section className="flex items-center lg:col-span-5">
            <div className="w-full rounded-2xl border border-[#D7AC70]/30 bg-[#F5F0E5] p-6 text-[#17251D] shadow-[0_24px_64px_rgba(0,0,0,0.48)] sm:p-9">
              <div className="mb-6 space-y-2">
                <h1 className="font-editorial text-balance text-3xl leading-[1.14] font-semibold tracking-tight text-[#17251D] sm:text-[34px]">
                  A Little Change Starts Here
                </h1>
                <p className="text-sm leading-relaxed text-[#304B37]">
                  Create your account to enter your sanctuary and meet your companion.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="username" className="mb-1.5 block text-sm font-semibold text-[#17251D]">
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
                    className="h-11 w-full rounded-xl border border-[#78947A]/35 bg-white/90 px-3.5 text-sm text-[#17251D] placeholder:text-[#78947A] transition-all hover:border-[#304B37]/60 focus:border-[#304B37] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                  />
                </div>

                <div>
                  <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-[#17251D]">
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
                    className="h-11 w-full rounded-xl border border-[#78947A]/35 bg-white/90 px-3.5 text-sm text-[#17251D] placeholder:text-[#78947A] transition-all hover:border-[#304B37]/60 focus:border-[#304B37] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                  />
                </div>

                <div>
                  <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-[#17251D]">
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
                      className="h-11 w-full rounded-xl border border-[#78947A]/35 bg-white/90 py-2 pr-11 pl-3.5 text-sm text-[#17251D] placeholder:text-[#78947A] transition-all hover:border-[#304B37]/60 focus:border-[#304B37] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7AC70]/45"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#304B37]/75 transition-colors hover:bg-[#E9C9AD]/35 hover:text-[#17251D]"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className={passwordHintClass}>{passwordHintText}</p>
                </div>

                {errorMsg && (
                  <div
                    className="panel-expand-enter flex items-center gap-2 rounded-xl border border-[#C95B48]/40 bg-[#FDF2EF] px-3.5 py-2.5 text-xs font-medium text-[#7E3124]"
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
                    className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#304B37] px-5 text-sm font-semibold text-[#F5F0E5] shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#17251D] active:translate-y-0 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>{submitting ? 'Saving account...' : 'Continue'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="text-center text-xs text-[#304B37]/80">
                    Already set up?{' '}
                    <Link
                      to="/setup"
                      className="font-semibold text-[#304B37] underline-offset-4 hover:text-[#17251D] hover:underline"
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

      <footer className="relative z-10 mx-auto w-full max-w-[1140px] px-5 py-5 text-center text-xs text-[#78947A] sm:px-8">
        Step 1 of 4 &middot; Begin your focus journey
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
