import { showAlert } from '../../components/Dialog';
import { Linking, ScrollView, Text, View } from 'react-native';
import { colors, space } from '../../components/theme';
import { Button, Card, Field, NumberInput, SectionTitle, Segmented, styles } from '../../components/ui';
import { getSettings, setSetting } from '../../db/repo';
import { importShared, listSnapshots, restoreBackup, restoreSnapshot, type SnapshotInfo } from '../../db/transfer';
import { exportBackupFile } from '../../lib/backup';
import { csvToPack } from '../../lib/csvImport';
import { pickTextFile } from '../../lib/files';
import { newId } from '../../lib/id';
import { PackError, packSummary, parsePack, type Pack } from '../../lib/pack';
import type { Units } from '../../lib/types';
import { useData, useMutate } from '../../lib/useData';

const REPO_URL = 'https://github.com/zachddraper/GetSwole';

export default function SettingsScreen() {
  const mutate = useMutate();
  const { data } = useData(async (db) => ({ settings: await getSettings(db), snapshots: await listSnapshots(db) }));
  const settings = data?.settings;

  const backup = () => mutate((db) => exportBackupFile(db));

  const restoreSnap = (s: SnapshotInfo) =>
    showAlert('Restore this snapshot?', `Replaces everything with ${s.summary} from ${formatWhen(s.created_at)}. Your current data is snapshotted first, so you can undo.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        style: 'destructive',
        onPress: async () => {
          await mutate((db) => restoreSnapshot(db, s.id));
          showAlert('Restored', 'Snapshot restored.');
        },
      },
    ]);

  const readPack = async (): Promise<Pack | null> => {
    const f = await pickTextFile();
    if (!f) return null;
    try {
      if (/\.csv$/i.test(f.name) || !f.text.trimStart().startsWith('{')) return csvToPack(f.text, newId);
      return parsePack(f.text);
    } catch (e) {
      showAlert('Could not import', e instanceof PackError ? e.message : String(e));
      return null;
    }
  };

  const restore = async () => {
    const pack = await readPack();
    if (!pack) return;
    if (pack.kind !== 'backup') {
      showAlert('Not a backup', 'Use "Import from file" for shared routines, workouts and exercises.');
      return;
    }
    showAlert('Replace all data?', `This deletes everything on this phone and restores ${packSummary(pack)}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        style: 'destructive',
        onPress: async () => {
          await mutate((db) => restoreBackup(db, pack));
          showAlert('Restored', 'Your backup has been restored.');
        },
      },
    ]);
  };

  const importFile = async () => {
    const pack = await readPack();
    if (!pack) return;
    if (pack.kind === 'backup') {
      showAlert('This is a full backup', 'Import its routines, workouts and exercises as copies? History is not imported. Use "Restore backup" to restore everything.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Import copies', onPress: () => doImport(pack) },
      ]);
      return;
    }
    showAlert('Import?', `Add ${packSummary(pack)} to your library.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Import', onPress: () => doImport(pack) },
    ]);
  };

  const doImport = async (pack: Pack) => {
    const r = await mutate((db) => importShared(db, pack));
    const lines = [
      r.routinesAdded && `${r.routinesAdded} routine(s)`,
      r.workoutsAdded && `${r.workoutsAdded} workout(s)`,
      r.exercisesAdded && `${r.exercisesAdded} new exercise(s)`,
      r.exercisesReused && `${r.exercisesReused} exercise(s) matched ones you already had`,
    ].filter(Boolean);
    showAlert('Imported', lines.join('\n') || 'Nothing to import.');
  };

  if (!settings || !data) return null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SectionTitle>Units</SectionTitle>
      <Card>
        <Field label="Weight units">
          <Segmented<Units>
            value={settings.units}
            onChange={(u) => mutate((db) => setSetting(db, 'units', u))}
            options={[
              { value: 'lb', label: 'Pounds (lb)' },
              { value: 'kg', label: 'Kilograms (kg)' },
            ]}
          />
        </Field>
        <Field label="Default weight increment for new exercises">
          <NumberInput
            decimal
            value={settings.defaultIncrement}
            onChange={(v) => v != null && v > 0 && mutate((db) => setSetting(db, 'default_increment', String(v)))}
          />
        </Field>
      </Card>

      <SectionTitle>Your data</SectionTitle>
      <Card>
        <Text style={{ color: colors.muted, marginBottom: space.md }}>
          Everything is stored only on this phone. Back up to a file you keep somewhere safe (Files, iCloud Drive, Google Drive, email).
        </Text>
        <Button title="Back up to file" icon="cloud-upload-outline" onPress={backup} style={{ marginBottom: space.sm }} />
        <Button title="Restore backup" icon="cloud-download-outline" kind="secondary" onPress={restore} />
        <Text style={{ color: colors.muted, marginTop: space.md, fontSize: 13 }}>
          {settings.lastBackupAt ? `Last backup file: ${formatWhen(settings.lastBackupAt)}` : 'No backup file yet.'}
        </Text>
      </Card>

      <SectionTitle>Automatic snapshots</SectionTitle>
      <Card>
        <Text style={{ color: colors.muted, marginBottom: space.sm }}>
          Saved inside the app when you open it (once a day) and after each workout. The last 5 are kept. They undo mistakes, but
          they live on this phone, so still keep a backup file.
        </Text>
        {!data.snapshots.length && <Text style={{ color: colors.muted }}>None yet.</Text>}
        {data.snapshots.map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 0.5, borderTopColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600' }}>{formatWhen(s.created_at)}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                {s.reason} · {s.summary}
              </Text>
            </View>
            <Button title="Restore" kind="ghost" onPress={() => restoreSnap(s)} />
          </View>
        ))}
      </Card>

      <SectionTitle>Import</SectionTitle>
      <Card>
        <Text style={{ color: colors.muted, marginBottom: space.md }}>
          Import a routine, workout or exercise a friend shared with you (.getswole.json), or a CSV of exercises (for example a
          Notion database export).
        </Text>
        <Button title="Import from file" icon="document-outline" kind="secondary" onPress={importFile} />
      </Card>

      <SectionTitle>About</SectionTitle>
      <Card>
        <Text style={{ fontWeight: '700', fontSize: 16 }}>GetSwole</Text>
        <Text style={{ color: colors.muted, marginVertical: space.sm }}>Open source, offline, no account. Made for friends.</Text>
        {!!process.env.EXPO_PUBLIC_BUILD_ID && <Text style={{ color: colors.muted, fontSize: 12 }}>Version {process.env.EXPO_PUBLIC_BUILD_ID}</Text>}
        <Button title="Source code" kind="ghost" icon="logo-github" onPress={() => Linking.openURL(REPO_URL)} />
      </Card>
    </ScrollView>
  );
}


function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
