import storage from 'expo-sqlite/kv-store';
export const readStudy = (key: string) => storage.getItemAsync(key);
export async function updateStudy(
  key: string,
  edit: (old: string | null) => string,
) {
  await storage.setItemAsync(key, edit);
}
