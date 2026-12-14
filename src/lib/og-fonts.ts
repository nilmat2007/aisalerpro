import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface OgFontEntry {
  name: string;
  data: Buffer;
  style: 'normal';
  weight: 400 | 700;
}

let fontsPromise: Promise<OgFontEntry[]> | null = null;
let logoDataUriPromise: Promise<string> | null = null;

export function getOgPromptFonts(): Promise<OgFontEntry[]> {
  if (!fontsPromise) {
    fontsPromise = Promise.all([
      readFile(join(process.cwd(), 'assets/fonts/Prompt-Regular.ttf')),
      readFile(join(process.cwd(), 'assets/fonts/Prompt-Bold.ttf')),
    ]).then(([regular, bold]) => [
      {
        name: 'Prompt',
        data: regular,
        style: 'normal' as const,
        weight: 400 as const,
      },
      {
        name: 'Prompt',
        data: bold,
        style: 'normal' as const,
        weight: 700 as const,
      },
    ]);
  }
  return fontsPromise;
}

export function getOgBrandLogoDataUri(): Promise<string> {
  if (!logoDataUriPromise) {
    logoDataUriPromise = readFile(
      join(process.cwd(), 'public/images/logo-puppap-ai.png'),
      'base64'
    ).then((b64) => `data:image/png;base64,${b64}`);
  }
  return logoDataUriPromise;
}
