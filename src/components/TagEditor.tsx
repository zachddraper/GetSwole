import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { colors, space } from './theme';
import { Input } from './ui';

/**
 * Pick tags for an item. Every known tag is shown as a chip (tap to add/remove); the field above filters them.
 * A "Create" chip is always present and turns the typed text into a new tag.
 */
export function TagEditor({ tags, suggestions, onChange }: { tags: string[]; suggestions: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const lower = (t: string) => t.toLowerCase();
  const has = (t: string) => tags.some((x) => lower(x) === lower(t));

  const all = new Map<string, string>();
  for (const t of [...suggestions, ...tags]) if (!all.has(lower(t))) all.set(lower(t), t);
  const needle = lower(text.trim());
  const shown = [...all.values()].filter((t) => !needle || lower(t).includes(needle)).sort((a, b) => a.localeCompare(b));
  const typed = text.trim();
  const exact = !!typed && all.has(lower(typed));

  const toggle = (t: string) => onChange(has(t) ? tags.filter((x) => lower(x) !== lower(t)) : [...tags, t]);
  const create = () => {
    if (!typed) {
      input.current?.focus();
      return;
    }
    setText('');
    if (!has(typed)) onChange([...tags, all.get(lower(typed)) ?? typed]);
  };

  return (
    <View>
      <Input
        ref={input}
        value={text}
        onChangeText={setText}
        onSubmitEditing={create}
        placeholder="Search or create a tag"
        returnKeyType="done"
        submitBehavior="submit"
        clearButtonMode="while-editing"
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.sm }}>
        {shown.map((t) => {
          const on = has(t);
          return (
            <Pressable
              key={t}
              onPress={() => toggle(t)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={on ? `Remove tag ${t}` : `Add tag ${t}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: on ? colors.accent : '#E9EAEE',
                marginRight: 6,
                marginBottom: 6,
              }}
            >
              {on && <Ionicons name="checkmark" size={14} color="#fff" />}
              <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '600', fontSize: 13 }}>{t}</Text>
            </Pressable>
          );
        })}
        {!exact && (
          <Pressable
            onPress={create}
            accessibilityRole="button"
            accessibilityLabel="Create tag"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 999,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: colors.accent,
              marginRight: 6,
              marginBottom: 6,
            }}
          >
            <Ionicons name="add" size={14} color={colors.accent} />
            <Text style={{ color: colors.accent, fontWeight: '600', fontSize: 13 }}>{typed ? `Create "${typed}"` : 'Create tag'}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
