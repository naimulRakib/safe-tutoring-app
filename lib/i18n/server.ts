import 'server-only';
import { cookies } from 'next/headers';
import { LANG_COOKIE, isLang, translator, type Lang } from './dict';

/** The visitor's chosen language (cookie), English by default. */
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : 'en';
}

export async function getT() {
  return translator(await getLang());
}
