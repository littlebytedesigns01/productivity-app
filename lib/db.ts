/**
 * Typed helper to avoid the `never` issue when Database generics aren't generated.
 * Use db('table_name') instead of supabase.from('table_name') for full type safety.
 * Once you run `npx supabase gen types typescript` you can replace this with proper generated types.
 */
import { supabase } from './supabase';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = (table: string) => (supabase as any).from(table);
