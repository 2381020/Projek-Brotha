import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { X } from 'lucide-react';
import { COMPANION_DATA, EXPRESSION_SOUNDS } from '../constants/companions';
import type { PetCode, StrictnessMode } from '../types/pet';

export interface WebPetHandle {
  summon: () => void;
  triggerAlert: (message?: string) => void;
  triggerEncouragement: (message?: string) => void;
}

interface WebPetOverlayProps {
  pet: PetCode;
  petName: string;
  username: string;
  strictness: StrictnessMode;
  focusApp: string;
  isMuted: boolean;
  visible: boolean;
}

const PET_PHOTOS: Record<PetCode, string[]> = {
  monyet: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/img/Monyet${n}.png`),
  kucing: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/img/Cat${n}.png`),
  anjing: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/img/Anjing${n}.png`),
  bebek: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/img/Bebek${n}.png`),
};

const PET_VOICES: Record<PetCode, string> = {
  monyet: 'Ooh-ah!',
  kucing: 'Meow~',
  anjing: 'Woof!',
  bebek: 'Quack~',
};

const PATROL_MESSAGES: Record<StrictnessMode, string[]> = {
  santai: [
    '{suara} Take a calm breath {user}, I am keeping watch here.',
    '{suara} Steady pace—stay free from {app} temptations.',
    '{suara} Remember to blink and relax your shoulders!',
  ],
  seimbang: [
    '{suara} {petName} is patrolling! Keep focus in this space, {user}.',
    '{suara} Keep your goal in mind: stay in charge of {app}.',
    '{suara} Feeling tempted? Tap Resist Scroll Urge anytime.',
  ],
  galak: [
    '{suara} Eyes on your work, {user}! No {app} before the ring finishes!',
    '{suara} {petName} is watching closely—stay present, no scrolling!',
    '{suara} Keep your hands off the feed until your block is complete!',
  ],
};

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export const WebPetOverlay = forwardRef<WebPetHandle, WebPetOverlayProps>(function WebPetOverlay(
  { pet, petName, username, strictness, focusApp, isMuted, visible },
  ref
) {
  const petCode: PetCode = PET_PHOTOS[pet] ? pet : 'monyet';
  const companion = COMPANION_DATA[petCode];

  const [modeClass, setModeClass] = useState<'wander' | 'sit' | 'hop' | 'dragged' | 'falling'>('wander');
  const [speechText, setSpeechText] = useState('');
  const [showSpeech, setShowSpeech] = useState(false);
  const [photoCard, setPhotoCard] = useState<{
    id: number;
    src: string;
    caption: string;
    isAlert: boolean;
    left: number;
    fading: boolean;
  } | null>(null);

  const entityRef = useRef<HTMLDivElement>(null);
  const spriteRef = useRef<HTMLDivElement>(null);
  const photoIdxRef = useRef(Math.floor(Math.random() * 8));
  const photoTimerRef = useRef<number | null>(null);
  const propsRef = useRef({ petCode, petName, username, strictness, focusApp, isMuted, visible });
  propsRef.current = { petCode, petName, username, strictness, focusApp, isMuted, visible };

  const physRef = useRef({
    x: 80,
    y: 0,
    vx: 56,
    vy: 0,
    facing: 1,
    mode: 'wander' as 'wander' | 'sit' | 'hop' | 'dragged' | 'falling',
    modeTimer: 4.5,
    speechTimer: 0,
    patrolSpeechTimer: 16,
  });

  const dragRef = useRef({
    active: false,
    moved: false,
    startClientX: 0,
    startClientY: 0,
    startPetX: 0,
    startPetY: 0,
    lastClientX: 0,
    lastClientY: 0,
    lastTime: 0,
    throwVx: 0,
    throwVy: 0,
  });

  const formatSentence = useCallback((template: string) => {
    const p = propsRef.current;
    const voice = PET_VOICES[p.petCode] || 'Hi!';
    return template
      .replace(/\{suara\}/g, voice)
      .replace(/\{user\}/g, p.username || 'Friend')
      .replace(/\{petName\}/g, p.petName || 'Companion')
      .replace(/\{app\}/g, p.focusApp || 'Short-Form Video');
  }, []);

  const playTone = useCallback((tone: 'info' | 'senang' | 'marah' | 'cool') => {
    if (propsRef.current.isMuted) return;
    const src =
      tone === 'marah'
        ? EXPRESSION_SOUNDS.marah
        : tone === 'senang'
          ? EXPRESSION_SOUNDS.senang
          : tone === 'info'
            ? EXPRESSION_SOUNDS.info1
            : EXPRESSION_SOUNDS.cool;
    try {
      const audio = new Audio(src);
      audio.volume = 0.45;
      audio.play().catch(() => {});
    } catch {
      /* ignore audio autoplay blocks */
    }
  }, []);

  const triggerSpeech = useCallback((text: string, durationSec = 4.5) => {
    setSpeechText(text);
    setShowSpeech(true);
    physRef.current.speechTimer = durationSec;
  }, []);

  const openPhotoCard = useCallback((caption: string, isAlert: boolean) => {
    if (photoTimerRef.current !== null) {
      window.clearTimeout(photoTimerRef.current);
    }
    const photos = PET_PHOTOS[propsRef.current.petCode];
    photoIdxRef.current = (photoIdxRef.current + 1) % photos.length;
    const src = photos[photoIdxRef.current];
    const left = Math.max(12, Math.min(window.innerWidth - 236, physRef.current.x - 40));
    const cardId = Date.now();

    setPhotoCard({ id: cardId, src, caption, isAlert, left, fading: false });

    photoTimerRef.current = window.setTimeout(() => {
      setPhotoCard((prev) => (prev && prev.id === cardId ? { ...prev, fading: true } : prev));
      window.setTimeout(() => {
        setPhotoCard((prev) => (prev && prev.id === cardId ? null : prev));
      }, 300);
    }, isAlert ? 9000 : 6000);
  }, []);

  const hop = useCallback((vyPower = 420) => {
    if (physRef.current.mode === 'dragged') return;
    physRef.current.vy = vyPower;
    physRef.current.mode = 'hop';
    setModeClass('hop');
  }, []);

  const summon = useCallback(() => {
    hop(480);
    const msg = formatSentence('{suara} {petName} is right here on screen, keeping watch for {user}!');
    triggerSpeech(msg, 5.0);
    openPhotoCard(msg, false);
    playTone('cool');
  }, [formatSentence, hop, openPhotoCard, playTone, triggerSpeech]);

  const triggerAlert = useCallback(
    (msg?: string) => {
      hop(520);
      const text = msg || formatSentence('{suara} Time is up {user}! Pause {app} right now.');
      triggerSpeech(text, 7.0);
      openPhotoCard(text, true);
      playTone('marah');
    },
    [formatSentence, hop, openPhotoCard, playTone, triggerSpeech]
  );

  const triggerEncouragement = useCallback(
    (msg?: string) => {
      hop(430);
      const text = msg || formatSentence('{suara} Great job {user}! Keep your calm streak going!');
      triggerSpeech(text, 5.0);
      playTone('senang');
    },
    [formatSentence, hop, playTone, triggerSpeech]
  );

  useImperativeHandle(
    ref,
    () => ({
      summon,
      triggerAlert,
      triggerEncouragement,
    }),
    [summon, triggerAlert, triggerEncouragement]
  );

  useEffect(() => {
    const SPRITE_W = 86;
    const maxX = Math.max(20, window.innerWidth - SPRITE_W - 20);
    physRef.current.x = Math.min(maxX, Math.max(24, Math.round(window.innerWidth * 0.16)));

    triggerSpeech(formatSentence('{suara} {petName} is patrolling your screen.'), 4.0);

    let lastTick = performance.now();
    let rafId = 0;

    const applyTransform = () => {
      const s = physRef.current;
      if (entityRef.current) {
        entityRef.current.style.transform = `translate3d(${Math.round(s.x)}px, ${Math.round(-s.y)}px, 0)`;
      }
      if (spriteRef.current) {
        spriteRef.current.style.transform = `scaleX(${s.facing < 0 ? -1 : 1})`;
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTick) / 1000));
      lastTick = now;

      const s = physRef.current;
      const boundMaxX = Math.max(20, window.innerWidth - SPRITE_W - 20);

      if (s.speechTimer > 0) {
        s.speechTimer -= dt;
        if (s.speechTimer <= 0) {
          s.speechTimer = 0;
          setShowSpeech(false);
        }
      }

      if (s.mode !== 'dragged' && propsRef.current.visible) {
        s.patrolSpeechTimer -= dt;
        if (s.patrolSpeechTimer <= 0) {
          s.patrolSpeechTimer = 18 + Math.random() * 14;
          const list = PATROL_MESSAGES[propsRef.current.strictness] || PATROL_MESSAGES.seimbang;
          triggerSpeech(formatSentence(pickRandom(list)), 4.5);
        }
      }

      if (s.mode === 'wander') {
        s.x += s.vx * dt;
        s.facing = s.vx >= 0 ? 1 : -1;

        if (s.x <= 16) {
          s.x = 16;
          s.vx = Math.abs(s.vx);
          s.facing = 1;
        } else if (s.x >= boundMaxX) {
          s.x = boundMaxX;
          s.vx = -Math.abs(s.vx);
          s.facing = -1;
        }

        s.modeTimer -= dt;
        if (s.modeTimer <= 0) {
          const roll = Math.random();
          if (roll < 0.35) {
            s.mode = 'sit';
            setModeClass('sit');
            s.modeTimer = 2.5 + Math.random() * 3.0;
          } else if (roll < 0.55) {
            s.vy = 360;
            s.mode = 'hop';
            setModeClass('hop');
          } else {
            s.vx = (Math.random() < 0.5 ? -1 : 1) * (46 + Math.random() * 34);
            s.modeTimer = 3.0 + Math.random() * 4.5;
          }
        }
      } else if (s.mode === 'sit') {
        s.modeTimer -= dt;
        if (s.modeTimer <= 0) {
          s.mode = 'wander';
          setModeClass('wander');
          s.vx = (Math.random() < 0.5 ? -1 : 1) * (48 + Math.random() * 30);
          s.modeTimer = 3.5 + Math.random() * 4.0;
        }
      } else if (s.mode === 'hop' || s.mode === 'falling') {
        s.x += s.vx * 0.65 * dt;
        if (s.x <= 16) {
          s.x = 16;
          s.vx = Math.abs(s.vx) * 0.6;
        } else if (s.x >= boundMaxX) {
          s.x = boundMaxX;
          s.vx = -Math.abs(s.vx) * 0.6;
        }

        s.vy -= 1450 * dt;
        s.y += s.vy * dt;

        if (s.y <= 0) {
          s.y = 0;
          if (Math.abs(s.vy) > 220 && s.mode === 'falling') {
            s.vy = Math.abs(s.vy) * 0.32;
            s.vx *= 0.55;
          } else {
            s.vy = 0;
            s.mode = 'wander';
            setModeClass('wander');
            s.vx = (s.facing || 1) * (50 + Math.random() * 24);
            s.modeTimer = 3.0 + Math.random() * 3.5;
          }
        }
      }

      applyTransform();
      rafId = window.requestAnimationFrame(tick);
    };

    applyTransform();
    rafId = window.requestAnimationFrame(tick);

    const onResize = () => {
      const boundMaxX = Math.max(20, window.innerWidth - SPRITE_W - 20);
      if (physRef.current.x > boundMaxX) physRef.current.x = boundMaxX;
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      if (photoTimerRef.current !== null) window.clearTimeout(photoTimerRef.current);
    };
  }, [formatSentence, triggerSpeech]);

  useEffect(() => {
    const SPRITE_W = 86;

    const onPointerMove = (e: globalThis.PointerEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      const dx = e.clientX - d.startClientX;
      const dy = e.clientY - d.startClientY;

      if (!d.moved && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
        d.moved = true;
        triggerSpeech(formatSentence('{suara} Wheee~ where are we heading?'), 2.5);
      }
      if (!d.moved) return;

      const boundMaxX = Math.max(20, window.innerWidth - SPRITE_W - 20);
      const boundMaxY = Math.max(60, window.innerHeight - 130);
      physRef.current.x = Math.max(12, Math.min(boundMaxX, d.startPetX + dx));
      physRef.current.y = Math.max(0, Math.min(boundMaxY, d.startPetY - dy));

      const now = performance.now();
      const dtMs = Math.max(8, now - d.lastTime);
      d.throwVx = ((e.clientX - d.lastClientX) / dtMs) * 1000;
      d.throwVy = -((e.clientY - d.lastClientY) / dtMs) * 1000;
      d.lastClientX = e.clientX;
      d.lastClientY = e.clientY;
      d.lastTime = now;

      if (Math.abs(d.throwVx) > 25) {
        physRef.current.facing = d.throwVx >= 0 ? 1 : -1;
      }
    };

    const onPointerUp = () => {
      const d = dragRef.current;
      if (!d.active) return;
      d.active = false;

      if (d.moved) {
        physRef.current.vx = Math.max(-520, Math.min(520, d.throwVx * 0.65));
        physRef.current.vy = Math.max(-200, Math.min(560, d.throwVy * 0.55));
        physRef.current.mode = 'falling';
        setModeClass('falling');
        playTone('cool');
      } else {
        physRef.current.mode = 'wander';
        setModeClass('wander');
        hop(400);
        const list = PATROL_MESSAGES[propsRef.current.strictness] || PATROL_MESSAGES.seimbang;
        triggerSpeech(formatSentence(pickRandom(list)), 4.5);
        playTone('senang');
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [formatSentence, hop, playTone, triggerSpeech]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPetX: physRef.current.x,
      startPetY: physRef.current.y,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      lastTime: performance.now(),
      throwVx: 0,
      throwVy: 0,
    };
    physRef.current.mode = 'dragged';
    setModeClass('dragged');
    try {
      entityRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      summon();
    }
  };

  if (!visible) return null;

  return (
    <div className="web-pet-root" id="webPetRoot">
      <div
        ref={entityRef}
        role="button"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
        title={`Click to greet ${petName}, or drag and toss!`}
        className={`web-pet-entity state-${modeClass} ${showSpeech ? 'show-speech' : ''}`}
      >
        <div className="web-pet-speech">{speechText}</div>
        <div ref={spriteRef} className="web-pet-sprite">
          <img
            src={companion.dashboardPortrait}
            alt={companion.nama}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={(e) => {
              const target = e.currentTarget;
              target.onerror = null;
              target.src = companion.fallbackImg;
            }}
          />
        </div>
        <span className="web-pet-nametag">{petName}</span>
      </div>

      {photoCard && (
        <div
          key={photoCard.id}
          className={`web-pet-photo-card web-pet-photo-enter ${photoCard.isAlert ? 'is-alert' : ''} ${
            photoCard.fading ? 'fade-out' : ''
          }`}
          style={{ left: `${photoCard.left}px`, bottom: '122px' }}
        >
          <button
            type="button"
            onClick={() => setPhotoCard(null)}
            className="web-pet-photo-close"
            aria-label="Close card"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <img src={photoCard.src} alt={petName} draggable={false} referrerPolicy="no-referrer" />
          <p className="web-pet-photo-caption">{photoCard.caption}</p>
        </div>
      )}
    </div>
  );
});
