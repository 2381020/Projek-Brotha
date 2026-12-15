import sanctuaryBackdrop from '../assets/images/cozy_forest_sanctuary_1797306409565.jpg';
import monkey3d from '../assets/images/pet_3d_monkey_1797306412255.jpg';
import cat3d from '../assets/images/pet_3d_cat_1797306413290.jpg';
import dog3d from '../assets/images/pet_3d_dog_1797306413255.jpg';
import duck3d from '../assets/images/pet_3d_duck_1797306412876.jpg';
import monkey2d from '../assets/images/pet_monkey_companion_1797303191018.jpg';
import cat2d from '../assets/images/pet_cat_companion_1797303191747.jpg';
import dog2d from '../assets/images/pet_dog_companion_1797303191408.jpg';
import duck2d from '../assets/images/pet_duck_companion_1797303192495.jpg';
import type { CompanionConfig, PetCode, PetExpression, StrictnessMode } from '../types/pet';

export const SANCTUARY_BACKDROP = sanctuaryBackdrop;

export const EXPRESSION_IMAGES: Record<PetExpression, string> = {
  info1: '/img/monyet-info.png',
  info2: '/img/monyet-info.png',
  senang: '/img/monyet-senang.png',
  marah: '/img/monyet-marah.png',
  cool: '/img/monyet-cool.png',
};

export const RUN_FRAMES = [
  '/img/monyet-lari1.png',
  '/img/monyet-lari2.png',
  '/img/monyet-lari3.png',
  '/img/monyet-lari4.png',
];

export const EXPRESSION_SOUNDS: Record<PetExpression, string> = {
  info1: '/audio/monyet-info1.mpeg',
  info2: '/audio/monyet-info2.mpeg',
  senang: '/audio/monyet-senang.mpeg',
  marah: '/audio/monyet-marah.mpeg',
  cool: '/audio/monyet-cool.mpeg',
};

export const COMPANION_DATA: Record<PetCode, CompanionConfig> = {
  monyet: {
    code: 'monyet',
    nama: 'Monkey',
    tagline: 'Alert · Playful encourager',
    bio: 'Alert and expressive companion keeping mindless scrolling in check.',
    portrait3d: monkey3d,
    dashboardPortrait: monkey2d,
    fallbackImg: '/img/Monyet1.png',
    galleryPhotos: ['/img/Monyet1.png', '/img/Monyet2.png', '/img/Monyet4.png', '/img/Monyet5.png'],
    ekspresi: 'senang',
    teguran: 'Focus block complete, {user}! {panggilan} reminds you to pause {app} and rest your eyes.',
    reaksi: {
      santai: 'Hey {user}, you have reached your screen limit. Put the phone down for a moment and breathe.',
      seimbang: 'Time is up, {user}! {panggilan} reminds you to pause {app} and return to your task.',
      galak: 'STOP {user}! Close {app} right now before your focus block slips away!',
    },
  },
  kucing: {
    code: 'kucing',
    nama: 'Cat',
    tagline: 'Calm · Gentle mindfulness',
    bio: 'Calm companion encouraging steady breaks and screen balance.',
    portrait3d: cat3d,
    dashboardPortrait: cat2d,
    fallbackImg: '/img/Cat1.png',
    galleryPhotos: ['/img/Cat1.png', '/img/Cat2.png', '/img/Cat4.png', '/img/Cat5.png'],
    ekspresi: 'info1',
    teguran: 'Meow~ Time is up, {user}. {panggilan} invites you to step away from {app}.',
    reaksi: {
      santai: 'Meow~ Your eyes deserve a break, {user}. Step away from {app} for a few minutes.',
      seimbang: 'Meow! Daily limit reached, {user}. {panggilan} suggests resting from {app}.',
      galak: 'Meow! Enough {app} for now, {user}. Lock the screen and recharge.',
    },
  },
  anjing: {
    code: 'anjing',
    nama: 'Dog',
    tagline: 'Loyal · Steady accountability',
    bio: 'Loyal and upbeat partner cheering on every focused block.',
    portrait3d: dog3d,
    dashboardPortrait: dog2d,
    fallbackImg: '/img/Anjing1.png',
    galleryPhotos: ['/img/Anjing1.png', '/img/Anjing2.png', '/img/Anjing4.png', '/img/Anjing5.png'],
    ekspresi: 'cool',
    teguran: 'Woof! Great work, {user}! {panggilan} suggests stretching away from {app}.',
    reaksi: {
      santai: 'Woof~ Good session, {user}! Stand up and stretch away from the screen.',
      seimbang: 'Woof! Limit reached, {user}. {panggilan} is ready to walk you away from {app}.',
      galak: 'WOOF! Time is up, {user}! Close {app} now and take a real break!',
    },
  },
  bebek: {
    code: 'bebek',
    nama: 'Duck',
    tagline: 'Serene · Unhurried pacing',
    bio: 'Steady and relaxed companion for calm productivity.',
    portrait3d: duck3d,
    dashboardPortrait: duck2d,
    fallbackImg: '/img/Bebek1.png',
    galleryPhotos: ['/img/Bebek1.png', '/img/Bebek2.png', '/img/Bebek4.png', '/img/Bebek5.png'],
    ekspresi: 'senang',
    teguran: 'Quack! Session complete, {user}. {panggilan} reminds you to rest before resuming {app}.',
    reaksi: {
      santai: 'Quack~ Nice pace today, {user}. Let us pause {app} and take a quiet moment.',
      seimbang: 'Quack! Time is up, {user}. {panggilan} gently nudges you back to focus.',
      galak: 'QUACK! Stop scrolling {app}, {user}! Your focus limit is over.',
    },
  },
};

