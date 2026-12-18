export const SOUND_CREDIT =
  'The cartoon sound effects and music bundled with Light Table were composed for this studio and dedicated to the public domain under CC0 1.0. No attribution is required. You can use them freely in your cartoons, and you can record or import your own public-domain MP3 and WAV tracks.';

export type BuiltinSound = {
  id: string;
  name: string;
  kind: 'sfx' | 'music';
  file: string;
};

export const BUILTIN_SOUNDS: BuiltinSound[] = [
  { id: 'boing', name: 'Boing', kind: 'sfx', file: '/sounds/boing.wav' },
  { id: 'pop', name: 'Pop', kind: 'sfx', file: '/sounds/pop.wav' },
  { id: 'whoosh', name: 'Whoosh', kind: 'sfx', file: '/sounds/whoosh.wav' },
  { id: 'bonk', name: 'Bonk', kind: 'sfx', file: '/sounds/bonk.wav' },
  { id: 'splash', name: 'Splash', kind: 'sfx', file: '/sounds/splash.wav' },
  { id: 'slide', name: 'Slide Whistle', kind: 'sfx', file: '/sounds/slide-whistle.wav' },
  { id: 'ding', name: 'Ding', kind: 'sfx', file: '/sounds/ding.wav' },
  { id: 'tada', name: 'Ta-da', kind: 'sfx', file: '/sounds/tada.wav' },
  { id: 'squeak', name: 'Squeak', kind: 'sfx', file: '/sounds/squeak.wav' },
  { id: 'bubble', name: 'Bubble', kind: 'sfx', file: '/sounds/bubble.wav' },
  { id: 'sunny', name: 'Sunny March', kind: 'music', file: '/sounds/sunny-march.wav' },
  { id: 'tiptoe', name: 'Tip-Toe', kind: 'music', file: '/sounds/tip-toe.wav' },
];

export function builtinById(id: string): BuiltinSound | undefined {
  return BUILTIN_SOUNDS.find((sound) => sound.id === id);
}
