import { showAlert } from '../components/Dialog';
import { packFileName, type Pack } from './pack';

/** Web: share the file via the system share sheet when supported (iOS/Android), otherwise download it. */
export async function sharePack(pack: Pack, title: string): Promise<void> {
  const name = packFileName(pack, title);
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // user closed the share sheet
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Web: open the browser file picker. Resolves null if the user cancels. */
export function pickTextFile(): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.csv,application/json,text/csv,text/plain';
    input.style.display = 'none';
    input.onchange = async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return resolve(null);
      resolve({ name: f.name, text: await f.text() });
    };
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    document.body.appendChild(input);
    input.click();
  });
}

export function askIncludeWeights(run: (includeWeights: boolean) => void) {
  showAlert('Include your weights?', 'History is never shared. Your friend gets their own copy.', [
    { text: 'With weights', onPress: () => run(true) },
    { text: 'Without weights', onPress: () => run(false) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
