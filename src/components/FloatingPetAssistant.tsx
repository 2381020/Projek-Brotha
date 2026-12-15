import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { Minus, Send, Volume2, VolumeX } from 'lucide-react';
import { EXPRESSION_IMAGES, EXPRESSION_SOUNDS, RUN_FRAMES } from '../constants/companions';
import { AppData } from '../services/appData';
import type { PetCode, PetExpression } from '../types/pet';

export interface FloatingPetAssistantHandle {
  setExpression: (
    mode: PetExpression,
    text: string,
    options?: { forceSound?: boolean; customTitle?: string; openBubble?: boolean }
  ) => void;
}

interface FloatingPetAssistantProps {
  username: string;
  pet?: PetCode;
  petName?: string;
  initialMode?: PetExpression;
  initialMessage?: string;
  enableDragRunBack?: boolean;
}

const SENDER_LABELS: Record<PetExpression, string> = {
  info1: 'Companion Helper',
  info2: 'Password Tip',
  senang: 'Companion Cheer',
  marah: 'Companion Alert',
  cool: 'Companion Ready',
};

const CYCLE_MODES: PetExpression[] = ['info1', 'senang', 'info2', 'marah', 'cool'];

const CYCLE_MESSAGES: Record<PetExpression, string> = {
  info1: 'Enter your name, email, and password to continue.',
  senang: 'Great habits start with one focused session.',
  info2: 'Tip: keep your password at least 6 characters.',
  marah: 'Stay mindful of mindless scrolling!',
  cool: 'Ready when you are.',
};

