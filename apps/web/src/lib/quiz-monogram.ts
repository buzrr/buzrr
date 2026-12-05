function quizHue(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return 245 + (Math.abs(h) % 50);
}

/** A quiz's monogram tile background, stable per id. Server- and client-safe. */
export function quizMonogramStyle(id: string) {
  const hue = quizHue(id);
  return {
    background: `linear-gradient(140deg, oklch(0.68 0.17 ${hue}), oklch(0.52 0.2 ${hue}))`,
  };
}
