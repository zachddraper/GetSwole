import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import { discardDraft, type DraftKind } from '../db/repo';
import { useMutate } from './useData';

/**
 * For a newly created (draft) item: if the user leaves the screen any way other than Save
 * (Cancel, back button, swipe), delete the draft. Call markSaved() right before navigating away after saving.
 */
export function useDraftGuard(kind: DraftKind, id: string, isDraft: boolean) {
  const navigation = useNavigation();
  const mutate = useMutate();
  const saved = useRef(false);
  useEffect(() => {
    if (!isDraft) return;
    const unsubscribe = navigation.addListener('removed', () => {
      if (!saved.current) mutate((db) => discardDraft(db, kind, id));
    });
    // The 'removed' event fires after unmount, so unsubscribe on the next microtask.
    return () => queueMicrotask(unsubscribe);
  }, [navigation, mutate, kind, id, isDraft]);
  return {
    markSaved: () => {
      saved.current = true;
    },
  };
}
