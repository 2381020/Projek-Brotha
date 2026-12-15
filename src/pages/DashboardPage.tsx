import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart2,
  Check,
  Clock,
  Coffee,
  Heart,
  LayoutGrid,
  Menu,
  Pause,
  Play,
  Settings,
  Star,
  X,
} from 'lucide-react';
import { WebPetOverlay, type WebPetHandle } from '../components/WebPetOverlay';
import {
  COMPANION_DATA,
  DISTRACTION_OPTIONS,
  EXPRESSION_IMAGES,
  EXPRESSION_SOUNDS,
  FOCUS_CHALLENGES,
  STRICTNESS_OPTIONS,
  formatLimitLabel,
  formatStrictnessShort,
} from '../constants/companions';
import {
  AppData,
  readLocalHistory,
  readLocalProfile,
  readLocalStats,
  readRoamingEnabled,
  readTreatCount,
  saveLocalHistory,
  saveLocalProfile,
  saveLocalStats,
  saveRoamingEnabled,
  saveTreatCount,
} from '../services/appData';
import type {
  FocusStats,
  HistoryFilter,
  PetCode,
  PetExpression,
  SessionMode,
  SessionRecord,
  StrictnessMode,
  TimerState,
  UserProfile,
  WorkspaceView,
} from '../types/pet';

interface ChatLogItem {
  id: number;
  sender: string;
  text: string;
  isUser: boolean;
}

