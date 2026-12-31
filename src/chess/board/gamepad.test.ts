import { createGamepadReader } from './gamepad';

const pad = (buttons: number[] = [], axes = [0, 0]) => ({
  buttons: Array.from({ length: 16 }, (_, index) => ({
    pressed: buttons.includes(index),
  })),
  axes,
});

test('a held confirm cannot submit again, including after promotion or focus changes', () => {
  const reader = createGamepadReader();
  expect(reader.read(pad([0]), 0)).toBeUndefined();
  reader.read(pad(), 1);
  expect(reader.read(pad([0]), 2)).toBe('activate');
  expect(reader.read(pad([0]), 2000)).toBeUndefined();
  reader.reset();
  expect(reader.read(pad([0]), 3000)).toBeUndefined();
  reader.read(pad(), 3001);
  expect(reader.read(pad([0]), 3002)).toBe('activate');
});

test('D-pad repeat has an initial delay and never catches up in a burst', () => {
  const reader = createGamepadReader();
  reader.read(pad(), 0);
  expect(reader.read(pad([12]), 10)).toBe('ArrowUp');
  expect(reader.read(pad([12]), 329)).toBeUndefined();
  expect(reader.read(pad([12]), 330)).toBe('ArrowUp');
  expect(reader.read(pad([12]), 449)).toBeUndefined();
  expect(reader.read(pad([12]), 2000)).toBe('ArrowUp');
  expect(reader.read(pad([12]), 2001)).toBeUndefined();
});

test('stick drift stays still and a diagonal moves along its dominant axis', () => {
  const reader = createGamepadReader();
  reader.read(pad(), 0);
  expect(reader.read(pad([], [0.2, -0.3]), 10)).toBeUndefined();
  expect(reader.read(pad([], [0.8, -0.6]), 20)).toBe('ArrowRight');
  expect(reader.read(pad([], [-0.6, 0.9]), 30)).toBe('ArrowDown');
});

test('cancel wins over confirm and releasing cancel cannot activate a held confirm', () => {
  const reader = createGamepadReader();
  reader.read(pad(), 0);
  expect(reader.read(pad([0, 1]), 10)).toBe('cancel');
  expect(reader.read(pad([0]), 20)).toBeUndefined();
  expect(reader.read(pad([0]), 2000)).toBeUndefined();
  reader.read(pad(), 2001);
  expect(reader.read(pad([0]), 2002)).toBe('activate');
});
