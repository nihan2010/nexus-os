import type { Transition } from 'framer-motion';

export const LIQUID_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.8,
};

export const LIQUID_SOFT_SPRING: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 26,
  mass: 0.9,
};

export const LIQUID_TAP = {
  scale: 0.975,
  transition: { duration: 0.12 },
};
