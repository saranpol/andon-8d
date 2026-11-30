import { invoke } from '@forge/bridge';

/** Thin wrapper so every resolver call surfaces a readable error. */
export async function call(name, payload) {
  try {
    return await invoke(name, payload);
  } catch (e) {
    throw new Error(e?.message || String(e));
  }
}