const FOCUS_RING_CIRCUMFERENCE = 2 * Math.PI * 98;

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function getTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const webPetRef = useRef<WebPetHandle>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chatLogEndRef = useRef<HTMLDivElement>(null);

  const [profile, setProfile] = useState<UserProfile>(() => readLocalProfile());
  const [stats, setStats] = useState<FocusStats>(() => readLocalStats());
  const [historyLog, setHistoryLog] = useState<SessionRecord[]>(() => readLocalHistory());
  const [treatCount, setTreatCount] = useState<number>(() => readTreatCount());
  const [roamingEnabled, setRoamingEnabled] = useState<boolean>(() => readRoamingEnabled());
  const [isMuted, setIsMuted] = useState<boolean>(false);

  const [activeView, setActiveView] = useState<WorkspaceView>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Timer state machine
  const [durasiAwal, setDurasiAwal] = useState(() => (readLocalProfile().sessionDurationMin || 25) * 60);
  const [sisaDetik, setSisaDetik] = useState(() => (readLocalProfile().sessionDurationMin || 25) * 60);
  const [timerState, setTimerState] = useState<TimerState>('READY');
  const [sessionMode, setSessionMode] = useState<SessionMode>('focus');
  const [sessionUrges, setSessionUrges] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [summaryData, setSummaryData] = useState<{
    mode: SessionMode;
    durationMin: number;
    status: string;
    urges: number;
    message: string;
    goalReached: boolean;
  } | null>(null);

  // Companion chat & mini-game state
  const [petExpression, setPetExpression] = useState<PetExpression>('cool');
  const [chatSenderLabel, setChatSenderLabel] = useState(
    () => `${readLocalProfile().petName || 'Brotha'} · Companion Chat`
  );
  const [chatMessages, setChatMessages] = useState<ChatLogItem[]>([
    {
      id: 1,
      sender: 'Companion',
      text: 'Hi! Ask me for a quick focus check-in or motivation whenever you feel tempted to scroll.',
      isUser: false,
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [seedBouncing, setSeedBouncing] = useState(false);
  const [treatFeedback, setTreatFeedback] = useState('Click "Give Seed" to share a treat.');

  // History filter
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  // Settings draft state
  const [draftUsername, setDraftUsername] = useState(profile.username);
  const [draftPet, setDraftPet] = useState<PetCode>(profile.pet);
  const [draftPetName, setDraftPetName] = useState(profile.petName);
  const [draftSoundEnabled, setDraftSoundEnabled] = useState(!isMuted);
  const [draftRoamingEnabled, setDraftRoamingEnabled] = useState(roamingEnabled);
  const [draftDailyLimit, setDraftDailyLimit] = useState(profile.dailyLimit);
  const [draftSessionDuration, setDraftSessionDuration] = useState(String(profile.sessionDurationMin));
  const [draftBreakDuration, setDraftBreakDuration] = useState(String(profile.breakDurationMin));
  const [draftDailyTarget, setDraftDailyTarget] = useState(String(profile.dailyTargetSessions));
  const [draftFocusApp, setDraftFocusApp] = useState(profile.focusApp);
  const [draftStrictness, setDraftStrictness] = useState<StrictnessMode>(profile.strictness);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState('');

  // Pull profile from Supabase if browser storage is empty
  useEffect(() => {
    if (!AppData.isConfigured) return;
    if (localStorage.getItem('anti_doomscroll_profile')) return;
    let active = true;
    AppData.loadProfile()
      .then((loaded) => {
        if (!active || !loaded?.pet) return;
        saveLocalProfile(loaded);
        setProfile(loaded);
        setDurasiAwal(loaded.sessionDurationMin * 60);
        setSisaDetik(loaded.sessionDurationMin * 60);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const petCode: PetCode = COMPANION_DATA[profile.pet] ? profile.pet : 'monyet';
  const companion = COMPANION_DATA[petCode];
  const appShort = useMemo(() => profile.focusApp.split('(')[0].trim(), [profile.focusApp]);

  const todayCompleted = useMemo(() => {
    const today = getTodayISO();
    return historyLog.filter((item) => item.dateKey === today && item.status === 'Completed').length;
  }, [historyLog]);

  const goalReachedToday = todayCompleted >= Math.max(1, profile.dailyTargetSessions);

  // Keep document title synchronized while timer runs
  useEffect(() => {
    if (timerState === 'RUNNING') {
      document.title = `${formatTimer(sisaDetik)} - ${profile.petName} ${
        sessionMode === 'break' ? 'Break' : 'Focus'
      }`;
    } else {
      document.title = 'Dashboard - Anti-Doomscrolling Pet';
    }
  }, [timerState, sisaDetik, profile.petName, sessionMode]);

  useEffect(() => {
    chatLogEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const playCompanionReaction = useCallback(
    (mode: PetExpression, sender: string, _text: string) => {
      setPetExpression(mode);
      setChatSenderLabel(sender);
      if (!isMuted) {
        if (audioRef.current) audioRef.current.pause();
        const audio = new Audio(EXPRESSION_SOUNDS[mode] || EXPRESSION_SOUNDS.info1);
        audio.volume = 0.65;
        audioRef.current = audio;
        audio.play().catch(() => {});
      }
    },
    [isMuted]
  );

  const hydrateSettingsFromCurrent = useCallback(() => {
    setDraftUsername(profile.username);
    setDraftPet(profile.pet);
    setDraftPetName(profile.petName);
    setDraftSoundEnabled(!isMuted);
    setDraftRoamingEnabled(roamingEnabled);
    setDraftDailyLimit(profile.dailyLimit);
    setDraftSessionDuration(String(profile.sessionDurationMin));
    setDraftBreakDuration(String(profile.breakDurationMin));
    setDraftDailyTarget(String(profile.dailyTargetSessions));
    setDraftFocusApp(profile.focusApp);
    setDraftStrictness(profile.strictness);
    setSettingsFeedback('');
    setShowClearConfirm(false);
  }, [profile, isMuted, roamingEnabled]);

  const switchView = useCallback(
    (view: WorkspaceView) => {
      setActiveView(view);
      setSidebarOpen(false);
      if (view === 'settings') {
        hydrateSettingsFromCurrent();
      }
    },
    [hydrateSettingsFromCurrent]
  );

  // Refs inside completion handler to avoid stale timer closures
  const stateSnapRef = useRef({
    durasiAwal,
    sessionMode,
    sessionUrges,
    profile,
    companion,
    appShort,
    roamingEnabled,
    stats,
    historyLog,
  });
  stateSnapRef.current = {
    durasiAwal,
    sessionMode,
    sessionUrges,
    profile,
    companion,
    appShort,
    roamingEnabled,
    stats,
    historyLog,
  };

  const handleTimerComplete = useCallback(() => {
    const snap = stateSnapRef.current;
    const completedMin = Math.max(1, Math.round(snap.durasiAwal / 60));

    setSisaDetik(0);
    setTimerState('COMPLETED');
    setShowSummary(true);

    if (snap.sessionMode === 'break') {
      const breakMsg = `Break complete, ${snap.profile.username}! ${snap.profile.petName} is refreshed and ready when you begin your next block.`;
      setSummaryData({
        mode: 'break',
        durationMin: completedMin,
        status: 'Break Done',
        urges: 0,
        message: breakMsg,
        goalReached: false,
      });
      playCompanionReaction('cool', snap.profile.petName, breakMsg);
      if (snap.roamingEnabled) webPetRef.current?.triggerEncouragement(breakMsg);
      setSessionMode('focus');
      return;
    }

    const nextStats: FocusStats = {
      sessions: snap.stats.sessions + 1,
      urges: snap.stats.urges,
      minutes: snap.stats.minutes + completedMin,
    };
    const entry: SessionRecord = {
      id: Date.now(),
      dateKey: getTodayISO(),
      timestamp: new Date().toISOString(),
      durationMin: completedMin,
      targetApp: snap.appShort,
      status: 'Completed',
      urges: snap.sessionUrges,
    };
    const nextHistory = [entry, ...snap.historyLog].slice(0, 50);

    setStats(nextStats);
    saveLocalStats(nextStats);
    setHistoryLog(nextHistory);
    saveLocalHistory(nextHistory);

    const todayStr = getTodayISO();
    const nextTodayCount = nextHistory.filter(
      (item) => item.dateKey === todayStr && item.status === 'Completed'
    ).length;
    const reached = nextTodayCount >= Math.max(1, snap.profile.dailyTargetSessions);

    const message = snap.companion.teguran
      .replace('{user}', snap.profile.username)
      .replace('{panggilan}', snap.profile.petName)
      .replace('{app}', snap.appShort);

    setSummaryData({
      mode: 'focus',
      durationMin: completedMin,
      status: reached ? 'Milestone' : 'Completed',
      urges: snap.sessionUrges,
      message,
      goalReached: reached,
    });

    const toneMode: PetExpression = reached
      ? 'senang'
      : snap.profile.strictness === 'galak'
        ? 'marah'
        : 'cool';
    playCompanionReaction(toneMode, snap.profile.petName, message);
    if (snap.roamingEnabled) webPetRef.current?.triggerAlert(message);
  }, [playCompanionReaction]);

  // Countdown interval
  useEffect(() => {
    if (timerState !== 'RUNNING') return;
    const id = window.setInterval(() => {
      setSisaDetik((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          handleTimerComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerState, handleTimerComplete]);

  const startFocusSession = useCallback(() => {
    if (timerState === 'RUNNING') return;
    if (sisaDetik <= 0 || timerState === 'COMPLETED' || timerState === 'CANCELLED') {
      const nextDur = (profile.sessionDurationMin || 25) * 60;
      setSessionMode('focus');
      setDurasiAwal(nextDur);
      setSisaDetik(nextDur);
      setSessionUrges(0);
    }
    setShowSummary(false);
    setTimerState('RUNNING');
  }, [timerState, sisaDetik, profile.sessionDurationMin]);

  const pauseFocusSession = () => {
    setTimerState('PAUSED');
  };

  const resetTimerToReady = useCallback(
    (overrideDurationMin?: number) => {
      const nextDur = (overrideDurationMin ?? profile.sessionDurationMin ?? 25) * 60;
      setSessionMode('focus');
      setDurasiAwal(nextDur);
      setSisaDetik(nextDur);
      setSessionUrges(0);
      setShowSummary(false);
      setTimerState('READY');
    },
    [profile.sessionDurationMin]
  );

  const handleCancelSession = () => {
    const elapsedMin = Math.floor((durasiAwal - sisaDetik) / 60);
    if (sessionMode === 'focus') {
      if (elapsedMin > 0) {
        const nextStats = { ...stats, minutes: stats.minutes + elapsedMin };
        setStats(nextStats);
        saveLocalStats(nextStats);
      }
      const entry: SessionRecord = {
        id: Date.now(),
        dateKey: getTodayISO(),
        timestamp: new Date().toISOString(),
        durationMin: elapsedMin,
        targetApp: appShort,
        status: 'Cancelled',
        urges: sessionUrges,
      };
      const nextHistory = [entry, ...historyLog].slice(0, 50);
      setHistoryLog(nextHistory);
      saveLocalHistory(nextHistory);
    }
    setSessionMode('focus');
    setTimerState('CANCELLED');
  };

  const handleUrgeShield = () => {
    const nextStats = { ...stats, urges: stats.urges + 1 };
    setStats(nextStats);
    saveLocalStats(nextStats);
    setSessionUrges((u) => u + 1);
    const challenge = FOCUS_CHALLENGES[Math.floor(Math.random() * FOCUS_CHALLENGES.length)];
    const msg = `Nice work, ${profile.username}! ${challenge}`;
    playCompanionReaction('senang', `Urge Shield (${nextStats.urges}x)`, msg);
    if (roamingEnabled) webPetRef.current?.triggerEncouragement(msg);
  };

  const handleStartBreak = () => {
    const nextDur = (profile.breakDurationMin || 5) * 60;
    setSessionMode('break');
    setDurasiAwal(nextDur);
    setSisaDetik(nextDur);
    setSessionUrges(0);
    setShowSummary(false);
    setTimerState('RUNNING');
  };

  const handleStartAnother = () => {
    const nextDur = (profile.sessionDurationMin || 25) * 60;
    setSessionMode('focus');
    setDurasiAwal(nextDur);
    setSisaDetik(nextDur);
    setSessionUrges(0);
    setShowSummary(false);
    setTimerState('RUNNING');
  };

  const handleQuickStartFromDash = () => {
    switchView('focus');
    if (timerState === 'READY' || timerState === 'COMPLETED' || timerState === 'CANCELLED') {
      startFocusSession();
    }
  };

  const sendCompanionChat = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setChatMessages((prev) => [
      ...prev,
      { id: Date.now(), sender: profile.username, text: trimmed, isUser: true },
    ]);
    try {
      const res = await AppData.chat({
        pesan: trimmed,
        username: profile.username,
        pet: petCode,
        petName: profile.petName,
      });
      setChatMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, sender: profile.petName, text: res.balasan, isUser: false },
      ]);
      playCompanionReaction(res.ekspresi || 'cool', profile.petName, res.balasan);
    } catch {
      const fallback = `${profile.petName} is ready to support your focus today, ${profile.username}.`;
      setChatMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, sender: profile.petName, text: fallback, isUser: false },
      ]);
      playCompanionReaction('cool', profile.petName, fallback);
    }
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const msg = chatInput;
    setChatInput('');
    void sendCompanionChat(msg);
  };

  const handleCheckIn = () => {
    const msg = companion.teguran
      .replace('{user}', profile.username)
      .replace('{panggilan}', profile.petName)
      .replace('{app}', appShort);
    playCompanionReaction('senang', profile.petName, msg);
    setChatMessages((prev) => [
      ...prev,
      { id: Date.now(), sender: profile.petName, text: msg, isUser: false },
    ]);
  };

  const handleGiveTreat = () => {
    const next = treatCount + 1;
    setTreatCount(next);
    saveTreatCount(next);
    setSeedBouncing(true);
    window.setTimeout(() => setSeedBouncing(false), 200);
    setTreatFeedback(`${profile.petName} enjoyed the focus treat!`);
    if (roamingEnabled) {
      webPetRef.current?.triggerEncouragement(
        `${profile.petName} loved the snack! Keep going, ${profile.username}.`
      );
    }
  };

  const handleClearStats = () => {
    const emptyStats: FocusStats = { sessions: 0, urges: 0, minutes: 0 };
    setStats(emptyStats);
    saveLocalStats(emptyStats);
    setHistoryLog([]);
    saveLocalHistory([]);
    setShowClearConfirm(false);
    setSettingsFeedback('Recorded history cleared.');
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const nextUsername = draftUsername.trim() || profile.username;
    const nextPetName = draftPetName.trim() || profile.petName;
    const nextSessionMin = parseInt(draftSessionDuration, 10) || 25;
    const nextBreakMin = parseInt(draftBreakDuration, 10) || 5;
    const nextTargetSessions = parseInt(draftDailyTarget, 10) || 4;
    const nextMuted = !draftSoundEnabled;

    setIsMuted(nextMuted);
    if (nextMuted && audioRef.current) audioRef.current.pause();
    setRoamingEnabled(draftRoamingEnabled);
    saveRoamingEnabled(draftRoamingEnabled);

    const updated: UserProfile = {
      username: nextUsername,
      email: profile.email,
      pet: draftPet,
      petName: nextPetName,
      dailyLimit: draftDailyLimit,
      strictness: draftStrictness,
      focusApp: draftFocusApp,
      ageGroup: profile.ageGroup || 'remaja',
      sessionDurationMin: nextSessionMin,
      breakDurationMin: nextBreakMin,
      dailyTargetSessions: nextTargetSessions,
    };

    setProfile(updated);
    setChatSenderLabel(`${nextPetName} · Companion Chat`);
    try {
      await AppData.saveProfile(updated);
    } catch {
      /* saved to localStorage inside AppData.saveProfile */
    }
    if (timerState === 'READY') {
      resetTimerToReady(nextSessionMin);
    }
    setSettingsFeedback('Settings saved.');
  };

  const handleSignOut = async () => {
    await AppData.signOut();
    navigate('/');
  };

  // Derived visual states
  const targetBlocks = Math.max(1, profile.dailyTargetSessions);
  const journeyPct = Math.min(100, Math.round((todayCompleted / targetBlocks) * 100));
  const targetMinutes = Math.max(1, profile.sessionDurationMin * targetBlocks);
  const focusTimePct = Math.min(100, Math.round((stats.minutes / targetMinutes) * 100));
  const sessionsPct = Math.min(100, Math.round((stats.sessions / targetBlocks) * 100));
  const urgesPct = stats.urges > 0 ? Math.min(100, stats.urges * 10) : 0;

  const badgeKey =
    timerState === 'RUNNING' && sessionMode === 'break'
      ? 'BREAK'
      : timerState === 'COMPLETED' && sessionMode !== 'break' && goalReachedToday
        ? 'ACHIEVEMENT'
        : timerState;

  const timerRatio = durasiAwal > 0 ? Math.max(0, Math.min(1, sisaDetik / durasiAwal)) : 1;
  const ringOffset = FOCUS_RING_CIRCUMFERENCE * (1 - timerRatio);
  const ringColor =
    timerState === 'PAUSED' ? '#C28538' : sessionMode === 'break' ? '#80A98A' : '#315D46';

  const statusMeta = useMemo(() => {
    if (badgeKey === 'RUNNING') {
      return {
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#80A98A] bg-[#DDEBDD]/65 px-3 py-1 text-xs font-semibold text-[#315D46]',
        label: 'Focusing',
        stageCls: 'is-focusing bg-[#DDEBDD]/70',
        title: `${profile.petName} (${companion.nama}) is focusing alongside you`,
        subtitle: `Deep focus mode active. Keep ${appShort} out of reach until the ring closes.`,
      };
    }
    if (badgeKey === 'BREAK') {
      return {
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#80A98A]/75 bg-[#DDEBDD]/45 px-3 py-1 text-xs font-semibold text-[#315D46]',
        label: 'Resting · Break',
        stageCls: 'is-break bg-[#DDEBDD]/70',
        title: `${profile.petName} is resting with you`,
        subtitle: 'Step away from your screen, hydrate, and let your eyes relax before the next block.',
      };
    }
    if (badgeKey === 'PAUSED') {
      return {
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#F2D6A2] bg-[#FCF9F0] px-3 py-1 text-xs font-semibold text-[#8A5A12]',
        label: 'Paused',
        stageCls: 'is-idle bg-[#F7F7F0]',
        title: `Session paused · ${profile.petName} is waiting`,
        subtitle: 'Take a breath and resume whenever you are ready to continue.',
      };
    }
    if (badgeKey === 'ACHIEVEMENT') {
      return {
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#D4AA63] bg-[#F2D6A2]/50 px-3 py-1 text-xs font-semibold text-[#7A5616]',
        label: 'Milestone · Goal Reached',
        stageCls: 'is-achievement bg-[#F2D6A2]/45',
        title: `Daily Goal Achieved with ${profile.petName}!`,
        subtitle: 'Every planned block today is complete. Celebrate your screen balance.',
      };
    }
    if (badgeKey === 'COMPLETED') {
      return {
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#80A98A] bg-[#DDEBDD]/75 px-3 py-1 text-xs font-semibold text-[#315D46]',
        label: 'Completed',
        stageCls: 'is-completed bg-[#DDEBDD]/70',
        title: `${profile.petName} is cheering for you!`,
        subtitle: 'Another calm block completed without mindless scrolling.',
      };
    }
    if (badgeKey === 'CANCELLED') {
      return {
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#E9B8A8] bg-[#FDF5F2] px-3 py-1 text-xs font-semibold text-[#7E3124]',
        label: 'Cancelled',
        stageCls: 'is-idle bg-[#E9B8A8]/35',
        title: 'Block ended early',
        subtitle: `${profile.petName} is ready for a fresh start whenever you want to begin again.`,
      };
    }
    return {
      badgeCls:
        'inline-flex items-center gap-1.5 rounded-md border border-[#E3E5DC] bg-[#F7F7F0] px-3 py-1 text-xs font-semibold text-[#7C857D]',
      label: 'Idle · Ready',
      stageCls: 'is-idle bg-[#F7F7F0]',
      title: `${profile.petName} (${companion.nama}) is with you`,
      subtitle: 'One calm block at a time. Your companion stays alongside you while you focus.',
    };
  }, [badgeKey, profile.petName, companion.nama, appShort]);

  const dashCompanion = useMemo(() => {
    if (timerState === 'RUNNING' && sessionMode === 'focus') {
      return {
        headline: `Deep focus in progress, ${profile.username}`,
        frameCls: 'is-focusing bg-[#DDEBDD]',
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#315D46]/40 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#315D46]',
        badgeLabel: 'Focusing Now',
      };
    }
    if (timerState === 'RUNNING' && sessionMode === 'break') {
      return {
        headline: `Resting mindfully, ${profile.username}`,
        frameCls: 'is-break bg-[#DDEBDD]/70',
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#80A98A]/60 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#315D46]',
        badgeLabel: 'Resting · Break',
      };
    }
    if (goalReachedToday) {
      return {
        headline: `Daily focus goal reached, ${profile.username}!`,
        frameCls: 'is-achievement bg-[#F2D6A2]/45',
        badgeCls:
          'inline-flex items-center gap-1.5 rounded-md border border-[#D4AA63] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5616]',
        badgeLabel: 'Goal Achieved',
      };
    }
    return {
      headline: `Ready to focus today, ${profile.username}?`,
      frameCls: 'is-idle bg-[#DDEBDD]/70',
      badgeCls:
        'inline-flex items-center gap-1.5 rounded-md border border-[#80A98A]/50 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#315D46]',
      badgeLabel: 'Idle · Ready',
    };
  }, [timerState, sessionMode, goalReachedToday, profile.username]);

  const dashNote = useMemo(() => {
    if (todayCompleted === 0) {
      return `${profile.petName} is rested and ready for your first ${profile.sessionDurationMin}-minute focus block today.`;
    }
    if (todayCompleted >= targetBlocks) {
      return `Daily goal reached! ${profile.petName} is celebrating your screen balance today.`;
    }
    const remaining = targetBlocks - todayCompleted;
    return `${todayCompleted} block${todayCompleted === 1 ? '' : 's'} finished—${remaining} more to reach today's milestone with ${profile.petName}.`;
  }, [todayCompleted, targetBlocks, profile.petName, profile.sessionDurationMin]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return historyLog;
    return historyLog.filter((item) => item.status === historyFilter);
  }, [historyFilter, historyLog]);

  const weeklyDays = useMemo(() => {
    const days: { key: string; label: string; mins: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString(undefined, { weekday: 'short' });
      const mins = historyLog
        .filter((item) => item.dateKey === key)
        .reduce((sum, item) => sum + (Number(item.durationMin) || 0), 0);
      days.push({ key, label, mins });
    }
    return days;
  }, [historyLog]);

  const weeklyMaxMins = Math.max(30, ...weeklyDays.map((d) => d.mins));

  const completionRateText = useMemo(() => {
    if (!historyLog.length) return '—';
    const ok = historyLog.filter((i) => i.status === 'Completed').length;
    return `${Math.round((ok / historyLog.length) * 100)}%`;
  }, [historyLog]);

  const renderPetPortrait = (imgClass = 'h-full w-full rounded-lg object-contain mix-blend-multiply') => (
    <img
      src={companion.dashboardPortrait}
      alt={`${companion.nama} companion`}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={(e) => {
        const target = e.currentTarget;
        target.onerror = null;
        target.src = companion.fallbackImg;
      }}
      className={imgClass}
    />
  );

  const navItems: { id: WorkspaceView; label: string; mobileLabel: string; icon: typeof LayoutGrid }[] = [
    { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Dashboard', icon: LayoutGrid },
    { id: 'focus', label: 'Focus Session', mobileLabel: 'Focus', icon: Clock },
    { id: 'pet', label: 'Pet Companion', mobileLabel: 'Companion', icon: Heart },
    { id: 'history', label: 'Progress & History', mobileLabel: 'History', icon: BarChart2 },
    { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
  ];

  const isDailyLimitCustom = !['30 Menit', '1 Jam', '2 Jam', '3 Jam'].includes(draftDailyLimit);
  const isSessionCustom = !['25', '30', '45', '60'].includes(draftSessionDuration);

  return (
    <div className="page-focus min-h-screen bg-[#F7F7F0] text-[#202820]">
      <div className="flex min-h-screen">
        <div
          onClick={() => setSidebarOpen(false)}
          className={`fixed inset-0 z-40 bg-[#202820]/35 transition-opacity duration-200 lg:hidden ${
            sidebarOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          }`}
          aria-hidden="true"
        />

        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-[#E3E5DC] bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
          aria-label="Primary Sidebar"
        >
          <div className="flex h-16 items-center justify-between border-b border-[#E3E5DC] px-5">
            <button
              type="button"
              onClick={() => switchView('dashboard')}
              className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg text-[#202820] focus-visible:outline-2 focus-visible:outline-[#315D46]"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#315D46] text-white shadow-2xs">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-[#202820]">
                Anti-Doomscroll
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#7C857D] hover:bg-[#F7F7F0] hover:text-[#202820] lg:hidden"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex-1 space-y-1.5 px-3 py-5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchView(item.id)}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm transition-colors ${
                    active
                      ? 'bg-[#DDEBDD]/70 font-semibold text-[#315D46]'
                      : 'font-medium text-[#7C857D] hover:bg-[#F7F7F0] hover:text-[#202820]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="space-y-2.5 border-t border-[#E3E5DC] p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DDEBDD]/65 p-1">
                {renderPetPortrait()}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#202820]">{profile.username}</div>
                <div className="truncate text-xs text-[#7C857D]">
                  {profile.petName} &middot; {companion.nama}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <Link to="/setup" className="font-medium text-[#315D46] underline-offset-4 hover:underline">
                Setup
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="cursor-pointer font-medium text-[#7C857D] transition-colors hover:text-[#7E3124]"
              >
                Sign Out
              </button>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E3E5DC] bg-white/95 px-4 backdrop-blur-xs sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E3E5DC] text-[#202820] hover:bg-[#F7F7F0] lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#202820]">
                  {getGreeting()}, {profile.username}
                </div>
                <div className="hidden truncate text-xs text-[#7C857D] sm:block">
                  Companion: {profile.petName} &middot; {companion.nama}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleQuickStartFromDash}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#315D46] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#254735] sm:text-sm"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Start Focus</span>
            </button>
          </header>

          <div
            className="flex items-center gap-1 overflow-x-auto border-b border-[#E3E5DC] bg-white px-4 py-2 lg:hidden"
            role="navigation"
            aria-label="Mobile Navigation"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchView(item.id)}
                  className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs ${
                    active ? 'bg-[#DDEBDD]/70 font-semibold text-[#315D46]' : 'font-medium text-[#7C857D]'
                  }`}
                >
                  {item.mobileLabel}
                </button>
              );
            })}
          </div>

          <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
            {activeView === 'dashboard' && (
              <section key="view-dashboard" className="view-panel-enter space-y-6">
                <div className="rounded-xl border border-[#E3E5DC] bg-white p-6 sm:p-7">
                  <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
                    <div className="max-w-lg">
                      <h1 className="text-balance text-2xl font-semibold tracking-tight text-[#202820]">
                        {dashCompanion.headline}
                      </h1>
                      <p className="mt-1.5 text-sm text-[#7C857D]">
                        Step away from endless scrolling and spend one calm block on what matters.
                      </p>
                      <div className="mt-5 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleQuickStartFromDash}
                          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#315D46] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#254735]"
                        >
                          <Play className="h-4 w-4" aria-hidden="true" />
                          <span>Start Focus Session</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => switchView('pet')}
                          className="inline-flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-[#315D46] transition-colors hover:bg-[#DDEBDD]/45"
                        >
                          Check in with companion
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div
                        className={`companion-stage flex h-24 w-24 shrink-0 items-center justify-center rounded-xl p-2 ${dashCompanion.frameCls}`}
                      >
                        <div className="flex h-full w-full items-center justify-center">
                          {renderPetPortrait()}
                        </div>
                      </div>
                      <div className="min-w-0 max-w-[230px]">
                        <span className={dashCompanion.badgeCls}>
                          {timerState === 'RUNNING' && sessionMode === 'break' ? (
                            <Coffee className="h-3 w-3" aria-hidden="true" />
                          ) : goalReachedToday ? (
                            <Star className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{dashCompanion.badgeLabel}</span>
                        </span>
                        <div className="mt-1 text-base font-semibold text-[#202820]">{profile.petName}</div>
                        <div className="text-xs text-[#7C857D]">
                          {companion.nama} &middot; {formatStrictnessShort(profile.strictness)}
                        </div>
                        <p className="mt-1 text-xs text-[#7C857D]">{dashNote}</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col justify-between gap-4 border-t border-[#E3E5DC] pt-5 md:flex-row md:items-center">
                    <div className="flex items-center gap-3">
                      <img
                        src="/img/Seed.png"
                        alt="Focus seed"
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 shrink-0 object-contain"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#202820]">Today's Focus Journey</span>
                          <span
                            className={`text-xs font-semibold tabular-nums ${
                              todayCompleted >= targetBlocks ? 'text-[#7A5616]' : 'text-[#315D46]'
                            }`}
                          >
                            {journeyPct}%
                          </span>
                        </div>
                        <div className="text-xs text-[#7C857D]">
                          {todayCompleted} of {targetBlocks} daily focus block{targetBlocks === 1 ? '' : 's'}{' '}
                          completed
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2" aria-label="Daily focus block progress">
                      {Array.from({ length: targetBlocks }, (_, i) => {
                        const done = i < todayCompleted;
                        const isNext = i === todayCompleted;
                        const connectorDone = i < todayCompleted - 1 || (done && i + 1 <= todayCompleted);
                        return (
                          <div key={i} className="flex items-center gap-2">
                            {done ? (
                              <span
                                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#315D46] text-white shadow-2xs"
                                title={`Block ${i + 1} completed`}
                              >
                                <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                              </span>
                            ) : isNext ? (
                              <span
                                className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#315D46] bg-[#DDEBDD] text-xs font-semibold text-[#315D46] tabular-nums"
                                title={`Next block: ${i + 1}`}
                              >
                                {i + 1}
                              </span>
                            ) : (
                              <span
                                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E3E5DC] bg-[#F7F7F0] text-xs font-medium text-[#7C857D] tabular-nums"
                                title={`Block ${i + 1}`}
                              >
                                {i + 1}
                              </span>
                            )}
                            {i < targetBlocks - 1 && (
                              <span
                                className={`h-0.5 w-4 rounded-full sm:w-6 ${
                                  connectorDone ? 'bg-[#315D46]' : 'bg-[#E3E5DC]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 divide-y divide-[#E3E5DC] rounded-xl border border-[#E3E5DC] bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                  <div className="p-4 sm:p-5">
                    <div className="text-xs font-medium text-[#7C857D]">Total Focus Time</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {stats.minutes} min
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#F7F7F0]">
                      <div
                        className="h-full rounded-full bg-[#315D46] transition-all duration-300"
                        style={{ width: `${focusTimePct}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-4 sm:p-5">
                    <div className="text-xs font-medium text-[#7C857D]">Completed Sessions</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {stats.sessions}
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#F7F7F0]">
                      <div
                        className="h-full rounded-full bg-[#80A98A] transition-all duration-300"
                        style={{ width: `${sessionsPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-4 sm:p-5">
                    <div className="text-xs font-medium text-[#7C857D]">Daily Target</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {todayCompleted} / {profile.dailyTargetSessions}
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#F7F7F0]">
                      <div
                        className="h-full rounded-full bg-[#315D46] transition-all duration-300"
                        style={{ width: `${journeyPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-4 sm:p-5">
                    <div className="text-xs font-medium text-[#7C857D]">Urges Resisted</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {stats.urges}
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#F7F7F0]">
                      <div
                        className="h-full rounded-full bg-[#80A98A] transition-all duration-300"
                        style={{ width: `${urgesPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="rounded-xl border border-[#E3E5DC] bg-white p-5 sm:p-6 lg:col-span-7">
                    <div className="flex items-center justify-between border-b border-[#E3E5DC] pb-3.5">
                      <h2 className="text-base font-semibold text-[#202820]">Recent Sessions</h2>
                      <button
                        type="button"
                        onClick={() => switchView('history')}
                        className="cursor-pointer whitespace-nowrap text-xs font-semibold text-[#315D46] underline-offset-4 hover:underline"
                      >
                        View all
                      </button>
                    </div>
                    <div className="mt-4">
                      {!historyLog.length ? (
                        <div className="flex flex-col items-center rounded-xl bg-[#F7F7F0]/75 px-5 py-7 text-center">
                          <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-[#DDEBDD]/65 p-1.5">
                            {renderPetPortrait()}
                          </div>
                          <p className="mt-3 text-sm font-medium text-[#202820]">
                            No focus sessions recorded yet
                          </p>
                          <p className="mt-1 max-w-xs text-xs text-[#7C857D]">
                            Complete your first block with {profile.petName} to start your activity timeline.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setSessionMode('focus');
                              switchView('focus');
                              startFocusSession();
                            }}
                            className="mt-4 inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-[#315D46] px-4 text-xs font-semibold text-white hover:bg-[#254735]"
                          >
                            Start your first session
                          </button>
                        </div>
                      ) : (
                        <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[9px] before:w-px before:bg-[#E3E5DC]">
                          {historyLog.slice(0, 4).map((item) => {
                            const dt = new Date(item.timestamp);
                            const timeStr = Number.isNaN(dt.getTime())
                              ? ''
                              : dt.toLocaleString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                });
                            const isOk = item.status === 'Completed';
                            return (
                              <li
                                key={item.id}
                                className="relative flex items-center justify-between gap-3 pl-7 text-sm"
                              >
                                <span
                                  className={`absolute top-1.5 left-[5px] h-2.5 w-2.5 rounded-full ${
                                    isOk
                                      ? 'bg-[#315D46] ring-4 ring-[#DDEBDD]/60'
                                      : 'bg-[#C95B48] ring-4 ring-[#E9B8A8]/45'
                                  }`}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-[#202820]">{item.targetApp}</div>
                                  <div className="text-xs text-[#7C857D]">{timeStr}</div>
                                </div>
                                <div className="flex shrink-0 items-center gap-3">
                                  <span className="text-xs font-medium text-[#202820] tabular-nums">
                                    {item.durationMin} min
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                      isOk ? 'text-[#315D46]' : 'text-[#C95B48]'
                                    }`}
                                  >
                                    {isOk ? (
                                      <Check className="h-3.5 w-3.5" />
                                    ) : (
                                      <X className="h-3.5 w-3.5" />
                                    )}
                                    <span>{item.status}</span>
                                  </span>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E3E5DC] bg-white p-5 sm:p-6 lg:col-span-5">
                    <div className="flex items-center justify-between border-b border-[#E3E5DC] pb-3.5">
                      <h2 className="text-base font-semibold text-[#202820]">Current Focus Plan</h2>
                      <button
                        type="button"
                        onClick={() => switchView('settings')}
                        className="cursor-pointer whitespace-nowrap text-xs font-semibold text-[#315D46] underline-offset-4 hover:underline"
                      >
                        Edit Plan
                      </button>
                    </div>

                    <dl className="mt-2 divide-y divide-[#E3E5DC] text-sm">
                      <div className="flex items-center justify-between gap-4 py-3">
                        <dt className="text-[#7C857D]">Daily limit</dt>
                        <dd className="font-semibold text-[#202820] tabular-nums">
                          {formatLimitLabel(profile.dailyLimit)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <dt className="text-[#7C857D]">Focus / Break</dt>
                        <dd className="font-semibold text-[#202820] tabular-nums">
                          {profile.sessionDurationMin} min / {profile.breakDurationMin} min
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <dt className="text-[#7C857D]">Limiting</dt>
                        <dd className="max-w-[200px] truncate font-medium text-[#202820]">{appShort}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <dt className="text-[#7C857D]">Reminder tone</dt>
                        <dd className="font-medium text-[#315D46]">
                          {formatStrictnessShort(profile.strictness)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </section>
            )}

            {activeView === 'focus' && (
              <section key="view-focus" className="view-panel-enter mx-auto max-w-[580px]">
                <div className="focus-card rounded-xl border border-[#E3E5DC] bg-white p-6 text-center sm:p-8">
                  <div className="mb-5 flex items-center justify-center">
                    <span className={statusMeta.badgeCls}>
                      {badgeKey === 'RUNNING' ? (
                        <Clock className="h-3.5 w-3.5" />
                      ) : badgeKey === 'BREAK' ? (
                        <Coffee className="h-3.5 w-3.5" />
                      ) : badgeKey === 'PAUSED' ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : badgeKey === 'ACHIEVEMENT' ? (
                        <Star className="h-3.5 w-3.5" />
                      ) : badgeKey === 'COMPLETED' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : badgeKey === 'CANCELLED' ? (
                        <X className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>

                  {!showSummary ? (
                    <div key="focus-timer-active" className="panel-expand-enter">
                      <div className="relative mx-auto flex h-[236px] w-[236px] items-center justify-center">
                        <svg
                          className="absolute inset-0 h-full w-full -rotate-90"
                          viewBox="0 0 220 220"
                          aria-hidden="true"
                        >
                          <circle cx="110" cy="110" r="98" fill="none" stroke="#E3E5DC" strokeWidth="7" />
                          <circle
                            className="focus-ring-progress"
                            cx="110"
                            cy="110"
                            r="98"
                            fill="none"
                            stroke={ringColor}
                            strokeWidth="7"
                            strokeLinecap="round"
                            strokeDasharray={FOCUS_RING_CIRCUMFERENCE}
                            strokeDashoffset={ringOffset}
                          />
                        </svg>
                        <div className="relative z-10 flex flex-col items-center">
                          <div
                            className={`companion-stage mb-2 flex h-22 w-22 items-center justify-center rounded-full p-2 ${statusMeta.stageCls}`}
                          >
                            {renderPetPortrait()}
                          </div>
                          <div className="timer-display text-5xl font-semibold tracking-tight text-[#202820] tabular-nums">
                            {formatTimer(sisaDetik)}
                          </div>
                        </div>
                      </div>

                      <h1 className="companion-title mt-4 text-lg font-semibold tracking-tight text-[#202820]">
                        {statusMeta.title}
                      </h1>
                      <p className="companion-subtitle mx-auto mt-1 max-w-md text-sm text-[#7C857D]">
                        {statusMeta.subtitle}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#7C857D]">
                        <span>User: {profile.username}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Target: {appShort}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Tone: {formatStrictnessShort(profile.strictness)}</span>
                      </div>

                      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={timerState === 'RUNNING' ? pauseFocusSession : startFocusSession}
                          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#315D46] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#254735]"
                        >
                          {timerState === 'RUNNING'
                            ? 'Pause'
                            : timerState === 'PAUSED'
                              ? 'Resume'
                              : timerState === 'CANCELLED'
                                ? 'Restart Session'
                                : 'Start Session'}
                        </button>
                        <button
                          type="button"
                          onClick={handleUrgeShield}
                          className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#80A98A] bg-[#DDEBDD]/45 px-4 text-sm font-semibold text-[#315D46] transition-colors hover:bg-[#DDEBDD]/80"
                        >
                          <span>Resist Scroll Urge</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => resetTimerToReady()}
                          className="inline-flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[#E3E5DC] bg-white px-4 text-sm font-medium text-[#7C857D] transition-colors hover:bg-[#F7F7F0] hover:text-[#202820]"
                        >
                          Reset
                        </button>
                        {(timerState === 'RUNNING' || timerState === 'PAUSED') && (
                          <button
                            type="button"
                            onClick={handleCancelSession}
                            className="inline-flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[#E9B8A8] bg-[#FDF5F2] px-4 text-sm font-medium text-[#7E3124] transition-colors hover:bg-[#E9B8A8]/35"
                          >
                            Cancel Session
                          </button>
                        )}
                      </div>

                      <div className="mt-5 flex items-center justify-center border-t border-[#E3E5DC] pt-3.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (!roamingEnabled) {
                              setRoamingEnabled(true);
                              saveRoamingEnabled(true);
                            }
                            window.setTimeout(() => webPetRef.current?.summon(), 20);
                          }}
                          className="cursor-pointer whitespace-nowrap text-xs font-medium text-[#315D46] underline-offset-4 hover:underline"
                        >
                          Summon {profile.petName} on Screen
                        </button>
                      </div>
                    </div>
                  ) : (
                    summaryData && (
                      <div
                        key="focus-summary-card"
                        className={`alert-box panel-expand-enter mt-2 divide-y rounded-xl border p-6 text-left ${
                          summaryData.goalReached
                            ? 'divide-[#D4AA63]/45 border-[#D4AA63] bg-[#F2D6A2]/30'
                            : 'divide-[#80A98A]/35 border-[#80A98A]/65 bg-[#DDEBDD]/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4 pb-4">
                          <div>
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                summaryData.goalReached ? 'text-[#7A5616]' : 'text-[#315D46]'
                              }`}
                            >
                              {summaryData.goalReached ? (
                                <>
                                  <Star className="h-4 w-4" aria-hidden="true" />
                                  <span>Daily Goal Achieved &middot; Milestone</span>
                                </>
                              ) : summaryData.mode === 'break' ? (
                                <>
                                  <Check className="h-4 w-4" aria-hidden="true" />
                                  <span>Break Finished</span>
                                </>
                              ) : (
                                <>
                                  <Check className="h-4 w-4" aria-hidden="true" />
                                  <span>Session Completed</span>
                                </>
                              )}
                            </span>
                            <h3 className="mt-1.5 text-xl font-semibold text-[#202820]">
                              {summaryData.mode === 'break'
                                ? 'Refreshed and ready!'
                                : summaryData.goalReached
                                  ? 'Daily Focus Goal Reached!'
                                  : 'Great work!'}
                            </h3>
                            <p className="mt-1 text-sm text-[#7C857D]">
                              {summaryData.mode === 'break'
                                ? `Your ${summaryData.durationMin}-minute rest is complete. Step into your next focus block calmly.`
                                : summaryData.goalReached
                                  ? `You completed ${todayCompleted} blocks today. ${profile.petName} is celebrating with you!`
                                  : 'Every focused moment strengthens your attention.'}
                            </p>
                          </div>
                          <div
                            className={`companion-stage hidden h-16 w-16 shrink-0 items-center justify-center rounded-xl p-1.5 sm:flex ${
                              summaryData.goalReached ? 'is-achievement bg-white/90' : 'is-completed bg-white/85'
                            }`}
                          >
                            {renderPetPortrait()}
                          </div>
                        </div>

                        <dl className="grid grid-cols-3 gap-4 py-4 text-sm">
                          <div>
                            <dt className="text-xs text-[#7C857D]">Focus duration</dt>
                            <dd className="mt-0.5 font-semibold text-[#202820] tabular-nums">
                              {summaryData.mode === 'break'
                                ? `${summaryData.durationMin} min break`
                                : `${summaryData.durationMin} min`}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[#7C857D]">Status</dt>
                            <dd className="mt-0.5 font-semibold text-[#315D46]">{summaryData.status}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[#7C857D]">Urges resisted</dt>
                            <dd className="mt-0.5 font-semibold text-[#202820] tabular-nums">
                              {summaryData.urges}
                            </dd>
                          </div>
                        </dl>

                        <div className="py-4 text-sm text-[#202820]">
                          <span className="block text-xs font-semibold text-[#315D46]">
                            {profile.petName} ({companion.nama})
                          </span>
                          <p className="mt-1 text-sm text-[#202820]">{summaryData.message}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 pt-4">
                          <button
                            type="button"
                            onClick={handleStartBreak}
                            className="inline-flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg bg-[#315D46] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#254735]"
                          >
                            {summaryData.mode === 'break'
                              ? `Take Another ${profile.breakDurationMin}-Min Break`
                              : `Start ${profile.breakDurationMin}-Min Break`}
                          </button>
                          <button
                            type="button"
                            onClick={handleStartAnother}
                            className="inline-flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[#80A98A] bg-white px-4 text-sm font-semibold text-[#315D46] transition-colors hover:bg-[#F7F7F0]"
                          >
                            {summaryData.mode === 'break' ? 'Start Next Focus Session' : 'New Focus Session'}
                          </button>
                          <button
                            type="button"
                            onClick={() => switchView('dashboard')}
                            className="inline-flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-[#7C857D] hover:text-[#202820]"
                          >
                            Back to Dashboard
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>
              </section>
            )}

            {activeView === 'pet' && (
              <section key="view-pet" className="view-panel-enter space-y-6">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-[#202820]">Pet Companion</h1>
                    <p className="text-sm text-[#7C857D]">
                      Interact, share a focus treat, or chat with your virtual companion.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!roamingEnabled) {
                        setRoamingEnabled(true);
                        saveRoamingEnabled(true);
                      }
                      window.setTimeout(() => webPetRef.current?.summon(), 20);
                    }}
                    className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 self-start whitespace-nowrap rounded-lg bg-[#315D46] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#254735]"
                  >
                    Summon on Screen
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="space-y-6 lg:col-span-6">
                    <div className="rounded-xl border border-[#E3E5DC] bg-white p-6">
                      <div className="flex items-center gap-5">
                        <div className="companion-stage is-idle flex h-28 w-28 shrink-0 items-center justify-center rounded-xl bg-[#DDEBDD]/60 p-3">
                          {renderPetPortrait()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-semibold text-[#315D46]">{companion.nama}</span>
                          <h2 className="mt-0.5 truncate text-xl font-semibold text-[#202820]">
                            {profile.petName}
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-[#7C857D]">{companion.bio}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#7C857D] tabular-nums">
                            <span>
                              {stats.sessions} session{stats.sessions === 1 ? '' : 's'} together
                            </span>
                            <span aria-hidden="true">&middot;</span>
                            <span>
                              {stats.urges} urge{stats.urges === 1 ? '' : 's'} resisted
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleCheckIn}
                              className="inline-flex h-9 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[#80A98A]/65 bg-[#DDEBDD]/45 px-3 text-xs font-semibold text-[#315D46] hover:bg-[#DDEBDD]/80"
                            >
                              Check In
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = !isMuted;
                                setIsMuted(next);
                                if (next && audioRef.current) audioRef.current.pause();
                              }}
                              className={`pet-mute-btn inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E3E5DC] bg-[#F7F7F0] px-3 text-xs font-medium text-[#202820] hover:bg-[#E3E5DC]/55 ${
                                isMuted ? 'muted' : ''
                              }`}
                            >
                              <span>{isMuted ? 'Muted' : 'Sound On'}</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="mt-6 border-t border-[#E3E5DC] pt-5">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-semibold text-[#202820]">Focus Seed Treat</h3>
                            <p className="text-xs text-[#7C857D]">
                              Reward your companion with a focus seed after staying present.
                            </p>
                          </div>
                          <span className="text-xs font-semibold text-[#315D46] tabular-nums">
                            Seeds fed: {treatCount}
                          </span>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-4 rounded-xl bg-[#F2D6A2]/25 p-3.5">
                          <div className="flex items-center gap-3">
                            <img
                              src="/img/Seed.png"
                              alt="Focus treat"
                              referrerPolicy="no-referrer"
                              className={`h-10 w-10 rounded-md object-contain transition-transform duration-200 ${
                                seedBouncing ? '-translate-y-1.5 scale-110' : ''
                              }`}
                            />
                            <span className="text-xs text-[#202820]">{treatFeedback}</span>
                          </div>
                          <button
                            type="button"
                            onClick={handleGiveTreat}
                            className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg bg-[#315D46] px-3.5 text-xs font-semibold text-white hover:bg-[#254735]"
                          >
                            Give Seed
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E3E5DC] bg-white p-5">
                      <h3 className="text-sm font-semibold text-[#202820]">Companion Mood Moments</h3>
                      <p className="mt-0.5 text-xs text-[#7C857D]">
                        Snapshots from your selected companion.
                      </p>
                      <div className="mt-3 grid grid-cols-4 gap-2.5">
                        {companion.galleryPhotos.map((src, idx) => (
                          <img
                            key={src}
                            src={src}
                            alt={`${companion.nama} moment ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-16 w-full rounded-lg bg-[#F7F7F0] object-cover transition-transform duration-200 hover:scale-[1.04]"
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col rounded-xl border border-[#E3E5DC] bg-white lg:col-span-6">
                    <div className="flex items-center justify-between border-b border-[#E3E5DC] px-5 py-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={EXPRESSION_IMAGES[petExpression] || EXPRESSION_IMAGES.cool}
                          alt="Companion chat avatar"
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-full border border-[#80A98A] bg-[#F7F7F0] object-contain p-0.5"
                        />
                        <div>
                          <div className="text-sm font-semibold text-[#202820]">{chatSenderLabel}</div>
                          <div className="text-xs text-[#7C857D]">Ask for encouragement or focus tips</div>
                        </div>
                      </div>
                    </div>

                    <div className="min-h-[260px] max-h-[380px] flex-1 space-y-3 overflow-y-auto p-5">
                      {chatMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={
                            msg.isUser
                              ? 'chat-msg-enter ml-auto max-w-[85%] rounded-lg bg-[#315D46] px-3.5 py-2.5 text-sm text-white'
                              : 'chat-msg-enter mr-auto max-w-[85%] rounded-lg border border-[#E3E5DC] bg-[#F7F7F0] px-3.5 py-2.5 text-sm text-[#202820]'
                          }
                        >
                          <div
                            className={`mb-0.5 text-[11px] ${
                              msg.isUser ? 'font-medium text-white/80' : 'font-semibold text-[#7C857D]'
                            }`}
                          >
                            {msg.sender}
                          </div>
                          <p>{msg.text}</p>
                        </div>
                      ))}
                      <div ref={chatLogEndRef} />
                    </div>

                    <div className="flex flex-wrap gap-1.5 border-t border-[#E3E5DC] px-5 pt-3">
                      <button
                        type="button"
                        onClick={() => void sendCompanionChat('Feeling tired and sleepy')}
                        className="cursor-pointer rounded-md border border-[#E3E5DC] bg-[#F7F7F0] px-2.5 py-1 text-xs font-medium text-[#202820] hover:border-[#80A98A] hover:bg-[#DDEBDD]/50 hover:text-[#315D46]"
                      >
                        Feeling tired
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendCompanionChat('Tempted to scroll TikTok right now')}
                        className="cursor-pointer rounded-md border border-[#E3E5DC] bg-[#F7F7F0] px-2.5 py-1 text-xs font-medium text-[#202820] hover:border-[#80A98A] hover:bg-[#DDEBDD]/50 hover:text-[#315D46]"
                      >
                        Tempted to scroll
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendCompanionChat('Finished my focus block')}
                        className="cursor-pointer rounded-md border border-[#E3E5DC] bg-[#F7F7F0] px-2.5 py-1 text-xs font-medium text-[#202820] hover:border-[#80A98A] hover:bg-[#DDEBDD]/50 hover:text-[#315D46]"
                      >
                        Finished a block
                      </button>
                    </div>

                    <form onSubmit={handleChatSubmit} className="flex items-center gap-2 p-4">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        className="h-10 min-w-0 flex-1 rounded-lg border border-[#E3E5DC] bg-white px-3.5 text-sm text-[#202820] placeholder:text-[#7C857D]/65 focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        placeholder="Write a message to your companion..."
                        autoComplete="off"
                      />
                      <button
                        type="submit"
                        className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#315D46] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#254735]"
                      >
                        Send
                      </button>
                    </form>
                  </div>
                </div>
              </section>
            )}

            {activeView === 'history' && (
              <section key="view-history" className="view-panel-enter space-y-6">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-[#202820]">
                    Progress &amp; History
                  </h1>
                  <p className="mt-1 text-sm text-[#7C857D]">
                    Actual recorded focus time, daily activity, and completed session log.
                  </p>
                </div>

                <div className="grid grid-cols-2 divide-y divide-[#E3E5DC] rounded-xl border border-[#E3E5DC] bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                  <div className="p-4 sm:p-5">
                    <div className="text-xs text-[#7C857D]">Total Focus Time</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {stats.minutes} min
                    </div>
                  </div>
                  <div className="p-4 sm:p-5">
                    <div className="text-xs text-[#7C857D]">Completed Sessions</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {stats.sessions}
                    </div>
                  </div>
                  <div className="p-4 sm:p-5">
                    <div className="text-xs text-[#7C857D]">Urges Resisted</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {stats.urges}
                    </div>
                  </div>
                  <div className="p-4 sm:p-5">
                    <div className="text-xs text-[#7C857D]">Completion Rate</div>
                    <div className="mt-1.5 text-2xl font-semibold text-[#202820] tabular-nums">
                      {completionRateText}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E3E5DC] bg-white p-6">
                  <div className="flex items-center justify-between gap-4 border-b border-[#E3E5DC] pb-4">
                    <div>
                      <h2 className="text-base font-semibold text-[#202820]">Weekly Focus Activity</h2>
                      <p className="text-xs text-[#7C857D]">Minutes focused across the last 7 days</p>
                    </div>
                  </div>

                  <div className="mt-5">
                    {!historyLog.length ? (
                      <div className="rounded-xl bg-[#F7F7F0]/75 px-4 py-10 text-center">
                        <p className="text-sm text-[#7C857D]">
                          No focus activity recorded yet. Complete a session to populate your weekly chart.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSessionMode('focus');
                            switchView('focus');
                            startFocusSession();
                          }}
                          className="mt-3 inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-[#315D46] px-4 text-xs font-semibold text-white hover:bg-[#254735]"
                        >
                          Start Focus Session
                        </button>
                      </div>
                    ) : (
                      <div className="grid h-40 grid-cols-7 items-end gap-3 pt-4">
                        {weeklyDays.map((day) => {
                          const hPct = Math.round((day.mins / weeklyMaxMins) * 100);
                          return (
                            <div
                              key={day.key}
                              className="flex h-full flex-col items-center justify-end gap-1.5"
                            >
                              <span className="text-[11px] font-medium text-[#7C857D] tabular-nums">
                                {day.mins > 0 ? `${day.mins}m` : ''}
                              </span>
                              <div className="flex w-full max-w-[36px] flex-1 items-end overflow-hidden rounded-t-md bg-[#F7F7F0]">
                                <div
                                  className="w-full rounded-t-md bg-[#315D46] transition-all"
                                  style={{ height: `${hPct}%` }}
                                />
                              </div>
                              <span className="text-xs font-medium text-[#7C857D]">{day.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-[#E3E5DC] bg-white">
                  <div className="flex flex-col justify-between gap-3 border-b border-[#E3E5DC] px-6 py-4 sm:flex-row sm:items-center">
                    <h2 className="text-base font-semibold text-[#202820]">Session History</h2>
                    <div
                      className="inline-flex items-center gap-1 self-start rounded-lg bg-[#F7F7F0] p-1 sm:self-auto"
                      role="group"
                      aria-label="Filter sessions"
                    >
                      {(['all', 'Completed', 'Cancelled'] as HistoryFilter[]).map((filterVal) => {
                        const active = historyFilter === filterVal;
                        return (
                          <button
                            key={filterVal}
                            type="button"
                            onClick={() => setHistoryFilter(filterVal)}
                            className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1 text-xs transition-colors ${
                              active
                                ? 'bg-white font-semibold text-[#202820] shadow-2xs'
                                : 'font-medium text-[#7C857D] hover:text-[#202820]'
                            }`}
                          >
                            {filterVal === 'all' ? 'All' : filterVal}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {!filteredHistory.length ? (
                    <div className="px-6 py-10 text-center text-sm text-[#7C857D]">
                      {historyLog.length === 0
                        ? 'No sessions recorded yet.'
                        : `No ${historyFilter.toLowerCase()} sessions recorded.`}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-[#E3E5DC] bg-[#F7F7F0] text-xs font-semibold text-[#7C857D]">
                          <tr>
                            <th className="px-6 py-3">Date</th>
                            <th className="px-6 py-3">Target</th>
                            <th className="px-6 py-3 text-right">Duration</th>
                            <th className="px-6 py-3 text-right">Urges</th>
                            <th className="px-6 py-3 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3E5DC]">
                          {filteredHistory.map((item) => {
                            const dt = new Date(item.timestamp);
                            const dateStr = Number.isNaN(dt.getTime())
                              ? item.dateKey
                              : dt.toLocaleString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                });
                            const isOk = item.status === 'Completed';
                            return (
                              <tr key={item.id} className="transition-colors hover:bg-[#F7F7F0]/70">
                                <td className="whitespace-nowrap px-6 py-3 text-[#7C857D]">{dateStr}</td>
                                <td className="px-6 py-3 font-medium text-[#202820]">{item.targetApp}</td>
                                <td className="px-6 py-3 text-right text-[#202820] tabular-nums">
                                  {item.durationMin} min
                                </td>
                                <td className="px-6 py-3 text-right text-[#7C857D] tabular-nums">
                                  {item.urges || 0}
                                </td>
                                <td className="px-6 py-3 text-right">
                                  <span
                                    className={`inline-flex items-center justify-end gap-1 text-xs font-semibold ${
                                      isOk ? 'text-[#315D46]' : 'text-[#C95B48]'
                                    }`}
                                  >
                                    {isOk ? (
                                      <Check className="h-3.5 w-3.5" />
                                    ) : (
                                      <X className="h-3.5 w-3.5" />
                                    )}
                                    <span>{item.status}</span>
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}

            {activeView === 'settings' && (
              <section key="view-settings" className="view-panel-enter space-y-6">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-[#202820]">Settings</h1>
                  <p className="mt-1 text-sm text-[#7C857D]">
                    Manage your account details, companion preferences, and focus defaults.
                  </p>
                </div>

                <form
                  onSubmit={handleSaveSettings}
                  className="divide-y divide-[#E3E5DC] rounded-xl border border-[#E3E5DC] bg-white"
                  noValidate
                >
                  <div className="space-y-4 p-6">
                    <div>
                      <h2 className="text-base font-semibold text-[#202820]">Account</h2>
                      <p className="text-xs text-[#7C857D]">
                        How your companion addresses you across sessions.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="settingsUsername"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Display Name
                        </label>
                        <input
                          type="text"
                          id="settingsUsername"
                          value={draftUsername}
                          onChange={(e) => setDraftUsername(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="settingsEmail"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Email
                        </label>
                        <input
                          type="email"
                          id="settingsEmail"
                          value={profile.email || 'Local profile'}
                          readOnly
                          className="h-10 w-full cursor-not-allowed rounded-lg border border-[#E3E5DC] bg-[#F7F7F0] px-3 text-sm text-[#7C857D]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 p-6">
                    <div>
                      <h2 className="text-base font-semibold text-[#202820]">Pet Preferences</h2>
                      <p className="text-xs text-[#7C857D]">
                        Customize your companion type, name, and on-screen patrol behavior.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="settingsPetType"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Companion
                        </label>
                        <select
                          id="settingsPetType"
                          value={draftPet}
                          onChange={(e) => setDraftPet(e.target.value as PetCode)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        >
                          <option value="monyet">Monkey</option>
                          <option value="kucing">Cat</option>
                          <option value="anjing">Dog</option>
                          <option value="bebek">Duck</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="settingsPetName"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Companion Name
                        </label>
                        <input
                          type="text"
                          id="settingsPetName"
                          maxLength={20}
                          value={draftPetName}
                          onChange={(e) => setDraftPetName(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-6 pt-1">
                      <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#202820]">
                        <input
                          type="checkbox"
                          checked={draftSoundEnabled}
                          onChange={(e) => setDraftSoundEnabled(e.target.checked)}
                          className="h-4 w-4 rounded border-[#80A98A] text-[#315D46] accent-[#315D46] focus:ring-[#315D46]"
                        />
                        <span>Enable companion sound reactions</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#202820]">
                        <input
                          type="checkbox"
                          checked={draftRoamingEnabled}
                          onChange={(e) => setDraftRoamingEnabled(e.target.checked)}
                          className="h-4 w-4 rounded border-[#80A98A] text-[#315D46] accent-[#315D46] focus:ring-[#315D46]"
                        />
                        <span>Show roaming pet on screen</span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-4 p-6">
                    <div>
                      <h2 className="text-base font-semibold text-[#202820]">Focus Preferences</h2>
                      <p className="text-xs text-[#7C857D]">
                        Configure daily limits, timer duration, and reminder style.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label
                          htmlFor="settingsDailyLimit"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Daily Limit
                        </label>
                        <select
                          id="settingsDailyLimit"
                          value={draftDailyLimit}
                          onChange={(e) => setDraftDailyLimit(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        >
                          <option value="30 Menit">30 minutes</option>
                          <option value="1 Jam">1 hour</option>
                          <option value="2 Jam">2 hours</option>
                          <option value="3 Jam">3 hours</option>
                          {isDailyLimitCustom && (
                            <option value={draftDailyLimit}>{formatLimitLabel(draftDailyLimit)}</option>
                          )}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="settingsSessionDuration"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Session Duration
                        </label>
                        <select
                          id="settingsSessionDuration"
                          value={draftSessionDuration}
                          onChange={(e) => setDraftSessionDuration(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        >
                          <option value="25">25 minutes</option>
                          <option value="30">30 minutes</option>
                          <option value="45">45 minutes</option>
                          <option value="60">60 minutes</option>
                          {isSessionCustom && (
                            <option value={draftSessionDuration}>{draftSessionDuration} minutes</option>
                          )}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="settingsBreakDuration"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Break Duration
                        </label>
                        <select
                          id="settingsBreakDuration"
                          value={draftBreakDuration}
                          onChange={(e) => setDraftBreakDuration(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        >
                          <option value="5">5 minutes</option>
                          <option value="10">10 minutes</option>
                          <option value="15">15 minutes</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="settingsDailyTarget"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Daily Target
                        </label>
                        <select
                          id="settingsDailyTarget"
                          value={draftDailyTarget}
                          onChange={(e) => setDraftDailyTarget(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        >
                          <option value="2">2 sessions</option>
                          <option value="4">4 sessions</option>
                          <option value="6">6 sessions</option>
                          <option value="8">8 sessions</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="settingsFocusApp"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Primary Distraction
                        </label>
                        <select
                          id="settingsFocusApp"
                          value={draftFocusApp}
                          onChange={(e) => setDraftFocusApp(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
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
                          htmlFor="settingsStrictness"
                          className="mb-1.5 block text-sm font-medium text-[#202820]"
                        >
                          Reminder Tone
                        </label>
                        <select
                          id="settingsStrictness"
                          value={draftStrictness}
                          onChange={(e) => setDraftStrictness(e.target.value as StrictnessMode)}
                          className="h-10 w-full rounded-lg border border-[#E3E5DC] bg-white px-3 text-sm text-[#202820] focus:border-[#315D46] focus:outline-none focus:ring-2 focus:ring-[#315D46]/15"
                        >
                          {STRICTNESS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 p-6">
                    <h2 className="text-base font-semibold text-[#202820]">Application Information</h2>
                    <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#7C857D]">
                      <div>
                        <span>Anti-Doomscrolling Pet</span>
                        <span aria-hidden="true"> &middot; </span>
                        <span>
                          {AppData.isConfigured ? 'Supabase & Local Storage' : 'Browser Local Storage'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {!showClearConfirm ? (
                          <button
                            type="button"
                            onClick={() => setShowClearConfirm(true)}
                            className="cursor-pointer text-xs font-medium text-[#7E3124] underline-offset-4 hover:underline"
                          >
                            Clear Recorded History
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleClearStats}
                              className="cursor-pointer rounded-md bg-[#C95B48] px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              Confirm Clear
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowClearConfirm(false)}
                              className="cursor-pointer text-xs text-[#7C857D]"
                            >
                              Cancel
                            </button>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-b-xl bg-[#F7F7F0] px-6 py-4">
                    <span className="text-xs font-semibold text-[#315D46]">{settingsFeedback}</span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          hydrateSettingsFromCurrent();
                          switchView('dashboard');
                        }}
                        className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg border border-[#E3E5DC] bg-white px-4 text-sm font-medium text-[#202820] hover:bg-[#F7F7F0]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg bg-[#315D46] px-5 text-sm font-semibold text-white hover:bg-[#254735]"
                      >
                        Save Changes
                      </button>
                    </div>
                  </div>
                </form>
              </section>
            )}
          </main>
        </div>
      </div>

      <WebPetOverlay
        ref={webPetRef}
        pet={petCode}
        petName={profile.petName}
        username={profile.username}
        strictness={profile.strictness}
        focusApp={appShort}
        isMuted={isMuted}
        visible={roamingEnabled}
      />
    </div>
  );
}
