// Automatic backups: once a day the app saves a full copy of your data to its Documents folder and keeps the
// last 30 days. The Documents folder is part of your iPhone's iCloud Backup (if that's on), and any copy can be
// restored from the Me tab. "Save a copy" shares one as a file, so it can go to iCloud Drive / Files.
import { Directory, File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import { today } from './calc';
import { AppData } from './types';

const KEEP = 30;
const dir = () => new Directory(Paths.document, 'backups');
const fileFor = (date: string) => new File(dir(), `mydiet-${date}.json`);

export type BackupInfo = { date: string; file: File; size: number };

/** Saved backups, newest first. */
export function listBackups(): BackupInfo[] {
  try {
    const d = dir();
    if (!d.exists) return [];
    return d
      .list()
      .filter((x): x is File => x instanceof File && /^mydiet-\d{4}-\d{2}-\d{2}\.json$/.test(x.name))
      .map((f) => ({ date: f.name.slice(7, 17), file: f, size: f.size ?? 0 }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

/** Save today's backup if it isn't there yet (or `force`), then drop ones older than the last 30. */
export function autoBackup(data: AppData, force = false): BackupInfo | null {
  if (!data.onboarded) return null;
  try {
    const d = dir();
    if (!d.exists) d.create({ intermediates: true });
    const t = today();
    const f = fileFor(t);
    if (f.exists && !force) return null;
    if (f.exists) f.delete();
    f.create();
    f.writeSync(JSON.stringify({ app: 'my-diet', savedAt: new Date().toISOString(), data }));
    for (const old of listBackups().slice(KEEP)) old.file.delete();
    return { date: t, file: f, size: f.size ?? 0 };
  } catch {
    return null;
  }
}

/** Read a backup file's data. */
export function readBackup(b: BackupInfo): AppData {
  const raw = JSON.parse(b.file.textSync());
  const d = raw?.data ?? raw; // older exports were the bare data
  if (!d || typeof d !== 'object' || !('profile' in d)) throw new Error('That file isn’t a My Diet backup.');
  return d as AppData;
}

/** Share today's backup as a file (Save to Files → iCloud Drive, AirDrop, email…). */
export async function shareBackup(data: AppData): Promise<void> {
  const b = autoBackup(data, true) ?? listBackups()[0];
  if (!b) throw new Error('Couldn’t save a backup.');
  await Share.share({ url: b.file.uri, title: `My Diet backup ${b.date}` });
}
