import { get, update } from 'idb-keyval';
export const readStudy = async (key: string) =>
  (await get<string>(key)) ?? null;
export async function updateStudy(
  key: string,
  edit: (old: string | null) => string,
) {
  await update<string>(key, (old) => edit(old ?? null));
}
