import { update } from 'idb-keyval';
export async function updateStudy(
  key: string,
  edit: (old: string | null) => string,
) {
  await update<string>(key, (old) => edit(old ?? null));
}
