// Two dark themes as Pomade sends them, with the colours the specs look at: whatever they leave out, the kit's dark set has.

import type { ThemeInfo } from "pomade-kit/protocol";

export const NEON: ThemeInfo = {
  id: "neon-club",
  name: "Neon club",
  base: "dark",
  tokens: { "--bg": "#120b1f", "--panel": "#0c0717", "--panel-raised": "#1a1029", "--text": "#f1e9ff", "--accent": "#ff4fb0", "--accent-contrast": "#240b19", "--border": "#2f283c" },
};

export const ESPRESSO: ThemeInfo = {
  id: "espresso",
  name: "Espresso",
  base: "dark",
  tokens: { "--bg": "#1f1814", "--panel": "#17110e", "--panel-raised": "#271f1a", "--text": "#efe4d6", "--accent": "#dd8a5c", "--accent-contrast": "#1f130d" },
};