export const COMPANION_LIST: CompanionConfig[] = [
  COMPANION_DATA.monyet,
  COMPANION_DATA.kucing,
  COMPANION_DATA.anjing,
  COMPANION_DATA.bebek,
];

export const FOCUS_CHALLENGES = [
  'Take 3 sips of water and inhale deeply for 10 seconds.',
  'Look at an object 20 feet away for 20 seconds to relax your eyes.',
  'Stand up and roll both shoulders back for 15 seconds.',
];

export const DISTRACTION_OPTIONS = [
  { value: 'Video Pendek (TikTok / Reels / Shorts)', label: 'Short-Form Video (TikTok / Reels / Shorts)' },
  { value: 'Media Sosial (Instagram / X / Threads)', label: 'Social Media (Instagram / X / Threads)' },
  { value: 'Streaming & YouTube', label: 'Streaming & YouTube' },
  { value: 'Berita & Forum Malam Hari', label: 'Late-Night News & Forums' },
];

export const STRICTNESS_OPTIONS: { value: StrictnessMode; label: string; shortLabel: string }[] = [
  { value: 'santai', label: 'Gentle & Calm', shortLabel: 'Gentle' },
  { value: 'seimbang', label: 'Balanced & Friendly', shortLabel: 'Balanced' },
  { value: 'galak', label: 'Strict & Direct', shortLabel: 'Strict' },
];

export function formatLimitLabel(val: string): string {
  if (val === '1 Jam') return '1 hour';
  if (val === '2 Jam') return '2 hours';
  if (val === '3 Jam') return '3 hours';
  if (val === '30 Menit') return '30 min';
  return String(val).replace('Menit', 'min').replace('Jam', 'hr');
}

export function formatStrictnessShort(val: StrictnessMode): string {
  if (val === 'santai') return 'Gentle';
  if (val === 'galak') return 'Strict';
  return 'Balanced';
}

export function formatStrictnessFull(val: StrictnessMode): string {
  if (val === 'santai') return 'Gentle & Calm';
  if (val === 'galak') return 'Strict & Direct';
  return 'Balanced & Friendly';
}
