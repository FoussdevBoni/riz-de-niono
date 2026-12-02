import type { CodeAction } from '../../profil/types/profilTypes';
import { possedePermission } from '../utils/permissions';
import { useSession } from './useSession';

export function usePeut(module: string, action: CodeAction = 'consultation'): boolean {
  const { profil } = useSession();
  return possedePermission(profil, module, action);
}