export const FloatingPetAssistant = forwardRef<FloatingPetAssistantHandle, FloatingPetAssistantProps>(
  function FloatingPetAssistant(
    {
      username,
      pet = 'monyet',
      petName = 'Brotha',
      initialMode = 'info1',
      initialMessage = 'Fill in your display name, email, and password to get started.',
      enableDragRunBack = true,
    },
    ref
  ) {
    const [minimized, setMinimized] = useState(true);
    const [muted, setMuted] = useState(true);
    const [mode, setMode] = useState<PetExpression>(initialMode);
    const [sender, setSender] = useState(SENDER_LABELS[initialMode] || 'Companion Helper');
    const [message, setMessage] = useState(initialMessage);
    const [chatInput, setChatInput] = useState('');
    const [isDragging, setIsDragging] = useState(false);
    const [isReturning, setIsReturning] = useState(false);
    const [runFrameIdx, setRunFrameIdx] = useState<number | null>(null);
    const [runLeft, setRunLeft] = useState(false);
    const [popKey, setPopKey] = useState(0);
    const [dragPos, setDragPos] = useState<{ left: number; top: number; transition?: string } | null>(null);

    const rootRef = useRef<HTMLDivElement>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const lastModeRef = useRef<PetExpression>(initialMode);
    const mutedRef = useRef(muted);
    const clickIdxRef = useRef(0);
    const blockClickRef = useRef(false);
    const runTimerRef = useRef<number | null>(null);
    const returnTimerRef = useRef<number | null>(null);

    const dragStateRef = useRef({
      active: false,
      moved: false,
      startClientX: 0,
      startClientY: 0,
      offsetX: 0,
      offsetY: 0,
      rectLeft: 0,
      rectTop: 0,
    });

    mutedRef.current = muted;

    useEffect(() => {
      RUN_FRAMES.forEach((src) => {
        const img = new Image();
        img.src = src;
      });
    }, []);

    const stopSound = useCallback(() => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
    }, []);

    const playSound = useCallback(
      (targetMode: PetExpression) => {
        if (mutedRef.current) return;
        stopSound();
        const audio = new Audio(EXPRESSION_SOUNDS[targetMode] || EXPRESSION_SOUNDS.info1);
        audio.volume = 0.6;
        audio.onerror = () => {
          if (!audio.src.endsWith(EXPRESSION_SOUNDS.info1)) {
            audio.src = EXPRESSION_SOUNDS.info1;
            audio.play().catch(() => {});
          }
        };
        audioRef.current = audio;
        audio.play().catch(() => {});
      },
      [stopSound]
    );

    const stopRunAnimation = useCallback(() => {
      if (runTimerRef.current !== null) {
        window.clearInterval(runTimerRef.current);
        runTimerRef.current = null;
      }
      if (returnTimerRef.current !== null) {
        window.clearTimeout(returnTimerRef.current);
        returnTimerRef.current = null;
      }
      setIsReturning(false);
      setRunFrameIdx(null);
      setRunLeft(false);
    }, []);

    useEffect(() => {
      return () => {
        stopSound();
        stopRunAnimation();
      };
    }, [stopSound, stopRunAnimation]);

    const applyExpression = useCallback(
      (
        nextMode: PetExpression,
        text: string,
        options?: { forceSound?: boolean; customTitle?: string; openBubble?: boolean }
      ) => {
        stopRunAnimation();
        setMode(nextMode);
        setSender(options?.customTitle || SENDER_LABELS[nextMode] || 'Companion Helper');
        setMessage(text);
        setPopKey((k) => k + 1);
        if (options?.openBubble) setMinimized(false);
        if (nextMode !== lastModeRef.current || options?.forceSound) {
          playSound(nextMode);
          lastModeRef.current = nextMode;
        }
      },
      [playSound, stopRunAnimation]
    );

    useImperativeHandle(
      ref,
      () => ({
        setExpression: applyExpression,
      }),
      [applyExpression]
    );

    const startDrag = useCallback(
      (clientX: number, clientY: number) => {
        if (!enableDragRunBack || !rootRef.current) return;
        stopRunAnimation();
        const rect = rootRef.current.getBoundingClientRect();
        dragStateRef.current = {
          active: true,
          moved: false,
          startClientX: clientX,
          startClientY: clientY,
          rectLeft: rect.left,
          rectTop: rect.top,
          offsetX: clientX - rect.left,
          offsetY: clientY - rect.top,
        };
      },
      [enableDragRunBack, stopRunAnimation]
    );

    const moveDrag = useCallback(
      (clientX: number, clientY: number) => {
        const d = dragStateRef.current;
        if (!d.active || !rootRef.current) return;

        if (!d.moved && (Math.abs(clientX - d.startClientX) > 5 || Math.abs(clientY - d.startClientY) > 5)) {
          d.moved = true;
          setIsDragging(true);
          setDragPos({ left: d.rectLeft, top: d.rectTop });
          applyExpression('marah', 'Hey! Put me back when you are ready!', { forceSound: true });
        }
        if (!d.moved) return;

        const maxX = Math.max(8, window.innerWidth - rootRef.current.offsetWidth - 8);
        const maxY = Math.max(8, window.innerHeight - rootRef.current.offsetHeight - 8);
        setDragPos({
          left: Math.max(8, Math.min(clientX - d.offsetX, maxX)),
          top: Math.max(8, Math.min(clientY - d.offsetY, maxY)),
        });
      },
      [applyExpression]
    );

    const endDrag = useCallback(() => {
      const d = dragStateRef.current;
      if (!d.active) return;
      d.active = false;
      setIsDragging(false);

      if (!d.moved || !rootRef.current) return;

      blockClickRef.current = true;
      window.setTimeout(() => {
        blockClickRef.current = false;
      }, 80);
      stopSound();

      const el = rootRef.current;
      const curX = parseFloat(el.style.left) || d.rectLeft;
      const curY = parseFloat(el.style.top) || d.rectTop;
      const originX = window.innerWidth - el.offsetWidth - 24;
      const originY = window.innerHeight - el.offsetHeight - 20;

      const dist = Math.hypot(originX - curX, originY - curY);
      const durationMs = Math.max(1200, Math.min(2200, Math.round(dist * 2.5)));
      setRunLeft(originX < curX - 10);
      setIsReturning(true);
      setRunFrameIdx(0);

      let frame = 0;
      runTimerRef.current = window.setInterval(() => {
        frame = (frame + 1) % RUN_FRAMES.length;
        setRunFrameIdx(frame);
      }, 105);

      const transitionStr = `left ${durationMs}ms cubic-bezier(0.25, 0.46, 0.45, 0.94), top ${durationMs}ms cubic-bezier(0.25, 0.46, 0.45, 0.94)`;
      setDragPos({ left: curX, top: curY, transition: transitionStr });
      window.requestAnimationFrame(() => {
        setDragPos({ left: originX, top: originY, transition: transitionStr });
      });

      returnTimerRef.current = window.setTimeout(() => {
        stopRunAnimation();
        setDragPos(null);
        setMode('cool');
        setSender(SENDER_LABELS.cool);
        setMessage('Back in position and ready to help.');
        lastModeRef.current = 'cool';
      }, durationMs);
    }, [stopRunAnimation, stopSound]);

    useEffect(() => {
      if (!enableDragRunBack) return;
      const onMouseMove = (e: globalThis.MouseEvent) => moveDrag(e.clientX, e.clientY);
      const onMouseUp = () => endDrag();
      const onTouchMove = (e: globalThis.TouchEvent) => {
        if (!dragStateRef.current.active) return;
        const t = e.touches[0];
        if (t) moveDrag(t.clientX, t.clientY);
      };
      const onTouchEnd = () => endDrag();

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
      document.addEventListener('touchmove', onTouchMove, { passive: true });
      document.addEventListener('touchend', onTouchEnd);

      return () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        document.removeEventListener('touchmove', onTouchMove);
        document.removeEventListener('touchend', onTouchEnd);
      };
    }, [enableDragRunBack, moveDrag, endDrag]);

    const handleRootMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button, form, input')) return;
      startDrag(e.clientX, e.clientY);
    };

    const handleRootTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button, form, input')) return;
      const t = e.touches[0];
      if (t) startDrag(t.clientX, t.clientY);
    };

    const handleToggleMute = (e: ReactMouseEvent) => {
      e.stopPropagation();
      const next = !muted;
      setMuted(next);
      mutedRef.current = next;
      if (next) {
        stopSound();
      } else {
        const audio = new Audio(EXPRESSION_SOUNDS[lastModeRef.current] || EXPRESSION_SOUNDS.info1);
        audio.volume = 0.6;
        audioRef.current = audio;
        audio.play().catch(() => {});
      }
    };

    const handleAvatarClick = () => {
      if (blockClickRef.current) return;
      if (minimized) {
        setMinimized(false);
        return;
      }
      if (enableDragRunBack) {
        clickIdxRef.current = (clickIdxRef.current + 1) % CYCLE_MODES.length;
        const nextMode = CYCLE_MODES[clickIdxRef.current];
        applyExpression(nextMode, CYCLE_MESSAGES[nextMode]);
      } else {
        setMinimized(true);
      }
    };

    const handleChatSubmit = async (e: FormEvent) => {
      e.preventDefault();
      const trimmed = chatInput.trim();
      if (!trimmed) return;
      setChatInput('');
      const displayUser = username.trim() || 'Friend';
      applyExpression('info1', 'Thinking...', { customTitle: 'Companion Helper', openBubble: true });

      try {
        const data = await AppData.chat({
          pesan: trimmed,
          username: displayUser,
          pet,
          petName,
        });
        applyExpression(data.ekspresi || 'cool', data.balasan, {
          forceSound: true,
          customTitle: pet === 'monyet' ? 'Companion Helper' : petName,
          openBubble: true,
        });
      } catch {
        applyExpression('cool', `Hi ${displayUser}, let's build steady focus habits today.`, {
          forceSound: true,
          customTitle: 'Companion Helper',
          openBubble: true,
        });
      }
    };

    const avatarSrc =
      runFrameIdx !== null ? RUN_FRAMES[runFrameIdx] : EXPRESSION_IMAGES[mode] || EXPRESSION_IMAGES.info1;

    const animClass =
      runFrameIdx !== null
        ? `anim-lari ${runLeft ? 'lari-kiri' : ''}`
        : mode === 'marah'
          ? 'anim-marah'
          : mode === 'cool' || mode === 'senang'
            ? 'anim-cool'
            : '';

    return (
      <div
        ref={rootRef}
        onMouseDown={handleRootMouseDown}
        onTouchStart={handleRootTouchStart}
        style={
          dragPos
            ? {
                left: `${dragPos.left}px`,
                top: `${dragPos.top}px`,
                right: 'auto',
                bottom: 'auto',
                transition: dragPos.transition,
              }
            : undefined
        }
        className={`pet-assistant fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2 select-none touch-none sm:right-6 sm:bottom-5 ${
          enableDragRunBack ? 'cursor-grab' : ''
        } ${isDragging ? 'dragging' : ''} ${isReturning ? 'returning' : ''}`}
        title={enableDragRunBack ? 'Drag or click to chat with your assistant' : 'Click to toggle companion chat'}
      >
        <div
          key={`${popKey}-${minimized ? 'min' : 'open'}`}
          className={`pet-bubble relative w-[280px] max-w-[calc(100vw-32px)] rounded-2xl border border-[var(--hairline)] bg-[var(--surface-solid)]/90 p-3.5 text-xs leading-relaxed text-[var(--text-primary)] shadow-[0_20px_60px_-20px_rgba(0,0,0,0.85)] backdrop-blur-2xl transition-colors mode-${mode} ${
            minimized ? 'minimized' : 'floating-bubble-enter pop'
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="block text-[11px] font-semibold text-[var(--accent-text)]">{sender}</span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={handleToggleMute}
                className={`pet-mute-btn inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)] ${
                  muted ? 'muted' : ''
                }`}
                title="Toggle Sound"
                aria-label="Toggle sound"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMinimized(true);
                }}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]"
                title="Minimize"
                aria-label="Minimize chat"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <p className="text-[var(--text-primary)]">{message}</p>

          <form
            onSubmit={handleChatSubmit}
            className="pet-chat-form mt-2.5 flex cursor-default items-center gap-1.5 border-t border-[var(--hairline)] pt-2.5"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--hairline)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
              placeholder="Ask companion..."
              autoComplete="off"
            />
            <button
              type="submit"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-gradient-to-br from-[var(--accent)] to-[var(--accent-strong)] text-[var(--on-accent)] transition-transform hover:-translate-y-0.5"
              title="Send message"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>

        <button
          type="button"
          onClick={handleAvatarClick}
          className={`pet-avatar relative flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-2 border-[var(--accent)]/60 bg-[var(--surface-2)] p-1 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.7)] backdrop-blur-xl transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 sm:h-14 sm:w-14 ${animClass}`}
          title="Click to open helper or drag"
        >
          {minimized && <span className="sr-only">Chat</span>}
          <img
            src={avatarSrc}
            width={48}
            height={48}
            draggable={false}
            referrerPolicy="no-referrer"
            alt="Companion Avatar"
            className="h-full w-full rounded-full object-contain"
          />
        </button>
      </div>
    );
  }
);
