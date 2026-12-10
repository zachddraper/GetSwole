import { showAlert } from '../components/Dialog';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { packFileName, type Pack } from './pack';

/** Write a pack to a temp file and open the OS share sheet. */
export async function sharePack(pack: Pack, title: string): Promise<void> {
  const file = new File(Paths.cache, packFileName(pack, title));
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(pack, null, 2));
  if (!(await Sharing.isAvailableAsync())) {
    showAlert('Sharing unavailable', `Saved to ${file.uri}`);
    return;
  }
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: `Share ${title}`, UTI: 'public.json' });
}

/** Let the user pick a .json/.csv file and return its text, or null if cancelled. */
export async function pickTextFile(): Promise<{ name: string; text: string } | null> {
  const res = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/csv', 'text/plain', '*/*'] });
  if (res.canceled || !res.result) return null;
  const f = res.result;
  return { name: f.name, text: await f.text() };
}

/** Ask whether to include working weights, then run the callback. */
export function askIncludeWeights(run: (includeWeights: boolean) => void) {
  showAlert('Include your weights?', 'History is never shared. Your friend gets their own copy.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Without weights', onPress: () => run(false) },
    { text: 'With weights', onPress: () => run(true) },
  ]);
}
